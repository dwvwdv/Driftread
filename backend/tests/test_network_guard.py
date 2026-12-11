"""The suite blocks outbound network (see tests/conftest.py) so a test that
forgets to mock a fetch fails at once instead of depending on the internet."""
import socket

import pytest

from tests.conftest import NetworkBlockedInTests


def test_external_dns_is_blocked():
    with pytest.raises(NetworkBlockedInTests):
        socket.getaddrinfo("example.com", 443)


def test_external_connect_is_blocked():
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        with pytest.raises(NetworkBlockedInTests):
            sock.connect(("93.184.215.14", 443))
        with pytest.raises(NetworkBlockedInTests):
            sock.connect_ex(("93.184.215.14", 443))
    finally:
        sock.close()


def test_loopback_and_ip_literals_resolve_locally():
    assert socket.getaddrinfo("localhost", 5432)
    assert socket.getaddrinfo("127.0.0.1", 5432)
    # SSRF tests resolve literals such as the metadata address; that needs no
    # lookup, and connecting to it is still blocked above.
    assert socket.getaddrinfo("169.254.169.254", 80)


def test_blocked_dns_looks_like_an_unresolvable_name():
    # Fetch code catches gaierror around resolution, so an unmocked lookup
    # behaves as it would on an offline machine instead of escaping as some
    # other exception.
    assert issubclass(NetworkBlockedInTests, socket.gaierror)
