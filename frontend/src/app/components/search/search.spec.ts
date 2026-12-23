import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, Navigation, Router, RouterLink, convertToParamMap, provideRouter } from '@angular/router';
import { By, Title } from '@angular/platform-browser';
import { BehaviorSubject, EMPTY } from 'rxjs';
import { Subject, of } from 'rxjs';
import { Search } from './search';
import { SubscriptionService } from '../../services/subscription';
import { RecentSearches } from '../../services/recent-searches';
import { AuthService } from '../../services/auth';
import { FeedService } from '../../services/feed';
import { SearchService } from '../../services/search';
import { SearchResultsMemory } from '../../services/search-results-memory';
import { ToastService } from '../../ui/toast/toast';
import { MeService } from '../../services/me';
import { ReadEvents } from '../../services/read-events';
import { throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ArticleSearchResult,
  FeedSearchResult,
  PaginatedArticleSearchResults,
  PaginatedFeedSearchResults,
} from '../../models';

const articleResult = (i: number, overrides: Partial<ArticleSearchResult> = {}): ArticleSearchResult => ({
  id: `article-${i}`,
  feed_id: 'feed-1',
  feed_title: 'Some Feed',
  title: `文章 ${i}`,
  url: `https://example.com/${i}`,
  summary: null,
  snippet: null,
  author: null,
  published_at: null,
  fetched_at: '2026-08-14T10:00:00Z',
  is_read: false,
  is_bookmarked: false,
  rank: 0.5,
  ...overrides,
});

const feedResult = (i: number): FeedSearchResult => ({
  id: `feed-${i}`,
  title: `Feed ${i}`,
  url: `https://example.com/feed-${i}.xml`,
  description: null,
  snippet: null,
  website_url: null,
  language: 'en',
  category: null,
  tags: [],
  article_count: 0,
  created_at: '2026-08-14T10:00:00Z',
  rank: 0.5,
});

function resultPage<T>(items: T[], nextCursor: string | null = null) {
  return { items, next_cursor: nextCursor };
}

// submit() records 最近搜尋 in localStorage; keep one test's searches out of the next.
afterEach(() => localStorage.removeItem('driftread.search.recent'));

