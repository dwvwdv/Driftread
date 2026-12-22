import { DatePipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { ActivatedRoute, NavigationEnd, ParamMap, Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../services/auth';
import { ReadProgressChip } from '../../shared/read-progress-chip';
import { ScrollPast } from '../../shared/scroll-past';
import { ReadingStreamService, streamTime } from '../../services/reading-stream';
import { MeService } from '../../services/me';
import { BookmarkType, StreamArticle, UNFILED_FOLDER, UserFolder } from '../../models';
import { apiMessage } from '../../shared/http-errors';
import { isWebUrl, stripHtml } from '../../shared/html';
import { dayLabel } from '../../shared/day-label';
import { pageTitle } from '../../shared/page-title';
import { ignoreShortcut } from '../../shared/shortcuts';
import { ConfirmService } from '../../ui/confirm/confirm';
import { ObIcon } from '../../ui/icon/icon';
import { ObListRow } from '../../ui/list-row/list-row';
import { ObLoading, ObError, ObEmpty } from '../../ui/state/state';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ObStat } from '../../ui/stat/stat';
import { ToastService } from '../../ui/toast/toast';

/**
 * The primary reading entry point (TODO.md "我的閱讀流"): an aggregated,
 * cursor-paginated timeline of every article from every feed the reader is
 * subscribed to, with unread counts, read/unread state and filters.
 *
 * "我的訂閱" (`my-feeds`) keeps its own role — source management (OPML,
 * unsubscribe) — this page is where reading actually happens; see the nav
 * link order in public-layout.
 */
const AUTO_READ_KEY = 'driftread.stream.autoReadOnScroll';

function loadAutoRead(): boolean {
  try {
    return localStorage.getItem(AUTO_READ_KEY) === '1';
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-reading-stream',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReadProgressChip, ScrollPast, RouterLink, DatePipe, ObIcon, ObListRow, ObLoading, ObError, ObEmpty, ObPageHeader, ObStat],
  templateUrl: './reading-stream.html',
  styleUrl: './reading-stream.scss',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class ReadingStream {
  protected auth = inject(AuthService);
  protected stream = inject(ReadingStreamService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private document = inject(DOCUMENT);
  private me = inject(MeService);
  private route = inject(ActivatedRoute);
  private title = inject(Title);

  readonly unfiled = UNFILED_FOLDER;
  feedId = signal<string | null>(null);
  /** One of the reader's folder ids, UNFILED_FOLDER for 未分類, or null for
   * every folder. Timeline only: switching to personal heat clears it. */
  folder = signal<string | null>(null);
  folders = signal<readonly UserFolder[]>([]);
  unreadOnly = signal(false);
  hideRead = signal(false);
  error = signal('');
  mode = signal<'timeline' | 'heat'>('timeline');

  /** `stream.items()` narrowed by the client-only "隱藏已讀" toggle — distinct
   * from `unreadOnly`, which instead changes what GET /me/stream fetches in
   * the first place (see ReadingStreamService.load). */
  visibleItems = computed(() => {
    const items = this.stream.items();
    return this.hideRead() ? items.filter((a) => !a.is_read) : items;
  });

  /** Folder picker entries with unread summed over each folder's sources;
   * 未分類 is listed only when some source sits in no folder. Empty when the
   * reader has no folders, which hides the picker altogether. */
  folderOptions = computed(() => {
    const folders = this.folders();
    if (folders.length === 0) return [];
    const unread = new Map<string | null, number>();
    for (const f of this.stream.feedCounts()) {
      const key = f.folder_id ?? null;
      unread.set(key, (unread.get(key) ?? 0) + f.unread_count);
    }
    const options = folders.map((f) => ({ value: f.id, label: f.name, unread: unread.get(f.id) ?? 0 }));
    if (this.stream.feedCounts().some((f) => !f.folder_id)) {
      options.push({ value: UNFILED_FOLDER, label: '未分類', unread: unread.get(null) ?? 0 });
    }
    return options;
  });

  /** The source picker, narrowed to the chosen folder. */
  feedOptions = computed(() => {
    const folder = this.folder();
    const feeds = this.stream.feedCounts();
    if (!folder) return feeds;
    return feeds.filter((f) => (folder === UNFILED_FOLDER ? !f.folder_id : f.folder_id === folder));
  });

  /** Each row with its preview and, in the timeline, a day heading where the
   * day changes from the row above (今天／昨天／date), so a long stream can be
   * scanned by day. Personal heat is ranked, not dated, so it has none. */
  rows = computed(() => {
    const now = new Date();
    const timeline = this.mode() === 'timeline';
    let previous: string | null = null;
    return this.visibleItems().map((article) => {
      const label = timeline ? dayLabel(article.published_at ?? article.fetched_at, now) : null;
      const day = label !== null && label !== previous ? label : null;
      if (label !== null) previous = label;
      return { article, preview: stripHtml(article.summary), day };
    });
  });

  /** Keyboard selection (j/k). Tracked by article id, not index, so a reload,
   * "隱藏已讀" or a load-more that changes the list never silently moves the
   * cursor onto a different article. */
  selectedId = this.stream.selectedId;
  selectedIndex = computed(() => {
    const id = this.selectedId();
    return id === null ? -1 : this.visibleItems().findIndex((a) => a.id === id);
  });
  showShortcuts = signal(false);

  /** Shortcut table, also rendered by the help panel so the two can't drift. */
  readonly shortcuts: readonly { keys: string; label: string }[] = [
    { keys: 'j／k', label: '下一篇／上一篇' },
    { keys: 'o 或 Enter', label: '開啟選取的文章' },
    { keys: 'v', label: '在新分頁開啟原文並標為已讀' },
    { keys: 'm', label: '切換已讀／未讀' },
    { keys: 's', label: '加入／移出稍後讀' },
    { keys: 'f', label: '收藏／取消收藏' },
    { keys: 'r', label: '重新整理' },
    { keys: '/', label: '搜尋' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
    { keys: 'Esc', label: '取消選取' },
  ];

  get emptyMessage(): string {
    if (this.mode() === 'heat') return '近期沒有符合你偏好的文章。';
    if (this.feedId() || this.folder() || this.unreadOnly() || this.hideRead()) {
      return '沒有符合目前篩選條件的文章。';
    }
    return '訂閱一些信息源，文章就會出現在這裡。';
  }

  /** User id the stream has already been loaded for — same asynchronous-
   * session-restore reasoning as MyFeeds/Bookmarks: a one-shot check in
   * ngOnInit would run before AuthService restores the persisted session on
   * a direct visit and never run again. */
  private loadedFor: string | null = null;

  /** The tab reads 「(12) 我的閱讀」 while anything is unread, so a stream
   * left open in a background tab shows what is waiting. */
  private tabTitle(): string {
    const unread = this.auth.session() ? this.stream.totalUnread() : 0;
    const count = unread > 999 ? '999+' : String(unread);
    return pageTitle(unread > 0 ? `(${count}) 我的閱讀` : '我的閱讀', '我的閱讀');
  }

  constructor() {
    // The router puts the route's own title back after every navigation, and
    // changing a filter is one (filters live in the URL), so re-apply after it.
    effect(() => this.title.setTitle(this.tabTitle()));
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.title.setTitle(this.tabTitle()));

    // Opening an article right after scrolling still records what was
    // scrolled past; the service outlives this page.
    inject(DestroyRef).onDestroy(() => this.flushAutoRead());

    // Filters live in the URL (?feed=&folder=&unread=1&hide=read&mode=heat):
    // coming back from an article recreates this page, and without it the
    // reader landed on the unfiltered stream every time. Emits synchronously
    // on subscribe, so the first load below already uses the URL's filters.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => this.applyParams(params));

    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (!userId) {
        this.loadedFor = null;
        this.resetSaved();
        this.clearAutoRead();
        return;
      }
      if (this.loadedFor === userId) return;
      if (this.loadedFor !== null) {
        this.resetSaved();
        this.clearAutoRead();
      }
      this.loadedFor = userId;
      this.initialLoad();
    });

    // Look up 稍後讀 for rows as they appear (first page, load more, reloads).
    effect(() => {
      const items = this.stream.items();
      if (!this.auth.session()?.user?.id) return;
      untracked(() => this.lookUpSaved(items));
    });
  }

  /** A list loaded this recently is kept when the page is recreated (coming
   * back from an article); `r` and the refresh button always reload. */
  private static readonly FRESH_MS = 5 * 60 * 1000;

  private get filters() {
    return { feedId: this.feedId(), folder: this.folder(), unreadOnly: this.unreadOnly(), mode: this.mode() };
  }

  /** First load for this page instance: folders and counts always; the list
   * only when the service doesn't already hold a fresh one for these filters. */
  private initialLoad(): void {
    if (!this.stream.hasFreshPage(this.filters, ReadingStream.FRESH_MS)) {
      this.reload();
      return;
    }
    this.error.set('');
    this.loadFolders();
    this.stream.loadCounts((e) => this.toast.danger(apiMessage(e, '讀取未讀數失敗')));
  }

  /** Full refresh (first visit, the refresh button, `r`): folders too. */
  reload(): void {
    this.loadFolders();
    this.loadStream();
  }

  /** Counts and the first page for the current filters. */
  private loadStream(): void {
    this.error.set('');
    this.stream.loadCounts((e) => this.toast.danger(apiMessage(e, '讀取未讀數失敗')));
    this.stream.load(
      { feedId: this.feedId(), folder: this.folder(), unreadOnly: this.unreadOnly(), mode: this.mode() },
      (e) => this.error.set(apiMessage(e, '讀取閱讀流失敗')),
    );
  }

  /** Only ids that could be real: anything else in a hand-edited URL is
   * dropped instead of being sent to the API and coming back as an error. */
  private static readonly UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  private applyParams(params: ParamMap): void {
    const feed = params.get('feed');
    const folder = params.get('folder');
    const mode = params.get('mode') === 'heat' ? 'heat' : 'timeline';
    const next = {
      feedId: feed && ReadingStream.UUID.test(feed) ? feed : null,
      folder:
        mode === 'timeline' && folder && (folder === UNFILED_FOLDER || ReadingStream.UUID.test(folder))
          ? folder
          : null,
      unreadOnly: params.get('unread') === '1',
      hideRead: params.get('hide') === 'read',
      mode,
    } as const;
    if (
      next.feedId === this.feedId() &&
      next.folder === this.folder() &&
      next.unreadOnly === this.unreadOnly() &&
      next.hideRead === this.hideRead() &&
      next.mode === this.mode()
    ) {
      return;
    }
    const reload =
      next.feedId !== this.feedId() ||
      next.folder !== this.folder() ||
      next.unreadOnly !== this.unreadOnly() ||
      next.mode !== this.mode();
    this.feedId.set(next.feedId);
    this.folder.set(next.folder);
    this.unreadOnly.set(next.unreadOnly);
    this.hideRead.set(next.hideRead);
    this.mode.set(next.mode);
    // Before the first load the effect picks these up; afterwards (e.g. the
    // nav link to a bare /me/stream while filtered) the page follows the URL.
    if (reload && this.loadedFor !== null) this.loadStream();
  }

  /** Replaces the current entry: a filter change is not a place to go back to. */
  private syncUrl(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        feed: this.feedId(),
        folder: this.folder(),
        unread: this.unreadOnly() ? '1' : null,
        hide: this.hideRead() ? 'read' : null,
        mode: this.mode() === 'heat' ? 'heat' : null,
      },
      replaceUrl: true,
    });
  }

  onUnreadOnly(checked: boolean): void {
    this.unreadOnly.set(checked);
    this.loadStream();
    this.syncUrl();
  }

  /**
   * 「捲過自動已讀」: rows the reader scrolled past are marked read, collected
   * for a moment and sent as one batch (ReadingStreamService.markIdsRead).
   * Off by default and kept per browser. Ignored while 隱藏已讀 is on: a row
   * marked read above the viewport would disappear and pull the list up,
   * which would scroll the next rows past too.
   */
  autoRead = signal(loadAutoRead());
  private autoReadQueue = new Set<string>();
  private autoReadTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly AUTO_READ_DELAY_MS = 1000;

  onAutoRead(checked: boolean): void {
    this.autoRead.set(checked);
    try {
      if (checked) localStorage.setItem(AUTO_READ_KEY, '1');
      else localStorage.removeItem(AUTO_READ_KEY);
    } catch {
      // Storage unavailable (private mode): the choice lasts for this page.
    }
    if (!checked) this.clearAutoRead();
  }

  onScrolledPast(article: StreamArticle): void {
    if (!this.autoRead() || this.hideRead() || article.is_read) return;
    this.autoReadQueue.add(article.id);
    if (this.autoReadTimer === null) {
      this.autoReadTimer = setTimeout(() => this.flushAutoRead(), ReadingStream.AUTO_READ_DELAY_MS);
    }
  }

  private flushAutoRead(): void {
    if (this.autoReadTimer !== null) clearTimeout(this.autoReadTimer);
    this.autoReadTimer = null;
    const ids = [...this.autoReadQueue];
    this.autoReadQueue.clear();
    if (!ids.length) return;
    this.stream.markIdsRead(ids, undefined, (e) => this.toast.danger(apiMessage(e, '自動標記已讀失敗')));
  }

  private clearAutoRead(): void {
    if (this.autoReadTimer !== null) clearTimeout(this.autoReadTimer);
    this.autoReadTimer = null;
    this.autoReadQueue.clear();
  }

  onHideRead(checked: boolean): void {
    this.hideRead.set(checked);
    this.syncUrl();
  }

  onMode(value: string): void {
    this.mode.set(value === 'heat' ? 'heat' : 'timeline');
    if (this.mode() === 'heat') this.folder.set(null);
    this.loadStream();
    this.syncUrl();
  }

  onFeedFilter(value: string): void {
    this.feedId.set(value || null);
    this.loadStream();
    this.syncUrl();
  }

  /** Narrows the timeline to one folder (or 未分類). A source filter that
   * falls outside the new folder is dropped rather than left matching nothing. */
  onFolderFilter(value: string): void {
    this.folder.set(value || null);
    const feed = this.feedId();
    if (feed && !this.feedOptions().some((f) => f.feed_id === feed)) this.feedId.set(null);
    this.loadStream();
    this.syncUrl();
  }

  /** Folder names and order for the picker. A failure only leaves the picker
   * hidden; the stream itself still loads. */
  private loadFolders(): void {
    this.me.listFolders().subscribe({
      next: (folders) => {
        this.folders.set(folders);
        const folder = this.folder();
        // The chosen folder was deleted elsewhere: fall back to every folder.
        if (folder && folder !== UNFILED_FOLDER && !folders.some((f) => f.id === folder)) {
          this.folder.set(null);
          this.loadStream();
          this.syncUrl();
        }
      },
      error: () => this.folders.set([]),
    });
  }

  clearFilters(): void {
    this.mode.set('timeline');
    this.feedId.set(null);
    this.folder.set(null);
    this.unreadOnly.set(false);
    this.hideRead.set(false);
    this.loadStream();
    this.syncUrl();
  }

  loadMore(): void {
    this.stream.loadMore(
      { feedId: this.feedId(), folder: this.folder(), unreadOnly: this.unreadOnly() },
      (e) => this.toast.danger(apiMessage(e, '載入更多失敗')),
    );
  }

  /**
   * Reader shortcuts. Ignored while typing in a field, with a modifier held
   * (browser shortcuts stay intact), or while a dialog overlay is open — the
   * confirm dialog owns the keyboard then.
   */
  onKeydown(event: KeyboardEvent): void {
    if (!this.auth.session() || ignoreShortcut(event, this.document)) return;

    const handled = this.handleKey(event.key);
    if (handled) event.preventDefault();
  }

  private handleKey(key: string): boolean {
    switch (key) {
      case 'j':
        this.moveSelection(1);
        return true;
      case 'k':
        this.moveSelection(-1);
        return true;
      case 'o':
      case 'Enter': {
        const article = this.selectedArticle();
        if (!article) return false;
        void this.router.navigate(['/articles', article.id]);
        return true;
      }
      case 'v': {
        const article = this.selectedArticle();
        if (!article || !isWebUrl(article.url)) return false;
        this.document.defaultView?.open(article.url, '_blank', 'noopener,noreferrer');
        // Reading it on the original site is reading it, the same as opening
        // it here (the reader marks it read on open).
        if (!article.is_read) {
          this.stream.markRead(article.id, (e) => this.toast.danger(apiMessage(e, '標記已讀失敗')));
        }
        return true;
      }
      case 'm': {
        const article = this.selectedArticle();
        if (!article || this.stream.isPending(article.id)) return false;
        this.toggleRead(article);
        return true;
      }
      case 's': {
        const article = this.selectedArticle();
        if (!article) return false;
        this.saveForLater(article);
        return true;
      }
      case 'f': {
        const article = this.selectedArticle();
        if (!article) return false;
        this.toggleFavorite(article);
        return true;
      }
      case 'r':
        this.reload();
        return true;
      case '?':
        this.showShortcuts.update((v) => !v);
        return true;
      case 'Escape':
        if (this.showShortcuts()) {
          this.showShortcuts.set(false);
          return true;
        }
        if (this.selectedId() !== null) {
          this.selectedId.set(null);
          return true;
        }
        return false;
      default:
        return false;
    }
  }

  private selectedArticle(): StreamArticle | null {
    const index = this.selectedIndex();
    return index < 0 ? null : this.visibleItems()[index];
  }

  private moveSelection(step: 1 | -1): void {
    const items = this.visibleItems();
    if (items.length === 0) return;
    const current = this.selectedIndex();
    let next: number;
    if (current < 0) {
      next = step === 1 ? 0 : items.length - 1;
    } else {
      next = Math.min(items.length - 1, Math.max(0, current + step));
      // At the bottom, j pulls the next page in — the cursor then continues
      // onto it on the following press.
      if (step === 1 && current === items.length - 1 && this.stream.hasMore() && !this.stream.loadingMore()) {
        this.loadMore();
      }
    }
    const id = items[next].id;
    this.selectedId.set(id);
    this.scrollIntoView(id);
  }

  private scrollIntoView(articleId: string): void {
    const el = this.document.getElementById(`stream-row-${articleId}`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }

  toggleRead(article: StreamArticle): void {
    if (article.is_read) {
      this.stream.markUnread(article.id, (e) => this.toast.danger(apiMessage(e, '標記未讀失敗')));
    } else {
      this.stream.markRead(article.id, (e) => this.toast.danger(apiMessage(e, '標記已讀失敗')));
    }
  }

  /**
   * The reader's 稍後讀 and 收藏 membership for the rows on screen. The
   * stream RPCs carry no bookmark state, so each newly shown row is looked up
   * once (POST /me/bookmarks/lookup, up to 200 ids a request, both kinds in
   * one answer); a toggle from this page updates it optimistically.
   */
  savedIds = signal<ReadonlySet<string>>(new Set());
  savingIds = signal<ReadonlySet<string>>(new Set());
  favoriteIds = signal<ReadonlySet<string>>(new Set());
  favoritingIds = signal<ReadonlySet<string>>(new Set());
  /** Row ids already looked up (or being looked up) for the current reader. */
  private lookedUp = new Set<string>();
  /** Bumped per reader, so a lookup answered after a switch is dropped. */
  private lookupGeneration = 0;

  private readonly bookmarkKinds: Record<BookmarkType, BookmarkKind> = {
    read_later: {
      ids: this.savedIds,
      busy: this.savingIds,
      added: '已加入稍後讀',
      removed: '已移出稍後讀',
      addFailed: '加入稍後讀失敗',
      removeFailed: '移出稍後讀失敗',
    },
    favorite: {
      ids: this.favoriteIds,
      busy: this.favoritingIds,
      added: '已收藏',
      removed: '已取消收藏',
      addFailed: '收藏失敗',
      removeFailed: '取消收藏失敗',
    },
  };

  private resetSaved(): void {
    this.lookupGeneration++;
    this.lookedUp = new Set();
    for (const kind of Object.values(this.bookmarkKinds)) {
      kind.ids.set(new Set());
      kind.busy.set(new Set());
    }
  }

  private lookUpSaved(items: readonly StreamArticle[]): void {
    const ids = items.map((a) => a.id).filter((id) => !this.lookedUp.has(id));
    if (ids.length === 0) return;
    const generation = this.lookupGeneration;
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      chunk.forEach((id) => this.lookedUp.add(id));
      this.me.bookmarkLookup(chunk).subscribe({
        next: (membership) => {
          if (generation !== this.lookupGeneration) return;
          for (const type of ['read_later', 'favorite'] as const) {
            const kind = this.bookmarkKinds[type];
            const member = new Set(membership[type]);
            kind.ids.update((current) => {
              const next = new Set(current);
              for (const id of chunk) {
                // A toggle in flight is the reader's newer intent.
                if (kind.busy().has(id)) continue;
                if (member.has(id)) next.add(id);
                else next.delete(id);
              }
              return next;
            });
          }
        },
        // Unknown state just leaves the buttons as 加入; allow a later retry.
        error: () => chunk.forEach((id) => this.lookedUp.delete(id)),
      });
    }
  }

  /** Triage from the list: keep an article for later, or take it back out,
   * without opening it (which would mark it read). */
  saveForLater(article: StreamArticle): void {
    this.toggleBookmark(article, 'read_later');
  }

  /** Star an article from the list, or take the star off, without opening it. */
  toggleFavorite(article: StreamArticle): void {
    this.toggleBookmark(article, 'favorite');
  }

  private toggleBookmark(article: StreamArticle, type: BookmarkType): void {
    const kind = this.bookmarkKinds[type];
    const id = article.id;
    if (kind.busy().has(id)) return;
    const wasSet = kind.ids().has(id);
    const generation = this.lookupGeneration;
    kind.busy.update((ids) => new Set(ids).add(id));
    kind.ids.update((ids) => (wasSet ? without(ids, id) : new Set(ids).add(id)));
    const request = wasSet ? this.me.removeBookmark(id, type) : this.me.addBookmark(id, type);
    request.subscribe({
      next: () => {
        if (generation !== this.lookupGeneration) return;
        kind.busy.update((ids) => without(ids, id));
        this.toast.info(wasSet ? kind.removed : kind.added);
      },
      error: (e: unknown) => {
        if (generation !== this.lookupGeneration) return;
        kind.busy.update((ids) => without(ids, id));
        kind.ids.update((ids) => (wasSet ? new Set(ids).add(id) : without(ids, id)));
        this.toast.danger(apiMessage(e, wasSet ? kind.removeFailed : kind.addFailed));
      },
    });
  }

  markPageRead(): void {
    this.stream.markAllReadInView(
      (marked) => {
        if (marked > 0) this.toast.info(`已標記 ${marked} 篇為已讀`);
      },
      (e) => this.toast.danger(apiMessage(e, '標記已讀失敗')),
    );
  }

  /** Label of the folder filter in force, for the mark-all prompt and button. */
  folderLabel = computed(() => {
    const folder = this.folder();
    if (!folder) return null;
    return this.folderOptions().find((f) => f.value === folder)?.label ?? '此資料夾';
  });

  /**
   * Marks the article that opens a day and everything older as read, in the
   * current source or folder scope. The cutoff is that article's own stream
   * time rather than the end of the day, so an article that arrived after
   * the page loaded is never marked without having been on screen.
   */
  async markDayAndOlderRead(article: StreamArticle, day: string): Promise<void> {
    const scopedFeed = this.feedId();
    const scopedFolder = this.folder();
    const ok = await this.confirm.ask({
      heading: '標為已讀',
      body: `將把「${day}」與更早的文章標記為已讀${scopedFeed ? '（只限此來源）' : scopedFolder ? '（只限此資料夾）' : ''}，包含尚未載入的部分。`,
      confirmLabel: '標為已讀',
    });
    if (!ok) return;
    const before = new Date(streamTime(article)).toISOString();
    this.stream.markAllReadInScope(
      { feedId: scopedFeed, folder: scopedFolder, before },
      (marked) => this.toast.info(`已標記 ${marked} 篇為已讀`),
      (e) => this.toast.danger(apiMessage(e, '標記已讀失敗')),
    );
  }

  async markScopeRead(): Promise<void> {
    const scopedFeed = this.feedId();
    const scopedFolder = this.folder();
    const scopedFeedTitle = scopedFeed
      ? (this.stream.feedCounts().find((f) => f.feed_id === scopedFeed)?.feed_title ?? '此來源')
      : null;
    const folderLabel = this.folderLabel();
    const ok = await this.confirm.ask({
      heading: '全部標為已讀',
      body: scopedFeedTitle
        ? `將把「${scopedFeedTitle}」的所有文章標記為已讀，包含尚未載入的部分。`
        : folderLabel
          ? `將把資料夾「${folderLabel}」裡所有來源的文章標記為已讀，包含尚未載入的部分。`
          : '將把目前所有已訂閱來源的文章標記為已讀，包含尚未載入的部分。',
      confirmLabel: '全部標為已讀',
    });
    if (!ok) return;

    this.stream.markAllReadInScope(
      scopedFolder ? { feedId: scopedFeed, folder: scopedFolder } : scopedFeed,
      (marked) => this.toast.info(`已標記 ${marked} 篇為已讀`),
      (e) => this.toast.danger(apiMessage(e, '標記已讀失敗')),
    );
  }
}

/** One bookmark kind's row state on this page and its toast wording. */
interface BookmarkKind {
  ids: WritableSignal<ReadonlySet<string>>;
  busy: WritableSignal<ReadonlySet<string>>;
  added: string;
  removed: string;
  addFailed: string;
  removeFailed: string;
}

function without(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  next.delete(id);
  return next;
}
