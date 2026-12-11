-- 「我的閱讀」依資料夾篩選（TODO.md「資料夾與來源控制」）。
--
-- 新增兩支只在帶資料夾條件時才用的 RPC，原本的 list_reading_publications 與
-- mark_reading_stream_read 一個字都不動：替它們加參數會改變簽章，ledger 清空
-- 重跑時較早的 migration 會把舊簽章建回來，變成兩個 overload，
-- 20261009000300 裡 list_reading_stream 的位置參數呼叫就會撞上
-- 「function is not unique」。另取新名字就沒有這個問題。
--
-- p_folder_id 只取該資料夾的訂閱，p_unfiled 只取「未分類」（folder_id IS NULL），
-- 兩者同時給時 routers/me.py 先回 422。資料夾只透過 user_feeds 對到，
-- 條件同時要求 uf.user_id = p_user_id，傳入別人的資料夾 id 只會得到空結果。
--
-- 查詢本體刻意與兩支原函式逐行對應（只多兩行資料夾條件）：改其中一邊的
-- 篩選規則時另一邊也要一起改，tests/sql/test_stream_folder_filter.sql 會比對
-- 兩者在不帶資料夾時的結果。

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
    AND (
      p_cursor_sort_at IS NULL
      OR a.timeline_at < p_cursor_sort_at
      OR (a.timeline_at = p_cursor_sort_at AND a.id < p_cursor_id)
    )
  ORDER BY a.timeline_at DESC, a.id DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100)
$$;

-- 靜音來源照舊不排除，與 mark_reading_stream_read 相同（見 022_user_feed_mute.sql）。
CREATE OR REPLACE FUNCTION driftread.mark_reading_stream_read_by_folder(
  p_user_id    uuid,
  p_folder_id  uuid DEFAULT NULL,
  p_unfiled    boolean DEFAULT false,
  p_feed_id    uuid DEFAULT NULL,
  p_before     timestamptz DEFAULT NULL
)
RETURNS TABLE(marked bigint)
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  affected bigint;
BEGIN
  INSERT INTO driftread.user_article_reads (user_id, article_id)
  SELECT p_user_id, a.id
  FROM driftread.user_feeds uf
  JOIN driftread.article_publications a ON a.feed_id = uf.feed_id
  WHERE uf.user_id = p_user_id
    AND (p_folder_id IS NULL OR uf.folder_id = p_folder_id)
    AND (NOT p_unfiled OR uf.folder_id IS NULL)
    AND (p_feed_id IS NULL OR a.feed_id = p_feed_id)
    AND (p_before IS NULL OR a.timeline_at <= p_before)
  ON CONFLICT (user_id, article_id) DO NOTHING;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN QUERY SELECT affected;
END;
$$;

REVOKE ALL ON FUNCTION driftread.list_reading_publications_by_folder(uuid, uuid, boolean, uuid, boolean, timestamptz, uuid, int)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.list_reading_publications_by_folder(uuid, uuid, boolean, uuid, boolean, timestamptz, uuid, int)
  TO service_role;
REVOKE ALL ON FUNCTION driftread.mark_reading_stream_read_by_folder(uuid, uuid, boolean, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.mark_reading_stream_read_by_folder(uuid, uuid, boolean, uuid, timestamptz)
  TO service_role;

NOTIFY pgrst, 'reload schema';
