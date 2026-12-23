from __future__ import annotations
import html as html_lib
import json
import re
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlsplit

from defusedxml.common import DefusedXmlException
from defusedxml.ElementTree import fromstring as safe_fromstring


RSS_NS = ""
ATOM_NS = "http://www.w3.org/2005/Atom"
CONTENT_NS = "http://purl.org/rss/1.0/modules/content/"
DC_NS = "http://purl.org/dc/elements/1.1/"
RSS1_NS = "http://purl.org/rss/1.0/"
MEDIA_NS = "http://search.yahoo.com/mrss/"
ITUNES_NS = "http://www.itunes.com/dtds/podcast-1.0.dtd"
RDF_NS = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"

# Everything between a tag's name and its closing `>`, quote-aware.
#
# An attribute value may legally contain a raw `>` (`<p title="2 > 1">`). A plain
# `[^>]*` stopped at that inner one and treated the remainder as text, so the
# stored summary came out as `1">Hi` — attribute source leaking into prose.
#
# The three alternatives are mutually exclusive on their first character, so the
# star is deterministic and cannot backtrack exponentially on hostile feed input.
_ATTRS = r"""(?:[^>"']|"[^"]*"|'[^']*')*"""

# Deliberately conservative: the opening `<` must be followed by a letter or a
# `/`, so prose like "if x < 3 and y > 2" is left alone. A greedy `<[^>]+>`
# would eat the middle of that sentence.
#
# The plain `[^>]*` form is kept as a last alternative for a tag with an
# unbalanced quote (`<p title="unclosed>`), which the quote-aware form cannot
# match. Order matters: the quote-aware branch has to be tried first.
_TAG_RE = re.compile(
    rf"<!--.*?-->|</?[a-zA-Z]{_ATTRS}>|</?[a-zA-Z][^>]*>",
    re.DOTALL,
)
# Their text is markup source, not readable prose — it has to go before tags
# are stripped, or a stylesheet ends up inside the summary.
_DROP_WHOLE_RE = re.compile(
    rf"<(script|style)\b{_ATTRS}>.*?</\1\s*>", re.DOTALL | re.IGNORECASE
)
_WS_RE = re.compile(r"\s+")
_TAG_NAME_RE = re.compile(r"</?\s*([a-zA-Z][a-zA-Z0-9]*)")
# Tags that imply a break in the text. Everything else is inline and gets
# removed outright: `<a>` and `<em>` are word-internal, and turning them into
# spaces sprayed gaps through Chinese summaries ("这里记录 开源 。").
_BLOCK_TAGS = frozenset(
    {"address", "article", "aside", "blockquote", "br", "dd", "div", "dl", "dt",
     "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6",
     "header", "hr", "li", "main", "nav", "ol", "p", "pre", "section", "table",
     "tbody", "td", "tfoot", "th", "thead", "tr", "ul"}
)


def _tag_to_space(match: re.Match[str]) -> str:
    name = _TAG_NAME_RE.match(match.group(0))
    return " " if name and name.group(1).lower() in _BLOCK_TAGS else ""

# Serialized without a closing tag, matching the HTML spec rather than XML's
# self-closing form (`<br></br>` is two line breaks in a browser).
_VOID_ELEMENTS = frozenset(
    {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
     "param", "source", "track", "wbr"}
)

