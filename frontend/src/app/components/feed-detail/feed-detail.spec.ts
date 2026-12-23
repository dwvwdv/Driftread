import { Title } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { DOCUMENT, Location } from '@angular/common';
import { ActivatedRoute, Navigation, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { FeedDetail } from './feed-detail';
import { ArticleService, FeedPageMemory } from '../../services/article';
import { FeedService } from '../../services/feed';
import { MeService } from '../../services/me';
import { ReadingStreamService } from '../../services/reading-stream';
import { ReadEvents } from '../../services/read-events';
import { RecommendationService } from '../../services/recommendation';
import { SubscriptionService } from '../../services/subscription';
import { AuthService } from '../../services/auth';
import { ToastService } from '../../ui/toast/toast';
import { ConfirmService } from '../../ui/confirm/confirm';
import { FeedArticle, FeedWithArticles, PaginatedFeedArticles } from '../../models';

const feed: FeedWithArticles = {
  id: 'feed-1',
  title: 'Feed One',
  url: 'https://example.com/feed.xml',
  website_url: null,
  description: null,
  category: null,
  language: null,
  tags: [],
  article_count: 0,
  last_fetched_at: null,
  archived_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  articles: [],
};

const noArticles: PaginatedFeedArticles = { items: [], next_cursor: null };

/** ArticleService's page memory, for tests that don't exercise it. */
const noMemory = { rememberFeedPage: () => {}, restoreFeedPage: () => null };

function makeArticle(overrides: Partial<FeedArticle> = {}): FeedArticle {
  return {
    id: 'article-1',
    feed_id: 'feed-1',
    title: 'Article One',
    url: 'https://example.com/a',
    summary: null,
    author: null,
    published_at: '2026-01-01T00:00:00Z',
    fetched_at: '2026-01-01T00:00:00Z',
    is_read: false,
    is_bookmarked: false,
    ...overrides,
  };
}

describe('FeedDetail subscribe action', () => {
  // Signed in by default; a test that needs signed-out sets this to null
  // *before* calling setup() — setup() itself must not touch it, or it would
  // clobber that override right back to signed-in.
  let session: { user: { id: string } } | null = { user: { id: 'user-1' } };
  let subs: {
    subscribed: Set<string>;
    subscribeCalls: string[];
    unsubscribeCalls: string[];
    isSubscribed: (id: string) => boolean;
    isPending: (id: string) => boolean;
    subscribe: (id: string) => void;
    unsubscribe: (id: string) => void;
  };
  let navCalls: unknown[][];
  let lastFixture: ReturnType<typeof TestBed.createComponent<FeedDetail>>;

  beforeEach(() => {
    session = { user: { id: 'user-1' } };
  });

  function setup(served: FeedWithArticles = feed) {
    subs = {
      subscribed: new Set<string>(),
      subscribeCalls: [],
      unsubscribeCalls: [],
      isSubscribed: (id) => subs.subscribed.has(id),
      isPending: () => false,
      subscribe: (id) => subs.subscribeCalls.push(id),
      unsubscribe: (id) => subs.unsubscribeCalls.push(id),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } },
        },
        { provide: FeedService, useValue: { getFeed: () => of(served) } },
        { provide: ArticleService, useValue: { ...noMemory, getArticles: () => of(noArticles) } },
        { provide: MeService, useValue: {} },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: subs },
        { provide: AuthService, useValue: { session: () => session } },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    lastFixture = fixture;

    navCalls = [];
    const router = TestBed.inject(Router);
    router.navigate = (commands: any, extras?: any) => {
      navCalls.push([commands, extras]);
      return Promise.resolve(true);
    };

    return fixture.componentInstance;
  }

  it('sends a signed-out reader to log in with the feed to subscribe on return', () => {
    session = null;
    const page = setup();

    page.toggleSubscribe();

    expect(navCalls).toEqual([
      [['/login'], { queryParams: { redirect: '/feeds/feed-1', subscribeFeed: 'feed-1' } }],
    ]);
    expect(subs.subscribeCalls).toEqual([]);
  });

  it('subscribes a signed-in reader directly, with no navigation', () => {
    const page = setup();

    page.toggleSubscribe();

    expect(subs.subscribeCalls).toEqual(['feed-1']);
    expect(navCalls).toEqual([]);
  });

  it('links a subscribed source to its own reading stream', () => {
    setup();
    const link = () =>
      Array.from(lastFixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>).find(
        (a) => a.textContent?.trim() === '在我的閱讀中看',
      );
    expect(link()).toBeUndefined();

    subs.subscribed.add('feed-1');
    lastFixture = TestBed.createComponent(FeedDetail);
    lastFixture.detectChanges();
    expect(link()?.getAttribute('href')).toBe('/me/stream?feed=feed-1');
  });

  it('copies the feed address for another RSS reader', async () => {
    setup();
    const toast = TestBed.inject(ToastService);
    const info = vi.spyOn(toast, 'info');
    const writeText = vi.fn(() => Promise.resolve());
    const navigator = TestBed.inject(DOCUMENT).defaultView!.navigator;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      (lastFixture.nativeElement.querySelector('button.copy-feed') as HTMLButtonElement).click();
      await Promise.resolve();
      await Promise.resolve();
      expect(writeText).toHaveBeenCalledWith('https://example.com/feed.xml');
      expect(info).toHaveBeenCalledWith('已複製 feed 網址，可以貼到其他 RSS 閱讀器');
    } finally {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
  });

  it('links to a search inside this source, signed in or not', () => {
    setup();
    const link = Array.from(lastFixture.nativeElement.querySelectorAll('a') as NodeListOf<HTMLAnchorElement>).find(
      (a) => a.textContent?.trim() === '在這個來源裡搜尋',
    );
    expect(link?.getAttribute('href')).toBe('/search?feed=feed-1');
  });

  it('links the category, language and tags to the catalogue filtered by them', () => {
    const original = { ...feed };
    Object.assign(feed, { category: 'Tech', language: 'en', tags: ['rust'] });
    try {
      setup();
    } finally {
      Object.assign(feed, original);
    }
    const hrefs = Array.from(lastFixture.nativeElement.querySelectorAll('.head a') as NodeListOf<HTMLAnchorElement>)
      .map((a) => a.getAttribute('href'))
      .filter((href): href is string => !!href && href.startsWith('/?'));
    expect(hrefs).toEqual(expect.arrayContaining(['/?category=Tech', '/?language=en', '/?tag=rust']));
  });

  it('says when a source has stopped updating, and says nothing for a healthy one', () => {
    setup();
    expect(lastFixture.nativeElement.querySelector('ob-callout.health')).toBeNull();

    setup({ ...feed, archived_at: '2026-02-01T00:00:00Z' });
    const note = lastFixture.nativeElement.querySelector('ob-callout.health') as HTMLElement;
    expect(note.textContent).toContain('已停止更新');
    expect(note.textContent).toContain('這個來源已停止抓取，不會再有新文章。');
    expect(note.textContent).not.toContain('取消訂閱');
    expect(note.querySelector('a')).toBeNull();

    setup({ ...feed, archived_at: '2026-02-01T00:00:00Z', website_url: 'https://example.com/' });
    const link = lastFixture.nativeElement.querySelector('ob-callout.health a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/discover?url=https:%2F%2Fexample.com%2F');
  });

  it('suggests unsubscribing from a stopped source only to a subscriber', () => {
    setup({ ...feed, archived_at: '2026-02-01T00:00:00Z' });
    subs.subscribed.add('feed-1');
    lastFixture = TestBed.createComponent(FeedDetail);
    lastFixture.detectChanges();
    expect(lastFixture.nativeElement.querySelector('ob-callout.health').textContent).toContain('取消訂閱');
  });

  it('shows when the newest article landed, and nothing for a source without articles', () => {
    setup();
    const latest = () =>
      Array.from(lastFixture.nativeElement.querySelectorAll('.meta .count') as NodeListOf<HTMLElement>)
        .map((el) => el.textContent?.trim())
        .find((text) => text?.startsWith('最新一篇'));
    expect(latest()).toBeUndefined();
    lastFixture.componentInstance.articles.set([makeArticle({ published_at: '2026-12-20T10:00:00Z' }), makeArticle({ id: 'b' })]);
    lastFixture.detectChanges();
    expect(latest()).toBe('最新一篇 2026-12-20');

    setup({ ...feed, latest_article_at: '2026-12-22T10:00:00Z' });
    expect(latest()).toBe('最新一篇 2026-12-22');
  });

  it('names the tab after the feed', () => {
    setup();
    expect(TestBed.inject(Title).getTitle()).toBe(`${feed.title} — 漂流閱讀 Driftread`);
  });

  it('unsubscribes when already subscribed', () => {
    const page = setup();
    subs.subscribed.add('feed-1');

    page.toggleSubscribe();

    expect(subs.unsubscribeCalls).toEqual(['feed-1']);
    expect(subs.subscribeCalls).toEqual([]);
  });
});

