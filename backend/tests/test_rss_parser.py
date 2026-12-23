from __future__ import annotations
import time
from unittest.mock import patch

import httpx
import pytest

import rss_parser
from rss_parser import parse_feed

ENTITY_EXPANSION_RSS = """<?xml version="1.0"?>
<!DOCTYPE rss [
  <!ENTITY a "spam">
  <!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">
]>
<rss version="2.0"><channel><title>&b;</title><link>https://x.com</link></channel></rss>"""

RSS_SAMPLE = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Test Feed</title>
    <link>https://example.com</link>
    <description>A test feed</description>
    <language>en</language>
    <item>
      <title>Article One</title>
      <link>https://example.com/1</link>
      <description>Summary of article one</description>
      <author>Alice</author>
      <pubDate>Wed, 01 Jan 2025 12:00:00 +0000</pubDate>
    </item>
    <item>
      <title>Article Two</title>
      <link>https://example.com/2</link>
      <description>Summary of article two</description>
    </item>
  </channel>
</rss>"""

ATOM_SAMPLE = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Test</title>
  <link href="https://atom.example.com" rel="alternate"/>
  <subtitle>An Atom feed</subtitle>
  <entry>
    <title>Atom Entry</title>
    <link href="https://atom.example.com/entry1" rel="alternate"/>
    <id>https://atom.example.com/entry1</id>
    <author><name>Bob</name></author>
    <published>2025-06-01T10:00:00Z</published>
    <summary>Atom entry summary</summary>
  </entry>
</feed>"""


def test_parse_rss_feed():
    feed = parse_feed(RSS_SAMPLE)
    assert feed.title == "Test Feed"
    assert feed.description == "A test feed"
    assert feed.language == "en"
    assert len(feed.articles) == 2
    assert feed.articles[0].title == "Article One"
    assert feed.articles[0].url == "https://example.com/1"
    assert feed.articles[0].author == "Alice"
    assert feed.articles[0].published_at is not None
    assert feed.articles[1].title == "Article Two"


def test_parse_atom_feed():
    feed = parse_feed(ATOM_SAMPLE)
    assert feed.title == "Atom Test"
    assert feed.description == "An Atom feed"
    assert len(feed.articles) == 1
    assert feed.articles[0].title == "Atom Entry"
    assert feed.articles[0].url == "https://atom.example.com/entry1"
    assert feed.articles[0].author == "Bob"
    assert feed.articles[0].published_at is not None


def test_rss_description_markup_becomes_the_body():
    """A feed whose <description> *is* the article (very common — no
    content:encoded anywhere) used to leave `content` NULL, so the reader fell
    through to its text-only summary branch and printed the markup as literal
    tags on screen."""
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>&lt;p&gt;第一段&lt;a href="https://g.com"&gt;連結&lt;/a&gt;。&lt;/p&gt;&lt;p&gt;第二段&lt;/p&gt;</description>
      </item></channel></rss>"""
    article = parse_feed(xml).articles[0]

    assert article.content == '<p>第一段<a href="https://g.com">連結</a>。</p><p>第二段</p>'
    # Flattened for display, and no space wedged in around the inline <a> —
    # that reads as a typo in Chinese ("第一段 連結 。").
    assert article.summary == "第一段連結。 第二段"


def test_rss_content_encoded_still_wins_over_description():
    xml = """<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
      <channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>&lt;p&gt;short blurb&lt;/p&gt;</description>
        <content:encoded>&lt;p&gt;the whole article&lt;/p&gt;</content:encoded>
      </item></channel></rss>"""
    article = parse_feed(xml).articles[0]

    assert article.content == "<p>the whole article</p>"
    assert article.summary == "short blurb"


def test_plain_text_description_is_left_alone():
    """The `<` here opens no tag. A greedy tag-stripper would eat the middle of
    the sentence, and promoting this to `content` would drop the reader's
    "go read the original" fallback for a feed that only ships blurbs."""
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>if x &lt; 3 and y &gt; 2 then done</description>
      </item></channel></rss>"""
    article = parse_feed(xml).articles[0]

    assert article.content is None
    assert article.summary == "if x < 3 and y > 2 then done"


def test_image_only_description_becomes_the_body():
    """Photo blogs and webcomics: the image *is* the article, and it routinely
    arrives as a bare `<img>` with no closing or self-closing tag. Left
    unpromoted, the reader would print the tag as text and show no picture."""
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>&lt;img src="https://x.com/today.png" alt="today"&gt;</description>
      </item></channel></rss>"""
    article = parse_feed(xml).articles[0]

    assert article.content == '<img src="https://x.com/today.png" alt="today">'
    assert article.summary is None


def test_summary_drops_script_and_style_bodies():
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>&lt;style&gt;p{color:red}&lt;/style&gt;&lt;p&gt;Hi&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;</description>
      </item></channel></rss>"""
    assert parse_feed(xml).articles[0].summary == "Hi"


