from __future__ import annotations
import os
import time
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock
from uuid import uuid4

import jwt
import pytest

from rate_limit import DEFAULT_MAX_REQUESTS
from routers.recommendations import Signals, _reason, _score_candidates

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-change")


def _token(user_id: str = "user-abc") -> str:
    return jwt.encode(
        {
            "sub": user_id,
            "aud": "authenticated",
            "is_anonymous": False,
            "exp": int(time.time()) + 3600,
        },
        os.environ["SUPABASE_JWT_SECRET"],
        algorithm="HS256",
    )


def _chain(execute_return):
    """A MagicMock query-builder node where every filter method returns
    itself, so any combination/order of .select/.is_/.in_/.not_.in_/.eq/
    .limit calls resolves back to the same node — only the terminal
    .execute() result matters unless a test asserts on a specific call."""
    chain = MagicMock()
    for name in ("select", "is_", "in_", "eq", "limit", "gte", "order"):
        getattr(chain, name).return_value = chain
    chain.not_.in_.return_value = chain
    chain.execute.return_value = execute_return
    return chain


def _rpc_chain(execute_return):
    """A MagicMock node for a single `db.rpc(...)` call — `.execute()` is
    the only thing the caller does with it."""
    chain = MagicMock()
    chain.execute.return_value = execute_return
    return chain


def _sampling_rpc(pools):
    """Fake `db.rpc("sample_feed_candidates", params)` that truncates each
    mode's configured dataset to `p_limit` rows — simulating the DB's real
    `LIMIT` (which migration 007's `ORDER BY random()` makes a true random
    sample, not just "first N") — so a test can catch a request that
    under-asks for rows even though more are available. `pools` maps
    `p_mode` -> full dataset for that mode."""

    def _rpc(name, params):
        assert name == "sample_feed_candidates"
        data = pools[params["p_mode"]][: params["p_limit"]]
        return _rpc_chain(MagicMock(data=data))

    return _rpc


def _feed_row(feed_id=None, category=None, tags=None, language=None, article_count=5):
    return {
        "id": str(feed_id or uuid4()),
        "title": "Feed",
        "url": "https://example.com/rss",
        "category": category,
        "tags": tags or [],
        "language": language,
        "article_count": article_count,
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-01T00:00:00Z",
    }


def _feed_ids(body: list[dict]) -> list[str]:
    return [row["feed"]["id"] for row in body]


def _empty_authenticated_tables(mock_db, subscriptions=None, preferences=None, feedback=None, bookmarks=None):
    """Stubs `db.table(...)` for every table `_load_signals` queries for a
    signed-in caller (user_feeds, user_preferences, user_feed_feedback,
    user_bookmarks), each defaulting to "no rows" so a test only has to
    override the one table it actually cares about."""
    tables = {
        "user_feeds": _chain(MagicMock(data=subscriptions or [])),
        "user_preferences": _chain(MagicMock(data=preferences or [])),
        "user_feed_feedback": _chain(MagicMock(data=feedback or [])),
        "user_bookmarks": _chain(MagicMock(data=bookmarks or [])),
        "user_article_reads": _chain(MagicMock(data=[])),
    }
    mock_db.table.side_effect = lambda name: tables[name]
    return tables


