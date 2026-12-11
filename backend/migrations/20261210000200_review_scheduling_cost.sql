-- Review scheduling in O(eligible) instead of O(every pending candidate).
-- request_due_source_reviews used to run a LATERAL "latest review" probe and
-- source_review_candidate_blocked() for every pending candidate each minute,
-- even when none was eligible: 729 ms mean, 29% of all historical database
-- time (docs/SOURCE_REVIEW.md「排程成本」). The latest review status now lives
-- in a one-row-per-candidate table maintained by trigger, the cheap filters
-- run first, and blocked() is evaluated only for rows that pass them, in
-- order, until the batch is full.
CREATE TABLE IF NOT EXISTS driftread.source_review_latest(
 candidate_id uuid PRIMARY KEY REFERENCES driftread.discovery_candidates(id) ON DELETE CASCADE,
 review_id uuid NOT NULL,
 status text NOT NULL,
 created_at timestamptz NOT NULL
);
ALTER TABLE driftread.source_review_latest ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON driftread.source_review_latest FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON driftread.source_review_latest TO service_role;
CREATE INDEX IF NOT EXISTS source_review_latest_blocking
 ON driftread.source_review_latest(candidate_id) WHERE status<>'stale';

CREATE OR REPLACE FUNCTION driftread.track_latest_source_review() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO driftread.source_review_latest AS l(candidate_id,review_id,status,created_at)
 VALUES(NEW.candidate_id,NEW.id,NEW.status,NEW.created_at)
 ON CONFLICT(candidate_id) DO UPDATE SET review_id=excluded.review_id,status=excluded.status,created_at=excluded.created_at
 WHERE l.review_id=excluded.review_id
  OR (excluded.created_at,excluded.review_id)>(l.created_at,l.review_id);
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION driftread.track_latest_source_review() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS source_review_latest_track ON driftread.source_reviews;
CREATE TRIGGER source_review_latest_track AFTER INSERT OR UPDATE OF status ON driftread.source_reviews
 FOR EACH ROW EXECUTE FUNCTION driftread.track_latest_source_review();

INSERT INTO driftread.source_review_latest(candidate_id,review_id,status,created_at)
SELECT DISTINCT ON (candidate_id) candidate_id,id,status,created_at
FROM driftread.source_reviews ORDER BY candidate_id,created_at DESC,id DESC
ON CONFLICT(candidate_id) DO NOTHING;

CREATE INDEX IF NOT EXISTS discovery_candidates_review_queue
 ON driftread.discovery_candidates(discovered_at,id) WHERE status='pending' AND manual_override IS NULL;

CREATE OR REPLACE FUNCTION driftread.request_due_source_reviews(p_limit integer DEFAULT 10)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE cid uuid; n integer:=0; result jsonb; s driftread.app_settings;
BEGIN
 SELECT * INTO s FROM driftread.app_settings WHERE key='source.review' FOR SHARE;
 IF NOT FOUND OR NOT coalesce((s.value->>'enabled')::boolean,false) THEN RETURN jsonb_build_object('requested',0); END IF;
 FOR cid IN
  WITH cheap AS MATERIALIZED (
   SELECT c.id,c.discovered_at FROM driftread.discovery_candidates c
   WHERE c.status='pending' AND c.manual_override IS NULL
   AND NOT EXISTS(SELECT 1 FROM driftread.source_review_latest l WHERE l.candidate_id=c.id AND l.status<>'stale'))
  SELECT c.id FROM cheap x JOIN driftread.discovery_candidates c ON c.id=x.id
  WHERE c.status='pending' AND c.manual_override IS NULL AND NOT driftread.source_review_candidate_blocked(c.id)
  ORDER BY x.discovered_at,x.id LIMIT greatest(0,least(p_limit,10)) FOR UPDATE OF c SKIP LOCKED LOOP
  result:=driftread.request_source_review(cid,true,false);
  IF result->>'error' IS NULL THEN n:=n+1; END IF;
 END LOOP;
 RETURN jsonb_build_object('requested',n);
END $$;

-- Housekeeping without a window function over the whole review table: only
-- candidates that actually hold more than ten reviews are visited, through the
-- (candidate_id,created_at DESC,id DESC) index. Snapshot expiry gets its own
-- partial index so the sweep no longer scans every review.
CREATE INDEX IF NOT EXISTS source_reviews_snapshot_expiry
 ON driftread.source_reviews(snapshot_expires_at) WHERE snapshot IS NOT NULL;
CREATE OR REPLACE FUNCTION driftread.prune_source_reviews() RETURNS integer
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE changed integer; removed integer;
BEGIN
 UPDATE driftread.source_reviews SET status='stale',updated_at=now() WHERE id IN(
  SELECT r.id FROM driftread.source_reviews r WHERE r.status IN('requested','preparing','ready','leased')
  AND (r.snapshot_expires_at<=now() OR r.policy_version IS DISTINCT FROM
   (SELECT version FROM driftread.app_settings WHERE key='source.review')) LIMIT 100);
 UPDATE driftread.source_reviews SET snapshot=NULL WHERE id IN(
  SELECT id FROM driftread.source_reviews WHERE snapshot_expires_at<=now() AND snapshot IS NOT NULL ORDER BY snapshot_expires_at LIMIT 100);
 GET DIAGNOSTICS changed=ROW_COUNT;
 DELETE FROM driftread.source_reviews WHERE id IN(
  SELECT old.id FROM (
   SELECT candidate_id FROM driftread.source_reviews GROUP BY candidate_id HAVING count(*)>10) many
  CROSS JOIN LATERAL (
   SELECT r.id,r.status,r.created_at FROM driftread.source_reviews r WHERE r.candidate_id=many.candidate_id
   ORDER BY r.created_at DESC,r.id DESC OFFSET 10) old
  WHERE old.created_at<now()-interval '30 days'
  AND old.status NOT IN('requested','preparing','ready','leased','awaiting_human') LIMIT 100);
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN changed+removed;
END $$;

NOTIFY pgrst, 'reload schema';