describe('FeedDetail article list', () => {
  let articleService: {
    calls: (string | null)[];
    getArticles: (feedId: string, cursor?: string | null) => Observable<PaginatedFeedArticles>;
  };
  let me: {
    markRead: (id: string) => Observable<void>;
    markUnread: (id: string) => Observable<void>;
    addBookmark: (id: string, type: string) => Observable<void>;
    removeBookmark: (id: string, type: string) => Observable<void>;
  };
  let firstPage: PaginatedFeedArticles;
  let secondPage: PaginatedFeedArticles;
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  // Re-detects changes on the same fixture — how FeedDetail's own
  // constructor effect (which reacts to auth.session()) actually flushes in
  // tests, same as MyFeeds' equivalent effect (see my-feeds.spec.ts).
  let detect: () => void;

  /** `initialSession` defaults to already-signed-in; pass `null` to start
   * signed out — needed for the async session-restore regression test
   * below, which starts anonymous and only signs in after the fixture's
   * first change detection. */
  function setup(initialSession: { user: { id: string } } | null = { user: { id: 'user-1' } }) {
    firstPage = { items: [makeArticle()], next_cursor: 'cursor-1' };
    secondPage = { items: [makeArticle({ id: 'article-2' })], next_cursor: null };
    articleService = {
      ...noMemory,
      calls: [],
      getArticles: (_feedId: string, cursor: string | null = null) => {
        articleService.calls.push(cursor);
        return of(cursor ? secondPage : firstPage);
      },
    };
    me = {
      markRead: () => of(undefined),
      markUnread: () => of(undefined),
      addBookmark: () => of(undefined),
      removeBookmark: () => of(undefined),
    };
    session = signal(initialSession);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } },
        },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: articleService },
        { provide: MeService, useValue: me },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        {
          provide: SubscriptionService,
          useValue: { isSubscribed: () => false, isPending: () => false },
        },
        { provide: AuthService, useValue: { session } },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(FeedDetail);
    detect = () => fixture.detectChanges();
    detect();
    return fixture.componentInstance;
  }

  it('loads the first page of articles on init', () => {
    const page = setup();

    expect(page.articles().map((a) => a.id)).toEqual(['article-1']);
    expect(page.hasMoreArticles()).toBe(true);
    expect(articleService.calls).toEqual([null]);
  });

  it('appends the next page and clears hasMoreArticles once exhausted', () => {
    const page = setup();

    page.loadMoreArticles();

    expect(page.articles().map((a) => a.id)).toEqual(['article-1', 'article-2']);
    expect(page.hasMoreArticles()).toBe(false);
    expect(articleService.calls).toEqual([null, 'cursor-1']);
  });

  it('optimistically marks an article read, then confirms on success', () => {
    const page = setup();
    let seenId = '';
    me.markRead = (id: string) => {
      seenId = id;
      return of(undefined);
    };

    const announced: unknown[] = [];
    TestBed.inject(ReadEvents).changes.subscribe((change) => announced.push(change));

    page.toggleRead(page.articles()[0]);

    expect(page.articles()[0].is_read).toBe(true);
    expect(seenId).toBe('article-1');
    expect(page.isReadPending('article-1')).toBe(false);
    expect(announced).toEqual([{ articleIds: ['article-1'], isRead: true }]);
  });

  it('rolls back the optimistic is_read flip on failure', () => {
    const page = setup();
    me.markRead = () => throwError(() => new Error('boom'));

    page.toggleRead(page.articles()[0]);

    expect(page.articles()[0].is_read).toBe(false);
  });

  it('rolls back the optimistic is_bookmarked flip on failure', () => {
    const page = setup();
    me.addBookmark = () => throwError(() => new Error('boom'));

    page.toggleBookmark(page.articles()[0]);

    expect(page.articles()[0].is_bookmarked).toBe(false);
  });

  it('ignores a toggle while one is already pending for that article', () => {
    const page = setup();
    const pending = new Subject<void>();
    let calls = 0;
    me.markRead = () => {
      calls++;
      return pending;
    };

    page.toggleRead(page.articles()[0]); // now pending — markRead not yet resolved
    expect(page.isReadPending('article-1')).toBe(true);
    page.toggleRead(page.articles()[0]); // ignored: a toggle is already in flight

    expect(calls).toBe(1);

    pending.next();
    pending.complete();
    expect(page.isReadPending('article-1')).toBe(false);
  });

  it('reloads the article list once a persisted session resolves after an initial anonymous load', () => {
    // AuthService.session() starts null even for an already-signed-in reader
    // on a direct visit — it restores a persisted session asynchronously.
    // A one-shot load that fires before that resolves would otherwise never
    // pick up the (now available) is_read/is_bookmarked state.
    const page = setup(null);
    expect(articleService.calls).toEqual([null]);

    session.set({ user: { id: 'user-1' } }); // session resolves
    detect();

    expect(articleService.calls).toEqual([null, null]); // reloaded from the top, not appended
    expect(page.articles().map((a) => a.id)).toEqual(['article-1']);
  });

  it('does not reload when the signed-in identity is unchanged', () => {
    setup(); // signed in from the start (default initialSession)
    expect(articleService.calls).toEqual([null]);

    detect(); // another change-detection pass, same identity

    expect(articleService.calls).toEqual([null]); // no extra reload
  });

  it('discards a stale anonymous response that resolves after an identity reload', () => {
    // The initial anonymous load and the authenticated reload race — the
    // authenticated one is not guaranteed to resolve first. A stale
    // anonymous response landing after it must not wipe out the
    // authenticated is_read/is_bookmarked flags it just applied.
    const requests: Subject<PaginatedFeedArticles>[] = [];
    const controlledArticleService = {
      ...noMemory,
      getArticles: () => {
        const subject = new Subject<PaginatedFeedArticles>();
        requests.push(subject);
        return subject;
      },
    };
    const localSession = signal<{ user: { id: string } } | null>(null);
    const localMe = {
      markRead: () => of(undefined),
      markUnread: () => of(undefined),
      addBookmark: () => of(undefined),
      removeBookmark: () => of(undefined),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } },
        },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: controlledArticleService },
        { provide: MeService, useValue: localMe },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        {
          provide: SubscriptionService,
          useValue: { isSubscribed: () => false, isPending: () => false },
        },
        { provide: AuthService, useValue: { session: localSession } },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges(); // fires the initial anonymous load -> requests[0]

    localSession.set({ user: { id: 'user-1' } }); // session resolves
    fixture.detectChanges(); // fires the authenticated reload -> requests[1]

    // Authenticated response arrives first.
    requests[1].next({
      items: [makeArticle({ id: 'authed', is_read: true })],
      next_cursor: null,
    });
    requests[1].complete();

    // Stale anonymous response arrives late — must be discarded, not applied.
    requests[0].next({
      items: [makeArticle({ id: 'anon', is_read: false })],
      next_cursor: null,
    });
    requests[0].complete();

    expect(fixture.componentInstance.articles().map((a) => a.id)).toEqual(['authed']);
  });

  it('discards a toggle rollback and clears its pending flag after an identity reload', () => {
    // A reader toggles read, then signs out or switches accounts before the
    // request settles. The identity effect reloads the list first — the
    // late toggle response must not roll back the newly loaded article, and
    // must not leave it stuck "pending" forever either.
    const requests: Subject<PaginatedFeedArticles>[] = [];
    const controlledArticleService = {
      ...noMemory,
      getArticles: () => {
        const subject = new Subject<PaginatedFeedArticles>();
        requests.push(subject);
        return subject;
      },
    };
    const pendingMarkRead = new Subject<void>();
    const localMe = {
      markRead: () => pendingMarkRead,
      markUnread: () => of(undefined),
      addBookmark: () => of(undefined),
      removeBookmark: () => of(undefined),
    };
    const localSession = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } },
        },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: controlledArticleService },
        { provide: MeService, useValue: localMe },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        {
          provide: SubscriptionService,
          useValue: { isSubscribed: () => false, isPending: () => false },
        },
        { provide: AuthService, useValue: { session: localSession } },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges(); // initial load as user-1 -> requests[0]
    requests[0].next({ items: [makeArticle({ is_read: false })], next_cursor: null });
    requests[0].complete();

    const page = fixture.componentInstance;
    page.toggleRead(page.articles()[0]); // optimistic is_read -> true; markRead still in flight
    expect(page.isReadPending('article-1')).toBe(true);

    localSession.set({ user: { id: 'user-2' } }); // switches before the toggle settles
    fixture.detectChanges(); // reloads the list -> requests[1], clears pending flags

    expect(page.isReadPending('article-1')).toBe(false); // not stuck pending from the old toggle

    requests[1].next({ items: [makeArticle({ is_read: true })], next_cursor: null }); // user-2's own state
    requests[1].complete();

    pendingMarkRead.error(new Error('boom')); // the stale toggle finally fails

    expect(page.articles()[0].is_read).toBe(true); // still user-2's real value, not rolled back
    expect(page.isReadPending('article-1')).toBe(false); // still not stuck
  });
});