# Tells an HTML *document* apart from prose that happens to mention a tag.
#
# The two are genuinely indistinguishable by the time we see them: XML requires
# both to be escaped, so a body sent as `&lt;p&gt;text&lt;/p&gt;` and a sentence
# written as `Use &lt;p&gt; for paragraphs` both arrive from the XML parser with
# real `<` characters. Deciding on "contains a tag" got the sentence wrong, and
# the failure was the bad direction — the text was stripped or fed to a renderer
# that swallowed it, so it vanished from the page instead of merely looking ugly.
#
# Three shapes count, and the asymmetry above is why the list stops where it does:
#
#   </x>          a closing tag. Markup that encloses anything has one. Prose
#                 quoting a *paired* tag has one too ("Use <strong>bold</strong>
#                 for emphasis"), and that is knowingly accepted: it is the same
#                 string shape as "Hello <b>world</b>, welcome", an ordinary short
#                 RSS body, so no rule can separate them. The tie-break is the one
#                 below — misreading the sentence renders `bold` in bold and drops
#                 two tags, while misreading the body would put its markup back on
#                 screen as literal tags, which is the bug this file exists to fix.
#                 Every word survives either way; only a *paired* quote is safe
#                 that way, which is why the empty `<p>` case is excluded.
#   <x …/>        explicitly self-closed.
#   <img src=…>   a void element *carrying an attribute*. This is what makes an
#                 image-only description work — very common on photo blogs and
#                 webcomics, where the image is the article. Restricted to void
#                 elements on purpose: "an attribute" on its own would swallow
#                 prose quoting `<a href="…">`, which tech writing does daily.
#
# A *bare* void tag stays out. "one<br>two" really is markup, but so is "use
# <br> to break lines", and only the second one loses text if we guess wrong —
# it would be stripped down to "use  to break lines". Misjudging the first only
# shows a `<br>` on screen: visible, and fixable by whoever notices.
_MARKUP_RE = re.compile(
    r"</[a-zA-Z]"
    rf"|<[a-zA-Z]{_ATTRS}/>"
    # The tag has to actually close, and no `<` may intervene. Without both,
    # unclosed prose like "the <img tag is useful, x = 1" reaches an unrelated
    # `=` further down the sentence and gets called markup.
    rf"|<(?:{'|'.join(sorted(_VOID_ELEMENTS))})\b[^><]*=[^><]*>",
    re.IGNORECASE,
)


@dataclass
class ParsedArticle:
    title: str
    url: str
    summary: str | None = None
    content: str | None = None
    author: str | None = None
    published_at: datetime | None = None


@dataclass
class ParsedFeed:
    title: str
    url: str
    description: str | None = None
    website_url: str | None = None
    language: str | None = None
    articles: list[ParsedArticle] = field(default_factory=list)
    # Plain text: sources' descriptions are shown and searched as text, and
    # plenty of feeds put markup or doubly escaped entities in them.
    # False when `title` is a stand-in (the site's host, or "Untitled")
    # because the feed named itself nothing; a caller holding a better name,
    # such as an OPML outline's, should prefer that.
    has_title: bool = True


def _text(el: ET.Element | None) -> str | None:
    if el is None:
        return None
    return (el.text or "").strip() or None


def _local_name(tag: str) -> str:
    """Drop the `{namespace}` prefix ElementTree puts on qualified names."""
    return tag.split("}", 1)[1] if tag.startswith("{") else tag


def _serialize(el: ET.Element) -> str:
    """Render a parsed element back to HTML source, namespaces stripped.

    Only reached for Atom's `type="xhtml"` content, where the body arrives as
    real child elements. ET.tostring() would emit them as `<ns0:p xmlns:ns0=…>`,
    which is not HTML a browser will style.
    """
    tag = _local_name(el.tag)
    attrs = "".join(
        f' {_local_name(k)}="{html_lib.escape(v, quote=True)}"'
        for k, v in el.attrib.items()
        # An XHTML body carries its namespace declaration as a plain attribute
        # once parsed; re-emitting it into HTML says nothing.
        if _local_name(k) != "xmlns"
    )
    tail = html_lib.escape(el.tail or "", quote=False)

    inner = html_lib.escape(el.text or "", quote=False)
    for child in el:
        inner += _serialize(child)

    if not inner and tag in _VOID_ELEMENTS:
        return f"<{tag}{attrs}>{tail}"
    return f"<{tag}{attrs}>{inner}</{tag}>{tail}"


def _inner_html(el: ET.Element | None) -> str | None:
    """Return an element's payload as HTML source.

    Feeds deliver article bodies two ways. The common one wraps the markup in
    CDATA or escapes it, so the whole body lands in `.text` already unescaped by
    the XML parser — verbatim source we must not touch. Atom's `type="xhtml"`
    instead makes the markup *real child elements*, and `.text` is then just the
    whitespace before the first child. `_text()` only ever read `.text`, so the
    second kind was silently truncated to the empty string.
    """
    if el is None:
        return None
    out = (el.text or "") + "".join(_serialize(child) for child in el)
    return out.strip() or None


def _looks_like_markup(s: str | None) -> bool:
    return bool(s) and _MARKUP_RE.search(s) is not None


_FALLBACK_TITLE_CHARS = 80

# RSS 2.0's <author> is an e-mail address, usually written "addr (Name)".
_AUTHOR_WITH_NAME = re.compile(r"^\s*[^\s@()]+@[^\s()]+\s*\((.+)\)\s*$")
_BARE_EMAIL = re.compile(r"^\s*[^\s@()]+@[^\s@()]+\s*$")


