import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { PlainTextPipe } from '../../shared/plain-text';
import { catchError, forkJoin, map, of } from 'rxjs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MeService } from '../../services/me';
import { AuthService } from '../../services/auth';
import { SubscriptionService } from '../../services/subscription';
import { ReadingStreamService } from '../../services/reading-stream';
import { DuplicateSubscription, OpmlImportResult, SubscribedFeed, UserFolder } from '../../models';
import { apiMessage, isRateLimited, retryAfterSeconds } from '../../shared/http-errors';
import { ObCallout } from '../../ui/callout/callout';
import { ObIcon } from '../../ui/icon/icon';
import { ObLoading, ObEmpty, ObError } from '../../ui/state/state';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ToastService } from '../../ui/toast/toast';
import { ConfirmService } from '../../ui/confirm/confirm';
import { SubscriptionHealth, replacementSearchSite, subscriptionHealth } from '../../shared/subscription-health';

/** One line on a card: another subscription that carries the same posts. */
export interface DuplicateNote {
  otherId: string;
  otherTitle: string;
  text: string;
}

export interface FolderGroup {
  folder: UserFolder;
  feeds: SubscribedFeed[];
}

/** Subscriptions, plus OPML interchange with other readers. */
export type FeedSort = 'added' | 'name' | 'unread';

function asFeedSort(value: string | null): FeedSort {
  return value === 'name' || value === 'unread' ? value : 'added';
}