describe('FeedDetail back link', () => {
  const feed = {
    id: 'feed-1', title: 'Feed', url: 'https://example.com/rss', description: null, website_url: null,
    category: null, language: null, tags: [], article_count: 0, articles: [],
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  } as unknown as FeedWithArticles;

  function setup(navigationId: number | undefined) {
    const backs: number[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } } },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: { ...noMemory, getArticles: () => of({ items: [], next_cursor: null }) } },
        { provide: MeService, useValue: {} },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: { isSubscribed: () => false, isPending: () => false } },
        { provide: AuthService, useValue: { session: signal(null) } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
        {
          provide: Location,
          useValue: {
            getState: () => (navigationId === undefined ? null : { navigationId }),
            back: () => backs.push(1),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    return { fixture, backs };
  }

  const click = (init: MouseEventInit = {}) => new MouseEvent('click', { button: 0, cancelable: true, ...init });

  it('goes back in history when reached from inside the app', () => {
    const { fixture, backs } = setup(4);
    expect(fixture.nativeElement.querySelector('a.back').textContent.trim()).toBe('返回');
    const event = click();
    fixture.componentInstance.back(event);
    expect(backs).toEqual([1]);
    expect(event.defaultPrevented).toBe(true);
  });

  it('keeps the catalogue link for a direct visit and for modified clicks', () => {
    const direct = setup(1);
    expect(direct.fixture.nativeElement.querySelector('a.back').textContent.trim()).toBe('返回信息源');
    const event = click();
    direct.fixture.componentInstance.back(event);
    expect(event.defaultPrevented).toBe(false);

    const inside = setup(2);
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }]) {
      inside.fixture.componentInstance.back(click(init));
    }
    expect(inside.backs).toEqual([]);
  });
});

