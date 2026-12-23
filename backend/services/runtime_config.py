"""Runtime settings an administrator can change in the admin, without editing
.env or restarting containers.

Each knob here used to be environment-only. The effective value is, in order:
the administrator's override (app_settings key `runtime.overrides`), the
environment variable, the code default. env_utils.env_int/env_float/env_flag/
env_str consult `override()` first, so every existing reader picks overrides up
without changing its call site. Secrets and values needed before the app can
talk to the database (SUPABASE_*, DATABASE_URL, API keys, CORS, the OAuth public
origin, the admin owner id) stay environment-only, and so does the deployment
ceiling FEED_DISCOVERY_ENABLED. See docs/GLOBAL_SETTINGS.md「執行設定」.

Overrides are cached per process. The worker reloads them at every loop
iteration and the API every RELOAD_SECONDS (and right after a save), so a
change reaches every process within one tick.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from dataclasses import dataclass
from typing import Any, Literal

logger = logging.getLogger(__name__)

RUNTIME_OVERRIDES_KEY = "runtime.overrides"
RELOAD_SECONDS = 30

Kind = Literal["int", "float", "bool", "str"]


@dataclass(frozen=True)
class Knob:
    name: str
    kind: Kind
    default: Any
    group: str
    label: str
    help: str = ""
    minimum: float | None = None
    maximum: float | None = None
    max_length: int | None = None


_GROUPS = {
    "refresh": "排程抓取",
    "discovery": "主動發現",
    "retention": "正文縮減",
    "capacity": "容量與維護",
    "network": "對外連線",
}


def _k(*args, **kwargs) -> Knob:
    return Knob(*args, **kwargs)


KNOBS: tuple[Knob, ...] = (
    _k("FEED_REFRESH_ENABLED", "bool", True, "refresh", "啟用排程抓取",
       "關閉時 worker 不抓任何來源，已排程的時間保留。"),
    _k("FEED_REFRESH_TICK_SECONDS", "int", 300, "refresh", "多久檢查一次到期來源（秒）",
       minimum=30, maximum=86400),
    _k("FEED_REFRESH_BATCH_SIZE", "int", 50, "refresh", "每次最多抓幾個來源", minimum=1, maximum=1000),
    _k("FEED_REFRESH_CONCURRENCY", "int", 10, "refresh", "同時抓取的來源數", minimum=1, maximum=50),
    _k("FEED_REFRESH_MIN_INTERVAL_MINUTES", "int", 15, "refresh", "同一來源最短抓取間隔（分鐘）",
       minimum=1, maximum=10080),
    _k("FEED_REFRESH_MAX_INTERVAL_MINUTES", "int", 1440, "refresh", "同一來源最長抓取間隔（分鐘）",
       minimum=1, maximum=43200),
    _k("FEED_DISCOVERY_TICK_SECONDS", "int", 900, "discovery", "多久跑一輪探索（秒）",
       minimum=60, maximum=86400),
    _k("FEED_DISCOVERY_HARVEST_BATCH_SIZE", "int", 10, "discovery", "每輪採集外連的來源數",
       minimum=1, maximum=500),
    _k("FEED_DISCOVERY_HARVEST_ARTICLES", "int", 20, "discovery", "每個來源讀幾篇文章的外連",
       minimum=1, maximum=500),
    _k("FEED_DISCOVERY_HARVEST_INTERVAL_HOURS", "int", 168, "discovery", "同一來源多久採集一次（小時）",
       minimum=1, maximum=8760),
    _k("FEED_DISCOVERY_HARVEST_MAX_LINKS_PER_FEED", "int", 200, "discovery", "每個來源每次最多收幾個外連",
       minimum=1, maximum=5000),
    _k("FEED_DISCOVERY_BLOGROLL_ENABLED", "bool", False, "discovery", "讀取 blogroll 頁"),
    _k("FEED_DISCOVERY_DIRECTORY_ENABLED", "bool", False, "discovery", "讀取目錄頁（OPML 等）"),
    _k("FEED_DISCOVERY_DIRECTORY_BATCH_SIZE", "int", 3, "discovery", "每輪讀取的目錄頁數",
       minimum=1, maximum=100),
    _k("FEED_DISCOVERY_PROBE_BATCH_SIZE", "int", 20, "discovery", "每輪探測的網站數", minimum=1, maximum=500),
    _k("FEED_DISCOVERY_PROBE_CONCURRENCY", "int", 3, "discovery", "同時探測的網站數", minimum=1, maximum=20),
    _k("FEED_DISCOVERY_PROBE_MAX_ATTEMPTS", "int", 3, "discovery", "探測失敗幾次後放棄", minimum=1, maximum=20),
    _k("FEED_DISCOVERY_PROBE_RETRY_HOURS", "int", 24, "discovery", "探測失敗後多久重試（小時）",
       minimum=1, maximum=8760),
    _k("FEED_DISCOVERY_HOST_DELAY_SECONDS", "float", 2.0, "discovery", "同一網站兩次請求的間隔（秒）",
       minimum=0.5, maximum=60.0),
    _k("FEED_DISCOVERY_RESPECT_ROBOTS", "bool", True, "discovery", "遵守 robots.txt",
       "關閉時不讀 robots.txt；除非有特別理由，請保持開啟。"),
    _k("FEED_DISCOVERY_MAX_FRONTIER_SIZE", "int", 50_000, "discovery", "待探索佇列上限",
       minimum=100, maximum=1_000_000),
    _k("FEED_DISCOVERY_AUTO_PROMOTE_MIN_REFERRERS", "int", 0, "discovery",
       "幾個來源連到同一個 feed 就自動收錄", "0 表示不自動收錄（來源評審停用時才會用到）。",
       minimum=0, maximum=1000),
    _k("ARTICLE_RETENTION_ENABLED", "bool", False, "retention", "啟用排程正文縮減",
       "啟用後每批刪除舊文章的正文，只保留摘要；刪除無法還原。"),
    _k("ARTICLE_RETENTION_DAYS", "int", 14, "retention", "保留完整正文幾天", minimum=7, maximum=3650),
    _k("ARTICLE_RETENTION_BATCH_SIZE", "int", 1000, "retention", "每批縮減幾篇", minimum=1, maximum=1000),
    _k("ARTICLE_RETENTION_INTERVAL_MINUTES", "int", 60, "retention", "多久縮減一批（分鐘）",
       minimum=1, maximum=10080),
    _k("DRIFTREAD_STORAGE_LIMIT_MB", "int", 250, "capacity", "資料超過多少 MB 就暫停抓取",
       "0 表示不設上限。", minimum=0, maximum=1_000_000),
    _k("DATABASE_QUOTA_MB", "int", 500, "capacity", "資料庫方案容量（MB），用於容量警示",
       minimum=50, maximum=10_000_000),
    _k("DB_VACUUM_FULL_ENABLED", "bool", False, "capacity", "允許後台執行 VACUUM FULL",
       "會鎖表重寫，只在離峰使用。"),
    _k("DISCOVERY_USER_AGENT", "str", "Driftread/1.0", "network", "對外抓取的 User-Agent",
       "所有抓取（排程、探索、匯入）共用。", max_length=200),
)

BY_NAME: dict[str, Knob] = {knob.name: knob for knob in KNOBS}

_lock = threading.Lock()
_overrides: dict[str, Any] = {}
_loaded_at: float | None = None


def validate_value(name: str, value: Any) -> Any:
    """The override as stored, or ValueError. Strict types: a JSON string
    "10" is not an int, so a typo in the admin can't silently turn into a
    different value."""
    knob = BY_NAME.get(name)
    if knob is None:
        raise ValueError(f"{name} is not a runtime setting")
    if knob.kind == "bool":
        if not isinstance(value, bool):
            raise ValueError(f"{name} must be true or false")
        return value
    if knob.kind == "str":
        if not isinstance(value, str) or not value.strip() or "\n" in value or "\r" in value:
            raise ValueError(f"{name} must be a single line of text")
        if knob.max_length is not None and len(value) > knob.max_length:
            raise ValueError(f"{name} is longer than {knob.max_length} characters")
        return value.strip()
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a number")
    if knob.kind == "int":
        if isinstance(value, float):
            if not value.is_integer():
                raise ValueError(f"{name} must be a whole number")
            value = int(value)
    else:
        value = float(value)
    if knob.minimum is not None and value < knob.minimum:
        raise ValueError(f"{name} must be at least {knob.minimum:g}")
    if knob.maximum is not None and value > knob.maximum:
        raise ValueError(f"{name} must be at most {knob.maximum:g}")
    return value


def validate_overrides(values: dict[str, Any]) -> dict[str, Any]:
    return {name: validate_value(name, value) for name, value in values.items()}


def override(name: str) -> Any:
    """The cached administrator override for `name`, or None."""
    with _lock:
        return _overrides.get(name)


def set_overrides(values: dict[str, Any]) -> None:
    global _loaded_at
    with _lock:
        _overrides.clear()
        _overrides.update(values)
        _loaded_at = time.monotonic()


def read_overrides(db) -> dict[str, Any]:
    """The stored overrides, validated. Raises on database or data errors."""
    from services.settings import get_setting  # settings imports this module

    value = get_setting(db, RUNTIME_OVERRIDES_KEY).value
    return validate_overrides(dict(value.get("values") or {}))


def load(db) -> None:
    """Reload overrides from the database. A failure keeps the last good
    values: losing the row for a moment must not flip every knob back to
    the environment (for example re-enabling refresh an admin turned off)."""
    try:
        set_overrides(read_overrides(db))
    except Exception:
        logger.warning("Could not reload runtime settings; keeping the previous values")


def stale() -> bool:
    with _lock:
        return _loaded_at is None or time.monotonic() - _loaded_at >= RELOAD_SECONDS


def environment_value(knob: Knob) -> str | None:
    raw = os.getenv(knob.name)
    return raw.strip() if raw is not None and raw.strip() else None


def describe() -> list[dict[str, Any]]:
    """Every knob with its metadata, as the admin page shows it. Values read
    in this (API) process; the worker container's environment can differ,
    which the page says."""
    from env_utils import env_flag, env_float, env_int, env_str

    readers = {"int": env_int, "float": env_float, "bool": env_flag, "str": env_str}
    rows = []
    for knob in KNOBS:
        reader = readers[knob.kind]
        if knob.kind in ("int", "float"):
            effective = reader(knob.name, knob.default, minimum=knob.minimum or 0)
        else:
            effective = reader(knob.name, knob.default)
        rows.append({
            "name": knob.name, "kind": knob.kind, "group": knob.group,
            "group_label": _GROUPS[knob.group], "label": knob.label, "help": knob.help,
            "minimum": knob.minimum, "maximum": knob.maximum, "max_length": knob.max_length,
            "default": knob.default, "environment": environment_value(knob),
            "override": override(knob.name), "effective": effective,
        })
    return rows
