"""services/source_review.py without a database: error mapping, what a
summary or packet may expose, and the fence rechecked before every crawl hop.

The fake client answers only the builder calls the service makes, so a
renamed method fails here instead of matching an auto-created mock attribute.
SQL behaviour itself is covered by the *_postgres.py review tests.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from services import source_review
from services.source_review import ReviewError

LEASE = "33333333-3333-3333-3333-333333333333"


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters = db, table, []

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, column, value):
        self.filters.append(("eq", column, value))
        return self

    def in_(self, column, values):
        self.filters.append(("in", column, tuple(values)))
        return self

    def order(self, *_args, **_kwargs):
        return self

    def limit(self, n, **_kwargs):
        self.filters.append(("limit", n))
        return self

    def maybe_single(self):
        self.single = True
        return self

    def execute(self):
        self.db.queries.append((self.table, list(self.filters)))
        data = self.db.tables.get(self.table)
        if callable(data):
            data = data(self.filters)
        return SimpleNamespace(data=data)


class _DB:
    def __init__(self, tables=None, rpcs=None):
        self.tables = tables or {}
        self.rpcs = rpcs or {}
        self.queries: list = []
        self.rpc_calls: list = []

    def table(self, name):
        return _Query(self, name)

    def rpc(self, name, params):
        self.rpc_calls.append((name, params))
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=self.rpcs.get(name)))


# ── _rpc error mapping ───────────────────────────────────────────────────────

@pytest.mark.parametrize("code,status,detail", [
    ("not_found", 404, "Review or candidate not found"),
    ("disabled", 503, "Source review is disabled"),
    ("invalid_judgment", 422, "Choose a final decision different from the AI decision"),
    ("lease", 409, "Review lease or snapshot is no longer valid"),
    ("something_new", 409, "Review conflict"),
])
def test_rpc_maps_sql_error_codes(code, status, detail):
    db = _DB(rpcs={"x": [{"error": code}]})
    with pytest.raises(ReviewError) as caught:
        source_review._rpc(db, "x", {})
    assert (caught.value.status_code, caught.value.detail) == (status, detail)


def test_rpc_unwraps_a_single_row_list_and_empty_list():
    assert source_review._rpc(_DB(rpcs={"x": [{"id": 1}]}), "x", {}) == {"id": 1}
    assert source_review._rpc(_DB(rpcs={"x": []}), "x", {}) is None


# ── summaries never carry the lease or snapshot ──────────────────────────────

def _review(**extra):
    row = {"id": "r1", "candidate_id": "c1", "status": "pending", "engine": "external_agent",
           "snapshot": {"source": {"title": "S"}}, "lease_token": LEASE,
           "policy": {"policy_text": "p"}, "lease_expires_at": "2099-01-01T00:00:00Z"}
    row.update(extra)
    return row


def test_list_reviews_strips_secrets_and_reads_each_candidate_once():
    rows = [_review(id="r1"), _review(id="r2"), _review(id="r3", candidate_id="c2")]
    db = _DB(tables={
        "source_reviews": rows,
        "discovery_candidates": lambda f: [{"id": cid, "manual_override": "accept" if cid == "c2" else None}
                                           for cid in f[0][2]],
    })

    summaries = source_review.list_reviews(db, limit=500)

    assert [s["id"] for s in summaries] == ["r1", "r2", "r3"]
    for summary in summaries:
        assert not {"snapshot", "lease_token", "policy", "lease_expires_at"} & set(summary)
    assert [s["manual_override"] for s in summaries] == [None, None, "accept"]
    candidate_reads = [q for q in db.queries if q[0] == "discovery_candidates"]
    assert candidate_reads == [("discovery_candidates", [("in", "id", ("c1", "c2"))])]
    # The page size is clamped to the service maximum.
    assert ("limit", 100) in db.queries[0][1]


def test_list_reviews_filters_by_candidate_and_clamps_low_limits():
    db = _DB(tables={"source_reviews": [], "discovery_candidates": None})
    assert source_review.list_reviews(db, candidate_id="c9", limit=0) == []
    assert db.queries[0][1] == [("eq", "candidate_id", "c9"), ("limit", 1)]
    # An empty page reads no candidates at all.
    assert [q[0] for q in db.queries] == ["source_reviews"]


def test_list_reviews_keeps_a_review_whose_candidate_is_gone():
    db = _DB(tables={"source_reviews": [_review()], "discovery_candidates": []})
    (summary,) = source_review.list_reviews(db)
    assert summary["id"] == "r1" and summary["manual_override"] is None


def test_latest_reviews_skips_candidates_without_history():
    db = _DB(tables={"discovery_candidates": [
        {"id": "c1", "manual_override": None, "source_reviews": [_review()]},
        {"id": "c2", "manual_override": None, "source_reviews": []},
    ]})
    latest = source_review.latest_reviews(db, ["c1", "c2"])
    assert [r["id"] for r in latest] == ["r1"]
    assert "lease_token" not in latest[0]


# ── request / claim / packet ─────────────────────────────────────────────────

def test_request_retry_needs_the_selected_review():
    with pytest.raises(ReviewError) as caught:
        source_review.request_review(_DB(), "c1", retry=True)
    assert caught.value.status_code == 422


def test_request_refuses_comment_feeds_before_any_rpc():
    db = _DB(tables={"discovery_candidates": {"id": "c1", "feed_url": "https://example.com/comments/feed/"}})
    with pytest.raises(ReviewError) as caught:
        source_review.request_review(db, "c1")
    assert caught.value.status_code == 409
    assert db.rpc_calls == []


def test_request_without_a_row_is_a_conflict():
    db = _DB(tables={"discovery_candidates": {"id": "c1", "feed_url": "https://example.com/feed"}})
    with pytest.raises(ReviewError) as caught:
        source_review.request_review(db, "c1")
    assert caught.value.status_code == 409
    assert db.rpc_calls == [("request_source_review", {"p_candidate_id": "c1", "p_retry": False})]


def test_claim_rejects_unknown_engines_and_returns_none_when_idle():
    with pytest.raises(ReviewError) as caught:
        source_review.claim_review(_DB(), reviewer_id="someone_else")
    assert caught.value.status_code == 403
    assert source_review.claim_review(_DB(rpcs={"claim_source_review": None})) is None


def test_claim_returns_the_lease_but_a_packet_read_never_does():
    db = _DB(rpcs={"claim_source_review": _review()},
             tables={"source_reviews": _review(), "discovery_candidates": {"id": "c1"}})
    claimed = source_review.claim_review(db)
    assert claimed["lease_token"] == LEASE
    read = source_review.get_review_packet(db, "r1")
    assert "lease_token" not in read and "lease_expires_at" not in read
    assert read["source"] == {"title": "S"} and read["snapshot_expired"] is False


def test_packet_hides_an_expired_snapshot():
    past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    packet = source_review._packet(_review(snapshot_expires_at=past, snapshot={"source": {"t": 1}, "samples": [1]}), None)
    assert packet["source"] == {} and packet["samples"] == []
    assert packet["snapshot_expired"] is True


def test_packet_read_checks_existence_and_engine():
    with pytest.raises(ReviewError) as missing:
        source_review.get_review_packet(_DB(tables={"source_reviews": None}), "r1")
    assert missing.value.status_code == 404
    db = _DB(tables={"source_reviews": _review(engine="jev")})
    with pytest.raises(ReviewError) as other:
        source_review.get_review_packet(db, "r1", reviewer_id="external_agent")
    assert other.value.status_code == 403


# ── submission metadata, resolution and judgment ─────────────────────────────

def _submission():
    return {"lease_token": LEASE, "snapshot_hash": "a" * 64, "decision": "accept", "confidence": 0.9,
            "dimensions": {"quality": 0.9, "spam_probability": 0.1, "relevance": 0.8}}


@pytest.mark.parametrize("metadata", [
    {"receipt_id": "not-a-uuid"},
    {"provider_prompt_hash": "XYZ"},
    {"provider_input_hash": "a" * 63},
    {"adapter_version": "v" * 65},
])
def test_submit_rejects_malformed_server_metadata(metadata):
    db = _DB(tables={"source_reviews": {"policy": {"policy_text": "p"}}})
    with pytest.raises(ReviewError) as caught:
        source_review.submit_review(db, "r1", _submission(), analysis_metadata=metadata)
    assert caught.value.status_code == 422
    assert db.rpc_calls == []


def test_submit_sanitizes_text_and_keeps_only_known_metadata():
    receipt = "44444444-4444-4444-4444-444444444444"
    db = _DB(tables={"source_reviews": {"policy": {"policy_text": "p"}},
                     "discovery_candidates": {"id": "c1"}},
             rpcs={"submit_source_review": {"id": "r1", "candidate_id": "c1", "status": "submitted"}})
    body = _submission() | {"rationale": "ok\x00", "tags": ["", "news"]}
    source_review.submit_review(db, "r1", body, analysis_metadata={
        "receipt_id": receipt, "provider_prompt_hash": "b" * 64, "unknown": "dropped"})
    (_, params), = db.rpc_calls
    result = params["p_result"]
    assert "lease_token" not in result and "snapshot_hash" not in result
    assert result["tags"] == ["news"]
    assert "\x00" not in result["rationale"]
    assert set(result["analysis_metadata"]) == {"rubric_hash", "receipt_id", "provider_prompt_hash"}
    assert params["p_token"] == LEASE


def test_submit_rejects_invalid_bodies_and_unknown_engines():
    with pytest.raises(ReviewError) as engine:
        source_review.submit_review(_DB(), "r1", _submission(), reviewer_id="x")
    assert engine.value.status_code == 403
    with pytest.raises(ReviewError) as invalid:
        source_review.submit_review(_DB(), "r1", _submission() | {"confidence": 2})
    assert invalid.value.status_code == 422


def test_resolve_and_judge_validate_before_any_rpc():
    db = _DB()
    for call in (
        lambda: source_review.resolve_review(db, "r1", "approve"),
        lambda: source_review.judge_review(db, "r1", "maybe"),
        lambda: source_review.judge_review(db, "r1", "agree", "accept"),
        lambda: source_review.judge_review(db, "r1", "disagree", "approve"),
    ):
        with pytest.raises(ReviewError) as caught:
            call()
        assert caught.value.status_code == 422
    assert db.rpc_calls == []


# ── fence rechecked before every crawl hop ───────────────────────────────────

def _fence(**overrides):
    future = (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()
    state = {
        "setting": SimpleNamespace(value={"enabled": True}, version=3),
        "candidate": {"id": "c1", "status": "pending", "manual_override": None, "review_version": 7},
        "blocked_rpc": None,
        "blocked_hosts": [],
        "task": {"status": "preparing", "lease_token": LEASE, "lease_expires_at": future},
    }
    state.update(overrides)
    db = _DB(tables={"discovery_candidates": state["candidate"], "discovery_targets": state["blocked_hosts"],
                     "source_reviews": state["task"]},
             rpcs={"source_review_candidate_blocked": state["blocked_rpc"]})
    review = {"id": "r1", "policy_version": 3, "candidate_version": 7, "lease_token": LEASE}
    return db, state["setting"], review


def _allowed(monkeypatch, **overrides) -> bool:
    db, setting, review = _fence(**overrides)
    monkeypatch.setattr(source_review, "get_setting", lambda _db, _key: setting)
    return source_review._crawl_database_allowed(db, {"id": "c1"}, "example.com", review)


def test_fence_allows_a_live_lease(monkeypatch):
    assert _allowed(monkeypatch) is True


@pytest.mark.parametrize("overrides", [
    {"setting": SimpleNamespace(value={"enabled": False}, version=3)},
    {"setting": SimpleNamespace(value={"enabled": True}, version=4)},
    {"candidate": None},
    {"candidate": {"id": "c1", "status": "rejected", "manual_override": None, "review_version": 7}},
    {"candidate": {"id": "c1", "status": "pending", "manual_override": "reject", "review_version": 7}},
    {"candidate": {"id": "c1", "status": "pending", "manual_override": None, "review_version": 8}},
    {"blocked_rpc": True},
    {"blocked_hosts": [{"id": "t1"}]},
    {"task": None},
    {"task": {"status": "pending", "lease_token": LEASE, "lease_expires_at": "2099-01-01T00:00:00Z"}},
    {"task": {"status": "preparing", "lease_token": "55555555-5555-5555-5555-555555555555",
              "lease_expires_at": "2099-01-01T00:00:00Z"}},
    {"task": {"status": "preparing", "lease_token": LEASE, "lease_expires_at": "2000-01-01T00:00:00Z"}},
], ids=["disabled", "policy-changed", "candidate-gone", "not-pending", "manual-override",
        "candidate-changed", "candidate-blocked", "host-blocked", "task-gone", "task-not-preparing",
        "lease-replaced", "lease-expired"])
def test_fence_refuses_when_anything_changed(monkeypatch, overrides):
    assert _allowed(monkeypatch, **overrides) is False