describe('FeedDetail missing source', () => {
  function render(status: number) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'gone' }) } } },
        { provide: FeedService, useValue: { getFeed: () => throwError(() => new HttpErrorResponse({ status })) } },
        { provide: ArticleService, useValue: { ...noMemory, getArticles: () => throwError(() => new HttpErrorResponse({ status })) } },
        { provide: MeService, useValue: {} },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: { isSubscribed: () => false, isPending: () => false } },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('says a missing source is gone instead of offering a retry', () => {
    const el = render(404);
    expect(el.textContent).toContain('找不到這個信息源');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === '重試')).toBe(false);
    expect(TestBed.inject(Title).getTitle()).toContain('找不到信息源');
  });

  it('treats a malformed id the same way', () => {
    expect(render(422).textContent).toContain('找不到這個信息源');
  });

  it('still offers a retry for a server error', () => {
    const el = render(500);
    expect(el.textContent).toContain('無法載入信息源');
  });
});


describe('FeedDetail back from an article', () => {
  let stored: FeedPageMemory | null;
  let calls: (string | null)[];
  let feedCalls: number;
  let feedResult: () => Observable<FeedWithArticles>;
  let session: { user: { id: string } } | null;

  beforeEach(() => {
    stored = null;
    session = { user: { id: 'user-1' } };
    feedResult = () => of(feed);
  });

  function render(history = true) {
    calls = [];
    feedCalls = 0;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } } },
        {
          provide: FeedService,
          useValue: {
            getFeed: () => {
              feedCalls++;
              return feedResult();
            },
          },
        },
        {
          provide: ArticleService,
          useValue: {
            rememberFeedPage: (m: FeedPageMemory) => (stored = m),
            restoreFeedPage: (id: string, owner: string | null) =>
              stored && stored.feedId === id && stored.owner === owner ? stored : null,
            getArticles: (_id: string, cursor: string | null = null) => {
              calls.push(cursor);
              return of(
                cursor
                  ? { items: [makeArticle({ id: 'article-2', title: 'Article Two' })], next_cursor: null }
                  : { items: [makeArticle()], next_cursor: 'cursor-1' },
              );
            },
          },
        },
        { provide: MeService, useValue: {} },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: { isSubscribed: () => false, isPending: () => false } },
        { provide: AuthService, useValue: { session: signal(session) } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} } },
      ],
    });
    // Shown again only on a back/forward step.
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue(
      history ? ({ trigger: 'popstate', extras: {} } as Navigation) : null,
    );
    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    return fixture;
  }

  const titles = (fixture: ReturnType<typeof render>) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a[rowTitle]')).map((a) =>
      a.textContent?.trim(),
    );

  it('shows every loaded page again without fetching them', () => {
    const first = render();
    first.componentInstance.loadMoreArticles();
    first.detectChanges();
    expect(titles(first)).toEqual(['Article One', 'Article Two']);
    first.destroy();

    const back = render();
    expect(calls).toEqual([]);
    expect(titles(back)).toEqual(['Article One', 'Article Two']);
    // The details still refresh in place.
    expect(feedCalls).toBe(1);
  });

  it('shows the article that was opened as read', () => {
    const first = render();
    first.componentInstance.opened(first.componentInstance.articles()[0]);
    first.destroy();

    const back = render();
    expect(back.componentInstance.articles()[0].is_read).toBe(true);
  });

  it('keeps the restored details when their refresh fails', () => {
    render().destroy();
    feedResult = () => throwError(() => new HttpErrorResponse({ status: 503 }));
    const back = render();
    expect((back.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain('Feed One');
    expect(back.componentInstance.error()).toBe('');
  });

  it('loads fresh when the page is opened from a link', () => {
    render().destroy();
    render(false);
    expect(calls).toEqual([null]);
  });

  it('starts over for another reader', () => {
    render().destroy();
    session = { user: { id: 'user-2' } };
    render();
    expect(calls).toEqual([null]);
  });
});

