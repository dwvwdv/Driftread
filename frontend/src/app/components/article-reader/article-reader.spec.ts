import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ArticleReader } from './article-reader';
import { ArticleService } from '../../services/article';
import { AuthService } from '../../services/auth';
import { MeService } from '../../services/me';
import { ReadingStreamService } from '../../services/reading-stream';
import { ReadingProgressService } from '../../services/reading-progress';
import { ReaderTextSizeService } from '../../services/reader-text-size';
import { BookmarkListMemory } from '../../services/bookmark-list-memory';
import { SearchResultsMemory } from '../../services/search-results-memory';
import { DigestMemory, digestKey } from '../../services/digest-memory';
import { Article, BookmarkState, BookmarkType, FeedWithArticles } from '../../models';
import { ToastService } from '../../ui/toast/toast';

/** ArticleService's source page memory, for tests that don't exercise it. */
const noFeedPage = { restoreFeedPage: () => null, setFeedPageRead: () => {} };

const ARTICLE = {
  id: 'article-1',
  feed_id: 'feed-1',
  title: '測試文章',
  url: 'https://example.com/post',
  summary: null,
  author: null,
  published_at: null,
  content: '<p>內容</p>',
  fetched_at: '2026-08-01T00:00:00Z',
} as Article;

describe('ArticleReader session restore race', () => {
  it('loads bookmark state when the session arrives after the article', async () => {
    // AuthService restores the persisted session asynchronously and the article
    // is a public request, so the article routinely wins. Sampling session()
    // once in the article callback missed it and never retried.
    const session = signal<{ user: { id: string } } | null>(null);
    const state = new Subject<BookmarkState>();
    const marked: string[] = [];

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        { provide: ReadingStreamService, useValue: { items: () => [], markRead: () => undefined } },
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of(ARTICLE) } },
        { provide: AuthService, useValue: { session } },
        {
          provide: MeService,
          useValue: {
            markRead: (id: string) => {
              marked.push(id);
              return of(undefined);
            },
            bookmarkState: () => state,
            addBookmark: () => of(undefined),
            removeBookmark: () => of(undefined),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) }, paramMap: of(convertToParamMap({ id: 'article-1' })) },
        },
      ],
    });

    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();

    // Article has landed; session has not. Nothing signed-in should have run.
    expect(marked).toEqual([]);

    session.set({ user: { id: 'user-1' } });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(marked).toEqual(['article-1']);

    state.next({ favorite: true, read_later: false });
    expect(fixture.componentInstance.favorited()).toBe(true);
  });
});

describe('ArticleReader bookmark state', () => {
  /** The membership read is held open so the race window can be driven by hand. */
  let stateRead: Subject<BookmarkState>;
  let added: BookmarkType[];
  let removed: BookmarkType[];
  let addResult: () => Observable<undefined>;
  let toasts: string[];

  function setup() {
    stateRead = new Subject<BookmarkState>();
    added = [];
    removed = [];
    toasts = [];
    addResult = () => of(undefined);

    const me = {
      markRead: () => of(undefined),
      bookmarkState: () => stateRead,
      addBookmark: (_id: string, type: BookmarkType) => {
        added.push(type);
        return addResult();
      },
      removeBookmark: (_id: string, type: BookmarkType) => {
        removed.push(type);
        return of(undefined);
      },
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        { provide: ReadingStreamService, useValue: { items: () => [], markRead: () => undefined } },
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of(ARTICLE) } },
        { provide: AuthService, useValue: { session: () => ({ user: {} }) } },
        { provide: MeService, useValue: me },
        { provide: ToastService, useValue: { danger: (t: string) => toasts.push(t) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) }, paramMap: of(convertToParamMap({ id: 'article-1' })) },
        },
      ],
    });

    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return fixture;
  }

  it('applies the membership read when the reader has not touched anything', () => {
    const fixture = setup();

    stateRead.next({ favorite: true, read_later: false });

    expect(fixture.componentInstance.favorited()).toBe(true);
    expect(fixture.componentInstance.readLater()).toBe(false);
  });

  it('does not let a stale read undo a bookmark added while it was in flight', () => {
    const fixture = setup();
    const reader = fixture.componentInstance;

    // The buttons are live before the read lands: the user favourites now.
    reader.toggle('favorite');
    expect(added).toEqual(['favorite']);
    expect(reader.favorited()).toBe(true);

    // The read that started *before* the click now resolves, still reporting the
    // old state. Without the guard this reset the star to empty and left the UI
    // disagreeing with the server until a reload.
    stateRead.next({ favorite: false, read_later: false });

    expect(reader.favorited()).toBe(true);
  });

  it('still applies the read for the type that was not touched', () => {
    const fixture = setup();
    const reader = fixture.componentInstance;

    reader.toggle('favorite');
    stateRead.next({ favorite: false, read_later: true });

    expect(reader.favorited()).toBe(true);
    expect(reader.readLater()).toBe(true);
  });

  it('shows the toggle at once and rolls back with a message when the write fails', () => {
    const fixture = setup();
    const reader = fixture.componentInstance;
    const failure = new Subject<undefined>();
    addResult = () => failure;

    reader.toggle('read_later');
    expect(reader.readLater()).toBe(true);

    failure.error(new Error('offline'));

    expect(reader.readLater()).toBe(false);
    expect(toasts).toEqual(['無法加入稍後讀，請稍後再試。']);
  });

  it('ignores a second click while that type is still being written', () => {
    const fixture = setup();
    const reader = fixture.componentInstance;
    const write = new Subject<undefined>();
    addResult = () => write;

    reader.toggle('favorite');
    reader.toggle('favorite');
    expect(added).toEqual(['favorite']);
    expect(removed).toEqual([]);
    expect(reader.favorited()).toBe(true);

    write.next(undefined);
    write.complete();
    reader.toggle('favorite');
    expect(removed).toEqual(['favorite']);
    expect(reader.favorited()).toBe(false);
  });

  it('a failed write does not leave the type locked', () => {
    const fixture = setup();
    const reader = fixture.componentInstance;
    addResult = () => throwError(() => new Error('500'));

    reader.toggle('favorite');
    expect(reader.favorited()).toBe(false);

    addResult = () => of(undefined);
    reader.toggle('favorite');
    expect(reader.favorited()).toBe(true);
    expect(added).toEqual(['favorite', 'favorite']);
  });
});

