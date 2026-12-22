-- 中文／日文搜尋：連續的漢字與假名切成重疊的二元詞（bigram）再進索引。
--
-- 'simple' 設定的 parser 把一整段沒有空白的漢字當成「一個字」，所以
-- 「台灣半導體產業發展」只會變成一個 token，搜「半導體」什麼都找不到
-- （只有剛好整段一模一樣才會命中）。這裡沒有換成需要額外 extension 的
-- 中文斷詞（Supabase 不保證有 zhparser／pg_jieba），改用不依賴詞典、行為
-- 可預期的二元切詞：
--   * 漢字、平假名、片假名、長音符 ー、々、〇 算一個 CJK 字；其他字元原樣保留
--   * 一段連續 CJK 字前後補空白，兩字以上切成重疊的二元詞：
--     「半導體」→「半導 導體」；只有一個字就保留那個字
--   * 另外把每個 CJK 字各自當成 token，接在二元詞後面
--     （tsvector || 會把第二段的位置往後推，二元詞之間的相鄰關係不受影響），
--     讓單字查詢（例如「貓」）也找得到「黑貓」
-- 查詢端由 backend 用同一套規則改寫（services/search_text.py），把一段 CJK
-- 改成片語查詢「"半導 導體"」，websearch_to_tsquery 會轉成 '半導' <-> '導體'；
-- 兩邊的規則必須一致，tests/test_cjk_search_postgres.py 拿同一批字串比對。
-- 細節與已知限制見 docs/FEATURES.md 的「全文搜尋」。
--
-- 只重建兩個 STORED generated column（articles／feeds 的 search_vector）與它們
-- 的 GIN index；搜尋 RPC 本身不用改，因為它們都只比對 search_vector。
-- article_publications view 直接引用 articles.search_vector，所以照
-- 20261210000300_lean_pipeline.sql 的作法先 drop 再原樣重建。

CREATE OR REPLACE FUNCTION driftread.cjk_bigram_text(p_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
DECLARE
  parts text[] := ARRAY[]::text[];
  run text[] := ARRAY[]::text[];
  ch text;
  cp int;
  i int;
BEGIN
  IF p_text IS NULL OR p_text = '' THEN
    RETURN coalesce(p_text, '');
  END IF;
  -- string_to_array(x, NULL) 一次拆成單字陣列，避免在迴圈裡對多位元組字串
  -- 反覆 substr（每次都是 O(n)）。
  FOREACH ch IN ARRAY string_to_array(p_text, NULL) || ARRAY[' '] LOOP
    cp := ascii(ch);
    IF cp BETWEEN 13312 AND 19903        -- U+3400–U+4DBF 擴充 A
       OR cp BETWEEN 19968 AND 40959     -- U+4E00–U+9FFF
       OR cp BETWEEN 63744 AND 64255     -- U+F900–U+FAFF 相容漢字
       OR cp BETWEEN 131072 AND 201551   -- U+20000–U+3134F 擴充 B 之後
       OR cp BETWEEN 12353 AND 12438     -- U+3041–U+3096 平假名
       OR cp BETWEEN 12449 AND 12538     -- U+30A1–U+30FA 片假名
       OR cp IN (12540, 12293, 12295)    -- ー 々 〇
    THEN
      run := run || ch;
    ELSE
      IF cardinality(run) = 1 THEN
        parts := parts || (' ' || run[1] || ' ');
      ELSIF cardinality(run) > 1 THEN
        parts := parts || ' '::text;
        FOR i IN 1 .. cardinality(run) - 1 LOOP
          parts := parts || (run[i] || run[i + 1] || ' ');
        END LOOP;
      END IF;
      run := ARRAY[]::text[];
      parts := parts || ch;
    END IF;
  END LOOP;
  -- 片段先收進陣列最後一次接起來（逐次 || 字串是 O(n²)）；迴圈結尾多接的
  -- 那個空白是收尾用的哨兵，拿掉。
  RETURN left(array_to_string(parts, ''), -1);
END;
$$;

CREATE OR REPLACE FUNCTION driftread.cjk_unigram_text(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT coalesce(string_agg(ch, ' '), '')
  FROM unnest(string_to_array(coalesce(p_text, ''), NULL)) AS ch
  WHERE ascii(ch) BETWEEN 13312 AND 19903
     OR ascii(ch) BETWEEN 19968 AND 40959
     OR ascii(ch) BETWEEN 63744 AND 64255
     OR ascii(ch) BETWEEN 131072 AND 201551
     OR ascii(ch) BETWEEN 12353 AND 12438
     OR ascii(ch) BETWEEN 12449 AND 12538
     OR ascii(ch) IN (12540, 12293, 12295)
$$;

-- 索引用的 tsvector：二元詞在前，單字在後。輸入先由呼叫端用
-- bounded_search_text() 截短；二元切詞會讓 CJK 文字變成約三倍長，這裡再截一次，
-- 讓 to_tsvector 的輸入維持在原本的上限內。
CREATE OR REPLACE FUNCTION driftread.search_document(p_text text)
RETURNS tsvector
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog
AS $$
  SELECT to_tsvector('simple', driftread.bounded_search_text(driftread.cjk_bigram_text(p_text)))
      || to_tsvector('simple', driftread.bounded_search_text(driftread.cjk_unigram_text(p_text)))
$$;

REVOKE ALL ON FUNCTION driftread.cjk_bigram_text(text), driftread.cjk_unigram_text(text),
  driftread.search_document(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.cjk_bigram_text(text), driftread.cjk_unigram_text(text),
  driftread.search_document(text) TO service_role;

-- ---------------------------------------------------------------- articles
DROP VIEW IF EXISTS driftread.article_publications;
DROP INDEX IF EXISTS driftread.articles_search_vector_idx;
ALTER TABLE driftread.articles DROP COLUMN IF EXISTS search_vector;
ALTER TABLE driftread.articles ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
 driftread.search_document(driftread.bounded_search_text(
  coalesce(title,'') || ' ' ||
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
 driftread.search_document(driftread.bounded_search_text(
  coalesce(title,'') || ' ' ||
  driftread.strip_html_for_search(driftread.bounded_search_text(description))))) STORED;
CREATE INDEX IF NOT EXISTS feeds_search_vector_idx ON driftread.feeds USING gin(search_vector);

NOTIFY pgrst, 'reload schema';
