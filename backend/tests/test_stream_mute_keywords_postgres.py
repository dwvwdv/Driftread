"""「我的閱讀」關鍵字靜音，對真 PostgreSQL 驗證（migration
20261211100000_stream_mute_keywords.sql）。"""
from pathlib import Path

import psycopg2
import pytest

from tests.test_postgres_lifecycle import connection, pg_database, scalar

ROOT = Path(__file__).parents[1]
MIGRATION = ROOT / "migrations/20261211100000_stream_mute_keywords.sql"


def test_mute_rules_and_migration_replay(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
            cur.execute((ROOT / "tests/sql/test_stream_mute_keywords.sql").read_text())
        conn.rollback()


def test_replay_keeps_one_overload_per_stream_function(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
        for name in ("list_reading_publications", "list_reading_publications_by_folder",
                     "reading_stream_unread_counts"):
            assert scalar(conn, """SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                WHERE n.nspname='driftread' AND p.proname=%s""", (name,)) == 1
        conn.rollback()


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_stream_rpcs_stay_service_role_only(pg_database, role):
    with connection(pg_database, role) as conn:
        with pytest.raises(psycopg2.errors.InsufficientPrivilege):
            scalar(conn, "SELECT count(*) FROM driftread.list_reading_publications(gen_random_uuid())")


def test_anon_cannot_read_keywords(pg_database):
    with connection(pg_database, "anon") as conn:
        with pytest.raises(psycopg2.errors.InsufficientPrivilege):
            scalar(conn, "SELECT count(*) FROM driftread.user_mute_keywords")
