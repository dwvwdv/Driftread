from datetime import date
from unittest.mock import MagicMock, patch

import pytest
from defusedxml.ElementTree import fromstring
from fastapi import HTTPException

from auth import AuthUser, get_current_user
from services.consumption import daily_digest, day_bounds, rss_remix


def test_local_day_dst_and_invalid_zone():
    _, start, end = day_bounds(date(2026, 3, 8), 'America/New_York')
    assert (end - start).total_seconds() == 23 * 3600
    _, start, end = day_bounds(date(2026, 10, 9), 'Asia/Taipei')
    assert start.isoformat() == '2026-10-08T16:00:00+00:00'
    with pytest.raises(HTTPException):
        day_bounds(None, '../etc/passwd')


def test_digest_bounds_scope_excerpts_and_truncation():
    with patch('services.consumption.publications', return_value=[
        {'id':'a', 'title':'A', 'content':'private raw', 'summary':'source'}, {'id':'b'}
    ]) as read:
        db = MagicMock()
        db.table.return_value.select.return_value.eq.return_value.in_.return_value.execute.return_value = MagicMock(data=[])
        result = daily_digest(db, 'caller', date(2026, 10, 9), 'Asia/Taipei', 1)
    assert result['truncated'] is True
    assert result['summary_source'] == 'feed'
    assert 'content' not in result['items'][0]
    assert read.call_args.args[1] == 'caller'
    assert read.call_args.kwargs['exclude_backfill'] is True
    assert read.call_args.kwargs['end'].isoformat() == '2026-10-09T16:00:00+00:00'


def test_digest_marks_the_callers_read_articles():
    db = MagicMock()
    select = db.table.return_value.select.return_value
    select.eq.return_value.in_.return_value.execute.return_value = MagicMock(data=[{'article_id': 'b'}])
    with patch('services.consumption.publications', return_value=[{'id': 'a'}, {'id': 'b'}]):
        result = daily_digest(db, 'caller', date(2026, 10, 9), 'UTC')
    assert [item['is_read'] for item in result['items']] == [False, True]
    db.table.assert_called_with('user_article_reads')
    select.eq.assert_called_with('user_id', 'caller')
    select.eq.return_value.in_.assert_called_with('article_id', ['a', 'b'])


def test_empty_digest_skips_the_read_lookup():
    db = MagicMock()
    with patch('services.consumption.publications', return_value=[]):
        result = daily_digest(db, 'caller', date(2026, 10, 9), 'UTC')
    assert result['items'] == []
    db.table.assert_not_called()


def test_rss_escapes_and_never_transmits_content():
    with patch('services.consumption.publications', return_value=[
        {'id':'a','title':'A < B\x00','url':'https://example.org/?a=1&b=2',
         'summary':'<source>','content':'FORBIDDEN', 'published_at':'2026-10-08T12:00:00Z'}
    ]):
        xml = rss_remix(object(), 'owner')
    item = fromstring(xml).find('channel/item')
    assert item.findtext('title') == 'A < B'
    assert item.findtext('description') == '<source>'
    assert item.findtext('pubDate') == 'Thu, 08 Oct 2026 12:00:00 GMT'
    assert 'FORBIDDEN' not in xml


def test_rss_uses_corrected_timeline_for_future_source_date():
    with patch('services.consumption.publications', return_value=[
        {'id': 'new', 'title': 'New article', 'url': 'https://example.org/new',
         'published_at': '2030-01-01T00:00:00Z', 'timeline_at': '2026-10-09T14:00:00+02:00'},
        {'id': 'older', 'title': 'Older article', 'url': 'https://example.org/older',
         'published_at': '2026-10-08T12:00:00Z', 'timeline_at': '2026-10-08T12:00:00Z'},
    ]):
        items = fromstring(rss_remix(object(), 'owner')).findall('channel/item')
    assert [item.findtext('pubDate') for item in items] == [
        'Fri, 09 Oct 2026 12:00:00 GMT', 'Thu, 08 Oct 2026 12:00:00 GMT',
    ]
    assert [item.findtext('guid') for item in items] == [
        'urn:driftread:article:new', 'urn:driftread:article:older',
    ]


def test_rss_legacy_date_fallback_and_undated_item():
    with patch('services.consumption.publications', return_value=[
        {'id': 'legacy', 'title': 'Legacy', 'url': 'https://example.org/legacy',
         'timeline_at': None, 'published_at': '2026-10-08T12:00:00Z'},
        {'id': 'undated', 'title': 'Undated', 'url': 'https://example.org/undated'},
    ]):
        items = fromstring(rss_remix(object(), 'owner')).findall('channel/item')
    assert items[0].findtext('pubDate') == 'Thu, 08 Oct 2026 12:00:00 GMT'
    assert items[1].find('pubDate') is None


