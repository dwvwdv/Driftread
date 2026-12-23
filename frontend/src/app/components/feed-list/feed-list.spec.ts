import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject } from 'rxjs';
import { of } from 'rxjs';
import { FeedList } from './feed-list';
import { FeedService } from '../../services/feed';
import { SubscriptionService } from '../../services/subscription';
import { AuthService } from '../../services/auth';
import { ToastService } from '../../ui/toast/toast';
import { Feed, PaginatedFeeds } from '../../models';

const feed = (id: string): Feed => ({
  id,
  title: `Feed ${id}`,
  url: `https://example.com/${id}.xml`,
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
});

describe('FeedList quick-subscribe', () => {
  // Signed in by default; a test that needs signed-out sets this to null
  // *before* calling setup() — setup() itself must not touch it, or it would
  // clobber that override right back to signed-in.
  let session: { user: { id: string } } | null = { user: { id: 'user-1' } };
  let subs: {
    subscribeCalls: string[];
    isSubscribed: (id: string) => boolean;
    isPending: (id: string) => boolean;
    subscribe: (id: string) => void;
  };
  let navCalls: unknown[][];
  let root: HTMLElement;

  beforeEach(() => {
    session = { user: { id: 'user-1' } };
  });

  function setup(items: Feed[] = [feed('a')]) {
    subs = {
      subscribeCalls: [],
      isSubscribed: () => false,
      isPending: () => false,
      subscribe: (id) => subs.subscribeCalls.push(id),
    };

    const page: PaginatedFeeds = { items, total: items.length, page: 1, page_size: 20 };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedList],
      providers: [
        provideRouter([]),
        {
          provide: FeedService,
          useValue: {
            getFeeds: () => of(page),
            getCategories: () => of([]),
            getLanguages: () => of([]),
          },
        },
        { provide: SubscriptionService, useValue: subs },
        { provide: AuthService, useValue: { session: () => session } },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(FeedList);
    fixture.detectChanges();
    root = fixture.nativeElement;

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
    const component = setup();

    component.quickSubscribe(feed('a'));

    expect(navCalls).toEqual([[['/login'], { queryParams: { redirect: '/', subscribeFeed: 'a' } }]]);
    expect(subs.subscribeCalls).toEqual([]);
  });

  it('flags a source that keeps failing to fetch, and leaves a healthy one alone', () => {
    setup([
      { ...feed('ok'), article_count: 3, last_ok_at: new Date().toISOString(), last_fetch_result: { outcome: 'ok', at: '2026-01-02T00:00:00Z' } },
      { ...feed('bad'), article_count: 3, last_ok_at: null, last_fetch_result: { outcome: 'http_error', at: '2026-01-02T00:00:00Z' } },
    ]);
    const chips = Array.from(root.querySelectorAll('.card')).map((card) => card.querySelector('.health')?.textContent?.trim() ?? null);
    expect(chips).toEqual([null, '抓取失敗']);
    expect(root.querySelectorAll('.card')[1].querySelector('.health')?.getAttribute('title')).toContain('抓取失敗');
  });

  it('says the catalogue is empty, rather than that nothing matched, when there are no filters', () => {
    setup([]);
    expect(root.querySelector('ob-empty')?.textContent).toContain('目錄裡還沒有信息源。');
    expect(root.querySelector('ob-empty a')?.getAttribute('href')).toBe('/discover');
  });

  it('shows when a source last got an article, when known', () => {
    setup([{ ...feed('a'), article_count: 3, latest_article_at: '2026-12-20T10:00:00Z' }, feed('b')]);
    const counts = Array.from(root.querySelectorAll('.card .count')).map((p) => p.textContent?.replace(/\s+/g, ' ').trim());
    expect(counts).toEqual(['3 篇文章 · 最新 2026-12-20', '0 篇文章']);
  });

  it('names the source on its subscribe button', () => {
    setup();
    const button = root.querySelector<HTMLButtonElement>('.subscribe-btn')!;
    expect(button.getAttribute('aria-label')).toBe(`訂閱「${feed('a').title}」`);
  });

  it('subscribes a signed-in reader directly', () => {
    const component = setup();

    component.quickSubscribe(feed('a'));

    expect(subs.subscribeCalls).toEqual(['a']);
  });
});

