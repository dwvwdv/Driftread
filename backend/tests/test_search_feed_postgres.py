"""「在這個來源裡搜尋」，對真 PostgreSQL 驗證（migration
20261222150000_search_feed.sql）。"""
from pathlib import Path
from uuid import uuid4

import psycopg2
import pytest

from tests.test_postgres_lifecycle import connection, pg_database, scalar

MIGRATION = Path(__file__).parents[1] / "migrations/20261222150000_search_feed.sql"


def test_only_the_named_source_newest_first_with_paging(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            feeds = []
            for name, archived in (("target", True), ("other", False)):
                cur.execute("INSERT INTO driftread.feeds(title,url,archived_at) VALUES(%s,%s,%s) RETURNING id",
                            (name, f"https://{uuid4().hex}.example/rss", "2026-12-01" if archived else None))
                feeds.append(cur.fetchone()[0])
            for feed, title, published in (
                (feeds[0], "rust 舊文", "2026-11-01T00:00Z"),
                (feeds[0], "新的 rust 筆記", "2026-12-01T00:00Z"),
                (feeds[1], "別處的 rust", "2026-12-10T00:00Z"),
            ):
                cur.execute("""INSERT INTO driftread.articles(feed_id,url,title,published_at,fetched_at)
                    VALUES(%s,%s,%s,%s,'2026-12-20T00:00Z')""", (feed, f"https://{uuid4().hex}.example/a", title, published))
            cur.execute("SELECT title, timeline_at, id FROM driftread.search_feed_publications(%s, 'rust', NULL, NULL, NULL, 1)",
                        (feeds[0],))
            first = cur.fetchone()
            assert first[0] == "新的 rust 筆記"  # archived source still searchable here
            cur.execute("SELECT title FROM driftread.search_feed_publications(%s, 'rust', NULL, %s, %s, 10)",
                        (feeds[0], first[1], first[2]))
            assert [r[0] for r in cur.fetchall()] == ["rust 舊文"]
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
                scalar(conn, "SELECT count(*) FROM driftread.search_feed_publications(gen_random_uuid(), 'x')")
