-- Lean ingest/sync/storage pipeline. See docs/CRAWLER_OPERATIONS.md「每次抓取的資料庫成本」,
-- docs/CONSUMPTION_SURFACES.md「同步」 and the matching CHANGELOG stage.
--
-- 1. Sync: the invalidation ledger flagged every user as changed on any
--    article write (user_id NULL), yet serialized every write in the schema on
--    one sync_clock row. The cursor is now a digest of the exact snapshot the
--    client receives, so "changed" is precise and writers take no global lock.
-- 2. Ingest: feeds.article_count is maintained by statement-level triggers
--    instead of three count(*) per refresh; one RPC reports touched/inserted
--    rows; refresh start/finish are one RPC each; article_discoveries (written
--    on every fetch, read by nothing) is removed.
-- 3. Storage: search_vector indexes title, the first 500 summary characters
--    and author (the former exact-excerpt index expression), not the body; the
--    duplicate excerpt GIN goes away. Body compaction becomes set-based, no
--    longer protects whole subscribed sources and can run without discovery.

-- ---------------------------------------------------------------- 1. sync
DROP TRIGGER IF EXISTS sync_feeds ON driftread.feeds;
DROP TRIGGER IF EXISTS sync_articles ON driftread.articles;
DROP TRIGGER IF EXISTS sync_user_feeds ON driftread.user_feeds;
DROP TRIGGER IF EXISTS sync_user_article_reads ON driftread.user_article_reads;
DROP TRIGGER IF EXISTS sync_user_bookmarks ON driftread.user_bookmarks;
DROP FUNCTION IF EXISTS driftread.record_sync_change();
DROP FUNCTION IF EXISTS driftread.personal_sync_snapshot(uuid,bigint,uuid[]);
DROP TABLE IF EXISTS driftread.sync_changes;
DROP TABLE IF EXISTS driftread.sync_clock;

CREATE OR REPLACE FUNCTION driftread.personal_sync_snapshot(
  p_user_id uuid, p_since text DEFAULT NULL, p_pending_ids uuid[] DEFAULT ARRAY[]::uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE items jsonb; digest text; authorized jsonb;
BEGIN
 -- One statement snapshot: items and digest describe the same committed state.
 SELECT coalesce(jsonb_agg(to_jsonb(a) - 'search_vector' - 'content' || jsonb_build_object(
   'is_read',EXISTS(SELECT 1 FROM driftread.user_article_reads r WHERE r.user_id=p_user_id AND r.article_id=a.id),
   'bookmark_types',coalesce((SELECT jsonb_agg(b.bookmark_type ORDER BY b.bookmark_type)
      FROM driftread.user_bookmarks b WHERE b.user_id=p_user_id AND b.article_id=a.id),'[]'::jsonb)
 ) ORDER BY a.timeline_at DESC,a.id DESC),'[]'::jsonb) INTO items
 FROM driftread.list_personal_publications(p_user_id,NULL,NULL,false,100) a;
 digest:=md5(items::text);
 SELECT coalesce(jsonb_agg(a.id),'[]'::jsonb) INTO authorized
 FROM driftread.article_publications a JOIN driftread.user_feeds s
   ON s.feed_id=a.feed_id AND s.user_id=p_user_id AND s.muted_at IS NULL
 WHERE a.id=ANY(p_pending_ids);
 RETURN jsonb_build_object('authorized_article_ids',authorized,'digest',digest,
   'reset',p_since IS NULL,'changed',p_since IS DISTINCT FROM digest,
   'items',CASE WHEN p_since IS DISTINCT FROM digest THEN items END,'cache_limit',100);
END $$;
REVOKE ALL ON FUNCTION driftread.personal_sync_snapshot(uuid,text,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.personal_sync_snapshot(uuid,text,uuid[]) TO service_role;

-- ---------------------------------------------------------------- 2. ingest
ALTER TABLE driftread.feeds ADD COLUMN IF NOT EXISTS last_items_fingerprint text;

CREATE OR REPLACE FUNCTION driftread.count_feed_articles() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 -- Every article insert/delete path already holds the feed row lock
 -- (ingest, cap, TTL, admin cleanup), so this adds no new lock order.
 IF TG_OP='INSERT' THEN
  UPDATE driftread.feeds f SET article_count=f.article_count+d.n
  FROM (SELECT feed_id,count(*)::int AS n FROM new_articles GROUP BY feed_id) d WHERE f.id=d.feed_id;
 ELSE
  UPDATE driftread.feeds f SET article_count=greatest(0,f.article_count-d.n)
  FROM (SELECT feed_id,count(*)::int AS n FROM old_articles GROUP BY feed_id) d WHERE f.id=d.feed_id;
 END IF;
 RETURN NULL;
END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='articles_count_insert' AND tgrelid='driftread.articles'::regclass) THEN
  CREATE TRIGGER articles_count_insert AFTER INSERT ON driftread.articles
   REFERENCING NEW TABLE AS new_articles FOR EACH STATEMENT EXECUTE FUNCTION driftread.count_feed_articles();
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='articles_count_delete' AND tgrelid='driftread.articles'::regclass) THEN
  CREATE TRIGGER articles_count_delete AFTER DELETE ON driftread.articles
   REFERENCING OLD TABLE AS old_articles FOR EACH STATEMENT EXECUTE FUNCTION driftread.count_feed_articles();
 END IF;