describe('ArticleReader back link', () => {
  function setup(navigationId: number | undefined) {
    const backs: number[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        { provide: ReadingStreamService, useValue: { items: () => [], markRead: () => undefined } },
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of(ARTICLE) } },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: MeService, useValue: {} },
        {
          provide: Location,
          useValue: {
            getState: () => (navigationId === undefined ? null : { navigationId }),
            back: () => backs.push(1),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) }, paramMap: of(convertToParamMap({ id: 'article-1' })) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return { fixture, backs };
  }

  function click(init: MouseEventInit = {}): MouseEvent {
    return new MouseEvent('click', { button: 0, cancelable: true, ...init });
  }

  it('goes back in history when the reader came from inside the app', () => {
    const { fixture, backs } = setup(3);
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a.back');
    expect(link.textContent?.trim()).toBe('返回');

    const event = click();
    fixture.componentInstance.back(event);
    expect(backs).toEqual([1]);
    expect(event.defaultPrevented).toBe(true);
  });

  it('keeps the source link for a direct visit', () => {
    const { fixture, backs } = setup(1);
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a.back');
    expect(link.textContent?.trim()).toBe('返回信息源');

    const event = click();
    fixture.componentInstance.back(event);
    expect(backs).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('treats missing history state as a direct visit', () => {
    const { fixture } = setup(undefined);
    expect(fixture.componentInstance.canGoBack).toBe(false);
  });

  it('lets modified clicks open the source page', () => {
    const { fixture, backs } = setup(2);
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
      const event = click(init);
      fixture.componentInstance.back(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(backs).toEqual([]);
  });
});

describe('ArticleReader stream navigation', () => {
  let hasMore = false;
  let continued = 0;
  let streamSelected = signal<string | null>(null);
  const streamItem = (id: string, isRead = false) =>
    ({ id, feed_id: 'feed-1', title: `標題 ${id}`, url: `https://example.com/${id}`, is_read: isRead }) as const;

  function setup(items: ReturnType<typeof streamItem>[], signedIn = true) {
    const params = new BehaviorSubject(convertToParamMap({ id: 'b' }));
    const responses = new Map<string, Subject<Article>>();
    const navigations: { commands: unknown[]; extras: unknown }[] = [];
    const streamReads: string[] = [];
    const meReads: string[] = [];
    const streamItems = signal(items);
    continued = 0;
    streamSelected = signal<string | null>(null);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        {
          provide: ReadingStreamService,
          useValue: {
            items: streamItems,
            markRead: (id: string) => streamReads.push(id),
            hasMore: () => hasMore,
            loadingMore: () => false,
            continueLoaded: () => {
              continued++;
            },
            selectedId: streamSelected,
          },
        },
        {
          provide: ArticleService,
          useValue: {
            ...noFeedPage,
            getArticle: (id: string) => {
              const subject = new Subject<Article>();
              responses.set(id, subject);
              return subject;
            },
          },
        },
        { provide: AuthService, useValue: { session: () => (signedIn ? { user: {} } : null) } },
        {
          provide: MeService,
          useValue: {
            markRead: (id: string) => {
              meReads.push(id);
              return of(undefined);
            },
            bookmarkState: () => of({ favorite: false, read_later: false }),
          },
        },
        {
          provide: Router,
          useValue: {
            navigate: (commands: unknown[], extras: unknown) => {
              navigations.push({ commands, extras });
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: params.value }, paramMap: params },
        },
      ],
    });
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    const land = (id: string) => {
      responses.get(id)!.next({ ...ARTICLE, id, title: `標題 ${id}` });
      fixture.detectChanges();
    };
    return { fixture, reader: fixture.componentInstance, params, land, navigations, streamReads, meReads };
  }

  it('offers the neighbours from the stream and replaces history when moving', () => {
    const { fixture, reader, land, navigations } = setup([streamItem('a'), streamItem('b'), streamItem('c')]);
    land('b');
    expect(reader.prevInStream()?.id).toBe('a');
    expect(reader.nextInStream()?.id).toBe('c');
    const nav: HTMLElement = fixture.nativeElement.querySelector('nav.stream-nav');
    expect(nav.textContent).toContain('標題 a');
    expect(nav.textContent).toContain('標題 c');

    reader.goTo('c');
    expect(navigations).toEqual([{ commands: ['/articles', 'c'], extras: { replaceUrl: true } }]);
  });

  it('fetches the next stream page once when reading its last loaded article', () => {
    hasMore = true;
    try {
      const { land } = setup([streamItem('a'), streamItem('b')]);
      land('b');
      expect(continued).toBe(1);
    } finally {
      hasMore = false;
    }
  });

  it('does not page the stream when there is nothing more or the article is not last', () => {
    hasMore = true;
    try {
      const { land } = setup([streamItem('a'), streamItem('b'), streamItem('c')]);
      land('b');
      expect(continued).toBe(0);
    } finally {
      hasMore = false;
    }
    const { land } = setup([streamItem('a'), streamItem('b')]);
    land('b');
    expect(continued).toBe(0);
  });

  it('moves the stream selection to the article being read', () => {
    const { reader, land, params } = setup([streamItem('a'), streamItem('b'), streamItem('c')]);
    land('b');
    expect(streamSelected()).toBe('b');
    params.next(convertToParamMap({ id: 'c' }));
    land('c');
    expect(streamSelected()).toBe('c');
    void reader;
  });

  it('walks with j and k and leaves typing alone', () => {
    const { reader, land, navigations } = setup([streamItem('a'), streamItem('b'), streamItem('c')]);
    land('b');
    reader.onKeydown(new KeyboardEvent('keydown', { key: 'j' }));
    reader.onKeydown(new KeyboardEvent('keydown', { key: 'k' }));
    reader.onKeydown(new KeyboardEvent('keydown', { key: 'j', ctrlKey: true }));
    const input = document.createElement('input');
    const typed = new KeyboardEvent('keydown', { key: 'j' });
    Object.defineProperty(typed, 'target', { value: input });
    reader.onKeydown(typed);
    expect(navigations.map((n) => n.commands[1])).toEqual(['c', 'a']);
  });

  it('offers and jumps with n to the next unread article, skipping read ones', () => {
    const { reader, land, navigations, fixture } = setup([
      streamItem('a'),
      streamItem('b'),
      streamItem('c', true),
      streamItem('d'),
    ]);
    land('b');
    fixture.detectChanges();
    expect(reader.nextInStream()?.id).toBe('c');
    expect(reader.nextUnreadInStream()?.id).toBe('d');
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('nav.stream-nav .next-unread');
    expect(button.textContent).toContain('標題 d');

    reader.onKeydown(new KeyboardEvent('keydown', { key: 'n' }));
    expect(navigations.map((n) => n.commands[1])).toEqual(['d']);
  });

  it('n goes to the next article when that one is unread, and does nothing past the last unread', () => {
    const next = setup([streamItem('a'), streamItem('b'), streamItem('c')]);
    next.land('b');
    expect(next.reader.nextUnreadInStream()).toBeNull();
    next.reader.onKeydown(new KeyboardEvent('keydown', { key: 'n' }));
    expect(next.navigations.map((n) => n.commands[1])).toEqual(['c']);

    const none = setup([streamItem('a'), streamItem('b'), streamItem('c', true)]);
    none.land('b');
    none.reader.onKeydown(new KeyboardEvent('keydown', { key: 'n' }));
    expect(none.navigations).toEqual([]);
  });

  it('shows nothing for an article outside the stream or when signed out', () => {
    const outside = setup([streamItem('a')]);
    outside.land('b');
    expect(outside.fixture.nativeElement.querySelector('nav.stream-nav')).toBeNull();
    expect(outside.meReads).toEqual(['b']);

    const anonymous = setup([streamItem('a'), streamItem('b')], false);
    anonymous.land('b');
    expect(anonymous.reader.prevInStream()).toBeNull();
  });

  it('marks the read through the stream when the article is in it', () => {
    const { land, streamReads, meReads } = setup([streamItem('a'), streamItem('b')]);
    land('b');
    expect(streamReads).toEqual(['b']);
    expect(meReads).toEqual([]);
  });

  it('loads the next article on a route change and ignores the slower earlier one', () => {
    const { reader, params, land } = setup([streamItem('a'), streamItem('b'), streamItem('c')]);
    params.next(convertToParamMap({ id: 'c' }));
    land('c');
    land('b'); // the first request finishes last
    expect(reader.article()?.id).toBe('c');
    expect(reader.loading()).toBe(false);
  });
});

