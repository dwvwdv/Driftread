import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { WritableSignal, signal } from '@angular/core';
import { MyFeeds } from './my-feeds';
import { MeService } from '../../services/me';
import { AuthService } from '../../services/auth';
import { SubscriptionService } from '../../services/subscription';
import { ToastService } from '../../ui/toast/toast';
import { DuplicateSubscription, FeedUnreadCount, SubscribedFeed, UserFolder } from '../../models';
import { ReadingStreamService } from '../../services/reading-stream';
import { ConfirmService } from '../../ui/confirm/confirm';

const feed = (id: string): SubscribedFeed => ({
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
  custom_title: null,
  muted_at: null,
  folder_id: null,
});

describe('MyFeeds stale-response handling', () => {
  let session: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  let subs: {
    syncCalls: SubscribedFeed[][];
    markUnsubscribedCalls: string[];
    beginFetch: () => number;
    ids: ReturnType<typeof signal<ReadonlySet<string>>>;
    sync: (feeds: SubscribedFeed[], asOf?: number) => void;
    markUnsubscribed: (id: string) => void;
  };
  let toastInfo: string[];
  let toastDanger: string[];
  // Re-detects changes on the same fixture, which is how a component-owned
  // effect (created via `effect()` in MyFeeds' constructor) actually flushes
  // in tests — TestBed.flushEffects() is for effects whose injector came
  // from TestBed.inject() directly, not from a ComponentFixture.
  let detect: () => void;
  let feedCounts: WritableSignal<readonly FeedUnreadCount[]>;
  let root: HTMLElement;

  /**
   * `listSubscriptions` defaults to an immediate empty list and `unsubscribe`
   * to an immediate success; pass either to control timing.
   */
  function setup(options?: {
    listSubscriptions?: () => ReturnType<MeService['listSubscriptions']>;
    unsubscribe?: () => ReturnType<MeService['unsubscribe']>;
    updateSubscription?: (
      feedId: string,
      customTitle: string | null,
    ) => ReturnType<MeService['updateSubscription']>;
    setMuted?: (feedId: string, muted: boolean) => ReturnType<MeService['setMuted']>;
    folderApi?: Partial<
      Pick<
        MeService,
        'listFolders' | 'createFolder' | 'renameFolder' | 'reorderFolders' | 'deleteFolder' | 'setFolder'
      >
    >;
    confirmAnswer?: boolean;
    listDuplicateFeeds?: () => ReturnType<MeService['listDuplicateFeeds']>;
    feedCounts?: FeedUnreadCount[];
    importOpml?: () => ReturnType<MeService['importOpml']>;
  }) {
    session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });
    const me: {
      listSubscriptions: () => ReturnType<MeService['listSubscriptions']>;
      unsubscribe: () => ReturnType<MeService['unsubscribe']>;
      updateSubscription: (
        feedId: string,
        customTitle: string | null,
      ) => ReturnType<MeService['updateSubscription']>;
      setMuted: (feedId: string, muted: boolean) => ReturnType<MeService['setMuted']>;
    } & Partial<MeService> = {
      listSubscriptions: options?.listSubscriptions ?? (() => of([])),
      unsubscribe: options?.unsubscribe ?? (() => of(undefined)),
      updateSubscription: options?.updateSubscription ?? (() => of(undefined)),
      setMuted: options?.setMuted ?? (() => of(undefined)),
      listFolders: () => of([]),
      listDuplicateFeeds: options?.listDuplicateFeeds ?? (() => of([])),
      ...(options?.importOpml ? { importOpml: options.importOpml } : {}),
      ...options?.folderApi,
    };
    let nextAsOf = 0;
    subs = {
      syncCalls: [],
      markUnsubscribedCalls: [],
      beginFetch: () => ++nextAsOf,
      // Mirrors the real SubscriptionService's ids closely enough for
      // MyFeeds' own reconciliation effect (which reads this) to behave
      // sanely across these tests, not just for the dedicated test below
      // that exercises it directly.
      ids: signal<ReadonlySet<string>>(new Set()),
      sync: (feeds) => {
        subs.syncCalls.push(feeds);
        subs.ids.set(new Set(feeds.map((f) => f.id)));
      },
      markUnsubscribed: (id) => {
        subs.markUnsubscribedCalls.push(id);
        const next = new Set(subs.ids());
        next.delete(id);
        subs.ids.set(next);
      },
    };
    toastInfo = [];
    toastDanger = [];
    feedCounts = signal<readonly FeedUnreadCount[]>(options?.feedCounts ?? []);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MyFeeds],
      providers: [
        provideRouter([]),
        { provide: MeService, useValue: me },
        { provide: AuthService, useValue: { session } },
        { provide: SubscriptionService, useValue: subs },
        { provide: ReadingStreamService, useValue: { feedCounts: feedCounts.asReadonly() } },
        { provide: ConfirmService, useValue: { ask: async () => options?.confirmAnswer ?? true } },
        {
          provide: ToastService,
          useValue: {
            info: (msg: string) => toastInfo.push(msg),
            danger: (msg: string) => toastDanger.push(msg),
            success: () => {},
            warning: () => {},
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(MyFeeds);
    detect = () => fixture.detectChanges();
    root = fixture.nativeElement;
    detect(); // triggers the initial load() via the constructor's session effect
    return fixture.componentInstance;
  }

  it('drops a listSubscriptions response that arrives after the user has signed out', () => {
    const pending = new Subject<SubscribedFeed[]>();
    const page = setup({ listSubscriptions: () => pending }); // initial load is in flight as user-1

    session.set(null); // signs out before the response returns
    detect();

    pending.next([feed('a')]); // stale response, for a user that is gone
    pending.complete();

    expect(page.feeds()).toEqual([]);
    expect(subs.syncCalls).toEqual([]);
  });

  it('drops a listSubscriptions response that arrives after switching accounts, and applies the new account\'s own', () => {
    const requests: Subject<SubscribedFeed[]>[] = [];
    const page = setup({
      listSubscriptions: () => {
        const subject = new Subject<SubscribedFeed[]>();
        requests.push(subject);
        return subject;
      },
    });
    // requests[0]: user-1's initial load, still in flight.

    session.set({ user: { id: 'user-2' } }); // switches before it resolves
    detect(); // triggers a fresh load() for user-2 -> requests[1]

    requests[0].next([feed('a')]); // user-1's stale response arrives late
    requests[0].complete();

    // Dropped: user-2's own request (requests[1]) hasn't resolved yet, so
    // nothing should have been applied at all.
    expect(page.feeds()).toEqual([]);
    expect(subs.syncCalls).toEqual([]);

    requests[1].next([feed('b')]); // user-2's own, legitimate response
    requests[1].complete();

    expect(page.feeds()).toEqual([feed('b')]);
    expect(subs.syncCalls).toEqual([[feed('b')]]);
  });

  it('applies a response that arrives while still the same user', () => {
    const page = setup(); // default resolves synchronously during the initial detect()

    expect(page.feeds()).toEqual([]);
    expect(subs.syncCalls).toEqual([[]]);
  });

  it('drops a listSubscriptions error that arrives after the user has signed out', () => {
    const pending = new Subject<SubscribedFeed[]>();
    setup({ listSubscriptions: () => pending });

    session.set(null);
    detect();
    pending.error(new Error('boom'));

    expect(toastDanger).toEqual([]);
  });

  it('shows a failed first load as an error with a retry, not as no subscriptions', () => {
    let calls = 0;
    const page = setup({
      listSubscriptions: () => {
        calls++;
        return calls === 1 ? throwError(() => new Error('boom')) : of([feed('a')]);
      },
    });
    detect();
    expect(root.textContent).not.toContain('還沒有訂閱任何信息源');
    expect(page.loadError()).toBeTruthy();
    expect(toastDanger).toEqual([]);
    const retry = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === '重試')!;
    retry.click();
    detect();
    expect(page.loadError()).toBe('');
    expect(page.feeds()).toEqual([feed('a')]);
  });

  it('keeps the list and toasts when a reload fails', () => {
    let calls = 0;
    const page = setup({
      listSubscriptions: () => {
        calls++;
        return calls === 1 ? of([feed('a')]) : throwError(() => new Error('boom'));
      },
    });
    page.load();
    detect();
    expect(page.feeds()).toEqual([feed('a')]);
    expect(page.loadError()).toBe('');
    expect(toastDanger.length).toBe(1);
  });

  it("does not leave the previous account's list behind when the new account's load fails", () => {
    let calls = 0;
    const page = setup({
      listSubscriptions: () => {
        calls++;
        return calls === 1 ? of([feed('a')]) : throwError(() => new Error('boom'));
      },
    });
    expect(page.feeds()).toEqual([feed('a')]);
    session.set({ user: { id: 'user-2' } });
    detect();
    expect(page.feeds()).toEqual([]);
    expect(page.loadError()).toBeTruthy();
  });

  it('drops an unsubscribe response that arrives after switching accounts', () => {
    const pending = new Subject<void>();
    let listCalls = 0;
    const page = setup({
      // First call is user-1's initial load; the second is user-2's own,
      // triggered by the session switch below. Both feed 'a' being current
      // for user-2 too means an unguarded stale unsubscribe would produce a
      // *visibly different, wrong* result — not just coincidentally match.
      listSubscriptions: () => {
        listCalls++;
        return of(listCalls === 1 ? [feed('a')] : [feed('a'), feed('c')]);
      },
      unsubscribe: () => pending,
    });
    expect(page.feeds()).toEqual([feed('a')]);

    page.unsubscribe(feed('a')); // user-1 unsubscribes, still in flight

    session.set({ user: { id: 'user-2' } }); // switches before the response returns
    detect(); // user-2's own load lands synchronously: feeds = [a, c]
    expect(page.feeds()).toEqual([feed('a'), feed('c')]);

    pending.next(); // user-1's stale success arrives late
    pending.complete();

    // Must not drop 'a' from what is now user-2's list — they are still
    // genuinely subscribed to it — nor tell the shared cache user-2
    // unsubscribed from a feed they never touched.
    expect(page.feeds()).toEqual([feed('a'), feed('c')]);
    expect(subs.markUnsubscribedCalls).toEqual([]);
    expect(toastInfo).toEqual([]);
  });

  it('drops a same-user load() response that arrives after a newer same-user load() already applied', () => {
    const requests: Subject<SubscribedFeed[]>[] = [];
    const page = setup({
      listSubscriptions: () => {
        const subject = new Subject<SubscribedFeed[]>();
        requests.push(subject);
        return subject;
      },
    });
    // requests[0]: the initial load from the constructor's session effect, still in flight.

    page.load(); // e.g. a post-OPML-import reload, fired for the same user -> requests[1]

    requests[1].next([feed('b')]); // the newer request resolves first
    requests[1].complete();
    expect(page.feeds()).toEqual([feed('b')]);

    requests[0].next([feed('a')]); // the older, slower request resolves late
    requests[0].complete();

    // Must not overwrite the newer, already-applied result — even though
    // both requests share the same user id, so the requestedFor check alone
    // can't tell them apart.
    expect(page.feeds()).toEqual([feed('b')]);
    expect(subs.syncCalls).toEqual([[feed('b')]]);
  });

  it('drops a feed from the rendered list when it is unsubscribed elsewhere while this page is open', () => {
    const page = setup({ listSubscriptions: () => of([feed('a'), feed('b')]) });
    expect(page.feeds()).toEqual([feed('a'), feed('b')]);

    // Simulates a *different* page (feed detail, feed list, Discover) doing
    // its own successful unsubscribe: SubscriptionService's cache changes,
    // but nothing ever told this page's own `feeds` signal directly.
    subs.ids.set(new Set(['b']));
    detect();

    expect(page.feeds()).toEqual([feed('b')]);
  });

  it('reloads to pick up a feed subscribed elsewhere while this page is open', () => {
    let listCalls = 0;
    const page = setup({
      listSubscriptions: () => {
        listCalls++;
        // First call is the initial load; the second is the automatic
        // reload this test expects once the new id shows up in subs.ids().
        return of(listCalls === 1 ? [feed('a')] : [feed('a'), feed('c')]);
      },
    });
    expect(page.feeds()).toEqual([feed('a')]);
    expect(listCalls).toBe(1);

    // Simulates a *different* page (Discover, Recommendations) completing a
    // subscribe: SubscriptionService's cache gains the new id, but this
    // page has no Feed object for it — only an actual reload can supply one.
    subs.ids.set(new Set(['a', 'c']));
    detect();

    expect(listCalls).toBe(2);
    expect(page.feeds()).toEqual([feed('a'), feed('c')]);
  });

  it('does not fire concurrent reloads while one triggered for a missing id is still in flight', () => {
    const requests: Subject<SubscribedFeed[]>[] = [];
    const page = setup({
      listSubscriptions: () => {
        const subject = new Subject<SubscribedFeed[]>();
        requests.push(subject);
        return subject;
      },
    });
    requests[0].next([]); // initial load resolves empty
    requests[0].complete();
    expect(page.feeds()).toEqual([]);

    // An elsewhere page starts subscribing to 'x': its POST is still
    // pending, but SubscriptionService already optimistically added the id.
    subs.ids.set(new Set(['x']));
    detect();
    expect(requests.length).toBe(2); // triggers exactly one reload

    // A further ids() change arrives (e.g. another optimistic write) while
    // that reload is still unresolved. Must not pile on a second one.
    subs.ids.set(new Set(['x', 'y']));
    detect();
    expect(requests.length).toBe(2);

    requests[1].next([feed('x'), feed('y')]); // the in-flight reload resolves
    requests[1].complete();

    expect(page.feeds()).toEqual([feed('x'), feed('y')]);
    expect(requests.length).toBe(2); // no extra reload was ever fired
  });

  it('saves a trimmed custom title and reflects it in the rendered list', () => {
    const calls: Array<[string, string | null]> = [];
    const page = setup({
      listSubscriptions: () => of([feed('a')]),
      updateSubscription: (feedId, customTitle) => {
        calls.push([feedId, customTitle]);
        return of(undefined);
      },
    });

    page.startRename(feed('a'));
    page.renameValue.set('  My nickname  ');
    page.saveRename(feed('a'));

    expect(calls).toEqual([['a', 'My nickname']]);
    expect(page.feeds()).toEqual([{ ...feed('a'), custom_title: 'My nickname' }]);
    expect(page.renamingId()).toBeNull();
  });

  it('clears the custom title when the rename value is blank', () => {
    const calls: Array<[string, string | null]> = [];
    const page = setup({
      listSubscriptions: () => of([{ ...feed('a'), custom_title: 'Old nickname' }]),
      updateSubscription: (feedId, customTitle) => {
        calls.push([feedId, customTitle]);
        return of(undefined);
      },
    });

    page.startRename({ ...feed('a'), custom_title: 'Old nickname' });
    expect(page.renameValue()).toBe('Old nickname'); // editor seeds from the current value

    page.renameValue.set('   ');
    page.saveRename({ ...feed('a'), custom_title: 'Old nickname' });

    expect(calls).toEqual([['a', null]]);
    expect(page.feeds()).toEqual([{ ...feed('a'), custom_title: null }]);
  });

  it('leaves the list untouched and surfaces a toast when saving a rename fails', () => {
    const page = setup({
      listSubscriptions: () => of([feed('a')]),
      updateSubscription: () => throwError(() => new Error('boom')),
    });

    page.startRename(feed('a'));
    page.saveRename(feed('a'));

    expect(page.feeds()).toEqual([feed('a')]);
    expect(toastDanger.length).toBe(1);
  });

  it('closes the rename editor without saving on cancel', () => {
    const page = setup({ listSubscriptions: () => of([feed('a')]) });

    page.startRename(feed('a'));
    expect(page.renamingId()).toBe('a');

    page.cancelRename();
    expect(page.renamingId()).toBeNull();
  });

  it('moves focus into the rename field and back to its button, and labels the field', async () => {
    const page = setup({ listSubscriptions: () => of([feed('a')]) });
    detect();
    document.body.appendChild(root);
    try {
      const open = root.querySelector('button[data-rename-for="a"]') as HTMLButtonElement;
      open.click();
      detect();
      await new Promise((resolve) => setTimeout(resolve));
      const input = root.querySelector('input[data-rename-input]') as HTMLInputElement;
      expect(input.getAttribute('aria-label')).toBe('「Feed a」的顯示名稱，留空使用原名');
      expect(document.activeElement).toBe(input);

      page.cancelRename();
      detect();
      await new Promise((resolve) => setTimeout(resolve));
      expect(document.activeElement).toBe(root.querySelector('button[data-rename-for="a"]'));
    } finally {
      root.remove();
    }
  });

  it('ignores a second save while the first is still in flight', () => {
    const calls: Array<[string, string | null]> = [];
    const pending = new Subject<void>();
    const page = setup({
      listSubscriptions: () => of([feed('a')]),
      updateSubscription: (feedId, customTitle) => {
        calls.push([feedId, customTitle]);
        return pending.asObservable();
      },
    });

    page.startRename(feed('a'));
    page.renameValue.set('First');
    page.saveRename(feed('a')); // starts the request; renaming() is now true

    // A second Enter/click before the first resolves — e.g. the double-fire
    // this guard exists for — must not fire another PATCH.
    page.renameValue.set('Second');
    page.saveRename(feed('a'));
    // Nor should it be possible to jump to editing a different feed's title
    // while this save is still pending.
    page.startRename(feed('b'));

    expect(calls).toEqual([['a', 'First']]);
    expect(page.renamingId()).toBe('a');

    pending.next(undefined);
    pending.complete();

    expect(page.feeds()).toEqual([{ ...feed('a'), custom_title: 'First' }]);
    expect(page.renamingId()).toBeNull();
  });

  it('drops a leftover rename editor when the signed-in user changes', () => {
    const page = setup({ listSubscriptions: () => of([feed('a')]) });

    page.startRename(feed('a'));
    page.renameValue.set('Unsaved for user-1');
    expect(page.renamingId()).toBe('a');

    session.set({ user: { id: 'user-2' } });
    detect();

    expect(page.renamingId()).toBeNull();
    expect(page.renameValue()).toBe('');
  });

  it('mutes an active feed and reflects it in the list', () => {
    const calls: Array<[string, boolean]> = [];
    const page = setup({
      listSubscriptions: () => of([feed('a')]),
      setMuted: (feedId, muted) => {
        calls.push([feedId, muted]);
        return of(undefined);
      },
    });

    page.toggleMute(feed('a'));

    expect(calls).toEqual([['a', true]]);
    expect(page.feeds()[0].muted_at).not.toBeNull();
    expect(page.mutingIds().has('a')).toBe(false);
  });

  it('links each unmuted source to its own reading stream', () => {
    setup({
      listSubscriptions: () => of([feed('a'), { ...feed('b'), muted_at: '2026-02-01T00:00:00Z' }]),
    });
    detect();
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('a.ob-btn'))
      .filter((a) => a.textContent?.trim() === '閱讀')
      .map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/me/stream?feed=a']);
  });

  it('shows each source\'s unread count on its reading link and follows later reads', () => {
    setup({
      listSubscriptions: () => of([feed('a'), feed('b')]),
      feedCounts: [
        { feed_id: 'a', feed_title: 'Feed a', unread_count: 12 },
        { feed_id: 'b', feed_title: 'Feed b', unread_count: 0 },
      ],
    });
    detect();
    const readLinks = () =>
      Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href^="/me/stream?feed="]'));
    const [a, b] = readLinks();
    expect(a.querySelector('.unread')?.textContent?.trim()).toBe('12');
    expect(a.getAttribute('aria-label')).toBe('閱讀「Feed a」，12 篇未讀');
    expect(b.querySelector('.unread')).toBeNull();
    expect(b.getAttribute('aria-label')).toBe('閱讀「Feed b」');

    feedCounts.set([{ feed_id: 'a', feed_title: 'Feed a', unread_count: 11 }]);
    detect();
    expect(readLinks()[0].querySelector('.unread')?.textContent?.trim()).toBe('11');
  });

  it('names the source in every card action for screen readers', () => {
    setup({ listSubscriptions: () => of([{ ...feed('a'), custom_title: '我的 A' }]) });
    detect();
    const labels = Array.from(root.querySelectorAll<HTMLElement>('.foot [aria-label]')).map((el) =>
      el.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['閱讀「我的 A」', '重新命名「我的 A」', '靜音「我的 A」', '取消訂閱「我的 A」']);
  });

  it('says how long to wait when OPML imports are rate limited', () => {
    const page = setup({
      importOpml: () =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 429,
              headers: new HttpHeaders({ 'Retry-After': '42' }),
              error: { detail: 'Too many requests, please try again later' },
            }),
        ),
    });
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'feeds.opml')] });
    page.onOpml({ target: input } as unknown as Event);
    expect(toastDanger).toEqual(['OPML 匯入太頻繁，請 42 秒後再試']);
    expect(page.importing()).toBe(false);
  });

  it('unmutes an already-muted feed', () => {
    const calls: Array<[string, boolean]> = [];
    const mutedFeed = { ...feed('a'), muted_at: '2026-02-01T00:00:00Z' };
    const page = setup({
      listSubscriptions: () => of([mutedFeed]),
      setMuted: (feedId, muted) => {
        calls.push([feedId, muted]);
        return of(undefined);
      },
    });

    page.toggleMute(mutedFeed);

    expect(calls).toEqual([['a', false]]);
    expect(page.feeds()[0].muted_at).toBeNull();
  });

  it('ignores a second mute click on the same feed while the first is in flight', () => {
    const calls: Array<[string, boolean]> = [];
    const pending = new Subject<void>();
    const page = setup({
      listSubscriptions: () => of([feed('a')]),
      setMuted: (feedId, muted) => {
        calls.push([feedId, muted]);
        return pending.asObservable();
      },
    });

    page.toggleMute(feed('a'));
    page.toggleMute(feed('a'));
    expect(calls.length).toBe(1);
    expect(page.mutingIds().has('a')).toBe(true);

    pending.next(undefined);
    pending.complete();
    expect(page.mutingIds().has('a')).toBe(false);
  });

  it('leaves the mute state untouched and surfaces a toast when the request fails', () => {
    const page = setup({
      listSubscriptions: () => of([feed('a')]),
      setMuted: () => throwError(() => new Error('boom')),
    });

    page.toggleMute(feed('a'));

    expect(page.feeds()).toEqual([feed('a')]);
    expect(page.mutingIds().has('a')).toBe(false);
    expect(toastDanger.length).toBe(1);
  });

  describe('folders', () => {
    const folder = (id: string, name: string, position: number): UserFolder => ({ id, name, position });

    it('groups subscriptions by folder in folder order, with the rest as 未分類', () => {
      const page = setup({
        listSubscriptions: () =>
          of([
            { ...feed('a'), folder_id: 'f2' },
            { ...feed('b'), folder_id: 'f1' },
            feed('c'),
            { ...feed('d'), folder_id: 'gone' },
          ]),
        folderApi: { listFolders: () => of([folder('f1', 'Tech', 0), folder('f2', 'News', 1)]) },
      });

      const groups = page.groups();
      expect(groups.folders.map((g) => [g.folder.name, g.feeds.map((f) => f.id)])).toEqual([
        ['Tech', ['b']],
        ['News', ['a']],
      ]);
      // A folder id the list doesn't know (deleted elsewhere) is shown as 未分類.
      expect(groups.unfiled.map((f) => f.id)).toEqual(['c', 'd']);
    });

    it('sums its sources\' unread counts on the folder\'s reading link', () => {
      const page = setup({
        listSubscriptions: () =>
          of([{ ...feed('a'), folder_id: 'f1' }, { ...feed('b'), folder_id: 'f1' }, feed('c')]),
        folderApi: { listFolders: () => of([folder('f1', 'Tech', 0)]) },
        feedCounts: [
          { feed_id: 'a', feed_title: 'Feed a', unread_count: 3, folder_id: 'f1' },
          { feed_id: 'b', feed_title: 'Feed b', unread_count: 4, folder_id: 'f1' },
          { feed_id: 'c', feed_title: 'Feed c', unread_count: 9 },
        ],
      });
      detect();
      expect(page.folderUnread(page.groups().folders[0])).toBe(7);
      const link = root.querySelector<HTMLAnchorElement>('a[href="/me/stream?folder=f1"]')!;
      expect(link.querySelector('.unread')?.textContent?.trim()).toBe('7');
      expect(link.getAttribute('aria-label')).toBe('在我的閱讀中只看「Tech」，7 篇未讀');
    });

    it('creates a folder and clears the name field', () => {
      const created: string[] = [];
      const page = setup({
        folderApi: {
          createFolder: (name: string) => {
            created.push(name);
            return of(folder('f1', name, 0));
          },
        },
      });

      page.newFolderName.set('  Tech  ');
      page.createFolder();

      expect(created).toEqual(['Tech']);
      expect(page.folders().map((f) => f.name)).toEqual(['Tech']);
      expect(page.newFolderName()).toBe('');
    });

    it('moves a feed into a folder and back to 未分類', () => {
      const calls: Array<[string, string | null]> = [];
      const page = setup({
        listSubscriptions: () => of([feed('a')]),
        folderApi: {
          listFolders: () => of([folder('f1', 'Tech', 0)]),
          setFolder: (feedId: string, folderId: string | null) => {
            calls.push([feedId, folderId]);
            return of(undefined);
          },
        },
      });

      page.moveToFolder(page.feeds()[0], 'f1');
      expect(page.feeds()[0].folder_id).toBe('f1');
      page.moveToFolder(page.feeds()[0], '');
      expect(page.feeds()[0].folder_id).toBeNull();
      // Picking the folder it's already in sends nothing.
      page.moveToFolder(page.feeds()[0], '');
      expect(calls).toEqual([
        ['a', 'f1'],
        ['a', null],
      ]);
    });

    it('swaps neighbours when moving a folder and keeps the server order', () => {
      const sent: string[][] = [];
      const page = setup({
        folderApi: {
          listFolders: () => of([folder('f1', 'A', 0), folder('f2', 'B', 1), folder('f3', 'C', 2)]),
          reorderFolders: (ids: string[]) => {
            sent.push(ids);
            return of(ids.map((id, position) => ({ ...folder(id, id, position) })));
          },
        },
      });

      page.moveFolder(page.folders()[2], -1);
      expect(sent).toEqual([['f1', 'f3', 'f2']]);
      expect(page.folders().map((f) => f.id)).toEqual(['f1', 'f3', 'f2']);

      // The first folder can't move further up.
      page.moveFolder(page.folders()[0], -1);
      expect(sent.length).toBe(1);
    });

    it('restores the old order and reloads when a reorder fails', () => {
      let lists = 0;
      const page = setup({
        folderApi: {
          listFolders: () => {
            lists += 1;
            return of([folder('f1', 'A', 0), folder('f2', 'B', 1)]);
          },
          reorderFolders: () => throwError(() => new Error('changed')),
        },
      });

      page.moveFolder(page.folders()[0], 1);

      expect(page.folders().map((f) => f.id)).toEqual(['f1', 'f2']);
      expect(lists).toBe(2);
      expect(toastDanger.length).toBe(1);
      expect(page.folderBusy()).toBe(false);
    });

    it('deletes a folder after confirmation and moves its feeds to 未分類', async () => {
      const deleted: string[] = [];
      const page = setup({
        listSubscriptions: () => of([{ ...feed('a'), folder_id: 'f1' }]),
        folderApi: {
          listFolders: () => of([folder('f1', 'Tech', 0)]),
          deleteFolder: (id: string) => {
            deleted.push(id);
            return of(undefined);
          },
        },
      });

      await page.deleteFolder(page.groups().folders[0]);

      expect(deleted).toEqual(['f1']);
      expect(page.folders()).toEqual([]);
      expect(page.feeds()[0].folder_id).toBeNull();
    });

    it('keeps the folder when the confirmation is declined', async () => {
      const deleted: string[] = [];
      const page = setup({
        confirmAnswer: false,
        folderApi: {
          listFolders: () => of([folder('f1', 'Tech', 0)]),
          deleteFolder: (id: string) => {
            deleted.push(id);
            return of(undefined);
          },
        },
      });

      await page.deleteFolder(page.groups().folders[0]);

      expect(deleted).toEqual([]);
      expect(page.folders().length).toBe(1);
    });

    it('renames a folder and closes the editor', () => {
      const page = setup({
        folderApi: {
          listFolders: () => of([folder('f1', 'Tech', 0)]),
          renameFolder: (id: string, name: string) => of(folder(id, name, 0)),
        },
      });

      page.startFolderRename(page.folders()[0]);
      page.folderNameValue.set('Science');
      page.saveFolderRename(page.folders()[0]);

      expect(page.folders()[0].name).toBe('Science');
      expect(page.editingFolderId()).toBeNull();
    });

    it('names the folder in its buttons and moves focus with the rename editor', async () => {
      const page = setup({
        folderApi: {
          listFolders: () => of([folder('f1', 'Tech', 0)]),
          renameFolder: (id: string, name: string) => of(folder(id, name, 0)),
        },
      });
      detect();
      document.body.appendChild(root);
      try {
        const open = root.querySelector('button[data-folder-rename-for="f1"]') as HTMLButtonElement;
        expect(open.getAttribute('aria-label')).toBe('重新命名資料夾「Tech」');
        expect(root.querySelector('button[aria-label="刪除資料夾「Tech」"]')).not.toBeNull();
        open.click();
        detect();
        await new Promise((resolve) => setTimeout(resolve));
        const input = root.querySelector('input[data-folder-name-input]') as HTMLInputElement;
        expect(input.getAttribute('aria-label')).toBe('資料夾「Tech」的新名稱');
        expect(document.activeElement).toBe(input);

        page.folderNameValue.set('Science');
        page.saveFolderRename(page.folders()[0]);
        detect();
        await new Promise((resolve) => setTimeout(resolve));
        expect(document.activeElement).toBe(root.querySelector('button[data-folder-rename-for="f1"]'));
      } finally {
        root.remove();
      }
    });

    it('renders folder sections with a folder picker on each card', () => {
      setup({
        listSubscriptions: () => of([{ ...feed('a'), folder_id: 'f1' }, feed('b')]),
        folderApi: { listFolders: () => of([folder('f1', 'Tech', 0)]) },
      });
      detect();

      const headings = [...root.querySelectorAll('.folder-name')].map((h) =>
        h.textContent?.replace(/\s+/g, ' ').trim(),
      );
      expect(headings).toEqual(['Tech 1', '未分類 1']);
      const selects = root.querySelectorAll<HTMLSelectElement>('.folder-pick select');
      expect(selects.length).toBe(2);
      expect(selects[0].selectedOptions[0].textContent?.trim()).toBe('Tech');
      expect(selects[1].selectedOptions[0].textContent?.trim()).toBe('未分類');
    });
  });

  describe('來源排序', () => {
    it('orders each folder by name or by unread count, ties keeping the subscribed order', () => {
      const page = setup({
        listSubscriptions: () =>
          of([
            { ...feed('a'), title: 'Zeta' },
            { ...feed('b'), title: 'Alpha', custom_title: 'Mango' },
            { ...feed('c'), title: 'Beta' },
          ]),
        feedCounts: [
          { feed_id: 'a', feed_title: 'Zeta', unread_count: 2 },
          { feed_id: 'c', feed_title: 'Beta', unread_count: 9 },
        ],
      });
      detect();
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['a', 'b', 'c']);
      page.sort.set('name');
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['c', 'b', 'a']); // Beta, Mango, Zeta
      page.sort.set('unread');
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['c', 'a', 'b']);
    });
  });

  describe('篩選來源', () => {
    it('narrows by the reader\'s name or the address and hides folders left empty', () => {
      const page = setup({
        listSubscriptions: () =>
          of([
            { ...feed('a'), title: 'Rust Weekly', url: 'https://rust.example/rss' },
            { ...feed('b'), title: 'News', custom_title: '科技新聞', folder_id: 'f1' },
            { ...feed('c'), title: 'Misc', url: 'https://blog.example/feed' },
          ]),
      });
      page.folders.set([{ id: 'f1', name: '新聞', position: 0 } as UserFolder]);
      detect();

      page.nameFilter.set('RUST');
      detect();
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['a']);
      expect(root.querySelector('#folder-f1')).toBeNull(); // nothing in it matches

      page.nameFilter.set('科技');
      detect();
      expect(page.groups().folders[0].feeds.map((f) => f.id)).toEqual(['b']);

      page.nameFilter.set('blog.example');
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['c']);

      page.nameFilter.set('沒有這個');
      detect();
      expect(root.textContent).toContain('沒有名稱或網址包含「沒有這個」的來源');

      page.nameFilter.set('');
      detect();
      expect(page.groups().unfiled.length).toBe(2);
      expect(root.querySelector('#folder-f1')).not.toBeNull();
    });
  });

  describe('sources that need attention', () => {
    const broken = (id: string): SubscribedFeed => ({ ...feed(id), archived_at: '2026-12-01T00:00:00Z' });

    it('counts them, labels their cards and can show only them', () => {
      const page = setup({
        listSubscriptions: () =>
          of([
            { ...feed('a'), article_count: 5, last_ok_at: new Date().toISOString() },
            broken('b'),
          ]),
      });
      detect();

      expect(page.health().size).toBe(1);
      expect(root.querySelector('.health--stopped')?.textContent?.trim()).toBe('已停止更新');

      page.toggleAttentionOnly();
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['b']);
      page.toggleAttentionOnly();
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['a', 'b']);
    });

    it('shows each source as text with its newest article date', () => {
      setup({
        listSubscriptions: () =>
          of([{ ...feed('a'), description: '<p>Tom &amp; Jerry</p>', article_count: 3, latest_article_at: '2026-12-20T10:00:00Z' }]),
      });
      detect();
      expect(root.querySelector('.desc')?.textContent?.trim()).toBe('Tom & Jerry');
      expect(root.querySelector('.foot .count')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('3 篇文章 · 最新 2026-12-20');
    });

    it('links a stopped source to the discover page with its site filled in', () => {
      setup({ listSubscriptions: () => of([{ ...broken('b'), website_url: 'https://b.example/' }]) });
      detect();
      const link = root.querySelector('a.find-new') as HTMLAnchorElement;
      expect(link.textContent?.trim()).toBe('到發現頁找這個網站的新 feed');
      expect(link.getAttribute('href')).toBe('/discover?url=https:%2F%2Fb.example%2F');
    });

    it('unsubscribes every stopped source at once after confirming, with one summary', async () => {
      const removed: string[] = [];
      const page = setup({
        listSubscriptions: () => of([{ ...feed('a'), article_count: 5, last_ok_at: new Date().toISOString() }, broken('b'), broken('c')]),
        unsubscribe: () => of(undefined),
      });
      const me = TestBed.inject(MeService) as unknown as { unsubscribe: (id: string) => ReturnType<MeService['unsubscribe']> };
      const original = me.unsubscribe;
      me.unsubscribe = (id: string) => {
        removed.push(id);
        return id === 'c' ? throwError(() => new Error('x')) : original(id);
      };
      detect();
      expect(page.stoppedFeeds().map((f) => f.id)).toEqual(['b', 'c']);
      await page.unsubscribeStopped();
      expect(removed).toEqual(['b', 'c']);
      expect(page.feeds().map((f) => f.id)).toEqual(['a', 'c']);
      expect(subs.markUnsubscribedCalls).toEqual(['b']);
      expect(toastDanger).toEqual(['取消訂閱了 1 個，1 個失敗，可以再試一次']);
      expect(toastInfo).toEqual([]);
    });

    it('drops the filter once no source needs attention', () => {
      const page = setup({ listSubscriptions: () => of([broken('b')]) });
      page.toggleAttentionOnly();
      expect(page.showAttentionOnly()).toBe(true);

      page.unsubscribe(page.feeds()[0]);
      expect(page.showAttentionOnly()).toBe(false);
    });
  });

  describe('duplicate subscriptions', () => {
    const pair = (a: string, b: string, over: Partial<DuplicateSubscription> = {}): DuplicateSubscription => ({
      feed_id: a,
      other_feed_id: b,
      shared: 90,
      sample: 100,
      other_sample: 95,
      kind: 'mirror',
      ...over,
    });

    it('counts pairs, notes both cards and can show only them', () => {
      const page = setup({
        listSubscriptions: () => of([feed('a'), feed('b'), feed('c')]),
        listDuplicateFeeds: () => of([pair('a', 'b')]),
      });
      detect();

      expect(page.duplicateCount()).toBe(1);
      expect(root.textContent).toContain('有 1 組訂閱內容重複');
      expect(page.duplicates().get('a')?.[0].text).toBe('和「Feed b」最近的文章幾乎相同（90/100 篇）');
      expect(page.duplicates().get('b')?.[0].text).toBe('和「Feed a」最近的文章幾乎相同（90/95 篇）');
      expect(root.querySelectorAll('.duplicate').length).toBe(2);

      page.toggleDuplicatesOnly();
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['a', 'b']);
      page.toggleDuplicatesOnly();
      expect(page.groups().unfiled.map((f) => f.id)).toEqual(['a', 'b', 'c']);
    });

    it('says which side of a subset holds the other, using custom names', () => {
      const page = setup({
        listSubscriptions: () => of([{ ...feed('main'), custom_title: '主站' }, feed('cat')]),
        listDuplicateFeeds: () => of([pair('cat', 'main', { kind: 'subset', shared: 20, sample: 22, other_sample: 100 })]),
      });

      expect(page.duplicates().get('cat')?.[0].text).toBe('最近的文章大多也出現在「主站」（20/22 篇）');
      expect(page.duplicates().get('main')?.[0].text).toBe('「Feed cat」最近的文章大多也在這裡（20/100 篇）');
    });

    it('drops a pair and the filter once one side is unsubscribed', () => {
      const page = setup({
        listSubscriptions: () => of([feed('a'), feed('b')]),
        listDuplicateFeeds: () => of([pair('a', 'b')]),
      });
      page.toggleDuplicatesOnly();
      expect(page.showDuplicatesOnly()).toBe(true);

      page.unsubscribe(page.feeds()[0]);
      expect(page.duplicateCount()).toBe(0);
      expect(page.duplicates().size).toBe(0);
      expect(page.showDuplicatesOnly()).toBe(false);
    });

    it('turns the attention filter off when switching to duplicates, and back', () => {
      const page = setup({
        listSubscriptions: () => of([feed('a'), feed('b')]),
        listDuplicateFeeds: () => of([pair('a', 'b')]),
      });
      page.toggleAttentionOnly();
      page.toggleDuplicatesOnly();
      expect(page.attentionOnly()).toBe(false);
      page.toggleAttentionOnly();
      expect(page.duplicatesOnly()).toBe(false);
    });

    it('stays quiet when the check fails', () => {
      const page = setup({
        listSubscriptions: () => of([feed('a')]),
        listDuplicateFeeds: () => throwError(() => new Error('boom')),
      });
      expect(page.duplicateCount()).toBe(0);
      expect(toastDanger).toEqual([]);
    });

    it('drops a duplicate response that arrives after switching accounts', () => {
      const requests: Subject<DuplicateSubscription[]>[] = [];
      const page = setup({
        listSubscriptions: () => of([feed('a'), feed('b')]),
        listDuplicateFeeds: () => {
          const subject = new Subject<DuplicateSubscription[]>();
          requests.push(subject);
          return subject;
        },
      });
      session.set({ user: { id: 'user-2' } });
      detect();
      expect(requests.length).toBe(2);
      requests[0].next([pair('a', 'b')]); // user-1's answer, now stale
      expect(page.duplicatePairs()).toEqual([]);
      requests[1].next([pair('a', 'b', { shared: 50 })]);
      expect(page.duplicatePairs()[0].shared).toBe(50);
    });
  });
});

