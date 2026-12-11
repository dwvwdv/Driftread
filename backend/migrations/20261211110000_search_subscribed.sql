-- 「只搜我訂閱的來源」: the article search from 20261009000300_publication_read_layer.sql,
-- limited to feeds the caller subscribes to. A separate function rather than a
-- new parameter on search_publications: changing that function's signature
-- would break replaying the migrations after the ledger is cleared (see
-- AGENTS.md「資料庫與 migration」). Muted subscriptions still count, since a
-- reader searching their own sources expects to find articles from a source
-- they only paused. Archived feeds stay excluded, the same as the public search.

CREATE OR REPLACE FUNCTION driftread.search_subscribed_publications(
  p_user_id         uuid,
  p_query           text,
  p_language        text DEFAULT NULL,
  p_cursor_rank     real DEFAULT NULL,
  p_cursor_sort_at  timestamptz DEFAULT NULL,
  p_cursor_id       uuid DEFAULT NULL,
  p_limit           int DEFAULT 20
)
RETURNS TABLE(
  id            uuid,
  feed_id       uuid,
  feed_title    text,
  title         text,
  url           text,
  summary       text,
  snippet       text,
  author        text,
  published_at  timestamptz,
  fetched_at    timestamptz,
  timeline_at   timestamptz,
  discovered_at timestamptz,
  backfill boolean,
  backfill_reason text,
  current_revision_id uuid,
  is_read       boolean,
  is_bookmarked boolean,
  rank          real
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  WITH query AS (
    SELECT websearch_to_tsquery('simple', p_query) AS tsq
  ),
  ranked AS (
    SELECT
      a.id, a.feed_id, f.title AS feed_title, a.title, a.url, a.summary, a.content,
      a.author, a.published_at, a.fetched_at, a.timeline_at, a.discovered_at, a.backfill, a.backfill_reason, a.current_revision_id,
      (r.article_id IS NOT NULL) AS is_read,
      (b.article_id IS NOT NULL) AS is_bookmarked,
      ts_rank_cd(a.search_vector, query.tsq) AS rank,
      query.tsq AS tsq
    FROM driftread.user_feeds uf
    JOIN driftread.feeds f ON f.id = uf.feed_id
    JOIN driftread.article_publications a ON a.feed_id = uf.feed_id
    JOIN driftread.articles indexed ON indexed.id = a.id
    CROSS JOIN query
    LEFT JOIN driftread.user_article_reads r
      ON r.article_id = a.id AND r.user_id = p_user_id
    LEFT JOIN driftread.user_bookmarks b
      ON b.article_id = a.id AND b.user_id = p_user_id AND b.bookmark_type = 'favorite'
    WHERE uf.user_id = p_user_id
      AND indexed.search_vector @@ query.tsq
      AND a.search_vector @@ query.tsq
      AND f.archived_at IS NULL
      AND (p_language IS NULL OR f.language = p_language)
  ),
  paged AS (
    SELECT *
    FROM ranked
    WHERE
      p_cursor_rank IS NULL
      OR rank < p_cursor_rank
      OR (rank = p_cursor_rank AND timeline_at < p_cursor_sort_at)
      OR (
        rank = p_cursor_rank AND timeline_at = p_cursor_sort_at
        AND id < p_cursor_id
      )
    ORDER BY rank DESC, timeline_at DESC, id DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 100)
  ),
  enriched AS (
    SELECT *, driftread.strip_html_for_search(driftread.bounded_search_text(content)) AS stripped_content
    FROM paged
  )
  SELECT
    id, feed_id, feed_title, title, url, summary,
    ts_headline(
      'simple',
      CASE
        WHEN to_tsvector('simple', driftread.bounded_search_text(summary)) @@ tsq
          THEN driftread.bounded_search_text(summary)
        WHEN to_tsvector('simple', stripped_content) @@ tsq
          THEN stripped_content
        ELSE driftread.bounded_search_text(coalesce(nullif(summary, ''), stripped_content, ''))
      END,
      tsq,
      'MaxFragments=1,MaxWords=35,MinWords=15,ShortWord=3,HighlightAll=false'
    ) AS snippet,
    author, published_at, fetched_at, timeline_at, discovered_at, backfill, backfill_reason, current_revision_id, is_read, is_bookmarked, rank
  FROM enriched
$$;

REVOKE ALL ON FUNCTION driftread.search_subscribed_publications(uuid, text, text, real, timestamptz, uuid, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.search_subscribed_publications(uuid, text, text, real, timestamptz, uuid, int) TO service_role;

NOTIFY pgrst, 'reload schema';
