"""Admin overrides of environment knobs (services/runtime_config.py)."""
from unittest.mock import MagicMock

import httpx
import pytest
from fastapi import FastAPI

from database import get_client
from env_utils import env_flag, env_float, env_int, env_opt_in, env_str
from services import runtime_config
from tests.discovery_fakes import FakeDB

KEY = {"x-api-key": "test-admin-key"}


def test_override_beats_environment_beats_default(monkeypatch):
    monkeypatch.delenv("FEED_REFRESH_BATCH_SIZE", raising=False)
    assert env_int("FEED_REFRESH_BATCH_SIZE", 50) == 50
    monkeypatch.setenv("FEED_REFRESH_BATCH_SIZE", "80")
    assert env_int("FEED_REFRESH_BATCH_SIZE", 50) == 80
    runtime_config.set_overrides({"FEED_REFRESH_BATCH_SIZE": 120})
    assert env_int("FEED_REFRESH_BATCH_SIZE", 50) == 120
    runtime_config.set_overrides({})
    assert env_int("FEED_REFRESH_BATCH_SIZE", 50) == 80


def test_every_kind_reads_its_override(monkeypatch):
    runtime_config.set_overrides({
        "FEED_DISCOVERY_HOST_DELAY_SECONDS": 5.0,
        "FEED_DISCOVERY_RESPECT_ROBOTS": False,
        "ARTICLE_RETENTION_ENABLED": True,
        "DISCOVERY_USER_AGENT": "Driftread-test/2",
    })
    assert env_float("FEED_DISCOVERY_HOST_DELAY_SECONDS", 2.0) == 5.0
    assert env_flag("FEED_DISCOVERY_RESPECT_ROBOTS", True) is False
    assert env_opt_in("ARTICLE_RETENTION_ENABLED") is True
    assert env_str("DISCOVERY_USER_AGENT", "Driftread/1.0") == "Driftread-test/2"


def test_opt_in_stays_fail_closed_without_an_override(monkeypatch):
    monkeypatch.setenv("DB_VACUUM_FULL_ENABLED", "sure")
    assert env_opt_in("DB_VACUUM_FULL_ENABLED") is False
    monkeypatch.setenv("DB_VACUUM_FULL_ENABLED", "on")
    assert env_opt_in("DB_VACUUM_FULL_ENABLED") is True


@pytest.mark.parametrize("name,value", [
    ("SUPABASE_KEY", "x"),                       # secrets are never runtime settings
    ("FEED_DISCOVERY_ENABLED", True),            # the deployment ceiling stays in .env
    ("FEED_REFRESH_BATCH_SIZE", "10"),           # strings are not numbers
    ("FEED_REFRESH_BATCH_SIZE", True),
    ("FEED_REFRESH_BATCH_SIZE", 0),
    ("FEED_REFRESH_BATCH_SIZE", 1.5),
    ("FEED_REFRESH_CONCURRENCY", 51),
    ("ARTICLE_RETENTION_DAYS", 3),
    ("FEED_REFRESH_ENABLED", "false"),
    ("DISCOVERY_USER_AGENT", "two\nlines"),
    ("DISCOVERY_USER_AGENT", "   "),
    ("DISCOVERY_USER_AGENT", "x" * 201),
])
def test_invalid_overrides_are_rejected(name, value):
    with pytest.raises(ValueError):
        runtime_config.validate_value(name, value)


def test_whole_numbers_and_floats_are_normalized():
    assert runtime_config.validate_value("FEED_REFRESH_BATCH_SIZE", 20.0) == 20
    assert runtime_config.validate_value("FEED_DISCOVERY_HOST_DELAY_SECONDS", 3) == 3.0


def _db(values):
    return FakeDB(app_settings=[{"key": "runtime.overrides", "value": {"values": values},
                                 "version": 4, "updated_at": None}])


def test_read_overrides_validates_what_is_stored():
    assert runtime_config.read_overrides(_db({"FEED_REFRESH_ENABLED": False})) == {"FEED_REFRESH_ENABLED": False}
    assert runtime_config.read_overrides(FakeDB(app_settings=[])) == {}
    with pytest.raises(Exception):
        runtime_config.read_overrides(_db({"FEED_REFRESH_ENABLED": "no"}))


def test_a_failed_reload_keeps_the_previous_values(monkeypatch):
    # The conftest makes `load` a no-op; exercise the real one here.
    def real_load(db):
        try:
            runtime_config.set_overrides(runtime_config.read_overrides(db))
        except Exception:
            pass
    monkeypatch.setattr(runtime_config, "load", real_load, raising=True)
    runtime_config.set_overrides({"FEED_REFRESH_ENABLED": False})
    broken = MagicMock()
    broken.table.side_effect = RuntimeError("database down")
    runtime_config.load(broken)
    assert runtime_config.override("FEED_REFRESH_ENABLED") is False


@pytest.fixture
def app(monkeypatch):
    from routers.admin_settings import router

    monkeypatch.setenv("ADMIN_API_KEY", "test-admin-key")
    app = FastAPI()
    app.include_router(router)
    db = _db({"FEED_REFRESH_TICK_SECONDS": 120})

    async def dependency():
        return db
    app.dependency_overrides[get_client] = dependency
    return app


@pytest.mark.asyncio
async def test_runtime_endpoint_lists_knobs_with_their_sources(app, monkeypatch):
    monkeypatch.setenv("FEED_REFRESH_BATCH_SIZE", "70")
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        assert (await client.get("/admin/settings/runtime")).status_code == 422
        body = (await client.get("/admin/settings/runtime", headers=KEY)).json()
    assert body["version"] == 4
    knobs = {k["name"]: k for k in body["knobs"]}
    assert "SUPABASE_KEY" not in knobs and "FEED_DISCOVERY_ENABLED" not in knobs
    assert knobs["FEED_REFRESH_TICK_SECONDS"]["override"] == 120
    assert knobs["FEED_REFRESH_TICK_SECONDS"]["effective"] == 120
    assert knobs["FEED_REFRESH_BATCH_SIZE"]["environment"] == "70"
    assert knobs["FEED_REFRESH_BATCH_SIZE"]["effective"] == 70
    assert knobs["FEED_REFRESH_BATCH_SIZE"]["group_label"] == "排程抓取"


@pytest.mark.asyncio
async def test_saving_rejects_unknown_names_and_applies_in_this_process(app):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        bad = await client.put("/admin/settings/runtime.overrides", headers=KEY,
                               json={"value": {"values": {"DATABASE_URL": "x"}}, "expected_version": 4})
        assert bad.status_code == 422
    runtime_config.set_overrides({})
    from services.settings import save_setting

    db = MagicMock()
    db.rpc.return_value.execute.return_value.data = [{
        "key": "runtime.overrides", "value": {"values": {"FEED_REFRESH_ENABLED": False}},
        "version": 5, "updated_at": None,
    }]
    await save_setting(db, "runtime.overrides", {"values": {"FEED_REFRESH_ENABLED": False}}, 4)
    assert runtime_config.override("FEED_REFRESH_ENABLED") is False