describe('FeedList combined category/language/tag filtering', () => {
  let getFeedsCalls: unknown[][];

  function setup() {
    const page: PaginatedFeeds = { items: [feed('a')], total: 1, page: 1, page_size: 20 };
    getFeedsCalls = [];

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedList],
      providers: [
        provideRouter([]),
        {
          provide: FeedService,
          useValue: {
            getFeeds: (...args: unknown[]) => {
              getFeedsCalls.push(args);
              return of(page);
            },
            getCategories: () => of([]),
            getLanguages: () => of([]),
          },
        },
        { provide: SubscriptionService, useValue: { isSubscribed: () => false, isPending: () => false } },
        { provide: AuthService, useValue: { session: () => null } },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(FeedList);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('sends the picked category, language and clicked tag to getFeeds', () => {
    const component = setup();
    getFeedsCalls = []; // drop the initial ngOnInit load

    component.category = 'News';
    component.language = 'en';
    component.filterByTag('security');

    // filterByTag itself triggers the reload — page, pageSize, category, language, tag, search.
    expect(getFeedsCalls).toEqual([[1, 20, 'News', 'en', 'security', undefined, 'newest']]);
    expect(component.tag).toBe('security');
  });

  it('clicking the same tag again clears it (toggle)', () => {
    const component = setup();

    component.filterByTag('security');
    expect(component.tag).toBe('security');

    component.filterByTag('security');
    expect(component.tag).toBe('');
  });

  it('counts language and tag towards hasFilters, and clearFilters resets both', () => {
    const component = setup();

    component.language = 'en';
    expect(component.hasFilters).toBe(true);

    component.language = '';
    component.tag = 'security';
    expect(component.hasFilters).toBe(true);

    component.clearFilters();
    expect(component.language).toBe('');
    expect(component.tag).toBe('');
    expect(component.hasFilters).toBe(false);
  });
});

describe('FeedList URL state', () => {
  let calls: unknown[][];
  let responses: Subject<PaginatedFeeds>[];
  let navigations: { queryParams: Record<string, unknown>; replaceUrl: boolean }[];
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function setup(initial: Record<string, string> = {}) {
    calls = [];
    responses = [];
    navigations = [];
    params = new BehaviorSubject(convertToParamMap(initial));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FeedList],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
        {
          provide: Router,
          useValue: {
            url: '/?tag=x',
            navigate: (_c: unknown[], extras: { queryParams: Record<string, unknown>; replaceUrl: boolean }) => {
              navigations.push(extras);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: FeedService,
          useValue: {
            getFeeds: (...args: unknown[]) => {
              calls.push(args);
              const subject = new Subject<PaginatedFeeds>();
              responses.push(subject);
              return subject;
            },
            getCategories: () => of([]),
            getLanguages: () => of([]),
          },
        },
        { provide: SubscriptionService, useValue: { isSubscribed: () => false, isPending: () => false } },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: ToastService, useValue: { danger: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(FeedList);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  const result = (id: string): PaginatedFeeds => ({ items: [feed(id)], total: 1, page: 1, page_size: 20 });

  it('loads the page and filters named in the URL, once', () => {
    const list = setup({ q: 'rust', category: 'Tech', tag: 'go', page: '3', size: '50' });
    expect(calls).toEqual([[3, 50, 'Tech', undefined, 'go', 'rust', 'newest']]);
    expect(list.search).toBe('rust');
  });

  it('ignores a page or size it cannot use', () => {
    setup({ page: '-2', size: '7' });
    expect(calls).toEqual([[1, 20, undefined, undefined, undefined, undefined, 'newest']]);
  });

  it('orders the catalogue from the URL, keeps the order when filters are cleared and drops an unknown one', () => {
    const list = setup({ sort: 'articles' });
    expect(calls.at(-1)?.[6]).toBe('articles');
    list.category = 'News';
    list.clearFilters();
    expect(list.sort).toBe('articles');
    expect(list.hasFilters).toBe(false);
    expect((navigations.at(-1) as { queryParams: Record<string, unknown> }).queryParams['sort']).toBe('articles');

    params.next(convertToParamMap({ sort: 'random' }));
    expect(list.sort).toBe('newest');
  });

  it('writes filters and page back to the URL, replacing the entry', () => {
    const list = setup();
    list.category = 'News';
    list.onSearch();
    list.onPage(2);
    expect(navigations).toEqual([
      { relativeTo: expect.anything(), queryParams: { q: null, category: 'News', language: null, tag: null, sort: null, page: null, size: null }, replaceUrl: true },
      { relativeTo: expect.anything(), queryParams: { q: null, category: 'News', language: null, tag: null, sort: null, page: 2, size: null }, replaceUrl: true },
    ] as never);
    params.next(convertToParamMap({ category: 'News', page: '2' }));
    expect(calls).toHaveLength(3); // initial + two actions, no extra for the echo
  });

  it('follows a URL change under the page', () => {
    const list = setup({ tag: 'go' });
    params.next(convertToParamMap({}));
    expect(list.tag).toBe('');
    expect(calls).toHaveLength(2);
  });

  it('drops a slower response for older filters', () => {
    const list = setup();
    list.search = 'a';
    list.onSearch();
    responses[1].next(result('new'));
    responses[0].next(result('old'));
    expect(list.feeds().map((f) => f.id)).toEqual(['new']);
  });

  it('returns to this catalogue page after signing in', () => {
    const list = setup();
    list.quickSubscribe(feed('a'));
    expect(navigations.at(-1)).toEqual({ queryParams: { redirect: '/?tag=x', subscribeFeed: 'a' } } as never);
  });
});
