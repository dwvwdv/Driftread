from __future__ import annotations

from unittest.mock import patch
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pytest

from services import link_harvest
from services.link_harvest import (
    HostIndex,
    build_host_index,
    extract_anchor_hosts,
    harvest_due,
    harvest_one,
    is_denied_host,
    normalize_host,
    record_targets,
    select_due_harvest_feeds,
    site_key,
    summarize_harvest,
)
from tests.discovery_fakes import FakeDB as BaseFakeDB, FakeResult


class FakeDB(BaseFakeDB):
    def rpc(self, name, params):
        if name == "claim_blogroll_attempt":
            self.ops.append(("feeds", "claim_blogroll_attempt", (params,)))
            class Claim:
                def execute(inner):
                    now = datetime.now(timezone.utc)
                    for row in self.rows("feeds"):
                        if row["id"] != params["p_feed_id"]:
                            continue
                        last = row.get("last_blogroll_attempt_at")
                        if last and datetime.fromisoformat(last) > now - timedelta(hours=params["p_interval_hours"]):
                            return FakeResult(False)
                        row["last_blogroll_attempt_at"] = now.isoformat()
                        return FakeResult(True)
                    return FakeResult(False)
            return Claim()
        if name == "initialize_article_source_hash":
            self.ops.append(("articles", "initialize_article_source_hash", (params,)))
            class Initialize:
                def execute(inner):
                    count = 0
                    for row in self.rows("articles"):
                        if (row["feed_id"] == params["p_feed_id"] and row["url"] == params["p_url"]
                                and row.get("content_hash") is None
                                and row.get("content") == params["p_content"]
                                and row.get("summary") == params["p_summary"]):
                            row["content_hash"] = params["p_hash"]
                            count += 1
                    return FakeResult(count)
            return Initialize()
        if name == "mark_article_discovery":
            self.ops.append(("articles", "mark_article_discovery", (params,)))
            class Mark:
                def execute(inner):
                    now = datetime.now(timezone.utc)
                    marked = 0
                    for key, retry in (("p_done", False), ("p_retry", True)):
                        for mark in params[key]:
                            for row in self.rows("articles"):
                                if (row["feed_id"] == params["p_feed_id"] and row["url"] == mark["url"]
                                        and row.get("content_hash") == mark["hash"]):
                                    if retry:
                                        row["discovery_retry_at"] = (now + timedelta(hours=24)).isoformat()
                                    else:
                                        row.update(discovery_retry_at=None, discovery_extracted_hash=mark["hash"],
                                                   discovery_extracted_at=now.isoformat())
                                    marked += 1
                    return FakeResult(marked)
            return Mark()
        if name == "known_discovery_hosts":
            self.ops.append(("discovery_targets", "known_discovery_hosts", (params,)))
            class Known:
                def execute(inner):
                    from services.link_harvest import normalize_host
                    wanted = set(params["p_hosts"])
                    feed_hosts = sorted({h for r in self.rows("feeds") for h in
                                         (normalize_host(r.get("url")), normalize_host(r.get("website_url")))
                                         if h in wanted})
                    targets = {}
                    for r in self.rows("discovery_targets"):
                        if r.get("host") in wanted and r["host"] not in targets:
                            targets[r["host"]] = {"id": r["id"], "status": r.get("status")}
                    pending = sum(1 for r in self.rows("discovery_targets") if r.get("status") == "pending")
                    return FakeResult({"feed_hosts": feed_hosts, "targets": targets, "pending": pending})
            return Known()
        assert name == "pending_article_discovery"
        query = self.table("articles").select("*").eq("feed_id", params["p_feed_id"])
        class Pending:
            def execute(inner):
                rows = query.order("fetched_at").execute().data
                rows = [r for r in rows if not r.get("discovery_extracted_at") or
                        r.get("discovery_extracted_hash") != r.get("content_hash")]
                now = datetime.now(timezone.utc).isoformat()
                rows = [r for r in rows if not r.get("discovery_retry_at") or
                        r["discovery_retry_at"] <= now]
                return FakeResult(rows[:params["p_limit"]])
        return Pending()

FEED_ID = str(uuid4())
EMPTY_INDEX = HostIndex(feed_hosts=frozenset(), target_hosts={})


# ── normalize_host ───────────────────────────────────────────────────────────

@pytest.mark.parametrize(
    "url,expected",
    [
        ("https://example.com/post", "example.com"),
        ("http://EXAMPLE.com/", "example.com"),
        ("https://www.example.com/x", "example.com"),
        ("https://blog.example.com:8443/x", "blog.example.com"),
        ("https://user:pw@example.com/x", "example.com"),
        ("https://example.com.tw/", "example.com.tw"),
    ],
)
def test_normalize_host_normalizes(url, expected):
    assert normalize_host(url) == expected


@pytest.mark.parametrize(
    "url",
    [
        None, "", "   ",
        "mailto:someone@example.com",
        "javascript:alert(1)",
        "tel:+886123456",
        "data:text/html;base64,AAAA",
        "//example.com/scheme-relative",
        "/relative/path",
        "ftp://example.com/x",
        "https://192.168.0.1/x",          # IP literal
        "https://8.8.8.8/x",
        "https://[::1]/x",
        "https://localhost/x",            # dotless
        "https://intranet/x",
        "https://box.local/x",
        "https://svc.internal/x",
        "https://thing.onion/x",
        "https://a.test/x",
        "https://www.tw/",                # stripping www. would leave a dotless host
    ],
)
def test_normalize_host_rejects(url):
    assert normalize_host(url) is None