def test_atom_xhtml_content_is_serialized_not_truncated():
    """Atom's type="xhtml" delivers the body as real child elements. Reading
    only `.text` returned the whitespace before the first child, i.e. nothing —
    the article looked like it had no cached content at all."""
    xml = """<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
      <entry><title>E</title><link href="https://a.com/1" rel="alternate"/>
        <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Hello <b>world</b></p><br/><img src="a.png"/></div></content>
      </entry></feed>"""
    article = parse_feed(xml).articles[0]

    # Namespaces stripped and void elements left unclosed: this has to be HTML a
    # browser will render, not the XML round-trip ET.tostring() would produce.
    assert article.content == '<div><p>Hello <b>world</b></p><br><img src="a.png"></div>'
    assert article.summary == "Hello world"


def test_atom_markup_summary_becomes_the_body():
    xml = """<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
      <entry><title>E</title><link href="https://a.com/1" rel="alternate"/>
        <summary>&lt;p&gt;the whole entry&lt;/p&gt;</summary>
      </entry></feed>"""
    article = parse_feed(xml).articles[0]

    assert article.content == "<p>the whole entry</p>"
    assert article.summary == "the whole entry"


def test_atom_plain_summary_is_not_promoted():
    article = parse_feed(ATOM_SAMPLE).articles[0]
    assert article.content is None
    assert article.summary == "Atom entry summary"


def test_summary_decodes_entities_after_stripping_tags():
    """Order matters: a `&lt;p&gt;` that survived double-escaping upstream must
    end up as visible text, not be re-read as a tag and deleted."""
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>&lt;p&gt;Tom &amp;amp; Jerry wrote &amp;lt;p&amp;gt;&lt;/p&gt;</description>
      </item></channel></rss>"""
    assert parse_feed(xml).articles[0].summary == "Tom & Jerry wrote <p>"


def test_prose_quoting_a_tag_is_not_markup():
    """XML forces both a real body and a sentence *about* HTML to arrive escaped,
    so they are indistinguishable by "contains a tag". Getting this wrong runs the
    destructive direction: the `<p>` would be stripped out of the summary, and the
    reader would hand the rest to [innerHTML], which swallows it."""
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>Use &lt;p&gt; for paragraphs and &lt;a href="…"&gt; for links</description>
      </item></channel></rss>"""
    article = parse_feed(xml).articles[0]

    assert article.content is None
    assert article.summary == 'Use <p> for paragraphs and <a href="…"> for links'