describe('ArticleReader body extras', () => {
  function render(article: Partial<Article>) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        { provide: ReadingStreamService, useValue: { items: () => [], markRead: () => undefined } },
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of({ ...ARTICLE, ...article }) } },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: MeService, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) }, paramMap: of(convertToParamMap({ id: 'article-1' })) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return fixture;
  }

  it('shows a reading time and opens the article\'s own links in a new tab', async () => {
    const fixture = render({
      content: '<p>' + '字'.repeat(800) + '</p><a href="https://elsewhere.example/">ref</a><img src="https://img.example/1.png">',
    });
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.meta')!.textContent).toContain('約 2 分鐘');
    expect(el.querySelector('.prose a')!.getAttribute('target')).toBe('_blank');
    expect(el.querySelector('.prose img')!.getAttribute('loading')).toBe('lazy');
  });

  it('names the tab after the article', () => {
    render({ title: '測試標題' });
    expect(TestBed.inject(Title).getTitle()).toBe('測試標題 — 漂流閱讀 Driftread');
  });

  it('names the source and links to its page, as text', () => {
    const fixture = render({ feed_title: '<b>某部落格</b>' });
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.meta a.feed');
    expect(link.textContent).toBe('<b>某部落格</b>');
    expect(link.querySelector('b')).toBeNull();
    expect(link.getAttribute('href')).toBe('/feeds/feed-1');
  });

  it('links the author to a search of this source for the name, as text', () => {
    const fixture = render({ author: 'Jane "JD" <i>Doe</i>' });
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.meta a.author');
    expect(link.textContent).toBe('Jane "JD" <i>Doe</i>');
    expect(link.querySelector('i')).toBeNull();
    const url = new URL(link.getAttribute('href') ?? '', 'https://x.example');
    expect(url.pathname).toBe('/search');
    expect(url.searchParams.get('q')).toBe('"Jane JD <i>Doe</i>"');
    expect(url.searchParams.get('feed')).toBe('feed-1');
  });

  it('leaves the source out when it has no name', () => {
    const fixture = render({ feed_title: null });
    expect(fixture.nativeElement.querySelector('.meta a.feed')).toBeNull();
  });

  it('scales the article text from the buttons and the +/- keys', () => {
    localStorage.removeItem('driftread_reader_text_scale');
    const fixture = render({});
    const el: HTMLElement = fixture.nativeElement;
    const article = () => el.querySelector<HTMLElement>('article.reader')!;
    const [shrink, grow] = Array.from(el.querySelectorAll<HTMLButtonElement>('.size button'));
    expect(article().style.getPropertyValue('--read-scale')).toBe('1');

    grow.click();
    fixture.detectChanges();
    expect(article().style.getPropertyValue('--read-scale')).toBe('1.15');

    fixture.componentInstance.onKeydown(new KeyboardEvent('keydown', { key: '+' }));
    fixture.componentInstance.onKeydown(new KeyboardEvent('keydown', { key: '=' }));
    fixture.detectChanges();
    expect(article().style.getPropertyValue('--read-scale')).toBe('1.3');
    expect(grow.disabled).toBe(true);

    shrink.click();
    fixture.componentInstance.onKeydown(new KeyboardEvent('keydown', { key: '-' }));
    fixture.detectChanges();
    expect(article().style.getPropertyValue('--read-scale')).toBe('1');
    localStorage.removeItem('driftread_reader_text_scale');
  });

  it('toggles a shortcut list with ? and the footer button, and closes it with Escape', () => {
    const fixture = render({});
    const el: HTMLElement = fixture.nativeElement;
    const reader = fixture.componentInstance;
    expect(el.querySelector('#reader-shortcuts')).toBeNull();

    reader.onKeydown(new KeyboardEvent('keydown', { key: '?' }));
    fixture.detectChanges();
    const panel = el.querySelector('#reader-shortcuts')!;
    // Signed out here, so the keys that need an account are not listed.
    expect(panel.textContent).toContain('在新分頁開啟原文');
    expect(panel.textContent).not.toContain('切換已讀');
    expect(el.querySelector('.foot .keys')!.getAttribute('aria-expanded')).toBe('true');

    reader.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el.querySelector('#reader-shortcuts')).toBeNull();

    el.querySelector<HTMLButtonElement>('.foot .keys')!.click();
    fixture.detectChanges();
    expect(el.querySelector('#reader-shortcuts')).not.toBeNull();
  });

  it('omits the reading time when there is no text', () => {
    const fixture = render({ content: null, summary: null });
    expect(fixture.nativeElement.querySelector('.meta').textContent).not.toContain('分鐘');
  });
});

