import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { Bookmarks } from './bookmarks';
import { AuthService } from '../../services/auth';
import { MeService } from '../../services/me';
import { ToastService } from '../../ui/toast/toast';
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

  function setup() {
    requests = [];
    const me = {
      listBookmarksPage: (type: BookmarkType, cursor: string | null = null) => {
        const reply = new Subject<PaginatedBookmarks>();
        requests.push({ type, cursor, reply });
        return reply;
      },
      removeBookmark: () => of(undefined),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [Bookmarks],
      providers: [
        provideRouter([]),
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
