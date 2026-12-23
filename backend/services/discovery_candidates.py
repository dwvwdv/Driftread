"""The review queue: recording discovered feeds, and promoting the approved ones.

The status column carries the whole point of this module. A candidate an admin
rejected must never come back — and it *would* come back, because the same feed
keeps being linked from the same articles every cycle. So the write path here
never upserts over `status`; it looks a URL up first and only ever inserts rows
it has confirmed absent.

Promotion writes `feeds` with `next_fetch_at = now()` and nothing else. It must
not fetch articles inline: the existing refresh worker already owns that, and a
bulk approval that fetched would take as long as the feeds are slow.
"""
from __future__ import annotations

import logging
import re
import unicodedata
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Literal
from urllib.parse import urlparse

from services.discovery_config import auto_promote_min_referrers
from services.source_identity import feed_url_aliases, is_comment_feed

if TYPE_CHECKING:
    from supabase import Client

    from services.feed_discovery import DiscoveryCandidate

logger = logging.getLogger(__name__)

MAX_TITLE_LEN = 200
MAX_URL_LEN = 2048


def recent_admissions(db: "Client", limit: int = 10) -> dict:
    """Return one bounded catalog page, including durable first-admission facts."""
    if not 1 <= limit <= 50:
        raise ValueError("Recent admission limit must be between 1 and 50")
    return db.rpc("list_recent_feed_admissions", {"p_limit": limit}).execute().data

# Zero-width characters and bidirectional overrides. A bidi override inside a
# feed title can visually reverse a domain in the reviewer's list — "moc.dab" can
# be made to read as "bad.com" — so a human approving from the queue could be
# looking at something other than what gets stored.
_INVISIBLE = re.compile(
    "[​-‏‪-‮⁠-⁤⁦-⁩﻿]"
)
_WHITESPACE = re.compile(r"\s+")


def sanitize_text(value: str | None, max_len: int = MAX_TITLE_LEN) -> str | None:
    """Make third-party text safe to store in a world-readable table.

    `feeds` is public (migration 004's read policy) and rendered by the Angular
    app, so anything approved out of this queue ends up in front of every visitor.
    Angular escapes interpolation, which handles markup; this handles the things
    escaping doesn't — control characters, invisible characters, and text that
    lies about its own direction.
    """
    if not value:
        return None
    text = _INVISIBLE.sub("", value)
    text = "".join(
        ch for ch in text if ch == "\t" or unicodedata.category(ch) not in ("Cc", "Cf")
    )
    text = _WHITESPACE.sub(" ", text).strip()
    if not text:
        return None
    return text[:max_len]


def normalize_tags(tags: list[str] | None) -> list[str]:
    """Tags as stored on `feeds`: each one cleaned like other third-party
    text, blanks dropped, and repeats that differ only in letter case or
    full/half width ("AI", "ai", "ＡＩ") dropped, keeping the first spelling.
    The catalogue's tag filter matches exactly, so two spellings of one tag
    would split its feeds between two chips."""
    seen: set[str] = set()
    out: list[str] = []
    for item in tags or []:
        text = sanitize_text(item if isinstance(item, str) else None, 100)
        if not text:
            continue
        key = unicodedata.normalize("NFKC", text).casefold()
        if key not in seen:
            seen.add(key)
            out.append(text)
    return out


def sanitize_http_url(value: str | None) -> str | None:
    """A URL we're willing to store, or None. Enforces an http(s) scheme so a
    `javascript:` URL can never reach the database, let alone an href."""
    if not value:
        return None
    candidate = value.strip()
    if not candidate or len(candidate) > MAX_URL_LEN:
        return None
    try:
        parsed = urlparse(candidate)
    except ValueError:
        return None
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        return None
    return candidate


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _row_or_none(result) -> dict | None:
    # postgrest-py has shipped versions where maybe_single().execute() returns a
    # bare None on zero rows instead of a response object (docs/SECURITY.md #20).
    if not result or not getattr(result, "data", None):
        return None
    return result.data


def _find_feed_alias(db: "Client", table: str, column: str, url: str) -> dict | None:
    """Exact scalar filters preserve URLs containing PostgREST punctuation.

    Prefer a manual rejection/hold if historical slash aliases both exist.
    These rows stay untouched; identities here prevent further duplicates.
    """
    found = []
    for alias in feed_url_aliases(url):
        row = _row_or_none(db.table(table).select("*").eq(column, alias)
                           .maybe_single().execute())
        if row:
            found.append(row)
    return next((row for row in found if row.get("status") in {"rejected", "held"}),
                found[0] if found else None)


