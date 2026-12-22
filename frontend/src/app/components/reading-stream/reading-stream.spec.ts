import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, Observable, Subject, throwError } from 'rxjs';
import { of } from 'rxjs';
import { ReadingStream } from './reading-stream';
import { AuthService } from '../../services/auth';
import { ReadingProgressService } from '../../services/reading-progress';
import { MeService } from '../../services/me';
import { ReadingStreamService } from '../../services/reading-stream';
import { Overlay } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { Component } from '@angular/core';
import { ConfirmService } from '../../ui/confirm/confirm';
import { ToastService } from '../../ui/toast/toast';
import { PaginatedStream, StreamArticle, UNFILED_FOLDER, UnreadSummary, UserFolder } from '../../models';

let lookupFn: (ids: string[]) => Observable<{ favorite: string[]; read_later: string[] }> = () =>
  of({ favorite: [], read_later: [] });
beforeEach(() => {
  lookupFn = () => of({ favorite: [], read_later: [] });
});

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

describe('ReadingStream', () => {
  let streamPage: PaginatedStream;
  let confirmCalls: number;
  let markAllCalls: unknown[];
  let getStreamCalls: { feedId?: string | null; folder?: string | null; unreadOnly?: boolean }[];
  let folders: UserFolder[];
  let listFoldersCalls: number;
  let heatCalls: { feedId?: string | null; unreadOnly?: boolean }[];

  function setup(summaryOverride?: UnreadSummary, folderList: UserFolder[] = []) {
    folders = folderList;
    streamPage = { items: [article('a'), article('b', { is_read: true })], next_cursor: null };
    confirmCalls = 0;
    markAllCalls = [];
    getStreamCalls = [];
    heatCalls = [];
    listFoldersCalls = 0;

    const unreadSummary: UnreadSummary = {
      total_unread: 1,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 1 }],
    };
    if (summaryOverride) Object.assign(unreadSummary, summaryOverride);

    const me = {
      listFolders: () => {
        listFoldersCalls++;
        return of(folders);
      },
      getStream: (opts: { feedId?: string | null; folder?: string | null; unreadOnly?: boolean }) => {
        getStreamCalls.push(opts);
        return of(streamPage);
      },
      getPersonalHeat: (opts: { feedId?: string | null; unreadOnly?: boolean }) => {
        heatCalls.push(opts);
        return of({ items: [article('hot', { why: '符合你的偏好' })], next_cursor: null, snapshot_at: '2026-10-09T00:00:00Z', complete: false, behind_participant_count: 1, candidate_limit: 500 });
      },
      bookmarkLookup: (ids: string[]) => lookupFn(ids),
      getUnreadCounts: () => of(unreadSummary),
      markRead: () => of(undefined),
      markUnread: () => of(undefined),
      markAllRead: (body: unknown) => {
        markAllCalls.push(body);
        return of({ marked: 1 });
      },
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReadingStream],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: MeService, useValue: me },
        {
          provide: ConfirmService,
          useValue: {
            ask: () => {
              confirmCalls++;
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(ReadingStream);
    fixture.detectChanges();
    // Same root injector as the component's own `inject(ReadingStreamService)`
    // — this is the real, un-mocked service (only MeService/AuthService below
    // it are faked), so assertions here observe exactly what the page does.
    const stream = TestBed.inject(ReadingStreamService);
    return { page: fixture.componentInstance, stream };
  }

  it('loads the stream and unread counts once signed in', () => {
    const { stream } = setup();

    expect(stream.items().map((a) => a.id)).toEqual(['a', 'b']);
    expect(stream.totalUnread()).toBe(1);
  });

  it('puts the unread count in the tab title and drops it at zero', () => {
    const { page } = setup();
    const title = TestBed.inject(Title);
    TestBed.flushEffects();
    expect(title.getTitle()).toBe('(1) 我的閱讀 — 漂流閱讀 Driftread');

    page.toggleRead(page.visibleItems()[0]);
    TestBed.flushEffects();
    expect(title.getTitle()).toBe('我的閱讀 — 漂流閱讀 Driftread');
  });

  it('offers a reload when new articles arrived in the background', () => {
    const { stream } = setup();
    const fixture = TestBed.createComponent(ReadingStream);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.new-arrivals')).toBeNull();
    (stream as unknown as { _newArrivals: { set(v: boolean): void } })._newArrivals.set(true);
    fixture.detectChanges();
    const banner = root.querySelector('.new-arrivals');
    expect(banner?.textContent).toContain('有新文章進來');
    getStreamCalls = [];
    (banner?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(getStreamCalls.length).toBe(1);
    expect(root.querySelector('.new-arrivals')).toBeNull();
  });

  it('links each row\'s source name to the source page', () => {
    setup();
    const fixture = TestBed.createComponent(ReadingStream);
    fixture.detectChanges();
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('ob-list-row a.feed');
    expect(link.textContent).toBe('Feed One');
    expect(link.getAttribute('href')).toBe('/feeds/feed-1');
  });

  it('hideRead filters already-read rows out of the rendered list', () => {
    const { page } = setup();
    expect(page.visibleItems().map((a) => a.id)).toEqual(['a', 'b']);

    page.hideRead.set(true);

    expect(page.visibleItems().map((a) => a.id)).toEqual(['a']);
  });

  describe('捲過自動已讀', () => {
    afterEach(() => localStorage.removeItem('driftread.stream.autoReadOnScroll'));

    it('is off by default, so scrolling past marks nothing', () => {
      vi.useFakeTimers();
      try {
        const { page } = setup();
        page.onScrolledPast(page.visibleItems()[0]);
        vi.advanceTimersByTime(2000);
        expect(markAllCalls).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('batches rows scrolled past into one request and remembers the choice', () => {
      vi.useFakeTimers();
      try {
        const { page, stream } = setup();
        page.onAutoRead(true);
        expect(localStorage.getItem('driftread.stream.autoReadOnScroll')).toBe('1');
        const [a, b] = page.visibleItems();
        page.onScrolledPast(a);
        page.onScrolledPast(b); // already read: skipped
        expect(markAllCalls).toEqual([]);
        vi.advanceTimersByTime(1000);
        expect(markAllCalls).toEqual([{ article_ids: ['a'] }]);
        expect(stream.items().find((x) => x.id === 'a')?.is_read).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does nothing while 隱藏已讀 is on, and turning it off drops the queue', () => {
      vi.useFakeTimers();
      try {
        const { page } = setup();
        page.onAutoRead(true);
        page.hideRead.set(true);
        page.onScrolledPast(page.visibleItems()[0]);
        page.hideRead.set(false);
        page.onScrolledPast(page.visibleItems()[0]);
        page.onAutoRead(false);
        vi.advanceTimersByTime(2000);
        expect(markAllCalls).toEqual([]);
        expect(localStorage.getItem('driftread.stream.autoReadOnScroll')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('sends what was queued when the page is left before the delay', () => {
      const { page } = setup();
      page.onAutoRead(true);
      page.onScrolledPast(page.visibleItems()[0]);
      TestBed.resetTestingModule();
      expect(markAllCalls).toEqual([{ article_ids: ['a'] }]);
    });
  });

  it('switches to personal heat while retaining the selected feed and unread scope', () => {
    const { page, stream } = setup();
    page.onFeedFilter('feed-1');
    page.onUnreadOnly(true);
    page.onMode('heat');
    expect(heatCalls.at(-1)).toEqual({ feedId: 'feed-1', unreadOnly: true });
    expect(stream.items()[0].why).toBe('符合你的偏好');
    expect(stream.heatSnapshot()?.complete).toBe(false);
    page.onMode('timeline');
    expect(stream.heatSnapshot()).toBeNull();
  });

  it('toggleRead marks an unread article read, and a read one back to unread', () => {
    const { page, stream } = setup();

    page.toggleRead(stream.items()[0]); // 'a', currently unread
    expect(stream.items()[0].is_read).toBe(true);

    page.toggleRead(stream.items()[0]);
    expect(stream.items()[0].is_read).toBe(false);
  });

  it('onFeedFilter reloads the stream scoped to the chosen feed', () => {
    const { page } = setup();
    getStreamCalls = [];

    page.onFeedFilter('feed-1');

    expect(page.feedId()).toBe('feed-1');
    expect(getStreamCalls.at(-1)?.feedId).toBe('feed-1');
  });

  it('markScopeRead asks for confirmation before marking the whole stream read', async () => {
    const { page } = setup();

    await page.markScopeRead();

    expect(confirmCalls).toBe(1);
    expect(markAllCalls).toEqual([{}]);
  });

  it('markScopeRead scopes to the active feed filter when one is set', async () => {
    const { page } = setup();
    page.feedId.set('feed-1');

    await page.markScopeRead();

    expect(markAllCalls).toEqual([{ feed_id: 'feed-1' }]);
  });

  it('clearFilters resets feed, unread-only and hide-read state', () => {
    const { page } = setup();
    page.feedId.set('feed-1');
    page.unreadOnly.set(true);
    page.hideRead.set(true);

    page.clearFilters();

    expect(page.feedId()).toBeNull();
    expect(page.unreadOnly()).toBe(false);
    expect(page.hideRead()).toBe(false);
  });

  describe('folder filter', () => {
    const folderList: UserFolder[] = [
      { id: 'folder-tech', name: 'Tech', position: 0, created_at: '2026-12-11T00:00:00Z' },
      { id: 'folder-news', name: 'News', position: 1, created_at: '2026-12-11T00:00:00Z' },
    ];
    const summary: UnreadSummary = {
      total_unread: 6,
      feeds: [
        { feed_id: 'feed-1', feed_title: 'One', unread_count: 1, folder_id: 'folder-tech' },
        { feed_id: 'feed-2', feed_title: 'Two', unread_count: 2, folder_id: 'folder-tech' },
        { feed_id: 'feed-3', feed_title: 'Three', unread_count: 3, folder_id: null },
      ],
    };

    it('stays hidden for a reader with no folders', () => {
      const { page } = setup();
      expect(page.folderOptions()).toEqual([]);
    });

    it('sums unread per folder and lists 未分類 only when a source has no folder', () => {
      const { page } = setup(summary, folderList);
      expect(page.folderOptions()).toEqual([
        { value: 'folder-tech', label: 'Tech', unread: 3 },
        { value: 'folder-news', label: 'News', unread: 0 },
        { value: UNFILED_FOLDER, label: '未分類', unread: 3 },
      ]);
    });

    it('reloads the stream for the folder and narrows the source picker to it', () => {
      const { page } = setup(summary, folderList);
      page.onFolderFilter('folder-tech');
      expect(getStreamCalls.at(-1)?.folder).toBe('folder-tech');
      expect(page.feedOptions().map((f) => f.feed_id)).toEqual(['feed-1', 'feed-2']);
      page.onFolderFilter(UNFILED_FOLDER);
      expect(page.feedOptions().map((f) => f.feed_id)).toEqual(['feed-3']);
    });

    it('drops a source filter that falls outside the new folder', () => {
      const { page } = setup(summary, folderList);
      page.onFeedFilter('feed-3');
      page.onFolderFilter('folder-tech');
      expect(page.feedId()).toBeNull();
      page.onFeedFilter('feed-1');
      page.onFolderFilter('folder-tech');
      expect(page.feedId()).toBe('feed-1');
    });

    it('loads folders on a full reload but not on every filter change', () => {
      const { page } = setup(summary, folderList);
      const before = listFoldersCalls;
      page.onFolderFilter('folder-tech');
      page.onUnreadOnly(true);
      expect(listFoldersCalls).toBe(before);
      page.reload();
      expect(listFoldersCalls).toBe(before + 1);
    });

    it('clears the folder when switching to personal heat', () => {
      const { page } = setup(summary, folderList);
      page.onFolderFilter('folder-tech');
      page.onMode('heat');
      expect(page.folder()).toBeNull();
    });

    it('markScopeRead scopes to the folder in force', async () => {
      const { page } = setup(summary, folderList);
      page.onFolderFilter('folder-tech');
      await page.markScopeRead();
      expect(markAllCalls).toEqual([{ folder_id: 'folder-tech' }]);
      page.onFolderFilter(UNFILED_FOLDER);
      await page.markScopeRead();
      expect(markAllCalls.at(-1)).toEqual({ unfiled: true });
    });

    it('falls back to every folder when the chosen folder no longer exists', () => {
      const { page } = setup(summary, folderList);
      page.onFolderFilter('folder-news');
      folders = [folderList[0]];
      page.reload();
      expect(page.folder()).toBeNull();
      expect(getStreamCalls.at(-1)?.folder).toBeUndefined();
    });
  });

  describe('keyboard shortcuts', () => {
    const key = (k: string, init: KeyboardEventInit = {}, target?: EventTarget) => {
      const event = new KeyboardEvent('keydown', { key: k, cancelable: true, ...init });
      if (target) Object.defineProperty(event, 'target', { value: target });
      return event;
    };

    it('j and k move the selection and stop at the ends', () => {
      const { page } = setup();
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('a');
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('b');
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('b');
      page.onKeydown(key('k'));
      expect(page.selectedId()).toBe('a');
      page.onKeydown(key('k'));
      expect(page.selectedId()).toBe('a');
    });

    it('keeps the selection when the page is left and opened again', () => {
      const { page } = setup();
      page.onKeydown(key('j'));
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('b');
      const again = TestBed.createComponent(ReadingStream);
      again.detectChanges();
      expect(again.componentInstance.selectedId()).toBe('b');
    });

    it('k with nothing selected starts from the last article', () => {
      const { page } = setup();
      page.onKeydown(key('k'));
      expect(page.selectedId()).toBe('b');
    });

    it('m toggles read state of the selected article', () => {
      const { page, stream } = setup();
      page.onKeydown(key('j'));
      const event = key('m');
      page.onKeydown(event);
      expect(stream.items()[0].is_read).toBe(true);
      expect(event.defaultPrevented).toBe(true);
    });

    it('o opens the selected article in the reader', () => {
      const { page } = setup();
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      page.onKeydown(key('o'));
      expect(navigate).not.toHaveBeenCalled();
      page.onKeydown(key('j'));
      page.onKeydown(key('o'));
      expect(navigate).toHaveBeenCalledWith(['/articles', 'a']);
    });

    it('v opens only http(s) originals in a new tab', () => {
      const { page } = setup();
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      page.onKeydown(key('j'));
      page.onKeydown(key('v'));
      expect(open).toHaveBeenCalledWith('https://example.com/a', '_blank', 'noopener,noreferrer');

      open.mockClear();
      streamPage = { items: [article('x', { url: 'javascript:alert(1)' })], next_cursor: null };
      page.reload();
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('x');
      page.onKeydown(key('v'));
      expect(open).not.toHaveBeenCalled();
      open.mockRestore();
    });

    it('v marks the opened article read, and leaves an already-read one alone', () => {
      const { page, stream } = setup();
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      page.onKeydown(key('j'));
      page.onKeydown(key('v'));
      expect(stream.items().find((a) => a.id === 'a')?.is_read).toBe(true);
      expect(stream.totalUnread()).toBe(0);

      page.onKeydown(key('j')); // b, already read
      page.onKeydown(key('v'));
      expect(stream.items().find((a) => a.id === 'b')?.is_read).toBe(true);
      expect(open).toHaveBeenCalledTimes(2);
      open.mockRestore();
    });

    it('ignores keys typed into form fields or with modifiers held', () => {
      const { page, stream } = setup();
      page.onKeydown(key('j', {}, document.createElement('input')));
      expect(page.selectedId()).toBeNull();
      page.onKeydown(key('j', { ctrlKey: true }));
      expect(page.selectedId()).toBeNull();
      page.onKeydown(key('j'));
      page.onKeydown(key('m', { metaKey: true }));
      expect(stream.items()[0].is_read).toBe(false);
    });

    it('keeps working once a toast has been shown, stops while a modal is open', () => {
      const { page } = setup();
      const overlay = TestBed.inject(Overlay);
      // The toast host: a backdrop-less overlay kept for the rest of the session.
      const toastHost = overlay.create({ hasBackdrop: false });
      toastHost.attach(new ComponentPortal(OverlayProbe));
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('a');

      const modal = overlay.create({ hasBackdrop: true });
      modal.attach(new ComponentPortal(OverlayProbe));
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('a');

      modal.dispose();
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('b');
      toastHost.dispose();
    });

    it('selection follows the article, not the index, when hide-read filters the list', () => {
      const { page } = setup();
      page.onKeydown(key('j'));
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('b');
      page.hideRead.set(true); // 'b' is read and disappears
      expect(page.selectedIndex()).toBe(-1);
      page.onKeydown(key('j'));
      expect(page.selectedId()).toBe('a');
    });

    it('? toggles the help panel and Escape closes it before clearing selection', () => {
      const { page } = setup();
      page.onKeydown(key('j'));
      page.onKeydown(key('?'));
      expect(page.showShortcuts()).toBe(true);
      page.onKeydown(key('Escape'));
      expect(page.showShortcuts()).toBe(false);
      expect(page.selectedId()).toBe('a');
      page.onKeydown(key('Escape'));
      expect(page.selectedId()).toBeNull();
    });
  });
});

describe('ReadingStream URL filters', () => {
  const FEED = '11111111-1111-4111-8111-111111111111';
  const FOLDER = '22222222-2222-4222-8222-222222222222';
  let streamCalls: { feedId?: string | null; folder?: string | null; unreadOnly?: boolean }[];
  let heatCalls: unknown[];
  let navigations: Record<string, string | null>[];
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function setup(initial: Record<string, string>) {
    streamCalls = [];
    heatCalls = [];
    navigations = [];
    params = new BehaviorSubject(convertToParamMap(initial));
    const me = {
      listFolders: () => of([{ id: FOLDER, name: '技術', position: 0 }]),
      getStream: (opts: { feedId?: string | null; folder?: string | null; unreadOnly?: boolean }) => {
        streamCalls.push(opts);
        return of({ items: [], next_cursor: null });
      },
      getPersonalHeat: (opts: unknown) => {
        heatCalls.push(opts);
        return of({ items: [], next_cursor: null, snapshot_at: null, complete: true, behind_participant_count: 0, candidate_limit: 500 });
      },
      bookmarkLookup: (ids: string[]) => lookupFn(ids),
      getUnreadCounts: () => of({ total_unread: 0, feeds: [] }),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReadingStream],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        {
          provide: Router,
          useValue: {
            events: of(),
            navigate: (_c: unknown[], extras: { queryParams: Record<string, string | null>; replaceUrl: boolean }) => {
              expect(extras.replaceUrl).toBe(true);
              navigations.push(extras.queryParams);
              return Promise.resolve(true);
            },
          },
        },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: MeService, useValue: me },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        { provide: ToastService, useValue: { danger: () => {}, info: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(ReadingStream);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('starts with the filters from the URL, in one load', () => {
    const page = setup({ feed: FEED, folder: FOLDER, unread: '1', hide: 'read' });
    expect(page.feedId()).toBe(FEED);
    expect(page.folder()).toBe(FOLDER);
    expect(page.unreadOnly()).toBe(true);
    expect(page.hideRead()).toBe(true);
    expect(streamCalls).toHaveLength(1);
    expect(streamCalls[0]).toMatchObject({ feedId: FEED, folder: FOLDER, unreadOnly: true });
    expect(navigations).toEqual([]);
  });

  it('opens personal heat from the URL and ignores a folder there', () => {
    const page = setup({ mode: 'heat', folder: FOLDER });
    expect(page.mode()).toBe('heat');
    expect(page.folder()).toBeNull();
    expect(heatCalls).toHaveLength(1);
  });

  it('drops ids that cannot be real', () => {
    const page = setup({ feed: 'not-a-feed', folder: '<b>' });
    expect(page.feedId()).toBeNull();
    expect(page.folder()).toBeNull();
  });

  it('writes each filter change back to the URL', () => {
    const page = setup({});
    page.onUnreadOnly(true);
    page.onHideRead(true);
    page.onFeedFilter(FEED);
    page.clearFilters();
    expect(navigations).toEqual([
      { feed: null, folder: null, unread: '1', hide: null, mode: null },
      { feed: null, folder: null, unread: '1', hide: 'read', mode: null },
      { feed: FEED, folder: null, unread: '1', hide: 'read', mode: null },
      { feed: null, folder: null, unread: null, hide: null, mode: null },
    ]);
  });

  it('follows the URL when it changes under the page, without a reload for hide-read alone', () => {
    const page = setup({ feed: FEED });
    expect(streamCalls).toHaveLength(1);
    params.next(convertToParamMap({ feed: FEED, hide: 'read' }));
    expect(page.hideRead()).toBe(true);
    expect(streamCalls).toHaveLength(1);
    params.next(convertToParamMap({}));
    expect(page.feedId()).toBeNull();
    expect(streamCalls).toHaveLength(2);
    expect(streamCalls[1].feedId ?? null).toBeNull();
  });
});

describe('ReadingStream keeps a fresh list when recreated', () => {
  let streamCalls: number;
  let countCalls: number;

  function configure() {
    streamCalls = 0;
    countCalls = 0;
    const me = {
      listFolders: () => of([]),
      getStream: () => {
        streamCalls++;
        return of({ items: [article('a'), article('b')], next_cursor: 'more' });
      },
      bookmarkLookup: (ids: string[]) => lookupFn(ids),
      getUnreadCounts: () => {
        countCalls++;
        return of({ total_unread: 2, feeds: [] });
      },
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReadingStream],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: MeService, useValue: me },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        { provide: ToastService, useValue: { danger: () => {}, info: () => {} } },
      ],
    });
  }

  function open() {
    const fixture = TestBed.createComponent(ReadingStream);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => vi.restoreAllMocks());

  it('reuses the loaded pages and only refreshes the counts', () => {
    configure();
    open().destroy();
    expect(streamCalls).toBe(1);
    const countsBefore = countCalls;

    open();
    expect(streamCalls).toBe(1);
    expect(countCalls).toBe(countsBefore + 1);
    expect(TestBed.inject(ReadingStreamService).items().map((a) => a.id)).toEqual(['a', 'b']);
  });

  it('reloads a list older than five minutes', () => {
    configure();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    open().destroy();
    vi.spyOn(Date, 'now').mockReturnValue(now + 5 * 60 * 1000 + 1);
    open();
    expect(streamCalls).toBe(2);
  });

  it('matches the page to its exact filters and forgets it while loading', () => {
    configure();
    const stream = TestBed.inject(ReadingStreamService);
    TestBed.flushEffects();
    stream.load({ feedId: 'f', unreadOnly: true });
    expect(stream.hasFreshPage({ feedId: 'f', unreadOnly: true, mode: 'timeline' }, 1000)).toBe(true);
    expect(stream.hasFreshPage({ feedId: 'f' }, 1000)).toBe(false);
    expect(stream.hasFreshPage({ feedId: 'f', unreadOnly: true, mode: 'heat' }, 1000)).toBe(false);
  });

  it('always reloads on an explicit refresh', () => {
    configure();
    open().destroy();
    const page = open().componentInstance;
    page.reload();
    expect(streamCalls).toBe(2);
  });
});

describe('ReadingStream save for later', () => {
  let adds: [string, string][];
  let removes: [string, string][];
  let addResult: () => Observable<undefined>;
  let toasts: string[];
  let lookups: string[][];

  function setup(savedAlready: string[] = [], favoriteAlready: string[] = []) {
    adds = [];
    removes = [];
    toasts = [];
    lookups = [];
    addResult = () => of(undefined);
    lookupFn = (ids) => {
      lookups.push(ids);
      return of({
        favorite: ids.filter((id) => favoriteAlready.includes(id)),
        read_later: ids.filter((id) => savedAlready.includes(id)),
      });
    };
    const me = {
      listFolders: () => of([]),
      getStream: () => of({ items: [article('a'), article('b')], next_cursor: null }),
      bookmarkLookup: (ids: string[]) => lookupFn(ids),
      getUnreadCounts: () => of({ total_unread: 2, feeds: [] }),
      addBookmark: (id: string, type: string) => {
        adds.push([id, type]);
        return addResult();
      },
      removeBookmark: (id: string, type: string) => {
        removes.push([id, type]);
        return of(undefined);
      },
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReadingStream],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: MeService, useValue: me },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        {
          provide: ToastService,
          useValue: { danger: (t: string) => toasts.push(t), info: (t: string) => toasts.push(t) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ReadingStream);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance };
  }

  it('marks a row the reader left half read', () => {
    localStorage.clear();
    TestBed.inject(ReadingProgressService).save('user-1', 'b', 0.3);
    const { fixture } = setup();
    fixture.detectChanges();
    const chips = (id: string) =>
      Array.from(fixture.nativeElement.querySelectorAll(`#stream-row-${id} .ob-chip`) as NodeListOf<HTMLElement>).map(
        (chip) => chip.textContent?.trim(),
      );
    expect(chips('b')).toContain('讀到 30%');
    expect(chips('a')).not.toContain('讀到 30%');
    localStorage.clear();
  });

  it('looks up the rows once and shows what is already saved', () => {
    const { fixture, page } = setup(['b']);
    fixture.detectChanges();
    expect(lookups).toEqual([['a', 'b']]);
    expect(page.savedIds().has('b')).toBe(true);
    expect(page.savedIds().has('a')).toBe(false);
    // The label names the article and stays put; aria-pressed carries the state.
    const saved: HTMLButtonElement = fixture.nativeElement.querySelector('#stream-row-b button[aria-label^="稍後讀："]');
    expect(saved.getAttribute('aria-pressed')).toBe('true');
    expect(saved.getAttribute('title')).toBe('移出稍後讀');
    const unsaved: HTMLButtonElement = fixture.nativeElement.querySelector('#stream-row-a button[aria-label^="稍後讀："]');
    expect(unsaved.getAttribute('aria-pressed')).toBe('false');
    expect(unsaved.getAttribute('aria-label')).toBe(`稍後讀：${page.visibleItems()[0].title}`);
    const read: HTMLButtonElement = fixture.nativeElement.querySelector('#stream-row-a button[aria-label^="已讀："]');
    expect(read.getAttribute('aria-pressed')).toBe('false');
    expect(read.getAttribute('title')).toBe('標為已讀');
  });

  it('adds, then takes back out, with one request each', () => {
    const { page } = setup();
    page.saveForLater(article('a'));
    expect(page.savedIds().has('a')).toBe(true);
    page.saveForLater(article('a'));
    expect(adds).toEqual([['a', 'read_later']]);
    expect(removes).toEqual([['a', 'read_later']]);
    expect(page.savedIds().has('a')).toBe(false);
    expect(toasts).toEqual(['已加入稍後讀', '已移出稍後讀']);
  });

  it('ignores a second press while the first is in flight and rolls back a failure', () => {
    const { page } = setup();
    const pending = new Subject<undefined>();
    addResult = () => pending;
    page.saveForLater(article('b'));
    page.saveForLater(article('b'));
    expect(adds).toEqual([['b', 'read_later']]);
    pending.error({ status: 500 });
    expect(page.savedIds().has('b')).toBe(false);
    expect(page.savingIds().has('b')).toBe(false);
    expect(toasts).toEqual(['加入稍後讀失敗']);
  });

  it('stars and unstars a row, and stars the selected one with f', () => {
    const { fixture, page } = setup();
    fixture.detectChanges();
    const star: HTMLButtonElement = fixture.nativeElement.querySelector('#stream-row-a button[aria-label^="收藏："]');
    expect(star.getAttribute('aria-pressed')).toBe('false');
    star.click();
    fixture.detectChanges();
    expect(star.getAttribute('aria-pressed')).toBe('true');
    expect(star.getAttribute('title')).toBe('取消收藏');
    page.toggleFavorite(article('a'));
    expect(adds).toEqual([['a', 'favorite']]);
    expect(removes).toEqual([['a', 'favorite']]);
    expect(toasts).toEqual(['已收藏', '已取消收藏']);
    page.onKeydown(new KeyboardEvent('keydown', { key: 'j' }));
    page.onKeydown(new KeyboardEvent('keydown', { key: 'f' }));
    expect(adds).toEqual([['a', 'favorite'], ['a', 'favorite']]);
  });

  it('shows the favorites the lookup reports and rolls back a failed star', () => {
    const { page } = setup([], ['b']);
    expect(page.favoriteIds().has('b')).toBe(true);
    expect(page.savedIds().has('b')).toBe(false);
    addResult = () => throwError(() => ({ status: 500 }));
    page.toggleFavorite(article('a'));
    expect(page.favoriteIds().has('a')).toBe(false);
    expect(page.favoritingIds().has('a')).toBe(false);
    expect(toasts).toEqual(['收藏失敗']);
  });

  it('saves the selected article with s', () => {
    const { page } = setup();
    page.onKeydown(new KeyboardEvent('keydown', { key: 'j' }));
    page.onKeydown(new KeyboardEvent('keydown', { key: 's' }));
    expect(adds).toEqual([['a', 'read_later']]);
  });
});

describe('ReadingStream day headings', () => {
  function setup(items: StreamArticle[]) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReadingStream],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        {
          provide: MeService,
          useValue: {
            listFolders: () => of([]),
            getStream: () => of({ items, next_cursor: null }),
            bookmarkLookup: () => of({ favorite: [], read_later: [] }),
            getUnreadCounts: () => of({ total_unread: 0, feeds: [] }),
          },
        },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        { provide: ToastService, useValue: { danger: () => {}, info: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(ReadingStream);
    fixture.detectChanges();
    return fixture;
  }

  it('puts a heading where the day changes', () => {
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86_400_000);
    const fixture = setup([
      article('a', { published_at: today.toISOString() }),
      article('b', { published_at: today.toISOString() }),
      article('c', { published_at: yesterday.toISOString() }),
    ]);
    const page = fixture.componentInstance;
    expect(page.rows().map((r) => r.day)).toEqual(['今天', null, '昨天']);
    const headings = Array.from(fixture.nativeElement.querySelectorAll('h2.day') as NodeListOf<HTMLElement>).map((h) =>
      h.textContent?.trim(),
    );
    expect(headings).toEqual(['今天', '昨天']);
  });

  it('marks a day and everything older as read from its heading, after confirming', async () => {
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86_400_000);
    const fixture = setup([
      article('a', { published_at: today.toISOString() }),
      article('c', { published_at: yesterday.toISOString(), timeline_at: '2026-08-14T10:00:00Z' }),
    ]);
    const stream = TestBed.inject(ReadingStreamService);
    const calls: unknown[] = [];
    vi.spyOn(stream, 'markAllReadInScope').mockImplementation((scope) => void calls.push(scope));
    const buttons = fixture.nativeElement.querySelectorAll('button.day-read') as NodeListOf<HTMLButtonElement>;
    expect(buttons.length).toBe(2);
    expect(buttons[1].getAttribute('aria-label')).toBe('把「昨天」與更早的文章標為已讀');

    buttons[1].click();
    await fixture.whenStable();

    expect(calls).toEqual([{ feedId: null, folder: null, before: '2026-08-14T10:00:00.000Z' }]);
  });

  it('leaves the stream alone when the confirmation is declined', async () => {
    const fixture = setup([article('a', { published_at: new Date().toISOString() })]);
    const confirm = TestBed.inject(ConfirmService);
    vi.spyOn(confirm, 'ask').mockResolvedValue(false);
    const stream = TestBed.inject(ReadingStreamService);
    const mark = vi.spyOn(stream, 'markAllReadInScope');
    await fixture.componentInstance.markDayAndOlderRead(fixture.componentInstance.rows()[0].article, '今天');
    expect(mark).not.toHaveBeenCalled();
  });
});

@Component({ selector: 'ob-overlay-probe', template: '' })
class OverlayProbe {}