describe('Search', () => {
  let articleCalls: { q: string; language: string | null | undefined; cursor: string | null | undefined }[];
  let feedCalls: { q: string; language: string | null | undefined; cursor: string | null | undefined }[];
  /** The subscribedOnly flag of each searchArticles call, kept apart from
   * articleCalls so the existing toEqual expectations stay as they are. */
  let articleScopes: boolean[];
  let subscribed: Set<string>;
  let subscribeCalls: string[];
  let articleResponses: Subject<PaginatedArticleSearchResults>[];
  let feedResponses: Subject<PaginatedFeedSearchResults>[];
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  // Re-detects changes on the same fixture, which is how a component-owned
  // effect (created via `effect()` in Search's constructor) actually flushes
  // in tests — same reasoning as my-feeds.spec.ts's own `detect`.
  let detect: () => void;
  let root: HTMLElement;

  let meCalls: string[];
  let meFails: boolean;
  let toasts: string[];
  const write = (call: string) => {
    meCalls.push(call);
    return meFails ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(undefined);
  };

  function setup() {
    meCalls = [];
    meFails = false;
    toasts = [];
    articleCalls = [];
    feedCalls = [];
    articleResponses = [];
    articleScopes = [];
    subscribed = new Set();
    subscribeCalls = [];
    feedResponses = [];
    session = signal<{ user: { id: string } } | null>(null);

    const search = {
      searchArticles: (
        q: string,
        language?: string | null,
        cursor?: string | null,
        _limit?: number,
        subscribedOnly = false,
      ) => {
        articleCalls.push({ q, language, cursor });
        articleScopes.push(subscribedOnly);
        const subject = new Subject<PaginatedArticleSearchResults>();
        articleResponses.push(subject);
        return subject;
      },
      searchFeeds: (q: string, language?: string | null, cursor?: string | null) => {
        feedCalls.push({ q, language, cursor });
        const subject = new Subject<PaginatedFeedSearchResults>();
        feedResponses.push(subject);
        return subject;
      },
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Search],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session } },
        { provide: SearchService, useValue: search },
        { provide: FeedService, useValue: { getLanguages: () => of(['en', 'zh']) } },
        {
          provide: SubscriptionService,
          useValue: {
            isSubscribed: (id: string) => subscribed.has(id),
            isPending: () => false,
            subscribe: (id: string) => {
              subscribeCalls.push(id);
              subscribed.add(id);
            },
          },
        },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: (t: string) => toasts.push(t), success: () => {}, warning: () => {} },
        },
        {
          provide: MeService,
          useValue: {
            markRead: (id: string) => write(`read:${id}`),
            markUnread: (id: string) => write(`unread:${id}`),
            addBookmark: (id: string) => write(`fav:${id}`),
            removeBookmark: (id: string) => write(`unfav:${id}`),
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(Search);
    detect = () => fixture.detectChanges();
    root = fixture.nativeElement;
    detect();
    return fixture.componentInstance;
  }

  it('names the tab after the search, also after the router restores the route title', async () => {
    const page = setup();
    const title = TestBed.inject(Title);
    expect(title.getTitle()).toBe('搜尋 — 漂流閱讀 Driftread');
    page.query = 'rust';
    page.submit();
    detect();
    expect(title.getTitle()).toBe('搜尋「rust」 — 漂流閱讀 Driftread');
    // A navigation resets the title to the route's own; the page puts it back.
    await TestBed.inject(Router).navigate([], { queryParams: { q: 'rust' } });
    expect(title.getTitle()).toBe('搜尋「rust」 — 漂流閱讀 Driftread');
  });

  it('signed in, each result toggles read and 收藏 from its buttons and from m／f', () => {
    const page = setup();
    session.set({ user: { id: 'u1' } });
    detect();
    const announced: unknown[] = [];
    TestBed.inject(ReadEvents).changes.subscribe((change) => announced.push(change));
    page.query = 'rust';
    page.submit();
    detect();
    articleResponses[0].next(resultPage([articleResult(1), articleResult(2, { is_read: true, is_bookmarked: true })]));
    detect();
    (root.querySelector('button[aria-keyshortcuts="m"]') as HTMLButtonElement).click();
    page.onListKey({ key: 'f', index: 1 });
    page.onListKey({ key: 'm', index: 1 });
    expect(meCalls).toEqual(['read:article-1', 'unfav:article-2', 'unread:article-2']);
    expect(page.articleItems().map((a) => [a.is_read, a.is_bookmarked])).toEqual([
      [true, false],
      [false, false],
    ]);
    expect(announced).toEqual([
      { articleIds: ['article-1'], isRead: true },
      { articleIds: ['article-2'], isRead: false },
    ]);
  });

  it('puts a result back when the write fails, and shows no buttons signed out', () => {
    const page = setup();
    page.query = 'rust';
    page.submit();
    detect();
    articleResponses[0].next(resultPage([articleResult(1)]));
    detect();
    expect(root.querySelector('button[aria-keyshortcuts="m"]')).toBeNull();
    page.onListKey({ key: 'm', index: 0 });
    expect(meCalls).toEqual([]);

    const again = setup();
    session.set({ user: { id: 'u1' } });
    detect();
    again.query = 'rust';
    again.submit();
    detect();
    articleResponses[0].next(resultPage([articleResult(1)]));
    detect();
    meFails = true;
    again.toggleBookmark(again.articleItems()[0]);
    expect(again.articleItems()[0].is_bookmarked).toBe(false);
    expect(toasts).toEqual(['收藏失敗']);
  });

  it('marks the searched words in result titles', () => {
    const page = setup();
    page.query = 'rust -go';
    page.submit();
    detect();
    articleResponses[0].next(resultPage([articleResult(1, { title: 'Rust 與 Go 的比較' })]));
    detect();
    const marks = Array.from(root.querySelectorAll('a[rowTitle] mark')).map((m) => m.textContent);
    expect(marks).toEqual(['Rust']);
    expect(root.querySelector('a[rowTitle]')?.textContent?.trim()).toBe('Rust 與 Go 的比較');
  });

  it('marks the title words the server says a Traditional query matched', () => {
    const page = setup();
    page.query = '半導體';
    page.submit();
    detect();
    articleResponses[0].next(
      resultPage([articleResult(1, { title: '台湾半导体产业', title_terms: ['半导体'] })]),
    );
    detect();
    const marks = Array.from(root.querySelectorAll('a[rowTitle] mark')).map((m) => m.textContent);
    expect(marks).toEqual(['半导体']);
  });

  it('explains the query syntax next to the box', () => {
    setup();
    const input = root.querySelector('input[type=search]') as HTMLInputElement;
    const hint = root.querySelector('#' + input.getAttribute('aria-describedby'));
    expect(hint?.textContent).toContain('完整片語');
    expect(hint?.textContent).toContain('排除');
  });

  it('offers the last searches on an empty page and runs one again', () => {
    localStorage.setItem('driftread.search.recent', JSON.stringify(['rust', '半導體']));
    try {
      setup();
      const section = root.querySelector('section.recent');
      const buttons = Array.from(section?.querySelectorAll('li button') ?? []) as HTMLButtonElement[];
      expect(buttons.map((b) => b.textContent?.trim())).toEqual(['rust', '半導體']);
      buttons[1].click();
      detect();
      expect(articleCalls.length).toBe(1);
      expect(root.querySelector('section.recent')).toBeNull(); // a search is on screen now
      expect(TestBed.inject(RecentSearches).items()).toEqual(['半導體', 'rust']);
    } finally {
      localStorage.removeItem('driftread.search.recent');
    }
  });

  it('does nothing on submit with an empty (or whitespace-only) query', () => {
    const page = setup();
    page.query = '   ';
    page.submit();
    expect(articleCalls.length).toBe(0);
    expect(page.hasQuery).toBe(false);
  });

  it('highlights the matched terms from the snippet as text', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    articleResponses[0].next(
      resultPage([articleResult(1, { snippet: 'Learning <b>Rust</b> &amp; <i>more</i>' })]),
    );
    detect();
    const summary = root.querySelector('.summary')!;
    expect(summary.querySelector('mark')!.textContent).toBe('Rust');
    expect(summary.textContent).toBe('Learning Rust & more');
    expect(summary.querySelector('i')).toBeNull();
  });

  it('links each result\'s source name to the source page', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    articleResponses[0].next(resultPage([articleResult(1)]));
    detect();
    const link = root.querySelector('ob-list-row a.feed') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(`/feeds/${articleResult(1).feed_id}`);
  });

  it('searches articles on submit and populates results', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();

    expect(articleCalls).toEqual([{ q: 'rust', language: null, cursor: null }]);
    articleResponses[0].next(resultPage([articleResult(1), articleResult(2)]));

    expect(p.articleItems().map((a) => a.id)).toEqual(['article-1', 'article-2']);
    expect(p.articleLoading()).toBe(false);
  });

  it('subscribes from a source result, and sends a signed-out reader to log in first', () => {
    const p = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    p.query = 'rust';
    p.submit();
    p.onTab(1);
    feedResponses[0].next(resultPage([feedResult(1)]));
    detect();
    const button = () => root.querySelector('ob-list-row [rowMeta] button') as HTMLButtonElement | null;
    button()!.click();
    expect(subscribeCalls).toEqual([]);
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { redirect: expect.any(String), subscribeFeed: 'feed-1' },
    });

    session.set({ user: { id: 'user-1' } });
    detect();
    button()!.click();
    detect();
    expect(subscribeCalls).toEqual(['feed-1']);
    expect(button()).toBeNull();
    expect(root.querySelector('ob-list-row [rowMeta]')?.textContent).toContain('已訂閱');
  });

  it('shows a source result\'s newest article date and flags one that keeps failing', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    p.onTab(1);
    feedResponses[0].next(
      resultPage([
        { ...feedResult(1), article_count: 3, latest_article_at: '2026-12-20T10:00:00Z' },
        { ...feedResult(2), article_count: 3, last_ok_at: null, last_fetch_result: { outcome: 'http_error', at: '2026-12-22T00:00:00Z' } },
      ]),
    );
    detect();
    const lines = Array.from(root.querySelectorAll('ob-list-row [rowLines] > span:first-child')).map((el) =>
      el.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(lines[0]).toContain('最新 2026-12-20');
    expect(lines[1]).toContain('抓取失敗');
  });

  it('does not re-fetch the feeds tab a second time for the same query and filter', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    articleResponses[0].next(resultPage([]));

    p.onTab(1);
    feedResponses[0].next(resultPage([feedResult(1)]));
    expect(feedCalls.length).toBe(1);

    // Switching back to articles then to feeds again should not re-issue the
    // feeds request — same query, same language filter.
    p.onTab(0);
    p.onTab(1);
    expect(feedCalls.length).toBe(1);
    expect(p.feedItems().map((f) => f.id)).toEqual(['feed-1']);
  });

  it('re-fetches the active tab when the language filter changes', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    articleResponses[0].next(resultPage([]));

    p.onLanguage('en');

    expect(articleCalls).toEqual([
      { q: 'rust', language: null, cursor: null },
      { q: 'rust', language: 'en', cursor: null },
    ]);
  });

  it('loadMoreArticles appends the next page and advances the cursor', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    articleResponses[0].next(resultPage([articleResult(1)], 'cursor-1'));

    p.loadMoreArticles();
    expect(articleCalls[1]).toEqual({ q: 'rust', language: null, cursor: 'cursor-1' });
    articleResponses[1].next(resultPage([articleResult(2)], null));

    expect(p.articleItems().map((a) => a.id)).toEqual(['article-1', 'article-2']);
    expect(p.hasMoreArticles()).toBe(false);
  });

  it('drops a stale in-flight article response once a fresh submit supersedes it', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    const stale = articleResponses[0];

    p.query = 'python';
    p.submit();
    stale.next(resultPage([articleResult(99)]));

    // The stale 'rust' response must not land after 'python' superseded it.
    expect(p.articleItems()).toEqual([]);

    articleResponses[1].next(resultPage([articleResult(1)]));
    expect(p.articleItems().map((a) => a.id)).toEqual(['article-1']);
  });

  it('surfaces a search error without leaving the loading state stuck', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    articleResponses[0].error({ status: 500 });

    expect(p.articleLoading()).toBe(false);
    expect(p.articleError()).toBeTruthy();
  });

  it('reloads article results once a persisted session resolves after an anonymous search', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    expect(articleCalls.length).toBe(1);
    articleResponses[0].next(resultPage([articleResult(1, { is_read: false })]));
    expect(p.articleItems()[0].is_read).toBe(false);

    session.set({ user: { id: 'user-1' } });
    detect();

    expect(articleCalls.length).toBe(2);
    articleResponses[1].next(resultPage([articleResult(1, { is_read: true })]));
    expect(p.articleItems()[0].is_read).toBe(true);
  });

  it('does not reload when there is no active query yet', () => {
    // A session resolving before any search is submitted must not fire a
    // request — hasQuery is false, so the effect's own guard should no-op.
    setup();
    session.set({ user: { id: 'user-1' } });
    detect();

    expect(articleCalls.length).toBe(0);
  });

  it('invalidates (but does not immediately reload) the feed tab on identity change, reloading on switch back', () => {
    const p = setup();
    p.query = 'rust';
    p.submit();
    articleResponses[0].next(resultPage([]));

    p.onTab(1);
    feedResponses[0].next(resultPage([feedResult(1)]));
    expect(feedCalls.length).toBe(1);

    session.set({ user: { id: 'user-1' } });
    detect();
    // Identity change while the feed tab is active must not fire an article
    // request (feed results don't carry per-user state).
    expect(articleCalls.length).toBe(1);

    p.onTab(0);
    // Switching back to the (now identity-invalidated) article tab reloads.
    expect(articleCalls.length).toBe(2);
  });

  it('searches only subscriptions when the box is ticked, and pages in the same scope', () => {
    const p = setup();
    session.set({ user: { id: 'user-1' } });
    detect();
    p.query = 'rust';
    p.submit();
    articleResponses[0].next(resultPage([articleResult(1)], 'cursor-1'));

    p.onSubscribedOnly(true);
    expect(articleScopes).toEqual([false, true]);
    expect(articleCalls[1].cursor).toBeNull();
    articleResponses[1].next(resultPage([articleResult(2)], 'cursor-2'));
    expect(p.articleItems().map((a) => a.id)).toEqual(['article-2']);

    p.loadMoreArticles();
    expect(articleScopes[2]).toBe(true);
    expect(articleCalls[2].cursor).toBe('cursor-2');
  });

  it('does not refetch when ticking the box with no query yet', () => {
    const p = setup();
    session.set({ user: { id: 'user-1' } });
    detect();
    p.onSubscribedOnly(true);
    expect(articleCalls.length).toBe(0);
  });

  it('clears the subscriptions-only scope on sign-out', () => {
    const p = setup();
    session.set({ user: { id: 'user-1' } });
    detect();
    p.query = 'rust';
    p.submit();
    p.onSubscribedOnly(true);
    expect(p.signedIn()).toBe(true);

    session.set(null);
    detect();
    expect(p.subscribedOnly()).toBe(false);
    expect(p.signedIn()).toBe(false);
    expect(articleScopes[articleScopes.length - 1]).toBe(false);
  });

  it('says the empty result came from the subscriptions-only scope', () => {
    const p = setup();
    session.set({ user: { id: 'user-1' } });
    detect();
    p.query = 'rust';
    p.submit();
    p.onSubscribedOnly(true);
    expect(p.articleEmptyMessage).toBe('你訂閱的來源裡沒有符合的文章。');
  });
});

