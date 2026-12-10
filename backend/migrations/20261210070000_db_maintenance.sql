-- #120 P1/P2: per-table Autovacuum tuning, observability of the effective
-- thresholds, a cheap capacity probe and a ledger for manual maintenance.
-- Nothing here runs VACUUM, rewrites a table or installs an extension.
-- Design, measurements and rollback: docs/CRAWLER_OPERATIONS.md
-- 「Autovacuum 調參與資料庫維護」 and docs/RUNBOOK.md.

-- 1. Per-table Autovacuum. Baseline (2026-10-29, issue #120): articles had
--    35,181 rows and 4,083 dead tuples, below the default trigger of
--    50 + 0.2 * reltuples (~7,086), so dead space waited days for a vacuum.
--    0.05 / 500 triggers at ~2,259 for that size and keeps a small table from
--    vacuuming on every few writes. Only Driftread's three high-churn tables;
--    database-wide defaults and other schemas stay untouched. Cost limits are
--    left to the platform. ALTER TABLE ... SET is idempotent on replay, and
--    ALTER TABLE ... RESET (...) restores the defaults.
ALTER TABLE driftread.articles SET (
    autovacuum_vacuum_scale_factor = 0.05,
    autovacuum_vacuum_threshold = 500,
    autovacuum_vacuum_insert_scale_factor = 0.05,
    autovacuum_analyze_scale_factor = 0.05
);
ALTER TABLE driftread.article_discoveries SET (
    autovacuum_vacuum_scale_factor = 0.05,
    autovacuum_vacuum_threshold = 500,
    autovacuum_analyze_scale_factor = 0.05
);
-- Insert-mostly with per-article pruning (10 versions): dead tuples come from
-- the prune trigger, inserts dominate, so the insert trigger stays wider.
ALTER TABLE driftread.article_revisions SET (
    autovacuum_vacuum_scale_factor = 0.05,
    autovacuum_vacuum_threshold = 500,
    autovacuum_vacuum_insert_scale_factor = 0.1
);

-- 2. Effective Autovacuum settings: reloptions override, else the server GUC.
CREATE OR REPLACE FUNCTION driftread.reloption_or_setting(p_options text[], p_name text)
RETURNS double precision LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
    SELECT coalesce(
        (SELECT split_part(o, '=', 2)::double precision FROM unnest(p_options) o
         WHERE split_part(o, '=', 1) = p_name LIMIT 1),
        current_setting(p_name)::double precision)
$$;
REVOKE ALL ON FUNCTION driftread.reloption_or_setting(text[], text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.reloption_or_setting(text[], text) TO service_role;

-- Same contract as 20261022020000 plus Autovacuum fields and database bytes.
-- Catalog/statistics only: never scans table contents. Saved snapshots before
-- this migration simply lack the new keys.
CREATE OR REPLACE FUNCTION driftread.table_storage_stats()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
    WITH rel AS (
        SELECT c.oid, c.relname, c.reltoastrelid, c.reloptions, c.reltuples,
               pg_total_relation_size(c.oid) AS total_bytes,
               pg_table_size(c.oid) AS table_bytes,
               pg_indexes_size(c.oid) AS index_bytes,
               CASE WHEN c.reltoastrelid = 0 THEN 0
                    ELSE pg_total_relation_size(c.reltoastrelid) END AS toast_bytes
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'driftread' AND c.relkind = 'r'
    ), picked AS (
        (SELECT * FROM rel ORDER BY total_bytes DESC, relname LIMIT 25)
        UNION
        SELECT * FROM rel WHERE relname IN ('articles', 'article_revisions', 'article_discoveries',
            'sync_changes', 'discovery_targets', 'background_jobs')
    ), tuned AS (
        SELECT p.*,
               driftread.reloption_or_setting(p.reloptions, 'autovacuum_vacuum_threshold') AS vac_threshold,
               driftread.reloption_or_setting(p.reloptions, 'autovacuum_vacuum_scale_factor') AS vac_scale,
               driftread.reloption_or_setting(p.reloptions, 'autovacuum_vacuum_insert_scale_factor') AS ins_scale,
               driftread.reloption_or_setting(p.reloptions, 'autovacuum_analyze_scale_factor') AS analyze_scale,
               -- reltuples is -1 until the first VACUUM/ANALYZE (PostgreSQL 14+).
               greatest(p.reltuples, 0) AS est_tuples
        FROM picked p
    )
    SELECT jsonb_build_object(
        'observed_at', clock_timestamp(),
        -- Database-wide reset time; NULL means never reset since cluster init.
        'stats_reset', (SELECT d.stats_reset FROM pg_stat_database d WHERE d.datname = current_database()),
        'database_bytes', pg_database_size(current_database()),
        'tables', coalesce((SELECT jsonb_agg(jsonb_build_object(
            'name', t.relname,
            'heap_bytes', t.table_bytes - t.toast_bytes,
            'toast_bytes', t.toast_bytes,
            'index_bytes', t.index_bytes,
            'total_bytes', t.total_bytes,
            'n_live_tup', s.n_live_tup,
            'n_dead_tup', s.n_dead_tup,
            'n_tup_ins', s.n_tup_ins,
            'n_tup_upd', s.n_tup_upd,
            'n_tup_del', s.n_tup_del,
            'n_tup_hot_upd', s.n_tup_hot_upd,
            'last_vacuum', s.last_vacuum,
            'last_autovacuum', s.last_autovacuum,
            'vacuum_count', s.vacuum_count,
            'autovacuum_count', s.autovacuum_count,
            'reltuples', t.est_tuples::bigint,
            'n_mod_since_analyze', s.n_mod_since_analyze,
            'n_ins_since_vacuum', s.n_ins_since_vacuum,
            'last_analyze', s.last_analyze,
            'last_autoanalyze', s.last_autoanalyze,
            'autoanalyze_count', s.autoanalyze_count,
            'autovacuum_tuned', EXISTS (SELECT 1 FROM unnest(t.reloptions) o WHERE o LIKE 'autovacuum_%'),
            'autovacuum_vacuum_threshold', t.vac_threshold,
            'autovacuum_vacuum_scale_factor', t.vac_scale,
            'autovacuum_vacuum_insert_scale_factor', t.ins_scale,
            'autovacuum_analyze_scale_factor', t.analyze_scale,
            -- The dead-tuple count at which Autovacuum next vacuums this table.
            'vacuum_trigger_dead', floor(t.vac_threshold + t.vac_scale * t.est_tuples)::bigint
        ) ORDER BY t.total_bytes DESC, t.relname)
        FROM tuned t LEFT JOIN pg_stat_user_tables s ON s.relid = t.oid), '[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION driftread.table_storage_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.table_storage_stats() TO service_role;

-- 3. Cheap capacity probe for the worker's catch-up decision: a catalog-level
--    size, no table scan. Includes other schemas, like the Supabase quota.
CREATE OR REPLACE FUNCTION driftread.database_capacity()
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
    SELECT pg_database_size(current_database())
$$;
REVOKE ALL ON FUNCTION driftread.database_capacity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION driftread.database_capacity() TO service_role;

-- 4. Ledger of administrator-approved VACUUM / VACUUM FULL runs. System table:
--    RLS on, no policy, service_role only. The partial unique index keeps at
--    most one run in flight across API processes; a crashed run is swept to
--    'interrupted' by the next request (backend/services/db_maintenance.py).
CREATE TABLE IF NOT EXISTS driftread.db_maintenance_runs(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name text NOT NULL CHECK (table_name IN ('articles', 'article_discoveries', 'article_revisions')),
    action text NOT NULL CHECK (action IN ('vacuum', 'vacuum_full')),
    status text NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'succeeded', 'failed', 'skipped', 'interrupted')),
    reasons text[] NOT NULL DEFAULT '{}' CHECK (cardinality(reasons) <= 20),
    estimate jsonb CHECK (estimate IS NULL OR jsonb_typeof(estimate) = 'object'),
    table_bytes_before bigint, table_bytes_after bigint,
    database_bytes_before bigint, database_bytes_after bigint,
    -- SQLSTATE or an exception class name; never exception text.
    error_code text CHECK (error_code IS NULL OR error_code ~ '^[A-Za-z0-9_]{1,64}$'),
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    CHECK ((status = 'running') = (finished_at IS NULL))
);
CREATE INDEX IF NOT EXISTS db_maintenance_runs_started_idx
    ON driftread.db_maintenance_runs(started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS db_maintenance_runs_one_running
    ON driftread.db_maintenance_runs((true)) WHERE status = 'running';
ALTER TABLE driftread.db_maintenance_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON driftread.db_maintenance_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON driftread.db_maintenance_runs TO service_role;

NOTIFY pgrst, 'reload schema';
