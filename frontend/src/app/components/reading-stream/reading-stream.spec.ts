import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { ReadingStream } from './reading-stream';
import { AuthService } from '../../services/auth';
import { MeService } from '../../services/me';
import { ReadingStreamService } from '../../services/reading-stream';
import { ConfirmService } from '../../ui/confirm/confirm';
import { ToastService } from '../../ui/toast/toast';
import { PaginatedStream, StreamArticle, UnreadSummary } from '../../models';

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
  let getStreamCalls: { feedId?: string | null; unreadOnly?: boolean }[];
  let heatCalls: { feedId?: string | null; unreadOnly?: boolean }[];

  function setup() {
    streamPage = { items: [article('a'), article('b', { is_read: true })], next_cursor: null };
    confirmCalls = 0;
    markAllCalls = [];
    getStreamCalls = [];
    heatCalls = [];

    const unreadSummary: UnreadSummary = {
      total_unread: 1,
      feeds: [{ feed_id: 'feed-1', feed_title: 'Feed One', unread_count: 1 }],
    };

    const me = {
      getStream: (opts: { feedId?: string | null; unreadOnly?: boolean }) => {
        getStreamCalls.push(opts);
        return of(streamPage);
      },
      getPersonalHeat: (opts: { feedId?: string | null; unreadOnly?: boolean }) => {
        heatCalls.push(opts);
        return of({ items: [article('hot', { why: '符合你的偏好' })], next_cursor: null, snapshot_at: '2026-10-09T00:00:00Z', complete: false, behind_participant_count: 1, candidate_limit: 500 });
      },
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

  it('hideRead filters already-read rows out of the rendered list', () => {
    const { page } = setup();
    expect(page.visibleItems().map((a) => a.id)).toEqual(['a', 'b']);

    page.hideRead.set(true);

    expect(page.visibleItems().map((a) => a.id)).toEqual(['a']);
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
