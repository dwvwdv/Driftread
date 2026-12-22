import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MeService } from '../../services/me';
import { AuthService } from '../../services/auth';
import { ReadProgressChip } from '../../shared/read-progress-chip';
import { ArticleSummary, BookmarkType, BookmarkedArticle } from '../../models';
import { apiMessage } from '../../shared/http-errors';
import { isHistoryNavigation } from '../../shared/page-memory';
import { BookmarkListMemory } from '../../services/bookmark-list-memory';
import { stripHtml } from '../../shared/html';
import { ObListRow } from '../../ui/list-row/list-row';
import { ListKey, ListKeys } from '../../shared/list-keys';
import { Shortcut, ShortcutHelp } from '../../shared/shortcut-help';
import { ReadEvents } from '../../services/read-events';
import { ObIcon } from '../../ui/icon/icon';
import { ObLoading, ObEmpty, ObError } from '../../ui/state/state';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ObTabs } from '../../ui/tabs/tabs';
import { ToastService } from '../../ui/toast/toast';
import { ConfirmService } from '../../ui/confirm/confirm';

/** The most rows the background refresh of a restored list re-reads at once
 * (the endpoint's own limit). */
const MAX_REFRESH = 100;

/**
 * Saved articles: favourites and read-later.
 *
 * Rendered as dense rows rather than a card grid — a reading list is scanned, not
 * browsed.
 */
@Component({
  selector: 'app-bookmarks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ShortcutHelp, ReadProgressChip, ListKeys, ObIcon, RouterLink, DatePipe, ObListRow, ObLoading, ObEmpty, ObError, ObPageHeader, ObTabs],
  templateUrl: './bookmarks.html',
  styleUrl: './bookmarks.scss',
})
export class Bookmarks {
  protected auth = inject(AuthService);
  private me = inject(MeService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private memory = inject(BookmarkListMemory);
  private confirm = inject(ConfirmService);
  private readEvents = inject(ReadEvents);
  /** Built for a back/forward step: the remembered list may be shown. */
  private readonly fromHistory = isHistoryNavigation(this.router);

  protected readonly tabs = ['收藏', '稍後閱讀'] as const;
  /** From ?tab=later, so returning from an article lands on the tab it was opened from. */
  tabIndex = signal(this.route.snapshot.queryParamMap.get('tab') === 'later' ? 1 : 0);
  items = signal<BookmarkedArticle[]>([]);
  /** 快捷鍵 panel (shared/shortcut-help.ts): what this page handles. */
  showShortcuts = signal(false);
  readonly shortcuts: readonly Shortcut[] = [
    { keys: 'j／k', label: '下一篇／上一篇文章' },
    { keys: 'Enter', label: '開啟焦點所在的文章' },
    { keys: 'm', label: '切換已讀／未讀' },
    { keys: '/', label: '搜尋' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
    { keys: 'Esc', label: '關閉快捷鍵說明' },
  ];

  loading = signal(false);
  /** Why the first page of the current tab didn't load; '' when it did. */
  error = signal('');
  loadingMore = signal(false);
  nextCursor = signal<string | null>(null);

  /**
   * Bumped by every fresh load (tab switch, account change). A page that lands
   * after the list it belonged to was replaced is dropped instead of being
   * shown under the wrong tab or appended to the new list.
   */
  private generation = 0;

  /**
   * Rows with the preview text derived once per list, rather than calling
   * stripHtml() from the template on every change-detection pass — a summary
   * written before the parser fix can hold a whole article's worth of markup.
   */
  rows = computed(() =>
    this.items().map((article) => ({ article, preview: stripHtml(article.summary) })),
  );

  get tab(): BookmarkType {
    return this.tabIndex() === 0 ? 'favorite' : 'read_later';
  }

  get emptyMessage(): string {
    return this.tabIndex() === 0 ? '還沒有收藏任何文章。' : '稍後閱讀清單是空的。';
  }

  /** User id the current tab has already been loaded for. */
  private loadedFor: string | null = null;

  constructor() {
    // Same reason as my-feeds: AuthService restores the persisted session
    // asynchronously, so a one-shot `if (session())` in ngOnInit runs too early
    // on a direct visit and never runs again — the tabs would render with an
    // empty list and claim there were no bookmarks.
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (!userId) {
        this.loadedFor = null;
        return;
      }
      if (this.loadedFor === userId) return;
      this.loadedFor = userId;
      if (!(this.fromHistory && untracked(() => this.restore(userId)))) this.load();
    });

    // Keep what is on screen for the way back from an article.
    effect(() => {
      const items = this.items();
      const nextCursor = this.nextCursor();
      if (this.loading() || this.error() || !this.loadedFor) return;
      const owner = this.loadedFor;
      untracked(() => this.memory.remember(this.tab, owner, { items, nextCursor }));
    });
  }

  /**
   * Coming back from an article: the rows (and loaded pages) that were on
   * screen, shown before the router restores the scroll position. They are
   * then fetched again in one request in the background, so a bookmark
   * changed elsewhere in the meantime drops out or shows up.
   */
  private restore(userId: string): boolean {
    const page = this.memory.restore(this.tab, userId);
    if (!page) return false;
    const generation = ++this.generation;
    this.items.set(page.items);
    this.nextCursor.set(page.nextCursor);
    this.loading.set(false);
    this.loadingMore.set(false);
    this.error.set('');
    const count = page.items.length;
    if (count === 0 || count > MAX_REFRESH) return true;
    this.me.listBookmarksPage(this.tab, null, count).subscribe({
      next: (fresh) => {
        if (generation !== this.generation) return;
        this.items.set(fresh.items);
        this.nextCursor.set(fresh.next_cursor);
      },
      // The restored rows stay; the next visit loads fresh.
      error: () => {},
    });
    return true;
  }