@pytest.mark.parametrize('path', ['/api/me/digest', '/api/me/rss'])
def test_private_surfaces_require_auth(client, path):
    c, db = client
    response = c.get(path)
    assert response.status_code == 401
    db.table.assert_not_called()
    db.rpc.assert_not_called()


def test_rss_auth_scope_and_cache_policy(client):
    from main import app
    c, db = client
    app.dependency_overrides[get_current_user] = lambda: AuthUser('caller')
    try:
        with patch('services.consumption.publications', return_value=[]) as read:
            result = c.get('/api/me/rss')
        assert result.status_code == 200
        assert result.headers['cache-control'] == 'private, no-store'
        assert read.call_args.args[1] == 'caller'
        assert c.get('/api/me/digest?timezone=unknown').status_code == 422
        assert c.get('/api/me/rss?limit=101').status_code == 422
    finally:
        app.dependency_overrides.pop(get_current_user, None)


def test_rss_names_the_source_and_author():
    with patch('services.consumption.publications', return_value=[
        {'id': 'a', 'title': 'With author', 'url': 'https://example.org/a', 'author': 'Ann', 'feed_title': 'Blog & Co'},
        {'id': 'b', 'title': 'No author', 'url': 'https://example.org/b', 'feed_title': '週報'},
        {'id': 'c', 'title': 'Neither', 'url': 'https://example.org/c'},
    ]):
        items = fromstring(rss_remix(object(), 'owner')).findall('channel/item')
    dc = '{http://purl.org/dc/elements/1.1/}creator'
    assert [(i.findtext('category'), i.findtext(dc)) for i in items] == [
        ('Blog & Co', 'Ann'), ('週報', '週報'), (None, None),
    ]


# ── private RSS address (docs/SECURITY.md #46) ───────────────────────────────

def _with_fake(c, fake, user='caller'):
    from database import get_client
    from main import app
    app.dependency_overrides[get_client] = lambda: fake
    if user:
        app.dependency_overrides[get_current_user] = lambda: AuthUser(user)
    else:
        app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def rss_links(client):
    from main import app
    from rate_limit import _hits
    from tests.discovery_fakes import FakeDB
    _hits.clear()
    c, _mock = client
    fake = FakeDB(user_rss_links=[])
    yield c, fake
    app.dependency_overrides.pop(get_current_user, None)
    _hits.clear()


def test_rss_link_endpoints_require_auth(client):
    c, db = client
    assert c.get('/api/me/rss/link').status_code == 401
    assert c.post('/api/me/rss/link').status_code == 401
    assert c.delete('/api/me/rss/link').status_code == 401
    db.table.assert_not_called()


def test_private_rss_address_serves_only_its_owner_and_keeps_only_a_hash(rss_links):
    c, fake = rss_links
    _with_fake(c, fake, 'owner')
    assert c.get('/api/me/rss/link').json()['exists'] is False
    made = c.post('/api/me/rss/link')
    assert made.status_code == 200
    token = made.json()['token']
    stored = fake.rows('user_rss_links')
    assert len(stored) == 1 and stored[0]['user_id'] == 'owner'
    assert token not in str(stored) and len(stored[0]['token_hash']) == 64
    assert c.get('/api/me/rss/link').json()['exists'] is True

    _with_fake(c, fake, None)  # an RSS reader: no Authorization header at all
    with patch('services.consumption.publications', return_value=[]) as read:
        feed = c.get(f'/api/rss/personal/{token}')
    assert feed.status_code == 200
    assert feed.headers['content-type'].startswith('application/rss+xml')
    assert feed.headers['x-robots-tag'] == 'noindex'
    assert read.call_args.args[1] == 'owner'
    assert fake.rows('user_rss_links')[0]['last_used_at']


def test_replacing_or_deleting_the_address_stops_the_old_one(rss_links):
    c, fake = rss_links
    _with_fake(c, fake, 'owner')
    first = c.post('/api/me/rss/link').json()['token']
    second = c.post('/api/me/rss/link').json()['token']
    assert first != second and len(fake.rows('user_rss_links')) == 1
    with patch('services.consumption.publications', return_value=[]):
        assert c.get(f'/api/rss/personal/{first}').status_code == 404
        assert c.get(f'/api/rss/personal/{second}').status_code == 200
        assert c.delete('/api/me/rss/link').status_code == 204
        assert c.get(f'/api/rss/personal/{second}').status_code == 404


@pytest.mark.parametrize('token', ['short', 'x' * 43 + '!', 'a' * 64])
def test_malformed_tokens_never_reach_the_database(client, token):
    from rate_limit import _hits
    _hits.clear()
    c, db = client
    assert c.get(f'/api/rss/personal/{token}').status_code in (404, 422)
    db.table.assert_not_called()


def test_private_rss_address_is_rate_limited(rss_links):
    c, fake = rss_links
    _with_fake(c, fake, None)
    codes = [c.get('/api/rss/personal/' + 'a' * 43).status_code for _ in range(31)]
    assert codes[:30] == [404] * 30 and codes[30] == 429