END $$;
-- Start from the truth; triggers keep it from here on.
UPDATE driftread.feeds f SET article_count=c.n
FROM (SELECT f2.id,(SELECT count(*) FROM driftread.articles a WHERE a.feed_id=f2.id)::int AS n FROM driftread.feeds f2) c
WHERE f.id=c.id AND f.article_count IS DISTINCT FROM c.n;

DROP TABLE IF EXISTS driftread.article_discoveries;

CREATE OR REPLACE FUNCTION driftread.ingest_feed_items(p_feed_id uuid, p_articles jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE touched integer; inserted integer; total integer;
BEGIN
 IF jsonb_typeof(p_articles) IS DISTINCT FROM 'array' OR jsonb_array_length(p_articles)>200 THEN
  RAISE EXCEPTION 'article batch must be an array of at most 200 rows';
 END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_articles) r WHERE coalesce(r->>'content_hash','') !~ '^[0-9a-f]{64}$'
  OR coalesce(r->>'origin','rss') NOT IN ('rss','discover_import','historical_import')
  OR length(coalesce(r->>'backfill_reason',''))>100) THEN
  RAISE EXCEPTION 'invalid article hash or ingestion context';
 END IF;
 -- Lock only during the bounded SQL batch, never across external I/O.
 PERFORM 1 FROM driftread.feeds WHERE id=p_feed_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'feed not found'; END IF;
 WITH written AS (
  INSERT INTO driftread.articles AS a(feed_id,title,url,summary,content,author,published_at,content_hash,content_revision_at,backfill,backfill_reason)
  SELECT p_feed_id,r.title,r.url,r.summary,r.content,r.author,r.published_at,r.content_hash,now(),
   coalesce(r.backfill,false) OR coalesce(r.published_at<now()-interval '7 days',false),
   CASE WHEN coalesce(r.backfill,false) THEN coalesce(r.backfill_reason,'historical_import')
        WHEN r.published_at<now()-interval '7 days' THEN 'old_publication' END
  FROM jsonb_to_recordset(p_articles) AS r(title text,url text,summary text,content text,author text,published_at timestamptz,content_hash text,backfill boolean,backfill_reason text)
  ORDER BY r.url
  ON CONFLICT(feed_id,url) DO UPDATE SET
  title=excluded.title,summary=excluded.summary,author=excluded.author,
  published_at=CASE WHEN a.published_at IS NULL OR a.content_hash IS DISTINCT FROM excluded.content_hash
   OR (a.title,a.summary,a.author) IS DISTINCT FROM (excluded.title,excluded.summary,excluded.author)
   THEN excluded.published_at ELSE a.published_at END,
  content=CASE WHEN a.content_hash=excluded.content_hash AND a.content_compacted_at IS NOT NULL THEN a.content ELSE excluded.content END,
  discovery_extracted_hash=CASE WHEN a.content_hash=excluded.content_hash THEN a.discovery_extracted_hash ELSE NULL END,
  discovery_extracted_at=CASE WHEN a.content_hash=excluded.content_hash THEN a.discovery_extracted_at ELSE NULL END,
  content_compacted_at=CASE WHEN a.content_hash=excluded.content_hash THEN a.content_compacted_at ELSE NULL END,
  discovery_retry_at=CASE WHEN a.content_hash=excluded.content_hash THEN a.discovery_retry_at ELSE NULL END,
  content_revision_at=CASE WHEN a.content_hash=excluded.content_hash THEN a.content_revision_at ELSE now() END,
  content_hash=excluded.content_hash
  WHERE a.content_hash IS DISTINCT FROM excluded.content_hash
  OR (a.title,a.summary,a.author) IS DISTINCT FROM (excluded.title,excluded.summary,excluded.author)
  OR (a.published_at IS NULL AND excluded.published_at IS NOT NULL)
  RETURNING (a.xmax=0) AS fresh
 )
 SELECT count(*),count(*) FILTER (WHERE fresh) INTO touched,inserted FROM written;
 SELECT article_count INTO total FROM driftread.feeds WHERE id=p_feed_id;
 RETURN jsonb_build_object('touched',touched,'inserted',inserted,'article_count',total);