def _clean_author(author: str | None) -> str | None:
    """The name to show for an RSS <author>.

    RSS 2.0 defines the element as an e-mail address, so feeds send
    "noreply@blogger.com (Jane Doe)" — and the reader, the lists and the
    author search showed the whole string, address included. Keep the name in
    the brackets; a bare address names nobody (often a no-reply mailbox), so
    it is dropped rather than published on every article. Anything else
    (most feeds just write a name) is kept as is.
    """
    if not author:
        return None
    named = _AUTHOR_WITH_NAME.match(author)
    if named:
        return named.group(1).strip() or None
    if _BARE_EMAIL.match(author):
        return None
    return author


def _absolute_link(link: str, base: str | None) -> str:
    """An item link made absolute against the feed's site address.

    Some generators write item links as paths ("/2024/05/post/"). Stored as
    is, the 原文 button opened that path on Driftread's own host, and the
    same post looked different from its absolute twin. Resolved only when the
    link has no scheme and the base is an http(s) address; anything else is
    left alone.
    """
    if not link or urlsplit(link).scheme or not base:
        return link
    if urlsplit(base).scheme not in ("http", "https"):
        return link
    resolved = urljoin(base, link)
    return resolved if urlsplit(resolved).scheme in ("http", "https") else link


def _media_fallback(el: ET.Element) -> tuple[str | None, str | None]:
    """(summary, content) from Media RSS, for an item with no text of its own.

    YouTube channel feeds — and other video and photo feeds — put the only
    description in `<media:group><media:description>` next to a
    `<media:thumbnail>`; every such entry used to arrive empty. The
    description is plain text, so it is escaped and split into paragraphs;
    the thumbnail is kept only when it is an http(s) address.
    """
    group = el.find(_tag(MEDIA_NS, "group"))
    holders = [h for h in (group, el) if h is not None]
    description = next((_text(h.find(_tag(MEDIA_NS, "description"))) for h in holders
                        if _text(h.find(_tag(MEDIA_NS, "description")))), None)
    thumbnail = next((h.find(_tag(MEDIA_NS, "thumbnail")).get("url") for h in holders
                      if h.find(_tag(MEDIA_NS, "thumbnail")) is not None
                      and h.find(_tag(MEDIA_NS, "thumbnail")).get("url")), None)
    if thumbnail and urlsplit(thumbnail).scheme not in ("http", "https"):
        thumbnail = None
    parts = []
    if thumbnail:
        parts.append(f'<p><img src="{html_lib.escape(thumbnail, quote=True)}" alt=""></p>')
    if description:
        parts.extend(f"<p>{html_lib.escape(p.strip())}</p>" for p in description.split("\n\n") if p.strip())
    summary = " ".join(description.split()) if description else None
    return summary, "".join(parts) or None


_AUDIO_EXTENSIONS = (".mp3", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".wav", ".flac")
_VIDEO_EXTENSIONS = (".mp4", ".m4v", ".webm", ".mov")


def _enclosure_link(url: str | None, mime: str | None, duration: str | None = None) -> str | None:
    """A paragraph linking a podcast episode's audio (or a video file).

    Podcast feeds carry the episode itself only as an `<enclosure>` (Atom:
    `<link rel="enclosure">`); the reader showed the notes with no way to
    listen. Only http(s) audio or video is linked, judged by the declared
    type or, without one, by the file extension. Images and documents are
    left alone.
    """
    if not url or urlsplit(url.strip()).scheme not in ("http", "https"):
        return None
    url = url.strip()
    kind = (mime or "").split(";")[0].strip().lower()
    path = urlsplit(url).path.lower()
    if kind.startswith("audio/") or (not kind and path.endswith(_AUDIO_EXTENSIONS)):
        label = "收聽這一集的音檔"
    elif kind.startswith("video/") or (not kind and path.endswith(_VIDEO_EXTENSIONS)):
        label = "觀看這一集的影片"
    else:
        return None
    minutes = _duration_minutes(duration)
    if minutes:
        label += f"（約 {minutes} 分鐘）"
    return f'<p class="enclosure"><a href="{html_lib.escape(url, quote=True)}">{label}</a></p>'


