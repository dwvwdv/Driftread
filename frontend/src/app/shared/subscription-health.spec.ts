import { Feed } from '../models';
import { subscriptionHealth } from './subscription-health';

const NOW = Date.parse('2026-12-11T00:00:00Z');
const daysAgo = (n: number) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString();

const feed = (overrides: Partial<Feed> = {}): Feed => ({
  id: 'a',
  title: 'A',
  url: 'https://a.example/rss',
  website_url: null,
  description: null,
  category: null,
  language: null,
  tags: [],
  article_count: 12,
  last_fetched_at: null,
  archived_at: null,
  created_at: daysAgo(30),
  updated_at: daysAgo(1),
  last_ok_at: daysAgo(0.1),
  last_fetch_result: { outcome: 'updated', at: daysAgo(0.1) },
  ...overrides,
});

describe('subscriptionHealth', () => {
  it('says nothing for a healthy source', () => {
    expect(subscriptionHealth(feed(), NOW)).toBeNull();
  });

  it('flags an archived source as stopped, before anything else', () => {
    const health = subscriptionHealth(
      feed({ archived_at: daysAgo(3), last_fetch_result: { outcome: 'http_error', at: daysAgo(3) } }),
      NOW,
    );
    expect(health?.kind).toBe('stopped');
  });

  it('ignores a single recent failure', () => {
    const health = subscriptionHealth(
      feed({ last_ok_at: daysAgo(1), last_fetch_result: { outcome: 'fetch_timeout', at: daysAgo(0.1) } }),
      NOW,
    );
    expect(health).toBeNull();
  });

  it('flags a failure that has lasted two days, with the number of days', () => {
    const health = subscriptionHealth(
      feed({ last_ok_at: daysAgo(5.5), last_fetch_result: { outcome: 'http_error', at: daysAgo(0.1) } }),
      NOW,
    );
    expect(health?.kind).toBe('failing');
    expect(health?.detail).toContain('5 天');
  });

  it('flags a source that never fetched successfully', () => {
    const health = subscriptionHealth(
      feed({ last_ok_at: null, last_fetch_result: { outcome: 'parse_failed', at: daysAgo(0.1) } }),
      NOW,
    );
    expect(health?.kind).toBe('failing');
  });

  it('does not flag a source whose fetching is merely paused', () => {
    // The storage guard pauses all fetching: the last recorded attempt stays a success.
    const health = subscriptionHealth(
      feed({ last_ok_at: daysAgo(20), last_fetch_result: { outcome: 'unchanged', at: daysAgo(20) } }),
      NOW,
    );
    expect(health).toBeNull();
  });

  it('flags a source that fetches fine but has no articles', () => {
    expect(subscriptionHealth(feed({ article_count: 0 }), NOW)?.kind).toBe('quiet');
    expect(
      subscriptionHealth(feed({ last_fetch_result: { outcome: 'empty_feed', at: daysAgo(0.1) } }), NOW)?.kind,
    ).toBe('quiet');
  });

  it('gives a just-added or never-fetched source time before calling it quiet', () => {
    expect(subscriptionHealth(feed({ article_count: 0, created_at: daysAgo(0.2) }), NOW)).toBeNull();
    expect(
      subscriptionHealth(feed({ article_count: 0, last_ok_at: null, last_fetch_result: null }), NOW),
    ).toBeNull();
  });
});
