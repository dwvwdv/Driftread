import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { ReadingStreamService } from './reading-stream';
import { AuthService } from './auth';
import { MeService } from './me';
import { ReadEvents } from './read-events';
import { MarkAllReadResult, PaginatedStream, PersonalHeatSnapshot, StreamArticle, UNFILED_FOLDER, UnreadSummary } from '../models';

const article = (id: string, overrides: Partial<StreamArticle> = {}): StreamArticle => ({
  id,
  feed_id: 'feed-1',
  feed_title: 'Feed One',
  title: `Article ${id}`,
  url: `https://example.com/${id}`,
  summary: null,
  author: null,
  published_at: '2026-08-14T10:00:00+00:00',
  fetched_at: '2026-08-14T10:00:00+00:00',
  is_read: false,
  read_at: null,
  ...overrides,
});

describe('ReadingStreamService', () => {
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  let me: {
    getUnreadCounts: () => ReturnType<MeService['getUnreadCounts']>;
    getStream: (opts: unknown) => ReturnType<MeService['getStream']>;
    getPersonalHeat: (opts: unknown) => ReturnType<MeService['getPersonalHeat']>;
    markRead: (id: string) => ReturnType<MeService['markRead']>;
    markUnread: (id: string) => ReturnType<MeService['markUnread']>;
    markAllRead: (body: unknown) => ReturnType<MeService['markAllRead']>;
  };
  let unreadSummary: UnreadSummary;
  let streamPage: PaginatedStream;
  let streamCalls: unknown[];

  function setup() {
    session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });
    unreadSummary = {
      total_unread: 2,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 2 }],
    };
    streamPage = {
      items: [article('a', { is_read: false }), article('b', { is_read: false })],
      next_cursor: null,
    };
    streamCalls = [];

    me = {
      getUnreadCounts: () => of(unreadSummary),
      getStream: (opts: unknown) => {
        streamCalls.push(opts);
        return of(streamPage);
      },
      getPersonalHeat: () => of({ ...streamPage, snapshot_at: '2026-10-09T00:00:00Z', complete: true, behind_participant_count: 0, candidate_limit: 500 }),
      markRead: () => of(undefined),
      markUnread: () => of(undefined),
      markAllRead: () => of({ marked: 0 } as MarkAllReadResult),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { session } },
        { provide: MeService, useValue: me },
      ],
    });

    return TestBed.inject(ReadingStreamService);
  }

  it('reads the unread counts again every five minutes and when the tab returns after a while', () => {
    vi.useFakeTimers();
    try {
      const svc = setup();
      let calls = 0;
      me.getUnreadCounts = () => {
        calls++;
        return of(unreadSummary);
      };
      TestBed.flushEffects();
      expect(calls).toBe(1);

      vi.advanceTimersByTime(30_000);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(calls).toBe(1); // read 30 seconds ago: still fresh

      vi.advanceTimersByTime(31_000);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(calls).toBe(2);

      vi.advanceTimersByTime(4 * 60 * 1000);
      expect(calls).toBe(2); // four minutes old: still fresh
      vi.advanceTimersByTime(2 * 60 * 1000);
      expect(calls).toBe(3); // the next minute's check after it turned five minutes old

      session.set(null);
      TestBed.flushEffects();
      vi.advanceTimersByTime(5 * 60 * 1000);
      expect(calls).toBe(3); // nobody signed in
      expect(svc.totalUnread()).toBe(0);
    } finally {
      TestBed.resetTestingModule();
      vi.useRealTimers();
    }
  });

  it('flags new arrivals only when a background refresh finds more unread, until the list reloads', () => {
    vi.useFakeTimers();
    try {
      const svc = setup();
      TestBed.flushEffects();
      svc.load({});
      expect(svc.newArrivals()).toBe(false);

      unreadSummary = { total_unread: 3, feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 3 }] };
      svc.loadCounts(); // the reader's own refresh: no banner
      expect(svc.totalUnread()).toBe(3);
      expect(svc.newArrivals()).toBe(false);

      unreadSummary = { total_unread: 5, feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 5 }] };
      vi.advanceTimersByTime(6 * 60 * 1000);
      expect(svc.totalUnread()).toBe(5);
      expect(svc.newArrivals()).toBe(true);

      svc.load({});
      expect(svc.newArrivals()).toBe(false);

      unreadSummary = { total_unread: 4, feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 4 }] };
      vi.advanceTimersByTime(6 * 60 * 1000);
      expect(svc.newArrivals()).toBe(false); // fewer: read somewhere else
    } finally {
      TestBed.resetTestingModule();
      vi.useRealTimers();
    }
  });

  it('shows reads written elsewhere on its rows and reads the counts again', () => {
    const svc = setup();
    TestBed.flushEffects();
    svc.load({});
    unreadSummary = { total_unread: 1, feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 1 }] };
    TestBed.inject(ReadEvents).announce(['b', 'not-loaded'], true);
    expect(svc.items().map((a) => a.is_read)).toEqual([false, true]);
    expect(svc.totalUnread()).toBe(1);
  });

  it('leaves a row with its own write in flight to that write', () => {
    const svc = setup();
    TestBed.flushEffects();
    svc.load({});
    const pending = new Subject<void>();
    me.markRead = () => pending;
    svc.markRead('a');
    TestBed.inject(ReadEvents).announce(['a'], false);
    expect(svc.items().find((x) => x.id === 'a')?.is_read).toBe(true);
  });

  it('loads unread counts once a user id is available', () => {
    const svc = setup();
    TestBed.flushEffects();

    expect(svc.totalUnread()).toBe(2);
    expect(svc.feedCounts()).toEqual(unreadSummary.feeds);
    expect(svc.countsLoaded()).toBe(true);
  });

  it('ignores a late timeline page after switching to heat and keeps read writes', () => {
    const svc = setup();
    TestBed.flushEffects();
    const oldPage = new Subject<PaginatedStream>();
    const hotPage = new Subject<PersonalHeatSnapshot>();
    me.getStream = () => oldPage;
    me.getPersonalHeat = () => hotPage;
    svc.load({ mode: 'timeline' });
    svc.load({ mode: 'heat' });
    hotPage.next({ items: [article('hot', { why: '符合你的閱讀偏好' })], next_cursor: null, snapshot_at: '2026-10-09T00:00:00Z', complete: false, behind_participant_count: 2, candidate_limit: 500 });
    svc.markRead('hot');
    oldPage.next({ items: [article('old')], next_cursor: 'old-cursor' });
    expect(svc.items().map(a => a.id)).toEqual(['hot']);
    expect(svc.items()[0].is_read).toBe(true);
    expect(svc.heatSnapshot()?.complete).toBe(false);
    expect(svc.hasMore()).toBe(false);
  });

  it('clears a heat snapshot when changing identity and rejects its late response', () => {
    const svc = setup();
    TestBed.flushEffects();
    const response = new Subject<PersonalHeatSnapshot>();
    me.getPersonalHeat = () => response;
    svc.load({ mode: 'heat' });
    session.set({ user: { id: 'user-2' } });
    TestBed.flushEffects();
    response.next({ items: [article('other-user')], next_cursor: null, snapshot_at: '2026-10-09T00:00:00Z', complete: true, behind_participant_count: 0, candidate_limit: 500 });
    expect(svc.items()).toEqual([]);
    expect(svc.heatSnapshot()).toBeNull();
  });

  it('resets state when the signed-in identity changes', () => {
    const svc = setup();
    TestBed.flushEffects();
    expect(svc.totalUnread()).toBe(2);

    session.set(null);
    TestBed.flushEffects();

    expect(svc.totalUnread()).toBe(0);
    expect(svc.countsLoaded()).toBe(false);
    expect(svc.items()).toEqual([]);
  });

  it('load() replaces items and captures the next cursor', () => {
    const svc = setup();
    streamPage = { items: [article('a')], next_cursor: 'cursor-1' };

    svc.load({ feedId: null, unreadOnly: false });

    expect(svc.items().map((a) => a.id)).toEqual(['a']);
    expect(svc.hasMore()).toBe(true);
  });

  it('load() discards a response from a superseded (older) filter call', () => {
    const svc = setup();
    const subjects: Subject<PaginatedStream>[] = [];
    me.getStream = (opts: unknown) => {
      streamCalls.push(opts);
      const s = new Subject<PaginatedStream>();
      subjects.push(s);
      return s;
    };

    svc.load({ feedId: 'feed-1' });
    svc.load({ feedId: 'feed-2' });

    // The newer request (feed-2) resolves first, then the older (feed-1)
    // request resolves after it — its response must be discarded, not
    // clobber the newer filter's items/cursor.
    subjects[1].next({ items: [article('b')], next_cursor: 'cursor-b' });
    subjects[1].complete();
    subjects[0].next({ items: [article('a')], next_cursor: 'cursor-a' });
    subjects[0].complete();

    expect(svc.items().map((a) => a.id)).toEqual(['b']);
    expect(svc.hasMore()).toBe(true);
  });

  it('loadMore() appends to the existing items and updates the cursor', () => {
    const svc = setup();
    streamPage = { items: [article('a')], next_cursor: 'cursor-1' };
    svc.load({});

    streamPage = { items: [article('b')], next_cursor: null };
    svc.loadMore({});

    expect(svc.items().map((a) => a.id)).toEqual(['a', 'b']);
    expect(svc.hasMore()).toBe(false);
  });

  it('continueLoaded() pages the loaded list with its own filters', () => {
    const svc = setup();
    streamPage = { items: [article('a')], next_cursor: 'cursor-1' };
    svc.load({ feedId: 'feed-9', unreadOnly: true });
    streamPage = { items: [article('b')], next_cursor: null };
    svc.continueLoaded();
    expect(svc.items().map((a) => a.id)).toEqual(['a', 'b']);
    expect(streamCalls.at(-1)).toMatchObject({ cursor: 'cursor-1', feedId: 'feed-9', unreadOnly: true });
  });

  it('loadMore() is a no-op without a next cursor', () => {
    const svc = setup();
    streamPage = { items: [article('a')], next_cursor: null };
    svc.load({});
    const callsBefore = streamCalls.length;

    svc.loadMore({});

    expect(streamCalls.length).toBe(callsBefore);
  });

  it('load() clears a loadingMore flag left stuck by a superseded loadMore', () => {
    const svc = setup();
    streamPage = { items: [article('a')], next_cursor: 'cursor-1' };
    svc.load({ feedId: 'feed-1' });

    const pendingLoadMore = new Subject<PaginatedStream>();
    me.getStream = (opts: unknown) => {
      streamCalls.push(opts);
      return pendingLoadMore;
    };
    svc.loadMore({ feedId: 'feed-1' });
    expect(svc.loadingMore()).toBe(true);

    // Filter changes while that load-more is still in flight — a fresh
    // load() should clear the stuck flag immediately, not wait for the
    // superseded response (which never gets applied at all).
    streamPage = { items: [article('b')], next_cursor: null };
    me.getStream = (opts: unknown) => {
      streamCalls.push(opts);
      return of(streamPage);
    };
    svc.load({ feedId: 'feed-2' });

    expect(svc.loadingMore()).toBe(false);

    pendingLoadMore.next({ items: [article('stale')], next_cursor: 'stale-cursor' });
    pendingLoadMore.complete();

    expect(svc.loadingMore()).toBe(false);
    expect(svc.items().map((a) => a.id)).toEqual(['b']);
  });

  it('markRead optimistically flips the row and decrements unread counts', () => {
    const svc = setup();
    TestBed.flushEffects();
    svc.load({});

    svc.markRead('a');

    expect(svc.items().find((a) => a.id === 'a')?.is_read).toBe(true);
    expect(svc.totalUnread()).toBe(1);
    expect(svc.feedCounts()[0].unread_count).toBe(1);
  });

  it('markRead rolls back on failure', () => {
    const svc = setup();
    TestBed.flushEffects();
    svc.load({});
    me.markRead = () => throwError(() => new Error('boom'));

    let errored = false;
    svc.markRead('a', () => (errored = true));

    expect(errored).toBe(true);
    expect(svc.items().find((a) => a.id === 'a')?.is_read).toBe(false);
    expect(svc.totalUnread()).toBe(2);
  });

  it('loadCounts() discards a snapshot that predates a local optimistic mutation', () => {
    const svc = setup();
    TestBed.flushEffects(); // initial automatic load resolves synchronously: totalUnread = 2
    svc.load({});
    expect(svc.totalUnread()).toBe(2);

    // A reload starts (e.g. re-entering the page) but is left in flight...
    const counts = new Subject<UnreadSummary>();
    me.getUnreadCounts = () => counts;
    svc.loadCounts();

    // ...while a markRead commits synchronously and moves totalUnread to 1.
    svc.markRead('a');
    expect(svc.totalUnread()).toBe(1);

    // The in-flight snapshot — requested before that mutation — resolves
    // after it with the pre-mutation count; applying it would silently
    // undo the optimistic decrement.
    counts.next({
      total_unread: 2,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 2 }],
    });
    counts.complete();

    expect(svc.totalUnread()).toBe(1);
    expect(svc.countsLoaded()).toBe(true);
  });

  it('loadCounts() ignores a failure from a superseded (older) request', () => {
    const svc = setup();
    const first = new Subject<UnreadSummary>();
    const second = new Subject<UnreadSummary>();
    let call = 0;
    me.getUnreadCounts = () => (++call === 1 ? first : second);

    svc.loadCounts();
    let errored = false;
    // A second loadCounts() call (e.g. a rapid reload) supersedes the first.
    svc.loadCounts(() => (errored = true));

    second.next({ total_unread: 5, feeds: [] });
    second.complete();
    expect(svc.totalUnread()).toBe(5);
    expect(svc.countsLoading()).toBe(false);

    // The superseded first request fails after the second already
    // succeeded — its error must not surface or touch loading state.
    first.error(new Error('boom'));

    expect(errored).toBe(false);
    expect(svc.totalUnread()).toBe(5);
    expect(svc.countsLoading()).toBe(false);
  });

  it('markRead ignores a second call while one is already pending', () => {
    const svc = setup();
    TestBed.flushEffects();
    svc.load({});
    const pending = new Subject<void>();
    let calls = 0;
    me.markRead = () => {
      calls++;
      return pending;
    };

    svc.markRead('a');
    svc.markRead('a');

    expect(calls).toBe(1);
  });

  it('markUnread optimistically flips the row back and restores unread counts', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = {
      items: [article('a', { is_read: true, read_at: '2026-08-14T10:00:00+00:00' })],
      next_cursor: null,
    };
    svc.load({});

    svc.markUnread('a');

    expect(svc.items()[0].is_read).toBe(false);
    expect(svc.totalUnread()).toBe(3);
  });

  it('markAllReadInView marks only currently-unread rows and sends their ids', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = {
      items: [article('a', { is_read: false }), article('b', { is_read: true })],
      next_cursor: null,
    };
    svc.load({});

    let sentBody: unknown;
    me.markAllRead = (body: unknown) => {
      sentBody = body;
      return of({ marked: 1 });
    };

    let marked = -1;
    svc.markAllReadInView((n) => (marked = n));

    expect(sentBody).toEqual({ article_ids: ['a'] });
    expect(marked).toBe(1);
    expect(svc.items().every((a) => a.is_read)).toBe(true);
    expect(svc.totalUnread()).toBe(1); // one unread row (a) cleared out of 2
  });

  it('markIdsRead sends only the given unread, loaded ids', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = {
      items: [article('a'), article('b'), article('c', { is_read: true })],
      next_cursor: null,
    };
    svc.load({});
    const bodies: unknown[] = [];
    me.markAllRead = (body: unknown) => {
      bodies.push(body);
      return of({ marked: 1 });
    };

    svc.markIdsRead(['b', 'c', 'not-loaded']);

    expect(bodies).toEqual([{ article_ids: ['b'] }]);
    expect(svc.items().map((a) => a.is_read)).toEqual([false, true, true]);
  });

  it('markAllReadInView is a no-op when nothing is unread', () => {
    const svc = setup();
    streamPage = { items: [article('a', { is_read: true })], next_cursor: null };
    svc.load({});
    let calls = 0;
    me.markAllRead = () => {
      calls++;
      return of({ marked: 0 });
    };

    let marked = -1;
    svc.markAllReadInView((n) => (marked = n));

    expect(calls).toBe(0);
    expect(marked).toBe(0);
  });

  it('markAllReadInView rolls back the optimistic update on failure', () => {
    const svc = setup();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});
    me.markAllRead = () => throwError(() => new Error('boom'));

    let errored = false;
    svc.markAllReadInView(undefined, () => (errored = true));

    expect(errored).toBe(true);
    expect(svc.items()[0].is_read).toBe(false);
  });

  it('markAllReadInView batches ids in view past the backend cap into multiple requests', () => {
    const svc = setup();
    const items = Array.from({ length: 620 }, (_, i) =>
      article(`a${i}`, { is_read: false, feed_id: 'feed-1' }),
    );
    streamPage = { items, next_cursor: null };
    svc.load({});

    const sentBodies: { article_ids: string[] }[] = [];
    me.markAllRead = (body: unknown) => {
      const b = body as { article_ids: string[] };
      sentBodies.push(b);
      return of({ marked: b.article_ids.length });
    };

    let marked = -1;
    svc.markAllReadInView((n) => (marked = n));

    expect(sentBodies.length).toBe(2);
    expect(sentBodies[0].article_ids.length).toBe(500);
    expect(sentBodies[1].article_ids.length).toBe(120);
    expect(marked).toBe(620);
    expect(svc.items().every((a) => a.is_read)).toBe(true);
  });

  it('markAllReadInView reconciles a partially failed batch instead of reverting the whole set', () => {
    const svc = setup();
    const items = Array.from({ length: 620 }, (_, i) =>
      article(`a${i}`, { is_read: false, feed_id: 'feed-1' }),
    );
    streamPage = { items, next_cursor: null };
    svc.load({});

    // The first (500-id) batch commits server-side; the second (120-id)
    // batch fails — the two aren't atomic as a set.
    let call = 0;
    me.markAllRead = (body: unknown) => {
      const b = body as { article_ids: string[] };
      call++;
      return call === 1
        ? of({ marked: b.article_ids.length })
        : throwError(() => new Error('boom'));
    };

    let marked = -1;
    let errored = false;
    svc.markAllReadInView(
      (n) => (marked = n),
      () => (errored = true),
    );

    expect(errored).toBe(true);
    expect(marked).toBe(500);
    // First 500 (the succeeded batch) stay read; the last 120 (the failed
    // batch) are reverted back to unread rather than left showing as read
    // client-side while the server never actually recorded them.
    expect(items.slice(0, 500).every((a) => svc.items().find((x) => x.id === a.id)?.is_read)).toBe(
      true,
    );
    expect(items.slice(500).every((a) => !svc.items().find((x) => x.id === a.id)?.is_read)).toBe(
      true,
    );
  });

  it("markAllReadInView keeps a succeeded batch's count decrement when a sibling batch's rollback recomputes", () => {
    const svc = setup();
    unreadSummary = {
      total_unread: 1000,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 1000 }],
    };
    TestBed.flushEffects(); // establishes a baseline (asOf > -1) — required for the bug to surface
    const items = Array.from({ length: 620 }, (_, i) =>
      article(`a${i}`, { is_read: false, feed_id: 'feed-1' }),
    );
    streamPage = { items, next_cursor: null };
    svc.load({});

    // The first (500-id) batch succeeds; the second (120-id) batch fails.
    let call = 0;
    me.markAllRead = (body: unknown) => {
      const b = body as { article_ids: string[] };
      call++;
      return call === 1
        ? of({ marked: b.article_ids.length })
        : throwError(() => new Error('boom'));
    };

    svc.markAllReadInView();

    // The failed batch's rollback nets back to 0 (1000 - 0), but the
    // succeeded batch's -500 must still show — confirming it *before* the
    // rollback's recompute is what makes that so; confirming it after (the
    // old order) left the successful batch's delta looking indistinguishable
    // from "already reflected in the baseline" during that recompute, and
    // it was silently dropped for good since confirming alone never
    // triggers a recompute of its own.
    expect(svc.totalUnread()).toBe(500);
  });

  it('markAllReadInView ignores its outcome after the signed-in identity changes', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    const pending = new Subject<MarkAllReadResult>();
    me.markAllRead = () => pending;

    let called = false;
    svc.markAllReadInView(
      () => (called = true),
      () => (called = true),
    );

    // The reader signs out while the request is still in flight — the
    // identity effect resets items/counts for the new (signed-out) state.
    session.set(null);
    TestBed.flushEffects();
    expect(svc.items()).toEqual([]);

    // A late failure for the old user's request must not resurrect the old
    // user's items or touch the counts of the new (signed-out) session.
    pending.error(new Error('boom'));

    expect(called).toBe(false);
    expect(svc.items()).toEqual([]);
    expect(svc.totalUnread()).toBe(0);
  });

  it('markAllReadInScope sends the given feed id and refreshes counts on success', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    let sentBody: unknown;
    me.markAllRead = (body: unknown) => {
      sentBody = body;
      return of({ marked: 5 });
    };
    unreadSummary = { total_unread: 0, feeds: [] };

    let marked = -1;
    svc.markAllReadInScope('feed-1', (n) => (marked = n));

    expect(sentBody).toEqual({ feed_id: 'feed-1' });
    expect(marked).toBe(5);
    // Locally-visible row in that feed flips to read immediately...
    expect(svc.items()[0].is_read).toBe(true);
    // ...and the authoritative counts come from the follow-up refresh.
    expect(svc.totalUnread()).toBe(0);
  });

  it('markAllReadInScope surfaces a failure of its post-write counts refresh', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    me.markAllRead = () => of({ marked: 5 });
    me.getUnreadCounts = () => throwError(() => new Error('boom'));

    let marked = -1;
    let errored = false;
    svc.markAllReadInScope(
      'feed-1',
      (n) => (marked = n),
      () => (errored = true),
    );

    // The write itself succeeded — the row still flips and onSuccess still
    // fires — but the refresh failure is also surfaced rather than leaving
    // the stale counts silently wrong.
    expect(marked).toBe(5);
    expect(svc.items()[0].is_read).toBe(true);
    expect(errored).toBe(true);
  });

  it('markAllReadInScope with a folder only flips loaded rows from that folder', () => {
    const svc = setup();
    TestBed.flushEffects();
    unreadSummary = {
      total_unread: 2,
      feeds: [
        { feed_id: 'feed-1', feed_title: 'One', unread_count: 1, folder_id: 'folder-a' },
        { feed_id: 'feed-2', feed_title: 'Two', unread_count: 1, folder_id: null },
      ],
    };
    svc.loadCounts();
    streamPage = {
      items: [article('a', { is_read: false }), article('b', { is_read: false, feed_id: 'feed-2' })],
      next_cursor: null,
    };
    svc.load({});

    const bodies: unknown[] = [];
    me.markAllRead = (body: unknown) => {
      bodies.push(body);
      return of({ marked: 1 });
    };

    svc.markAllReadInScope({ folder: 'folder-a' });
    expect(bodies.at(-1)).toEqual({ folder_id: 'folder-a' });
    expect(svc.items().map((a) => a.is_read)).toEqual([true, false]);

    svc.markAllReadInScope({ folder: UNFILED_FOLDER });
    expect(bodies.at(-1)).toEqual({ unfiled: true });
    expect(svc.items().map((a) => a.is_read)).toEqual([true, true]);
  });

  it('markAllReadInScope with a cutoff flips only loaded rows at or before it', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = {
      items: [
        article('new', { timeline_at: '2026-08-15T09:00:00Z' }),
        article('cut', { timeline_at: '2026-08-14T10:00:00Z' }),
        // No timeline_at from an older backend: falls back to published_at.
        article('old', { published_at: '2026-08-13T10:00:00+00:00' }),
      ],
      next_cursor: null,
    };
    svc.load({});
    let sentBody: unknown;
    me.markAllRead = (body: unknown) => {
      sentBody = body;
      return of({ marked: 2 });
    };

    svc.markAllReadInScope({ feedId: 'feed-1', before: '2026-08-14T10:00:00.000Z' });

    expect(sentBody).toEqual({ feed_id: 'feed-1', before: '2026-08-14T10:00:00.000Z' });
    expect(svc.items().map((a) => [a.id, a.is_read])).toEqual([
      ['new', false],
      ['cut', true],
      ['old', true],
    ]);
  });

  it('markAllReadInScope with no feed id sends an unscoped ("everything") request', () => {
    const svc = setup();
    let sentBody: unknown;
    me.markAllRead = (body: unknown) => {
      sentBody = body;
      return of({ marked: 9 });
    };

    svc.markAllReadInScope(null);

    expect(sentBody).toEqual({});
  });

  it('markAllReadInScope ignores its outcome after the signed-in identity changes', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    const pending = new Subject<MarkAllReadResult>();
    me.markAllRead = () => pending;

    let called = false;
    svc.markAllReadInScope(
      'feed-1',
      () => (called = true),
      () => (called = true),
    );

    session.set(null);
    TestBed.flushEffects();

    pending.next({ marked: 3 });
    pending.complete();

    expect(called).toBe(false);
    expect(svc.items()).toEqual([]);
  });

  it('markRead/markUnread rollback callbacks ignore a late failure after the identity changes', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    const pending = new Subject<void>();
    me.markRead = () => pending;

    let errored = false;
    svc.markRead('a', () => (errored = true));

    session.set(null);
    TestBed.flushEffects();
    expect(svc.items()).toEqual([]);

    pending.error(new Error('boom'));

    expect(errored).toBe(false);
    expect(svc.items()).toEqual([]);
    expect(svc.totalUnread()).toBe(0);
  });

  it('loadCounts() still applies its real baseline even if a markRead commits before the first response ever returns', () => {
    const svc = setup();
    const counts = new Subject<UnreadSummary>();
    me.getUnreadCounts = () => counts; // the automatic page-entry fetch below never resolves yet
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    // Commits before the first loadCounts() has ever resolved — there is no
    // baseline yet, so the optimistic decrement clamps at 0.
    svc.markRead('a');
    expect(svc.totalUnread()).toBe(0);

    // The real baseline lands afterwards. It must still be applied — not
    // discarded outright — with the already-committed markRead delta
    // reapplied on top, rather than leaving totalUnread stuck at the
    // clamped guess forever.
    counts.next({
      total_unread: 2,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 2 }],
    });
    counts.complete();

    expect(svc.countsLoaded()).toBe(true);
    expect(svc.totalUnread()).toBe(1);
  });

  it("loadCounts() keeps a still-pending write's count delta even if its own ticket predates the GET", () => {
    const svc = setup();
    TestBed.flushEffects(); // baseline total = 2
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    const pendingMarkRead = new Subject<void>();
    me.markRead = () => pendingMarkRead;
    svc.markRead('a'); // optimistic -1, still unconfirmed
    expect(svc.totalUnread()).toBe(1);

    // Issued *after* the optimistic delta above, but its response reflects
    // server state from before that write actually landed — the delta's own
    // commit ticket predates this GET's, but the write itself is still
    // pending, so there's no way to know the snapshot already reflects it.
    const counts = new Subject<UnreadSummary>();
    me.getUnreadCounts = () => counts;
    svc.loadCounts();
    counts.next({
      total_unread: 2,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 2 }],
    });
    counts.complete();

    expect(svc.totalUnread()).toBe(1);

    // Confirming the write afterwards must not perturb the (already
    // correct) total.
    pendingMarkRead.next();
    pendingMarkRead.complete();
    expect(svc.totalUnread()).toBe(1);
  });

  it('loadCounts() ignores a failure superseded by a newer request that has not resolved yet', () => {
    const svc = setup();
    const first = new Subject<UnreadSummary>();
    const second = new Subject<UnreadSummary>();
    let call = 0;
    me.getUnreadCounts = () => (++call === 1 ? first : second);

    svc.loadCounts();
    let errored = false;
    svc.loadCounts(() => (errored = true)); // supersedes the first at issuance

    // The older request fails first, before the newer one has settled at
    // all — it must not surface as a failure, nor flip off loading while
    // the newer attempt is still outstanding.
    first.error(new Error('boom'));

    expect(errored).toBe(false);
    expect(svc.countsLoading()).toBe(true);

    second.next({ total_unread: 5, feeds: [] });
    second.complete();

    expect(svc.totalUnread()).toBe(5);
    expect(svc.countsLoading()).toBe(false);
  });

  it('loadCounts() discards a stale success even when the newer request that superseded it failed', () => {
    const svc = setup();
    const first = new Subject<UnreadSummary>();
    const second = new Subject<UnreadSummary>();
    let call = 0;
    me.getUnreadCounts = () => (++call === 1 ? first : second);

    svc.loadCounts(); // e.g. some earlier, still in-flight refresh
    let errored = false;
    // e.g. markAllReadInScope's post-write refresh, issued after the above
    svc.loadCounts(() => (errored = true));

    // The newer request — the one that should be authoritative — fails
    // first. It never advances the baseline.
    second.error(new Error('boom'));
    expect(errored).toBe(true);
    expect(svc.countsLoading()).toBe(false);

    // The older, now-superseded request resolves afterwards with a stale
    // (pre-write) snapshot. It must not be accepted just because no newer
    // *baseline* happens to exist yet — it was superseded at issuance,
    // regardless of how the request that superseded it turned out.
    first.next({ total_unread: 99, feeds: [] });
    first.complete();

    expect(svc.totalUnread()).toBe(0);
    expect(svc.countsLoaded()).toBe(false);
  });

  it('keeps a sequential write on the same article distinct from an earlier already-confirmed one', () => {
    const svc = setup();
    unreadSummary = {
      total_unread: 0,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 0 }],
    };
    TestBed.flushEffects(); // baseline: total = 0
    streamPage = {
      items: [article('a', { is_read: true, read_at: '2026-08-14T10:00:00+00:00' })],
      next_cursor: null,
    };
    svc.load({});

    // markUnread succeeds and confirms (me.markUnread resolves synchronously).
    svc.markUnread('a');
    expect(svc.totalUnread()).toBe(1);

    // A loadCounts() is issued next, still in flight...
    const counts = new Subject<UnreadSummary>();
    me.getUnreadCounts = () => counts;
    svc.loadCounts();

    // ...and before it resolves, markRead starts on the *same* article.
    const pendingMarkRead = new Subject<void>();
    me.markRead = () => pendingMarkRead;
    svc.markRead('a');
    expect(svc.totalUnread()).toBe(0); // read again — net contribution back to 0

    // The GET resolves reflecting the already-committed markUnread (1) but
    // not the still-pending markRead. The older confirmed +1 must not have
    // been merged away by the newer pending -1 — each needs to be judged on
    // its own terms against this baseline.
    counts.next({
      total_unread: 1,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 1 }],
    });
    counts.complete();
    expect(svc.totalUnread()).toBe(0);

    // markRead finally succeeds — the total must still be correct.
    pendingMarkRead.next();
    pendingMarkRead.complete();
    expect(svc.totalUnread()).toBe(0);
  });

  it('load() keeps the optimistic read state for an article with its own write still pending', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    const pendingMarkRead = new Subject<void>();
    me.markRead = () => pendingMarkRead;
    svc.markRead('a');
    expect(svc.items()[0].is_read).toBe(true); // optimistic

    // A reload's GET resolves with the pre-write (unread) snapshot while
    // the markRead above is still in flight.
    const reload = new Subject<PaginatedStream>();
    me.getStream = () => reload;
    svc.load({});
    reload.next({ items: [article('a', { is_read: false })], next_cursor: null });
    reload.complete();

    expect(svc.items()[0].is_read).toBe(true);
  });

  it('load() preserves fresh metadata for an article with a pending read toggle', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = {
      items: [article('a', { is_read: false, title: 'Old Title' })],
      next_cursor: null,
    };
    svc.load({});

    const pendingMarkRead = new Subject<void>();
    me.markRead = () => pendingMarkRead;
    svc.markRead('a');

    // A reload brings back updated metadata for the same article (e.g. the
    // feed refresh worker re-fetched and the title changed) while the
    // markRead above is still in flight.
    const reload = new Subject<PaginatedStream>();
    me.getStream = () => reload;
    svc.load({});
    reload.next({
      items: [article('a', { is_read: false, title: 'New Title' })],
      next_cursor: null,
    });
    reload.complete();

    // The optimistic read state must still win (write still pending)...
    expect(svc.items()[0].is_read).toBe(true);
    // ...but only that field should come from the cached copy — the fresh
    // title must not be silently reverted along with it.
    expect(svc.items()[0].title).toBe('New Title');
  });

  it('load() reflects an optimistic write that starts after the GET was issued but before it resolves', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    // The GET below is issued while 'a' is still unread...
    const reload = new Subject<PaginatedStream>();
    me.getStream = () => reload;
    svc.load({});

    // ...and only afterwards does markRead start, optimistically patching
    // the row — reconciling against a `previous` snapshot captured back
    // when the GET was issued would still show the pre-write state here.
    const pendingMarkRead = new Subject<void>();
    me.markRead = () => pendingMarkRead;
    svc.markRead('a');
    expect(svc.items()[0].is_read).toBe(true);

    reload.next({ items: [article('a', { is_read: false })], next_cursor: null });
    reload.complete();

    expect(svc.items()[0].is_read).toBe(true);
  });

  it('load() applies a confirmed write over a GET snapshot issued before it committed', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    const reload = new Subject<PaginatedStream>();
    me.getStream = () => reload; // this GET is issued before the markRead below commits
    svc.load({});

    svc.markRead('a'); // me.markRead resolves synchronously (see setup()), confirming immediately

    reload.next({ items: [article('a', { is_read: false })], next_cursor: null });
    reload.complete();

    expect(svc.items()[0].is_read).toBe(true);
  });

  it('markAllReadInView excludes an article with its own pending markUnread', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = {
      items: [
        article('a', { is_read: true, read_at: '2026-08-14T10:00:00+00:00' }),
        article('b', { is_read: false }),
      ],
      next_cursor: null,
    };
    svc.load({});

    const pendingMarkUnread = new Subject<void>();
    me.markUnread = () => pendingMarkUnread;
    svc.markUnread('a'); // still pending; 'a' is now optimistically unread

    let sentBody: unknown;
    me.markAllRead = (body: unknown) => {
      sentBody = body;
      return of({ marked: 1 });
    };
    let marked = -1;
    svc.markAllReadInView((n) => (marked = n));

    // 'a' just went optimistically unread as part of its own in-flight
    // markUnread — the batch must not immediately re-mark it read out from
    // under that write.
    expect(sentBody).toEqual({ article_ids: ['b'] });
    expect(marked).toBe(1);
  });

  it('markRead is a no-op for an article a batch markAllReadInView currently has pending', () => {
    const svc = setup();
    TestBed.flushEffects();
    streamPage = { items: [article('a', { is_read: false })], next_cursor: null };
    svc.load({});

    const pendingBatch = new Subject<MarkAllReadResult>();
    me.markAllRead = () => pendingBatch;
    svc.markAllReadInView();
    expect(svc.isPending('a')).toBe(true);

    let calls = 0;
    me.markRead = () => {
      calls++;
      return of(undefined);
    };
    svc.markRead('a');

    expect(calls).toBe(0);
  });

  it('loadCounts() supersedes an older still-in-flight loadCounts() call', () => {
    const svc = setup();
    const first = new Subject<UnreadSummary>();
    const second = new Subject<UnreadSummary>();
    let call = 0;
    me.getUnreadCounts = () => (++call === 1 ? first : second);

    svc.loadCounts(); // e.g. the automatic page-entry fetch
    svc.loadCounts(); // e.g. markAllReadInScope's post-write authoritative refresh

    // The newer request resolves first with the authoritative post-write
    // count, then the older, pre-write request resolves after it — it must
    // not overwrite the authoritative refresh.
    second.next({ total_unread: 1, feeds: [] });
    second.complete();
    first.next({ total_unread: 9, feeds: [] });
    first.complete();

    expect(svc.totalUnread()).toBe(1);
  });
});
