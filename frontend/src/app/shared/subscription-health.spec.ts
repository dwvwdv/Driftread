import { Feed } from '../models';
import { replacementSearchSite, subscriptionHealth } from './subscription-health';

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

  it('says what the site answered when the failure was an HTTP status', () => {
    const failing = (status: number | undefined, lastOk: string | null = daysAgo(5)) =>
      subscriptionHealth(
        feed({ last_ok_at: lastOk, last_fetch_result: { outcome: 'http_error', at: daysAgo(0.1), http_status: status } }),
        NOW,
      )?.detail;
    expect(failing(404)).toBe('已有 5 天抓不到這個來源：網站回應這個 feed 網址已不存在（404）。');
    expect(failing(403, null)).toBe('這個來源一直抓取失敗：網站拒絕讓 Driftread 抓取（403）。');
    expect(failing(503)).toContain('網站伺服器出錯（503）');
    expect(failing(418)).toBe('已有 5 天抓不到這個來源，可能網址已失效或網站暫時無法連線。');
    expect(failing(undefined, null)).toBe('這個來源一直抓取失敗，可能網址已失效。');
  });

  it('says when the site answers with something that is no longer a feed, or never answers', () => {
    const failing = (outcome: string) =>
      subscriptionHealth(feed({ last_ok_at: daysAgo(3), last_fetch_result: { outcome, at: daysAgo(0.1) } }), NOW)?.detail;
    expect(failing('parse_failed')).toBe('已有 3 天抓不到這個來源：網站回應的內容已經不是 feed，可能改了網址或改版。');
    expect(failing('fetch_timeout')).toBe('已有 3 天抓不到這個來源：網站一直沒有在時限內回應。');
    expect(failing('fetch_failed')).toBe('已有 3 天抓不到這個來源，可能網址已失效或網站暫時無法連線。');
  });

  it('offers the site to look for a new feed on only for failing or stopped sources', () => {
    const stopped = feed({ archived_at: daysAgo(3), website_url: 'https://a.example/' });
    expect(replacementSearchSite(stopped, subscriptionHealth(stopped, NOW))).toBe('https://a.example/');
    const quiet = feed({ article_count: 0, website_url: 'https://a.example/' });
    expect(replacementSearchSite(quiet, subscriptionHealth(quiet, NOW))).toBeNull();
    const noSite = feed({ archived_at: daysAgo(3), website_url: 'javascript:alert(1)' });
    expect(replacementSearchSite(noSite, subscriptionHealth(noSite, NOW))).toBeNull();
    expect(replacementSearchSite(feed(), null)).toBeNull();
  });

  it('calls a source quiet when its newest article is older than three months', () => {
    expect(subscriptionHealth(feed({ latest_article_at: daysAgo(89) }), NOW)).toBeNull();
    const dormant = subscriptionHealth(feed({ latest_article_at: daysAgo(120) }), NOW);
    expect(dormant?.kind).toBe('quiet');
    expect(dormant?.detail).toBe('最新一篇是 120 天前，這個來源可能已不再更新。');
    // A failing fetch still says it is failing, not merely quiet.
    expect(
      subscriptionHealth(
        feed({ latest_article_at: daysAgo(120), last_ok_at: daysAgo(5), last_fetch_result: { outcome: 'http_error', at: daysAgo(0.1), http_status: 404 } }),
        NOW,
      )?.kind,
    ).toBe('failing');
  });
});
