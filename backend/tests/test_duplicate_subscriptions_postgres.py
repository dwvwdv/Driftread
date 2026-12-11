"""「我的訂閱」重複來源比對的 RPC，對真 PostgreSQL 驗證（migration
20261211090000_duplicate_subscriptions.sql）。"""
from pathlib import Path

import psycopg2
import pytest

from tests.test_postgres_lifecycle import connection, pg_database, scalar

ROOT = Path(__file__).parents[1]
MIGRATION = ROOT / "migrations/20261211090000_duplicate_subscriptions.sql"


def test_duplicate_rules_and_migration_replay(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
            cur.execute((ROOT / "tests/sql/test_duplicate_subscriptions.sql").read_text())
        conn.rollback()


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_duplicate_rpc_stays_service_role_only(pg_database, role):
    with connection(pg_database, role) as conn:
        with pytest.raises(psycopg2.errors.InsufficientPrivilege):
            scalar(conn, "SELECT * FROM driftread.list_duplicate_subscriptions(gen_random_uuid())")
