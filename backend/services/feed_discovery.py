"""Auto-discover RSS / Atom feeds from any URL.

Strategy (in order):
1. Fetch HTML, parse <link rel="alternate" type="application/rss+xml|atom+xml">.
2. Try a list of well-known fallback paths (/feed, /rss, /atom.xml, ...).
3. Validate each candidate by attempting to parse it with rss_parser.

SSRF protection is applied: private / loopback / link-local addresses are rejected.
"""
from __future__ import annotations
import asyncio
import concurrent.futures
import ipaddress
import re
import socket
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from env_utils import env_str
from rss_parser import ParsedFeed, parse_feed
from services.source_identity import is_comment_feed


# A crawl-policy predicate: given the URL about to be fetched, may we fetch it?
# Evaluated at the single fetch choke point below, on the initial URL *and* every
# redirect hop. This is where denylists and robots.txt checks belong — the
# autonomous discovery loop installs one (see services/discovery_probe.py), while
# user-triggered discovery passes None and behaves exactly as before.
#
# It is NOT a security boundary against private addresses: validate_fetch_url()
# is, and it always runs first.
AllowUrl = Callable[[str], Awaitable[bool]]

# Declared <link rel="alternate"> types worth validating. application/rdf+xml
# is RSS 1.0 and application/feed+json is JSON Feed; rss_parser reads both.
# Plain application/json is left out here: WordPress declares its REST API
# that way on every page, and those links would crowd out the real feed
# under the candidate cap.
FEED_CONTENT_TYPES = (
    "application/rss+xml", "application/atom+xml", "application/rdf+xml",
    "application/feed+json", "application/xml", "text/xml",
)
# A fetched URL that answers with one of these is tried as a feed directly;
# JSON Feeds are commonly served as plain application/json. parse_feed
# rejects anything that isn't a feed.
FEED_RESPONSE_TYPES = FEED_CONTENT_TYPES + ("application/json",)
FALLBACK_PATHS = ("/feed", "/rss", "/rss.xml", "/atom.xml", "/feed.xml", "/index.xml", "/feed/")
# One cap for every fetch. discover_feeds's first request serves double
# duty — the URL may turn out to be a feed or an HTML page — so the cap
# has to be chosen before the content type is known, and the feed limit
# is the one that has to hold.
MAX_FEED_BYTES = 5 * 1024 * 1024  # 5 MiB
# A real page's declared alternate feed links realistically number in the
# single digits. Without a cap, a page crafted for the fully public,
# unauthenticated POST /api/discover could pad <head> with thousands of
# <link rel="alternate"> tags, each one costing an outbound validation fetch
# in discover_feeds() below and, since #25, a DB lookup in routers/discover.py
# — turning one cheap request into an unbounded pile of outbound/DB work.
# Same technique as link_harvest.py's MAX_ANCHORS_PER_DOC, applied at the
# same choke point (_extract_feed_links) so every downstream consumer of its
# output is bounded by construction, not by remembering to cap it themselves.
MAX_FEED_LINK_CANDIDATES = 50
# PinnedTransport tries at most this many resolved addresses per fetch. Each
# attempt gets its own full connect timeout, so an attacker-controlled DNS
# answer with many public-but-unreachable addresses could otherwise turn one
# request into address_count x timeout of hung connection time. 2 covers the
# realistic dual-stack case (one AAAA, one A) this exists for.
MAX_PINNED_CONNECT_ATTEMPTS = 2
# socket.getaddrinfo() has no cooperative cancellation point, so
# asyncio.wait_for() timing out a resolution (see _resolve_pinned_ips) only
# ever stops *waiting* on it — the blocking call keeps running in whatever
# thread it was submitted to until the OS resolver itself gives up, often far
# past our own timeout. asyncio.to_thread() always submits to the process-
# wide default executor, which every other blocking call in the app shares;
# a pile of abandoned lookups (attacker-controlled, slow/unresponsive DNS,
# submitted once per candidate feed link and fallback path from the public
# /api/discover) could occupy every thread in that shared pool, stalling
# unrelated blocking work elsewhere in the app too. Resolving through a
# small, dedicated executor instead confines that occupancy to DNS
# resolution alone — it doesn't make the abandoned lookups go away (nothing
# short of real async DNS can), but it stops them from starving anything
# outside this one bounded pool.
DNS_RESOLVER_MAX_WORKERS = 8
_dns_resolver_executor = concurrent.futures.ThreadPoolExecutor(
    max_workers=DNS_RESOLVER_MAX_WORKERS, thread_name_prefix="pinned-dns-resolve"
)
# validate_fetch_url() has no in-flight httpx request to borrow a connect
# timeout from (it runs before any client/request exists — some callers, like
# routers/opml.py's per-outline loop, don't even have a timeout variable in
# scope) — see the module docstring on _is_safe_host for why it needs a bound
# at all. 10s matches the shorter end of the fetch timeouts already in use
# elsewhere (discover_feeds's 12s, fetch_and_parse's 15s) without being
# fetch-specific itself.
DNS_VALIDATION_TIMEOUT_SECONDS = 10.0