def test_quoted_angle_bracket_in_an_attribute_does_not_leak_into_the_summary():
    """`<p title="2 > 1">` is valid HTML. A `[^>]*` tag pattern stopped at the
    `>` inside the quoted value and called the remainder text, so the summary
    persisted as `1">Hi` — attribute source on screen as prose."""
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>&lt;p title="2 &gt; 1"&gt;Hi&lt;/p&gt;</description>
      </item></channel></rss>"""
    assert parse_feed(xml).articles[0].summary == "Hi"

    assert rss_parser._plain_text('<a href="x" title="a > b">link</a> tail') == "link tail"
    assert rss_parser._plain_text("<p title='2 > 1'>Hi</p>") == "Hi"
    # An unbalanced quote can't be walked, so a plain `[^>]*` branch still has to
    # be there to catch it.
    assert rss_parser._plain_text('<p title="unclosed>Hi</p>') == "Hi"


def test_tag_stripping_does_not_backtrack_on_hostile_input():
    """The quote-aware alternatives are mutually exclusive on their first
    character, which is what keeps the star from going exponential. A feed body
    is remote attacker-controlled input, so this is a real exposure, not
    hypothetical."""
    started = time.monotonic()
    rss_parser._plain_text("<p " + 'a="' * 20000)
    rss_parser._plain_text("<p " + "x" * 20000)
    assert time.monotonic() - started < 1.0


def test_what_makes_a_value_a_document():
    """The discriminator, stated directly: a closing tag, an explicitly
    self-closed tag, or a void element carrying an attribute."""
    assert rss_parser._looks_like_markup("<p>body</p>")
    assert rss_parser._looks_like_markup('<div><img src="a.png"/></div>')
    assert rss_parser._looks_like_markup('<img src="a.png"/>')
    # No slash, no closing tag — but an image-only description *is* the article
    # on a photo blog, and dropping it would lose the whole item.
    assert rss_parser._looks_like_markup('<img src="a.png">')
    assert rss_parser._looks_like_markup('<IMG SRC="a.png">')
    assert rss_parser._looks_like_markup('<hr class="rule">')

    assert not rss_parser._looks_like_markup("Use <p> for paragraphs")
    assert not rss_parser._looks_like_markup("if x < 3 and y > 2")
    assert not rss_parser._looks_like_markup("")
    # Void-element attributes count; attributes in general do not. Tech writing
    # quotes `<a href="…">` constantly, and treating that as markup is what
    # deletes the token the sentence is about.
    assert not rss_parser._looks_like_markup('quote <a href="https://x"> like so')
    # The void branch needs the tag to close with no `<` in between, or an
    # unrelated `=` further down an unclosed sentence counts as an attribute.
    assert not rss_parser._looks_like_markup("the <img tag is useful, x = 1")
    # …while a genuine one still counts even with a `>` inside the attribute.
    assert rss_parser._looks_like_markup('<img alt="a > b">')


def test_numeric_character_references_are_decoded():
    """Feeds are full of `&#8217;` for a curly apostrophe and `&#8212;` /
    `&#x2014;` for an em dash. html.unescape() handles every form, which is what
    migration 009's backfill has to reproduce for rows that never get upserted
    again — a fixed list of replacements cannot."""
    assert rss_parser._plain_text("<p>It&#8217;s here &#8212; really&#x2014;yes</p>") == (
        "It’s here — really—yes"
    )
    assert rss_parser._plain_text("&#72;&#101;&#108;&#108;&#111;") == "Hello"

    # Invalid references become U+FFFD, not the source text. The migration
    # mirrors this so a migrated row and a re-upserted one agree.
    assert rss_parser._plain_text("bad &#0; &#1114112; &#xD800; refs") == (
        "bad � � � refs"
    )

    # Double-escaped stays visible, same as the named-entity case: the decoding
    # is a single pass, so `&amp;#8217;` yields the literal text `&#8217;`.
    assert rss_parser._plain_text("double escaped &amp;#8217; here") == (
        "double escaped &#8217; here"
    )


def test_c1_numeric_references_use_the_windows_1252_table():
    """html.unescape() does not treat a numeric reference in 0x80..0x9F as a
    control character — per the HTML5 spec it substitutes the Windows-1252
    character. Older feeds (anything downstream of Word) emit these constantly,
    and migration 009 carries the same table so a backfilled row and a
    re-upserted one agree."""
    assert rss_parser._plain_text("&#151;dash") == "—dash"
    assert rss_parser._plain_text("&#145;quote&#146;") == "‘quote’"
    assert rss_parser._plain_text("&#128;euro") == "€euro"
    assert rss_parser._plain_text("&#149;bullet") == "•bullet"


def test_disallowed_control_references_are_dropped():
    """Control characters other than tab/LF/FF/CR are dropped outright rather
    than stored invisibly — `&#1;` contributes nothing, while `&#9;` becomes
    whitespace and collapses."""
    assert rss_parser._plain_text("X&#1;Y") == "XY"
    assert rss_parser._plain_text("X&#11;Y") == "XY"
    assert rss_parser._plain_text("X&#9;Y") == "X Y"
    # Unicode noncharacters, every plane.
    assert rss_parser._plain_text("X&#xFFFE;Y") == "XY"
    assert rss_parser._plain_text("X&#x10FFFF;Y") == "XY"


def test_prose_quoting_a_paired_tag_is_knowingly_treated_as_markup():
    """A documented limit of the discriminator, not an oversight.

    "Use <strong>bold</strong> for emphasis" is prose, but it is the same string
    shape as "Hello <b>world</b>, welcome" — an ordinary short RSS body — so no
    rule separates them. Excluding it would send real bodies back to rendering as
    literal tags, which is the bug this module exists to fix.

    It is safe to get wrong precisely because the tag is *paired*: every word
    survives, and only the two tag tokens go. That is why the empty `<p>` case is
    excluded instead — stripping it leaves "Use  for paragraphs".
    """
    xml = """<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><title>A</title><link>https://x.com/1</link>
        <description>Use &lt;strong&gt;bold&lt;/strong&gt; for emphasis</description>
      </item></channel></rss>"""
    article = parse_feed(xml).articles[0]

    assert article.content == "Use <strong>bold</strong> for emphasis"
    assert article.summary == "Use bold for emphasis"

    # The shape it cannot be told apart from, asserted side by side.
    assert rss_parser._looks_like_markup("Hello <b>world</b>, welcome")


def test_a_bare_void_tag_is_left_as_text():
    """"one<br>two" really is markup, but so is "use <br> to break lines", and
    the two are indistinguishable. Only the second loses text if we guess wrong,
    so the tie goes to leaving it alone: misjudging the first just shows a `<br>`
    on screen, which is visible and fixable."""
    assert not rss_parser._looks_like_markup("one<br>two")
    assert not rss_parser._looks_like_markup("use <br> to break lines")
    assert rss_parser._plain_text("use <br> to break lines") == "use <br> to break lines"


def test_plain_text_leaves_tag_shaped_prose_alone():
    assert rss_parser._plain_text("Use <p> for paragraphs") == "Use <p> for paragraphs"
    assert rss_parser._plain_text("<p>Use <b>bold</b></p>") == "Use bold"


def test_parse_rss_no_articles():
    xml = """<rss version="2.0"><channel><title>Empty</title><link>https://x.com</link></channel></rss>"""
    feed = parse_feed(xml)
    assert feed.title == "Empty"
    assert feed.articles == []


def test_parse_feed_rejects_entity_expansion():
    """A billion-laughs payload from a remote feed server must raise a plain
    ValueError (the same failure mode as any other malformed feed, and what
    services.feed_discovery's narrow `except ValueError` already expects) —
    not blow up memory/CPU or raise an unhandled defusedxml exception that
    turns an anonymous /api/discover call into a 500."""
    with pytest.raises(ValueError):
        parse_feed(ENTITY_EXPANSION_RSS)


def test_parse_feed_rejects_malformed_xml():
    with pytest.raises(ValueError):
        parse_feed("<not xml")


_RealAsyncClient = httpx.AsyncClient


def _mock_client_factory(handler):
    """Build a replacement for httpx.AsyncClient that routes through a
    MockTransport instead of the network, ignoring follow_redirects (the
    code under test must handle redirects itself, not delegate to httpx)."""

    def factory(*args, **kwargs):
        kwargs.pop("follow_redirects", None)
        kwargs["transport"] = httpx.MockTransport(handler)
        return _RealAsyncClient(*args, **kwargs)

    return factory


