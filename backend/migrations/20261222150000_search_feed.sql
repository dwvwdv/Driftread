-- 「在這個來源裡搜尋」：同樣的比對，只看一個來源，依 timeline_at 由新到舊（在單一來源裡
-- 找一篇文章時，時間比相關度好用），keyset cursor 是 (timeline_at, id)。
--
-- 另開一支函式：既有搜尋函式的簽章不能改（ledger 清空後重跑會炸，見 AGENTS.md
-- 「資料庫與 migration」）。不排除封存來源：信息源頁本來就看得到封存來源的文章；
-- article_publications 的參與狀態與暫存條件照舊適用。回傳欄位與 search_publications
-- 相同。

CREATE OR REPLACE FUNCTION driftread.search_feed_publications(
  p_feed_id         uuid,
  p_query           text,
  p_user_id         uuid DEFAULT NULL,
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
  paged AS (
    SELECT
      a.id, a.feed_id, f.title AS feed_title, a.title, a.url, a.summary, a.content,
      a.author, a.published_at, a.fetched_at, a.timeline_at, a.discovered_at, a.backfill, a.backfill_reason, a.current_revision_id,
      (r.article_id IS NOT NULL) AS is_read,
      (b.article_id IS NOT NULL) AS is_bookmarked,
      ts_rank_cd(a.search_vector, query.tsq) AS rank,
      query.tsq AS tsq
    FROM driftread.article_publications a
    JOIN driftread.articles indexed ON indexed.id = a.id
    JOIN driftread.feeds f ON f.id = a.feed_id
    CROSS JOIN query
    LEFT JOIN driftread.user_article_reads r
      ON r.article_id = a.id AND r.user_id = p_user_id
    LEFT JOIN driftread.user_bookmarks b
      ON b.article_id = a.id AND b.user_id = p_user_id AND b.bookmark_type = 'favorite'
    WHERE a.feed_id = p_feed_id
      AND indexed.search_vector @@ query.tsq
      AND a.search_vector @@ query.tsq
      AND (
        p_cursor_sort_at IS NULL
        OR a.timeline_at < p_cursor_sort_at
        OR (a.timeline_at = p_cursor_sort_at AND a.id < p_cursor_id)
      )
    ORDER BY a.timeline_at DESC, a.id DESC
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
  ORDER BY timeline_at DESC, id DESC
$$;

REVOKE ALL ON FUNCTION driftread.search_feed_publications(uuid, text, uuid, timestamptz, uuid, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.search_feed_publications(uuid, text, uuid, timestamptz, uuid, int) TO service_role;

NOTIFY pgrst, 'reload schema';
