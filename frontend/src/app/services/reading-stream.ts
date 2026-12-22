import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import { AuthService } from './auth';
import { MeService } from './me';
import { ReadEvents } from './read-events';
import { FeedUnreadCount, MarkAllReadRequest, StreamArticle, PersonalHeatSnapshot, UNFILED_FOLDER } from '../models';

/** Matches backend/models.py MarkAllReadRequest.article_ids' `max_length`
 * validation cap — "本頁全部已讀" must batch requests below this or a
 * reader who has loaded more than this many unread articles gets a 422. */
const MARK_ALL_BATCH_SIZE = 500;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** Filters the stream page currently applies — shared shape between
 * `load()`/`loadMore()` and the mark-all "explicit scope" call, so the scope
 * a reader sees on screen and the scope a mark-all request actually covers
 * can never drift apart. */
export interface StreamFilters {
  feedId?: string | null;
  /** One of the reader's folder ids, or UNFILED_FOLDER for 未分類. The
   * timeline only: personal heat has no folder scope. */
  folder?: string | null;
  unreadOnly?: boolean;
  mode?: 'timeline' | 'heat';
}

/** The server-evaluated scope of a "mark everything read" request. */
export interface StreamScope {
  feedId?: string | null;
  folder?: string | null;
  /** Only articles at or before this stream time (the server compares
   * timeline_at), i.e. this one and everything older. */
  before?: string | null;
}

/** The time the server's `before` scope compares for one article. */
export function streamTime(article: StreamArticle): number {
  return Date.parse(article.timeline_at ?? article.published_at ?? article.fetched_at);
}

/**
 * Backs the reading stream page and, for unread counts, the nav bar badge —
 * the same "single cache shared by more than one component" role
 * SubscriptionService plays for subscribe state (see that file's header
 * comment).
 *
 * Like SubscriptionService, every fetch and every write draws a ticket from
 * one shared monotonic `version` sequence (`beginFetch()` / a write's commit
 * point), so a GET and a concurrent write on the same article or the same
 * counts can be ordered against each other. Races this guards against (all
 * previously open gaps — see TODO.md "技術與可靠性優化"):
 *
 * - `load()`/`loadMore()` reconcile a fetched page, read at response time,
 *   against `_pending` (a still-in-flight markRead/markUnread wins over the
 *   stale snapshot even if the write only started *after* the GET was
 *   issued) and `_confirmedRead`/`_confirmedReadAt` (a write that committed
 *   *after* the GET started wins even once it's no longer `_pending`) —
 *   mirrors SubscriptionService's `sync()` exactly, just per-article instead
 *   of a single id set.
 * - Unread counts are a baseline (the last accepted GET) plus a ledger of
 *   per-write deltas (`_countDeltas` — one entry per outstanding write, not
 *   merged per article, so two sequential writes on the same article can't
 *   clobber each other's pending/confirmed state) not yet known to be
 *   reflected by it. A GET response is *applied*, never wholesale discarded
 *   — the previous generation-counter version discarded a stale-relative-
 *   to-a-local-write response outright, including on the very first load, so
 *   a markRead/markUnread landing before that first response ever arrives
 *   left the total stuck at whatever the clamped optimistic guess was,
 *   forever, since nothing else ever retries once `countsLoaded` flips true.
 *   A delta belonging to a still-*pending* write always survives being
 *   applied on top of a new baseline regardless of its own commit ticket —
 *   that ticket only says when the optimistic guess was made, not whether
 *   the server had processed it by the time some GET's snapshot was taken;
 *   only a *confirmed* write's delta is ever judged against a baseline's
 *   ticket. `loadCounts()` also tracks the most recently *issued* ticket
 *   separately from the last *accepted* one, so an older request's late
 *   failure can recognize it's been superseded by a newer one that simply
 *   hasn't resolved yet, rather than surfacing a spurious error or clearing
 *   `countsLoading` out from under the still-outstanding newer request.
 * - `markAllReadInView` now claims its targets through the same `_pending`
 *   set `markRead`/`markUnread` check, and vice versa — previously a batch
 *   mark-all and a per-article toggle for the same article could both
 *   apply their own optimistic count delta for what is, server-side, the
 *   same single change, double-counting it.
 */
@Injectable({ providedIn: 'root' })
export class ReadingStreamService {
  private me = inject(MeService);
  private auth = inject(AuthService);

  private _totalUnread = signal(0);
  private _feedCounts = signal<readonly FeedUnreadCount[]>([]);
  private _countsLoaded = signal(false);
  private _countsLoading = signal(false);