describe('ArticleReader read toggle', () => {
  function setup(inStream: boolean, unreadResult: () => Observable<undefined> = () => of(undefined)) {
    const calls: string[] = [];
    const toasts: string[] = [];
    const streamItems = signal(inStream ? [{ id: 'article-1', title: 't', is_read: false }] : []);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        {
          provide: ReadingStreamService,
          useValue: {
            items: streamItems,
            isPending: () => false,
            markRead: (id: string) => calls.push(`stream:read:${id}`),
            markUnread: (id: string) => calls.push(`stream:unread:${id}`),
            hasMore: () => false,
            loadingMore: () => false,
            continueLoaded: () => {},
            selectedId: signal<string | null>(null),
          },
        },
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of(ARTICLE) } },
        { provide: AuthService, useValue: { session: () => ({ user: {} }) } },
        {
          provide: MeService,
          useValue: {
            markRead: (id: string) => {
              calls.push(`me:read:${id}`);
              return of(undefined);
            },
            markUnread: (id: string) => {
              calls.push(`me:unread:${id}`);
              return unreadResult();
            },
            bookmarkState: () => of({ favorite: false, read_later: false }),
            addBookmark: (id: string, type: string) => {
              calls.push(`me:add:${type}`);
              return of(undefined);
            },
            removeBookmark: () => of(undefined),
          },
        },
        { provide: ToastService, useValue: { danger: (t: string) => toasts.push(t) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) }, paramMap: of(convertToParamMap({ id: 'article-1' })) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return { fixture, reader: fixture.componentInstance, calls, toasts };
  }

  it('reads as read once opened and marks unread outside the stream', () => {
    const { fixture, reader, calls } = setup(false);
    expect(reader.isRead()).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('標為未讀');
    reader.toggleRead();
    expect(reader.isRead()).toBe(false);
    expect(calls).toEqual(['me:read:article-1', 'me:unread:article-1']);
  });

  it('goes through the stream when the article is in it', () => {
    const { reader, calls } = setup(true);
    reader.toggleRead();
    expect(calls).toEqual(['stream:read:article-1', 'stream:unread:article-1']);
  });

  it('rolls back and says so when marking unread fails', () => {
    const { reader, toasts } = setup(false, () => throwError(() => ({ status: 500 })));
    reader.toggleRead();
    expect(reader.isRead()).toBe(true);
    expect(toasts).toEqual(['標記未讀失敗']);
  });

  it('maps m and s', () => {
    const { reader, calls } = setup(false);
    reader.onKeydown(new KeyboardEvent('keydown', { key: 'm' }));
    reader.onKeydown(new KeyboardEvent('keydown', { key: 's' }));
    expect(calls).toEqual(['me:read:article-1', 'me:unread:article-1', 'me:add:read_later']);
    expect(reader.readLater()).toBe(true);
  });

  it('maps f to 收藏', () => {
    const { reader, calls } = setup(false);
    reader.onKeydown(new KeyboardEvent('keydown', { key: 'f' }));
    expect(calls).toContain('me:add:favorite');
    expect(reader.favorited()).toBe(true);
  });

  it('v opens only an http(s) original in a new tab', () => {
    const { reader } = setup(false);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const event = new KeyboardEvent('keydown', { key: 'v', cancelable: true });
    reader.onKeydown(event);
    expect(open).toHaveBeenCalledWith(reader.article()!.url, '_blank', 'noopener,noreferrer');
    expect(event.defaultPrevented).toBe(true);

    open.mockClear();
    reader.article.set({ ...reader.article()!, url: 'javascript:alert(1)' });
    reader.onKeydown(new KeyboardEvent('keydown', { key: 'v' }));
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});

