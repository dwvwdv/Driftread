"""「只搜我訂閱的來源」，對真 PostgreSQL 驗證（migration
20261211110000_search_subscribed.sql）。"""
from pathlib import Path

import psycopg2
import pytest

from tests.test_postgres_lifecycle import connection, pg_database, scalar

ROOT = Path(__file__).parents[1]
MIGRATION = ROOT / "migrations/20261211110000_search_subscribed.sql"


def test_subscribed_scope_and_migration_replay(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
            cur.execute((ROOT / "tests/sql/test_search_subscribed.sql").read_text())
        assert scalar(conn, """SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='driftread' AND p.proname='search_subscribed_publications'""") == 1
        conn.rollback()


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_subscribed_search_stays_service_role_only(pg_database, role):
    with connection(pg_database, role) as conn:
        with pytest.raises(psycopg2.errors.InsufficientPrivilege):
            scalar(conn, "SELECT count(*) FROM driftread.search_subscribed_publications(gen_random_uuid(), 'x')")