  private _items = signal<StreamArticle[]>([]);
  private _nextCursor = signal<string | null>(null);
  private _loading = signal(false);
  private _loadingMore = signal(false);
  private _heatSnapshot = signal<PersonalHeatSnapshot | null>(null);

  /** Article ids with an in-flight read/unread toggle — lets the row show a
   * disabled state instead of racing a double-click against itself, and
   * (since `markAllReadInView` claims the same set for its targets) keeps a
   * batch mark-all and a single-article toggle from both touching the same
   * article at once. */
  private _pending = signal<ReadonlySet<string>>(new Set());

  totalUnread = this._totalUnread.asReadonly();
  feedCounts = this._feedCounts.asReadonly();
  countsLoaded = this._countsLoaded.asReadonly();
  countsLoading = this._countsLoading.asReadonly();

  items = this._items.asReadonly();
  loading = this._loading.asReadonly();
  loadingMore = this._loadingMore.asReadonly();
  hasMore = computed(() => this._nextCursor() !== null);
  heatSnapshot = this._heatSnapshot.asReadonly();

  /** Unread count among the currently loaded page(s) — used for the "本頁
   *全部已讀" action's label/disabled state, distinct from `totalUnread`
   * (every subscribed article, including ones not yet loaded). */
  unreadInView = computed(() => this._items().filter((a) => !a.is_read).length);

  /** User id the counts/items above are currently loaded for. Signing out,
   * or switching accounts, resets everything below to an empty, not-yet-
   * loaded state rather than showing the previous account's numbers. */
  private loadedFor: string | null = null;

  /** Bumped by every `load()` call (a fresh page for possibly-new filters).
   * `load()`/`loadMore()` capture it when they fire and only apply their
   * response if it's still current — otherwise a `load()` for an older
   * filter combination that resolves after a newer one would clobber the
   * newer filter's items and cursor (same user, so the `loadedFor` guard
   * alone doesn't catch this). `loadMore()` doesn't bump it: it's
   * continuing the in-view page, not superseding it, but still gets
   * invalidated if a `load()` supersedes it first. */
  private _itemsGeneration = 0;

  /** Filters and time of the first page `items` currently starts with; null
   * while a load is in flight, after it failed, or before any load. */
  private _loadedPage: { key: string; at: number } | null = null;

  private static filterKey(filters: StreamFilters): string {
    return JSON.stringify([
      filters.feedId ?? null,
      filters.folder ?? null,
      !!filters.unreadOnly,
      filters.mode ?? 'timeline',
    ]);
  }

  /**
   * Whether `items` already holds a page for exactly these filters, loaded
   * less than `maxAgeMs` ago. The page itself is recreated each time the
   * reader comes back from an article; reusing a fresh list keeps every page
   * they had loaded (and with it the scroll position) instead of starting
   * over from the first page. Read state is current anyway: the reader marks
   * reads through this service.
   */
  hasFreshPage(filters: StreamFilters, maxAgeMs: number): boolean {
    const page = this._loadedPage;
    return (
      page !== null &&
      !this._loading() &&
      page.key === ReadingStreamService.filterKey(filters) &&
      Date.now() - page.at < maxAgeMs
    );
  }

  /** Single monotonic sequence shared by every fetch-start (`beginFetch()`)
   * and every write commit, exactly like SubscriptionService's `version` —
   * what lets a GET and a write be ordered against each other regardless of
   * which one's response/confirmation actually arrives first. */
  private version = 0;

  /** What a markRead/markUnread/markAllReadInView write actually confirmed
   * for an article, kept past the moment it leaves `_pending` — needed
   * because a `load()`/`loadMore()` GET can be *issued* before that write
   * commits but *arrive* after, in which case its snapshot must not win.
   * Cleared on every identity change. */
  private _confirmedRead = new Map<string, { is_read: boolean; read_at: string | null }>();
  private _confirmedReadAt = new Map<string, number>();

  /** Last accepted GET /me/stream/unread-counts snapshot and the ticket it
   * was issued at, plus every local count delta not yet known to be
   * reflected by it. Displayed totals are always `recomputeCounts()`'s
   * baseline-plus-outstanding-deltas, never the raw baseline or the raw
   * delta sum alone — see this class's header comment. */
  private _countsBaselineTotal = 0;
  private _countsBaselineFeeds: FeedUnreadCount[] = [];
  private _countsBaselineAsOf = -1;
  /** One entry per outstanding write's contribution to the unread counts,
   * *not* merged per article — a second write starting on an article whose
   * previous write is already confirmed (but not yet known to be reflected
   * in the current baseline) needs its own independent pending/confirmed
   * state; collapsing the two into a single net number loses whichever
   * ticket the older, already-confirmed one needs to keep being judged by
   * (see recomputeCounts()). A failed write's entry is removed outright
   * (`removeCountDelta`) rather than netted against by pushing the reverse
   * delta, for the same reason. */
  private _countDeltas: {
    articleId: string;
    feedId: string;
    amount: number;
    pending: boolean;
    confirmedAt: number;
  }[] = [];
  /** Ticket of the most recently *issued* loadCounts() call, updated the
   * moment it's issued — not the moment (if any) it resolves. Lets an older
   * request's late failure recognize it's been superseded by a newer one
   * that simply hasn't resolved yet, distinct from `_countsBaselineAsOf`
   * (only moves once a response is actually accepted). */
  private _countsLatestIssuedAsOf = -1;