def _duration_minutes(value: str | None) -> int | None:
    """Whole minutes (at least 1) from an `itunes:duration`, which is seconds
    or `[HH:]MM:SS`; None for anything else, or for absurd values."""
    text = (value or "").strip()
    if not re.fullmatch(r"\d{1,6}(:\d{1,2}){0,2}", text):
        return None
    seconds = 0
    for part in text.split(":"):
        seconds = seconds * 60 + int(part)
    if not 0 < seconds <= 24 * 3600:
        return None
    return max(1, round(seconds / 60))


def _with_enclosure(content: str | None, summary: str | None, link: str | None, url: str | None) -> str | None:
    """`content` with the enclosure link appended; plain-text notes become an
    escaped paragraph first, so the reader still shows them."""
    if not link or (content and url and url.strip() in content):
        return content
    body = content or (f"<p>{html_lib.escape(summary)}</p>" if summary else "")
    return body + link


def _atom_html(el: ET.Element | None) -> str | None:
    """An Atom text construct as HTML source.

    `type="text"` is plain text: a literal "<" in it is a character, not a
    tag, and its blank lines are paragraph breaks. It used to be stored as if
    it were HTML, so such text could lose words to the sanitizer and ran
    together as one block. Escaped and split into paragraphs here; html and
    xhtml are returned as before. RFC 4287 makes text the default when no
    type is given, but some generators leave the type off HTML bodies, so an
    untyped body that looks like markup is still taken as HTML.
    """
    if el is None:
        return None
    declared = el.get("type")
    kind = (declared or "text").lower()
    if kind not in ("text", "text/plain"):
        return _inner_html(el)
    if declared is None and _looks_like_markup(_inner_html(el)):
        return _inner_html(el)
    text = _text(el)
    if not text:
        return None
    return "".join(f"<p>{html_lib.escape(part.strip())}</p>" for part in re.split(r"\n\s*\n", text) if part.strip())


def _feed_title(title: str | None, website_url: str | None) -> str:
    """A source's name: its own title, else its site's host name.

    A feed without a channel title used to be catalogued as "Untitled", one
    of possibly many; the host ("blog.example.com") at least tells sources
    apart and says where they come from.
    """
    if title:
        return title
    try:
        host = urlsplit(website_url or "").hostname
    except ValueError:
        host = None
    return host.removeprefix("www.") if host else "Untitled"


def _title_text(el: ET.Element | None) -> str | None:
    """A title as plain text.

    Titles are shown as text, but many feeds send them HTML-escaped inside
    CDATA (`<![CDATA[Tom &amp; Jerry]]>`) or as Atom `type="html"`, where the
    XML parser leaves the escaping in place — so "&amp;", "&#8217;" or a
    stray `<em>` appeared on screen verbatim. Run through the same flattening
    as summaries: tags dropped only when the title really is markup,
    entities decoded, whitespace collapsed.
    """
    return _plain_text(_text(el))


def _fallback_title(summary: str | None) -> str:
    """A title for an item that sent none: the start of its text.

    Microblog-style feeds (Mastodon, Bluesky bridges, many status pages) leave
    `<title>` out on purpose, and every such post used to be listed as
    "Untitled". The opening words say far more; long text is cut at
    _FALLBACK_TITLE_CHARS characters with an ellipsis. Nothing to go on: the
    old "Untitled".
    """
    text = " ".join((summary or "").split())
    if not text:
        return "Untitled"
    if len(text) <= _FALLBACK_TITLE_CHARS:
        return text
    return text[:_FALLBACK_TITLE_CHARS].rstrip() + "…"


def _plain_text(markup: str | None) -> str | None:
    """Flatten HTML source into readable text for the `summary` preview field.

    `summary` is rendered as text (bookmark rows, the reader's no-content
    fallback), so storing raw markup in it meant the tags showed up on screen
    verbatim. Nothing is truncated here — callers that want a short preview clamp
    it in CSS, and the reader still needs the whole thing when it is all we have.

    Tags are only stripped from something that is actually a document. A blurb
    reading "Use <p> for paragraphs" is already the plain text we want, and
    stripping it would delete the one token the sentence is about.
    """
    if not markup:
        return None
    if _looks_like_markup(markup):
        text = _TAG_RE.sub(_tag_to_space, _DROP_WHOLE_RE.sub(" ", markup))
    else:
        text = markup
    # Unescaped last either way, so a `&lt;p&gt;` that survived double-escaping
    # upstream becomes visible text rather than being re-parsed as a tag.
    text = html_lib.unescape(text)
    text = _FORMAT_ERROR_RE.sub("", text)
    text = _WS_RE.sub(" ", text).strip()
    return text or None