@Component({
  selector: 'app-my-feeds',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, PlainTextPipe, NgTemplateOutlet, RouterLink, ObCallout, ObIcon, ObLoading, ObEmpty, ObError, ObPageHeader],
  templateUrl: './my-feeds.html',
  styleUrl: './my-feeds.scss',
})
export class MyFeeds {
  protected auth = inject(AuthService);
  private me = inject(MeService);
  private subs = inject(SubscriptionService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private stream = inject(ReadingStreamService);
  private route = inject(ActivatedRoute);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private router = inject(Router);
  /** ?only=attention|duplicates, so returning from a source page keeps the filter. */
  private readonly linkedOnly = this.route.snapshot.queryParamMap.get('only');

  /** Order inside each folder: as subscribed (the list's own order), by the
   * name the reader sees, or most unread first. In the URL as `?sort=` so the
   * way back from a source keeps it. */
  sort = signal<FeedSort>(asFeedSort(this.route.snapshot.queryParamMap.get('sort')));

  setSort(value: string): void {
    const sort = asFeedSort(value);
    this.sort.set(sort);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort: sort === 'added' ? null : sort },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  private loadedOnce = false;

  feeds = signal<SubscribedFeed[]>([]);

  /**
   * Unread articles per source, from the same counts the nav badge shows
   * (loaded once per sign-in and kept current by reads elsewhere). Muted
   * sources are left out of the stream, so they never appear here.
   */
  private unreadByFeed = computed(
    () => new Map(this.stream.feedCounts().map((f) => [f.feed_id, f.unread_count])),
  );

  /** The name the reader sees on the card: their own, else the catalog title. */
  /** Site to search for a failing or stopped source's new feed, if any. */
  findSiteFor(feed: SubscribedFeed, health: SubscriptionHealth): string | null {
    return replacementSearchSite(feed, health);
  }

  feedName(feed: SubscribedFeed): string {
    return feed.custom_title || feed.title;
  }

  unreadFor(feedId: string): number {
    return this.unreadByFeed().get(feedId) ?? 0;
  }

  folderUnread(group: FolderGroup): number {
    return group.feeds.reduce((sum, feed) => sum + this.unreadFor(feed.id), 0);
  }

  /** The caller's folders in their chosen order (GET /me/folders). */
  folders = signal<UserFolder[]>([]);
  newFolderName = signal('');
  creatingFolder = signal(false);
  /** Folder id whose name editor is open, one at a time like renamingId. */
  editingFolderId = signal<string | null>(null);
  folderNameValue = signal('');
  /** A rename, reorder or delete of a folder is in flight. One at a time,
   * because a reorder sends the whole list and must not race another change. */
  folderBusy = signal(false);
  /** Feed ids with a folder move in flight, guarded per card like mutingIds. */
  movingIds = signal<ReadonlySet<string>>(new Set());

  /** Sources that need the reader's attention (stopped, failing for days, or
   * with no articles), keyed by feed id. See shared/subscription-health. */
  health = computed(() => {
    const now = Date.now();
    const map = new Map<string, SubscriptionHealth>();
    for (const feed of this.feeds()) {
      const h = subscriptionHealth(feed, now);
      if (h) map.set(feed.id, h);
    }
    return map;
  });

  /** Shows only the sources in `health`. Turns itself off once none are left. */
  attentionOnly = signal(this.linkedOnly === 'attention');
  showAttentionOnly = computed(() => this.attentionOnly() && this.health().size > 0);

  toggleAttentionOnly(): void {
    this.attentionOnly.update((on) => !on);
    this.duplicatesOnly.set(false);
    this.syncOnly();
  }

  /** Writes the filter in force to the URL without adding history. */
  private syncOnly(): void {
    const only = this.attentionOnly() ? 'attention' : this.duplicatesOnly() ? 'duplicates' : null;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { only },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Raw pairs from GET /me/duplicate-feeds, for the signed-in user. */
  duplicatePairs = signal<DuplicateSubscription[]>([]);

  /**
   * Per-card notes for subscriptions that overlap another subscription,
   * keyed by feed id. Pairs whose other side is no longer in the list
   * (unsubscribed since the check) are dropped, so unsubscribing one side
   * clears the note on the other without a reload.
   */
  duplicates = computed(() => {
    const byId = new Map(this.feeds().map((f) => [f.id, f]));
    const notes = new Map<string, DuplicateNote[]>();
    const add = (id: string, note: DuplicateNote) => {
      notes.set(id, [...(notes.get(id) ?? []), note]);
    };
    for (const pair of this.duplicatePairs()) {
      const a = byId.get(pair.feed_id);
      const b = byId.get(pair.other_feed_id);
      if (!a || !b) continue;
      const nameA = a.custom_title || a.title;
      const nameB = b.custom_title || b.title;
      if (pair.kind === 'mirror') {
        add(a.id, { otherId: b.id, otherTitle: nameB, text: `和「${nameB}」最近的文章幾乎相同（${pair.shared}/${pair.sample} 篇）` });
        add(b.id, { otherId: a.id, otherTitle: nameA, text: `和「${nameA}」最近的文章幾乎相同（${pair.shared}/${pair.other_sample} 篇）` });
        continue;
      }
      // The smaller side is the one mostly contained in the other.
      const [inner, outer, innerSample, outerSample] =
        pair.sample <= pair.other_sample
          ? [a, b, pair.sample, pair.other_sample]
          : [b, a, pair.other_sample, pair.sample];
      const innerName = inner.custom_title || inner.title;
      const outerName = outer.custom_title || outer.title;
      add(inner.id, {
        otherId: outer.id,
        otherTitle: outerName,
        text: `最近的文章大多也出現在「${outerName}」（${pair.shared}/${innerSample} 篇）`,
      });
      add(outer.id, {
        otherId: inner.id,
        otherTitle: innerName,
        text: `「${innerName}」最近的文章大多也在這裡（${pair.shared}/${outerSample} 篇）`,
      });
    }
    return notes;
  });

  /** How many pairs still have both sides subscribed. */
  duplicateCount = computed(() => {
    const ids = new Set(this.feeds().map((f) => f.id));
    return this.duplicatePairs().filter((p) => ids.has(p.feed_id) && ids.has(p.other_feed_id)).length;
  });

  /** Shows only the sources in `duplicates`. Turns itself off once none are left. */
  duplicatesOnly = signal(this.linkedOnly === 'duplicates');
  showDuplicatesOnly = computed(() => this.duplicatesOnly() && this.duplicates().size > 0);

  toggleDuplicatesOnly(): void {
    this.duplicatesOnly.update((on) => !on);
    this.attentionOnly.set(false);
    this.syncOnly();
  }

  /**
   * Subscriptions grouped by folder in folder order, plus 未分類 for the rest.
   * A folder_id that isn't in the folder list (deleted in another tab) is
   * treated as 未分類 rather than hiding the feed.
   */
  /** 篩選來源: narrows the list to sources whose name (the reader's own
   * name first) or address contains the text, case-insensitively. Kept in
   * the URL as `?q=` (like `?sort=`), so the way back from a source keeps it;
   * Escape in the box clears it. */
  nameFilter = signal((this.route.snapshot.queryParamMap.get('q') ?? '').slice(0, 100));

  setNameFilter(value: string): void {
    this.nameFilter.set(value);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: value.trim() ? value : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  hasFolderMatches = computed(() => this.groups().folders.some((g) => g.feeds.length > 0));
  /** Any of the three narrowings is on: a folder with nothing left in it is
   * hidden rather than described as empty. */
  narrowed = computed(() => this.showAttentionOnly() || this.showDuplicatesOnly() || this.nameFilter().trim() !== '');

  groups = computed(() => {
    const folders = this.folders();
    const health = this.health();
    const duplicates = this.duplicates();
    const needle = this.nameFilter().trim().toLowerCase();
    const feeds = (
      this.showAttentionOnly()
        ? this.feeds().filter((f) => health.has(f.id))
        : this.showDuplicatesOnly()
          ? this.feeds().filter((f) => duplicates.has(f.id))
          : this.feeds()
    ).filter(
      (f) =>
        !needle ||
        (f.custom_title || f.title || '').toLowerCase().includes(needle) ||
        (f.url || '').toLowerCase().includes(needle),
    );
    const sort = this.sort();
    if (sort === 'name') {
      feeds.sort((a, b) => this.feedName(a).localeCompare(this.feedName(b), 'zh-Hant'));
    } else if (sort === 'unread') {
      // Stable: equal counts keep the subscribed order.
      feeds.sort((a, b) => this.unreadFor(b.id) - this.unreadFor(a.id));
    }
    const known = new Set(folders.map((f) => f.id));
    return {
      folders: folders.map((folder): FolderGroup => ({
        folder,
        feeds: feeds.filter((f) => f.folder_id === folder.id),
      })),
      unfiled: feeds.filter((f) => !f.folder_id || !known.has(f.folder_id)),
    };
  });
  loading = signal(false);
  /** Why the subscription list didn't load; '' once it has. Shown only while
   * there is no list to keep on screen. */
  loadError = signal('');
  importResult = signal<OpmlImportResult | null>(null);
  showFailures = signal(false);
  exporting = signal(false);
  importing = signal(false);

  /** Feed id whose custom-title editor is currently open, one at a time. */
  renamingId = signal<string | null>(null);
  renameValue = signal('');
  renaming = signal(false);

  /** Feed ids with a mute/unmute PATCH currently in flight — unlike renaming
   * (one editor open at a time), muting has no shared UI state to protect,
   * so each card's own button only needs to guard against a second click on
   * itself, not against every other card's button. */
  mutingIds = signal<ReadonlySet<string>>(new Set());

  /** User id the subscriptions have already been loaded for. */
  private loadedFor: string | null = null;

  /**
   * `asOf` ticket of the last response actually applied to `feeds`. Two
   * loads for the *same* user id can still race (initial load vs. a
   * post-OPML-import reload); the `requestedFor` identity check alone can't
   * tell an older-but-slower response from a newer-but-faster one that
   * already landed. Mirrors SubscriptionService's own lastAppliedAsOf.
   */
  private lastAppliedAsOf = -1;

  /**
   * Set while a load() triggered by the reconciliation effect below is in
   * flight. SubscriptionService.sync() (called from every load()'s success
   * handler) always publishes a fresh `ids` Set, even when its contents are
   * unchanged — so without this guard, a feed that's still missing right
   * after that reload (e.g. its subscribe POST elsewhere hasn't committed
   * yet) would trigger another load() immediately, and again, for as long
   * as the write stays unconfirmed.
   */
  private reloadingForMissingId = false;

  constructor() {
    // Not `if (session()) load()` in ngOnInit: AuthService restores the persisted
    // session asynchronously, so on a direct visit that check runs before the
    // session exists and never runs again. The template would then flip from
    // "please sign in" to an empty subscription list once the session landed.
    //
    // Keyed on the user id so signing out and back in — or switching accounts —
    // reloads rather than showing the previous user's list.
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (!userId) {
        this.loadedFor = null;
        return;
      }
      if (this.loadedFor === userId) return;
      // Drops any rename editor left open by whoever was signed in before:
      // otherwise its unsaved custom_title survives the switch, and if the
      // new user's list includes the same feed id, saveRename would submit
      // the previous user's text under the new user's subscription.
      this.renamingId.set(null);
      this.renameValue.set('');
      this.editingFolderId.set(null);
      // The previous reader's list must not stay behind for a failed load to
      // reveal under the new account.
      this.feeds.set([]);
      this.loadError.set('');
      this.folders.set([]);
      this.duplicatePairs.set([]);
      // A filter linked from the URL holds for the first reader; a later
      // account switch starts the new reader unfiltered.
      if (this.loadedOnce && this.duplicatesOnly()) {
        this.duplicatesOnly.set(false);
        this.syncOnly();
      }
      if (this.loadedOnce && this.nameFilter()) this.setNameFilter('');
      this.loadedOnce = true;
      this.loadedFor = userId;
      this.load();
      this.loadFolders();
      this.loadDuplicates();
    });

    // Reconciles this page's own rendered list with a subscribe/unsubscribe
    // that lands while it's open — e.g. (un)subscribing from feed detail,
    // then navigating here before that request settles: this page's own
    // load() can return the pre-write snapshot, and nothing else would tell
    // it once SubscriptionService's cache (the actual source of truth)
    // catches up. Removals are applied directly; SubscriptionService only
    // holds ids, not full Feed objects, so a newly subscribed id triggers an
    // actual reload to fetch that feed's data rather than being inserted
    // here.
    effect(() => {
      const ids = this.subs.ids();
      // hasNewId is computed from `current` inside the updater callback
      // (not via this.feeds() directly) so this effect only tracks
      // this.subs.ids() as a dependency — reading this.feeds() here too
      // would make the .update() write below re-trigger this same effect.
      let hasNewId = false;
      this.feeds.update((current) => {
        hasNewId = [...ids].some((id) => !current.some((f) => f.id === id));
        return current.filter((f) => ids.has(f.id));
      });
      if (hasNewId && this.loadedFor && !this.reloadingForMissingId) {
        this.reloadingForMissingId = true;
        this.load();
      }
    });
  }

  load(): void {
    this.loading.set(true);
    // Captured so a response that outlives the user it was fetched for
    // (signed out, or switched accounts, before this returned) gets dropped
    // instead of showing this page's own list under the wrong account, or
    // passing that stale data into the shared SubscriptionService cache via
    // sync() below — sync() itself has no way to know which user a given
    // Feed[] was fetched for, so this check has to happen here.
    const requestedFor = this.auth.session()?.user?.id ?? null;
    // See SubscriptionService.beginFetch(): drawn before issuing the
    // request, so sync() below can correctly order this snapshot against
    // writes and against any other fetch (e.g. SubscriptionService's own
    // load()) racing it.
    const asOf = this.subs.beginFetch();
    this.me.listSubscriptions().subscribe({
      next: (feeds) => {
        // Cleared unconditionally, regardless of which call site started
        // this particular load(): this specific flight is over either way,
        // and the reconciliation effect will re-trigger another one itself
        // if the id it cared about is still missing once ids() next changes.
        this.reloadingForMissingId = false;
        // Checked before touching `loading`: if this is a stale response
        // arriving after an account switch, a genuinely in-flight load for
        // the new account is likely still running, and clearing `loading`
        // here would flash an empty list before that one lands.
        if ((this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.loading.set(false);
        // Guards against a same-user race: an older, slower load() response
        // (e.g. the initial load) arriving after a newer one (e.g. a
        // post-OPML-import reload) already applied. requestedFor alone can't
        // catch this since both requests share the same user id.
        if (asOf < this.lastAppliedAsOf) return;
        this.lastAppliedAsOf = asOf;
        this.loadError.set('');
        this.feeds.set(feeds);
        // Reconciles the shared subscription cache from the same response,
        // rather than have SubscriptionService.load() fire a second, redundant
        // GET /me/feeds for the very list this page just fetched.
        this.subs.sync(feeds, asOf);
      },
      error: (e: unknown) => {
        this.reloadingForMissingId = false;
        if ((this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.loading.set(false);
        const message = apiMessage(e, '讀取訂閱失敗');
        // With a list already on screen (a reload after an import, say) it
        // stays, and the failure is a toast; with none, the page says so
        // instead of claiming there are no subscriptions.
        if (this.feeds().length > 0) this.toast.danger(message);
        else this.loadError.set(message);
      },
    });
  }

  /** Archived sources: they will never get another article. */
  stoppedFeeds = computed(() => this.feeds().filter((f) => this.health().get(f.id)?.kind === 'stopped'));
  unsubscribingStopped = signal(false);

  /** Cleans out every subscription to an archived source at once, after a
   * confirmation; one summary toast instead of one per source. */
  async unsubscribeStopped(): Promise<void> {
    const stopped = this.stoppedFeeds();
    if (!stopped.length || this.unsubscribingStopped()) return;
    const ok = await this.confirm.ask({
      heading: `取消訂閱 ${stopped.length} 個已停止更新的來源？`,
      body: '這些來源已停止抓取，不會再有新文章。已讀、收藏與稍後讀的文章不受影響。',
      confirmLabel: '取消訂閱',
      danger: true,
    });
    if (!ok || this.unsubscribingStopped()) return;
    const requestedFor = this.auth.session()?.user?.id ?? null;
    this.unsubscribingStopped.set(true);
    forkJoin(
      stopped.map((feed) =>
        this.me.unsubscribe(feed.id).pipe(
          map(() => feed.id),
          catchError(() => of(null)),
        ),
      ),
    ).subscribe((results) => {
      this.unsubscribingStopped.set(false);
      if (!requestedFor || (this.auth.session()?.user?.id ?? null) !== requestedFor) return;
      const done = new Set(results.filter((id): id is string => id !== null));
      this.feeds.update((list) => list.filter((f) => !done.has(f.id)));
      for (const id of done) this.subs.markUnsubscribed(id);
      const failed = stopped.length - done.size;
      if (failed) this.toast.danger(`取消訂閱了 ${done.size} 個，${failed} 個失敗，可以再試一次`);
      else this.toast.info(`已取消訂閱 ${done.size} 個已停止更新的來源`);
    });
  }

  unsubscribe(feed: SubscribedFeed): void {
    // Captured so a response arriving after a sign-out/account switch can't
    // remove this feed from whoever is signed in *now*'s list, or tell the
    // shared cache it was unsubscribed for them — same class of bug as
    // SubscriptionService.unsubscribe()'s own guard.
    const requestedFor = this.auth.session()?.user?.id ?? null;
    this.me.unsubscribe(feed.id).subscribe({
      next: () => {
        if (!requestedFor || (this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.toast.info(`已取消訂閱：${feed.title}`);
        this.feeds.update((list) => list.filter((f) => f.id !== feed.id));
        // Keeps FeedDetail/FeedList/Discover, which all read SubscriptionService
        // rather than their own copy, in sync without a redundant DELETE of
        // their own.
        this.subs.markUnsubscribed(feed.id);
        if (this.renamingId() === feed.id) this.renamingId.set(null);
      },
      error: (e: unknown) => {
        if (!requestedFor || (this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.toast.danger(apiMessage(e, '取消訂閱失敗'));
      },
    });
  }

  startRename(feed: SubscribedFeed): void {
    // Guards against opening a second editor (or re-seeding this one) while
    // a save for the currently open editor is still in flight — the save's
    // own response handler keys off renamingId/renameValue at completion
    // time, so switching them mid-flight would apply the wrong feed/value.
    if (this.renaming()) return;
    this.renamingId.set(feed.id);
    this.renameValue.set(feed.custom_title ?? '');
    // The editor replaces the button that opened it, so focus would otherwise
    // fall back to the page; it goes into the field instead.
    this.focusAfterRender('input[data-rename-input]', true);
  }

  cancelRename(): void {
    const id = this.renamingId();
    this.renamingId.set(null);
    if (id) this.focusAfterRender(`button[data-rename-for="${id}"]`);
  }

  private focusAfterRender(selector: string, select = false): void {
    afterNextRender(
      () => {
        const el = this.host.nativeElement.querySelector<HTMLInputElement | HTMLButtonElement>(selector);
        el?.focus();
        if (select && el instanceof HTMLInputElement) el.select();
      },
      { injector: this.injector },
    );
  }

  /** Blank clears the custom title, same normalization as the backend
   * applies — see MeService.updateSubscription. */
  saveRename(feed: SubscribedFeed): void {
    // The [disabled] bindings on the save/cancel buttons don't reach the
    // input's own (keydown.enter) handler, which is how this got called
    // twice for one edit in the first place.
    if (this.renaming()) return;
    const requestedFor = this.auth.session()?.user?.id ?? null;
    const value = this.renameValue().trim() || null;
    this.renaming.set(true);
    this.me.updateSubscription(feed.id, value).subscribe({
      next: () => {
        this.renaming.set(false);
        if (!requestedFor || (this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.feeds.update((list) =>
          list.map((f) => (f.id === feed.id ? { ...f, custom_title: value } : f)),
        );
        this.renamingId.set(null);
        this.focusAfterRender(`button[data-rename-for="${feed.id}"]`);
      },
      error: (e: unknown) => {
        this.renaming.set(false);
        if (!requestedFor || (this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.toast.danger(apiMessage(e, '設定顯示名稱失敗'));
      },
    });
  }

  toggleMute(feed: SubscribedFeed): void {
    if (this.mutingIds().has(feed.id)) return;
    const requestedFor = this.auth.session()?.user?.id ?? null;
    const nextMuted = !feed.muted_at;
    this.mutingIds.update((ids) => new Set(ids).add(feed.id));
    this.me.setMuted(feed.id, nextMuted).subscribe({
      next: () => {
        // Cleared unconditionally, same reasoning as load()'s
        // reloadingForMissingId: this flight is over regardless of which
        // user it resolves for.
        this.mutingIds.update((ids) => {
          const next = new Set(ids);
          next.delete(feed.id);
          return next;
        });
        if (!requestedFor || (this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.feeds.update((list) =>
          list.map((f) =>
            f.id === feed.id
              ? { ...f, muted_at: nextMuted ? new Date().toISOString() : null }
              : f,
          ),
        );
      },
      error: (e: unknown) => {
        this.mutingIds.update((ids) => {
          const next = new Set(ids);
          next.delete(feed.id);
          return next;
        });
        if (!requestedFor || (this.auth.session()?.user?.id ?? null) !== requestedFor) return;
        this.toast.danger(apiMessage(e, nextMuted ? '靜音失敗' : '取消靜音失敗'));
      },
    });
  }

  private currentUser(): string | null {
    return this.auth.session()?.user?.id ?? null;
  }

  loadFolders(): void {
    const requestedFor = this.currentUser();
    this.me.listFolders().subscribe({
      next: (folders) => {
        if (this.currentUser() !== requestedFor) return;
        this.folders.set(folders);
      },
      error: (e: unknown) => {
        if (this.currentUser() !== requestedFor) return;
        this.toast.danger(apiMessage(e, '讀取資料夾失敗'));
      },
    });
  }

  /**
   * The duplicate check is a hint, so a failure leaves the page as it was
   * instead of raising a toast over the subscription list.
   */
  loadDuplicates(): void {
    const requestedFor = this.currentUser();
    this.me.listDuplicateFeeds().subscribe({
      next: (pairs) => {
        if (this.currentUser() !== requestedFor) return;
        this.duplicatePairs.set(pairs);
      },
      error: () => {},
    });
  }

  createFolder(): void {
    const name = this.newFolderName().trim();
    if (!name || this.creatingFolder()) return;
    const requestedFor = this.currentUser();
    this.creatingFolder.set(true);
    this.me.createFolder(name).subscribe({
      next: (folder) => {
        this.creatingFolder.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.folders.update((list) => [...list, folder]);
        this.newFolderName.set('');
      },
      error: (e: unknown) => {
        this.creatingFolder.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.toast.danger(apiMessage(e, '新增資料夾失敗'));
      },
    });
  }

  startFolderRename(folder: UserFolder): void {
    if (this.folderBusy()) return;
    this.editingFolderId.set(folder.id);
    this.folderNameValue.set(folder.name);
    this.focusAfterRender('input[data-folder-name-input]', true);
  }

  cancelFolderRename(): void {
    const id = this.editingFolderId();
    this.editingFolderId.set(null);
    if (id) this.focusAfterRender(`button[data-folder-rename-for="${id}"]`);
  }

  saveFolderRename(folder: UserFolder): void {
    const name = this.folderNameValue().trim();
    if (this.folderBusy()) return;
    if (!name || name === folder.name) {
      this.cancelFolderRename();
      return;
    }
    const requestedFor = this.currentUser();
    this.folderBusy.set(true);
    this.me.renameFolder(folder.id, name).subscribe({
      next: (saved) => {
        this.folderBusy.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.folders.update((list) => list.map((f) => (f.id === folder.id ? { ...f, name: saved.name } : f)));
        this.editingFolderId.set(null);
        this.focusAfterRender(`button[data-folder-rename-for="${folder.id}"]`);
      },
      error: (e: unknown) => {
        this.folderBusy.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.toast.danger(apiMessage(e, '重新命名資料夾失敗'));
      },
    });
  }

  /** Moves a folder one place up (-1) or down (+1) and saves the whole order. */
  moveFolder(folder: UserFolder, step: -1 | 1): void {
    if (this.folderBusy()) return;
    const list = this.folders();
    const from = list.findIndex((f) => f.id === folder.id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= list.length) return;
    const next = [...list];
    [next[from], next[to]] = [next[to], next[from]];
    const previous = list;
    const requestedFor = this.currentUser();
    this.folderBusy.set(true);
    this.folders.set(next);
    this.me.reorderFolders(next.map((f) => f.id)).subscribe({
      next: (saved) => {
        this.folderBusy.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.folders.set(saved);
      },
      error: (e: unknown) => {
        this.folderBusy.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        // The server keeps the old order; most likely the list changed in
        // another tab, so reload it rather than guess.
        this.folders.set(previous);
        this.loadFolders();
        this.toast.danger(apiMessage(e, '調整資料夾順序失敗'));
      },
    });
  }

  async deleteFolder(group: FolderGroup): Promise<void> {
    if (this.folderBusy()) return;
    const ok = await this.confirm.ask({
      heading: `刪除資料夾「${group.folder.name}」？`,
      body: group.feeds.length
        ? `裡面的 ${group.feeds.length} 個訂閱會保留，移到「未分類」。`
        : '這個資料夾是空的。',
      confirmLabel: '刪除資料夾',
      danger: true,
    });
    if (!ok || this.folderBusy()) return;
    const requestedFor = this.currentUser();
    const folderId = group.folder.id;
    this.folderBusy.set(true);
    this.me.deleteFolder(folderId).subscribe({
      next: () => {
        this.folderBusy.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.folders.update((list) => list.filter((f) => f.id !== folderId));
        this.feeds.update((list) =>
          list.map((f) => (f.folder_id === folderId ? { ...f, folder_id: null } : f)),
        );
        if (this.editingFolderId() === folderId) this.editingFolderId.set(null);
      },
      error: (e: unknown) => {
        this.folderBusy.set(false);
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.toast.danger(apiMessage(e, '刪除資料夾失敗'));
      },
    });
  }

  /** `folderId` '' means 未分類 (the select's first option). */
  moveToFolder(feed: SubscribedFeed, folderId: string): void {
    const target = folderId || null;
    if (this.movingIds().has(feed.id) || target === (feed.folder_id ?? null)) return;
    const requestedFor = this.currentUser();
    const done = () =>
      this.movingIds.update((ids) => {
        const next = new Set(ids);
        next.delete(feed.id);
        return next;
      });
    this.movingIds.update((ids) => new Set(ids).add(feed.id));
    this.me.setFolder(feed.id, target).subscribe({
      next: () => {
        done();
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        this.feeds.update((list) =>
          list.map((f) => (f.id === feed.id ? { ...f, folder_id: target } : f)),
        );
      },
      error: (e: unknown) => {
        done();
        if (!requestedFor || this.currentUser() !== requestedFor) return;
        // The folder may have been deleted elsewhere: refresh the list so the
        // select stops offering it.
        this.loadFolders();
        this.toast.danger(apiMessage(e, '移動到資料夾失敗'));
      },
    });
  }

  onOpml(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.importing.set(true);
    this.showFailures.set(false);
    this.me.importOpml(file).subscribe({
      next: (result) => {
        this.importing.set(false);
        this.importResult.set(result);
        this.load();
        // An import can create folders from the file's outline groups, and
        // can add a subscription that repeats one already here.
        this.loadFolders();
        this.loadDuplicates();
      },
      error: (e: unknown) => {
        this.importing.set(false);
        this.toast.danger(
          isRateLimited(e)
            ? `OPML 匯入太頻繁，請 ${retryAfterSeconds(e)} 秒後再試`
            : apiMessage(e, 'OPML 匯入失敗'),
        );
      },
    });

    // Lets the same file be picked again after a failed attempt; without this the
    // change event never fires a second time for an identical selection.
    input.value = '';
  }

  /**
   * Fetches the OPML through HttpClient so the auth interceptor attaches the
   * token, then saves it. See MeService.exportOpml — the old <a href> always 401'd.
   */
  exportOpml(): void {
    this.exporting.set(true);
    this.me.exportOpml().subscribe({
      next: (blob) => {
        this.exporting.set(false);
        const url = URL.createObjectURL(blob);
        try {
          const link = document.createElement('a');
          link.href = url;
          link.download = 'driftread.opml';
          link.click();
        } finally {
          // Released either way; a retained object URL pins the blob in memory.
          URL.revokeObjectURL(url);
        }
      },
      error: (e: unknown) => {
        this.exporting.set(false);
        this.toast.danger(apiMessage(e, 'OPML 匯出失敗'));
      },
    });
  }

  toggleFailures(): void {
    this.showFailures.update((open) => !open);
  }

  async copyFailures(): Promise<void> {
    const failed = this.importResult()?.failed ?? [];
    try {
      await navigator.clipboard.writeText(failed.join('\n'));
      this.toast.success('已複製失敗清單');
    } catch {
      // Clipboard access needs a secure context and can be denied outright.
      this.toast.warning('無法存取剪貼簿，請手動選取複製');
    }
  }
}