@pytest.mark.asyncio
async def test_fetch_and_parse_follows_safe_redirect():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "start.example.com":
            return httpx.Response(302, headers={"location": "https://example.com/feed.xml"})
        return httpx.Response(
            200, text=RSS_SAMPLE, headers={"content-type": "application/rss+xml"}
        )

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        feed = await rss_parser.fetch_and_parse("https://start.example.com/")
    assert feed.title == "Test Feed"


@pytest.mark.asyncio
async def test_fetch_and_parse_rejects_redirect_to_private_ip():
    def handler(request: httpx.Request) -> httpx.Response:
        # Only reached if the redirect target isn't rejected first.
        return httpx.Response(
            302, headers={"location": "http://169.254.169.254/latest/meta-data/"}
        )

    def fake_is_safe_host(host: str, timeout: float | None = None) -> bool:
        return host != "169.254.169.254"

    with (
        patch("services.feed_discovery._is_safe_host", side_effect=fake_is_safe_host),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        with pytest.raises(Exception):
            await rss_parser.fetch_and_parse("https://start.example.com/")


@pytest.mark.asyncio
async def test_fetch_and_parse_rejects_too_many_redirects():
    def handler(request: httpx.Request) -> httpx.Response:
        n = int(request.url.path.strip("/") or 0)
        return httpx.Response(302, headers={"location": f"https://start.example.com/{n + 1}"})

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        with pytest.raises(Exception):
            await rss_parser.fetch_and_parse("https://start.example.com/0", max_redirects=3)


@pytest.mark.asyncio
async def test_fetch_and_parse_rejects_oversized_response():
    from services.feed_discovery import MAX_FEED_BYTES

    oversized_body = b"<rss>" + b"a" * (MAX_FEED_BYTES + 1)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, content=oversized_body, headers={"content-type": "application/rss+xml"}
        )

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        with pytest.raises(Exception):
            await rss_parser.fetch_and_parse("https://start.example.com/")