# What a site's Go template prints when a field is missing:
# "Ryan Prior%!s(<nil>)%!s(<nil>)", "%!d(MISSING)", "%!(EXTRA string=x)".
_FORMAT_ERROR_RE = re.compile(r"%!\w?\((?:<nil>|MISSING|NOVERB|BAD\w+|EXTRA [^()]{0,80})\)")


# UTC offsets for feeds that write dates with no time zone at all
# ("2024-05-01 10:00:00"), by language. Chinese and Japanese/Korean feeds do
# this often, and the dates are local time; read as UTC they came out 8–9
# hours late. Every other language keeps UTC.
_LANGUAGE_OFFSETS = {"zh": 8, "ja": 9, "ko": 9}


def _naive_zone(language: str | None) -> timezone:
    hours = _LANGUAGE_OFFSETS.get((language or "").strip().lower()[:2])
    return timezone(timedelta(hours=hours)) if hours else timezone.utc


def _parse_date(s: str | None, naive_zone: timezone = timezone.utc) -> datetime | None:
    """A feed date in UTC. A date that names no zone at all is taken in
    `naive_zone`. RFC 822's "-0000" parses as naive too, but it does name UTC,
    so it stays UTC."""
    if not s:
        return None
    s = s.strip()
    parsed: datetime | None = None
    try:
        parsed = parsedate_to_datetime(s)
    except Exception:
        try:
            parsed = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except Exception:
            return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc if s.endswith("-0000") else naive_zone)
    return parsed.astimezone(timezone.utc)


def _tag(ns: str, name: str) -> str:
    if ns:
        return f"{{{ns}}}{name}"
    return name


def _parse_rss(root: ET.Element) -> ParsedFeed:
    channel = root.find("channel")
    if channel is None:
        raise ValueError("No <channel> element found")

    feed = ParsedFeed(
        title=_feed_title(_title_text(channel.find("title")), _text(channel.find("link"))),
        has_title=bool(_title_text(channel.find("title"))),
        url=_text(channel.find("link")) or "",
        description=_plain_text(_text(channel.find("description"))),
        website_url=_text(channel.find("link")),
        language=_text(channel.find("language")),
    )

    for item in channel.findall("item"):
        title = _title_text(item.find("title"))
        # Only <link> is resolved: a <guid> need not be an address at all.
        link = _absolute_link(_text(item.find("link")) or "", feed.website_url) or _text(item.find("guid")) or ""
        desc_html = _inner_html(item.find("description"))
        content = _inner_html(item.find(_tag(CONTENT_NS, "encoded")))
        # Plenty of feeds ship the entire article in <description> and never
        # send content:encoded (ruanyifeng's weekly, for one). That left
        # `content` NULL, so the reader fell through to its text-only summary
        # branch and printed the article's markup as literal tags. When the
        # description *is* markup, it is the body.
        if not content and _looks_like_markup(desc_html):
            content = desc_html
        summary = _plain_text(desc_html) or _plain_text(content)
        if not summary and not content:
            summary, content = _media_fallback(item)
        if not summary and not content:
            # Podcast episodes often describe themselves only in iTunes tags.
            summary = _plain_text(_text(item.find(_tag(ITUNES_NS, "summary")))) or _plain_text(
                _text(item.find(_tag(ITUNES_NS, "subtitle")))
            )
        enclosure = item.find("enclosure")
        if enclosure is not None:
            enclosure_url = enclosure.get("url")
            duration = _text(item.find(_tag(ITUNES_NS, "duration")))
            content = _with_enclosure(
                content, summary, _enclosure_link(enclosure_url, enclosure.get("type"), duration), enclosure_url
            )
        title = title or _fallback_title(summary)
        author = _clean_author(_text(item.find("author"))) or _text(item.find(_tag(DC_NS, "creator")))
        # RSS 2.0 feeds built from RSS 1.0 tooling often date items with
        # dc:date (ISO 8601) and no pubDate at all.
        pub_date = _parse_date(
            _text(item.find("pubDate")) or _text(item.find(_tag(DC_NS, "date"))), _naive_zone(feed.language)
        )

        feed.articles.append(ParsedArticle(
            title=title,
            url=link,
            summary=summary,
            content=content,
            author=author,
            published_at=pub_date,
        ))

    return feed