  onTab(index: number): void {
    this.tabIndex.set(index);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: index === 1 ? 'later' : null },
      replaceUrl: true,
    });
    // Tab changes load directly: the effect is keyed on identity, not on the tab.
    if (this.auth.session()) this.load();
  }

  load(): void {
    const generation = ++this.generation;
    this.loading.set(true);
    this.loadingMore.set(false);
    this.nextCursor.set(null);
    this.error.set('');
    // Never leave the other tab's (or the other account's) rows standing in
    // for this one: a failed load would otherwise show them under this tab.
    this.items.set([]);
    this.me.listBookmarksPage(this.tab).subscribe({
      next: (page) => {
        if (generation !== this.generation) return;
        this.items.set(page.items);
        this.nextCursor.set(page.next_cursor);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        if (generation !== this.generation) return;
        this.loading.set(false);
        this.error.set(apiMessage(e, '讀取失敗'));
      },
    });
  }

  loadMore(): void {
    const cursor = this.nextCursor();
    if (!cursor || this.loadingMore() || this.loading()) return;
    const generation = this.generation;
    this.loadingMore.set(true);
    this.me.listBookmarksPage(this.tab, cursor).subscribe({
      next: (page) => {
        if (generation !== this.generation) return;
        // A row removed on this page can't come back, but an id already shown
        // (re-saved between pages, so its position moved) is skipped.
        const seen = new Set(this.items().map((a) => a.id));
        this.items.update((list) => [...list, ...page.items.filter((a) => !seen.has(a.id))]);
        this.nextCursor.set(page.next_cursor);
        this.loadingMore.set(false);
      },
      error: (e: unknown) => {
        if (generation !== this.generation) return;
        this.loadingMore.set(false);
        this.toast.danger(apiMessage(e, '讀取失敗'));
      },
    });
  }

  /** 稍後讀 only: at least one loaded row is read, so 「移出已讀的」 has
   * something to do (the server clears read ones beyond the loaded pages too). */
  hasReadLater = computed(() => this.tabIndex() === 1 && this.items().some((a) => a.is_read));
  clearingRead = signal(false);

  async removeRead(): Promise<void> {
    if (this.clearingRead()) return;
    const ok = await this.confirm.ask({
      heading: '移出已讀的文章',
      body: '把稍後讀裡已經讀過的文章全部移出，包含尚未載入的部分。',
      confirmLabel: '移出',
    });
    if (!ok) return;
    const from = this.tab;
    this.clearingRead.set(true);
    this.me.removeReadBookmarks(from).subscribe({
      next: ({ removed }) => {
        this.clearingRead.set(false);
        this.toast.info(removed ? `已移出 ${removed} 篇已讀的文章` : '沒有已讀的文章');
        if (this.tab === from) this.load();
      },
      error: (e: unknown) => {
        this.clearingRead.set(false);
        this.toast.danger(apiMessage(e, '移出失敗'));
      },
    });
  }

  /** Opening an article marks it read (the reader does that), so the row
   * kept for the way back already shows it read, before the background
   * refresh confirms it. */
  opened(article: BookmarkedArticle): void {
    if (article.is_read || !this.loadedFor) return;
    this.items.update((list) => list.map((a) => (a.id === article.id ? { ...a, is_read: true } : a)));
    // The page may be torn down before the remember effect runs again.
    this.memory.remember(this.tab, this.loadedFor, { items: this.items(), nextCursor: this.nextCursor() });
  }

  private readonly pendingRead = signal<ReadonlySet<string>>(new Set());
  isReadPending = (id: string) => this.pendingRead().has(id);

  private setReadPending(id: string, on: boolean): void {
    this.pendingRead.update((ids) => {
      const next = new Set(ids);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** One row's read state, from its button or `m` on its focused title:
   * shown straight away and put back if the write fails. The remember effect
   * keeps the rows for the way back in step. */
  toggleRead(article: BookmarkedArticle): void {
    if (article.is_read === undefined || this.isReadPending(article.id)) return;
    const wasRead = article.is_read;
    const generation = this.generation;
    const setRead = (value: boolean) =>
      this.items.update((list) => list.map((a) => (a.id === article.id ? { ...a, is_read: value } : a)));
    this.setReadPending(article.id, true);
    setRead(!wasRead);
    (wasRead ? this.me.markUnread(article.id) : this.me.markRead(article.id)).subscribe({
      next: () => {
        this.setReadPending(article.id, false);
        this.readEvents.announce([article.id], !wasRead);
      },
      error: (e: unknown) => {
        this.setReadPending(article.id, false);
        if (generation !== this.generation) return;
        setRead(wasRead);
        this.toast.danger(apiMessage(e, wasRead ? '標為未讀失敗' : '標為已讀失敗'));
      },
    });
  }

  onListKey({ key, index }: ListKey): void {
    const article = this.rows()[index]?.article;
    if (key === 'm' && article) this.toggleRead(article);
  }

  remove(article: ArticleSummary): void {
    // Captured up front. An article may be both a favourite and read-later, so if
    // the reader switches tabs while the delete is in flight, filtering whatever
    // list is on screen when it lands would hide a still-valid entry from the
    // other tab. The delete itself is already scoped to `from`; the local update
    // has to be too.
    const from = this.tab;

    this.me.removeBookmark(article.id, from).subscribe({
      next: () => {
        this.toast.info('已移除');
        // Moved on: the visible list was never the one this touched, and it was
        // reloaded on the tab switch anyway.
        if (this.tab !== from) return;
        this.items.update((list) => list.filter((a) => a.id !== article.id));
      },
      error: (e: unknown) => this.toast.danger(apiMessage(e, '移除失敗')),
    });
  }
}
