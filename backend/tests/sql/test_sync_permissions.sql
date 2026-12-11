-- Run inside the isolated integration database. Sync is a snapshot digest:
-- no ledger, no clock row and no definer trigger remain; callers cannot
-- invoke the snapshot or search RPCs directly.
DO $$ BEGIN
 IF to_regclass('driftread.sync_changes') IS NOT NULL OR to_regclass('driftread.sync_clock') IS NOT NULL
 OR to_regprocedure('driftread.record_sync_change()') IS NOT NULL THEN
  RAISE EXCEPTION 'global sync ledger still present';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE NOT tgisinternal AND tgname LIKE 'sync\_%'
           AND tgrelid::regclass::text LIKE 'driftread.%') THEN
  RAISE EXCEPTION 'sync invalidation triggers still installed';
 END IF;
 IF has_function_privilege('authenticated','driftread.personal_sync_snapshot(uuid,text,uuid[])','EXECUTE')
 OR has_function_privilege('anon','driftread.personal_sync_snapshot(uuid,text,uuid[])','EXECUTE')
 OR has_function_privilege('anon','driftread.personal_publication_search(uuid,text,int)','EXECUTE') THEN
  RAISE EXCEPTION 'private sync functions exposed';
 END IF;
END $$;