class TestScoreCandidates:
    def test_category_match_scores_three(self):
        signals = Signals()
        signals.add_subscribed({"category": "tech", "tags": [], "language": None})
        rows = [_feed_row(category="art"), _feed_row(category="tech")]
        scored = _score_candidates(rows, signals)
        assert scored[0]["category"] == "tech"

    def test_tag_matches_stack(self):
        signals = Signals()
        signals.add_subscribed({"category": None, "tags": ["a", "b"], "language": None})
        rows = [_feed_row(tags=[]), _feed_row(tags=["a"]), _feed_row(tags=["a", "b"])]
        scored = _score_candidates(rows, signals)
        assert [len(r["tags"]) for r in scored] == [2, 1, 0]

    def test_language_match_scores_one(self):
        signals = Signals()
        signals.add_subscribed({"category": None, "tags": [], "language": "en"})
        rows = [_feed_row(language="fr"), _feed_row(language="en")]
        scored = _score_candidates(rows, signals)
        assert scored[0]["language"] == "en"

    def test_combined_signals_outrank_a_single_signal(self):
        signals = Signals()
        signals.add_subscribed({"category": "tech", "tags": ["a"], "language": "en"})
        weak = _feed_row(category="tech")
        strong = _feed_row(category="tech", tags=["a"], language="en")
        scored = _score_candidates([weak, strong], signals)
        assert scored[0] is strong

    def test_disliked_signal_scores_negative(self):
        signals = Signals()
        signals.add_disliked({"category": "spam", "tags": [], "language": None})
        rows = [_feed_row(category="spam"), _feed_row(category=None)]
        scored = _score_candidates(rows, signals)
        # the untouched-by-any-signal row (score 0) outranks the disliked
        # match (negative score)
        assert scored[0]["category"] is None

    def test_positive_categories_excludes_negative_only_entries(self):
        """_fetch_candidate_pool must never treat a dislike-only category as
        something worth fetching *more* of."""
        signals = Signals()
        signals.add_disliked({"category": "spam", "tags": [], "language": None})
        signals.add_subscribed({"category": "news", "tags": [], "language": None})
        assert signals.positive_categories == {"news"}


class TestReason:
    def test_subscribed_category_match(self):
        signals = Signals()
        signals.add_subscribed({"category": "Python", "tags": [], "language": None})
        row = _feed_row(category="Python")
        assert _reason(row, signals) == "因為你訂閱了 Python 類別的來源"

    def test_no_match_has_no_reason(self):
        signals = Signals()
        signals.add_subscribed({"category": "Python", "tags": [], "language": None})
        row = _feed_row(category="Design")
        assert _reason(row, signals) is None

    def test_subscribed_beats_liked_when_both_match(self):
        signals = Signals()
        signals.add_subscribed({"category": "AI", "tags": [], "language": None})
        signals.add_liked({"category": "AI", "tags": [], "language": None})
        row = _feed_row(category="AI")
        assert _reason(row, signals) == "因為你訂閱了 AI 類別的來源"

    def test_disliked_or_skipped_never_produces_a_reason(self):
        signals = Signals()
        signals.add_disliked({"category": "spam", "tags": ["ads"], "language": None})
        signals.add_skipped({"category": "spam", "tags": ["ads"], "language": None})
        row = _feed_row(category="spam", tags=["ads"])
        assert _reason(row, signals) is None


def test_anonymous_no_signals_fetches_a_single_unfiltered_pool(client):
    """With no category/tag/language signal at all there's nothing to split
    the pool for — one plain RPC call in "unfiltered" mode, no category
    predicate either way."""
    c, mock_db = client
    mock_db.rpc.side_effect = _sampling_rpc(
        {"unfiltered": [_feed_row() for _ in range(3)]}
    )

    resp = c.get("/api/recommendations")

    assert resp.status_code == 200
    mock_db.rpc.assert_called_once()
    name, params = mock_db.rpc.call_args[0]
    assert name == "sample_feed_candidates"
    assert params["p_mode"] == "unfiltered"


def test_recommendations_rate_limited_after_threshold(client):
    """Codex review (P1): migration 007 makes each call to this endpoint run
    up to three `ORDER BY random()` full-table passes via
    sample_feed_candidates — restricting who can call that RPC directly
    doesn't stop plain request-volume flooding straight at this route, which
    (unlike /discover and /discover/import, rate-limited since
    SECURITY.md #18) had no limiter of its own until now."""
    c, mock_db = client
    mock_db.rpc.side_effect = _sampling_rpc({"unfiltered": []})

    for _ in range(DEFAULT_MAX_REQUESTS):
        resp = c.get("/api/recommendations")
        assert resp.status_code == 200
    resp = c.get("/api/recommendations")
    assert resp.status_code == 429
    assert "Retry-After" in resp.headers


