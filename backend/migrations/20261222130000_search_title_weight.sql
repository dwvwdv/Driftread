-- 搜尋排序：標題命中的文章／來源排在只有摘要或描述命中的前面。
--
-- 20261222120000_cjk_search.sql 的 search_vector 不分欄位，ts_rank_cd 對標題、
-- 摘要與作者裡的命中一視同仁：搜「半導體」時，標題就是「半導體產業」的文章可能
-- 排在只在摘要最後提到一次的文章後面。這裡把標題那一段標成權重 A（ts_rank_cd 預設
-- 權重 {D 0.1, C 0.2, B 0.4, A 1.0}，其餘維持 D），切詞規則與命中範圍都不變。
-- 搜尋 RPC 不用改：它們都用 ts_rank_cd(search_vector, …) 排序。
--
-- 同 20261222120000，drop 欄位再加回會重寫 articles／feeds 兩張表，
-- article_publications view 要先 drop 再原樣重建（見 docs/RUNBOOK.md）。

-- ---------------------------------------------------------------- articles
DROP VIEW IF EXISTS driftread.article_publications;
DROP INDEX IF EXISTS driftread.articles_search_vector_idx;
ALTER TABLE driftread.articles DROP COLUMN IF EXISTS search_vector;
ALTER TABLE driftread.articles ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
 setweight(driftread.search_document(driftread.bounded_search_text(coalesce(title,''))), 'A') ||
 driftread.search_document(driftread.bounded_search_text(
  coalesce(left(driftread.strip_html_for_search(driftread.bounded_search_text(summary)),500),'') || ' ' ||
  coalesce(author,'')))) STORED;
CREATE INDEX IF NOT EXISTS articles_search_vector_idx ON driftread.articles USING gin(search_vector);

-- 與 20261210000300_lean_pipeline.sql 的定義相同，只是重建。
CREATE OR REPLACE VIEW driftread.article_publications WITH (security_invoker=true) AS
SELECT a.id, a.feed_id, a.title, a.url, display.summary,
 CASE WHEN f.fulltext_policy='rss' THEN a.content ELSE NULL::text END AS content,
 a.author, a.published_at, a.fetched_at, a.content_compacted_at,
 a.timeline_at, a.discovered_at, a.backfill, a.backfill_reason, a.current_revision_id,
 f.title AS feed_title, f.language AS feed_language, f.archived_at AS feed_archived_at,
 (f.fulltext_policy='rss') AS fulltext_allowed,
 -- The stored vector only covers what every policy may show (title, the
 -- 500-character stripped summary excerpt, author): no body words leak.
 a.search_vector
FROM driftread.articles a JOIN driftread.feeds f ON f.id=a.feed_id
CROSS JOIN LATERAL (SELECT CASE WHEN f.fulltext_policy='rss' THEN a.summary
 ELSE left(driftread.strip_html_for_search(driftread.bounded_search_text(a.summary)),500) END AS summary) display
WHERE f.participation_mode='normal' AND a.staged_at IS NULL;
REVOKE ALL ON driftread.article_publications FROM PUBLIC,anon,authenticated;
GRANT SELECT ON driftread.article_publications TO service_role;

-- ---------------------------------------------------------------- feeds
DROP INDEX IF EXISTS driftread.feeds_search_vector_idx;
ALTER TABLE driftread.feeds DROP COLUMN IF EXISTS search_vector;
ALTER TABLE driftread.feeds ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
 setweight(driftread.search_document(driftread.bounded_search_text(coalesce(title,''))), 'A') ||
 driftread.search_document(driftread.bounded_search_text(
  driftread.strip_html_for_search(driftread.bounded_search_text(description))))) STORED;
CREATE INDEX IF NOT EXISTS feeds_search_vector_idx ON driftread.feeds USING gin(search_vector);

NOTIFY pgrst, 'reload schema';
