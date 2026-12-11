"""User folders on real PostgreSQL (migration 20261211010000): replay, the
case-insensitive name key, the composite foreign key that keeps a
subscription out of another user's folder, ON DELETE SET NULL (folder_id),
and RLS for the authenticated role."""
from pathlib import Path
from uuid import uuid4

import psycopg2
import pytest

from tests.test_postgres_lifecycle import connection, pg_database, scalar

MIGRATION = Path(__file__).parents[1] / "migrations" / "20261211010000_user_folders.sql"


def _seed(conn):
    users = [uuid4(), uuid4()]
    with conn.cursor() as cur:
        for user in users:
            cur.execute("INSERT INTO auth.users VALUES(%s)", (str(user),))
    feed = scalar(conn, "INSERT INTO driftread.feeds(title,url) VALUES('f',%s) RETURNING id",
                  (f"https://{uuid4().hex}.example/rss",))
    with conn.cursor() as cur:
        for user in users:
            cur.execute("INSERT INTO driftread.user_feeds(user_id,feed_id) VALUES(%s,%s)", (str(user), feed))
    conn.commit()
    return [str(u) for u in users], feed


def _folder(conn, user, name, position=0):
    return scalar(conn, "INSERT INTO driftread.user_folders(user_id,name,position) VALUES(%s,%s,%s) RETURNING id",
                  (user, name, position))


def test_migration_replays(pg_database):
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute(MIGRATION.read_text())
            cur.execute(MIGRATION.read_text())
        conn.commit()
        assert scalar(conn, """SELECT count(*) FROM pg_constraint
            WHERE conname='user_feeds_folder_fkey'""") == 1


def test_names_are_unique_per_user_ignoring_case(pg_database):
    with connection(pg_database) as conn:
        (alice, bob), _ = _seed(conn)
    with connection(pg_database, role="service_role") as conn:
        _folder(conn, alice, "Tech")
        _folder(conn, bob, "tech")  # another user may reuse the name
        conn.commit()
        with pytest.raises(psycopg2.errors.UniqueViolation):
            _folder(conn, alice, " TECH ")
        conn.rollback()
        for bad in ("", "   ", "x" * 101):
            with pytest.raises(psycopg2.errors.CheckViolation):
                _folder(conn, alice, bad)
            conn.rollback()


def test_subscription_cannot_point_at_another_users_folder(pg_database):
    with connection(pg_database) as conn:
        (alice, bob), feed = _seed(conn)
    with connection(pg_database, role="service_role") as conn:
        bobs = _folder(conn, bob, "Bob only")
        conn.commit()
        with pytest.raises(psycopg2.errors.ForeignKeyViolation):
            with conn.cursor() as cur:
                cur.execute("UPDATE driftread.user_feeds SET folder_id=%s WHERE user_id=%s AND feed_id=%s",
                            (bobs, alice, feed))
        conn.rollback()


def test_deleting_a_folder_keeps_the_subscription_unfiled(pg_database):
    with connection(pg_database) as conn:
        (alice, _), feed = _seed(conn)
    with connection(pg_database, role="service_role") as conn:
        folder = _folder(conn, alice, "Later")
        with conn.cursor() as cur:
            cur.execute("UPDATE driftread.user_feeds SET folder_id=%s WHERE user_id=%s AND feed_id=%s",
                        (folder, alice, feed))
            cur.execute("DELETE FROM driftread.user_folders WHERE id=%s", (folder,))
        conn.commit()
        assert scalar(conn, "SELECT folder_id FROM driftread.user_feeds WHERE user_id=%s AND feed_id=%s",
                      (alice, feed)) is None
        assert scalar(conn, "SELECT count(*) FROM driftread.user_feeds WHERE user_id=%s", (alice,)) == 1


def test_deleting_the_user_removes_their_folders(pg_database):
    with connection(pg_database) as conn:
        (alice, _), _ = _seed(conn)
        _folder(conn, alice, "Gone")
        with conn.cursor() as cur:
            cur.execute("DELETE FROM auth.users WHERE id=%s", (alice,))
        conn.commit()
        assert scalar(conn, "SELECT count(*) FROM driftread.user_folders WHERE user_id=%s", (alice,)) == 0


def test_authenticated_sees_only_own_folders_and_anon_none(pg_database):
    with connection(pg_database) as conn:
        (alice, bob), _ = _seed(conn)
        _folder(conn, alice, "Mine")
        _folder(conn, bob, "Theirs")
        conn.commit()
    with connection(pg_database, role="authenticated") as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT set_config('request.jwt.claims', %s, false)",
                        (f'{{"sub":"{alice}","is_anonymous":false}}',))
        assert scalar(conn, "SELECT array_agg(name) FROM driftread.user_folders") == ["Mine"]
        with pytest.raises(psycopg2.errors.InsufficientPrivilege):
            with conn.cursor() as cur:
                cur.execute("INSERT INTO driftread.user_folders(user_id,name) VALUES(%s,'sneak')", (bob,))
        conn.rollback()
    with connection(pg_database, role="anon") as conn:
        with pytest.raises(psycopg2.errors.InsufficientPrivilege):
            scalar(conn, "SELECT count(*) FROM driftread.user_folders")