def _parse_rdf(root: ET.Element) -> ParsedFeed:
    """RSS 1.0 (RDF Site Summary).

    Still served by plenty of long-running sites, Japanese blogs and news
    portals especially. Everything sits in the RSS 1.0 namespace, the items
    are siblings of <channel> rather than children, and dates and authors
    come from Dublin Core. These feeds used to fail as an unknown format.
    """
    ns = RSS1_NS
    channel = root.find(_tag(ns, "channel"))
    if channel is None:
        raise ValueError("No <channel> element found")
    website_url = _text(channel.find(_tag(ns, "link")))
    feed = ParsedFeed(
        title=_feed_title(_title_text(channel.find(_tag(ns, "title"))), website_url),
        has_title=bool(_title_text(channel.find(_tag(ns, "title")))),
        url=website_url or "",
        description=_plain_text(_text(channel.find(_tag(ns, "description")))),
        website_url=website_url,
        language=_text(channel.find(_tag(DC_NS, "language"))),
    )
    for item in root.findall(_tag(ns, "item")):
        title = _title_text(item.find(_tag(ns, "title")))
        link = _absolute_link(_text(item.find(_tag(ns, "link"))) or "", website_url) or item.get(_tag(RDF_NS, "about"), "")
        desc_html = _inner_html(item.find(_tag(ns, "description")))
        content = _inner_html(item.find(_tag(CONTENT_NS, "encoded")))
        if not content and _looks_like_markup(desc_html):
            content = desc_html
        summary = _plain_text(desc_html) or _plain_text(content)
        feed.articles.append(ParsedArticle(
            title=title or _fallback_title(summary),
            url=link,
            summary=summary,
            content=content,
            author=_text(item.find(_tag(DC_NS, "creator"))),
            published_at=_parse_date(_text(item.find(_tag(DC_NS, "date"))), _naive_zone(feed.language)),
        ))
    return feed


_JSON_FEED_VERSION = "https://jsonfeed.org/version/"


def _json_str(value: object) -> str | None:
    """A JSON field as a stripped string, or None for anything else."""
    return value.strip() or None if isinstance(value, str) else None


def _json_author(item: dict, feed_data: dict) -> str | None:
    # 1.1 uses `authors` (a list); 1.0 a single `author`; either may sit on
    # the item or, as a default, on the feed.
    for source in (item, feed_data):
        authors = source.get("authors")
        if isinstance(authors, list):
            for author in authors:
                if isinstance(author, dict) and _json_str(author.get("name")):
                    return _json_str(author.get("name"))
        author = source.get("author")
        if isinstance(author, dict) and _json_str(author.get("name")):
            return _json_str(author.get("name"))
    return None


def _parse_json_feed(text: str) -> ParsedFeed:
    """JSON Feed 1.0／1.1 (jsonfeed.org), offered by micro.blog and many
    static-site generators alongside or instead of RSS.

    Untrusted input like any feed: json.loads builds no objects beyond plain
    data, the body is already size-capped by fetch_with_cap, and every field
    is type-checked so an odd value is skipped rather than raising.
    """
    try:
        data = json.loads(text)
    except (ValueError, RecursionError) as e:
        raise ValueError(f"Malformed JSON feed: {e}") from e
    if not isinstance(data, dict) or not str(data.get("version", "")).startswith(_JSON_FEED_VERSION):
        raise ValueError("Not a JSON Feed")
    website_url = _json_str(data.get("home_page_url"))
    feed = ParsedFeed(
        title=_feed_title(_plain_text(_json_str(data.get("title"))), website_url),
        has_title=bool(_plain_text(_json_str(data.get("title")))),
        url=website_url or "",
        description=_plain_text(_json_str(data.get("description"))),
        website_url=website_url,
        language=_json_str(data.get("language")),
    )
    items = data.get("items")
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        link = _absolute_link(_json_str(item.get("url")) or _json_str(item.get("external_url")) or "", website_url)
        if not link:
            item_id = _json_str(item.get("id")) or ""
            link = item_id if urlsplit(item_id).scheme in ("http", "https") else ""
        content = _json_str(item.get("content_html"))
        summary = (
            _plain_text(_json_str(item.get("summary")))
            or _plain_text(content)
            or _plain_text(html_lib.escape(_json_str(item.get("content_text")) or ""))
        )
        if not content and _json_str(item.get("content_text")):
            # Text-only posts: kept as text, shown as paragraphs.
            content = "".join(
                f"<p>{html_lib.escape(part)}</p>"
                for part in (_json_str(item.get("content_text")) or "").split("\n\n")
                if part.strip()
            ) or None
        # JSON Feed's counterpart of <enclosure>: the first audio or video
        # attachment, checked like an RSS one.
        attachments = item.get("attachments") if isinstance(item.get("attachments"), list) else []
        for attachment in attachments[:10]:
            if not isinstance(attachment, dict):
                continue
            att_url, att_type = _json_str(attachment.get("url")), _json_str(attachment.get("mime_type"))
            link_html = _enclosure_link(att_url, att_type)
            if link_html:
                content = _with_enclosure(content, summary, link_html, att_url)
                break
        feed.articles.append(ParsedArticle(
            title=_plain_text(_json_str(item.get("title"))) or _fallback_title(summary),
            url=link,
            summary=summary,
            content=content,
            author=_json_author(item, data),
            published_at=_parse_date(
                _json_str(item.get("date_published")) or _json_str(item.get("date_modified")), _naive_zone(feed.language)
            ),
        ))
    return feed