def test_category_signal_splits_into_three_pools(client):
    """Regression test for two Codex findings on PR #26's first pass at
    this fix:
    - naively dropping the category predicate meant that on a catalog
      bigger than the fetch limit, the unfiltered first batch could
      contain zero matches for the caller's known categories, silently
      killing personalization;
    - a plain "not in known categories" predicate never matches a NULL
      column, so a feed with no category at all (a normal catalog state)
      was invisible to every personalized caller.
    Candidates now come from three independent DB-function calls
    (migration 007's `sample_feed_candidates`, one per `p_mode`):
    category-matching (preferred), a different known category, and no
    category at all (the latter two both count as exploratory)."""
    c, mock_db = client
    liked_id = str(uuid4())
    matching_feed = _feed_row(category="tech")
    other_category_feed = _feed_row(category="art")
    uncategorized_feed = _feed_row(category=None)

    liked_lookup = _chain(
        MagicMock(data=[{"category": "tech", "tags": [], "language": None}])
    )
    mock_db.table.side_effect = lambda name: {"feeds": liked_lookup}[name]
    mock_db.rpc.side_effect = _sampling_rpc(
        {
            "in_categories": [matching_feed],
            "not_in_categories": [other_category_feed],
            "uncategorized": [uncategorized_feed],
        }
    )

    resp = c.get("/api/recommendations", params={"liked": [liked_id]})

    assert resp.status_code == 200
    ids = _feed_ids(resp.json())
    assert matching_feed["id"] in ids
    assert other_category_feed["id"] in ids
    assert uncategorized_feed["id"] in ids

    calls_by_mode = {
        call.args[1]["p_mode"]: call.args[1] for call in mock_db.rpc.call_args_list
    }
    # preferred slice: positive category match, plus the usual id exclusion
    assert calls_by_mode["in_categories"]["p_categories"] == ["tech"]
    assert calls_by_mode["in_categories"]["p_excluded_ids"] == [liked_id]
    # exploratory slices carry the same category set for their own (negated
    # / null) predicate, and the same id exclusion
    assert calls_by_mode["not_in_categories"]["p_categories"] == ["tech"]
    assert calls_by_mode["not_in_categories"]["p_excluded_ids"] == [liked_id]
    assert calls_by_mode["uncategorized"]["p_excluded_ids"] == [liked_id]


def test_exploration_slots_survive_scoring_on_a_populated_catalog(client):
    """P1 regression: reserving exploration slots only in the candidate
    *pool* isn't enough. A preferred row always outscores an exploratory
    one with no other matching signal (+3 vs 0), so once every pool is
    merged and re-sorted by score, `top[:limit]` would be 100% preferred
    rows whenever the preferred pool alone already has >= limit matches —
    the pool-level split would never actually reach the caller. Slots must
    be reserved on the scored output too."""
    c, mock_db = client
    limit = 5
    liked_id = str(uuid4())
    # far more preferred matches than `limit`, so naive score-and-slice
    # would fill the entire page before an exploratory row is ever reached
    preferred_matches = [_feed_row(category="tech") for _ in range(limit * 4)]
    exploratory_match = _feed_row(category="art")

    liked_lookup = _chain(
        MagicMock(data=[{"category": "tech", "tags": [], "language": None}])
    )
    mock_db.table.side_effect = lambda name: {"feeds": liked_lookup}[name]
    mock_db.rpc.side_effect = _sampling_rpc(
        {
            "in_categories": preferred_matches,
            "not_in_categories": [exploratory_match],
            "uncategorized": [],
        }
    )

    resp = c.get(
        "/api/recommendations", params={"liked": [liked_id], "limit": limit}
    )

    assert resp.status_code == 200
    body = resp.json()
    assert len(body) == limit
    assert exploratory_match["id"] in _feed_ids(body)