def _blocked_candidate_alias(db: "Client", candidate: dict) -> dict | None:
    """Only a different row can block explicit approval of a held row itself."""
    for alias in feed_url_aliases(candidate["feed_url"]):
        row = _row_or_none(db.table("discovery_candidates").select("id,status")
                           .eq("feed_url", alias).maybe_single().execute())
        if (row and str(row["id"]) != str(candidate["id"])
                and row.get("status") in {"rejected", "held"}):
            return row
    return None


def _retire_unpromotable(db: "Client", candidate: dict) -> bool:
    """Remove legacy invalid approvals from the retry queue without importing."""
    status = note = None
    if is_comment_feed(candidate["feed_url"]):
        status, note = "rejected", "Excluded from article discovery: comment feed"
    else:
        blocked = _blocked_candidate_alias(db, candidate)
        if blocked:
            status = blocked["status"]
            note = "Preserved existing review decision on a feed URL alias"
    if not status:
        return False
    db.table("discovery_candidates").update({
        "status": status, "review_note": note, "reviewed_at": _now(),
    }).eq("id", str(candidate["id"])).eq("status", candidate["status"]).execute()
    return True


def record_candidates(
    db: "Client", target: dict, candidates: list["DiscoveryCandidate"]
) -> tuple[int, int]:
    """Store a probe's findings. Returns (newly pending, already seen).

    Looks each URL up individually rather than batching with `.in_(...)`. That is
    a security choice, not laziness: these URLs come from remote HTML, and
    PostgREST's filter mini-language treats `,` `(` `)` as syntax
    (docs/SECURITY.md #14). A probe yields at most a handful of URLs, so the
    extra round trips cost nothing worth optimizing.
    """
    new = seen = 0
    target_id = str(target["id"]) if target.get("id") is not None else None
    source_host = target.get("host")

    for candidate in candidates:
        feed_url = sanitize_http_url(getattr(candidate, "feed_url", None))
        if not feed_url or is_comment_feed(feed_url):
            continue

        existing = _find_feed_alias(db, "discovery_candidates", "feed_url", feed_url)
        if existing:
            # Only ever refresh last_seen_at, and only while still pending. An
            # upsert here would flip a 'rejected' row back to 'pending' and
            # re-propose it forever — the exact failure the status column exists
            # to prevent.
            db.table("discovery_candidates").update(
                {"last_seen_at": _now()}
            ).eq("id", str(existing["id"])).eq("status", "pending").execute()
            seen += 1
            continue

        already_a_feed = _find_feed_alias(db, "feeds", "url", feed_url)
        payload = {
            "target_id": target_id,
            "feed_url": feed_url,
            "title": sanitize_text(getattr(candidate, "title", None)),
            "website_url": sanitize_http_url(getattr(candidate, "website_url", None)),
            "sample_titles": [
                text for item in list(getattr(candidate, "sample_titles", None) or ())[:3]
                if (text := sanitize_text(item if isinstance(item, str) else None, 200))
            ],
            "source_host": source_host,
            "referring_feed_count": target.get("referring_feed_count") or 0,
        }
        if already_a_feed:
            # Recorded rather than skipped, so the frontier shows why this host
            # was worth probing even though it added nothing.
            payload["status"] = "imported"
            payload["feed_id"] = str(already_a_feed["id"])
            payload["reviewed_at"] = _now()
        else:
            payload["status"] = "pending"
        inserted = db.table("discovery_candidates").insert(payload).execute()
        if not already_a_feed and inserted.data:
            new += 1

    return (new, seen)


def list_candidates(
    db: "Client",
    status: str | None = "pending",
    min_referrers: int = 0,
    page: int = 1,
    page_size: int = 50,
) -> tuple[list[dict], int]:
    if status == "awaiting_human":
        result = list_review_candidates(
            db, status="awaiting_human", limit=page_size,
            offset=(page - 1) * page_size, min_referrers=min_referrers,
        )
        return result["items"], result["total"]
    query = db.table("discovery_candidates").select("*", count="exact")
    if status:
        query = query.eq("status", status)
    if min_referrers:
        query = query.gte("referring_feed_count", min_referrers)
    offset = (page - 1) * page_size
    result = (
        query.order("referring_feed_count", desc=True)
        .order("discovered_at", desc=True)
        .range(offset, offset + page_size - 1)
        .execute()
    )
    return (list(result.data or []), getattr(result, "count", None) or 0)