describe('Search URL state', () => {
  let articleCalls: { q: string; language: string | null | undefined; scope: boolean }[];
  let feedCalls: string[];
  let navigations: { queryParams: Record<string, string | null>; replaceUrl: boolean }[];
  let sorts: (string | undefined)[];
  let feeds: (string | null)[];
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  let resolveReady: () => void;

  function setup(initial: Record<string, string> = {}, signedIn = false, navigationState?: Record<string, unknown>) {
    articleCalls = [];
    feedCalls = [];
    navigations = [];
    sorts = [];
    feeds = [];
    params = new BehaviorSubject(convertToParamMap(initial));
    session = signal(signedIn ? { user: { id: 'user-1' } } : null);
    const ready = new Promise<void>((resolve) => (resolveReady = resolve));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Search],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        {
          provide: Router,
          useValue: {
            navigate: (_c: unknown[], extras: { queryParams: Record<string, string | null>; replaceUrl: boolean }) => {
              navigations.push({ queryParams: extras.queryParams, replaceUrl: extras.replaceUrl });
              return Promise.resolve(true);
            },
            currentNavigation: () => (navigationState ? { extras: { state: navigationState } } : null),
            events: EMPTY,
          },
        },
        { provide: AuthService, useValue: { session, ready } },
        {
          provide: SearchService,
          useValue: {
                  searchArticles: (q: string, language: string | null, _c: unknown, _l: unknown, mine = false, sort?: string, feed?: string | null) => {
              articleCalls.push({ q, language, scope: mine });
              sorts.push(sort);
              feeds.push(feed ?? null);
              return new Subject<PaginatedArticleSearchResults>();
            },
            searchFeeds: (q: string) => {
              feedCalls.push(q);
              return new Subject<PaginatedFeedSearchResults>();
            },
          },
        },
        {
          provide: FeedService,
          useValue: { getLanguages: () => of([]), getFeed: (id: string) => of({ id, title: '某部落格' }) },
        },
        { provide: ToastService, useValue: { danger: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(Search);
    // Focus only lands on an attached element; attach before the first render.
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return { page: fixture.componentInstance, fixture };
  }

  it('puts the cursor in the box when opened with the / shortcut, and only then', async () => {
    const shortcut = setup({}, false, { focusQuery: true });
    await shortcut.fixture.whenStable();
    expect(document.activeElement).toBe(shortcut.fixture.nativeElement.querySelector('input[name="q"]'));
    shortcut.fixture.nativeElement.remove();

    (document.activeElement as HTMLElement | null)?.blur();
    const plain = setup();
    await plain.fixture.whenStable();
    expect(document.activeElement).not.toBe(plain.fixture.nativeElement.querySelector('input[name="q"]'));
    plain.fixture.nativeElement.remove();
  });

  it('runs the search named in the URL on a direct visit', () => {
    const { page } = setup({ q: ' rust ', lang: 'en' });
    expect(page.query).toBe('rust');
    expect(articleCalls).toEqual([{ q: 'rust', language: 'en', scope: false }]);
    expect(navigations).toEqual([]);
  });

  it('orders articles newest first from the URL and writes the choice back', () => {
    const { page } = setup({ q: 'rust', sort: 'recent' });
    expect(page.sort()).toBe('recent');
    expect(sorts).toEqual(['recent']);

    page.onSort('relevance');
    expect(sorts).toEqual(['recent', 'relevance']);
    expect(navigations.at(-1)).toEqual({
      queryParams: { q: 'rust', tab: null, lang: null, mine: null, sort: null, feed: null },
      replaceUrl: true,
    });
    page.onSort('recent');
    expect(navigations.at(-1)?.queryParams['sort']).toBe('recent');
  });

  it('searches one source from ?feed= and can widen to all sources', () => {
    const feed = '22222222-2222-2222-2222-222222222222';
    const { page, fixture } = setup({ q: 'rust', feed });
    fixture.detectChanges();
    expect(feeds).toEqual([feed]);
    expect(page.feedTitle()).toBe('某部落格');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.feed-scope')?.textContent).toContain('只搜「某部落格」的文章');

    page.clearFeed();
    fixture.detectChanges();
    expect(feeds).toEqual([feed, null]);
    expect(navigations.at(-1)?.queryParams['feed']).toBeNull();
    expect(root.querySelector('.feed-scope')).toBeNull();
  });

  it('ignores a ?feed= that is not an id', () => {
    const { page } = setup({ q: 'rust', feed: 'not-an-id' });
    expect(page.feedId()).toBeNull();
    expect(feeds).toEqual([null]);
  });

  it('opens the feeds tab from the URL', () => {
    const { page } = setup({ q: 'go', tab: 'feeds' });
    expect(page.tabIndex()).toBe(1);
    expect(feedCalls).toEqual(['go']);
    expect(articleCalls).toEqual([]);
  });

  it('pushes a history entry for a new query and replaces it for filters', () => {
    const { page } = setup();
    page.query = 'rust';
    page.submit();
    page.onLanguage('zh');
    page.onTab(1);
    expect(navigations).toEqual([
      { queryParams: { q: 'rust', tab: null, lang: null, mine: null, sort: null, feed: null }, replaceUrl: false },
      { queryParams: { q: 'rust', tab: null, lang: 'zh', mine: null, sort: null, feed: null }, replaceUrl: true },
      { queryParams: { q: 'rust', tab: 'feeds', lang: 'zh', mine: null, sort: null, feed: null }, replaceUrl: true },
    ]);
    // Re-submitting the same query does not add another entry.
    page.submit();
    expect(navigations[3].replaceUrl).toBe(true);
  });

  it('does not search again when the URL catches up with the state', () => {
    const { page } = setup();
    page.query = 'rust';
    page.submit();
    params.next(convertToParamMap({ q: 'rust' }));
    expect(articleCalls).toHaveLength(1);
  });

  it('follows back/forward to an earlier search and to a bare page', () => {
    const { page } = setup({ q: 'rust' });
    params.next(convertToParamMap({ q: 'go' }));
    expect(page.query).toBe('go');
    expect(articleCalls.map((c) => c.q)).toEqual(['rust', 'go']);

    params.next(convertToParamMap({}));
    expect(page.hasQuery).toBe(false);
    expect(page.articleItems()).toEqual([]);
  });

  it('waits for the session restore before a subscriptions-only search', async () => {
    const { page } = setup({ q: 'rust', mine: '1' });
    expect(articleCalls).toEqual([]);

    session.set({ user: { id: 'user-1' } });
    resolveReady();
    await Promise.resolve();
    await Promise.resolve();

    expect(page.subscribedOnly()).toBe(true);
    expect(articleCalls[0]).toEqual({ q: 'rust', language: null, scope: true });
  });

  it('falls back to the whole catalogue when nobody is signed in', async () => {
    const { page } = setup({ q: 'rust', mine: '1' });
    resolveReady();
    await Promise.resolve();
    await Promise.resolve();

    expect(page.subscribedOnly()).toBe(false);
    expect(articleCalls).toEqual([{ q: 'rust', language: null, scope: false }]);
  });
});

describe('Search back from a result', () => {
  let memory: SearchResultsMemory;
  let articleCalls: (string | null | undefined)[];
  let feedCalls: (string | null | undefined)[];
  let session: { user: { id: string } } | null;

  beforeEach(() => {
    memory = new SearchResultsMemory();
    session = { user: { id: 'user-1' } };
  });

  function render(query: Record<string, string>, history = true) {
    articleCalls = [];
    feedCalls = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Search],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: new BehaviorSubject(convertToParamMap(query)) } },
        { provide: AuthService, useValue: { session: signal(session), ready: Promise.resolve() } },
        { provide: SearchResultsMemory, useValue: memory },
        {
          provide: SearchService,
          useValue: {
            searchArticles: (_q: string, _l: unknown, cursor?: string | null) => {
              articleCalls.push(cursor);
              return of(
                cursor
                  ? resultPage([articleResult(2)])
                  : resultPage([articleResult(1)], 'cursor-1'),
              );
            },
            searchFeeds: (_q: string, _l: unknown, cursor?: string | null) => {
              feedCalls.push(cursor);
              return of(resultPage([feedResult(1)]));
            },
          },
        },
        { provide: FeedService, useValue: { getLanguages: () => of([]) } },
        { provide: ToastService, useValue: { danger: () => {} } },
      ],
    });
    // Shown again only on a back/forward step.
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue(
      history ? ({ trigger: 'popstate', extras: {} } as Navigation) : null,
    );
    const fixture = TestBed.createComponent(Search);
    fixture.detectChanges();
    return fixture;
  }

  const titles = (fixture: ReturnType<typeof render>) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a[rowTitle]')).map((a) =>
      a.textContent?.trim(),
    );

  it('shows every loaded page of articles again without searching again', () => {
    const first = render({ q: 'rust' });
    first.componentInstance.loadMoreArticles();
    first.detectChanges();
    expect(titles(first)).toEqual(['文章 1', '文章 2']);
    first.destroy();

    const back = render({ q: 'rust' });
    expect(articleCalls).toEqual([]);
    expect(titles(back)).toEqual(['文章 1', '文章 2']);
  });

  it('shows the article that was opened as read', () => {
    const first = render({ q: 'rust' });
    first.componentInstance.opened(first.componentInstance.articleItems()[0]);
    first.destroy();

    const back = render({ q: 'rust' });
    expect(back.componentInstance.articleItems()[0].is_read).toBe(true);
  });

  it('restores the source tab after opening a source', () => {
    render({ q: 'rust', tab: 'feeds' }).destroy();
    render({ q: 'rust', tab: 'feeds' });
    expect(feedCalls).toEqual([]);
  });

  it('lets the reader fetch the next page of the same search', () => {
    const first = render({ q: 'rust' });
    const page = memory.restore('articles\u0000rust\u0000\u0000all\u0000relevance', 'user-1');
    expect(page?.kind).toBe('articles');
    first.destroy();
    if (page?.kind !== 'articles') return;
    page.more!('cursor-1').subscribe();
    expect(articleCalls).toEqual([null, 'cursor-1']);
  });

  it('tells the reader which results an article was opened from', () => {
    const fixture = render({ q: 'rust' });
    const link = fixture.debugElement.query(By.css('a[rowTitle]')).injector.get(RouterLink);
    expect(link.state).toEqual({ walk: 'search', key: 'articles\u0000rust\u0000\u0000all\u0000relevance' });
  });

  it('searches again when the search is opened from a link', () => {
    render({ q: 'rust' }).destroy();
    render({ q: 'rust' }, false);
    expect(articleCalls).toEqual([null]);
  });

  it('searches again for another query or another reader', () => {
    render({ q: 'rust' }).destroy();
    render({ q: 'go' });
    expect(articleCalls).toEqual([null]);

    render({ q: 'go' }).destroy();
    session = { user: { id: 'user-2' } };
    render({ q: 'go' });
    expect(articleCalls).toEqual([null]);
  });
});

describe('SearchResultsMemory', () => {
  it('marks one remembered article result read', () => {
    const memory = new SearchResultsMemory();
    memory.remember('k', null, { kind: 'articles', items: [articleResult(1), articleResult(2)], cursor: null });
    memory.setArticleRead('k', null, 'article-2', true);
    const page = memory.restore('k', null);
    expect(page?.kind === 'articles' && page.items.map((a) => a.is_read)).toEqual([false, true]);
  });

  it('leaves remembered source results alone', () => {
    const memory = new SearchResultsMemory();
    memory.remember('k', null, { kind: 'feeds', items: [feedResult(1)], cursor: null });
    memory.setArticleRead('k', null, 'feed-1', true);
    expect(memory.restore('k', null)?.items).toEqual([feedResult(1)]);
  });
});