describe('FeedDetail 這個來源全部已讀', () => {
  function setup(subscribed: boolean, confirmed = true) {
    const markAllCalls: unknown[] = [];
    const announced: { ids: readonly string[]; isRead: boolean }[] = [];
    const page: PaginatedFeedArticles = {
      items: [makeArticle({ id: 'a1' }), makeArticle({ id: 'a2', is_read: true })],
      next_cursor: null,
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } } },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: { ...noMemory, getArticles: () => of(page) } },
        {
          provide: MeService,
          useValue: {
            markAllRead: (body: unknown) => {
              markAllCalls.push(body);
              return of({ marked: 3 });
            },
          },
        },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: { isSubscribed: () => subscribed, isPending: () => false } },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(confirmed) } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
      ],
    });
    TestBed.inject(ReadEvents).changes.subscribe((c) => announced.push({ ids: c.articleIds, isRead: c.isRead }));
    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, markAllCalls, announced };
  }

  const button = (root: HTMLElement) =>
    Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === '這個來源全部已讀');

  it('is offered to a subscriber and marks the source, the rows and 我的閱讀', async () => {
    const { fixture, page, markAllCalls, announced } = setup(true);
    expect(button(fixture.nativeElement)).toBeTruthy();
    await page.markAllRead();
    fixture.detectChanges();
    expect(markAllCalls).toEqual([{ feed_id: 'feed-1' }]);
    expect(page.articles().every((a) => a.is_read)).toBe(true);
    expect(announced).toEqual([{ ids: ['a1'], isRead: true }]);
    expect(button(fixture.nativeElement)).toBeUndefined();
  });

  it('is not offered to a non-subscriber, and a cancelled confirm sends nothing', async () => {
    expect(button(setup(false).fixture.nativeElement)).toBeUndefined();
    const { page, markAllCalls } = setup(true, false);
    await page.markAllRead();
    expect(markAllCalls).toEqual([]);
  });
});

