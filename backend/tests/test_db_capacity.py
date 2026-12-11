"""Capacity levels and the TTL/cap catch-up batches they unlock (#120 P1)."""
from unittest.mock import Mock, patch

import pytest

from services import article_cap, article_ttl, db_capacity
from services.db_capacity import capacity_level, quota_bytes, under_pressure_or_false
from services.settings import ArticleCapValue, ArticleTtlValue

MB = 1024 * 1024


@pytest.mark.parametrize("used,level", [
    (0, "ok"), (399 * MB, "ok"), (400 * MB, "warning"), (449 * MB, "warning"),
    (450 * MB, "critical"), (500 * MB, "exceeded"), (900 * MB, "exceeded"),
])
def test_capacity_levels(used, level):
    assert capacity_level(used, 500 * MB) == level


@pytest.mark.parametrize("raw,expected", [
    (None, 500), ("", 500), ("8192", 8192), ("49", 500), ("abc", 500), ("-1", 500),
])
def test_quota_env_falls_back_on_invalid_values(monkeypatch, raw, expected):
    if raw is None:
        monkeypatch.delenv("DATABASE_QUOTA_MB", raising=False)
    else:
        monkeypatch.setenv("DATABASE_QUOTA_MB", raw)
    assert quota_bytes() == expected * MB


def _capacity_db(value):
    db = Mock(spec=["rpc"])
    db.rpc.return_value.execute.return_value.data = value
    return db


@pytest.mark.asyncio
@pytest.mark.parametrize("value,expected", [
    (399 * MB, False), (400 * MB, True), (600 * MB, True),
    (None, False), ("400", False), (True, False), (-1, False),
])
async def test_pressure_probe_is_fail_safe(monkeypatch, value, expected):
    monkeypatch.delenv("DATABASE_QUOTA_MB", raising=False)
    db = _capacity_db(value)
    assert await under_pressure_or_false(db) is expected
    db.rpc.assert_called_once_with("database_capacity", {})


@pytest.mark.asyncio
async def test_pressure_probe_swallows_rpc_errors():
    db = Mock(spec=["rpc"])
    db.rpc.side_effect = RuntimeError("down")
    assert await under_pressure_or_false(db) is False


def _ttl_batch(eligible, deleted=None, **extra):
    return article_ttl.ArticleTtlSummary(
        dry_run=False, expired=5000, protected=10, eligible=eligible,
        deleted=eligible if deleted is None else deleted, reads_affected=1,
        skipped_feeds=0, deletion_delay_seconds=10, **extra)


@pytest.mark.asyncio
async def test_ttl_catches_up_at_most_three_extra_full_batches():
    batches = [_ttl_batch(500) for _ in range(6)]
    enforce = Mock(side_effect=batches)

    async def fake_enforce(db, **kwargs):
        return enforce(**kwargs)

    with patch.object(article_ttl, "load_article_ttl_settings",
                      return_value=ArticleTtlValue(enabled=True, days=14)), \
         patch.object(article_ttl, "enforce_article_ttl", fake_enforce), \
         patch.object(article_ttl, "under_pressure_or_false", return_value=True) as pressure:
        result = await article_ttl.scheduled_expiry(object())
    assert enforce.call_count == 4 and pressure.call_count == 3
    assert result.catchup_batches == 3
    assert result.deleted == 2000 and result.eligible == 2000 and result.reads_affected == 4
    assert result.deletion_delay_seconds == 40
    # Snapshot counts describe the first batch, not a sum.
    assert result.expired == 5000 and result.protected == 10
    assert all(call.kwargs == {"days": 14, "dry_run": False} for call in enforce.call_args_list)


@pytest.mark.asyncio
@pytest.mark.parametrize("first,pressure,expected_calls", [
    (500, False, 1),   # no capacity pressure: the documented single batch
    (499, True, 1),    # partial batch: no backlog to catch up
])
async def test_ttl_single_batch_without_backlog_or_pressure(first, pressure, expected_calls):
    enforce = Mock(side_effect=[_ttl_batch(first), _ttl_batch(500)])

    async def fake_enforce(db, **kwargs):
        return enforce(**kwargs)

    async def fake_pressure(db):
        return pressure

    with patch.object(article_ttl, "load_article_ttl_settings",
                      return_value=ArticleTtlValue(enabled=True, days=14)), \
         patch.object(article_ttl, "enforce_article_ttl", fake_enforce), \
         patch.object(article_ttl, "under_pressure_or_false", fake_pressure):
        result = await article_ttl.scheduled_expiry(object())
    assert enforce.call_count == expected_calls and result.catchup_batches == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("second", [ArticleTtlValue(enabled=False, days=14),
                                    ArticleTtlValue(enabled=True, days=30)])
async def test_ttl_catchup_stops_when_setting_changes(second):
    enforce = Mock(side_effect=[_ttl_batch(500), _ttl_batch(500)])

    async def fake_enforce(db, **kwargs):
        return enforce(**kwargs)

    async def fake_pressure(db):
        return True

    with patch.object(article_ttl, "load_article_ttl_settings",
                      side_effect=[ArticleTtlValue(enabled=True, days=14), second]), \
         patch.object(article_ttl, "enforce_article_ttl", fake_enforce), \
         patch.object(article_ttl, "under_pressure_or_false", fake_pressure):
        result = await article_ttl.scheduled_expiry(object())
    assert enforce.call_count == 1 and result.catchup_batches == 0


def _cap_batch(eligible):
    return article_cap.ArticleCapSummary(dry_run=False, feeds_over_cap=3, excess=9000,
                                         eligible=eligible, deleted=eligible, skipped_feeds=1)


@pytest.mark.asyncio
async def test_cap_catches_up_under_pressure_and_rereads_setting():
    enforce = Mock(side_effect=[_cap_batch(500), _cap_batch(500), _cap_batch(120)])

    async def fake_enforce(db, **kwargs):
        return enforce(**kwargs)

    async def fake_pressure(db):
        return True

    load = Mock(return_value=ArticleCapValue(enabled=True, max_per_feed=1000))
    with patch.object(article_cap, "load_article_cap_settings", load), \
         patch.object(article_cap, "enforce_article_cap", fake_enforce), \
         patch.object(article_cap, "under_pressure_or_false", fake_pressure):
        result = await article_cap.scheduled_enforcement(object())
    # Third batch was partial, so catch-up ends after two extra batches.
    assert enforce.call_count == 3 and result.catchup_batches == 2
    assert result.deleted == 1120 and result.skipped_feeds == 3
    assert result.feeds_over_cap == 3 and result.excess == 9000
    assert load.call_count == 3


@pytest.mark.asyncio
async def test_cap_failed_probe_means_single_batch():
    enforce = Mock(side_effect=[_cap_batch(500), _cap_batch(500)])

    async def fake_enforce(db, **kwargs):
        return enforce(**kwargs)

    db = Mock(spec=["rpc"])
    db.rpc.side_effect = RuntimeError("down")
    with patch.object(article_cap, "load_article_cap_settings",
                      return_value=ArticleCapValue(enabled=True)), \
         patch.object(article_cap, "enforce_article_cap", fake_enforce):
        result = await article_cap.scheduled_enforcement(db)
    assert enforce.call_count == 1 and result.catchup_batches == 0
    assert db_capacity.CRITICAL_RATIO > db_capacity.WARNING_RATIO