  /**
   * The stream's keyboard selection (j/k), kept here rather than on the page
   * so it survives opening an article and coming back. The article reader
   * moves it to whatever article the reader went on to, so returning lands
   * on the last one read instead of starting j from the top again.
   */
  readonly selectedId = signal<string | null>(null);

  constructor() {
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (this.loadedFor === userId) return;
      this.loadedFor = userId;
      this._itemsGeneration++;
      this._loadedPage = null;
      this._totalUnread.set(0);
      this._feedCounts.set([]);
      this._countsLoaded.set(false);
      this._items.set([]);
      this._nextCursor.set(null);
      this._heatSnapshot.set(null);
      this.selectedId.set(null);
      this._pending.set(new Set());
      this._confirmedRead.clear();
      this._confirmedReadAt.clear();
      this._countsBaselineTotal = 0;
      this._countsBaselineFeeds = [];
      this._countsBaselineAsOf = -1;
      this._countDeltas = [];
      this._countsLatestIssuedAsOf = -1;
      this._newArrivals.set(false);
      if (userId) this.loadCounts();
    });

    inject(ReadEvents).changes.subscribe((change) => this.readElsewhere(change.articleIds, change.isRead));

    // Keep the unread counts (navigation badge, 我的閱讀's tab title) from
    // going stale in a tab left open: read them again every few minutes, and
    // when the tab comes back into view after a while. Only the counts; the
    // list itself still waits for the reader's own refresh, so rows never
    // move under them.
    const doc = inject(DOCUMENT);
    // Checked every minute, so a refresh lands at most a minute after the
    // counts turn five minutes old, however recently something else read them.
    const timer = setInterval(() => this.refreshCountsIfStale(ReadingStreamService.COUNTS_REFRESH_MS), 60 * 1000);
    const onVisible = () => {
      if (doc.visibilityState === 'visible') this.refreshCountsIfStale(ReadingStreamService.COUNTS_VISIBLE_STALE_MS);
    };
    doc.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      doc.removeEventListener('visibilitychange', onVisible);
    });
  }

  private static readonly COUNTS_REFRESH_MS = 5 * 60 * 1000;
  private static readonly COUNTS_VISIBLE_STALE_MS = 60 * 1000;
  /** When the last loadCounts() was issued (Date.now()), for the refresh above. */
  private _countsIssuedAt = 0;

  private refreshCountsIfStale(maxAgeMs: number): void {
    if (!this.loadedFor || this._countsLoading()) return;
    if (Date.now() - this._countsIssuedAt < maxAgeMs) return;
    this.loadCounts(undefined, true);
  }

  /** A background count refresh found more unread articles than before:
   * new ones arrived since the list was loaded. 我的閱讀 offers a reload;
   * the list itself is never swapped under the reader. Cleared by the next
   * list load. */
  private _newArrivals = signal(false);
  readonly newArrivals = this._newArrivals.asReadonly();

  /**
   * A read or unread the server confirmed for a write made elsewhere: shown on
   * the rows the stream keeps (a row with its own write in flight keeps that
   * one), and the unread counts are read again rather than adjusted, since
   * the stream can't tell which of those articles it had counted.
   */
  private readElsewhere(articleIds: readonly string[], isRead: boolean): void {
    if (!this.loadedFor) return;
    const readAt = isRead ? new Date().toISOString() : null;
    for (const id of articleIds) {
      if (this.isPending(id)) continue;
      this.confirmReadState(id, isRead, readAt);
      this.patchItem(id, { is_read: isRead, read_at: readAt });
    }
    this.loadCounts();
  }

  isPending(articleId: string): boolean {
    return this._pending().has(articleId);
  }

  private setPending(articleId: string, pending: boolean): void {
    const next = new Set(this._pending());
    if (pending) next.add(articleId);
    else next.delete(articleId);
    this._pending.set(next);
  }

  /** Claims the next ticket in the shared fetch/write sequence — draw one
   * *before* issuing a request whose ordering later needs to be judged
   * against a write, exactly like SubscriptionService's `beginFetch()`. */
  private beginFetch(): number {
    return ++this.version;
  }

  /** Records a write's confirmed outcome and returns the ticket it
   * committed at, so callers can stamp a corresponding count-delta entry
   * (`confirmCountDelta`) with the exact same ticket — the two represent
   * the same real-world event and must be judged consistently against a
   * baseline's `asOf`. */
  private confirmReadState(articleId: string, isRead: boolean, readAt: string | null): number {
    const ticket = ++this.version;
    this._confirmedRead.set(articleId, { is_read: isRead, read_at: readAt });
    this._confirmedReadAt.set(articleId, ticket);
    return ticket;
  }

  /**
   * Reconciles a freshly fetched page against in-flight and recently
   * confirmed per-article writes, mirroring SubscriptionService.sync():
   * a `_pending` article keeps whatever `this._items()` shows for it *right
   * now* — read at reconcile time, not captured back when the GET was
   * issued, since a write can start and optimistically patch the row after
   * the GET went out but before its response lands — the write hasn't
   * settled, so there's nothing authoritative to overwrite that optimistic
   * value with yet — and a confirmed write with a ticket *after* this GET's
   * `asOf` wins over the fetched value, since the GET may predate that
   * confirmation.
   */
  private reconcileItems(incoming: StreamArticle[], asOf: number): StreamArticle[] {
    const pending = this._pending();
    const current = this._items();
    return incoming.map((item) => {
      if (pending.has(item.id)) {
        // Only the read state is actually in flux here — merge just that
        // onto the freshly fetched `item` rather than returning `prior`
        // wholesale, or a concurrent feed refresh's updates to title,
        // summary, author, etc. (`upsert_articles()` can change any of
        // those on an existing row) would get silently reverted to the
        // stale cached copy until some unrelated future reload happens to
        // land with nothing pending.
        const prior = current.find((a) => a.id === item.id);
        if (prior) return { ...item, is_read: prior.is_read, read_at: prior.read_at };
      }
      const confirmedAt = this._confirmedReadAt.get(item.id);
      if (confirmedAt !== undefined && confirmedAt > asOf) {
        const confirmed = this._confirmedRead.get(item.id);
        if (confirmed) return { ...item, is_read: confirmed.is_read, read_at: confirmed.read_at };
      }
      return item;
    });
  }

  loadCounts(onError?: (err: unknown) => void, background = false): void {
    this._countsIssuedAt = Date.now();
    const requestedFor = this.loadedFor;
    const asOf = this.beginFetch();
    this._countsLatestIssuedAsOf = asOf;
    this._countsLoading.set(true);
    this.me.getUnreadCounts().subscribe({
      next: (summary) => {
        if (this.loadedFor !== requestedFor) return;
        // Only the most recently *issued* loadCounts() may ever affect
        // state — a strictly older one is superseded outright, whatever it
        // contains, and must not apply even if the newer one has since
        // *failed*: comparing against the last *accepted* baseline instead
        // would let this stale response slip through in exactly that case
        // (a failed newer request never advances the baseline), silently
        // overwriting the badge with pre-write totals right after the
        // caller was told the refresh failed.
        if (asOf < this._countsLatestIssuedAsOf) return;
        const before = this._countsLoaded() ? this._totalUnread() : null;
        this._countsBaselineTotal = summary.total_unread;
        this._countsBaselineFeeds = summary.feeds;
        this._countsBaselineAsOf = asOf;
        // A confirmed entry at or before this GET's ticket is presumed
        // reflected in `summary` and can be dropped — see recomputeCounts()
        // for why a still-pending entry is never eligible here regardless
        // of ticket.
        this._countDeltas = this._countDeltas.filter((d) => d.pending || d.confirmedAt > asOf);
        this.recomputeCounts();
        if (background && before !== null && this._totalUnread() > before) this._newArrivals.set(true);
        this._countsLoaded.set(true);
        this._countsLoading.set(false);
      },
      error: (err: unknown) => {
        if (this.loadedFor !== requestedFor) return;
        // A strictly newer loadCounts() has since been *issued* (whether or
        // not it has resolved yet) — this failure belongs to a superseded
        // attempt and must not surface as the operation's outcome, nor flip
        // off loading while that newer attempt is still pending.
        if (asOf < this._countsLatestIssuedAsOf) return;
        this._countsLoading.set(false);
        onError?.(err);
      },
    });
  }

  /** Replaces `items` with the first page for the given filters. */
  load(filters: StreamFilters, onError?: (err: unknown) => void): void {
    const requestedFor = this.loadedFor;
    const generation = ++this._itemsGeneration;
    const asOf = this.beginFetch();
    const key = ReadingStreamService.filterKey(filters);
    this._loadedFilters = filters;
    this._loadedPage = null;
    this._newArrivals.set(false);
    this._loading.set(true);
    // A fresh load supersedes any load-more in flight for the previous
    // generation — that request's own callback will now bail out on the
    // generation check below without ever clearing this flag itself.
    this._loadingMore.set(false);
    this._heatSnapshot.set(null);
    this._nextCursor.set(null);
    const options = { feedId: filters.feedId, unreadOnly: filters.unreadOnly };
    const request =
      filters.mode === 'heat'
        ? this.me.getPersonalHeat(options)
        : this.me.getStream(filters.folder ? { ...options, folder: filters.folder } : options);
    request.subscribe({
      next: (page) => {
        if (this.loadedFor !== requestedFor || generation !== this._itemsGeneration) return;
        this._loading.set(false);
        this._items.set(this.reconcileItems(page.items, asOf));
        this._nextCursor.set(page.next_cursor);
        if (filters.mode === 'heat') this._heatSnapshot.set(page as PersonalHeatSnapshot);
        this._loadedPage = { key, at: Date.now() };
      },
      error: (err: unknown) => {
        if (this.loadedFor !== requestedFor || generation !== this._itemsGeneration) return;
        this._loading.set(false);
        onError?.(err);
      },
    });
  }

  /** Filters of the list on screen, so a page that only reads it (the article
   * reader's 上一篇／下一篇) can extend it the same way the stream page would. */
  private _loadedFilters: StreamFilters | null = null;

  /** Appends the next page of the list already loaded, with its own filters.
   * Personal heat is one snapshot with no further pages, so it never pages. */
  continueLoaded(onError?: (err: unknown) => void): void {
    const filters = this._loadedFilters;
    if (!filters || filters.mode === 'heat') return;
    this.loadMore(filters, onError);
  }

  /** Appends the next page after the current cursor. No-op if there is no
   * next page or a load-more is already in flight (guards a double
   * "load more" click / scroll-triggered double fire from issuing two
   * overlapping requests for the same page). */
  loadMore(filters: StreamFilters, onError?: (err: unknown) => void): void {
    const cursor = this._nextCursor();
    if (!cursor || this._loadingMore()) return;
    const requestedFor = this.loadedFor;
    const generation = this._itemsGeneration;
    const asOf = this.beginFetch();
    this._loadingMore.set(true);
    this.me
      .getStream({
        cursor,
        feedId: filters.feedId,
        unreadOnly: filters.unreadOnly,
        ...(filters.folder ? { folder: filters.folder } : {}),
      })
      .subscribe({
        next: (page) => {
          if (this.loadedFor !== requestedFor || generation !== this._itemsGeneration) return;
          this._loadingMore.set(false);
          const reconciled = this.reconcileItems(page.items, asOf);
          this._items.update((current) => [...current, ...reconciled]);
          this._nextCursor.set(page.next_cursor);
        },
        error: (err: unknown) => {
          if (this.loadedFor !== requestedFor || generation !== this._itemsGeneration) return;
          this._loadingMore.set(false);
          onError?.(err);
        },
      });
  }

  private patchItem(articleId: string, patch: Partial<StreamArticle>): StreamArticle | null {
    let patched: StreamArticle | null = null;
    this._items.update((items) =>
      items.map((a) => {
        if (a.id !== articleId) return a;
        patched = { ...a, ...patch };
        return patched;
      }),
    );
    return patched;
  }

  /** Recomputes the displayed totals from the last accepted baseline plus
   * every outstanding `_countDeltas` entry not already accounted for in it.
   * A still-*pending* entry is *always* included — its write hasn't
   * settled, so no baseline (whenever it was taken) can be trusted to
   * already reflect it. A *confirmed* entry is only included if that
   * confirmation happened *after* the current baseline was taken
   * (`confirmedAt > _countsBaselineAsOf`) — otherwise the baseline is
   * presumed to already include it (loadCounts() also garbage-collects
   * those once confirmed, so in steady state this only ever matters for the
   * brief window right after a baseline lands). Entries are judged
   * independently rather than merged per article — an article can carry
   * both an older, already-confirmed entry not yet known to be reflected in
   * the baseline *and* a newer pending one at once (mark read, then mark
   * unread again before the count refresh catches up), and each needs its
   * own pending/confirmed state to be judged correctly; merging them into a
   * single net number loses whichever ticket the older one needs. Entries
   * for a feed absent from the baseline (shouldn't happen in practice — an
   * entry always originates from an article already in `_feedCounts`) are
   * simply dropped, same as the old code's `.map()` silently no-oping on an
   * unmatched `feed_id`.
   *
   * A still-pending entry being unconditionally included (never judged
   * against a baseline's ticket) is a deliberate choice, not an oversight:
   * the write's own optimistic-apply ticket only says when the *client*
   * guessed, never when the server actually processed it, so comparing it
   * to a baseline's `asOf` can't be made sound in either direction.
   * Excluding it below some baseline ticket reintroduces the bug this
   * class's ticketing was built to fix (a write that hasn't actually landed
   * yet gets silently dropped the moment *any* later baseline is accepted,
   * undercounting reads until an unrelated refresh happens to fix it).
   * Always including it instead trades that for the mirror case — a GET
   * that happens to reflect this exact write already, landing while it's
   * still pending client-side, briefly double-counts it — which is
   * narrower in practice (a write's own response is very rarely slower
   * than a second request issued after it) and self-corrects the same way,
   * on the next full GET. Resolving both directions at once would need the
   * API to expose something the two operations could be soundly ordered by
   * (e.g. a per-row version/`updated_at`), which isn't part of the current
   * contract — see TODO.md. */
  private recomputeCounts(): void {
    const perFeed = new Map(this._countsBaselineFeeds.map((f) => [f.feed_id, { ...f }]));
    let total = this._countsBaselineTotal;
    for (const d of this._countDeltas) {
      if (!d.pending && d.confirmedAt <= this._countsBaselineAsOf) continue;
      total += d.amount;
      const entry = perFeed.get(d.feedId);
      if (entry) entry.unread_count += d.amount;
    }
    this._totalUnread.set(Math.max(0, total));
    this._feedCounts.set(
      [...perFeed.values()].map((f) => ({ ...f, unread_count: Math.max(0, f.unread_count) })),
    );
  }

  /** Starts tracking a new write's (still-unsettled) contribution to the
   * unread counts, without recomputing the displayed totals — for a caller
   * about to push several of these at once (`markAllReadInView`'s targets)
   * and recompute exactly once afterward, since `recomputeCounts()` is
   * O(outstanding entries) and calling it once per push would make
   * preparing an n-article batch O(n²) before a single HTTP request is even
   * issued. `commitCountDelta()` is the single-write convenience that also
   * recomputes immediately. */
  private pushCountDelta(
    articleId: string,
    feedId: string,
    amount: number,
  ): (typeof this._countDeltas)[number] {
    const entry = { articleId, feedId, amount, pending: true, confirmedAt: 0 };
    this._countDeltas.push(entry);
    return entry;
  }

  /** Starts tracking a new write's (still-unsettled) contribution to the
   * unread counts and recomputes immediately. Returns the entry so the
   * caller can later transition it via `confirmCountDelta` (write
   * succeeded) or `removeCountDelta`/`removeCountDeltas` (write failed —
   * undoing the optimistic guess outright, rather than netting a reverse
   * delta against it, keeps this symmetric with every other entry always
   * representing one real write attempt). */
  private commitCountDelta(
    articleId: string,
    feedId: string,
    amount: number,
  ): (typeof this._countDeltas)[number] {
    const entry = this.pushCountDelta(articleId, feedId, amount);
    this.recomputeCounts();
    return entry;
  }

  /** Marks a delta entry as confirmed at `ticket` — pass the same ticket
   * `confirmReadState()` just returned for the same write, since they
   * represent one event. Deliberately does not itself recompute: a
   * newly-confirmed entry's ticket is always fresher than any existing
   * baseline, so it stays included either way (via the pending branch just
   * before, or the confirmed-newer-than-baseline branch just after) —
   * nothing about the displayed totals actually changes at the moment of
   * confirmation. */
  private confirmCountDelta(entry: (typeof this._countDeltas)[number], ticket: number): void {
    entry.pending = false;
    entry.confirmedAt = ticket;
  }

  /** Discards a delta entry outright and recomputes — the write it
   * represented failed, so there is nothing to keep tracking. */
  private removeCountDelta(entry: (typeof this._countDeltas)[number]): void {
    this.removeCountDeltas([entry]);
  }

  /** Batch counterpart of `removeCountDelta` — discards several entries and
   * recomputes exactly once, for the same O(n²)-avoidance reason as
   * `pushCountDelta`. */
  private removeCountDeltas(entries: (typeof this._countDeltas)[number][]): void {
    if (!entries.length) return;
    const toRemove = new Set(entries);
    this._countDeltas = this._countDeltas.filter((d) => !toRemove.has(d));
    this.recomputeCounts();
  }

  /** Optimistic single-article mark read: flips the row and the unread
   * counters immediately, rolls both back if the request fails. A no-op if
   * the article isn't in the currently loaded page (nothing to flip) or a
   * toggle for it — or a batch mark-all covering it — is already in
   * flight. */
  markRead(articleId: string, onError?: (err: unknown) => void): void {
    if (this.isPending(articleId)) return;
    const current = this._items().find((a) => a.id === articleId);
    if (!current || current.is_read) return;

    const requestedFor = this.loadedFor;
    this.setPending(articleId, true);
    const readAt = new Date().toISOString();
    this.patchItem(articleId, { is_read: true, read_at: readAt });
    const delta = this.commitCountDelta(articleId, current.feed_id, -1);

    this.me.markRead(articleId).subscribe({
      next: () => {
        if (this.loadedFor !== requestedFor) return;
        this.setPending(articleId, false);
        this.confirmCountDelta(delta, this.confirmReadState(articleId, true, readAt));
      },
      error: (err: unknown) => {
        if (this.loadedFor !== requestedFor) return;
        this.setPending(articleId, false);
        this.patchItem(articleId, { is_read: false, read_at: null });
        this.removeCountDelta(delta);
        onError?.(err);
      },
    });
  }

  /** The unmark counterpart of markRead — see there. */
  markUnread(articleId: string, onError?: (err: unknown) => void): void {
    if (this.isPending(articleId)) return;
    const current = this._items().find((a) => a.id === articleId);
    if (!current || !current.is_read) return;

    const requestedFor = this.loadedFor;
    this.setPending(articleId, true);
    this.patchItem(articleId, { is_read: false, read_at: null });
    const delta = this.commitCountDelta(articleId, current.feed_id, 1);

    this.me.markUnread(articleId).subscribe({
      next: () => {
        if (this.loadedFor !== requestedFor) return;
        this.setPending(articleId, false);
        this.confirmCountDelta(delta, this.confirmReadState(articleId, false, null));
      },
      error: (err: unknown) => {
        if (this.loadedFor !== requestedFor) return;
        this.setPending(articleId, false);
        this.patchItem(articleId, { is_read: true, read_at: current.read_at });
        this.removeCountDelta(delta);
        onError?.(err);
      },
    });
  }

  /**
   * Marks every currently-unread, not-already-claimed article among the
   * ones already loaded on screen as read (TODO.md "目前頁面全部標已讀") —
   * sends the explicit id list of unread rows in view, not a filter, so
   * what gets marked read is exactly what the reader can see right now.
   * An article with its own markRead/markUnread (or another mark-all) still
   * in flight is left for that write to settle rather than claimed here too
   * — claiming it here as well would apply two independent optimistic
   * count deltas for what is, server-side, the same single change.
   */
  markAllReadInView(onSuccess?: (marked: number) => void, onError?: (err: unknown) => void): void {
    this.markIdsRead(this._items().map((a) => a.id), onSuccess, onError);
  }

  /**
   * markAllReadInView() narrowed to the given loaded articles: the rows
   * 「捲過自動已讀」 collected as the reader scrolled past them, sent as one
   * batch. Ids that aren't loaded, are already read, or have a write in
   * flight are skipped, the same as there.
   */
  markIdsRead(
    articleIds: readonly string[],
    onSuccess?: (marked: number) => void,
    onError?: (err: unknown) => void,
  ): void {
    const wanted = new Set(articleIds);
    const targets = this._items().filter((a) => wanted.has(a.id) && !a.is_read && !this.isPending(a.id));
    if (!targets.length) {
      onSuccess?.(0);
      return;
    }
    const requestedFor = this.loadedFor;
    const now = new Date().toISOString();
    const targetIds = new Set(targets.map((a) => a.id));
    this._pending.update((p) => new Set([...p, ...targetIds]));
    this._items.update((items) =>
      items.map((a) => (targetIds.has(a.id) ? { ...a, is_read: true, read_at: now } : a)),
    );
    // `pushCountDelta()` + one `recomputeCounts()` after the loop, rather
    // than `commitCountDelta()` per target — the latter would make this
    // O(n²) in the number of targets (recomputeCounts() is O(outstanding
    // entries), and it would run once per target added) before any HTTP
    // request is even issued.
    const deltas = new Map(targets.map((a) => [a.id, this.pushCountDelta(a.id, a.feed_id, -1)]));
    this.recomputeCounts();

    // Batches aren't atomic as a set — one can commit while a later one
    // fails — so each batch's outcome is tracked independently instead of
    // blindly reverting every target on any single failure, which would
    // otherwise show server-confirmed reads as unread again.
    const batches = chunk(targets, MARK_ALL_BATCH_SIZE);
    forkJoin(
      batches.map((batch) =>
        this.me.markAllRead({ article_ids: batch.map((a) => a.id) }).pipe(
          map((result) => ({ ok: true as const, batch, marked: result.marked })),
          catchError((err: unknown) => of({ ok: false as const, batch, err })),
        ),
      ),
    ).subscribe((outcomes) => {
      if (this.loadedFor !== requestedFor) return;
      this._pending.update((p) => {
        const next = new Set(p);
        for (const id of targetIds) next.delete(id);
        return next;
      });
      const failed = outcomes.filter((o) => !o.ok);
      const marked = outcomes.filter((o) => o.ok).reduce((sum, o) => sum + o.marked, 0);
      // Each delta entry's own `pending` flag (not the `_pending` set just
      // cleared above) is what recomputeCounts() judges it by, so
      // confirming the successful batches and rolling back the failed ones
      // can happen in either order without a recompute from one ever
      // mistaking the other's not-yet-settled entries for already having
      // landed — see confirmCountDelta()/recomputeCounts().
      for (const o of outcomes) {
        if (!o.ok) continue;
        for (const a of o.batch) {
          const delta = deltas.get(a.id);
          if (delta) this.confirmCountDelta(delta, this.confirmReadState(a.id, true, now));
        }
      }
      if (failed.length) {
        const failedIds = new Set(failed.flatMap((o) => o.batch.map((a) => a.id)));
        this._items.update((items) =>
          items.map((a) => (failedIds.has(a.id) ? { ...a, is_read: false, read_at: null } : a)),
        );
        const toRemove = failed
          .flatMap((o) => o.batch.map((a) => deltas.get(a.id)))
          .filter((d): d is (typeof this._countDeltas)[number] => d !== undefined);
        this.removeCountDeltas(toRemove);
        onError?.(failed[0].err);
      }
      if (marked > 0 || !failed.length) onSuccess?.(marked);
    });
  }

  /**
   * Marks every article in an explicit *server-evaluated* scope as read
   * (TODO.md "明確範圍的全部標已讀") — optionally narrowed to one feed, not
   * limited to whatever happens to be loaded on screen. Not optimistic (the
   * scope can cover articles this page has never fetched, so there's no
   * local state to flip in advance); on success it locally marks any
   * already-loaded row the scope covers — skipping one with its own write
   * still in flight, same reasoning as markAllReadInView — and refreshes
   * the unread counts from the server, which is authoritative either way.
   */
  markAllReadInScope(
    scope: string | null | StreamScope,
    onSuccess?: (marked: number) => void,
    onError?: (err: unknown) => void,
  ): void {
    const { feedId = null, folder = null, before = null } =
      typeof scope === 'object' && scope !== null ? scope : { feedId: scope };
    const body: MarkAllReadRequest = {};
    if (feedId) body.feed_id = feedId;
    if (before) body.before = before;
    const cutoff = before ? Date.parse(before) : null;
    if (folder === UNFILED_FOLDER) body.unfiled = true;
    else if (folder) body.folder_id = folder;
    // Which folder each loaded row's source sits in, from the same counts
    // the folder picker sums — so only rows the server scope covered flip.
    const folderOf = new Map(this._countsBaselineFeeds.map((f) => [f.feed_id, f.folder_id ?? null]));
    const inFolder = (feed: string) =>
      !folder || (folder === UNFILED_FOLDER ? folderOf.get(feed) == null : folderOf.get(feed) === folder);
    const requestedFor = this.loadedFor;
    this.me.markAllRead(body).subscribe({
      next: (result) => {
        if (this.loadedFor !== requestedFor) return;
        const now = new Date().toISOString();
        const affected: string[] = [];
        this._items.update((items) =>
          items.map((a) => {
            if (
              a.is_read ||
              (feedId && a.feed_id !== feedId) ||
              !inFolder(a.feed_id) ||
              (cutoff !== null && streamTime(a) > cutoff) ||
              this.isPending(a.id)
            ) {
              return a;
            }
            affected.push(a.id);
            return { ...a, is_read: true, read_at: now };
          }),
        );
        for (const id of affected) this.confirmReadState(id, true, now);
        // The mark-all write itself already succeeded — surface a refresh
        // failure through the same onError channel so stale counts don't
        // linger silently, without implying the write itself failed.
        this.loadCounts(onError);
        onSuccess?.(result.marked);
      },
      error: (err: unknown) => {
        if (this.loadedFor !== requestedFor) return;
        onError?.(err);
      },
    });
  }
}