def test_exploratory_subpool_can_use_the_full_budget_when_the_other_is_empty(client):
    """P2 regression: the exploration budget used to be pre-split in half
    between the two exploratory sub-queries (other-category /
    uncategorized), each independently capped at that half. If one
    subtype had no matching rows at all — e.g. a catalog with zero
    uncategorized feeds — the other was still capped at half the budget
    even though it alone could have filled the whole thing, silently
    under-delivering `limit` results despite plenty of eligible feeds
    existing. Each subquery must be able to draw on the full budget."""
    c, mock_db = client
    limit = 10
    liked_id = str(uuid4())
    # more than half of the exploration budget (round(limit * 5 * 0.3) ==
    # 15 for limit=10) — a pre-split-in-half cap would have silently
    # thrown the rest away even though the catalog has them.
    other_category_matches = [_feed_row(category="art") for _ in range(12)]

    liked_lookup = _chain(
        MagicMock(data=[{"category": "tech", "tags": [], "language": None}])
    )
    mock_db.table.side_effect = lambda name: {"feeds": liked_lookup}[name]
    mock_db.rpc.side_effect = _sampling_rpc(
        {
            "in_categories": [],
            "not_in_categories": other_category_matches,
            "uncategorized": [],
        }
    )

    resp = c.get(
        "/api/recommendations", params={"liked": [liked_id], "limit": limit}
    )

    assert resp.status_code == 200
    assert len(resp.json()) == limit


def test_uncategorized_candidates_are_not_starved_when_other_category_fills_the_budget(
    client, monkeypatch
):
    """P2 regression (round 2): `other_category` is fetched — and listed —
    before `uncategorized`, and each is independently capped at the full
    exploration budget, so a plain (other_category + uncategorized)
    [:exploration_n] deterministically drops every uncategorized row
    whenever other_category alone already fills the budget, which is the
    common case in a populated catalog. The fix shuffles the combined list
    *before* applying the cap. Monkeypatch `random.shuffle` to a
    deterministic reversal: this only recovers tail rows (here,
    `uncategorized`) if the shuffle genuinely runs before the cap — a
    shuffle applied after slicing could never bring back rows the cap
    already dropped, which is exactly the ordering mistake this pins."""
    c, mock_db = client
    limit = 10
    liked_id = str(uuid4())
    other_category_matches = [_feed_row(category="art") for _ in range(30)]
    uncategorized_matches = [_feed_row(category=None) for _ in range(5)]
    monkeypatch.setattr(
        "routers.recommendations.random.shuffle", lambda seq: seq.reverse()
    )

    liked_lookup = _chain(
        MagicMock(data=[{"category": "tech", "tags": [], "language": None}])
    )
    mock_db.table.side_effect = lambda name: {"feeds": liked_lookup}[name]
    mock_db.rpc.side_effect = _sampling_rpc(
        {
            "in_categories": [],
            "not_in_categories": other_category_matches,
            "uncategorized": uncategorized_matches,
        }
    )

    resp = c.get(
        "/api/recommendations", params={"liked": [liked_id], "limit": limit}
    )

    assert resp.status_code == 200
    result_ids = set(_feed_ids(resp.json()))
    uncategorized_ids = {row["id"] for row in uncategorized_matches}
    assert result_ids & uncategorized_ids


def test_final_order_reflects_score_not_quota_origin(client):
    """P2 regression: the preferred/exploratory quota decides *which* rows
    make the page, not their display order — concatenating "all preferred
    slots, then all exploratory slots" ignores that an exploratory row
    matching several tags can genuinely outscore a preferred row that only
    matches category. The response order must reflect the real score."""
    c, mock_db = client
    liked_id = str(uuid4())
    weak_preferred = _feed_row(category="tech")
    # A `liked` (not subscribed) signal weighs category +2, each tag +1
    # (_WEIGHT_LIKED) — three matching tags (+3) is needed to clearly
    # outscore a category-only match (+2); two would tie and the
    # (stable-sort) quota order would mask the bug this test exists to
    # catch.
    strong_exploratory = _feed_row(category="art", tags=["a", "b", "c"])

    liked_lookup = _chain(
        MagicMock(data=[{"category": "tech", "tags": ["a", "b", "c"], "language": None}])
    )
    mock_db.table.side_effect = lambda name: {"feeds": liked_lookup}[name]
    mock_db.rpc.side_effect = _sampling_rpc(
        {
            "in_categories": [weak_preferred],
            "not_in_categories": [strong_exploratory],
            "uncategorized": [],
        }
    )

    resp = c.get("/api/recommendations", params={"liked": [liked_id]})

    assert resp.status_code == 200
    body = resp.json()
    assert body[0]["feed"]["id"] == strong_exploratory["id"]


