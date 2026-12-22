import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Navigation, RouterLink, convertToParamMap, provideRouter, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import { Subject, of, throwError } from 'rxjs';
import { BookmarkListMemory } from '../../services/bookmark-list-memory';
import { ReadingProgressService } from '../../services/reading-progress';
import { Bookmarks } from './bookmarks';
import { ConfirmService } from '../../ui/confirm/confirm';
import { AuthService } from '../../services/auth';
import { MeService } from '../../services/me';
import { ToastService } from '../../ui/toast/toast';
import { ReadEvents } from '../../services/read-events';
import { ArticleSummary, BookmarkType, PaginatedBookmarks } from '../../models';

const article = (i: number): ArticleSummary => ({
  id: `article-${i}`,
  feed_id: 'feed-1',
  title: `文章 ${i}`,
  url: `https://example.com/${i}`,
  summary: null,
  author: null,
  published_at: null,
});

describe('Bookmarks tab scoping', () => {
  /** Held open so a delete can be left in flight across a tab switch. */
  let deletion: Subject<void>;
  let lists: Record<BookmarkType, ArticleSummary[]>;

  function setup() {
    deletion = new Subject<void>();
    lists = {
      favorite: [article(1), article(2)],
      // The same article is in both lists — the backend allows that.
      read_later: [article(1), article(3)],
    };

    const me = {
      listBookmarksPage: (type: BookmarkType) =>
        of({ items: lists[type], next_cursor: null } as PaginatedBookmarks),
      removeBookmark: () => deletion,
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Bookmarks],
      providers: [
        provideRouter([]),
        // Needs a real user.id: the load effect keys on it so that switching
        // accounts reloads rather than showing the previous user's list.
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: MeService, useValue: me },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });

    const fixture = TestBed.createComponent(Bookmarks);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('removes the row when the reader stays on the originating tab', () => {
    const page = setup();
    page.remove(article(1));
    deletion.next();

    expect(page.items().map((a) => a.id)).toEqual(['article-2']);
  });

  it('does not touch the other tab when the delete lands after a switch', () => {
    const page = setup();

    // Delete a favourite, then move to 稍後閱讀 before it resolves.
    page.remove(article(1));
    page.onTab(1);
    expect(page.items().map((a) => a.id)).toEqual(['article-1', 'article-3']);

    deletion.next();

    // article-1 is still a valid read-later entry; only the favourite went.
    expect(page.items().map((a) => a.id)).toEqual(['article-1', 'article-3']);
  });
});

