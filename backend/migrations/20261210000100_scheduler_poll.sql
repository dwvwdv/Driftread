-- One round trip per scheduler wake-up instead of reconcile + enqueue + claim
-- every five seconds per loop (docs/BACKGROUND_JOBS.md「排程輪詢」). The
-- periodic singleton is created only when missing; an unchanged definition no
-- longer rewrites the row on every poll (the old enqueue upsert produced a new
-- tuple version each time). The caller sleeps until next_available_at.
CREATE OR REPLACE FUNCTION driftread.poll_background_job(
 p_kind text,p_worker_id uuid,p_lease_seconds integer,p_repeat_seconds integer,p_timeout_seconds integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,driftread AS $$
DECLARE v_job driftread.background_jobs; v_next timestamptz;
BEGIN
 IF p_repeat_seconds IS NULL OR p_repeat_seconds<0 OR p_timeout_seconds IS NULL OR p_timeout_seconds<1 THEN
  RAISE EXCEPTION 'Invalid schedule' USING ERRCODE='22023';
 END IF;
 PERFORM driftread.reconcile_background_jobs(100);
 INSERT INTO driftread.background_jobs AS j(kind,payload,singleton_key,available_at,max_attempts,repeat_seconds,priority,timeout_seconds)
 VALUES(p_kind,'{}','scheduler',clock_timestamp(),3,p_repeat_seconds,0,p_timeout_seconds)
 ON CONFLICT(kind,singleton_key) WHERE status IN ('queued','running')
 DO UPDATE SET repeat_seconds=excluded.repeat_seconds,timeout_seconds=excluded.timeout_seconds
 WHERE (j.repeat_seconds,j.timeout_seconds) IS DISTINCT FROM (excluded.repeat_seconds,excluded.timeout_seconds);
 SELECT * INTO v_job FROM driftread.claim_background_job(p_kind,p_worker_id,p_lease_seconds);
 SELECT min(available_at) INTO v_next FROM driftread.background_jobs WHERE kind=p_kind AND status='queued';
 RETURN jsonb_build_object(
  'job',CASE WHEN v_job.id IS NULL THEN NULL ELSE jsonb_build_object(
   'id',v_job.id,'lease_token',v_job.lease_token,'kind',v_job.kind,'attempts',v_job.attempts,
   'payload',v_job.payload,'timeout_seconds',v_job.timeout_seconds) END,
  'next_available_at',v_next);
END $$;
REVOKE ALL ON FUNCTION driftread.poll_background_job(text,uuid,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION driftread.poll_background_job(text,uuid,integer,integer,integer) TO service_role;

NOTIFY pgrst, 'reload schema';
