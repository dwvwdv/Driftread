"""run_backfills() against real PostgreSQL: the server-side cursor walk, the
batched UPDATEs and the ledger guard that keeps it a one-off."""
from __future__ import annotations

from uuid import uuid4

import backfill
from tests.test_postgres_lifecycle import connection, pg_database, scalar

MARKUP = '<p>第一段<a href="https://x.example">連結</a>。</p><p>第二段</p>'


def _seed(conn, rows):
    feed = scalar(conn, "INSERT INTO driftread.feeds(title,url) VALUES('bf',%s) RETURNING id",
                  (f"https://{uuid4().hex}.example/rss",))
    ids = []
    for summary, content in rows:
        ids.append(scalar(conn, """INSERT INTO driftread.articles(feed_id,title,url,summary,content,fetched_at)
            VALUES(%s,'t',%s,%s,%s,now()) RETURNING id""",
                          (feed, f"https://{uuid4().hex}.example/p", summary, content)))
    conn.commit()
    return ids


def _row(conn, article_id):
    with conn.cursor() as cur:
        cur.execute("SELECT summary, content FROM driftread.articles WHERE id=%s", (article_id,))
        return cur.fetchone()


def test_backfill_rewrites_in_batches_and_runs_once(pg_database, monkeypatch):
    with connection(pg_database) as conn:
        # The ledger may already hold the backfill from the fixture's own boot
        # path; this test owns the run, so start without it.
        with conn.cursor() as cur:
            cur.execute("DELETE FROM driftread._migrations WHERE filename=%s", (backfill.BACKFILL_NAME,))
        conn.commit()
        markup = _seed(conn, [(MARKUP, None)] * 3)
        kept, plain = _seed(conn, [("<p>blurb</p>", "<p>real body</p>"), ("already plain", None)])

    # Smaller than the row count, so the mid-walk flush runs as well as the final one.
    monkeypatch.setattr(backfill, "BATCH_SIZE", 2)
    monkeypatch.setenv("DATABASE_URL", pg_database)
    backfill.run_backfills()

    with connection(pg_database) as conn:
        for article_id in markup:
            assert _row(conn, article_id) == ("第一段連結。 第二段", MARKUP)
        assert _row(conn, kept) == ("blurb", "<p>real body</p>")
        assert _row(conn, plain) == ("already plain", None)
        assert scalar(conn, "SELECT count(*) FROM driftread._migrations WHERE filename=%s",
                      (backfill.BACKFILL_NAME,)) == 1
        # Markup written after the run is left alone on the next boot.
        with conn.cursor() as cur:
            cur.execute("UPDATE driftread.articles SET summary=%s WHERE id=%s", (MARKUP, plain))
        conn.commit()

    backfill.run_backfills()
    with connection(pg_database) as conn:
        assert _row(conn, plain)[0] == MARKUP


def test_backfill_without_database_url_is_a_no_op(monkeypatch, caplog):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    backfill.run_backfills()
    assert "skipping data backfill" in caplog.text
