from __future__ import annotations
import ipaddress
import os
import socket
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "test-key")
os.environ.setdefault("ADMIN_API_KEY", "test-admin-key")
os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-change-and-make-32-bytes-long")


# Tests must not reach the internet: a resolver or a site being down would
# make the suite flaky, and an outbound call from a test means some fetch
# path was left unmocked. Loopback stays open for the real PostgreSQL tests
# (DRIFTREAD_TEST_DATABASE_URL). A test that needs DNS still patches
# socket.getaddrinfo itself, which replaces this guard for that test.
_LOOPBACK_NAMES = {"localhost", "::1", "ip6-localhost"}


def _is_loopback(host) -> bool:
    if host is None:
        return True
    if isinstance(host, bytes):
        host = host.decode("ascii", "replace")
    return isinstance(host, str) and (host in _LOOPBACK_NAMES or host.startswith("127."))


class NetworkBlockedInTests(socket.gaierror):
    """A gaierror, so fetch code treats an unmocked lookup the same way it
    treats a name that does not resolve, as it would on an offline machine."""


_real_getaddrinfo = socket.getaddrinfo
_real_connect = socket.socket.connect
_real_connect_ex = socket.socket.connect_ex


def _is_ip_literal(host) -> bool:
    if isinstance(host, bytes):
        host = host.decode("ascii", "replace")
    try:
        ipaddress.ip_address(host)
    except (TypeError, ValueError):
        return False
    return True


def _guarded_getaddrinfo(host, *args, **kwargs):
    # An IP literal resolves locally with no lookup; the connect guard below
    # still stops any traffic to it.
    if not _is_loopback(host) and not _is_ip_literal(host):
        raise NetworkBlockedInTests(f"test tried to resolve {host!r}; mock the fetch instead")
    return _real_getaddrinfo(host, *args, **kwargs)


def _target_allowed(address) -> bool:
    # AF_UNIX sockets (a str path) are local by definition.
    return not isinstance(address, tuple) or _is_loopback(address[0])


def _guarded_connect(self, address):
    if not _target_allowed(address):
        raise NetworkBlockedInTests(f"test tried to connect to {address!r}; mock the fetch instead")
    return _real_connect(self, address)


def _guarded_connect_ex(self, address):
    if not _target_allowed(address):
        raise NetworkBlockedInTests(f"test tried to connect to {address!r}; mock the fetch instead")
    return _real_connect_ex(self, address)


socket.getaddrinfo = _guarded_getaddrinfo
socket.socket.connect = _guarded_connect
socket.socket.connect_ex = _guarded_connect_ex


@pytest.fixture
def mock_db():
    return MagicMock()


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    """rate_limit._hits is process-global state shared across every test via
    the single imported module — without clearing it, an earlier test's
    requests count toward a later test's quota (they share TestClient's fixed
    fake client IP), making rate-limit assertions order-dependent."""
    from rate_limit import _hits

    _hits.clear()
    yield


@pytest.fixture
def client(mock_db):
    """TestClient with database.get_client overridden via FastAPI's
    dependency_overrides — patching the function with a MagicMock breaks
    FastAPI introspection (MagicMock's signature is *args, **kwargs)."""
    from main import app
    from database import get_client

    app.dependency_overrides[get_client] = lambda: mock_db
    try:
        with TestClient(app) as c:
            yield c, mock_db
    finally:
        app.dependency_overrides.pop(get_client, None)


@pytest.fixture(autouse=True)
def _no_runtime_overrides(monkeypatch):
    """Admin runtime overrides (services/runtime_config.py) are process-global
    and loaded from the database by the worker and API loops. Tests start with
    none, and `load` is a no-op so a loop under test never reaches the network;
    tests of the loader call `runtime_config.read_overrides` directly."""
    from services import runtime_config

    runtime_config.set_overrides({})
    monkeypatch.setattr(runtime_config, "load", lambda db: None)
    yield
    runtime_config.set_overrides({})


@pytest.fixture(autouse=True)
def _no_second_factors(monkeypatch):
    """Token tests use made-up accounts with no MFA factors. Without this every
    aal1 token would look up auth.mfa_factors over DATABASE_URL; tests of that
    rule replace this function again or call services.mfa directly."""
    import auth
    from services import mfa

    mfa.clear_cache()
    monkeypatch.setattr(auth, "_has_verified_factor", lambda user_id: False)
    yield
    mfa.clear_cache()