describe('Bookmarks paging', () => {
  let requests: { type: BookmarkType; cursor: string | null; reply: Subject<PaginatedBookmarks> }[];
  let removeReadCalls: BookmarkType[];

  function setup() {
    requests = [];
    removeReadCalls = [];
    const me = {
      listBookmarksPage: (type: BookmarkType, cursor: string | null = null) => {
        const reply = new Subject<PaginatedBookmarks>();
        requests.push({ type, cursor, reply });
        return reply;
      },
      removeBookmark: () => of(undefined),
      removeReadBookmarks: (type: BookmarkType) => {
        removeReadCalls.push(type);
        return of({ removed: 1 });
      },
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Bookmarks],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: MeService, useValue: me },
        { provide: ConfirmService, useValue: { ask: () => Promise.resolve(true) } },
        {
          provide: ToastService,
          useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} },
        },
      ],
    });
    const fixture = TestBed.createComponent(Bookmarks);
    fixture.detectChanges();
    return { page: fixture.componentInstance, fixture };
  }

  it('loads the next page with the cursor and appends it', () => {
    const { page, fixture } = setup();
    requests[0].reply.next({ items: [article(1), article(2)], next_cursor: 'c1' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('載入更多');

    page.loadMore();
    page.loadMore(); // ignored while the first is in flight
    expect(requests.map((r) => r.cursor)).toEqual([null, 'c1']);

    requests[1].reply.next({ items: [article(2), article(3)], next_cursor: null });
    fixture.detectChanges();
    expect(page.items().map((a) => a.id)).toEqual(['article-1', 'article-2', 'article-3']);
    expect(page.nextCursor()).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('載入更多');
  });

  it('names each saved article\'s source and the article each 移除 is for', () => {
    const { fixture } = setup();
    requests[0].reply.next({
      items: [{ ...article(1), feed_title: '<i>某部落格</i>' }, { ...article(2), feed_title: null }],
      next_cursor: null,
    });
    fixture.detectChanges();
    const links: HTMLAnchorElement[] = Array.from(fixture.nativeElement.querySelectorAll('a.feed'));
    expect(links.length).toBe(1);
    expect(links[0].textContent).toBe('<i>某部落格</i>');
    expect(links[0].querySelector('i')).toBeNull();
    expect(links[0].getAttribute('href')).toBe(`/feeds/${article(1).feed_id}`);
    const remove: HTMLButtonElement = fixture.nativeElement.querySelector('[rowMeta] button');
    expect(remove.getAttribute('aria-label')).toBe(`移除「${article(1).title}」`);
  });

  it('dims read articles and marks one read when it is opened', () => {
    const { page, fixture } = setup();
    requests[0].reply.next({ items: [{ ...article(1), is_read: true }, article(2)], next_cursor: null });
    fixture.detectChanges();
    const titles = (): HTMLAnchorElement[] => Array.from(fixture.nativeElement.querySelectorAll('a[rowTitle]'));
    expect(titles().map((a) => a.classList.contains('is-read'))).toEqual([true, false]);

    page.opened(page.items()[1]);
    fixture.detectChanges();
    expect(titles().map((a) => a.classList.contains('is-read'))).toEqual([true, true]);
  });

  it('offers 移出已讀的 on 稍後讀 when a row is read, and reloads after it', async () => {
    const { page, fixture } = setup();
    requests[0].reply.next({ items: [{ ...article(1), is_read: true }], next_cursor: null });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.bulk')).toBeNull(); // 收藏 tab

    page.onTab(1);
    requests[1].reply.next({ items: [{ ...article(1), is_read: true }, article(2)], next_cursor: null });
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.bulk button');
    expect(button.textContent?.trim()).toBe('移出已讀的');

    await page.removeRead();
    expect(removeReadCalls).toEqual(['read_later']);
    expect(requests.map((r) => r.type)).toEqual(['favorite', 'read_later', 'read_later']);
  });

  it('drops a page that lands after a tab switch', () => {
    const { page } = setup();
    requests[0].reply.next({ items: [article(1)], next_cursor: 'c1' });
    page.loadMore();
    page.onTab(1);
    expect(requests.map((r) => r.type)).toEqual(['favorite', 'favorite', 'read_later']);

    // The favourites page arrives late; the read-later list must not absorb it.
    requests[1].reply.next({ items: [article(9)], next_cursor: null });
    requests[2].reply.next({ items: [article(3)], next_cursor: null });
    expect(page.items().map((a) => a.id)).toEqual(['article-3']);
    expect(page.loadingMore()).toBe(false);
  });

  it('ignores a first page from the previous tab that lands after the new one', () => {
    const { page } = setup();
    page.onTab(1);
    requests[1].reply.next({ items: [article(3)], next_cursor: null });
    requests[0].reply.next({ items: [article(1)], next_cursor: 'c1' });
    expect(page.items().map((a) => a.id)).toEqual(['article-3']);
    expect(page.nextCursor()).toBeNull();
  });

  it('shows a failed tab as an error with a retry, not as the other tab or an empty list', () => {
    const { page, fixture } = setup();
    requests[0].reply.next({ items: [article(1)], next_cursor: null });
    page.onTab(1);
    requests[1].reply.error({ status: 500 });
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(page.items()).toEqual([]);
    expect(text).not.toContain(article(1).title);
    expect(text).not.toContain('稍後閱讀清單是空的');
    expect(page.error()).toBeTruthy();

    const retry = [...fixture.nativeElement.querySelectorAll('button')].find(
      (b: HTMLButtonElement) => b.textContent?.trim() === '重試',
    ) as HTMLButtonElement;
    retry.click();
    expect(requests[2].type).toBe('read_later');
    requests[2].reply.next({ items: [article(3)], next_cursor: null });
    fixture.detectChanges();
    expect(page.error()).toBe('');
    expect(fixture.nativeElement.textContent).toContain(article(3).title);
  });
});