describe('ArticleReader missing article', () => {
  function render(status: number) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        provideRouter([]),
        { provide: ReadingStreamService, useValue: { items: () => [], markRead: () => undefined } },
        {
          provide: ArticleService,
          useValue: { ...noFeedPage, getArticle: () => throwError(() => new HttpErrorResponse({ status })) },
        },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: MeService, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'gone' }) }, paramMap: of(convertToParamMap({ id: 'gone' })) },
        },
      ],
    });
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('says a removed article is gone instead of offering a retry', () => {
    const el = render(404);
    expect(el.textContent).toContain('找不到這篇文章');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === '重試')).toBe(false);
    expect(el.querySelector('a[href="/me/stream"]')).not.toBeNull();
    expect(TestBed.inject(Title).getTitle()).toContain('找不到文章');
  });

  it('still offers a retry for a server error', () => {
    const el = render(500);
    expect(el.textContent).toContain('無法載入文章');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === '重試')).toBe(true);
  });
});


describe('ArticleReader walking a source page', () => {
  const row = (id: string, isRead = false) => ({
    id,
    feed_id: 'feed-1',
    title: `標題 ${id}`,
    url: `https://example.com/${id}`,
    summary: null,
    author: null,
    published_at: null,
    fetched_at: '2026-08-01T00:00:00Z',
    is_read: isRead,
    is_bookmarked: false,
  });

  let pageCalls: { feedId: string; cursor: string | null | undefined }[] = [];
  const setupAt = (opened: string, cursor: string) => setup(opened, null, 'feed', undefined, undefined, cursor);

  function setup(
    opened: string,
    owner: string | null,
    walk: string | null = 'feed',
    lists?: BookmarkListMemory,
    search?: { key: string; results: SearchResultsMemory },
    nextCursor: string | null = null,
    digest?: { key: string; digests: DigestMemory },
  ) {
    const navigations: unknown[][] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ReadingStreamService,
          useValue: {
            items: () => [],
            markRead: () => undefined,
            hasMore: () => false,
            loadingMore: () => false,
            isPending: () => false,
            selectedId: signal(null),
          },
        },
        { provide: AuthService, useValue: { session: () => (owner ? { user: { id: owner } } : null) } },
        {
          provide: MeService,
          useValue: {
            markRead: () => of(undefined),
            markUnread: () => of(undefined),
            bookmarkState: () => of({ favorite: false, read_later: true }),
            removeBookmark: () => of(undefined),
            listBookmarksPage: () => of({ items: [row('z')], next_cursor: null }),
          },
        },
        {
          provide: Router,
          useValue: {
            navigate: (commands: unknown[], extras: unknown) => {
              navigations.push([...commands, extras]);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ id: opened })) },
        },
        {
          provide: Location,
          useValue: { getState: () => ({ navigationId: 2, walk, key: search?.key ?? digest?.key }), back: () => {} },
        },
        ...(lists ? [{ provide: BookmarkListMemory, useValue: lists }] : []),
        ...(search ? [{ provide: SearchResultsMemory, useValue: search.results }] : []),
        ...(digest ? [{ provide: DigestMemory, useValue: digest.digests }] : []),
      ],
    });
    const service = TestBed.inject(ArticleService);
    service.rememberFeedPage({
      feedId: 'feed-1',
      owner,
      feed: { id: 'feed-1', title: 'Feed' } as FeedWithArticles,
      articles: [row('a'), row('b'), row('c', true), row('d')],
      nextCursor,
    });
    pageCalls = [];
    vi.spyOn(service, 'getArticles').mockImplementation((feedId: string, cursor?: string | null) => {
      pageCalls.push({ feedId, cursor });
      return of({ items: [row('d'), row('e')], next_cursor: null });
    });
    vi.spyOn(service, 'getArticle').mockImplementation((id: string) =>
      of({ ...ARTICLE, id, title: `標題 ${id}` }),
    );
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return { fixture, service, navigations, root: fixture.nativeElement as HTMLElement };
  }

  it('offers the neighbouring articles of the source page, signed out too', () => {
    const { root, navigations } = setup('b', null);
    const nav = root.querySelector('nav.stream-nav');
    expect(nav?.getAttribute('aria-label')).toBe('這個來源中的上一篇與下一篇');
    expect(root.querySelector('.prev .title')?.textContent).toBe('標題 a');
    expect(root.querySelector('.next .title')?.textContent).toBe('標題 c');
    // c is already read, so n offers d.
    expect(root.querySelector('.next-unread .title')?.textContent).toBe('標題 d');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
    expect(navigations).toEqual([['/articles', 'c', { replaceUrl: true, state: { walk: 'feed' } }]]);
  });

  it('marks the row read on the remembered page when signed in', () => {
    const { service } = setup('b', 'user-1');
    const rows = service.restoreFeedPage('feed-1', 'user-1')!.articles;
    expect(rows.find((a) => a.id === 'b')?.is_read).toBe(true);
    expect(rows.find((a) => a.id === 'a')?.is_read).toBe(false);
  });

  it('drops a 稍後讀 removed here from the remembered bookmarks list', () => {
    const { fixture } = setup('b', 'user-1');
    const lists = TestBed.inject(BookmarkListMemory);
    lists.remember('read_later', 'user-1', { items: [row('a'), row('b')], nextCursor: null });
    fixture.componentInstance.toggle('read_later');
    expect(lists.restore('read_later', 'user-1')?.items.map((a) => a.id)).toEqual(['a']);
  });

  it('walks the bookmarks tab the article was opened from', () => {
    const lists = new BookmarkListMemory();
    lists.remember('read_later', null, { items: [row('x'), row('b'), row('y')], nextCursor: null });
    const { root } = setup('b', null, 'read_later', lists);
    expect(root.querySelector('nav.stream-nav')?.getAttribute('aria-label')).toBe('稍後閱讀中的上一篇與下一篇');
    expect(root.querySelector('.prev .title')?.textContent).toBe('標題 x');
    expect(root.querySelector('.next .title')?.textContent).toBe('標題 y');
    expect(root.querySelector('.next-unread')).toBeNull();
  });

  it('walks the search results the article was opened from, and marks them read', () => {
    const results = new SearchResultsMemory();
    const key = 'articles\u0000rust\u0000\u0000all';
    const hit = (id: string) => ({ ...row(id), feed_title: 'Feed', snippet: null, rank: 1 });
    results.remember(key, 'user-1', { kind: 'articles', items: [hit('x'), hit('b'), hit('y')], cursor: null });
    const { root, navigations } = setup('b', 'user-1', 'search', undefined, { key, results });
    expect(root.querySelector('nav.stream-nav')?.getAttribute('aria-label')).toBe('搜尋結果中的上一篇與下一篇');
    expect(root.querySelector('.next .title')?.textContent).toBe('標題 y');
    const page = results.restore(key, 'user-1');
    expect(page?.kind === 'articles' && page.items.find((a) => a.id === 'b')?.is_read).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
    expect(navigations).toEqual([['/articles', 'y', { replaceUrl: true, state: { walk: 'search', key } }]]);
  });

  it('fetches the next page of the source page on its last loaded article', () => {
    const { fixture, service, root } = setupAt('d', 'cursor-1');
    expect(pageCalls).toEqual([{ feedId: 'feed-1', cursor: 'cursor-1' }]);
    fixture.detectChanges();
    expect(root.querySelector('.next .title')?.textContent).toBe('標題 e');
    const memo = service.restoreFeedPage('feed-1', null)!;
    expect(memo.articles.map((a) => a.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(memo.nextCursor).toBeNull();
  });

  it('fetches the next page of a bookmarks tab on its last loaded article', () => {
    const lists = new BookmarkListMemory();
    lists.remember('favorite', null, { items: [row('x'), row('b')], nextCursor: 'c1' });
    const { fixture, root } = setup('b', null, 'favorite', lists);
    fixture.detectChanges();
    expect(root.querySelector('.next .title')?.textContent).toBe('標題 z');
    expect(lists.restore('favorite', null)?.items.map((a) => a.id)).toEqual(['x', 'b', 'z']);
  });

  it('fetches the next page of search results on the last loaded one', () => {
    const results = new SearchResultsMemory();
    const key = 'articles\u0000rust\u0000\u0000all';
    const hit = (id: string) => ({ ...row(id), feed_title: 'Feed', snippet: null, rank: 1 });
    const asked: string[] = [];
    results.remember(key, null, {
      kind: 'articles',
      items: [hit('x'), hit('b')],
      cursor: 'c1',
      more: (cursor) => {
        asked.push(cursor);
        return of({ items: [hit('q')], next_cursor: null });
      },
    });
    const { fixture, root } = setup('b', null, 'search', undefined, { key, results });
    fixture.detectChanges();
    expect(asked).toEqual(['c1']);
    expect(root.querySelector('.next .title')?.textContent).toBe('標題 q');
    expect(results.restore(key, null)?.cursor).toBeNull();
  });

  it('walks the day of 每日閱讀 the article was opened from', () => {
    const digests = new DigestMemory();
    const key = digestKey('2026-10-09', 'UTC');
    const day = (id: string, isRead = false) => ({ id, title: `標題 ${id}`, summary: null, feed_title: 'Feed', is_read: isRead });
    digests.remember(key, 'user-1', {
      date: '2026-10-09',
      timezone: 'UTC',
      items: [day('a'), day('b'), day('c', true), day('d')],
      truncated: false,
    });
    const { root } = setup('b', 'user-1', 'digest', undefined, undefined, null, { key, digests });
    expect(root.querySelector('nav.stream-nav')?.getAttribute('aria-label')).toBe('每日閱讀中的上一篇與下一篇');
    expect(root.querySelector('.prev .title')?.textContent).toBe('標題 a');
    expect(root.querySelector('.next .title')?.textContent).toBe('標題 c');
    expect(root.querySelector('.next-unread .title')?.textContent).toBe('標題 d');
    // Opening it signed in marks it read on the remembered day too.
    expect(digests.restore(key, 'user-1')?.items[1].is_read).toBe(true);
  });

  it('offers no list neighbours to an article opened from elsewhere', () => {
    const { root } = setup('b', null, null);
    expect(root.querySelector('nav.stream-nav')).toBeNull();
  });

  it('shows no neighbours for an article the source page did not list', () => {
    const { root } = setup('z', null);
    expect(root.querySelector('nav.stream-nav')).toBeNull();
  });
});