describe('FeedDetail 隱藏已讀', () => {
  it('narrows the loaded rows to unread ones and says when none are left', () => {
    const page: PaginatedFeedArticles = {
      items: [makeArticle({ id: 'a1' }), makeArticle({ id: 'a2', is_read: true })],
      next_cursor: null,
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } } },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: { ...noMemory, getArticles: () => of(page) } },
        { provide: MeService, useValue: { markRead: () => of(undefined) } },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: { isSubscribed: () => false, isPending: () => false } },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const titles = () => Array.from(root.querySelectorAll('a[rowTitle]')).map((a) => a.textContent?.trim());
    expect(titles().length).toBe(2);

    (root.querySelector('section input[type=checkbox]') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.visibleArticles().map((a) => a.id)).toEqual(['a1']);
    expect(titles().length).toBe(1);

    fixture.componentInstance.toggleRead(fixture.componentInstance.articles()[0]);
    fixture.detectChanges();
    expect(titles().length).toBe(0);
    expect(root.textContent).toContain('已載入的文章都讀過了');
    expect(fixture.componentInstance.articles().length).toBe(2); // still kept for the way back
  });
});

describe('FeedDetail row keys', () => {
  it('m and f act on the focused row', () => {
    const calls: string[] = [];
    const page: PaginatedFeedArticles = { items: [makeArticle({ id: 'a1' }), makeArticle({ id: 'a2' })], next_cursor: null };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { feedCounts: () => [] } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'feed-1' }) } } },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: { ...noMemory, getArticles: () => of(page) } },
        {
          provide: MeService,
          useValue: {
            markRead: (id: string) => (calls.push(`read:${id}`), of(undefined)),
            addBookmark: (id: string) => (calls.push(`fav:${id}`), of(undefined)),
          },
        },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: { isSubscribed: () => false, isPending: () => false } },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    fixture.componentInstance.onListKey({ key: 'm', index: 1 });
    fixture.componentInstance.onListKey({ key: 'f', index: 0 });
    fixture.componentInstance.onListKey({ key: 'f', index: 9 }); // no such row
    expect(calls).toEqual(['read:a2', 'fav:a1']);
  });
});