describe('Bookmarks tab in the URL', () => {
  function setup(query: Record<string, string>) {
    const types: BookmarkType[] = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Bookmarks],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        {
          provide: MeService,
          useValue: {
            listBookmarksPage: (type: BookmarkType) => {
              types.push(type);
              return of({ items: [], next_cursor: null });
            },
          },
        },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Bookmarks);
    fixture.detectChanges();
    return { page: fixture.componentInstance, types, navigate };
  }

  it('opens on 稍後閱讀 from ?tab=later, so returning from an article keeps the tab', () => {
    const { page, types } = setup({ tab: 'later' });
    expect(page.tabIndex()).toBe(1);
    expect(types).toEqual(['read_later']);
  });

  it('writes the tab back without adding history, leaving 收藏 out', () => {
    const { page, navigate } = setup({});
    expect(page.tabIndex()).toBe(0);
    page.onTab(1);
    expect(navigate.mock.calls.at(-1)?.[1]).toMatchObject({ queryParams: { tab: 'later' }, replaceUrl: true });
    page.onTab(0);
    expect(navigate.mock.calls.at(-1)?.[1]?.queryParams).toEqual({ tab: null });
  });
});

describe('Bookmarks back from an article', () => {
  let memory: BookmarkListMemory;
  let calls: { type: BookmarkType; cursor: string | null; limit: number | undefined }[];
  let firstPage: ArticleSummary[];
  let refreshResult: () => ReturnType<MeService['listBookmarksPage']>;

  beforeEach(() => {
    memory = new BookmarkListMemory();
    firstPage = [article(1), article(2)];
    refreshResult = () => of({ items: [article(2)], next_cursor: null } as PaginatedBookmarks);
  });

  function render(history: boolean) {
    calls = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Bookmarks],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        { provide: BookmarkListMemory, useValue: memory },
        {
          provide: MeService,
          useValue: {
            listBookmarksPage: (type: BookmarkType, cursor: string | null = null, limit?: number) => {
              calls.push({ type, cursor, limit });
              if (limit !== undefined) return refreshResult();
              return cursor
                ? of({ items: [article(3)], next_cursor: null } as PaginatedBookmarks)
                : of({ items: firstPage, next_cursor: 'cursor-1' } as PaginatedBookmarks);
            },
          },
        },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue(
      history ? ({ trigger: 'popstate', extras: {} } as Navigation) : null,
    );
    const fixture = TestBed.createComponent(Bookmarks);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the loaded pages at once, then re-reads them in one request', () => {
    const refresh = new Subject<PaginatedBookmarks>();
    refreshResult = () => refresh;
    const first = render(false);
    first.componentInstance.loadMore();
    first.detectChanges();
    first.destroy();

    const back = render(true);
    expect(back.componentInstance.items().map((a) => a.id)).toEqual(['article-1', 'article-2', 'article-3']);
    expect(calls).toEqual([{ type: 'favorite', cursor: null, limit: 3 }]);

    // article-1 was removed elsewhere in the meantime.
    refresh.next({ items: [article(2), article(3)], next_cursor: null });
    expect(back.componentInstance.items().map((a) => a.id)).toEqual(['article-2', 'article-3']);
  });

  it('keeps the restored rows when the refresh fails', () => {
    refreshResult = () => throwError(() => new Error('offline'));
    render(false).destroy();
    const back = render(true);
    expect(back.componentInstance.items().map((a) => a.id)).toEqual(['article-1', 'article-2']);
    expect(back.componentInstance.error()).toBe('');
  });

  it('tells the reader which tab an article was opened from', () => {
    const fixture = render(false);
    const link = fixture.debugElement.query(By.css('a[rowTitle]')).injector.get(RouterLink);
    expect(link.state).toEqual({ walk: 'favorite' });
  });

  it('loads fresh when opened from a link', () => {
    render(false).destroy();
    render(false);
    expect(calls).toEqual([{ type: 'favorite', cursor: null, limit: undefined }]);
  });
});