describe('ArticleReader reading progress', () => {
  function setup(saved: number | null) {
    const saves: { owner: string | null; id: string; fraction: number }[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        provideRouter([]),
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of(ARTICLE) } },
        {
          provide: ReadingStreamService,
          useValue: { items: () => [], hasMore: () => false, loadingMore: () => false, selectedId: signal(null) },
        },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: MeService, useValue: {} },
        {
          provide: ReadingProgressService,
          useValue: {
            get: () => saved,
            save: (owner: string | null, id: string, fraction: number) => saves.push({ owner, id, fraction }),
          },
        },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: ARTICLE.id })) } },
      ],
    });
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return { fixture, saves, root: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => vi.restoreAllMocks());

  it('offers to continue from the saved place and scrolls there on request', () => {
    const { fixture, root } = setup(0.4);
    const button = root.querySelector<HTMLButtonElement>('.resume button')!;
    expect(button.textContent).toContain('約 40%');
    expect(button.textContent).toContain('剩約 1 分鐘');
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(2000);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1000);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    button.click();
    fixture.detectChanges();
    expect(scrollTo).toHaveBeenCalledWith({ top: 400 });
    expect(root.querySelector('.resume')).toBeNull();
  });

  it('offers nothing for an article without a saved place', () => {
    const { root } = setup(null);
    expect(root.querySelector('.resume')).toBeNull();
  });

  it('sets the reading column in 黑體 when chosen', () => {
    localStorage.removeItem('driftread_reader_font');
    const { fixture, root } = setup(null);
    const column = () => root.querySelector<HTMLElement>('article.reader')!.style.getPropertyValue('--font-read');
    expect(column()).toBe('');
    TestBed.inject(ReaderTextSizeService).toggleFont();
    fixture.detectChanges();
    expect(column()).toBe('var(--font-sans)');
    localStorage.removeItem('driftread_reader_font');
  });

  it('saves the place as the reader scrolls, only on real movement', () => {
    const { fixture, saves } = setup(null);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1000);
    const scrollY = vi.spyOn(window, 'scrollY', 'get');
    scrollY.mockReturnValue(1000);
    fixture.componentInstance.onScroll();
    scrollY.mockReturnValue(1010);
    fixture.componentInstance.onScroll();
    scrollY.mockReturnValue(1200);
    fixture.componentInstance.onScroll();
    expect(saves).toEqual([
      { owner: null, id: ARTICLE.id, fraction: 0.5 },
      { owner: null, id: ARTICLE.id, fraction: 0.6 },
    ]);
    // The bar along the top follows every move, saved or not.
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.progress')?.style.transform).toBe(
      'scaleX(0.6)',
    );
  });
});