@pytest.mark.asyncio
async def test_fetch_and_parse_conditional_sends_stored_validators():
    seen: list[dict[str, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append({
            "if-none-match": request.headers.get("if-none-match"),
            "if-modified-since": request.headers.get("if-modified-since"),
        })
        return httpx.Response(
            200,
            text=RSS_SAMPLE,
            headers={
                "content-type": "application/rss+xml",
                "etag": 'W/"fresh"',
                "last-modified": "Thu, 02 Jan 2025 00:00:00 GMT",
            },
        )

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        result = await rss_parser.fetch_and_parse_conditional(
            "https://example.com/feed.xml",
            etag='W/"old"',
            last_modified="Wed, 01 Jan 2025 00:00:00 GMT",
        )

    assert seen == [{
        "if-none-match": 'W/"old"',
        "if-modified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
    }]
    assert result.not_modified is False
    assert result.parsed is not None
    assert result.parsed.title == "Test Feed"
    # Fresh validators come back for storage on the feed row.
    assert result.etag == 'W/"fresh"'
    assert result.last_modified == "Thu, 02 Jan 2025 00:00:00 GMT"


@pytest.mark.asyncio
async def test_fetch_and_parse_conditional_omits_headers_when_no_validators():
    seen: list[dict[str, str | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append({
            "if-none-match": request.headers.get("if-none-match"),
            "if-modified-since": request.headers.get("if-modified-since"),
        })
        return httpx.Response(
            200, text=RSS_SAMPLE, headers={"content-type": "application/rss+xml"}
        )

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        result = await rss_parser.fetch_and_parse_conditional("https://example.com/feed.xml")

    assert seen == [{"if-none-match": None, "if-modified-since": None}]
    assert result.parsed is not None
    assert result.etag is None


@pytest.mark.asyncio
async def test_fetch_and_parse_conditional_handles_304():
    """304 carries no body. It is not a 4xx/5xx so raise_for_status lets it
    through, and httpx's is_redirect is False for it — without an explicit
    branch the empty body reaches parse_feed and surfaces as "malformed XML",
    turning a success-with-no-change into a spurious feed failure.
    """
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(304)

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        result = await rss_parser.fetch_and_parse_conditional(
            "https://example.com/feed.xml", etag='W/"kept"'
        )

    assert result.not_modified is True
    assert result.parsed is None
    # A 304 that echoes no validators must not clear the stored ones, or every
    # later poll would go out unconditional.
    assert result.etag == 'W/"kept"'


@pytest.mark.asyncio
async def test_unconditional_fetch_rejects_unsolicited_304():
    """fetch_and_parse sends no validators, so a 304 is the server misbehaving.
    It must raise rather than yield an empty body that resurfaces later as a
    misleading "malformed feed XML"."""
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(304)

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        with pytest.raises(Exception):
            await rss_parser.fetch_and_parse("https://example.com/feed.xml")


@pytest.mark.asyncio
async def test_fetch_and_parse_conditional_still_guards_redirects_to_private_ips():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            302, headers={"location": "http://169.254.169.254/latest/meta-data/"}
        )

    def fake_is_safe_host(host: str, timeout: float | None = None) -> bool:
        return host != "169.254.169.254"

    with (
        patch("services.feed_discovery._is_safe_host", side_effect=fake_is_safe_host),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        with pytest.raises(Exception):
            await rss_parser.fetch_and_parse_conditional("https://start.example.com/")


@pytest.mark.asyncio
async def test_fetch_and_parse_conditional_rejects_oversized_response():
    from services.feed_discovery import MAX_FEED_BYTES

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content=b"<rss>" + b"a" * (MAX_FEED_BYTES + 1),
            headers={"content-type": "application/rss+xml"},
        )

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        with pytest.raises(Exception):
            await rss_parser.fetch_and_parse_conditional("https://example.com/feed.xml")


@pytest.mark.asyncio
async def test_fetch_and_parse_uses_configured_user_agent(monkeypatch):
    """DISCOVERY_USER_AGENT must apply to feed ingestion too, not only to
    candidate discovery — /discover/import, admin import/refresh and OPML
    import all fetch through fetch_and_parse().
    """
    monkeypatch.setenv("DISCOVERY_USER_AGENT", "CustomAgent/9.9")
    seen: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers.get("user-agent"))
        return httpx.Response(
            200, text=RSS_SAMPLE, headers={"content-type": "application/rss+xml"}
        )

    with (
        patch("services.feed_discovery._is_safe_host", return_value=True),
        patch("httpx.AsyncClient", new=_mock_client_factory(handler)),
    ):
        await rss_parser.fetch_and_parse("https://example.com/feed.xml")

    assert seen == ["CustomAgent/9.9"]


def test_untitled_items_take_the_start_of_their_text_as_a_title():
    """Microblog feeds leave <title> out on purpose; every post used to be
    listed as "Untitled"."""
    long_post = "這是一則很長的貼文" * 20
    xml = f"""<rss version="2.0"><channel><title>T</title><link>https://x.com</link>
      <item><link>https://x.com/1</link><description>&lt;p&gt;今天  天氣\n很好&lt;/p&gt;</description></item>
      <item><title>   </title><link>https://x.com/2</link><description>{long_post}</description></item>
      <item><link>https://x.com/3</link></item>
    </channel></rss>"""
    titles = [a.title for a in parse_feed(xml).articles]

    assert titles[0] == "今天 天氣 很好"
    assert titles[1] == long_post[:80] + "…"
    assert titles[2] == "Untitled"


def test_untitled_atom_entry_takes_the_start_of_its_text():
    xml = """<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
      <entry><id>https://a.example/1</id><link href="https://a.example/1"/>
        <content type="html">&lt;p&gt;Shipped the new release today&lt;/p&gt;</content></entry>
      <entry><title>Named</title><id>https://a.example/2</id><link href="https://a.example/2"/></entry>
    </feed>"""
    titles = [a.title for a in parse_feed(xml).articles]

    assert titles == ["Shipped the new release today", "Named"]


def test_rss_author_shows_the_name_not_the_address():
    """RSS 2.0 <author> is an address, typically "addr (Name)"; the address
    used to be shown on every article and matched by the author search."""
    xml = """<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>T</title><link>https://x.com</link>
      <item><title>a</title><link>https://x.com/1</link><author>noreply@blogger.com (王小明)</author></item>
      <item><title>b</title><link>https://x.com/2</link><author>jane@example.com</author></item>
      <item><title>c</title><link>https://x.com/3</link><author>jane@example.com</author><dc:creator>Jane Doe</dc:creator></item>
      <item><title>d</title><link>https://x.com/4</link><author>Alice (editor)</author></item>
    </channel></rss>"""
    authors = [a.author for a in parse_feed(xml).articles]

    assert authors == ["王小明", None, "Jane Doe", "Alice (editor)"]


def test_titles_are_plain_text_even_when_sent_escaped():
    """CDATA-wrapped or Atom type="html" titles keep their escaping through
    the XML parser; "&amp;" and "&#8217;" used to show up on screen."""
    rss = """<rss version="2.0"><channel><title><![CDATA[Tom &amp; Jerry]]></title><link>https://x.com</link>
      <item><title><![CDATA[It&#8217;s <em>here</em>]]></title><link>https://x.com/1</link></item>
      <item><title>Use &lt;p&gt; for paragraphs</title><link>https://x.com/2</link></item>
    </channel></rss>"""
    feed = parse_feed(rss)
    assert feed.title == "Tom & Jerry"
    assert [a.title for a in feed.articles] == ["It’s here", "Use <p> for paragraphs"]

    atom = """<feed xmlns="http://www.w3.org/2005/Atom"><title type="html">A &amp;amp; B</title>
      <entry><title type="html">5 &amp;lt; 6 &amp;amp; more</title><id>https://a.example/1</id><link href="https://a.example/1"/></entry>
    </feed>"""
    feed = parse_feed(atom)
    assert feed.title == "A & B"
    assert feed.articles[0].title == "5 < 6 & more"


def test_relative_item_links_are_made_absolute_against_the_site():
    rss = """<rss version="2.0"><channel><title>T</title><link>https://blog.example/</link>
      <item><title>a</title><link>/2024/05/post/</link></item>
      <item><title>b</title><link>https://other.example/x</link></item>
      <item><title>c</title><guid isPermaLink="false">12345</guid></item>
      <item><title>d</title><link>javascript:alert(1)</link></item>
    </channel></rss>"""
    assert [a.url for a in parse_feed(rss).articles] == [
        "https://blog.example/2024/05/post/",
        "https://other.example/x",
        "12345",  # a guid is not resolved
        "javascript:alert(1)",  # has a scheme: not touched here
    ]

    atom = """<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
      <link href="https://site.example/blog/" rel="alternate"/>
      <entry><title>x</title><link href="posts/1.html"/><id>tag:site.example,2024:1</id></entry>
      <entry><title>y</title><id>tag:site.example,2024:2</id></entry>
    </feed>"""
    assert [a.url for a in parse_feed(atom).articles] == [
        "https://site.example/blog/posts/1.html",
        "tag:site.example,2024:2",
    ]


def test_relative_links_stay_as_they_are_without_an_http_site():
    rss = """<rss version="2.0"><channel><title>T</title>
      <item><title>a</title><link>/post</link></item></channel></rss>"""
    assert parse_feed(rss).articles[0].url == "/post"


RDF_SAMPLE = """<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/"
  xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel rdf:about="https://x.jp/">
    <title>日本のブログ</title><link>https://x.jp/</link><description>説明</description><dc:language>ja</dc:language>
  </channel>
  <item rdf:about="https://x.jp/1">
    <title>最初の記事</title><link>https://x.jp/1</link><description>要約</description>
    <content:encoded><![CDATA[<p>本文</p>]]></content:encoded>
    <dc:date>2024-05-01T10:00:00+09:00</dc:date><dc:creator>山田</dc:creator>
  </item>
  <item rdf:about="https://x.jp/2"><title>二番目</title><link>/2</link></item>
</rdf:RDF>"""


def test_parse_rss1_rdf_feed():
    """RSS 1.0 feeds used to be rejected as an unknown format."""
    feed = parse_feed(RDF_SAMPLE)

    assert (feed.title, feed.website_url, feed.language) == ("日本のブログ", "https://x.jp/", "ja")
    first, second = feed.articles
    assert (first.title, first.url, first.summary, first.content, first.author) == (
        "最初の記事", "https://x.jp/1", "要約", "<p>本文</p>", "山田",
    )
    assert first.published_at.isoformat() == "2024-05-01T01:00:00+00:00"
    assert second.url == "https://x.jp/2"


def test_rss2_items_dated_with_dc_date():
    xml = """<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>T</title><link>https://x.com</link>
      <item><title>a</title><link>https://x.com/1</link><dc:date>2024-05-01T10:00:00Z</dc:date></item>
    </channel></rss>"""
    assert parse_feed(xml).articles[0].published_at.isoformat() == "2024-05-01T10:00:00+00:00"


def test_parse_json_feed():
    """JSON Feed (jsonfeed.org) used to fail as malformed XML."""
    text = """\ufeff{
      "version": "https://jsonfeed.org/version/1.1",
      "title": "Micro &amp; Blog", "home_page_url": "https://m.example/", "language": "en",
      "authors": [{"name": "Feed Author"}],
      "items": [
        {"id": "1", "url": "/2024/a", "title": "Hello", "content_html": "<p>Body</p>",
         "date_published": "2024-05-01T10:00:00+02:00", "authors": [{"name": "Ann"}]},
        {"id": "https://m.example/2", "content_text": "Just a note.\\n\\nSecond <b>line</b>."},
        {"id": "tag:3", "external_url": "https://elsewhere.example/x", "summary": "Linked", "title": 7},
        "not an item"
      ]
    }"""
    feed = parse_feed(text)

    assert (feed.title, feed.website_url, feed.language) == ("Micro & Blog", "https://m.example/", "en")
    first, second, third = feed.articles
    assert (first.url, first.title, first.content, first.summary, first.author) == (
        "https://m.example/2024/a", "Hello", "<p>Body</p>", "Body", "Ann",
    )
    assert first.published_at.isoformat() == "2024-05-01T08:00:00+00:00"
    # Text-only post: escaped into paragraphs, titled from its text, feed author as default.
    assert second.url == "https://m.example/2"
    assert second.content == "<p>Just a note.</p><p>Second &lt;b&gt;line&lt;/b&gt;.</p>"
    assert second.title == "Just a note. Second <b>line</b>."
    assert second.author == "Feed Author"
    # A non-string title is ignored; external_url stands in for url.
    assert (third.url, third.title) == ("https://elsewhere.example/x", "Linked")


@pytest.mark.parametrize("text", ['{"version": "1"}', '{"title": "x"}', "{not json", "[" * 100000])
def test_non_json_feed_json_is_rejected(text):
    with pytest.raises(ValueError):
        parse_feed(text if not text.startswith("[") else "{" + text)


def test_youtube_style_media_group_becomes_summary_and_content():
    """YouTube channel feeds carry their only text in media:group; such
    entries used to arrive with no summary and no body."""
    atom = """<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
      <title>Channel</title><link rel="alternate" href="https://www.youtube.com/channel/x"/>
      <entry><title>Video</title><link rel="alternate" href="https://www.youtube.com/watch?v=1"/><id>yt:video:1</id>
        <media:group><media:title>Video</media:title>
          <media:thumbnail url="https://i.ytimg.com/vi/1/hqdefault.jpg" width="480" height="360"/>
          <media:description>First line &lt;b&gt;bold&lt;/b&gt;

Second paragraph</media:description></media:group></entry>
      <entry><title>Has text</title><link rel="alternate" href="https://x.example/2"/><id>2</id>
        <summary>Own summary</summary>
        <media:group><media:description>ignored</media:description></media:group></entry>
    </feed>"""
    video, other = parse_feed(atom).articles

    assert video.summary == "First line <b>bold</b> Second paragraph"
    assert video.content == (
        '<p><img src="https://i.ytimg.com/vi/1/hqdefault.jpg" alt=""></p>'
        "<p>First line &lt;b&gt;bold&lt;/b&gt;</p><p>Second paragraph</p>"
    )
    assert (other.summary, other.content) == ("Own summary", None)


def test_media_thumbnail_must_be_http_and_rss_items_use_it_too():
    rss = """<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>T</title><link>https://x.com</link>
      <item><title>a</title><link>https://x.com/1</link><media:thumbnail url="javascript:alert(1)"/></item>
      <item><title>b</title><link>https://x.com/2</link><media:description>Photo caption</media:description>
        <media:thumbnail url="https://x.com/p.jpg"/></item>
    </channel></rss>"""
    first, second = parse_feed(rss).articles

    assert (first.summary, first.content) == (None, None)
    assert second.summary == "Photo caption"
    assert second.content == '<p><img src="https://x.com/p.jpg" alt=""></p><p>Photo caption</p>'


def test_podcast_episode_summary_from_itunes_tags():
    rss = """<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>P</title><link>https://p.example</link>
      <item><title>Ep 1</title><link>https://p.example/1</link><itunes:summary>Guest  talk &amp; news</itunes:summary></item>
      <item><title>Ep 2</title><link>https://p.example/2</link><itunes:subtitle>Short one</itunes:subtitle></item>
      <item><title>Ep 3</title><link>https://p.example/3</link><description>Own</description><itunes:summary>ignored</itunes:summary></item>
    </channel></rss>"""
    assert [a.summary for a in parse_feed(rss).articles] == ["Guest talk & news", "Short one", "Own"]


def test_atom_text_content_is_escaped_into_paragraphs():
    atom = """<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title>
      <entry><title>t</title><id>1</id><link href="https://a.example/1"/>
        <content type="text">Use &lt;script&gt; carefully.

Second paragraph &amp; more</content></entry>
      <entry><title>u</title><id>2</id><link href="https://a.example/2"/>
        <content>&lt;p&gt;Untyped but HTML&lt;/p&gt;</content></entry>
      <entry><title>v</title><id>3</id><link href="https://a.example/3"/>
        <content src="https://a.example/3.mp4" type="video/mp4"/><summary>Video</summary></entry>
    </feed>"""
    first, second, third = parse_feed(atom).articles

    assert first.content == "<p>Use &lt;script&gt; carefully.</p><p>Second paragraph &amp; more</p>"
    assert first.summary == "Use <script> carefully. Second paragraph & more"
    assert second.content == "<p>Untyped but HTML</p>"
    assert (third.content, third.summary) == (None, "Video")


def test_dates_without_a_zone_follow_the_feed_language():
    def first_date(language: str, date: str) -> str:
        xml = f"""<rss version="2.0"><channel><title>T</title><link>https://x.com</link><language>{language}</language>
          <item><title>a</title><link>https://x.com/1</link><pubDate>{date}</pubDate></item></channel></rss>"""
        return parse_feed(xml).articles[0].published_at.isoformat()

    assert first_date("zh-TW", "2024-05-01 10:00:00") == "2024-05-01T02:00:00+00:00"
    assert first_date("ja", "Wed, 01 May 2024 10:00:00") == "2024-05-01T01:00:00+00:00"
    assert first_date("en", "2024-05-01 10:00:00") == "2024-05-01T10:00:00+00:00"
    # A named zone, or RFC 822's -0000, always wins over the language.
    assert first_date("zh-CN", "Wed, 01 May 2024 10:00:00 +0000") == "2024-05-01T10:00:00+00:00"
    assert first_date("zh-CN", "Wed, 01 May 2024 10:00:00 -0000") == "2024-05-01T10:00:00+00:00"
    assert first_date("zh-CN", "2024-05-01T10:00:00+09:00") == "2024-05-01T01:00:00+00:00"


def test_untitled_sources_are_named_after_their_site():
    rss = """<rss version="2.0"><channel><link>https://www.blog.example/</link></channel></rss>"""
    atom = """<feed xmlns="http://www.w3.org/2005/Atom"><link rel="alternate" href="https://news.example/"/></feed>"""
    bare = """<rss version="2.0"><channel><title> </title></channel></rss>"""
    assert [parse_feed(x).title for x in (rss, atom, bare)] == ["blog.example", "news.example", "Untitled"]


def test_has_title_marks_a_stand_in_source_title():
    assert parse_feed('<rss version="2.0"><channel><title>Named</title></channel></rss>').has_title is True
    assert parse_feed('<rss version="2.0"><channel><link>https://a.example/</link></channel></rss>').has_title is False


def test_feed_description_is_plain_text():
    rss = (
        '<rss version="2.0"><channel><title>T</title><link>https://example.com/</link>'
        "<description>&lt;p&gt;Notes  on &amp;amp; about &lt;b&gt;Go&lt;/b&gt;&lt;/p&gt;</description>"
        "</channel></rss>"
    )
    assert parse_feed(rss).description == "Notes on & about Go"
    atom = (
        '<feed xmlns="http://www.w3.org/2005/Atom"><title>T</title>'
        '<subtitle type="html">&lt;em&gt;Weekly&lt;/em&gt; links</subtitle></feed>'
    )
    assert parse_feed(atom).description == "Weekly links"


def test_feed_description_keeps_angle_brackets_that_are_text():
    rss = (
        '<rss version="2.0"><channel><title>T</title>'
        "<description>Use &lt;p&gt; for paragraphs</description></channel></rss>"
    )
    assert parse_feed(rss).description == "Use <p> for paragraphs"


def test_podcast_enclosure_becomes_a_link_after_the_notes():
    rss = (
        '<rss version="2.0"><channel><title>Pod</title><link>https://pod.example/</link>'
        '<item><title>Ep 1</title><link>https://pod.example/1</link>'
        '<description>Show notes &amp; links</description>'
        '<enclosure url="https://cdn.pod.example/ep1.mp3?x=1&amp;y=2" type="audio/mpeg" length="1"/></item>'
        '<item><title>Ep 2</title><link>https://pod.example/2</link>'
        '<description>&lt;p&gt;Already &lt;a href="https://cdn.pod.example/ep2.m4a"&gt;linked&lt;/a&gt;&lt;/p&gt;</description>'
        '<enclosure url="https://cdn.pod.example/ep2.m4a"/></item>'
        '<item><title>Cover</title><link>https://pod.example/3</link><description>notes</description>'
        '<enclosure url="https://cdn.pod.example/cover.jpg" type="image/jpeg"/></item>'
        '<item><title>Bad</title><link>https://pod.example/4</link><description>notes</description>'
        '<enclosure url="javascript:alert(1)" type="audio/mpeg"/></item>'
        '</channel></rss>'
    )
    first, second, cover, bad = parse_feed(rss).articles
    assert first.content == (
        '<p>Show notes &amp; links</p>'
        '<p class="enclosure"><a href="https://cdn.pod.example/ep1.mp3?x=1&amp;y=2">收聽這一集的音檔</a></p>'
    )
    assert first.summary == "Show notes & links"
    assert second.content.count("ep2.m4a") == 1  # the notes already link it
    assert cover.content is None and bad.content is None


def test_atom_enclosure_link_and_video_by_extension():
    atom = (
        '<feed xmlns="http://www.w3.org/2005/Atom"><title>V</title>'
        '<entry><title>Clip</title><link rel="alternate" href="https://v.example/1"/>'
        '<link rel="enclosure" href="https://v.example/clip.mp4"/>'
        '<summary>About the clip</summary></entry></feed>'
    )
    entry = parse_feed(atom).articles[0]
    assert entry.content.endswith('<p class="enclosure"><a href="https://v.example/clip.mp4">觀看這一集的影片</a></p>')
    assert entry.content.startswith("<p>About the clip</p>")


def test_json_feed_audio_attachment_becomes_a_link():
    import json
    doc = json.dumps({
        "version": "https://jsonfeed.org/version/1.1", "title": "Pod",
        "items": [
            {"id": "1", "url": "https://pod.example/1", "content_text": "Notes",
             "attachments": [{"url": "https://pod.example/cover.png", "mime_type": "image/png"},
                             {"url": "https://cdn.pod.example/1.mp3", "mime_type": "audio/mpeg"}]},
            {"id": "2", "url": "https://pod.example/2", "content_text": "No audio",
             "attachments": "not a list"},
        ],
    })
    first, second = parse_feed(doc).articles
    assert first.content == '<p>Notes</p><p class="enclosure"><a href="https://cdn.pod.example/1.mp3">收聽這一集的音檔</a></p>'
    assert second.content == "<p>No audio</p>"


@pytest.mark.parametrize("duration,label", [
    ("2712", "收聽這一集的音檔（約 45 分鐘）"),
    ("45:12", "收聽這一集的音檔（約 45 分鐘）"),
    ("1:02:00", "收聽這一集的音檔（約 62 分鐘）"),
    ("20", "收聽這一集的音檔（約 1 分鐘）"),
    ("soon", "收聽這一集的音檔"),
    ("0", "收聽這一集的音檔"),
])
def test_podcast_link_names_the_episode_length(duration, label):
    rss = (
        '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>P</title>'
        '<item><title>E</title><link>https://p.example/1</link><description>n</description>'
        f'<itunes:duration>{duration}</itunes:duration>'
        '<enclosure url="https://p.example/1.mp3" type="audio/mpeg"/></item></channel></rss>'
    )
    assert f">{label}</a>" in parse_feed(rss).articles[0].content


def test_go_template_errors_are_dropped_from_titles():
    rss = (
        '<rss version="2.0"><channel><title>Ryan Prior%!s(&lt;nil&gt;)%!s(&lt;nil&gt;)</title>'
        '<item><title>Post %!d(MISSING) one</title><link>https://r.example/1</link></item>'
        '<item><title>100%! sure (really)</title><link>https://r.example/2</link></item>'
        '</channel></rss>'
    )
    feed = parse_feed(rss)
    assert feed.title == "Ryan Prior"
    assert [a.title for a in feed.articles] == ["Post one", "100%! sure (really)"]