def test_normalize_host_rejects_oversized_labels():
    assert normalize_host("https://" + "a" * 64 + ".com/") is None
    assert normalize_host("https://" + ("a" * 60 + ".") * 5 + "com/") is None


# ── site_key / denylist ──────────────────────────────────────────────────────

@pytest.mark.parametrize(
    "host,expected",
    [
        ("example.com", "example.com"),
        ("blog.example.com", "example.com"),
        ("deep.blog.example.com", "example.com"),
        ("blog.example.com.tw", "example.com.tw"),
        ("someone.substack.com", "someone.substack.com"),
        ("user.github.io", "user.github.io"),
    ],
)
def test_site_key(host, expected):
    assert site_key(host) == expected


@pytest.mark.parametrize(
    "host",
    [
        "facebook.com", "m.facebook.com", "youtube.com", "github.com",
        "gist.github.com", "cdn.imgur.com", "en.wikipedia.org",
        "bit.ly", "medium.com", "substack.com", "wordpress.com",
    ],
)
def test_is_denied_host(host):
    assert is_denied_host(host) is True


@pytest.mark.parametrize(
    "host",
    ["example.com", "blog.example.com", "someone.substack.com", "user.github.io"],
)
def test_is_not_denied_host(host):
    assert is_denied_host(host) is False


def test_platform_apex_denied_but_subdomains_survive():
    """The asymmetry is deliberate: substack.com is a marketing site, but
    someone.substack.com is a real blog with a real feed."""
    assert is_denied_host("substack.com") is True
    assert is_denied_host("a.substack.com") is False
    assert site_key("a.substack.com") != site_key("b.substack.com")


# ── extract_anchor_hosts ─────────────────────────────────────────────────────

def test_extract_anchor_hosts_resolves_relative_and_skips_junk():
    html = """
      <a href="https://other.example.org/post">other</a>
      <a href="/relative">same site</a>
      <a href="mailto:x@y.com">mail</a>
      <a>no href</a>
      <a href="https://third.example.net/">third</a>
    """
    out = extract_anchor_hosts(html, "https://source.example.com/article")
    assert [h for h, _ in out] == [
        "other.example.org", "source.example.com", "third.example.net"
    ]


def test_extract_anchor_hosts_ignores_nofollow():
    """nofollow is a ranking directive, not a crawl directive — and blogroll
    links are frequently nofollowed, so honouring it would discard our best
    signal."""
    html = '<a href="https://friend.example.org/" rel="nofollow">friend</a>'
    assert [h for h, _ in extract_anchor_hosts(html)] == ["friend.example.org"]


def test_extract_anchor_hosts_caps_anchor_count(monkeypatch):
    monkeypatch.setattr(link_harvest, "MAX_ANCHORS_PER_DOC", 5)
    html = "".join(f'<a href="https://h{i}.example.com/">x</a>' for i in range(50))
    assert len(extract_anchor_hosts(html)) == 5


def test_extract_anchor_hosts_truncates_html(monkeypatch):
    """Only the first slice is parsed, so a huge full-text article can't stall the
    worker's event loop."""
    monkeypatch.setattr(link_harvest, "MAX_HARVEST_HTML_BYTES", 60)
    html = "<p>" + "x" * 100 + '</p><a href="https://late.example.com/">late</a>'
    assert extract_anchor_hosts(html) == []


@pytest.mark.parametrize("html", ["", None, "not html at all", "<<<>>>"])
def test_extract_anchor_hosts_survives_junk(html):
    assert extract_anchor_hosts(html) == []


# ── select_due_harvest_feeds ─────────────────────────────────────────────────

def test_select_due_harvest_feeds_matches_the_partial_index():
    db = FakeDB(feeds=[])
    select_due_harvest_feeds(db, 10)
    names = db.op_names("feeds")
    assert names == ["select", "is_", "lte", "order", "limit"]
    ops = dict((name, args) for name, args in db.ops_for("feeds"))
    assert ops["is_"] == ("archived_at", "null")
    assert ops["lte"][0] == "next_harvest_at"
    assert ops["order"] == ("next_harvest_at", ("desc", False))
    assert ops["limit"] == (10,)


def test_select_due_harvest_feeds_excludes_archived_and_not_yet_due():
    db = FakeDB(feeds=[
        {"id": "a", "url": "https://a.com/f", "next_harvest_at": "2020-01-01T00:00:00+00:00",
         "archived_at": None},
        {"id": "b", "url": "https://b.com/f", "next_harvest_at": "2020-01-01T00:00:00+00:00",
         "archived_at": "2021-01-01T00:00:00+00:00"},
        {"id": "c", "url": "https://c.com/f", "next_harvest_at": "2099-01-01T00:00:00+00:00",
         "archived_at": None},
    ])
    assert [f["id"] for f in select_due_harvest_feeds(db, 10)] == ["a"]


# ── build_host_index ─────────────────────────────────────────────────────────

def test_build_host_index_collects_feed_and_target_hosts():
    db = FakeDB(
        feeds=[{"id": "1", "url": "https://feed.example.com/rss",
                "website_url": "https://www.site.example.org/"}],
        discovery_targets=[{"id": "t1", "host": "known.example.net", "status": "pending"}],
    )
    index = build_host_index(db)
    assert index.feed_hosts == frozenset({"feed.example.com", "site.example.org"})
    assert index.target_hosts == {"known.example.net": "t1"}
    assert index.frontier_full is False