def list_review_candidates(
    db: "Client",
    status: Literal["pending", "ready", "awaiting_human"] = "pending",
    limit: int = 20,
    offset: int = 0,
    min_referrers: int = 0,
) -> dict:
    """Read candidates with their latest review, filtering before pagination.

    Pending includes candidates without a review. Ready only includes current,
    claimable external-agent packets. The RPC returns a bounded summary without
    snapshots, policies or lease credentials and an exact pre-pagination total.
    """
    if status not in {"pending", "ready", "awaiting_human"}:
        raise ValueError("Unknown review candidate status")
    if not 1 <= limit <= 200 or offset < 0 or min_referrers < 0:
        raise ValueError("Invalid review candidate pagination")
    result = db.rpc("list_review_candidates", {
        "p_status": status, "p_limit": limit, "p_offset": offset,
        "p_min_referrers": min_referrers,
    }).execute()
    data = result.data
    if isinstance(data, list):
        data = data[0] if data else None
    if not isinstance(data, dict):
        raise RuntimeError("Review candidate query returned no result")
    return data


def get_candidate(db: "Client", candidate_id: str) -> dict | None:
    return _row_or_none(
        db.table("discovery_candidates")
        .select("*")
        .eq("id", str(candidate_id))
        .maybe_single()
        .execute()
    )


def block_host(db: "Client", host: str) -> int:
    """Reject *every* frontier row for `host`. Returns how many were rejected.

    By host and not by target id: discovery_targets is unique on url, so one host
    can legitimately hold several rows (an OPML directory contributing multiple
    feeds from one publisher). Rejecting only the row an admin happened to be
    looking at would leave its siblings pending, and they would go on being
    contacted and proposing feeds from a host that was explicitly blocked.

    The rows stay put rather than being deleted — link_harvest skips any host
    already in discovery_targets, so their continued presence is what makes the
    block permanent without a separate blocklist table.
    """
    if not host:
        return 0
    result = (
        db.table("discovery_targets")
        .update({"status": "rejected"})
        .eq("host", host)
        .execute()
    )
    return len(result.data or [])


class CandidateConflict(Exception):
    """An atomic human action lost to another committed decision."""
    def __init__(self, code: str):
        self.code = code
        self.detail = {
            'code': code,
            'message': ('Candidate is already imported; manage it from feeds' if code == 'candidate_already_imported'
                        else 'Candidate changed; reload before retrying'),
        }
        super().__init__(self.detail['message'])


def _decide_candidate(db: "Client", candidate_id: str, decision: str, note: str | None, block_host_too: bool) -> dict | None:
    candidate = get_candidate(db, candidate_id)
    if not candidate:
        return None
    result = db.rpc("decide_discovery_candidate", {
        "p_candidate_id": str(candidate_id), "p_decision": decision,
        "p_expected_version": candidate.get("review_version", 1),
        "p_note": sanitize_text(note, 500), "p_block_host": block_host_too,
    }).execute()
    row = getattr(result, "data", None)
    if isinstance(row, list):
        row = row[0] if row else None
    if row and row.get("error"):
        if row["error"] == "not_found":
            return None
        raise CandidateConflict(row["error"])
    return row


def hold_candidate(db: "Client", candidate_id: str, note: str | None = None) -> dict | None:
    """Hold an uncollected endpoint; a completed admission is a conflict."""
    return _decide_candidate(db, candidate_id, "held", note, False)


def reject_candidate(db: "Client", candidate_id: str, note: str | None = None, block_host_too: bool = False) -> dict | None:
    """Reject and optionally block the host atomically, before admission."""
    return _decide_candidate(db, candidate_id, "rejected", note, block_host_too)


def _mark_imported(db: "Client", candidate_id: str, feed_id: str) -> None:
    db.table("discovery_candidates").update({
        "status": "imported",
        "feed_id": str(feed_id),
        "reviewed_at": _now(),
    }).eq("id", str(candidate_id)).execute()


def promote_candidate(
    db: "Client",
    candidate: dict,
    category: str | None = None,
    tags: list[str] | None = None,
) -> dict | None:
    """Create the `feeds` row for an approved candidate. Never fetches."""
    feed_url = sanitize_http_url(candidate.get("feed_url"))
    if not feed_url or is_comment_feed(feed_url):
        return None

    result = db.rpc("promote_discovery_candidate", {
        "p_candidate_id": str(candidate["id"]),
        "p_category": sanitize_text(category, 100) if category is not None else None,
        "p_tags": normalize_tags(tags) if tags is not None else None,
        "p_manual": False,
    }).execute()
    row = getattr(result, "data", None)
    if isinstance(row, list):
        row = row[0] if row else None
    return row if row and not row.get("error") else None


