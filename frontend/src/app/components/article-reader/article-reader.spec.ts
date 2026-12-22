import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ArticleReader } from './article-reader';
import { ArticleService } from '../../services/article';
import { AuthService } from '../../services/auth';
import { MeService } from '../../services/me';
import { Article, BookmarkState, BookmarkType } from '../../models';
import { ToastService } from '../../ui/toast/toast';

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
        { provide: ArticleService, useValue: { getArticle: () => of(ARTICLE) } },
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
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) } },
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
        { provide: ArticleService, useValue: { getArticle: () => of(ARTICLE) } },
        { provide: AuthService, useValue: { session: () => ({ user: {} }) } },
        { provide: MeService, useValue: me },
        { provide: ToastService, useValue: { danger: (t: string) => toasts.push(t) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) } },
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
        { provide: ArticleService, useValue: { getArticle: () => of(ARTICLE) } },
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
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'article-1' }) } },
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
