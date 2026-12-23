"""Environment-variable parsing shared by the worker loops and the API.

An administrator override from services/runtime_config.py wins over the
environment for every name it registers (docs/GLOBAL_SETTINGS.md「執行設定」);
overrides are validated when saved, so they are returned as they are.

The bodies here started life as services/feed_refresh.py::_env_int. The discovery
loop needs the same "parse, validate, warn, fall back" behavior for ints, floats
and booleans, and duplicating it is how the two loops would drift in how they
treat a typo'd value. feed_refresh keeps its own `_env_int` / `refresh_enabled`
names as thin delegates so its callers and tests are untouched.
"""
from __future__ import annotations

import logging
import os

logger = logging.getLogger(__name__)

# Values that mean "off". Anything else (including a bare word like "yes") reads
# as on — matching how FEED_REFRESH_ENABLED has always behaved.
_FALSEY = ("0", "false", "no", "off")


def _override(name: str):
    # Imported lazily: runtime_config is a leaf, but keep env_utils importable
    # on its own (it is used by scripts and very early at startup).
    from services.runtime_config import override

    return override(name)


def _raw(name: str) -> str | None:
    """The variable's value, or None when unset *or* set to whitespace only.

    Treating "" as unset is deliberate: `FOO=` in a .env file (or an unset
    compose interpolation) should mean "use the default", not "parse the empty
    string".
    """
    value = os.getenv(name)
    if value is None or not value.strip():
        return None
    return value.strip()


def env_int(name: str, default: int, *, minimum: int = 1) -> int:
    """An int from the environment, clamped to `>= minimum` by falling back.

    `minimum` exists because not every knob's floor is 1:
    FEED_DISCOVERY_AUTO_PROMOTE_MIN_REFERRERS uses 0 as a *meaningful* value
    ("never auto-promote"), and a hardcoded `< 1 → default` would silently turn
    that opt-out back into the default and enable auto-promotion.
    """
    overridden = _override(name)
    if overridden is not None:
        return overridden
    raw = _raw(name)
    if raw is None:
        return default
    try:
        value = int(raw)
    except ValueError:
        logger.warning("%s=%r is not an integer — using default %d", name, raw, default)
        return default
    if value < minimum:
        logger.warning(
            "%s=%d is below %d — using default %d", name, value, minimum, default
        )
        return default
    return value


def env_float(name: str, default: float, *, minimum: float = 0.0) -> float:
    """A float from the environment, clamped to `>= minimum` by falling back."""
    overridden = _override(name)
    if overridden is not None:
        return overridden
    raw = _raw(name)
    if raw is None:
        return default
    try:
        value = float(raw)
    except ValueError:
        logger.warning("%s=%r is not a number — using default %s", name, raw, default)
        return default
    if value < minimum:
        logger.warning(
            "%s=%s is below %s — using default %s", name, value, minimum, default
        )
        return default
    return value


def env_flag(name: str, default: bool) -> bool:
    """A boolean from the environment. Unset or blank yields `default`."""
    overridden = _override(name)
    if overridden is not None:
        return overridden
    raw = _raw(name)
    if raw is None:
        return default
    return raw.lower() not in _FALSEY


def env_opt_in(name: str) -> bool:
    """Fail-closed boolean for destructive switches: only an explicit
    1/true/yes/on enables it, so a misspelled value never turns it on."""
    overridden = _override(name)
    if overridden is not None:
        return overridden
    return (_raw(name) or "").lower() in {"1", "true", "yes", "on"}


def env_str(name: str, default: str) -> str:
    """A single-line string from the environment; unset or blank yields `default`."""
    overridden = _override(name)
    if overridden is not None:
        return overridden
    return _raw(name) or default