describe('BookmarkListMemory', () => {
  const page = { items: [article(1), article(2)], nextCursor: null };

  it('drops a bookmark removed elsewhere from the remembered list', () => {
    const memory = new BookmarkListMemory();
    memory.remember('read_later', 'user-1', page);
    memory.changed('read_later', 'user-1', 'article-1', false);
    expect(memory.restore('read_later', 'user-1')?.items.map((a) => a.id)).toEqual(['article-2']);
  });

  it('forgets the list when a bookmark of that kind is added', () => {
    const memory = new BookmarkListMemory();
    memory.remember('favorite', 'user-1', page);
    memory.changed('favorite', 'user-1', 'article-9', true);
    expect(memory.restore('favorite', 'user-1')).toBeNull();
  });

  it('leaves the other kind of list alone', () => {
    const memory = new BookmarkListMemory();
    memory.remember('favorite', 'user-1', page);
    memory.changed('read_later', 'user-1', 'article-1', false);
    expect(memory.restore('favorite', 'user-1')?.items).toHaveLength(2);
  });
});

describe('Bookmarks reading progress', () => {
  it('marks a saved article the reader left half read', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Bookmarks],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        {
          provide: MeService,
          useValue: {
            listBookmarksPage: () => of({ items: [article(1), article(2)], next_cursor: null } as PaginatedBookmarks),
          },
        },
        {
          provide: ReadingProgressService,
          useValue: { get: (owner: string | null, id: string) => (owner === 'user-1' && id === 'article-2' ? 0.42 : null) },
        },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {} } },
      ],
    });
    const fixture = TestBed.createComponent(Bookmarks);
    fixture.detectChanges();
    const chips = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('ob-list-row')).map(
      (row) => row.querySelector('.ob-chip')?.textContent?.trim() ?? null,
    );
    expect(chips).toEqual([null, '讀到 42%']);
  });
});

describe('Bookmarks one row read', () => {
  function setup(items: (ArticleSummary & { is_read?: boolean })[], fail = false) {
    const calls: string[] = [];
    const toasts: string[] = [];
    const write = (name: string) => (id: string) => {
      calls.push(`${name}:${id}`);
      return fail ? throwError(() => new Error('boom')) : of(undefined);
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Bookmarks],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { session: () => ({ user: { id: 'user-1' } }) } },
        {
          provide: MeService,
          useValue: {
            listBookmarksPage: () => of({ items, next_cursor: null } as PaginatedBookmarks),
            markRead: write('read'),
            markUnread: write('unread'),
          },
        },
        { provide: ToastService, useValue: { info: () => {}, danger: (t: string) => toasts.push(t) } },
      ],
    });
    const fixture = TestBed.createComponent(Bookmarks);
    fixture.detectChanges();
    return { fixture, calls, toasts, root: fixture.nativeElement as HTMLElement };
  }

  it('toggles a row from its button and from m, and announces it', () => {
    const { fixture, calls, root } = setup([
      { ...article(1), is_read: false },
      { ...article(2), is_read: true },
    ]);
    const announced: unknown[] = [];
    TestBed.inject(ReadEvents).changes.subscribe((change) => announced.push(change));
    (root.querySelector('button[aria-keyshortcuts="m"]') as HTMLButtonElement).click();
    fixture.componentInstance.onListKey({ key: 'm', index: 1 });
    expect(calls).toEqual(['read:article-1', 'unread:article-2']);
    expect(fixture.componentInstance.items().map((a) => a.is_read)).toEqual([true, false]);
    expect(announced).toEqual([
      { articleIds: ['article-1'], isRead: true },
      { articleIds: ['article-2'], isRead: false },
    ]);
  });

  it('puts the row back when the write fails; no button without a read state', () => {
    const { fixture, toasts } = setup([{ ...article(1), is_read: false }], true);
    fixture.componentInstance.toggleRead(fixture.componentInstance.items()[0]);
    expect(fixture.componentInstance.items()[0].is_read).toBe(false);
    expect(toasts.length).toBe(1);

    const plain = setup([article(2)]);
    expect(plain.root.querySelector('button[aria-keyshortcuts="m"]')).toBeNull();
  });

  it('the 快捷鍵 button shows the panel with this page\'s keys', () => {
    const { fixture, root } = setup([{ ...article(1), is_read: false }]);
    const button = Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === '快捷鍵')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('#page-shortcuts')?.textContent).toContain('切換已讀／未讀');
  });
});
