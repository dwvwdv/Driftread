"""#120 P1/P2 on real PostgreSQL: Autovacuum reloptions, observability fields,
grants, the one-running ledger invariant, pgstattuple and real VACUUM runs."""
from pathlib import Path
import time
from unittest.mock import Mock

import psycopg2
import pytest

from services import db_maintenance
from tests.test_postgres_lifecycle import connection, pg_database, scalar

MIGRATION = Path(__file__).parents[1] / "migrations" / "20261210070000_db_maintenance.sql"


def test_migration_replays_and_tunes_only_driftread_tables(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
        conn.commit()
        options = dict(
            (name, opts) for name, opts in _fetch(conn, """SELECT c.relname, c.reloptions FROM pg_class c
                JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='driftread'
                AND c.reloptions IS NOT NULL AND c.relkind='r'"""))
        assert set(options) == {"articles", "article_discoveries", "article_revisions"}
        assert "autovacuum_vacuum_scale_factor=0.05" in options["articles"]
        assert "autovacuum_vacuum_threshold=500" in options["articles"]
        assert "autovacuum_vacuum_insert_scale_factor=0.1" in options["article_revisions"]
        # Server-wide defaults are untouched.
        assert scalar(conn, "SELECT current_setting('autovacuum_vacuum_scale_factor')") == "0.2"


def _fetch(conn, statement, params=()):
    with conn.cursor() as cur:
        cur.execute(statement, params)
        return cur.fetchall()


def test_stats_expose_effective_thresholds_as_service_role(pg_database):
    with connection(pg_database, role="service_role") as conn:
        stats = scalar(conn, "SELECT driftread.table_storage_stats()")
        assert stats["database_bytes"] == scalar(conn, "SELECT driftread.database_capacity()") or \
            stats["database_bytes"] > 0
        tables = {t["name"]: t for t in stats["tables"]}
        articles, feeds = tables["articles"], tables["feeds"]
        assert articles["autovacuum_tuned"] is True and feeds["autovacuum_tuned"] is False
        assert articles["autovacuum_vacuum_scale_factor"] == 0.05
        assert feeds["autovacuum_vacuum_scale_factor"] == 0.2
        assert articles["vacuum_trigger_dead"] == 500 + int(0.05 * articles["reltuples"])
        for key in ("n_mod_since_analyze", "n_ins_since_vacuum", "last_autoanalyze", "autoanalyze_count"):
            assert key in articles
        assert scalar(conn, "SELECT driftread.database_capacity()") > 0


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_new_surface_is_private(pg_database, role):
    for statement in ("SELECT driftread.database_capacity()",
                      "SELECT count(*) FROM driftread.db_maintenance_runs"):
        with connection(pg_database, role=role) as conn:
            with pytest.raises(psycopg2.errors.InsufficientPrivilege):
                scalar(conn, statement)


def test_ledger_admits_one_running_row(pg_database):
    with connection(pg_database, role="service_role") as conn:
        with conn.cursor() as cur:
            cur.execute("INSERT INTO driftread.db_maintenance_runs(table_name,action) VALUES('articles','vacuum')")
            cur.execute("""INSERT INTO driftread.db_maintenance_runs(table_name,action,status,finished_at)
                VALUES('articles','vacuum_full','skipped',now())""")
            with pytest.raises(psycopg2.errors.UniqueViolation):
                cur.execute("INSERT INTO driftread.db_maintenance_runs(table_name,action) VALUES('article_revisions','vacuum')")
        conn.rollback()
        with conn.cursor() as cur:
            for bad in ("('feeds','vacuum','running',NULL)", "('articles','cluster','running',NULL)",
                        "('articles','vacuum','succeeded',NULL)", "('articles','vacuum','running',now())"):
                with pytest.raises(psycopg2.errors.CheckViolation):
                    cur.execute("INSERT INTO driftread.db_maintenance_runs(table_name,action,status,finished_at) "
                                "VALUES " + bad)
                conn.rollback()


class _LedgerUpdate:
    def __init__(self):
        self.updates = []

    def table(self, name):
        assert name == "db_maintenance_runs"
        return self

    def update(self, row):
        self.updates.append(row)
        return self

    def eq(self, *_):
        return self

    def execute(self):
        return Mock(data=[])


def _seed_bloat(dsn):
    """~4 MB of poorly compressible TOAST rows, then delete all but one."""
    with connection(dsn) as conn:
        with conn.cursor() as cur:
            # The insert guard trigger runs per row; keep the seed off the 5 s default.
            cur.execute("SET statement_timeout='60s'")
            feed = scalar(conn, "INSERT INTO driftread.feeds(title,url) VALUES('bloat','https://bloat.invalid/rss') RETURNING id")
            cur.execute("""INSERT INTO driftread.articles(feed_id,title,url,content,content_hash)
                SELECT %s,'t'||i,'https://bloat.invalid/'||i,
                 (SELECT string_agg(md5(random()::text||i||j),'') FROM generate_series(1,200) j),
                 repeat('a',64)
                FROM generate_series(1,600) i""", (feed,))
            cur.execute("DELETE FROM driftread.articles WHERE feed_id=%s AND title<>'t1'", (feed,))
        conn.commit()


def test_measure_and_vacuum_full_on_real_tables(pg_database, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", pg_database)
    assert db_maintenance._measure_free_space(["articles"]) == {"articles": "pgstattuple_missing"}
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute("CREATE EXTENSION IF NOT EXISTS pgstattuple")
        conn.commit()
    _seed_bloat(pg_database)

    measured = db_maintenance._measure_free_space(["articles", "article_revisions"])
    assert isinstance(measured["articles"], db_maintenance.FreeSpace)
    # The deleted rows (heap + TOAST) are dead or free space before any vacuum.
    assert measured["articles"].reclaimable_bytes > 1024 * 1024

    ledger = _LedgerUpdate()
    db_maintenance._execute(ledger, "run-1", "articles", "vacuum")
    plain = ledger.updates[-1]
    assert plain["status"] == "succeeded", plain
    assert plain["table_bytes_after"] <= plain["table_bytes_before"]

    db_maintenance._execute(ledger, "run-2", "articles", "vacuum_full")
    full = ledger.updates[-1]
    assert full["status"] == "succeeded", full
    assert full["table_bytes_after"] < full["table_bytes_before"]
    with connection(pg_database) as conn:
        assert scalar(conn, "SELECT count(*) FROM driftread.articles WHERE url='https://bloat.invalid/1'") == 1


def test_lock_timeout_fails_fast_without_retry(pg_database, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", pg_database)
    holder = psycopg2.connect(pg_database)
    try:
        with holder.cursor() as cur:
            cur.execute("LOCK TABLE driftread.article_revisions IN ACCESS SHARE MODE")
        ledger = _LedgerUpdate()
        started = time.monotonic()
        db_maintenance._execute(ledger, "run-3", "article_revisions", "vacuum_full")
        assert time.monotonic() - started < 10
        [update] = ledger.updates
        assert update["status"] == "failed" and update["error_code"] == "55P03"
        assert "table_bytes_after" not in update
    finally:
        holder.rollback()
        holder.close()


def test_second_runner_is_refused_by_advisory_lock(pg_database, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", pg_database)
    holder = psycopg2.connect(pg_database)
    holder.autocommit = True
    try:
        with holder.cursor() as cur:
            cur.execute("SELECT pg_advisory_lock(hashtextextended(%s,0))", (db_maintenance.LOCK_NAME,))
        ledger = _LedgerUpdate()
        db_maintenance._execute(ledger, "run-4", "articles", "vacuum")
        assert ledger.updates[0]["status"] == "failed"
        assert ledger.updates[0]["error_code"] == "MaintenanceBusy"
    finally:
        holder.close()