END $$;
REVOKE ALL ON FUNCTION driftread.ingest_feed_items(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.ingest_feed_items(uuid,jsonb) TO service_role;

-- Kept for imports and callers that only need the touched count.
CREATE OR REPLACE FUNCTION driftread.ingest_article_batch(p_feed_id uuid, p_articles jsonb)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT (driftread.ingest_feed_items(p_feed_id,p_articles)->>'touched')::integer
$$;
REVOKE ALL ON FUNCTION driftread.ingest_article_batch(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.ingest_article_batch(uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION driftread.begin_feed_refresh(p_feed_id uuid, p_at timestamptz, p_diagnostics jsonb)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 -- Persisted before external I/O: a killed worker still leaves the attempt.
 UPDATE driftread.feeds SET last_fetch_at=greatest(last_fetch_at,p_at),last_fetch_result=p_diagnostics
 WHERE id=p_feed_id
$$;

CREATE OR REPLACE FUNCTION driftread.finish_feed_refresh(p_feed_id uuid, p_at timestamptz, p_ok boolean, p_changes jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' OR p_ok IS NULL OR p_at IS NULL OR EXISTS(
  SELECT 1 FROM jsonb_object_keys(p_changes) k WHERE k NOT IN (
   'last_fetched_at','consecutive_failures','health_score','last_failure_reason','last_failure_at',
   'last_fetch_result','etag','last_modified','fetch_interval_minutes','next_fetch_at','language',
   'admitted_at','archived_at','last_items_fingerprint')) THEN
  RAISE EXCEPTION 'invalid feed refresh completion' USING ERRCODE='22023';
 END IF;
 UPDATE driftread.feeds f SET
  last_fetch_at=greatest(f.last_fetch_at,p_at),
  last_ok_at=CASE WHEN p_ok THEN greatest(f.last_ok_at,p_at) ELSE f.last_ok_at END,
  last_fetched_at=CASE WHEN p_changes ? 'last_fetched_at' THEN c.last_fetched_at ELSE f.last_fetched_at END,
  consecutive_failures=CASE WHEN p_changes ? 'consecutive_failures' THEN c.consecutive_failures ELSE f.consecutive_failures END,
  health_score=CASE WHEN p_changes ? 'health_score' THEN c.health_score ELSE f.health_score END,
  last_failure_reason=CASE WHEN p_changes ? 'last_failure_reason' THEN c.last_failure_reason ELSE f.last_failure_reason END,
  last_failure_at=CASE WHEN p_changes ? 'last_failure_at' THEN c.last_failure_at ELSE f.last_failure_at END,
  last_fetch_result=CASE WHEN p_changes ? 'last_fetch_result' THEN c.last_fetch_result ELSE f.last_fetch_result END,
  etag=CASE WHEN p_changes ? 'etag' THEN c.etag ELSE f.etag END,
  last_modified=CASE WHEN p_changes ? 'last_modified' THEN c.last_modified ELSE f.last_modified END,
  fetch_interval_minutes=CASE WHEN p_changes ? 'fetch_interval_minutes' THEN c.fetch_interval_minutes ELSE f.fetch_interval_minutes END,
  next_fetch_at=CASE WHEN p_changes ? 'next_fetch_at' THEN c.next_fetch_at ELSE f.next_fetch_at END,
  language=CASE WHEN p_changes ? 'language' THEN c.language ELSE f.language END,
  admitted_at=CASE WHEN p_changes ? 'admitted_at' THEN c.admitted_at ELSE f.admitted_at END,
  archived_at=CASE WHEN p_changes ? 'archived_at' THEN c.archived_at ELSE f.archived_at END,
  last_items_fingerprint=CASE WHEN p_changes ? 'last_items_fingerprint' THEN c.last_items_fingerprint ELSE f.last_items_fingerprint END
 FROM jsonb_populate_record(NULL::driftread.feeds,p_changes) c
 WHERE f.id=p_feed_id;
END $$;
REVOKE ALL ON FUNCTION driftread.begin_feed_refresh(uuid,timestamptz,jsonb),
 driftread.finish_feed_refresh(uuid,timestamptz,boolean,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.begin_feed_refresh(uuid,timestamptz,jsonb),
 driftread.finish_feed_refresh(uuid,timestamptz,boolean,jsonb) TO service_role;

-- ---------------------------------------------------------------- 3. storage
DROP VIEW IF EXISTS driftread.article_publications;
DROP INDEX IF EXISTS driftread.articles_search_vector_idx;
DROP INDEX IF EXISTS driftread.articles_excerpt_search_vector_idx;
ALTER TABLE driftread.articles DROP COLUMN IF EXISTS search_vector;
ALTER TABLE driftread.articles ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
 to_tsvector('simple', driftread.bounded_search_text(
  coalesce(title,'') || ' ' ||
  coalesce(left(driftread.strip_html_for_search(driftread.bounded_search_text(summary)),500),'') || ' ' ||
  coalesce(author,'')))) STORED;
CREATE INDEX IF NOT EXISTS articles_search_vector_idx ON driftread.articles USING gin(search_vector);
-- (feed_id,url) is unique and leads with feed_id; a second feed_id btree only costs writes.
DROP INDEX IF EXISTS driftread.articles_feed_id_idx;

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

CREATE OR REPLACE FUNCTION driftread.personal_publication_search(p_user_id uuid, p_query text, p_limit integer DEFAULT 20)
RETURNS TABLE(id uuid, feed_id uuid, title text, url text, summary text, author text, published_at timestamptz, fetched_at timestamptz, content_compacted_at timestamptz, timeline_at timestamptz, discovered_at timestamptz, backfill boolean, backfill_reason text, current_revision_id uuid, feed_title text, feed_language text, feed_archived_at timestamptz, fulltext_allowed boolean)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 -- Materialize only IDs first. Positive queries use the GIN; negative/phrase
 -- queries cannot, so they scan only the caller's subscribed sources.
 WITH query AS (SELECT websearch_to_tsquery('simple',p_query) AS tsq),
 candidates AS MATERIALIZED (
   SELECT indexed.id FROM driftread.articles indexed CROSS JOIN query
   WHERE query.tsq::text !~ '(!|<)' AND indexed.search_vector @@ query.tsq
   UNION ALL
   SELECT indexed.id FROM driftread.articles indexed
   JOIN driftread.user_feeds subscribed ON subscribed.feed_id=indexed.feed_id
     AND subscribed.user_id=p_user_id AND subscribed.muted_at IS NULL
   CROSS JOIN query
   WHERE query.tsq::text ~ '(!|<)'
 )
 SELECT a.id,a.feed_id,a.title,a.url,a.summary,a.author,a.published_at,a.fetched_at,
 a.content_compacted_at,a.timeline_at,a.discovered_at,a.backfill,a.backfill_reason,a.current_revision_id,
 coalesce(s.custom_title,a.feed_title),a.feed_language,a.feed_archived_at,a.fulltext_allowed
 FROM candidates c JOIN driftread.article_publications a ON a.id=c.id
 JOIN driftread.user_feeds s ON s.feed_id=a.feed_id AND s.user_id=p_user_id AND s.muted_at IS NULL
 CROSS JOIN query
 WHERE a.search_vector @@ query.tsq
 ORDER BY ts_rank_cd(a.search_vector,query.tsq) DESC,a.timeline_at DESC,a.id DESC
 LIMIT least(greatest(p_limit,1),100)
$$;
REVOKE ALL ON FUNCTION driftread.personal_publication_search(uuid,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.personal_publication_search(uuid,text,integer) TO service_role;

DROP FUNCTION IF EXISTS driftread.compact_article_content(integer,integer,boolean);
CREATE OR REPLACE FUNCTION driftread.compact_article_content(
  p_retention_days integer DEFAULT 14, p_limit integer DEFAULT 1000,
  p_dry_run boolean DEFAULT true, p_require_extraction boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE ids uuid[]; eligible integer:=0; bytes bigint:=0;
BEGIN
 IF p_retention_days IS NULL OR p_retention_days<7 OR p_retention_days>3650 OR p_limit IS NULL
  OR p_limit<1 OR p_limit>1000 OR p_dry_run IS NULL OR p_require_extraction IS NULL THEN
  RAISE EXCEPTION 'invalid retention parameters';
 END IF;
 IF NOT p_dry_run AND NOT pg_try_advisory_xact_lock(hashtextextended('driftread:content-compaction',0)) THEN
  RETURN jsonb_build_object('dry_run',false,'eligible',0,'compacted',0,'content_bytes',0);
 END IF;
 -- Titles, summaries, URLs and article identities stay. Favorites and
 -- read-later keep their body; everything else keeps it for p_retention_days.
 -- Link extraction must finish first only while discovery can still use it.
 IF p_dry_run THEN
  SELECT count(*),coalesce(sum(octet_length(s.content)),0) INTO eligible,bytes FROM (
   SELECT a.content FROM driftread.articles a
   WHERE coalesce(a.content_revision_at,a.fetched_at)<now()-make_interval(days=>p_retention_days)
    AND a.content IS NOT NULL AND a.content_compacted_at IS NULL
    AND (NOT p_require_extraction OR (a.content_hash IS NOT NULL AND a.discovery_extracted_at IS NOT NULL
         AND a.discovery_extracted_hash=a.content_hash))
    AND NOT EXISTS(SELECT 1 FROM driftread.user_bookmarks b WHERE b.article_id=a.id)
   ORDER BY coalesce(a.content_revision_at,a.fetched_at) LIMIT p_limit) s;
  RETURN jsonb_build_object('dry_run',true,'eligible',eligible,'compacted',0,'content_bytes',bytes);
 END IF;
 -- Lock first; an in-flight bookmark insert holds KEY SHARE and is skipped.
 SELECT array_agg(s.id) INTO ids FROM (
  SELECT a.id FROM driftread.articles a
  WHERE coalesce(a.content_revision_at,a.fetched_at)<now()-make_interval(days=>p_retention_days)
   AND a.content IS NOT NULL AND a.content_compacted_at IS NULL
   AND (NOT p_require_extraction OR (a.content_hash IS NOT NULL AND a.discovery_extracted_at IS NOT NULL
        AND a.discovery_extracted_hash=a.content_hash))
   AND NOT EXISTS(SELECT 1 FROM driftread.user_bookmarks b WHERE b.article_id=a.id)
  ORDER BY coalesce(a.content_revision_at,a.fetched_at) LIMIT p_limit
  FOR UPDATE OF a SKIP LOCKED) s;
 IF ids IS NULL THEN
  RETURN jsonb_build_object('dry_run',false,'eligible',0,'compacted',0,'content_bytes',0);
 END IF;
 -- A new statement snapshot re-checks bookmarks committed before the lock.
 SELECT count(*),coalesce(sum(octet_length(a.content)),0) INTO eligible,bytes FROM driftread.articles a
 WHERE a.id=ANY(ids) AND NOT EXISTS(SELECT 1 FROM driftread.user_bookmarks b WHERE b.article_id=a.id);
 UPDATE driftread.articles a SET content=NULL,content_compacted_at=now()
 WHERE a.id=ANY(ids) AND NOT EXISTS(SELECT 1 FROM driftread.user_bookmarks b WHERE b.article_id=a.id);
 RETURN jsonb_build_object('dry_run',false,'eligible',eligible,'compacted',eligible,'content_bytes',bytes);
END $$;
REVOKE ALL ON FUNCTION driftread.compact_article_content(integer,integer,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.compact_article_content(integer,integer,boolean,boolean) TO service_role;

-- The schema's own on-disk size (heap, TOAST and indexes) for the ingest guard.
CREATE OR REPLACE FUNCTION driftread.schema_storage_bytes()
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT coalesce(sum(pg_total_relation_size(c.oid)),0)::bigint FROM pg_class c
 WHERE c.relnamespace='driftread'::regnamespace AND c.relkind IN ('r','m')
$$;
REVOKE ALL ON FUNCTION driftread.schema_storage_bytes() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.schema_storage_bytes() TO service_role;

-- ---------------------------------------------------------------- 4. discovery
-- Link mining used to page every feed and every frontier row into memory on
-- each refresh. It now asks only about the hosts this batch actually linked.
-- url_host mirrors services.link_harvest.normalize_host for already-validated
-- http(s) URLs: lowercase host, no userinfo/port, one leading "www." removed.
CREATE OR REPLACE FUNCTION driftread.url_host(p_url text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path=pg_catalog AS $$
 SELECT nullif(regexp_replace(lower(substring(p_url FROM '^[A-Za-z][A-Za-z0-9+.-]*://(?:[^@/?#]*@)?([^:/?#]*)')),'^www\.',''),'')
$$;
CREATE INDEX IF NOT EXISTS feeds_url_host_idx ON driftread.feeds(driftread.url_host(url));
CREATE INDEX IF NOT EXISTS feeds_website_host_idx ON driftread.feeds(driftread.url_host(website_url))
 WHERE website_url IS NOT NULL;

CREATE OR REPLACE FUNCTION driftread.known_discovery_hosts(p_hosts text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF p_hosts IS NULL OR cardinality(p_hosts)>1000 THEN
  RAISE EXCEPTION 'at most 1000 hosts per lookup' USING ERRCODE='22023';
 END IF;
 RETURN jsonb_build_object(
  'feed_hosts',coalesce((SELECT jsonb_agg(h ORDER BY h) FROM (SELECT DISTINCT h FROM unnest(p_hosts) h) q
   WHERE EXISTS(SELECT 1 FROM driftread.feeds f WHERE driftread.url_host(f.url)=q.h)
      OR EXISTS(SELECT 1 FROM driftread.feeds f WHERE f.website_url IS NOT NULL AND driftread.url_host(f.website_url)=q.h)),'[]'::jsonb),
  'targets',coalesce((SELECT jsonb_object_agg(t.host,jsonb_build_object('id',t.id,'status',t.status))
   FROM (SELECT DISTINCT ON (host) host,id,status FROM driftread.discovery_targets
         WHERE host=ANY(p_hosts) ORDER BY host,id) t),'{}'::jsonb),
  'pending',(SELECT count(*) FROM driftread.discovery_targets WHERE status='pending'));
END $$;

CREATE OR REPLACE FUNCTION driftread.mark_article_discovery(p_feed_id uuid, p_done jsonb, p_retry jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE marked integer:=0; n integer;
BEGIN
 IF jsonb_typeof(p_done) IS DISTINCT FROM 'array' OR jsonb_typeof(p_retry) IS DISTINCT FROM 'array'
  OR jsonb_array_length(p_done)+jsonb_array_length(p_retry)>400 THEN
  RAISE EXCEPTION 'invalid discovery marks' USING ERRCODE='22023';
 END IF;
 -- Guarded by the hash: a concurrent RSS update leaves its new version pending.
 UPDATE driftread.articles a SET discovery_retry_at=NULL,discovery_extracted_hash=m.hash,discovery_extracted_at=now()
 FROM jsonb_to_recordset(p_done) AS m(url text,hash text)
 WHERE a.feed_id=p_feed_id AND a.url=m.url AND a.content_hash=m.hash;
 GET DIAGNOSTICS n=ROW_COUNT; marked:=marked+n;
 UPDATE driftread.articles a SET discovery_retry_at=now()+interval '24 hours'
 FROM jsonb_to_recordset(p_retry) AS m(url text,hash text)
 WHERE a.feed_id=p_feed_id AND a.url=m.url AND a.content_hash=m.hash;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN marked+n;
END $$;
REVOKE ALL ON FUNCTION driftread.url_host(text),driftread.known_discovery_hosts(text[]),
 driftread.mark_article_discovery(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.url_host(text),driftread.known_discovery_hosts(text[]),
 driftread.mark_article_discovery(uuid,jsonb,jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
