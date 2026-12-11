-- 「我的訂閱」標出內容重複的訂閱（TODO.md「資料夾與來源控制」的重複來源管理）。
--
-- 收錄前的鏡像檢查（見 docs/SOURCE_MODEL.md「收錄前的來源身分檢查」）只擋
-- 「新來源幾乎就是既有來源」的情況；分類 feed 與主 feed（一方大多包含在另一方）
-- 刻意放行，因為兩者都是合法的來源。同一個人同時訂閱兩者時，閱讀流裡就會看到
-- 同一篇文章兩次，這支函式只告訴本人，讓他自己決定留哪一個，不改目錄。
--
-- 比對方式與鏡像檢查相同：每個來源取最新 100 篇的 canonical URL（依
-- timeline_at，與閱讀流同一個排序與索引 articles_timeline_idx），兩兩算共用
-- 數量，至少 5 篇且達到較小那一方的 80% 才列出。回傳雙方各自的樣本數，
-- 由呼叫端判斷是互為鏡像還是一方包含另一方。
--
-- 只看本人訂閱的 normal 來源（與 GET /me/feeds 相同）；不回傳任何文章內容。

CREATE OR REPLACE FUNCTION driftread.list_duplicate_subscriptions(p_user_id uuid)
RETURNS TABLE(
  feed_id        uuid,
  other_feed_id  uuid,
  shared         integer,
  sample         integer,
  other_sample   integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
  WITH subs AS (
    SELECT uf.feed_id
    FROM driftread.user_feeds uf
    JOIN driftread.feeds f ON f.id = uf.feed_id
    WHERE uf.user_id = p_user_id
      AND f.participation_mode = 'normal'
  ), recent AS MATERIALIZED (
    SELECT DISTINCT s.feed_id, x.canonical_url
    FROM subs s
    CROSS JOIN LATERAL (
      SELECT a.canonical_url
      FROM driftread.articles a
      WHERE a.feed_id = s.feed_id
      ORDER BY a.timeline_at DESC, a.id DESC
      LIMIT 100
    ) x
    WHERE x.canonical_url IS NOT NULL AND x.canonical_url <> ''
  ), sizes AS (
    SELECT r.feed_id, count(*)::integer AS n
    FROM recent r
    GROUP BY r.feed_id
  ), pairs AS (
    SELECT r1.feed_id AS a, r2.feed_id AS b, count(*)::integer AS shared
    FROM recent r1
    JOIN recent r2 ON r2.canonical_url = r1.canonical_url AND r2.feed_id > r1.feed_id
    GROUP BY r1.feed_id, r2.feed_id
  )
  SELECT p.a, p.b, p.shared, sa.n, sb.n
  FROM pairs p
  JOIN sizes sa ON sa.feed_id = p.a
  JOIN sizes sb ON sb.feed_id = p.b
  WHERE p.shared >= 5
    AND p.shared * 5 >= LEAST(sa.n, sb.n) * 4
  ORDER BY p.shared DESC, p.a, p.b
  LIMIT 200
$$;

REVOKE ALL ON FUNCTION driftread.list_duplicate_subscriptions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.list_duplicate_subscriptions(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