describe('MyFeeds filter in the URL', () => {
  function setup(query: Record<string, string>) {
    const session = signal<{ user: { id: string } } | null>({ user: { id: 'user-1' } });
    const pair: DuplicateSubscription = { feed_id: 'a', other_feed_id: 'b', shared: 10, sample: 10, other_sample: 10, kind: 'mirror' };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [MyFeeds],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        {
          provide: MeService,
          useValue: {
            listSubscriptions: () => of([feed('a'), feed('b'), feed('c')]),
            listFolders: () => of([]),
            listDuplicateFeeds: () => of([pair]),
          },
        },
        { provide: AuthService, useValue: { session } },
        {
          provide: SubscriptionService,
          useValue: { beginFetch: () => 1, ids: signal(new Set(['a', 'b', 'c'])), sync: () => {} },
        },
        { provide: ReadingStreamService, useValue: { feedCounts: signal([]) } },
        { provide: ConfirmService, useValue: { ask: async () => true } },
        { provide: ToastService, useValue: { info: () => {}, danger: () => {}, success: () => {}, warning: () => {} } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(MyFeeds);
    fixture.detectChanges();
    return { page: fixture.componentInstance, navigate, session, fixture };
  }

  it('opens with the linked duplicates filter, so returning from a source keeps it', () => {
    const { page } = setup({ only: 'duplicates' });
    expect(page.showDuplicatesOnly()).toBe(true);
    expect(page.attentionOnly()).toBe(false);
  });

  it('writes the filter back without adding history and clears it when switched off', () => {
    const { page, navigate } = setup({});
    page.toggleDuplicatesOnly();
    expect(navigate.mock.calls.at(-1)?.[1]).toMatchObject({ queryParams: { only: 'duplicates' }, replaceUrl: true });
    page.toggleAttentionOnly();
    expect(navigate.mock.calls.at(-1)?.[1]?.queryParams).toEqual({ only: 'attention' });
    page.toggleAttentionOnly();
    expect(navigate.mock.calls.at(-1)?.[1]?.queryParams).toEqual({ only: null });
  });

  it('opens with the linked sort and writes a new one back, keeping the filter', () => {
    const { page, navigate } = setup({ sort: 'unread' });
    expect(page.sort()).toBe('unread');
    page.setSort('name');
    expect(navigate.mock.calls.at(-1)?.[1]).toMatchObject({
      queryParams: { sort: 'name' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    page.setSort('added');
    expect(navigate.mock.calls.at(-1)?.[1]?.queryParams).toEqual({ sort: null });
    expect(setup({ sort: 'bogus' }).page.sort()).toBe('added');
  });

  it('opens with the linked name filter and writes typing back without history', () => {
    const { page, navigate } = setup({ q: 'rust' });
    expect(page.nameFilter()).toBe('rust');
    page.setNameFilter('go');
    expect(page.nameFilter()).toBe('go');
    expect(navigate.mock.calls.at(-1)?.[1]).toMatchObject({
      queryParams: { q: 'go' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    page.setNameFilter('  ');
    expect(navigate.mock.calls.at(-1)?.[1]?.queryParams).toEqual({ q: null });
  });

  it('clears the name filter when another account signs in', () => {
    const { page, session, fixture } = setup({ q: 'rust' });
    session.set({ user: { id: 'user-2' } });
    fixture.detectChanges();
    expect(page.nameFilter()).toBe('');
  });

  it('starts a switched-to account unfiltered', () => {
    const { page, session, fixture } = setup({ only: 'duplicates' });
    session.set({ user: { id: 'user-2' } });
    fixture.detectChanges();
    expect(page.duplicatesOnly()).toBe(false);
  });
});