describe('FeedDetail unread count', () => {
  it('shows the source\'s unread count and offers 全部已讀 even when the loaded rows are read', () => {
    const page: PaginatedFeedArticles = { items: [makeArticle({ id: 'a1', is_read: true })], next_cursor: null };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedDetail],
      providers: [
        provideRouter([]),
        {
          provide: ReadingStreamService,
          useValue: { feedCounts: () => [{ feed_id: feed.id, feed_title: feed.title, unread_count: 7 }] },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: feed.id }) } } },
        { provide: FeedService, useValue: { getFeed: () => of(feed) } },
        { provide: ArticleService, useValue: { ...noMemory, getArticles: () => of(page) } },
        { provide: MeService, useValue: {} },
        { provide: RecommendationService, useValue: { liked: () => [], disliked: () => [] } },
        { provide: SubscriptionService, useValue: { isSubscribed: () => true, isPending: () => false } },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(FeedDetail);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const link = Array.from(root.querySelectorAll('a')).find((a) => a.textContent?.includes('在我的閱讀中看'))!;
    expect(link.getAttribute('aria-label')).toBe('在我的閱讀中看，7 篇未讀');
    expect(link.querySelector('.unread')?.textContent?.trim()).toBe('7');
    expect(fixture.componentInstance.canMarkAllRead).toBe(true);
  });
});