@dataclass
class DiscoveryCandidate:
    feed_url: str
    title: str | None
    website_url: str | None
    # The newest few item titles from the validation fetch, so a reader can
    # tell what a feed carries before importing it. Third-party text.
    sample_titles: tuple[str, ...] = ()


SAMPLE_TITLE_COUNT = 3
_SAMPLE_TITLE_CHARS = 200


# Link titles that only name the format ("RSS", "Atom 1.0", "RSS Feed"):
# the feed's own channel title says more.
_GENERIC_LINK_TITLE = re.compile(
    r"(?:rss|atom|feed|xml|json)(?:[\s:/\-]*(?:rss|atom|feed|xml|json|\d+(?:\.\d+)?))*",
    re.IGNORECASE,
)


def _candidate_title(link_title: str | None, parsed: ParsedFeed) -> str | None:
    title = (link_title or "").strip()
    if not title or _GENERIC_LINK_TITLE.fullmatch(title):
        return parsed.title or title or None
    return title


def _same_feed_key(parsed: ParsedFeed) -> tuple | None:
    """What two advertised alternates share when they are one feed in two
    formats (feed.xml and feed.atom): the channel title and the newest item
    titles. None when there are no items to compare."""
    samples = _sample_titles(parsed)
    if not samples:
        return None
    return (" ".join((parsed.title or "").split()).casefold(), samples)


def _sample_titles(parsed: ParsedFeed) -> tuple[str, ...]:
    titles = (" ".join((a.title or "").split())[:_SAMPLE_TITLE_CHARS] for a in parsed.articles)
    return tuple(t for t in titles if t and t != "Untitled")[:SAMPLE_TITLE_COUNT]


@dataclass(frozen=True)
class CappedResponse:
    """A fetch result plus the bits conditional GET needs: the status (to spot
    304) and the validators to replay on the next poll.
    """
    status_code: int
    text: str
    content_type: str
    etag: str | None = None
    last_modified: str | None = None

    @property
    def not_modified(self) -> bool:
        return self.status_code == 304


class DiscoveryError(Exception):
    pass


# DiscoveryError messages are written for logs and tests (English, with the
# host or limit in them). What a reader sees (/discover, OPML import results)
# is this instead, matched on the message's fixed prefix; anything
# unrecognised falls back to a generic line rather than echoing the text.
_DISCOVERY_MESSAGES: tuple[tuple[str, str], ...] = (
    ("Empty URL", "請輸入網址"),
    ("Unsupported scheme", "只支援 http 與 https 網址"),
    ("URL missing host", "網址缺少網域"),
    ("Refusing to", "這個網址指向內部網路，不能抓取"),
    ("DNS resolution", "找不到這個網域，請確認網址是否正確"),
    ("Blocked by crawl policy", "這個網站不允許抓取"),
    ("Response exceeds", "網頁太大，無法分析"),
    ("Too many redirects", "網址轉址太多次，無法分析"),
    ("Redirect", "網址轉址不完整，無法分析"),
)


def reader_message(error: DiscoveryError) -> str:
    text = str(error)
    for prefix, message in _DISCOVERY_MESSAGES:
        if text.startswith(prefix):
            return message
    return "無法分析這個網址"


class _CommentFeedExcluded(DiscoveryError):
    """A terminal discovery exclusion, not a transient fetch failure."""