def _parse_atom(root: ET.Element) -> ParsedFeed:
    ns = ATOM_NS
    website_url = None
    for link_el in root.findall(_tag(ns, "link")):
        rel = link_el.get("rel", "alternate")
        if rel == "alternate":
            website_url = link_el.get("href")
            break
    title = _feed_title(_title_text(root.find(_tag(ns, "title"))), website_url)
    subtitle = _text(root.find(_tag(ns, "subtitle")))

    feed = ParsedFeed(
        title=title,
        url=website_url or "",
        description=_plain_text(subtitle),
        website_url=website_url,
        has_title=bool(_title_text(root.find(_tag(ns, "title")))),
    )

    for entry in root.findall(_tag(ns, "entry")):
        etitle = _title_text(entry.find(_tag(ns, "title")))
        elink = None
        for link_el in entry.findall(_tag(ns, "link")):
            rel = link_el.get("rel", "alternate")
            if rel == "alternate":
                elink = link_el.get("href")
                break
        # Only the link is resolved: an <id> is an identifier, often a tag: URI.
        elink = _absolute_link(elink or "", website_url)
        if not elink:
            elink = _text(entry.find(_tag(ns, "id"))) or ""

        summary_html = _inner_html(entry.find(_tag(ns, "summary")))
        content_el = entry.find(_tag(ns, "content"))
        # An out-of-line <content src="…"/> has no body here; only text kinds
        # and HTML are bodies.
        content = None if content_el is not None and content_el.get("src") else _atom_html(content_el)
        # Same reasoning as the RSS branch: an entry with only a markup
        # <summary> is an entry whose body is that summary.
        if not content and _looks_like_markup(summary_html):
            content = summary_html
        summary = _plain_text(summary_html) or _plain_text(content)
        if not summary and not content:
            summary, content = _media_fallback(entry)
        enclosure = next((l for l in entry.findall(_tag(ns, "link")) if l.get("rel") == "enclosure"), None)
        if enclosure is not None:
            enclosure_url = enclosure.get("href")
            content = _with_enclosure(content, summary, _enclosure_link(enclosure_url, enclosure.get("type")), enclosure_url)
        etitle = etitle or _fallback_title(summary)

        author_el = entry.find(_tag(ns, "author"))
        author = None
        if author_el is not None:
            author = _text(author_el.find(_tag(ns, "name")))

        pub_date = _parse_date(
            _text(entry.find(_tag(ns, "published")))
            or _text(entry.find(_tag(ns, "updated")))
        )

        feed.articles.append(ParsedArticle(
            title=etitle,
            url=elink,
            summary=summary,
            content=content,
            author=author,
            published_at=pub_date,
        ))

    return feed