def test_build_host_index_flags_a_full_frontier(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_MAX_FRONTIER_SIZE", "1")
    db = FakeDB(
        feeds=[],
        discovery_targets=[
            {"id": "t1", "host": "a.example.com", "status": "pending"},
            {"id": "t2", "host": "b.example.com", "status": "pending"},
            {"id": "t3", "host": "c.example.com", "status": "done"},
        ],
    )
    # Two pending > the ceiling of one; the 'done' row doesn't count.
    assert build_host_index(db).frontier_full is True


# ── record_targets ───────────────────────────────────────────────────────────

def test_record_targets_creates_targets_and_referrers():
    db = FakeDB(discovery_targets=[], discovery_target_referrers=[])
    created, referrers = record_targets(
        db, FEED_ID,
        {"a.example.com": "https://a.example.com/", "b.example.com": "https://b.example.com/"},
        HostIndex(frozenset(), {}),
    )
    assert (created, referrers) == (2, 2)
    assert {r["host"] for r in db.rows("discovery_targets")} == {
        "a.example.com", "b.example.com"
    }
    assert all(r["source"] == "article_link" for r in db.rows("discovery_targets"))
    assert len(db.rows("discovery_target_referrers")) == 2


def test_record_targets_skips_known_host_but_still_records_the_edge():
    """Per-host dedupe must not cost us the distinct-referrer signal: the second
    feed to link somewhere is exactly the evidence we want."""
    db = FakeDB(
        discovery_targets=[{"id": "t1", "host": "known.example.com",
                            "url": "https://known.example.com/", "status": "pending"}],
        discovery_target_referrers=[],
    )
    created, referrers = record_targets(
        db, FEED_ID, {"known.example.com": "https://known.example.com/"},
        HostIndex(frozenset(), {"known.example.com": "t1"}),
    )
    assert (created, referrers) == (0, 1)
    assert len(db.rows("discovery_targets")) == 1
    assert db.rows("discovery_target_referrers")[0]["target_id"] == "t1"


def test_record_targets_never_resurrects_a_rejected_host():
    """A rejected host keeps its frontier row, and record_targets skips any host
    already present — which is what makes the rejection permanent without a
    separate blocklist table."""
    db = FakeDB(
        discovery_targets=[{"id": "t1", "host": "banned.example.com",
                            "url": "https://banned.example.com/", "status": "rejected"}],
        discovery_target_referrers=[],
    )
    created, _ = record_targets(
        db, FEED_ID, {"banned.example.com": "https://banned.example.com/"},
        HostIndex(frozenset(), {"banned.example.com": "t1"}),
    )
    assert created == 0
    assert db.rows("discovery_targets")[0]["status"] == "rejected"


def test_record_targets_referrer_payload_omits_first_seen_at():
    """Leaving first_seen_at out of the payload keeps it out of the ON CONFLICT
    set-list, so a re-harvest can't rewrite when we first saw the edge."""
    db = FakeDB(discovery_targets=[], discovery_target_referrers=[])
    record_targets(db, FEED_ID, {"a.example.com": "https://a.example.com/"},
                   HostIndex(frozenset(), {}))
    table, rows, on_conflict = db.upserts[0]
    assert table == "discovery_target_referrers"
    assert on_conflict == "target_id,feed_id"
    assert set(rows[0]) == {"target_id", "feed_id"}


def test_record_targets_is_idempotent_across_reharvests():
    db = FakeDB(discovery_targets=[], discovery_target_referrers=[])
    index = HostIndex(frozenset(), {})
    hosts = {"a.example.com": "https://a.example.com/"}
    record_targets(db, FEED_ID, hosts, index)
    # Same index object, as harvest_due shares one per cycle.
    second = record_targets(db, FEED_ID, hosts, index)
    assert second[0] == 0
    assert len(db.rows("discovery_targets")) == 1
    assert len(db.rows("discovery_target_referrers")) == 1


def test_record_targets_creates_nothing_when_frontier_is_full():
    db = FakeDB(discovery_targets=[], discovery_target_referrers=[])
    created, referrers = record_targets(
        db, FEED_ID, {"new.example.com": "https://new.example.com/"},
        HostIndex(frozenset(), {}, frontier_full=True),
    )
    assert (created, referrers) == (0, 0)
    assert db.rows("discovery_targets") == []


def test_record_targets_with_full_frontier_still_records_known_edges():
    db = FakeDB(
        discovery_targets=[{"id": "t1", "host": "known.example.com", "status": "pending"}],
        discovery_target_referrers=[],
    )
    created, referrers = record_targets(
        db, FEED_ID, {"known.example.com": "https://known.example.com/"},
        HostIndex(frozenset(), {"known.example.com": "t1"}, frontier_full=True),
    )
    assert (created, referrers) == (0, 1)


def test_record_targets_without_a_feed_records_no_edge():
    """Directory sources have no owning feed, so there is no distinct-feed edge —
    the target row itself is the whole signal."""
    db = FakeDB(discovery_targets=[])
    created, referrers = record_targets(
        db, None, {"a.example.com": "https://a.example.com/"},
        HostIndex(frozenset(), {}), source="directory",
    )
    assert (created, referrers) == (1, 0)
    assert db.rows("discovery_targets")[0]["source"] == "directory"


# ── harvest_one ──────────────────────────────────────────────────────────────

def _db_with_articles(*html: str, feed=None, targets=None) -> FakeDB:
    return FakeDB(
        feeds=[feed or {"id": FEED_ID, "url": "https://source.example.com/rss",
                        "website_url": "https://source.example.com/",
                        "next_harvest_at": "2020-01-01T00:00:00+00:00",
                        "archived_at": None}],
        articles=[
            {"feed_id": FEED_ID, "url": f"https://source.example.com/p{i}",
             "content": body, "summary": None,
             "fetched_at": f"2026-01-{i + 1:02d}T00:00:00+00:00"}
            for i, body in enumerate(html)
        ],
        discovery_targets=targets if targets is not None else [],
        discovery_target_referrers=[],
    )


@pytest.mark.asyncio
async def test_harvest_one_makes_no_network_request():
    """The article path reads only cached content. Any outbound client here is a
    bug — blogroll fetching is a separate, opt-in stage."""
    db = _db_with_articles('<a href="https://found.example.org/">x</a>')
    with patch("httpx.AsyncClient", side_effect=AssertionError("network!")):
        result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert result.hosts_kept == 1
    assert result.blogroll_fetched is False


@pytest.mark.asyncio
async def test_harvest_one_excludes_self_hosts():
    """Both the feed URL's host and the website_url's host — a feed served from
    feeds.example.com for a site at example.com is ordinary."""
    db = _db_with_articles(
        '<a href="https://source.example.com/other">self via website</a>'
        '<a href="https://feeds.example.net/x">self via feed url</a>'
        '<a href="https://real.example.org/">keep</a>',
        feed={"id": FEED_ID, "url": "https://feeds.example.net/rss",
              "website_url": "https://source.example.com/"},
    )
    result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert {r["host"] for r in db.rows("discovery_targets")} == {"real.example.org"}
    assert result.hosts_kept == 1


@pytest.mark.asyncio
async def test_harvest_one_excludes_hosts_already_in_feeds():
    db = _db_with_articles('<a href="https://already.example.org/">x</a>')
    index = HostIndex(feed_hosts=frozenset({"already.example.org"}), target_hosts={})
    result = await harvest_one(db, db.rows("feeds")[0], index)
    assert result.hosts_kept == 0
    assert db.rows("discovery_targets") == []


@pytest.mark.asyncio
async def test_harvest_one_excludes_denylisted_hosts():
    db = _db_with_articles(
        '<a href="https://twitter.com/someone">tweet</a>'
        '<a href="https://github.com/x/y">repo</a>'
        '<a href="https://good.example.org/">good</a>'
    )
    await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert {r["host"] for r in db.rows("discovery_targets")} == {"good.example.org"}


@pytest.mark.asyncio
async def test_harvest_one_stores_the_origin_not_the_deep_link():
    db = _db_with_articles('<a href="https://blog.example.org/deep/post?x=1#f">x</a>')
    await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert db.rows("discovery_targets")[0]["url"] == "https://blog.example.org/"


@pytest.mark.asyncio
async def test_harvest_one_caps_hosts_per_feed(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_MAX_LINKS_PER_FEED", "3")
    html = "".join(f'<a href="https://h{i}.example.org/">x</a>' for i in range(20))
    db = _db_with_articles(html)
    result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert result.hosts_kept == 3
    assert len(db.rows("discovery_targets")) == 3


@pytest.mark.asyncio
async def test_harvest_one_orders_articles_by_fetched_at():
    """published_at is nullable and Postgres sorts NULLS FIRST on DESC, so
    ordering by it would systematically mine only the undated articles."""
    db = _db_with_articles("<a href='https://x.example.org/'>x</a>")
    await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    orders = [args for name, args in db.ops_for("articles") if name == "order"]
    assert orders == [("fetched_at", ("desc", False))]


@pytest.mark.asyncio
async def test_harvest_one_respects_the_article_limit(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_ARTICLES", "2")
    db = _db_with_articles(
        '<a href="https://a.example.org/">a</a>',
        '<a href="https://b.example.org/">b</a>',
        '<a href="https://c.example.org/">c</a>',
    )
    result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert result.articles_scanned == 2


@pytest.mark.asyncio
async def test_harvest_one_falls_back_to_summary_when_content_is_null():
    db = FakeDB(
        feeds=[{"id": FEED_ID, "url": "https://source.example.com/rss"}],
        articles=[{"feed_id": FEED_ID, "url": "https://source.example.com/p",
                   "content": None,
                   "summary": '<a href="https://from-summary.example.org/">x</a>',
                   "fetched_at": "2026-01-01T00:00:00+00:00"}],
        discovery_targets=[], discovery_target_referrers=[],
    )
    await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert {r["host"] for r in db.rows("discovery_targets")} == {"from-summary.example.org"}


@pytest.mark.asyncio
@pytest.mark.parametrize("content", [None, "", "not html", "<<<garbage"])
async def test_harvest_one_survives_junk_content_and_still_reschedules(content):
    db = FakeDB(
        feeds=[{"id": FEED_ID, "url": "https://source.example.com/rss"}],
        articles=[{"feed_id": FEED_ID, "url": "https://source.example.com/p",
                   "content": content, "summary": None,
                   "fetched_at": "2026-01-01T00:00:00+00:00"}],
        discovery_targets=[], discovery_target_referrers=[],
    )
    result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert result.error is None
    assert db.rows("feeds")[0]["next_harvest_at"] > "2026-07-01"


@pytest.mark.asyncio
async def test_harvest_one_reschedules_even_when_the_query_explodes():
    """One broken feed must not wedge the head of the due queue forever."""
    db = FakeDB(feeds=[{"id": FEED_ID, "url": "https://source.example.com/rss"}],
                articles=[], discovery_targets=[], discovery_target_referrers=[])

    original = db.table

    def exploding(name):
        if name == "articles":
            raise RuntimeError("boom")
        return original(name)

    with patch.object(db, "table", side_effect=exploding):
        result = await harvest_one(db, {"id": FEED_ID, "url": "https://source.example.com/rss"},
                                   EMPTY_INDEX)

    assert result.error == "boom"
    assert db.rows("feeds")[0]["next_harvest_at"] is not None


# ── blogroll stage ───────────────────────────────────────────────────────────

_RealAsyncClient = httpx.AsyncClient


def _mock_client_factory(handler):
    def factory(*args, **kwargs):
        kwargs.pop("follow_redirects", None)
        kwargs["transport"] = httpx.MockTransport(handler)
        return _RealAsyncClient(*args, **kwargs)

    return factory


@pytest.mark.asyncio
async def test_blogroll_disabled_by_default_makes_no_request():
    db = _db_with_articles("<p>no links</p>")
    with patch("httpx.AsyncClient", side_effect=AssertionError("network!")):
        result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert result.blogroll_fetched is False


@pytest.mark.asyncio
async def test_blogroll_enabled_harvests_homepage_links(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    db = _db_with_articles("<p>no links in articles</p>")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            text='<a href="https://friend.example.org/">friend</a>',
            headers={"content-type": "text/html"},
        )

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)

    assert result.blogroll_fetched is True
    assert {r["host"] for r in db.rows("discovery_targets")} == {"friend.example.org"}


@pytest.mark.asyncio
async def test_blogroll_failure_does_not_lose_article_hosts(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    db = _db_with_articles('<a href="https://from-article.example.org/">x</a>')

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        result = await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)

    assert result.error is None
    assert result.blogroll_fetched is False
    assert {r["host"] for r in db.rows("discovery_targets")} == {"from-article.example.org"}


@pytest.mark.asyncio
async def test_blogroll_passes_the_crawl_policy_gate(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    db = _db_with_articles("<p>none</p>")
    requested: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(str(request.url))
        return httpx.Response(200, text="", headers={"content-type": "text/html"})

    async def deny(url: str) -> bool:
        return False

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX, allow_url=deny)

    assert requested == []


# ── harvest_due / summarize ──────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_harvest_due_shares_one_index_so_hosts_are_not_double_inserted():
    """Two feeds linking the same new host must produce one target and two
    referrer edges — which only works if the index is shared across the batch."""
    feed_a, feed_b = str(uuid4()), str(uuid4())
    db = FakeDB(
        feeds=[
            {"id": feed_a, "url": "https://a.example.com/rss", "website_url": None,
             "next_harvest_at": "2020-01-01T00:00:00+00:00", "archived_at": None},
            {"id": feed_b, "url": "https://b.example.com/rss", "website_url": None,
             "next_harvest_at": "2020-01-01T00:00:00+00:00", "archived_at": None},
        ],
        articles=[
            {"feed_id": feed_a, "url": "https://a.example.com/p", "summary": None,
             "content": '<a href="https://shared.example.org/">x</a>',
             "fetched_at": "2026-01-01T00:00:00+00:00"},
            {"feed_id": feed_b, "url": "https://b.example.com/p", "summary": None,
             "content": '<a href="https://shared.example.org/">x</a>',
             "fetched_at": "2026-01-01T00:00:00+00:00"},
        ],
        discovery_targets=[], discovery_target_referrers=[],
    )
    results = await harvest_due(db)
    assert len(results) == 2
    assert len(db.rows("discovery_targets")) == 1
    assert len(db.rows("discovery_target_referrers")) == 2


@pytest.mark.asyncio
async def test_harvest_due_returns_empty_without_touching_the_index():
    db = FakeDB(feeds=[])
    assert await harvest_due(db) == []
    # No discovery_targets table declared, so building an index would raise.


@pytest.mark.asyncio
async def test_harvest_due_respects_the_batch_size(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_BATCH_SIZE", "1")
    db = FakeDB(
        feeds=[
            {"id": str(uuid4()), "url": f"https://h{i}.example.com/rss",
             "website_url": None, "next_harvest_at": "2020-01-01T00:00:00+00:00",
             "archived_at": None}
            for i in range(3)
        ],
        articles=[], discovery_targets=[], discovery_target_referrers=[],
    )
    assert len(await harvest_due(db)) == 1


def test_summarize_harvest_totals():
    from services.link_harvest import HarvestResult

    results = [
        HarvestResult("a", articles_scanned=3, anchors_seen=10, hosts_kept=2,
                      targets_created=2, referrers_recorded=2),
        HarvestResult("b", articles_scanned=1, anchors_seen=1, error="boom"),
    ]
    assert summarize_harvest(results) == {
        "processed": 2, "articles_scanned": 4, "anchors_seen": 11,
        "hosts_kept": 2, "targets_created": 2, "referrers_recorded": 2, "failed": 1,
    }


# ── origin preservation ──────────────────────────────────────────────────────

@pytest.mark.parametrize(
    "url,expected",
    [
        ("https://example.com/deep/post?a=1#f", "https://example.com/"),
        ("http://legacy.example/post", "http://legacy.example/"),
        ("https://www.keepwww.example/x", "https://www.keepwww.example/"),
        ("https://example.com:8443/x", "https://example.com:8443/"),
        ("HTTPS://Example.com/x", "https://Example.com/"),
    ],
)
def test_origin_of_keeps_scheme_and_authority(url, expected):
    from services.link_harvest import origin_of

    assert origin_of(url) == expected


@pytest.mark.parametrize("url", ["mailto:a@b.com", "javascript:x", "/relative", ""])
def test_origin_of_rejects_non_http(url):
    from services.link_harvest import origin_of

    assert origin_of(url) is None


@pytest.mark.asyncio
async def test_harvest_keeps_the_links_own_scheme_and_www():
    """normalize_host strips www. and that's right for deduplication, but wrong
    for fetching: plenty of sites serve only www. and let the apex fail to
    resolve, and a few are still http-only. Rebuilding https://<host>/ would send
    those straight to `exhausted` even though the harvested link was fine."""
    db = _db_with_articles(
        '<a href="http://www.legacy.example.org/post">legacy</a>'
        '<a href="https://modern.example.net/post">modern</a>'
    )
    await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)

    by_host = {r["host"]: r["url"] for r in db.rows("discovery_targets")}
    # Deduped under the normalized host...
    assert set(by_host) == {"legacy.example.org", "modern.example.net"}
    # ...but addressed exactly as the link had it.
    assert by_host["legacy.example.org"] == "http://www.legacy.example.org/"
    assert by_host["modern.example.net"] == "https://modern.example.net/"


@pytest.mark.asyncio
async def test_incremental_harvest_advances_past_oldest_batch(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_ARTICLES", "1")
    db = _db_with_articles('<p>zero links</p>', '<a href="https://later.example.org">x</a>')
    feed = db.rows("feeds")[0]
    await harvest_one(db, feed, HostIndex(frozenset(), {}))
    assert db.rows("articles")[0]["discovery_extracted_at"]
    assert not db.rows("articles")[1].get("discovery_extracted_at")
    await harvest_one(db, feed, HostIndex(frozenset(), {}))
    assert db.rows("articles")[1]["discovery_extracted_at"]
    assert db.rows("discovery_targets")[0]["host"] == "later.example.org"


@pytest.mark.asyncio
async def test_full_frontier_does_not_mark_unpersisted_discovery():
    db = _db_with_articles('<a href="https://unknown.example.org">x</a>')
    await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}, frontier_full=True))
    assert not db.rows("articles")[0].get("discovery_extracted_at")