def user_agent() -> str:
    """The User-Agent for every outbound fetch — discovery and feed ingestion
    alike. rss_parser.fetch_and_parse() uses this too, so DISCOVERY_USER_AGENT
    applies to /discover/import, admin import/refresh and OPML import, not
    just candidate discovery.
    """
    return env_str("DISCOVERY_USER_AGENT", "Driftread/1.0")


async def _is_safe_host(host: str, timeout: float | None = None) -> bool:
    """Resolve `host` and reject it if any answer is private/loopback/etc.

    Runs socket.getaddrinfo() through the same dedicated _dns_resolver_executor
    _resolve_pinned_ips() uses, rather than calling it directly on the event
    loop. validate_fetch_url() (the only caller) runs at the very start of
    every fetch path, including the fully public, unauthenticated
    POST /api/discover — a synchronous call here would stall the *entire*
    event loop, not just this request, for however long an attacker-controlled
    or slow-to-answer DNS server takes to respond, once per call. This mirrors
    _resolve_pinned_ips's reasoning exactly; that fix (SECURITY.md round 7)
    only ever covered the *second*, pin-and-connect lookup PinnedTransport
    performs, not this earlier gate.
    """
    if not host:
        return False
    loop = asyncio.get_running_loop()
    try:
        infos = await asyncio.wait_for(
            loop.run_in_executor(_dns_resolver_executor, socket.getaddrinfo, host, None),
            timeout,
        )
    except (socket.gaierror, UnicodeError):
        # UnicodeError: a malformed host (e.g. a DNS label > 63 bytes) fails
        # idna encoding before any lookup is attempted — not a gaierror.
        return False
    except TimeoutError:
        return False
    for info in infos:
        ip_str = info[4][0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            return False
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
            return False
    return True


async def validate_fetch_url(url: str, timeout: float | None = DNS_VALIDATION_TIMEOUT_SECONDS) -> str:
    """Normalize a user-supplied URL and reject private/loopback/link-local
    hosts. Any code path that fetches an arbitrary URL supplied by a client
    (feed discovery, manual import, OPML import, admin refresh) must call
    this before making the request — otherwise it's an SSRF vector.
    """
    if not url:
        raise DiscoveryError("Empty URL")
    # Case-insensitive per RFC 3986 (schemes aren't case-sensitive) — a
    # mixed-case scheme like "HTTP://" must not fall through to the
    # https:// prepend below, which would corrupt it into a bogus URL
    # whose "hostname" is the literal string "http".
    if not url.lower().startswith(("http://", "https://")):
        url = "https://" + url
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise DiscoveryError(f"Unsupported scheme: {parsed.scheme}")
    if not parsed.netloc:
        raise DiscoveryError("URL missing host")
    if not await _is_safe_host(parsed.hostname or "", timeout):
        raise DiscoveryError("Refusing to fetch private/loopback address")
    return url


async def _resolve_pinned_ips(host: str, timeout: float | None = None) -> list[str]:
    """Resolve `host` and return every IP that passed the same private/
    loopback/etc checks as _is_safe_host — for PinnedTransport to connect to
    directly, trying them in order.

    `timeout`, when given, bounds the resolution itself — PinnedTransport
    passes the request's configured connect timeout (see handle_async_request
    below). Before pin-and-connect, httpcore performed its own connect-time
    DNS lookup *inside* the connect deadline, so an attacker-controlled or
    merely slow-to-answer hostname could only ever stall a fetch by up to
    that deadline. Resolving separately here, via asyncio.to_thread(), has no
    deadline of its own — an unbounded await would let such a host stall
    POST /api/discover for however long the system resolver takes to give up
    (often far longer than the client's configured timeout), once per
    candidate feed link and fallback path.

    validate_fetch_url() and the actual TCP connection each used to do their
    own independent socket.getaddrinfo() for the same hostname (the former to
    decide whether to proceed, httpcore internally for the latter). A DNS
    answer with a short TTL or multiple A/AAAA records can differ between the
    two lookups — the classic DNS-rebinding bypass documented in
    docs/SECURITY.md (#22's known limitation, elaborated in #24 point 2): a
    public IP can pass validation while a private one is what's actually
    connected to. Reusing *this* function's single resolution as the connect
    targets (via PinnedTransport below) closes that gap by construction —
    there is no second, independent lookup left to disagree with the first.

    Returns the *whole* validated list, not just one address, so a dual-stack
    host isn't reduced to a single attempt: connecting to plain (unpinned)
    httpx/httpcore already falls back across every getaddrinfo() result in
    order, and only trying address[0] here would silently drop that fallback
    — e.g. an AAAA record picked first in an environment with broken IPv6
    would fail outright instead of falling back to a working A record.

    Runs socket.getaddrinfo() in a thread (via _dns_resolver_executor, see
    its module-level comment) rather than calling it directly: it's a
    blocking call, and this coroutine runs inside
    PinnedTransport.handle_async_request(), invoked once per candidate feed
    link and fallback path in discover_feeds() — called directly from the
    fully public, unauthenticated POST /api/discover. A synchronous call
    here would stall the *entire* event loop (every other in-flight request,
    not just this one) for however long an attacker-controlled or slow DNS
    server takes to answer, repeated once per candidate.
    """
    loop = asyncio.get_running_loop()
    try:
        infos = await asyncio.wait_for(
            loop.run_in_executor(_dns_resolver_executor, socket.getaddrinfo, host, None),
            timeout,
        )
    except (socket.gaierror, UnicodeError):
        raise DiscoveryError(f"DNS resolution failed for {host!r}")
    except TimeoutError:
        raise DiscoveryError(f"DNS resolution timed out for {host!r}")
    # Reject the whole host if *any* resolved address is unsafe, not just the
    # ones we'd try to connect to — same conservative stance as _is_safe_host
    # (a host that can answer with a private address under some resolution is
    # treated as unsafe outright, not just "unsafe on the record we happened
    # to try first").
    ips: list[str] = []
    for info in infos:
        ip_str = info[4][0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            raise DiscoveryError(f"DNS resolution returned an invalid address for {host!r}")
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
            raise DiscoveryError(f"Refusing to connect {host!r} to private/loopback address")
        if ip_str not in ips:
            ips.append(ip_str)
    if not ips:
        raise DiscoveryError(f"DNS resolution returned no addresses for {host!r}")
    return ips


def _pick_pinned_ips(ips: list[str], limit: int) -> list[str]:
    """Choose up to `limit` addresses to try, from `ips` in
    _resolve_pinned_ips()'s original (resolver-returned) order, but
    interleaved by address family first.

    A plain ips[:limit] would fail the exact case PinnedTransport's fallback
    exists for: a host whose resolver lists two or more AAAA records before
    any A record would have every slot in the attempt budget taken by IPv6,
    silently dropping the IPv4 fallback again in an environment where IPv6
    doesn't actually work. Round-robining by family (first-seen family
    first, preserving each family's internal order) guarantees every family
    present gets a slot before any family gets a second one.
    """
    by_family: dict[int, list[str]] = {}
    families_in_order: list[int] = []
    for ip in ips:
        version = ipaddress.ip_address(ip).version
        if version not in by_family:
            by_family[version] = []
            families_in_order.append(version)
        by_family[version].append(ip)

    picked: list[str] = []
    while len(picked) < limit and any(by_family[v] for v in families_in_order):
        for version in families_in_order:
            if by_family[version]:
                picked.append(by_family[version].pop(0))
                if len(picked) >= limit:
                    break
    return picked


class PinnedTransport(httpx.AsyncHTTPTransport):
    """The real transport used for every outbound fetch (see ssrf_safe_client
    below) — connects to one of the exact IPs _resolve_pinned_ips() just
    validated, instead of handing httpcore a hostname it would resolve again
    on its own. The Host header and TLS SNI still use the original hostname
    (the former was already set from it when httpx built the request, before
    any transport runs; the latter is set explicitly below), so this is
    transparent to the server — only the connect target is pinned. Every
    request in this project is a bodyless GET (see fetch_with_cap_response),
    so retrying the same Request object across addresses is safe — there is
    no request stream that a failed attempt could have partially consumed.

    Only MAX_PINNED_CONNECT_ATTEMPTS validated addresses are ever tried,
    chosen via _pick_pinned_ips() so both address families get a slot before
    either gets a second one. Each attempt below gets the *full* configured
    connect timeout
    independently (there's no cheap, safe-to-implement-blind way to share a
    single deadline across attempts here — httpx's per-request timeout
    override needs the extension dict shape gotten exactly right, and this
    project has no way to exercise that against a real network stack before
    it ships), so an uncapped attempt count would let a hostname resolving to
    many public-but-unreachable addresses (attacker-controlled DNS, since the
    resolution runs on every fetch, including ones the fully public
    /api/discover endpoint triggers) turn one request into roughly
    address_count × timeout of hung connection time. Capping the attempt
    count bounds that to a small constant instead, while still covering the
    realistic dual-stack case this fallback exists for (one AAAA, one A).
    """

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        original_host = request.url.host
        original_url = request.url
        # request.extensions["timeout"] is the dict httpx.Client.build_request()
        # attaches to every request (Timeout.as_dict() — connect/read/write/pool
        # keys), the same configured timeout httpcore's own connect-time DNS
        # lookup used to be bounded by. Reusing its "connect" value here bounds
        # this resolution the same way; a request without that extension (e.g.
        # one built by hand in a test) resolves unbounded, same as before this
        # existed.
        connect_timeout = (request.extensions.get("timeout") or {}).get("connect")
        ips = _pick_pinned_ips(
            await _resolve_pinned_ips(original_host, connect_timeout),
            MAX_PINNED_CONNECT_ATTEMPTS,
        )
        last_error: httpx.TransportError | None = None
        try:
            for ip in ips:
                request.url = original_url.copy_with(host=ip)
                request.extensions = {**request.extensions, "sni_hostname": original_host}
                try:
                    return await super().handle_async_request(request)
                except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
                    # Only a connect-stage failure warrants trying the next
                    # address — anything past that point (read/write timeout,
                    # HTTP-level error) isn't an address-reachability problem and
                    # retrying it against a different IP wouldn't fix it. Both
                    # exceptions are needed: httpx.ConnectTimeout is a sibling of
                    # ConnectError, not a subclass of it (they hang off
                    # TimeoutException vs NetworkError respectively), and a
                    # connect-stage timeout — packets silently dropped rather than
                    # actively refused — is the more common real-world shape of
                    # exactly the "broken IPv6 route" case this fallback exists
                    # for, not the exception thrown for an address that's merely
                    # unreachable.
                    last_error = exc
                    continue
            assert last_error is not None  # ips is non-empty; the loop always runs >=1 time
            raise last_error
        finally:
            # The caller (httpx.Client._send_single_request) sets
            # response.request = request and *then* extracts Set-Cookie
            # headers from the response using response.request.url's host as
            # the cookie domain — after this method returns, not before. A
            # finally block runs before a `return` actually hands control
            # back, so restoring request.url here (undoing the per-attempt
            # rewrite above) guarantees the caller only ever observes the
            # original hostname, never the pinned IP. Without this, a
            # Set-Cookie on this response would be filed under the IP, and
            # the next manual-redirect hop in fetch_with_cap_response() (same
            # client, request built against the real hostname) wouldn't find
            # it — breaking any site that gates a redirect chain on a cookie
            # set earlier in it (e.g. a bot-challenge cookie).
            request.url = original_url


def ssrf_safe_client(**kwargs) -> httpx.AsyncClient:
    """The only way any code in this project should construct an AsyncClient
    for fetching an externally-supplied URL — wires in PinnedTransport so the
    DNS resolution that validated a host is the same resolution the TCP
    connection actually uses. Tests override this at the `httpx.AsyncClient`
    patch point same as before (see tests/test_feed_discovery.py's
    _mock_client_factory): MockTransport always overwrites `transport`, so
    this default never reaches a mocked client.

    Also defaults keep-alive connection reuse off (`Limits(
    max_keepalive_connections=0)`). PinnedTransport rewrites request.url's
    host to the resolved IP before delegating to the real transport, which
    means httpcore's connection-pool key is that IP too — so two *different*
    hostnames that happen to resolve to the same shared-hosting/CDN IP would
    collide in the pool, and a request for the second could be sent over a
    connection whose TLS session (and SNI) was established for the first.
    Disabling reuse means no connection ever outlives the single request it
    was opened for, so there is nothing left in the pool for a later request
    — to any hostname — to collide with.

    None of the current callers pass other transport-level kwargs (verify,
    cert, http2, proxy...) — if one ever needs to, it must go to
    PinnedTransport(...) instead of here, since httpx.AsyncClient silently
    ignores `limits` (and verify/cert/http2/proxy) once an explicit
    `transport` is supplied — it only applies them when *it* constructs the
    default transport itself. That's why `limits` below is threaded into
    PinnedTransport(...) directly rather than passed alongside `transport` in
    kwargs.

    `trust_env=False` is the one client-level kwarg that still matters with
    an explicit transport: unlike `limits`/`verify`/`cert`, httpx.AsyncClient
    consults `trust_env` for its own environment-proxy mounting (HTTP_PROXY /
    HTTPS_PROXY / ALL_PROXY / NO_PROXY) independently of transport
    construction, and a mounted proxy transport for a matching URL wins over
    `self._transport` — i.e. over PinnedTransport — bypassing the pinning
    this whole module exists for on any deployment that happens to have one
    of those env vars set (this project documents none of them; an operator
    could still export one at the container/host level without touching
    Driftread's own .env). Explicitly opting out removes the ambiguity
    rather than relying on exactly how httpx resolves that precedence.
    Revisit only alongside actually implementing proxy-aware pinning, not by
    flipping this back to the default.
    """
    kwargs.setdefault(
        "transport",
        PinnedTransport(limits=httpx.Limits(max_keepalive_connections=0)),
    )
    kwargs.setdefault("trust_env", False)
    return httpx.AsyncClient(**kwargs)


async def fetch_with_cap_response(
    client: httpx.AsyncClient,
    url: str,
    max_bytes: int,
    max_redirects: int = 5,
    extra_headers: dict[str, str] | None = None,
    allow_url: AllowUrl | None = None,
) -> CappedResponse:
    """Fetch `url`, capping bytes read, and return status + body + validators.

    `client` must be constructed with follow_redirects=False — redirects are
    followed manually here, re-validating each hop's host, so a public URL
    can't use a redirect to reach a private/internal target (a safe initial
    host is not enough on its own, since the SSRF guard only ever inspects
    the URL that's about to be fetched).

    `extra_headers` carries per-request headers the shared client can't hold —
    conditional-GET validators (If-None-Match / If-Modified-Since) differ per
    feed, so they can't live on the client's default headers.

    `allow_url`, when given, is consulted for the initial URL and again for every
    redirect target. Placing it here rather than at each call site is what makes
    a host denylist actually hold: the denylist is checked against the host we
    harvested, but a 3xx can hand off anywhere (blog.example.com -> facebook.com,
    or any shortener), and up to five hops per request means five chances to
    escape a per-call-site check.
    """
    # The initial URL is validated here, not just redirect hops, because not
    # every caller supplies a URL a client typed: _validate_feed() below
    # fetches candidates lifted out of remote HTML (<link rel="alternate">
    # hrefs, which may be absolute and point anywhere). Validating per call
    # site had already been forgotten once for that path, so the guard lives
    # at the single choke point every fetch goes through instead. Re-checking
    # an already-validated URL only costs one extra DNS lookup.
    current_url = await validate_fetch_url(url)
    for _ in range(max_redirects + 1):
        # After the SSRF gate, never before it: crawl policy is a layer stacked
        # on top of the security boundary, not a replacement for it. Inside the
        # loop so the initial URL and each redirect hop are both covered by this
        # one call.
        if allow_url is not None and not await allow_url(current_url):
            raise DiscoveryError("Blocked by crawl policy")
        async with client.stream("GET", current_url, headers=extra_headers) as resp:
            # Must precede the redirect branch: httpx's is_redirect is True for
            # *any* 3xx, so a 304 would otherwise be treated as a redirect and
            # rejected for its (correctly) missing Location header. It also
            # slips past raise_for_status, which only fires on 4xx/5xx — so
            # without this branch the empty body would reach parse_feed and
            # surface as "malformed XML" rather than the no-change it is.
            if resp.status_code == 304:
                return CappedResponse(
                    status_code=304,
                    text="",
                    content_type=resp.headers.get("content-type", ""),
                    etag=resp.headers.get("etag"),
                    last_modified=resp.headers.get("last-modified"),
                )
            if resp.is_redirect:
                location = resp.headers.get("location")
                if not location:
                    raise DiscoveryError(f"Redirect ({resp.status_code}) missing Location header")
                current_url = await validate_fetch_url(
                    str(httpx.URL(current_url).join(location))
                )
                continue
            resp.raise_for_status()
            ctype = resp.headers.get("content-type", "")
            chunks: list[bytes] = []
            size = 0
            async for chunk in resp.aiter_bytes():
                chunks.append(chunk)
                size += len(chunk)
                if size > max_bytes:
                    raise DiscoveryError(f"Response exceeds {max_bytes} bytes")
            body = b"".join(chunks)
            encoding = resp.encoding or "utf-8"
            try:
                text = body.decode(encoding, errors="replace")
            except LookupError:
                text = body.decode("utf-8", errors="replace")
            return CappedResponse(
                status_code=resp.status_code,
                text=text,
                content_type=ctype,
                etag=resp.headers.get("etag"),
                last_modified=resp.headers.get("last-modified"),
            )
    raise DiscoveryError(f"Too many redirects (> {max_redirects})")


async def fetch_with_cap(
    client: httpx.AsyncClient,
    url: str,
    max_bytes: int,
    max_redirects: int = 5,
    allow_url: AllowUrl | None = None,
) -> tuple[str, str]:
    """Return (text, content_type). Caps bytes read.

    Thin wrapper over fetch_with_cap_response for the unconditional callers
    (discovery, manual/OPML import) that only ever want the body.

    Public (not a leading-underscore name) because rss_parser.fetch_and_parse
    calls this too, for the same streaming byte cap — a bare httpx client.get()
    buffers the entire response in memory with no limit.
    """
    resp = await fetch_with_cap_response(
        client, url, max_bytes, max_redirects=max_redirects, allow_url=allow_url
    )
    if resp.not_modified:
        # No validators were sent, so a 304 here is the server violating the
        # spec. Fail loudly rather than hand back an empty body that would
        # resurface downstream as a confusing "malformed feed XML".
        raise DiscoveryError("Unexpected 304 for an unconditional request")
    return resp.text, resp.content_type


def _extract_feed_links(html: str, base_url: str) -> list[DiscoveryCandidate]:
    soup = BeautifulSoup(html, "html.parser")
    candidates: list[DiscoveryCandidate] = []
    seen: set[str] = set()
    # Cap qualifying candidates, not the raw <link> tags scanned: BeautifulSoup
    # has already parsed the whole (byte-capped) document by the time find_all
    # returns anything, so limiting the scan itself (find_all(..., limit=...))
    # buys no real cost saving — it only risks stopping before the actual feed
    # declaration on a page whose <head> happens to list many ordinary
    # stylesheet/icon/preload <link> tags first. Capping on candidates found
    # keeps the bound that matters (outbound validation fetches downstream in
    # discover_feeds(), DB lookups in routers/discover.py) without that
    # false-negative.
    for link in soup.find_all("link"):
        if len(candidates) >= MAX_FEED_LINK_CANDIDATES:
            break
        rel = link.get("rel") or []
        if isinstance(rel, str):
            rel = [rel]
        if "alternate" not in [r.lower() for r in rel]:
            continue
        ctype = (link.get("type") or "").lower()
        if not any(ft in ctype for ft in FEED_CONTENT_TYPES):
            continue
        href = link.get("href")
        if not href:
            continue
        feed_url = urljoin(base_url, href)
        if feed_url in seen or is_comment_feed(feed_url):
            continue
        seen.add(feed_url)
        candidates.append(
            DiscoveryCandidate(
                feed_url=feed_url,
                title=link.get("title"),
                website_url=base_url,
            )
        )
    return candidates


async def _validate_feed(
    client: httpx.AsyncClient,
    feed_url: str,
    delay_seconds: float = 0.0,
    allow_url: AllowUrl | None = None,
) -> ParsedFeed | None:
    # Sleeping here rather than at each of discover_feeds' loops is what makes
    # "pause between requests, but not before the first one" fall out for free:
    # discover_feeds' own initial fetch is the only request that doesn't come
    # through this function.
    if delay_seconds > 0:
        await asyncio.sleep(delay_seconds)
    try:
        text, ctype = await fetch_with_cap(
            client, feed_url, MAX_FEED_BYTES, allow_url=allow_url
        )
        return parse_feed(text)
    except (httpx.HTTPError, DiscoveryError, ValueError):
        return None


async def discover_feeds(
    url: str,
    timeout: float = 12.0,
    delay_seconds: float = 0.0,
    allow_url: AllowUrl | None = None,
    raise_on_fetch_error: bool = False,
) -> list[DiscoveryCandidate]:
    """Discover candidate feeds for a URL. Returns list (possibly empty).

    `delay_seconds` paces the requests this call makes against the one host it is
    probing (a full run is the initial page plus up to seven well-known feed
    paths), and `allow_url` gates every one of them. Both default to off so
    user-triggered discovery via POST /api/discover is unchanged; the autonomous
    loop supplies them.

    `raise_on_fetch_error` decides what `[]` means. By default the initial fetch
    failing is absorbed into an empty result, which is right for a person who
    pasted a URL — they just want "nothing found". An unattended caller needs the
    difference, because "this site has no feed" is terminal while "this site is
    down" must be retried; passing True re-raises instead, leaving `[]` to mean
    no eligible article feed (including an explicitly excluded comment feed).
    """
    safe_url = await validate_fetch_url(url, timeout=timeout)
    if is_comment_feed(safe_url):
        return []

    async def allow_article_feed(candidate_url: str) -> bool:
        # Discovery excludes explicit comment endpoints before fetching, also
        # when a generic /feed alias redirects there. Keep this scoped to
        # discovery: the shared fetch helper also serves existing catalog feeds.
        if is_comment_feed(candidate_url):
            raise _CommentFeedExcluded("Comment feeds are excluded from discovery")
        return allow_url is None or await allow_url(candidate_url)

    headers = {"User-Agent": user_agent(), "Accept": "text/html,application/xhtml+xml,*/*"}

    async with ssrf_safe_client(
        follow_redirects=False, timeout=timeout, headers=headers
    ) as client:
        # The pause applies before the *first* request too. The autonomous caller
        # has just fetched this host's robots.txt, so without it the advertised
        # per-host interval wouldn't cover the robots-to-homepage transition —
        # the two requests would go out back to back.
        if delay_seconds > 0:
            await asyncio.sleep(delay_seconds)

        # 1. Maybe the URL itself is already a feed.
        try:
            text, ctype = await fetch_with_cap(
                client, safe_url, MAX_FEED_BYTES, allow_url=allow_article_feed
            )
        except _CommentFeedExcluded:
            return []
        except (httpx.HTTPError, DiscoveryError):
            if raise_on_fetch_error:
                raise
            return []

        if any(ft in ctype.lower() for ft in FEED_RESPONSE_TYPES):
            try:
                parsed = parse_feed(text)
                return [
                    DiscoveryCandidate(
                        feed_url=safe_url,
                        title=parsed.title,
                        website_url=parsed.website_url,
                        sample_titles=_sample_titles(parsed),
                    )
                ]
            except ValueError:
                pass

        # 2. Parse HTML <link rel="alternate"> tags.
        candidates = _extract_feed_links(text, safe_url)

        # 3. Validate each candidate; keep working ones with parsed metadata.
        # A page that advertises one feed in two formats yields one candidate.
        validated: list[DiscoveryCandidate] = []
        seen_feeds: set[tuple] = set()
        for c in candidates:
            parsed = await _validate_feed(
                client, c.feed_url, delay_seconds, allow_article_feed
            )
            if parsed:
                key = _same_feed_key(parsed)
                if key is not None:
                    if key in seen_feeds:
                        continue
                    seen_feeds.add(key)
                validated.append(
                    DiscoveryCandidate(
                        feed_url=c.feed_url,
                        title=_candidate_title(c.title, parsed),
                        website_url=parsed.website_url or safe_url,
                        sample_titles=_sample_titles(parsed),
                    )
                )
        if validated:
            return validated

        # 4. Fallback: try well-known paths. They are alternate addresses for
        #    the site's main feed (/feed and /rss usually serve the same items),
        #    so the first one that works is the answer.
        parsed_url = urlparse(safe_url)
        root = f"{parsed_url.scheme}://{parsed_url.netloc}"
        for path in FALLBACK_PATHS:
            candidate_url = urljoin(root, path)
            parsed = await _validate_feed(
                client, candidate_url, delay_seconds, allow_article_feed
            )
            if parsed:
                return [
                    DiscoveryCandidate(
                        feed_url=candidate_url,
                        title=parsed.title,
                        website_url=parsed.website_url or root,
                        sample_titles=_sample_titles(parsed),
                    )
                ]
        return validated