def approve_candidate(
    db: "Client",
    candidate_id: str,
    category: str | None = None,
    tags: list[str] | None = None,
) -> tuple[dict | None, str]:
    """Approve and promote in one step. Returns (feed_row, outcome).

    Outcomes include "comment_feed" and "alias_blocked", rejected before any
    status change; the remaining outcomes are "imported", "not_found",
    "already_rejected", "failed". The
    router maps those to status codes.
    """
    candidate = get_candidate(db, candidate_id)
    if not candidate:
        return (None, "not_found")
    if candidate.get("status") == "rejected":
        # Approving something previously rejected has to be explicit; silently
        # reviving it would undo the one guarantee this queue makes.
        return (None, "already_rejected")
    if is_comment_feed(candidate["feed_url"]):
        return (None, "comment_feed")
    if _blocked_candidate_alias(db, candidate):
        return (None, "alias_blocked")

    # One transaction records the human override and imports. Candidate row
    # locking prevents a concurrent hold/reject or model result overwriting it.
    result = db.rpc("promote_discovery_candidate", {
        "p_candidate_id": str(candidate_id),
        "p_category": sanitize_text(category, 100),
        "p_tags": normalize_tags(tags),
        "p_manual": True,
    }).execute()
    feed = getattr(result, "data", None)
    if isinstance(feed, list):
        feed = feed[0] if feed else None
    if feed and feed.get("error"):
        return (None, feed["error"])
    return (feed, "imported" if feed else "failed")


def promote_approved(db: "Client", limit: int = 50) -> list[dict]:
    """Sweep candidates left in 'approved' — i.e. approvals whose feeds write
    didn't land — into `feeds`."""
    rows = (
        db.table("discovery_candidates")
        .select("*")
        .eq("status", "approved")
        .limit(limit)
        .execute()
    )
    promoted = []
    for candidate in list(rows.data or []):
        if _retire_unpromotable(db, candidate):
            continue
        feed = promote_candidate(db, candidate)
        if feed:
            promoted.append(feed)
    return promoted


def auto_promote_due(db: "Client", limit: int = 50) -> list[dict]:
    """Import candidates backed by enough distinct referring feeds, without review.

    Off unless FEED_DISCOVERY_AUTO_PROMOTE_MIN_REFERRERS is set: 0 means every
    candidate waits for a human. Migration 006's trigger keeps
    referring_feed_count live on pending rows, so this threshold reacts to
    evidence that accumulated after discovery rather than to a stale snapshot.
    """
    threshold = auto_promote_min_referrers()
    if threshold <= 0:
        return []

    rows = (
        db.table("discovery_candidates")
        .select("*")
        .eq("status", "pending")
        .gte("referring_feed_count", threshold)
        .order("referring_feed_count", desc=True)
        .limit(limit)
        .execute()
    )
    promoted = []
    for candidate in list(rows.data or []):
        # Historical slash duplicates may predate identity checks. Do not let
        # their pending row bypass a reviewer-held or rejected counterpart.
        if _retire_unpromotable(db, candidate):
            continue
        feed = promote_candidate(db, candidate)
        if feed:
            promoted.append(feed)
            logger.info(
                "Auto-promoted %s (%s referring feeds)",
                candidate.get("feed_url"),
                candidate.get("referring_feed_count"),
            )
    return promoted


def stats(db: "Client") -> dict[str, int]:
    """Counts per status, for the admin overview."""

    def count(table: str, column: str, value) -> int:
        result = (
            db.table(table)
            .select("id", count="exact", head=True)
            .eq(column, value)
            .execute()
        )
        return getattr(result, "count", None) or 0

    return {
        "targets_pending": count("discovery_targets", "status", "pending"),
        "targets_done": count("discovery_targets", "status", "done"),
        "targets_blocked": count("discovery_targets", "status", "blocked"),
        "targets_exhausted": count("discovery_targets", "status", "exhausted"),
        "targets_rejected": count("discovery_targets", "status", "rejected"),
        "candidates_pending": count("discovery_candidates", "status", "pending"),
        "candidates_held": count("discovery_candidates", "status", "held"),
        "candidates_approved": count("discovery_candidates", "status", "approved"),
        "candidates_rejected": count("discovery_candidates", "status", "rejected"),
        "candidates_imported": count("discovery_candidates", "status", "imported"),
        "sources_enabled": count("discovery_sources", "enabled", True),
    }