@pytest.mark.asyncio
async def test_referrer_write_failure_does_not_mark_extraction():
    db = _db_with_articles('<a href="https://unknown.example.org">x</a>')
    original = db.table
    def fail_referrers(name):
        if name == "discovery_target_referrers":
            raise RuntimeError("edge write failed")
        return original(name)
    with patch.object(db, "table", side_effect=fail_referrers):
        result = await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    assert result.error == "edge write failed"
    assert not db.rows("articles")[0].get("discovery_extracted_at")
    assert not db.rows("feeds")[0].get("last_harvested_at")


@pytest.mark.asyncio
async def test_host_budget_retries_until_every_host_is_recorded(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_MAX_LINKS_PER_FEED", "2")
    db = _db_with_articles(''.join(
        f'<a href="https://h{i}.example.org">x</a>' for i in range(5)
    ))
    index = HostIndex(frozenset(), {})
    for expected in (2, 4, 5):
        await harvest_one(db, db.rows("feeds")[0], index)
        assert len(db.rows("discovery_targets")) == expected
        assert bool(db.rows("articles")[0].get("discovery_extracted_at")) == (expected == 5)


@pytest.mark.asyncio
async def test_extraction_completion_cannot_mark_concurrent_source_version():
    from services.link_harvest import content_fingerprint
    db = _db_with_articles('<a href="https://friend.example.org">x</a>')
    article = db.rows("articles")[0]
    article["content_hash"] = content_fingerprint(article["content"], None)
    original = link_harvest._create_targets
    def update_during_record(*args, **kwargs):
        result = original(*args, **kwargs)
        article["content_hash"] = "new-source-version"
        return result
    with patch("services.link_harvest._create_targets", side_effect=update_during_record):
        await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    assert not article.get("discovery_extracted_at")


@pytest.mark.asyncio
async def test_html_size_truncation_never_marks_full_source_completed():
    html = "x" * (link_harvest.MAX_HARVEST_HTML_BYTES + 1)
    html += '<a href="https://tail.example.org">late</a>'
    db = _db_with_articles(html)
    await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    assert not db.rows("articles")[0].get("discovery_extracted_at")
    assert not db.rows("articles")[0].get("discovery_extracted_hash")


@pytest.mark.asyncio
async def test_anchor_truncation_never_marks_full_source_completed():
    html = '<a href="https://github.com">denied</a>' * link_harvest.MAX_ANCHORS_PER_DOC
    html += '<a href="https://tail.example.org">late</a>'
    db = _db_with_articles(html)
    await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    assert not db.rows("articles")[0].get("discovery_extracted_at")
    assert not db.rows("articles")[0].get("discovery_extracted_hash")


def test_frontier_capacity_shared_across_successive_writes(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_MAX_FRONTIER_SIZE", "2")
    db = FakeDB(feeds=[], discovery_targets=[], discovery_target_referrers=[])
    index = build_host_index(db)
    record_targets(db, FEED_ID, {"a.example.org": "https://a.example.org"}, index)
    record_targets(db, FEED_ID, {"b.example.org": "https://b.example.org",
                                "c.example.org": "https://c.example.org"}, index)
    assert len(db.rows("discovery_targets")) == 2
    assert index.frontier_remaining == [0]
    record_targets(db, FEED_ID, {"d.example.org": "https://d.example.org"}, index)
    assert len(db.rows("discovery_targets")) == 2
    assert build_host_index(db).frontier_full


@pytest.mark.asyncio
async def test_truncated_document_defers_and_does_not_starve_later_article(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_ARTICLES", "1")
    db = _db_with_articles("x" * (link_harvest.MAX_HARVEST_HTML_BYTES + 1),
                           '<a href="https://later.example.org">x</a>')
    feed = db.rows("feeds")[0]
    index = HostIndex(frozenset(), {})
    await harvest_one(db, feed, index)
    first = db.rows("articles")[0]
    assert first["discovery_retry_at"] > datetime.now(timezone.utc).isoformat()
    assert not first.get("discovery_extracted_at")
    await harvest_one(db, feed, index)
    assert db.rows("articles")[1]["discovery_extracted_at"]
    assert db.rows("articles")[1]["discovery_retry_at"] is None


@pytest.mark.asyncio
async def test_legacy_hash_initialization_rejects_concurrent_raw_update():
    db = _db_with_articles('<p>old source</p>')
    article = db.rows("articles")[0]
    original = link_harvest._create_targets
    def update_legacy(*args, **kwargs):
        result = original(*args, **kwargs)
        article["content"] = "new unhashed source"
        return result
    with patch("services.link_harvest._create_targets", side_effect=update_legacy):
        await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    assert not article.get("content_hash")
    assert not article.get("discovery_extracted_at")


@pytest.mark.asyncio
async def test_legacy_body_hash_cas_uses_post_payload_not_url_filters():
    body = "<p>" + "x" * 100_000 + "</p>"
    db = _db_with_articles(body)
    await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    rpc_calls = [args[0] for name, args in db.ops_for("articles")
                 if name == "initialize_article_source_hash"]
    assert len(rpc_calls) == 1
    assert rpc_calls[0]["p_content"] == body
    assert not any(name == "eq" and args[0] in ("content", "summary")
                   for name, args in db.ops_for("articles"))
    assert db.rows("articles")[0]["discovery_extracted_at"]


@pytest.mark.asyncio
async def test_slow_harvest_database_work_does_not_block_heartbeat():
    import asyncio
    import threading
    from services.link_harvest import PendingHarvest
    release = threading.Event()
    db = _db_with_articles("<p>zero links</p>")
    def slow_sync_harvest(*args):
        assert release.wait(timeout=1), "event loop could not service heartbeat during harvest"
        return PendingHarvest()
    async def heartbeat():
        await asyncio.sleep(0.01)
        release.set()
    with patch("services.link_harvest.harvest_pending_articles", side_effect=slow_sync_harvest):
        result, _ = await asyncio.gather(
            harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {})), heartbeat()
        )
    assert result.error is None


def test_prefetched_pending_rows_do_not_repeat_the_queue_rpc():
    from services.link_harvest import content_fingerprint, harvest_pending_articles
    db = _db_with_articles("<p>fully scanned zero links</p>")
    article = db.rows("articles")[0]
    article["content_hash"] = content_fingerprint(article["content"], article["summary"])
    original_rpc = db.rpc
    def no_queue_query(name, params):
        assert name != "pending_article_discovery", "duplicate pending query"
        return original_rpc(name, params)
    with patch.object(db, "rpc", side_effect=no_queue_query):
        result = harvest_pending_articles(
            db, db.rows("feeds")[0], HostIndex(frozenset(), {}), 200,
            pending_rows=[dict(article)],
        )
    assert result.scanned == 1
    assert article["discovery_extracted_at"]


@pytest.mark.asyncio
async def test_article_and_blogroll_share_new_host_budget_but_keep_known_referrers(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_MAX_LINKS_PER_FEED", "2")
    db = _db_with_articles(
        '<a href="https://article-one.example.org">one</a>'
        '<a href="https://article-two.example.org">two</a>',
        targets=[{"id": "known-target", "host": "known.example.org", "status": "pending",
                  "url": "https://known.example.org/"}],
    )
    html = ('<a href="https://extra-one.example.org">extra</a>'
            '<a href="https://known.example.org">known</a>'
            '<a href="https://extra-two.example.org">extra</a>')
    with patch("services.link_harvest._fetch_blogroll", return_value=html):
        result = await harvest_one(db, db.rows("feeds")[0], build_host_index(db))
    assert result.targets_created == 2
    assert {row["host"] for row in db.rows("discovery_targets")} == {
        "article-one.example.org", "article-two.example.org", "known.example.org"}
    assert {row["target_id"] for row in db.rows("discovery_target_referrers")} == {
        row["id"] for row in db.rows("discovery_targets")}


@pytest.mark.asyncio
async def test_blogroll_uses_only_article_budget_remainder(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_MAX_LINKS_PER_FEED", "3")
    db = _db_with_articles('<a href="https://article.example.org">article</a>')
    html = ''.join(f'<a href="https://blogroll{i}.example.org">x</a>' for i in range(5))
    with patch("services.link_harvest._fetch_blogroll", return_value=html):
        result = await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    assert result.targets_created == 3
    assert len(db.rows("discovery_targets")) == 3


@pytest.mark.asyncio
async def test_backlog_ticks_do_not_refetch_homepage(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_ARTICLES", "1")
    db = _db_with_articles("<p>one</p>", "<p>two</p>", "<p>three</p>")
    feed = db.rows("feeds")[0]
    index = HostIndex(frozenset(), {})
    with patch("services.link_harvest._fetch_blogroll", return_value="<p>homepage</p>") as fetch:
        for _ in range(3):
            result = await harvest_one(db, feed, index)
            assert result.error is None
    assert fetch.await_count == 1
    assert feed["last_blogroll_attempt_at"]
    assert all(row.get("discovery_extracted_at") for row in db.rows("articles"))


@pytest.mark.asyncio
async def test_failed_homepage_attempt_is_persisted_before_network_and_throttled(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    db = _db_with_articles("<p>no links</p>")
    feed = db.rows("feeds")[0]
    async def fail_fetch(*args):
        assert feed["last_blogroll_attempt_at"]
        raise httpx.ConnectError("homepage offline")
    with patch("services.link_harvest._fetch_blogroll", side_effect=fail_fetch) as fetch:
        first = await harvest_one(db, feed, HostIndex(frozenset(), {}))
        second = await harvest_one(db, feed, HostIndex(frozenset(), {}))
    assert first.error is None and second.error is None
    assert not first.blogroll_fetched and not second.blogroll_fetched
    assert fetch.await_count == 1


@pytest.mark.asyncio
async def test_blogroll_cadence_uses_harvest_interval_independent_of_backlog(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "true")
    monkeypatch.setenv("FEED_DISCOVERY_HARVEST_INTERVAL_HOURS", "24")
    db = _db_with_articles("<p>no links</p>")
    feed = db.rows("feeds")[0]
    feed["last_blogroll_attempt_at"] = (datetime.now(timezone.utc) - timedelta(hours=23)).isoformat()
    with patch("services.link_harvest._fetch_blogroll", return_value="") as fetch:
        assert not (await harvest_one(db, feed, EMPTY_INDEX)).blogroll_fetched
        fetch.assert_not_awaited()
        feed["last_blogroll_attempt_at"] = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
        assert (await harvest_one(db, feed, EMPTY_INDEX)).blogroll_fetched
        assert fetch.await_count == 1


@pytest.mark.asyncio
async def test_disabled_blogroll_does_not_claim_or_write_attempt_timestamp(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_BLOGROLL_ENABLED", "false")
    db = _db_with_articles("<p>no links</p>")
    with patch("services.link_harvest._fetch_blogroll", side_effect=AssertionError("network")):
        await harvest_one(db, db.rows("feeds")[0], EMPTY_INDEX)
    assert not db.rows("feeds")[0].get("last_blogroll_attempt_at")
    assert "claim_blogroll_attempt" not in db.op_names("feeds")


def test_refresh_harvest_looks_up_only_linked_hosts_and_writes_in_batches():
    """index=None (the refresh path): no full feed/frontier paging, one lookup
    for the linked hosts, one frontier insert and one marking RPC per batch."""
    from services.link_harvest import content_fingerprint, harvest_pending_articles
    db = _db_with_articles(
        '<a href="https://friend.example.org">a</a><a href="https://known.example.org">b</a>',
        targets=[{"id": "known-target", "host": "known.example.org", "status": "pending",
                  "url": "https://known.example.org/"}],
    )
    rows = db.rows("articles")
    rows.append(dict(rows[0], url="https://source.example.com/p1"))
    for row in rows:
        row["content_hash"] = content_fingerprint(row["content"], row.get("summary"))
    with patch("services.link_harvest._paged", side_effect=AssertionError("full scan")):
        result = harvest_pending_articles(db, db.rows("feeds")[0], None, 200)
    assert result.scanned == 2 and result.created == 1
    names = [name for name, _ in db.ops_for("discovery_targets")]
    assert names.count("known_discovery_hosts") == 1 and names.count("upsert") == 1
    lookup = next(args[0] for name, args in db.ops_for("discovery_targets") if name == "known_discovery_hosts")
    assert lookup["p_hosts"] == ["friend.example.org", "known.example.org"]
    marks = [args[0] for name, args in db.ops_for("articles") if name == "mark_article_discovery"]
    assert len(marks) == 1 and len(marks[0]["p_done"]) == 2
    assert all(row["discovery_extracted_at"] for row in db.rows("articles"))


@pytest.mark.asyncio
async def test_target_inserted_by_a_concurrent_harvest_does_not_fail_the_batch():
    """Two sources linking the same new site race between lookup and insert:
    the loser reuses the winner's row instead of losing the whole chunk."""
    from services.link_harvest import content_fingerprint
    db = _db_with_articles('<a href="https://friend.example.org/">x</a>',
                           '<a href="https://other.example.org/">y</a>')
    for article in db.rows("articles"):
        article["content_hash"] = content_fingerprint(article["content"], None)
    original = link_harvest._create_targets

    def racing_insert(db_, feed_id, planned, known):
        url = planned["friend.example.org"]
        db.rows("discovery_targets").append(
            {"id": "winner", "url": url, "host": "friend.example.org", "status": "pending"})
        return original(db_, feed_id, planned, known)

    with patch("services.link_harvest._create_targets", side_effect=racing_insert):
        await harvest_one(db, db.rows("feeds")[0], HostIndex(frozenset(), {}))
    targets = db.rows("discovery_targets")
    assert sorted(r["host"] for r in targets) == ["friend.example.org", "other.example.org"]
    referred = {r["target_id"] for r in db.rows("discovery_target_referrers")}
    assert "winner" in referred and len(referred) == 2
    assert all(a.get("discovery_extracted_at") for a in db.rows("articles"))
