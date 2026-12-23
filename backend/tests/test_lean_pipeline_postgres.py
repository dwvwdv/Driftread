"""Real-SQL contract of migrations/20261210000300_lean_pipeline.sql."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import psycopg2
import pytest
from psycopg2.extras import Json

from services.link_harvest import normalize_host
from tests.test_postgres_lifecycle import connection, pg_database, scalar


def _feed(conn, url=None):
    return str(scalar(conn, "INSERT INTO driftread.feeds(title,url) VALUES('lean',%s) RETURNING id",
                      (url or f'https://{uuid4().hex}.example/rss',)))


def _rows(prefix, n, digest='a'):
    return [{'url': f'{prefix}/{i}', 'title': f't{i}', 'content_hash': digest * 64} for i in range(n)]


def _count(conn, fid):
    return scalar(conn, '''SELECT ARRAY[f.article_count,(SELECT count(*)::int FROM driftread.articles a WHERE a.feed_id=f.id)]
                           FROM driftread.feeds f WHERE f.id=%s''', (fid,))


def test_ingest_reports_inserted_rows_and_triggers_keep_the_count_exact(pg_database):
    with connection(pg_database, 'service_role') as conn:
        conn.autocommit = True
        fid = _feed(conn)
        first = scalar(conn, 'SELECT driftread.ingest_feed_items(%s,%s)', (fid, Json(_rows('https://l.example', 3))))
        assert first == {'touched': 3, 'inserted': 3, 'article_count': 3}
        rows = _rows('https://l.example', 4)
        rows[0]['title'] = 'edited'
        second = scalar(conn, 'SELECT driftread.ingest_feed_items(%s,%s)', (fid, Json(rows)))
        assert second == {'touched': 2, 'inserted': 1, 'article_count': 4}
        assert scalar(conn, 'SELECT driftread.ingest_article_batch(%s,%s)', (fid, Json(rows))) == 0
        scalar(conn, "DELETE FROM driftread.articles WHERE feed_id=%s AND url LIKE %s RETURNING 1",
               (fid, 'https://l.example/1'))
        assert _count(conn, fid) == [3, 3]
        with pytest.raises(psycopg2.errors.RaiseException):
            scalar(conn, 'SELECT driftread.ingest_feed_items(%s,%s)', (str(uuid4()), Json(rows)))
        # Deleting the source cascades its articles without tripping the trigger.
        scalar(conn, 'DELETE FROM driftread.feeds WHERE id=%s RETURNING id', (fid,))


def test_concurrent_batches_for_one_source_never_lose_a_count(pg_database):
    with connection(pg_database) as conn:
        fid = _feed(conn)
        conn.commit()
    ready = Barrier(4)

    def ingest(worker):
        with connection(pg_database, 'service_role') as conn:
            ready.wait(timeout=5)
            # Overlapping URL sets: some rows race on the same unique key.
            rows = _rows('https://race.example', 20)[worker * 5:worker * 5 + 10]
            result = scalar(conn, 'SELECT driftread.ingest_feed_items(%s,%s)', (fid, Json(rows)))
            conn.commit()
            return result['inserted']

    with ThreadPoolExecutor(max_workers=4) as pool:
        inserted = sum(pool.map(ingest, range(4)))
    with connection(pg_database) as conn:
        assert _count(conn, fid) == [inserted, inserted]
        assert inserted == 20  # the four overlapping slices cover urls 0..19 once
        scalar(conn, 'DELETE FROM driftread.feeds WHERE id=%s RETURNING id', (fid,))
        conn.commit()


def test_finish_refresh_is_monotonic_and_only_writes_known_columns(pg_database):
    with connection(pg_database, 'service_role') as conn:
        fid = _feed(conn)
        scalar(conn, "SELECT driftread.begin_feed_refresh(%s,'2026-12-10T10:00Z',%s) IS NULL",
               (fid, Json({'outcome': 'in_progress'})))
        scalar(conn, "SELECT driftread.finish_feed_refresh(%s,'2026-12-10T10:05Z',true,%s) IS NULL",
               (fid, Json({'etag': 'v1', 'last_items_fingerprint': 'fp', 'language': None})))
        # A slower, older attempt finishing later cannot move the clocks back.
        scalar(conn, "SELECT driftread.finish_feed_refresh(%s,'2026-12-10T09:00Z',true,%s) IS NULL",
               (fid, Json({'consecutive_failures': 0})))
        with conn.cursor() as cur:
            cur.execute('''SELECT last_fetch_at,last_ok_at,etag,last_items_fingerprint,last_fetch_result->>'outcome',title
                           FROM driftread.feeds WHERE id=%s''', (fid,))
            fetch, ok, etag, fingerprint, outcome, title = cur.fetchone()
        assert (fetch.isoformat(), ok.isoformat()) == ('2026-12-10T10:05:00+00:00', '2026-12-10T10:05:00+00:00')
        assert (etag, fingerprint, outcome, title) == ('v1', 'fp', 'in_progress', 'lean')
        for bad in ({'title': 'renamed'}, {'article_count': 0}, []):
            with pytest.raises(psycopg2.errors.InvalidParameterValue):
                with conn.cursor() as cur:
                    cur.execute('SAVEPOINT s')
                    try:
                        cur.execute("SELECT driftread.finish_feed_refresh(%s,now(),true,%s)", (fid, Json(bad)))
                    finally:
                        cur.execute('ROLLBACK TO SAVEPOINT s')
        conn.rollback()


@pytest.mark.parametrize('url', [
    'https://www.Example.com:8443/a?b', 'http://user:pw@Blog.Foo.org/x', 'https://sub.www.example.net/',
    'https://xn--fiq228c.com/', 'HTTPS://WWW.EXAMPLE.ORG', 'https://example.co.uk#frag',
])
def test_sql_url_host_matches_python_normalize_host(pg_database, url):
    with connection(pg_database) as conn:
        assert scalar(conn, 'SELECT driftread.url_host(%s)', (url,)) == normalize_host(url)


def test_scoped_host_lookup_and_hash_guarded_marks(pg_database):
    with connection(pg_database, 'service_role') as conn:
        host = f'{uuid4().hex}.example.org'
        fid = _feed(conn, f'https://www.{host}/feed')
        target = scalar(conn, """INSERT INTO driftread.discovery_targets(url,host,source,status)
                                 VALUES(%s,%s,'article_link','rejected') RETURNING id""",
                        (f'https://t.{host}/', f't.{host}'))
        known = scalar(conn, 'SELECT driftread.known_discovery_hosts(%s)', ([host, f't.{host}', 'nobody.example'],))
        assert known['feed_hosts'] == [host]
        assert known['targets'] == {f't.{host}': {'id': str(target), 'status': 'rejected'}}
        assert isinstance(known['pending'], int)
        with pytest.raises(psycopg2.errors.InvalidParameterValue):
            scalar(conn, 'SELECT driftread.known_discovery_hosts(%s)', ([f'h{i}' for i in range(1001)],))
        conn.rollback()
        fid = _feed(conn)
        scalar(conn, 'SELECT driftread.ingest_feed_items(%s,%s)', (fid, Json(_rows('https://m.example', 3))))
        marked = scalar(conn, 'SELECT driftread.mark_article_discovery(%s,%s,%s)', (fid,
            Json([{'url': 'https://m.example/0', 'hash': 'a' * 64},
                  {'url': 'https://m.example/1', 'hash': 'b' * 64}]),   # stale version: ignored
            Json([{'url': 'https://m.example/2', 'hash': 'a' * 64}])))
        assert marked == 2
        with conn.cursor() as cur:
            cur.execute('''SELECT url,discovery_extracted_hash IS NOT NULL,discovery_retry_at IS NOT NULL
                           FROM driftread.articles WHERE feed_id=%s ORDER BY url''', (fid,))
            assert cur.fetchall() == [('https://m.example/0', True, False), ('https://m.example/1', False, False),
                                      ('https://m.example/2', False, True)]
        conn.rollback()


def test_compaction_without_discovery_keeps_only_bookmarked_bodies(pg_database):
    with connection(pg_database) as conn:
        fid = _feed(conn)
        user = scalar(conn, 'SELECT id FROM auth.users LIMIT 1')
        ids = []
        for name in ('plain', 'read', 'kept'):
            ids.append(scalar(conn, """INSERT INTO driftread.articles(feed_id,title,url,content,content_hash,fetched_at,content_revision_at)
                VALUES(%s,%s,%s,'body',%s,now()-interval '20 days',now()-interval '20 days') RETURNING id""",
                (fid, name, f'https://c.example/{name}', 'a' * 64)))
        scalar(conn, 'INSERT INTO driftread.user_feeds(user_id,feed_id) VALUES(%s,%s) RETURNING feed_id', (user, fid))
        scalar(conn, 'INSERT INTO driftread.user_article_reads(user_id,article_id) VALUES(%s,%s) RETURNING 1', (user, ids[1]))
        scalar(conn, "INSERT INTO driftread.user_bookmarks(user_id,article_id,bookmark_type) VALUES(%s,%s,'favorite') RETURNING 1",
               (user, ids[2]))
        assert scalar(conn, 'SELECT driftread.compact_article_content(14,1000,false,true)')['compacted'] == 0
        result = scalar(conn, 'SELECT driftread.compact_article_content(14,1000,false,false)')
        assert result['compacted'] >= 2
        with conn.cursor() as cur:
            cur.execute('SELECT title,content IS NULL FROM driftread.articles WHERE feed_id=%s ORDER BY title', (fid,))
            assert cur.fetchall() == [('kept', False), ('plain', True), ('read', True)]
        conn.rollback()


@pytest.mark.parametrize('role', ['anon', 'authenticated'])
def test_new_pipeline_functions_are_service_only(pg_database, role):
    calls = [
        ("SELECT driftread.ingest_feed_items(%s,'[]')", (str(uuid4()),)),
        ("SELECT driftread.begin_feed_refresh(%s,now(),'{}')", (str(uuid4()),)),
        ("SELECT driftread.finish_feed_refresh(%s,now(),true,'{}')", (str(uuid4()),)),
        ("SELECT driftread.known_discovery_hosts(ARRAY['a.example'])", ()),
        ("SELECT driftread.mark_article_discovery(%s,'[]','[]')", (str(uuid4()),)),
        ('SELECT driftread.schema_storage_bytes()', ()),
        ("SELECT driftread.personal_sync_snapshot(%s)", (str(uuid4()),)),
    ]
    for statement, params in calls:
        with connection(pg_database, role) as conn:
            with pytest.raises(psycopg2.errors.InsufficientPrivilege):
                scalar(conn, statement, params)
    with connection(pg_database, 'service_role') as conn:
        assert scalar(conn, 'SELECT driftread.schema_storage_bytes()') > 0


def test_insert_trigger_keeps_the_newest_article_time(pg_database):
    with connection(pg_database, 'service_role') as conn:
        conn.autocommit = True
        fid = _feed(conn)
        assert scalar(conn, 'SELECT latest_article_at FROM driftread.feeds WHERE id=%s', (fid,)) is None
        rows = _rows('https://latest.example', 2)
        rows[0]['published_at'] = '2026-12-01T10:00:00Z'
        rows[1]['published_at'] = '2026-12-03T10:00:00Z'
        scalar(conn, 'SELECT driftread.ingest_feed_items(%s,%s)', (fid, Json(rows)))
        newest = scalar(conn, "SELECT latest_article_at = '2026-12-03T10:00:00Z' FROM driftread.feeds WHERE id=%s", (fid,))
        assert newest is True
        # An older article arriving later never moves it back.
        older = _rows('https://latest.example/old', 1)
        older[0]['published_at'] = '2026-11-01T10:00:00Z'
        scalar(conn, 'SELECT driftread.ingest_feed_items(%s,%s)', (fid, Json(older)))
        assert scalar(conn, "SELECT latest_article_at = '2026-12-03T10:00:00Z' FROM driftread.feeds WHERE id=%s", (fid,))
        # Deletes leave it alone, and the count stays exact.
        scalar(conn, "DELETE FROM driftread.articles WHERE feed_id=%s AND url=%s RETURNING 1", (fid, 'https://latest.example/1'))
        assert scalar(conn, "SELECT latest_article_at = '2026-12-03T10:00:00Z' FROM driftread.feeds WHERE id=%s", (fid,))
        assert _count(conn, fid) == [2, 2]
        scalar(conn, 'DELETE FROM driftread.feeds WHERE id=%s RETURNING id', (fid,))

