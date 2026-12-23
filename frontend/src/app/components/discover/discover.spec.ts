import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { Discover } from './discover';
import { DiscoverService } from '../../services/discover';
import { AuthService } from '../../services/auth';
import { SubscriptionService } from '../../services/subscription';
import { ToastService } from '../../ui/toast/toast';
import { Feed } from '../../models';

const feed: Feed = {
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
};

describe('Discover subscribe actions', () => {
  // Signed in by default; a test that needs signed-out sets this to null
  // *before* calling setup() — setup() itself must not touch it, or it would
  // clobber that override right back to signed-in.
  let session: { user: { id: string } } | null = { user: { id: 'user-1' } };
  let subs: {
    subscribeCalls: string[];
    markSubscribedCalls: string[];
    isSubscribed: (id: string) => boolean;
    isPending: (id: string) => boolean;
    subscribe: (id: string) => void;
    markSubscribed: (id: string) => void;
  };
  let navCalls: unknown[][];

  beforeEach(() => {
    session = { user: { id: 'user-1' } };
    sessionStorage.clear();
  });

  function setup(importByUrl?: () => ReturnType<DiscoverService['importByUrl']>) {
    subs = {
      subscribeCalls: [],
      markSubscribedCalls: [],
      isSubscribed: () => false,
      isPending: () => false,
      subscribe: (id) => subs.subscribeCalls.push(id),
      markSubscribed: (id) => subs.markSubscribedCalls.push(id),
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Discover],
      providers: [
        provideRouter([]),
        { provide: DiscoverService, useValue: { importByUrl: importByUrl ?? (() => of(feed)) } },
        { provide: AuthService, useValue: { session: () => session } },
        { provide: SubscriptionService, useValue: subs },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(Discover);
    fixture.detectChanges();

    navCalls = [];
    const router = TestBed.inject(Router);
    router.navigate = (commands: any, extras?: any) => {
      navCalls.push([commands, extras]);
      return Promise.resolve(true);
    };

    return fixture.componentInstance;
  }

  it('subscribeExisting sends a signed-out reader to log in first', () => {
    session = null;
    const page = setup();

    page.subscribeExisting('feed-1');

    expect(navCalls).toEqual([
      [['/login'], { queryParams: { redirect: '/discover', subscribeFeed: 'feed-1' } }],
    ]);
    expect(subs.subscribeCalls).toEqual([]);
  });

  it('subscribeExisting subscribes a signed-in reader directly', () => {
    const page = setup();

    page.subscribeExisting('feed-1');

    expect(subs.subscribeCalls).toEqual(['feed-1']);
  });

  it('marks the imported feed as subscribed for a signed-in importer, without a second API call', () => {
    const page = setup();

    page.importFeed({
      feed_url: feed.url,
      title: feed.title,
      website_url: null,
      already_exists: false,
      existing_feed_id: null,
    });

    expect(subs.markSubscribedCalls).toEqual(['feed-1']);
    expect(subs.subscribeCalls).toEqual([]);
  });

  it('importFeed stashes the URL and sends a signed-out reader to log in, without calling the backend', () => {
    session = null;
    let called = false;
    const page = setup(() => {
      called = true;
      return of(feed);
    });

    page.importFeed({
      feed_url: feed.url,
      title: feed.title,
      website_url: null,
      already_exists: false,
      existing_feed_id: null,
    });

    // Stashed in sessionStorage, not a query param — a query param would let
    // a crafted /login?importFeedUrl=... link trigger an import the reader
    // never asked for (Codex review on PR #52; see shared/pending-import.ts).
    // The nonce carried in the redirect must match the one just stashed, so
    // Login only resumes an import reached via *this* redirect.
    expect(navCalls.length).toBe(1);
    const [commands, extras] = navCalls[0] as [unknown, { queryParams: Record<string, string> }];
    expect(commands).toEqual(['/login']);
    expect(extras.queryParams['redirect']).toBe('/discover');
    const nonce = extras.queryParams['importNonce'];
    expect(nonce).toBeTruthy();
    expect(sessionStorage.getItem('driftread:pendingImportFeedUrl')).toBe(
      JSON.stringify({ url: feed.url, nonce }),
    );
    expect(called).toBe(false);
    expect(subs.markSubscribedCalls).toEqual([]);
  });

  it('does not mark subscribed for an import that resolves after switching accounts', () => {
    const pending = new Subject<Feed>();
    const page = setup(() => pending);

    page.importFeed({
      feed_url: feed.url,
      title: feed.title,
      website_url: null,
      already_exists: false,
      existing_feed_id: null,
    });

    session = { user: { id: 'user-2' } }; // switches before the response returns
    pending.next(feed);
    pending.complete();

    // The backend created this subscription for user-1, not whoever is
    // signed in when the (slow) response happens to arrive.
    expect(subs.markSubscribedCalls).toEqual([]);
  });
});

describe('Discover prefill and import links', () => {
  function setup(query: Record<string, string>, discover = vi.fn()) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Discover],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: DiscoverService, useValue: { discover, importByUrl: () => of(feed) } },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        {
          provide: SubscriptionService,
          useValue: { isSubscribed: () => false, isPending: () => false, markSubscribed: () => {} },
        },
        { provide: ToastService, useValue: { danger: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(Discover);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, discover };
  }

  it('prefills the URL from the link but never starts discovery by itself', () => {
    const { page, discover } = setup({ url: '  https://blog.example/  ' });
    expect(page.url).toBe('https://blog.example/');
    expect(discover).not.toHaveBeenCalled();
  });

  it('links an import to its reading stream and source page', () => {
    const candidate = {
      feed_url: feed.url,
      title: feed.title,
      website_url: null,
      already_exists: false,
      existing_feed_id: null,
    };
    const { fixture, page } = setup({}, vi.fn(() => of({ source_url: 'x', candidates: [candidate] })));
    page.url = 'https://example.com';
    page.run();
    page.importFeed(candidate);
    fixture.detectChanges();
    const hrefs = Array.from(fixture.nativeElement.querySelectorAll('.card-actions a') as NodeListOf<HTMLAnchorElement>).map(
      (a) => a.getAttribute('href'),
    );
    expect(hrefs).toEqual(['/me/stream?feed=feed-1', '/feeds/feed-1']);
  });

  it('lists the newest titles of a found feed before it is imported', () => {
    const candidate = {
      feed_url: feed.url,
      title: 'Blog',
      website_url: null,
      sample_titles: ['Latest post', 'Older post'],
      already_exists: false,
      existing_feed_id: null,
    };
    const { fixture, page } = setup({}, vi.fn(() => of({ source_url: 'x', candidates: [candidate] })));
    page.url = 'https://example.com';
    page.run();
    fixture.detectChanges();
    const list = fixture.nativeElement.querySelector('ul.samples') as HTMLElement;
    expect(list.getAttribute('aria-label')).toBe('「Blog」最近的文章');
    expect(Array.from(list.querySelectorAll('li')).map((li) => li.textContent?.trim())).toEqual(['Latest post', 'Older post']);
  });
});