def test_authenticated_user_excludes_their_subscriptions(client):
    c, mock_db = client
    subscribed_id = str(uuid4())
    candidate = _feed_row(category="tech")

    _empty_authenticated_tables(
        mock_db,
        subscriptions=[
            {
                "feed_id": subscribed_id,
                "feeds": {"category": "tech", "tags": ["ai"], "language": "en"},
            }
        ],
    )

    def _rpc(name, params):
        assert subscribed_id in params["p_excluded_ids"]
        return _rpc_chain(MagicMock(data=[candidate]))

    mock_db.rpc.side_effect = _rpc

    resp = c.get(
        "/api/recommendations",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert all(row["feed"]["id"] != subscribed_id for row in resp.json())


def test_authenticated_response_includes_subscribed_reason(client):
    c, mock_db = client
    candidate = _feed_row(category="tech")

    _empty_authenticated_tables(
        mock_db,
        subscriptions=[
            {
                "feed_id": str(uuid4()),
                "feeds": {"category": "tech", "tags": [], "language": None},
            }
        ],
    )
    mock_db.rpc.side_effect = _sampling_rpc({"in_categories": [candidate], "not_in_categories": [], "uncategorized": []})

    resp = c.get(
        "/api/recommendations",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body[0]["feed"]["id"] == candidate["id"]
    assert body[0]["reason"] == "因為你訂閱了 tech 類別的來源"


def test_persisted_liked_feedback_excludes_and_boosts(client):
    """A feed the caller already 喜歡'd server-side (TODO.md 推薦回饋持久化)
    must not resurface, and its category should pull similar feeds up —
    without the caller having to resend it as a `liked` query param on every
    request."""
    c, mock_db = client
    liked_feed_id = str(uuid4())
    candidate = _feed_row(category="tech")

    _empty_authenticated_tables(
        mock_db,
        feedback=[
            {
                "feed_id": liked_feed_id,
                "feedback_type": "liked",
                "created_at": "2026-01-01T00:00:00Z",
                "feeds": {"category": "tech", "tags": [], "language": None},
            }
        ],
    )

    def _rpc(name, params):
        assert liked_feed_id in params["p_excluded_ids"]
        return _rpc_chain(MagicMock(data=[candidate]))

    mock_db.rpc.side_effect = _rpc

    resp = c.get(
        "/api/recommendations",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert liked_feed_id not in _feed_ids(body)
    assert body[0]["reason"] == "因為你喜歡過 tech 類別的來源"


def test_persisted_disliked_feedback_excludes_and_pushes_matches_down(client):
    c, mock_db = client
    disliked_feed_id = str(uuid4())
    matching_candidate = _feed_row(category="spam")
    neutral_candidate = _feed_row(category=None)

    _empty_authenticated_tables(
        mock_db,
        feedback=[
            {
                "feed_id": disliked_feed_id,
                "feedback_type": "disliked",
                "created_at": "2026-01-01T00:00:00Z",
                "feeds": {"category": "spam", "tags": [], "language": None},
            }
        ],
    )
    mock_db.rpc.side_effect = _sampling_rpc({"unfiltered": [matching_candidate, neutral_candidate]})

    resp = c.get(
        "/api/recommendations",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert disliked_feed_id not in _feed_ids(body)
    # neutral (score 0) outranks the disliked-category match (negative score)
    assert body[0]["feed"]["id"] == neutral_candidate["id"]
    assert all(row["reason"] is None for row in body)


def test_recent_skip_excludes_and_downweights(client):
    c, mock_db = client
    skipped_feed_id = str(uuid4())
    recent = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()

    _empty_authenticated_tables(
        mock_db,
        feedback=[
            {
                "feed_id": skipped_feed_id,
                "feedback_type": "skipped",
                "created_at": recent,
                "feeds": {"category": "news", "tags": [], "language": None},
            }
        ],
    )

    def _rpc(name, params):
        assert skipped_feed_id in params["p_excluded_ids"]
        return _rpc_chain(MagicMock(data=[]))

    mock_db.rpc.side_effect = _rpc

    resp = c.get(
        "/api/recommendations",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200


def test_expired_skip_does_not_exclude_or_downweight(client):
    """TODO.md 推薦回饋持久化 is explicit that a skip is a short-term signal
    ("只做短期降權，不等同明確不喜歡") — past the decay window the feed must be
    eligible to resurface exactly as if it had never been skipped."""
    c, mock_db = client
    skipped_feed_id = str(uuid4())
    old = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    candidate = _feed_row(feed_id=skipped_feed_id, category="news")

    _empty_authenticated_tables(
        mock_db,
        feedback=[
            {
                "feed_id": skipped_feed_id,
                "feedback_type": "skipped",
                "created_at": old,
                "feeds": {"category": "news", "tags": [], "language": None},
            }
        ],
    )

    def _rpc(name, params):
        assert skipped_feed_id not in params["p_excluded_ids"]
        return _rpc_chain(MagicMock(data=[candidate]))

    mock_db.rpc.side_effect = _rpc

    resp = c.get(
        "/api/recommendations",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert skipped_feed_id in _feed_ids(resp.json())


def test_bookmarked_source_is_a_moderate_positive_signal_deduped_per_feed(client):
    """TODO.md 推薦回饋持久化: "收藏／稍後讀文章所屬來源為中度正向" — weaker than
    an explicit 喜歡, and a feed with many bookmarked articles must not count
    more than once (that would let bookmark volume alone out-weight a real
    like)."""
    c, mock_db = client
    bookmarked_feed_id = str(uuid4())
    liked_feed_id = str(uuid4())
    same_category_candidate = _feed_row(category="tech")

    tables = _empty_authenticated_tables(
        mock_db,
        feedback=[
            {
                "feed_id": liked_feed_id,
                "feedback_type": "liked",
                "created_at": "2026-01-01T00:00:00Z",
                "feeds": {"category": "tech", "tags": [], "language": None},
            }
        ],
        bookmarks=[
            {"articles": {"feed_id": bookmarked_feed_id}},
            {"articles": {"feed_id": bookmarked_feed_id}},
        ],
    )
    tables["feeds"] = _chain(
        MagicMock(data=[{"category": "tech", "tags": [], "language": None}])
    )
    mock_db.table.side_effect = lambda name: tables[name]
    mock_db.rpc.side_effect = _sampling_rpc({"in_categories": [same_category_candidate], "not_in_categories": [], "uncategorized": []})

    resp = c.get(
        "/api/recommendations",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    # the "feeds" lookup for the bookmarked feed's category/tags is called
    # once per distinct feed id, not once per bookmark row
    feeds_in_call = tables["feeds"].in_.call_args[0][1]
    assert feeds_in_call.count(bookmarked_feed_id) == 1


@pytest.mark.parametrize("limit", [0, 51])
def test_limit_out_of_bounds_is_rejected(client, limit):
    c, _ = client
    resp = c.get("/api/recommendations", params={"limit": limit})
    assert resp.status_code == 422


def test_anonymous_skipped_query_param_excludes_without_scoring(client):
    """`skipped` (anonymous-side-only signal, mirroring `disliked`'s existing
    treatment) keeps a feed out of the next deck but — unlike a persisted
    skip's short-term negative weight for a signed-in caller — never affects
    scoring here: anonymous callers have no server-side timestamp for
    `_load_signals` to decay by, so `skipped` stays a plain exclusion."""
    c, mock_db = client
    skipped_id = str(uuid4())
    mock_db.rpc.side_effect = _sampling_rpc({"unfiltered": []})

    resp = c.get("/api/recommendations", params={"skipped": [skipped_id]})

    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert skipped_id in params["p_excluded_ids"]


@pytest.mark.parametrize("param", ["liked", "disliked", "skipped"])
def test_malformed_id_in_liked_or_disliked_is_rejected(client, param):
    """`feeds.id` is a UUID column (migration 001); before this fix `liked`/
    `disliked` were plain `list[str]`, so a non-UUID value sailed through
    request validation and reached `.in_("id", ...)` and the
    `sample_feed_candidates` RPC's `uuid[]` parameter untouched — a type
    cast Postgres would reject, surfacing as an unhandled 500 with no
    exception handler anywhere in backend/ to turn it into a clean 4xx.
    Typing the params `list[UUID]` makes FastAPI/pydantic reject a
    malformed value with 422 before any DB call fires."""
    c, mock_db = client
    resp = c.get("/api/recommendations", params={param: "not-a-uuid"})
    assert resp.status_code == 422
    mock_db.table.assert_not_called()
    mock_db.rpc.assert_not_called()


def test_sources_without_articles_only_fill_what_readable_ones_leave(client):
    """A source with nothing stored yet has no titles to show on its card,
    so it is recommended only when readable sources can't fill `limit`."""
    c, mock_db = client
    empty = _feed_row(category="tech", article_count=0)
    readable = [_feed_row(category="tech") for _ in range(2)]
    liked_lookup = _chain(MagicMock(data=[{"category": "tech", "tags": [], "language": None}]))
    mock_db.table.side_effect = lambda name: {"feeds": liked_lookup}[name]
    mock_db.rpc.side_effect = _sampling_rpc(
        {"in_categories": [empty, *readable], "not_in_categories": [], "uncategorized": []}
    )

    resp = c.get("/api/recommendations", params={"liked": [str(uuid4())], "limit": 2})
    assert resp.status_code == 200
    assert set(_feed_ids(resp.json())) == {row["id"] for row in readable}

    mock_db.rpc.side_effect = _sampling_rpc(
        {"in_categories": [empty, *readable], "not_in_categories": [], "uncategorized": []}
    )
    resp = c.get("/api/recommendations", params={"liked": [str(uuid4())], "limit": 5})
    assert _feed_ids(resp.json())[-1] == empty["id"]


def test_anonymous_sample_also_puts_empty_sources_last(client):
    c, mock_db = client
    empty = _feed_row(article_count=0)
    readable = _feed_row()
    mock_db.rpc.side_effect = _sampling_rpc({"unfiltered": [empty, readable]})

    resp = c.get("/api/recommendations", params={"limit": 2})
    assert _feed_ids(resp.json()) == [readable["id"], empty["id"]]


def test_sources_failing_for_days_only_fill_what_healthy_ones_leave(client):
    from datetime import datetime, timedelta, timezone

    c, mock_db = client
    now = datetime.now(timezone.utc)
    failing = {**_feed_row(), "last_fetch_result": {"outcome": "http_error", "http_status": 404},
               "last_ok_at": (now - timedelta(days=5)).isoformat()}
    hiccup = {**_feed_row(), "last_fetch_result": {"outcome": "fetch_timeout"},
              "last_ok_at": (now - timedelta(hours=3)).isoformat()}
    never_ok = {**_feed_row(), "last_fetch_result": {"outcome": "parse_failed"}, "last_ok_at": None}
    healthy = {**_feed_row(), "last_fetch_result": {"outcome": "updated"}, "last_ok_at": now.isoformat()}
    mock_db.rpc.side_effect = _sampling_rpc({"unfiltered": [failing, never_ok, hiccup, healthy]})

    resp = c.get("/api/recommendations", params={"limit": 4})
    ids = _feed_ids(resp.json())
    assert ids[:2] == [hiccup["id"], healthy["id"]]
    assert set(ids[2:]) == {failing["id"], never_ok["id"]}


def test_sources_with_nothing_new_for_months_only_fill_what_others_leave(client):
    from datetime import datetime, timedelta, timezone

    c, mock_db = client
    now = datetime.now(timezone.utc)
    dormant = {**_feed_row(), "latest_article_at": (now - timedelta(days=200)).isoformat()}
    active = {**_feed_row(), "latest_article_at": (now - timedelta(days=3)).isoformat()}
    mock_db.rpc.side_effect = _sampling_rpc({"unfiltered": [dormant, active]})
    resp = c.get("/api/recommendations", params={"limit": 2})
    assert _feed_ids(resp.json()) == [active["id"], dormant["id"]]

