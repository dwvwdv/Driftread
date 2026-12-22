"""文章搜尋「依時間排序」，對真 PostgreSQL 驗證（migration
20261222140000_search_recent.sql）。"""
from pathlib import Path
from uuid import uuid4

import psycopg2
import pytest

from tests.test_postgres_lifecycle import connection, pg_database, scalar

MIGRATION = Path(__file__).parents[1] / "migrations/20261222140000_search_recent.sql"


def _setup(conn):
    with conn.cursor() as cur:
        cur.execute("DELETE FROM driftread.feeds")
        feeds = []
        for name in ("mine", "other"):
            cur.execute("INSERT INTO driftread.feeds(title,url) VALUES(%s,%s) RETURNING id",
                        (name, f"https://{uuid4().hex}.example/rss"))
            feeds.append(cur.fetchone()[0])
        rows = [  # (feed, title, published) — the title match ranks higher but is oldest
            (feeds[0], "rust 主題專文", "2026-12-01T00:00Z"),
            (feeds[1], "雜談", "2026-12-20T00:00Z"),
            (feeds[0], "週報", "2026-12-10T00:00Z"),
        ]
        for feed, title, published in rows:
            cur.execute("""INSERT INTO driftread.articles(feed_id,url,title,summary,published_at,fetched_at)
                VALUES(%s,%s,%s,'提到 rust 一次',%s,'2026-12-21T00:00Z')""",
                        (feed, f"https://{uuid4().hex}.example/a", title, published))
        user = str(uuid4())
        cur.execute("INSERT INTO auth.users(id) VALUES(%s)", (user,))
        cur.execute("INSERT INTO driftread.user_feeds(user_id,feed_id) VALUES(%s,%s)", (user, feeds[0]))
    return user


def _titles(conn, sql, params):
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [r[0] for r in cur.fetchall()]


def test_newest_first_with_keyset_paging_and_subscribed_scope(pg_database):
    with connection(pg_database) as conn:
        user = _setup(conn)
        sql = "SELECT title FROM driftread.search_publications_recent('rust', %s, NULL, %s, %s, %s, %s)"
        assert _titles(conn, sql, (None, False, None, None, 10)) == ["雜談", "週報", "rust 主題專文"]
        with conn.cursor() as cur:
            cur.execute("""SELECT timeline_at, id FROM driftread.search_publications_recent('rust', NULL, NULL, false, NULL, NULL, 1)""")
            at, last = cur.fetchone()
        assert _titles(conn, sql, (None, False, at, last, 10)) == ["週報", "rust 主題專文"]
        assert _titles(conn, sql, (user, True, None, None, 10)) == ["週報", "rust 主題專文"]
        # The relevance order still puts the title match first.
        assert _titles(conn, "SELECT title FROM driftread.search_publications('rust', NULL)", ())[0] == "rust 主題專文"
        conn.rollback()


def test_migration_replays_and_stays_service_role_only(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
        conn.rollback()
    for role in ("anon", "authenticated"):
        with connection(pg_database, role) as conn:
            with pytest.raises(psycopg2.errors.InsufficientPrivilege):
                scalar(conn, "SELECT count(*) FROM driftread.search_publications_recent('x')")