describe('ArticleReader share', () => {
  function setup() {
    const toasts: string[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        provideRouter([]),
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of(ARTICLE) } },
        {
          provide: ReadingStreamService,
          useValue: { items: () => [], hasMore: () => false, loadingMore: () => false, selectedId: signal(null) },
        },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: MeService, useValue: {} },
        { provide: ToastService, useValue: { info: (t: string) => toasts.push(t), danger: (t: string) => toasts.push(t) } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: ARTICLE.id })) } },
      ],
    });
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return { fixture, toasts };
  }

  // jsdom has no clipboard; define one per test and take it away after.
  const setClipboard = (value: unknown) =>
    Object.defineProperty(navigator, 'clipboard', { value, configurable: true });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (navigator as { clipboard?: unknown }).clipboard;
  });

  it('copies the original link where the browser has no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    const { fixture, toasts } = setup();
    expect(fixture.componentInstance.canShare).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('.share')?.textContent?.trim()).toBe('複製連結');
    await fixture.componentInstance.share();
    expect(writeText).toHaveBeenCalledWith('https://example.com/post');
    expect(toasts).toEqual(['已複製原文連結']);
  });

  it('says so when the link cannot be copied', async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error('denied')) });
    const { fixture, toasts } = setup();
    await fixture.componentInstance.share();
    expect(toasts).toEqual(['無法複製連結']);
  });

  it('uses the share sheet where there is one, and a closed sheet is no error', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      const { fixture, toasts } = setup();
      expect(fixture.componentInstance.canShare).toBe(true);
      await fixture.componentInstance.share();
      expect(share).toHaveBeenCalledWith({ title: ARTICLE.title, url: 'https://example.com/post' });
      expect(toasts).toEqual([]);
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });
});

describe('ArticleReader back with u', () => {
  function setup(navigationId: number) {
    const backs: number[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ArticleReader],
      providers: [
        provideRouter([]),
        { provide: ArticleService, useValue: { ...noFeedPage, getArticle: () => of(ARTICLE) } },
        {
          provide: ReadingStreamService,
          useValue: { items: () => [], hasMore: () => false, loadingMore: () => false, selectedId: signal(null) },
        },
        { provide: AuthService, useValue: { session: () => null } },
        { provide: MeService, useValue: {} },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: ARTICLE.id })) } },
        { provide: Location, useValue: { getState: () => ({ navigationId }), back: () => backs.push(1) } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ArticleReader);
    fixture.detectChanges();
    return { backs, navigate };
  }

  afterEach(() => vi.restoreAllMocks());

  it('goes back to the list it was opened from', () => {
    const { backs, navigate } = setup(3);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u' }));
    expect(backs).toEqual([1]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the source page when there is nothing to go back to', () => {
    const { backs, navigate } = setup(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u' }));
    expect(backs).toEqual([]);
    expect(navigate).toHaveBeenCalledWith(['/feeds', 'feed-1']);
  });
});