def parse_feed(xml_text: str) -> ParsedFeed:
    if xml_text.lstrip("\ufeff \t\r\n").startswith("{"):
        return _parse_json_feed(xml_text.lstrip("\ufeff"))
    ET.register_namespace("content", CONTENT_NS)
    ET.register_namespace("dc", DC_NS)
    # safe_fromstring (defusedxml) rejects DTD entity declarations and
    # external references, closing the same billion-laughs / XXE holes that
    # opml.py's import guards against — except here the XML comes from
    # fetch_and_parse/discover_feeds, i.e. an arbitrary remote server chosen
    # by whoever calls the fully public, unauthenticated /api/discover
    # endpoint. A plain xml.etree.ElementTree.fromstring here would let any
    # anonymous caller point at a feed URL serving a malicious payload and
    # exhaust this process's memory/CPU.
    try:
        root = safe_fromstring(xml_text)
    except (ET.ParseError, DefusedXmlException) as e:
        raise ValueError(f"Malformed feed XML: {e}") from e

    tag = root.tag.lower()
    if root.tag == _tag(RDF_NS, "RDF"):
        return _parse_rdf(root)
    if "rss" in tag or root.find("channel") is not None:
        return _parse_rss(root)
    if "feed" in tag or ATOM_NS in root.tag:
        return _parse_atom(root)

    raise ValueError(f"Unknown feed format: {root.tag}")


@dataclass
class ConditionalFetch:
    """Result of a conditional feed fetch. `parsed` is None exactly when
    `not_modified` is True — the server told us nothing changed and sent no
    body, so there is nothing to parse and nothing to upsert.
    """
    not_modified: bool
    parsed: ParsedFeed | None = None
    etag: str | None = None
    last_modified: str | None = None


async def fetch_and_parse_conditional(
    url: str,
    etag: str | None = None,
    last_modified: str | None = None,
    timeout: float = 15.0,
    max_redirects: int = 5,
) -> ConditionalFetch:
    """Fetch and parse a feed, skipping the download when it hasn't changed.

    Used only by the scheduled refresh path (services/feed_refresh.py), which
    has stored validators from the previous poll. The import paths keep using
    fetch_and_parse() — a first fetch has nothing to be conditional on.

    Returns the validators from the response so the caller can store them for
    next time. A server that omits them simply gets an unconditional fetch on
    the following poll; the refresh path falls back to comparing article counts
    to decide whether anything actually changed.
    """
    # Local import for the same circular-import reason as fetch_and_parse below.
    from services.feed_discovery import (
        MAX_FEED_BYTES,
        fetch_with_cap_response,
        ssrf_safe_client,
        user_agent,
        validate_fetch_url,
    )

    headers = {"User-Agent": user_agent()}
    conditional: dict[str, str] = {}
    if etag:
        conditional["If-None-Match"] = etag
    if last_modified:
        conditional["If-Modified-Since"] = last_modified

    current_url = await validate_fetch_url(url, timeout=timeout)
    async with ssrf_safe_client(follow_redirects=False, timeout=timeout, headers=headers) as client:
        resp = await fetch_with_cap_response(
            client,
            current_url,
            MAX_FEED_BYTES,
            max_redirects=max_redirects,
            extra_headers=conditional or None,
        )

    if resp.not_modified:
        # Keep the previously stored validators when the 304 omits them —
        # dropping them would make every subsequent poll unconditional again.
        return ConditionalFetch(
            not_modified=True,
            parsed=None,
            etag=resp.etag or etag,
            last_modified=resp.last_modified or last_modified,
        )

    return ConditionalFetch(
        not_modified=False,
        parsed=parse_feed(resp.text),
        etag=resp.etag,
        last_modified=resp.last_modified,
    )


async def fetch_and_parse(url: str, timeout: float = 15.0, max_redirects: int = 5) -> ParsedFeed:
    # Local import: services.feed_discovery imports ParsedFeed/parse_feed from
    # this module at load time, so importing it back at module level here
    # would be circular. Delegates the actual HTTP fetch to fetch_with_cap,
    # which follows redirects manually and re-validates each hop (a public
    # URL that 302s to e.g. http://169.254.169.254/ must not bypass the SSRF
    # guard) and caps response bytes read — a bare client.get() has no size
    # limit and would let a validated host exhaust memory via a huge body.
    from services.feed_discovery import (
        MAX_FEED_BYTES,
        fetch_with_cap,
        ssrf_safe_client,
        user_agent,
        validate_fetch_url,
    )

    headers = {"User-Agent": user_agent()}
    current_url = await validate_fetch_url(url, timeout=timeout)
    async with ssrf_safe_client(follow_redirects=False, timeout=timeout, headers=headers) as client:
        text, _ctype = await fetch_with_cap(client, current_url, MAX_FEED_BYTES, max_redirects=max_redirects)
    return parse_feed(text)
