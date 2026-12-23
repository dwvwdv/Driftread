import { Feed } from '../models';

export type SubscriptionHealthKind = 'stopped' | 'failing' | 'quiet';

export interface SubscriptionHealth {
  kind: SubscriptionHealthKind;
  /** Short badge text. */
  label: string;
  /** One sentence for the card, saying what it means for the reader. */
  detail: string;
}

/** Outcomes the refresher records when the latest fetch did not succeed
 * (backend/services/feed_refresh.py). */
const FAILED_OUTCOMES = new Set([
  'fetch_failed',
  'fetch_timeout',
  'http_error',
  'parse_failed',
  'ingest_failed',
]);

/** A source that fetched fine but has nothing to show. */
const EMPTY_OUTCOMES = new Set(['empty_feed', 'no_usable_entries']);

/** What the site's own answer says, when the latest failure was an HTTP
 * status: the part a reader can act on (find the new address, or give up). */
function httpReason(status: number | undefined): string {
  if (status === 404 || status === 410) return `網站回應這個 feed 網址已不存在（${status}）。`;
  if (status === 401 || status === 403) return `網站拒絕讓 Driftread 抓取（${status}）。`;
  if (status === 429) return '網站暫時限制抓取次數（429）。';
  if (status !== undefined && status >= 500) return `網站伺服器出錯（${status}）。`;
  return '';
}

/** The part of a failure worth telling the reader; '' when the record says
 * nothing more specific than "it failed". */
function failureReason(outcome: string, status: number | undefined): string {
  if (outcome === 'http_error') return httpReason(status);
  if (outcome === 'parse_failed') return '網站回應的內容已經不是 feed，可能改了網址或改版。';
  if (outcome === 'fetch_timeout') return '網站一直沒有在時限內回應。';
  return '';
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** One failed fetch is usually a hiccup; only a failure that has lasted this
 * long is worth the reader's attention. */
export const FAILING_AFTER_DAYS = 2;
/** A just-added source has no articles until its first fetch lands. */
const QUIET_GRACE_DAYS = 1;
/** Fetches fine, but its newest article is older than this: likely dormant. */
export const DORMANT_AFTER_DAYS = 90;

function age(at: string | null | undefined, now: number): number | null {
  if (!at) return null;
  const t = Date.parse(at);
  return Number.isNaN(t) ? null : now - t;
}

/**
 * Whether a subscribed source needs the reader's attention, from the fields
 * GET /me/feeds already returns. Deliberately conservative: it says nothing
 * while fetching is merely paused (for example by the storage guard), since
 * then the last recorded attempt is still a success.
 *
 * - stopped: the source is archived (10 failed fetches in a row, or by an
 *   administrator), so it gets no new articles.
 * - failing: the latest fetch failed and there has been no success for
 *   FAILING_AFTER_DAYS days (or ever).
 * - quiet: fetches succeed but no articles are stored for it.
 */
/**
 * The site to look for a new feed on, when a source is failing or has
 * stopped: its own site address, if that is a web address. Linked to
 * /discover?url=, which only prefills the box.
 */
export function replacementSearchSite(feed: Feed, health: SubscriptionHealth | null): string | null {
  if (!health || health.kind === 'quiet') return null;
  const site = feed.website_url ?? '';
  return /^https?:\/\//i.test(site) ? site : null;
}

/** The fields the judgement reads; a search result has all but archived_at. */
export type HealthInput = Pick<Feed, 'article_count' | 'created_at' | 'last_fetch_result' | 'last_ok_at' | 'latest_article_at'> &
  Partial<Pick<Feed, 'archived_at'>>;

export function subscriptionHealth(feed: HealthInput, now: number = Date.now()): SubscriptionHealth | null {
  if (feed.archived_at) {
    return {
      kind: 'stopped',
      label: '已停止更新',
      detail: '這個來源已停止抓取，不會再有新文章，可以考慮取消訂閱或改訂其他網址。',
    };
  }

  const outcome = feed.last_fetch_result?.outcome ?? null;
  if (outcome && FAILED_OUTCOMES.has(outcome)) {
    const sinceOk = age(feed.last_ok_at, now);
    if (sinceOk === null || sinceOk >= FAILING_AFTER_DAYS * DAY_MS) {
      const reason = failureReason(outcome, feed.last_fetch_result?.http_status);
      return {
        kind: 'failing',
        label: '抓取失敗',
        detail:
          (sinceOk === null
            ? '這個來源一直抓取失敗' + (reason ? '：' + reason : '，可能網址已失效。')
            : `已有 ${Math.floor(sinceOk / DAY_MS)} 天抓不到這個來源` +
              (reason ? '：' + reason : '，可能網址已失效或網站暫時無法連線。')),
      };
    }
    return null;
  }

  const sinceAdded = age(feed.created_at, now);
  const settled = sinceAdded === null || sinceAdded >= QUIET_GRACE_DAYS * DAY_MS;
  if (
    settled &&
    feed.last_ok_at &&
    (feed.article_count === 0 || (outcome !== null && EMPTY_OUTCOMES.has(outcome)))
  ) {
    return {
      kind: 'quiet',
      label: '近期沒有新文章',
      detail: '抓取正常，但最近沒有可顯示的文章，這個來源可能已不再更新。',
    };
  }
  const sinceLatest = age(feed.latest_article_at, now);
  if (sinceLatest !== null && sinceLatest >= DORMANT_AFTER_DAYS * DAY_MS) {
    return {
      kind: 'quiet',
      label: '近期沒有新文章',
      detail: `最新一篇是 ${Math.floor(sinceLatest / DAY_MS)} 天前，這個來源可能已不再更新。`,
    };
  }
  return null;
}
