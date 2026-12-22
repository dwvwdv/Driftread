"""#117: per-source stored bytes in source_ingest_activity, on real SQL
(migration 20261222110000_ingest_bytes.sql)."""
from pathlib import Path

from tests.test_postgres_lifecycle import connection, pg_database, scalar

ROOT = Path(__file__).parents[1]
MIGRATION = ROOT / "migrations/20261222110000_ingest_bytes.sql"


def test_ingest_bytes_replay_and_fixtures(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
        conn.commit()
        conn.autocommit = True
        with conn.cursor() as cur:
            cur.execute((ROOT / "tests/sql/test_ingest_bytes.sql").read_text())
            # The original fixture still holds against the new function body.
            cur.execute((ROOT / "tests/sql/test_storage_observability.sql").read_text())
        assert scalar(conn, """SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='driftread' AND p.proname='source_ingest_activity'""") == 1
