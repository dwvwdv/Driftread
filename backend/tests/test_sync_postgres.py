"""Snapshot-digest sync cursors, owner RLS writes and rights revocation."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from uuid import uuid4

import psycopg2
import pytest

from tests.test_postgres_lifecycle import pg_database, connection, scalar, seed_article, assert_blocked


def snapshot(conn, owner, since=None, pending=()):
    return scalar(conn, 'SELECT driftread.personal_sync_snapshot(%s,%s,%s::uuid[])',
                  (str(owner), since, [str(x) for x in pending]))


def subscribed(conn):
    feed, article, _, owner = seed_article(conn)
    with conn.cursor() as cur:
        cur.execute('INSERT INTO driftread.user_feeds(user_id,feed_id) VALUES(%s,%s)', (owner,feed))
    conn.commit()
    return feed, article, owner


def test_owner_rls_writes_change_only_the_owner_digest(pg_database):
    with connection(pg_database) as setup, connection(pg_database,'service_role') as reader:
        _, article, owner = subscribed(setup)
        other = scalar(setup,'INSERT INTO auth.users VALUES(%s) RETURNING id',(str(uuid4()),))
        with setup.cursor() as cur:
            cur.execute((Path(__file__).parent/'sql'/'test_sync_permissions.sql').read_text())
        setup.commit()
        mine, theirs = snapshot(reader,owner)['digest'], snapshot(reader,other)['digest']
        reader.commit()
        with connection(pg_database,'authenticated') as caller:
            with caller.cursor() as cur:
                cur.execute("SELECT set_config('request.jwt.claims',%s,false)", (json.dumps({'sub':str(owner),'is_anonymous':False}),))
                cur.execute('INSERT INTO driftread.user_article_reads(user_id,article_id) VALUES(%s,%s)', (owner,article))
                cur.execute("INSERT INTO driftread.user_bookmarks(user_id,article_id,bookmark_type) VALUES(%s,%s,'favorite')", (owner,article))
            caller.commit()
        after = snapshot(reader,owner,mine)
        assert after['changed'] is True and after['digest'] != mine
        row = next(r for r in after['items'] if r['id']==str(article))
        assert row['is_read'] is True and row['bookmark_types'] == ['favorite']
        unaffected = snapshot(reader,other,theirs)
        assert unaffected['changed'] is False and unaffected['items'] is None


def test_digest_never_skips_a_commit_and_rollback_keeps_it(pg_database):
    with connection(pg_database) as writer, connection(pg_database,'service_role') as reader:
        _, article, owner = subscribed(writer)
        initial = snapshot(reader,owner)['digest']; reader.commit()
        with writer.cursor() as cur:
            cur.execute("UPDATE driftread.articles SET title='committed title' WHERE id=%s",(article,))
        # Writers take no global lock: the reader sees the last committed state
        # at once, and the cursor compares content rather than a sequence, so
        # this later commit is still reported to a client holding `initial`.
        assert snapshot(reader,owner,initial)['changed'] is False
        reader.commit()
        writer.commit()
        result = snapshot(reader,owner,initial)
        reader.commit()
        assert result['changed'] is True and result['digest'] != initial
        assert next(r for r in result['items'] if r['id']==str(article))['title']=='committed title'
        assert all('content' not in r and 'search_vector' not in r for r in result['items'])
        with writer.cursor() as cur:
            cur.execute("UPDATE driftread.articles SET title='rolled back' WHERE id=%s",(article,))
        writer.rollback()
        unchanged=snapshot(reader,owner,result['digest'])
        assert unchanged['digest']==result['digest'] and unchanged['changed'] is False


@pytest.mark.parametrize('revocation',['private','signal_only','unsubscribe','mute','delete','rights'])
def test_revocation_replaces_snapshot_and_rechecks_pending_permission(pg_database,revocation):
    with connection(pg_database) as writer, connection(pg_database,'service_role') as reader:
        feed, article, owner=subscribed(writer)
        before=snapshot(reader,owner,pending=[article]); reader.commit()
        assert str(article) in before['authorized_article_ids']
        with writer.cursor() as cur:
            if revocation in {'private','signal_only'}:
                cur.execute('UPDATE driftread.feeds SET participation_mode=%s WHERE id=%s',(revocation,feed))
            elif revocation=='unsubscribe':
                cur.execute('DELETE FROM driftread.user_feeds WHERE user_id=%s AND feed_id=%s',(owner,feed))
            elif revocation=='mute':
                cur.execute('UPDATE driftread.user_feeds SET muted_at=now() WHERE user_id=%s AND feed_id=%s',(owner,feed))
            elif revocation=='rights':
                cur.execute("UPDATE driftread.feeds SET fulltext_policy='summary_only' WHERE id=%s",(feed,))
            else:
                cur.execute('DELETE FROM driftread.articles WHERE id=%s',(article,))
        writer.commit()
        after=snapshot(reader,owner,before['digest'],[article])
        assert after['changed'] is True
        if revocation=='rights':
            row=next(r for r in after['items'] if r['id']==str(article))
            assert row['fulltext_allowed'] is False and 'content' not in row
        else:
            assert str(article) not in after['authorized_article_ids']
            assert not any(r['id']==str(article) for r in after['items'])


def test_search_is_owner_scoped_and_unknown_cursor_resends_bounded_cache(pg_database):
    with connection(pg_database) as setup, connection(pg_database,'service_role') as reader:
        feed, article, owner=subscribed(setup)
        other=scalar(setup,'INSERT INTO auth.users VALUES(%s) RETURNING id',(str(uuid4()),))
        with setup.cursor() as cur:
            cur.execute("UPDATE driftread.articles SET title='syncneedle' WHERE id=%s",(article,))
        setup.commit()
        assert scalar(reader,'SELECT count(*) FROM driftread.personal_publication_search(%s,%s,1000)',(owner,'syncneedle'))==1
        assert scalar(reader,'SELECT count(*) FROM driftread.personal_publication_search(%s,%s,1000)',(other,'syncneedle'))==0
        reader.commit()
        # A digest the server never produced (old client, other cache) resends
        # the whole bounded recent cache.
        result=snapshot(reader,owner,'0'*32)
        assert result['changed'] is True and result['reset'] is False
        assert result['cache_limit']==100 and 1<=len(result['items'])<=100
        assert snapshot(reader,owner)['reset'] is True


def test_personal_search_candidates_preserve_rights_and_replay(pg_database):
    root = Path(__file__).parent.parent
    with connection(pg_database) as conn:
        with conn.cursor() as cur:
            for _ in range(2):
                cur.execute((root / 'migrations/20261009000700_incremental_sync.sql').read_text())
                cur.execute((root / 'migrations/20261210000300_lean_pipeline.sql').read_text())
                cur.execute((Path(__file__).parent / 'sql/test_personal_search_candidates.sql').read_text())


def test_personal_search_selective_query_uses_gin_before_projection(pg_database):
    with connection(pg_database) as conn:
        feed, _, owner = subscribed(conn)
        with conn.cursor() as cur:
            cur.execute("UPDATE driftread.feeds SET fulltext_policy='summary_only' WHERE id=%s", (feed,))
            cur.execute("""INSERT INTO driftread.articles(feed_id,title,url,summary,content)
                SELECT %s,'history', 'https://search-plan.invalid/'||n,
                  CASE WHEN n=1 THEN 'selectiveneedle' ELSE 'ordinary history' END,
                  'bodyonly '||repeat('cached article text ',100)
                FROM generate_series(1,5000) n""", (feed,))
            cur.execute('ANALYZE driftread.articles; ANALYZE driftread.feeds; ANALYZE driftread.user_feeds')
            # SET search_path prevents SQL-function inlining. Explain the actual
            # catalog body with bound RPC arguments, not a hand-copied query.
            cur.execute("SELECT prosrc FROM pg_proc WHERE oid='driftread.personal_publication_search(uuid,text,int)'::regprocedure")
            body = cur.fetchone()[0]
            for name, placeholder in [('p_user_id', '%(owner)s::uuid'), ('p_query', '%(query)s::text'), ('p_limit', '%(limit)s::int')]:
                body = body.replace(name, placeholder)
            cur.execute('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + body,
                        {'owner': owner, 'query': 'selectiveneedle', 'limit': 20})
            plan = cur.fetchone()[0][0]['Plan']

        def nodes(node):
            yield node
            for child in node.get('Plans', []):
                yield from nodes(child)

        gin = [node for node in nodes(plan) if node.get('Index Name') == 'articles_search_vector_idx']
        # Candidates (and possibly the projection filter) probe the GIN; every
        # probe stays selective instead of scanning the 5,000-row history.
        assert gin, json.dumps(plan)
        assert all(node['Actual Rows'] == 1 and node['Actual Loops'] == 1 for node in gin), json.dumps(plan)
        candidates = [node for node in nodes(plan) if node.get('Subplan Name') == 'CTE candidates']
        assert len(candidates) == 1 and candidates[0]['Actual Rows'] == 1
        assert plan['Actual Rows'] == 1
        assert scalar(conn, 'SELECT count(*) FROM driftread.personal_publication_search(%s,%s)',
                      (owner, 'selectiveneedle')) == 1
