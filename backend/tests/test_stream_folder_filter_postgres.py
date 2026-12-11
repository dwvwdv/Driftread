"""「我的閱讀」依資料夾篩選的 RPC，對真 PostgreSQL 驗證（migration
20261211080000_stream_folder_filter.sql）。"""
from pathlib import Path

import psycopg2
import pytest

from tests.test_postgres_lifecycle import connection, pg_database, scalar

ROOT = Path(__file__).parents[1]
MIGRATION = ROOT / "migrations/20261211080000_stream_folder_filter.sql"


def test_folder_filter_rules_and_migration_replay(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
            cur.execute((ROOT / "tests/sql/test_stream_folder_filter.sql").read_text())
        conn.rollback()


def test_replay_leaves_one_overload_per_function(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
        for name in ("list_reading_publications", "mark_reading_stream_read",
                     "list_reading_publications_by_folder", "mark_reading_stream_read_by_folder"):
            assert scalar(conn, """SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='driftread' AND p.proname=%s""", (name,)) == 1
        conn.rollback()


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_stream_rpcs_stay_service_role_only(pg_database, role):
    statements = [
        "SELECT * FROM driftread.list_reading_publications_by_folder(gen_random_uuid(),p_unfiled=>true)",
        "SELECT * FROM driftread.mark_reading_stream_read_by_folder(gen_random_uuid(),p_folder_id=>gen_random_uuid())",
    ]
    for statement in statements:
        with connection(pg_database, role) as conn:
            with pytest.raises(psycopg2.errors.InsufficientPrivilege):
                scalar(conn, statement)
