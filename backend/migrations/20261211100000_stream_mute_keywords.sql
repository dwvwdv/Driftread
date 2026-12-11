-- 「我的閱讀」關鍵字靜音：標題含有讀者設定的字詞的文章不出現在閱讀流與未讀數裡。
--
-- 與來源靜音（022_user_feed_mute.sql）是同一種讀者自己的整理方式，只影響本人，
-- 不改目錄與其他訂閱者。只比對標題：摘要常是整段 HTML，用摘要比對容易把無關
-- 的文章一起藏掉，讀者也很難猜到為什麼某篇不見了。比對不分大小寫，用 strpos
-- 而不是 LIKE，字詞裡的 % 與 _ 就只是一般字元。
--
-- 三支函式簽章與回傳欄位都不變，只用 CREATE OR REPLACE 換掉本體（ledger 清空
-- 重跑時較早的 migration 先建回舊本體，這支最後再換成新的，不會多出 overload）。
-- 本體與前一版逐行對應，只多一段 NOT EXISTS。mark_reading_stream_read 系列不改：
-- 範圍已讀連被藏起來的文章一起標掉沒有壞處，取消靜音後也不會突然冒出一堆舊文。

CREATE TABLE IF NOT EXISTS driftread.user_mute_keywords (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  keyword    text NOT NULL CHECK (char_length(keyword) BETWEEN 1 AND 100 AND keyword = btrim(keyword)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_mute_keywords_user_keyword_key
  ON driftread.user_mute_keywords (user_id, lower(keyword));

ALTER TABLE driftread.user_mute_keywords ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'driftread' AND tablename = 'user_mute_keywords'
       AND policyname = 'user_mute_keywords_owner'
  ) THEN
    CREATE POLICY user_mute_keywords_owner ON driftread.user_mute_keywords
      USING (
        user_id = (SELECT auth.uid())
        AND (SELECT (auth.jwt()->>'is_anonymous')::boolean) IS FALSE
      )
      WITH CHECK (
        user_id = (SELECT auth.uid())
        AND (SELECT (auth.jwt()->>'is_anonymous')::boolean) IS FALSE
      );
  END IF;
END $$;

REVOKE ALL ON driftread.user_mute_keywords FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON driftread.user_mute_keywords TO authenticated;
GRANT ALL ON driftread.user_mute_keywords TO service_role;

CREATE OR REPLACE FUNCTION driftread.list_reading_publications(
  p_user_id          uuid,
  p_feed_id          uuid DEFAULT NULL,
  p_unread_only      boolean DEFAULT false,
  p_cursor_sort_at   timestamptz DEFAULT NULL,
  p_cursor_id        uuid DEFAULT NULL,
  p_limit            int DEFAULT 30
)
RETURNS TABLE(
  id           uuid,
  feed_id      uuid,
  feed_title   text,
  title        text,
  url          text,
  summary      text,
  author       text,
  published_at timestamptz,
  fetched_at   timestamptz,
  timeline_at  timestamptz,
  discovered_at timestamptz,
  backfill boolean,
  backfill_reason text,
  current_revision_id uuid,
  is_read      boolean,
  read_at      timestamptz
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT
    a.id, a.feed_id, f.title, a.title, a.url, a.summary, a.author,
    a.published_at, a.fetched_at, a.timeline_at, a.discovered_at, a.backfill, a.backfill_reason, a.current_revision_id,
    (r.article_id IS NOT NULL) AS is_read,
    r.read_at
  FROM driftread.user_feeds uf
  JOIN driftread.article_publications a ON a.feed_id = uf.feed_id
  JOIN driftread.feeds f ON f.id = a.feed_id
  LEFT JOIN driftread.user_article_reads r
    ON r.article_id = a.id AND r.user_id = p_user_id
  WHERE uf.user_id = p_user_id
    AND uf.muted_at IS NULL
    AND (p_feed_id IS NULL OR a.feed_id = p_feed_id)
    AND (NOT p_unread_only OR r.article_id IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM driftread.user_mute_keywords k
      WHERE k.user_id = p_user_id
        AND strpos(lower(a.title), lower(k.keyword)) > 0
    )
    AND (
      p_cursor_sort_at IS NULL
      OR a.timeline_at < p_cursor_sort_at
      OR (a.timeline_at = p_cursor_sort_at AND a.id < p_cursor_id)
    )
  ORDER BY a.timeline_at DESC, a.id DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100)
$$;


CREATE OR REPLACE FUNCTION driftread.list_reading_publications_by_folder(
  p_user_id          uuid,
  p_folder_id        uuid DEFAULT NULL,
  p_unfiled          boolean DEFAULT false,
  p_feed_id          uuid DEFAULT NULL,
  p_unread_only      boolean DEFAULT false,
  p_cursor_sort_at   timestamptz DEFAULT NULL,
  p_cursor_id        uuid DEFAULT NULL,
  p_limit            int DEFAULT 30
)
RETURNS TABLE(
  id           uuid,
  feed_id      uuid,
  feed_title   text,
  title        text,
  url          text,
  summary      text,
  author       text,
  published_at timestamptz,
  fetched_at   timestamptz,
  timeline_at  timestamptz,
  discovered_at timestamptz,
  backfill boolean,
  backfill_reason text,
  current_revision_id uuid,
  is_read      boolean,
  read_at      timestamptz
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT
    a.id, a.feed_id, f.title, a.title, a.url, a.summary, a.author,
    a.published_at, a.fetched_at, a.timeline_at, a.discovered_at, a.backfill, a.backfill_reason, a.current_revision_id,
    (r.article_id IS NOT NULL) AS is_read,
    r.read_at
  FROM driftread.user_feeds uf
  JOIN driftread.article_publications a ON a.feed_id = uf.feed_id
  JOIN driftread.feeds f ON f.id = a.feed_id
  LEFT JOIN driftread.user_article_reads r
    ON r.article_id = a.id AND r.user_id = p_user_id
  WHERE uf.user_id = p_user_id
    AND uf.muted_at IS NULL
    AND (p_folder_id IS NULL OR uf.folder_id = p_folder_id)
    AND (NOT p_unfiled OR uf.folder_id IS NULL)
    AND (p_feed_id IS NULL OR a.feed_id = p_feed_id)
    AND (NOT p_unread_only OR r.article_id IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM driftread.user_mute_keywords k
      WHERE k.user_id = p_user_id
        AND strpos(lower(a.title), lower(k.keyword)) > 0
    )
    AND (
      p_cursor_sort_at IS NULL
      OR a.timeline_at < p_cursor_sort_at
      OR (a.timeline_at = p_cursor_sort_at AND a.id < p_cursor_id)
    )
  ORDER BY a.timeline_at DESC, a.id DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100)
$$;

CREATE OR REPLACE FUNCTION driftread.reading_stream_unread_counts(p_user_id uuid)
RETURNS TABLE(
  feed_id       uuid,
  feed_title    text,
  unread_count  bigint
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $$
  SELECT
    f.id,
    f.title,
    COUNT(a.id) FILTER (
      WHERE a.id IS NOT NULL AND r.article_id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM driftread.user_mute_keywords k
          WHERE k.user_id = p_user_id
            AND strpos(lower(a.title), lower(k.keyword)) > 0
        )
    )
  FROM driftread.user_feeds uf
  JOIN driftread.feeds f ON f.id = uf.feed_id
  LEFT JOIN driftread.article_publications a ON a.feed_id = f.id
  LEFT JOIN driftread.user_article_reads r
    ON r.article_id = a.id AND r.user_id = p_user_id
  WHERE uf.user_id = p_user_id
    AND uf.muted_at IS NULL
    AND f.participation_mode='normal'
  GROUP BY f.id, f.title
  ORDER BY f.title
$$;

NOTIFY pgrst, 'reload schema';
