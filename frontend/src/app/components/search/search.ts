import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, ParamMap, Router, RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { filter } from 'rxjs';
import { AuthService } from '../../services/auth';
import { FeedService } from '../../services/feed';
import { SubscriptionService } from '../../services/subscription';
import { ArticleSearchSort, SearchService } from '../../services/search';
import { SearchResultsMemory } from '../../services/search-results-memory';
import { RecentSearches } from '../../services/recent-searches';
import { ArticleSearchResult, FeedSearchResult } from '../../models';
import { apiMessage } from '../../shared/http-errors';
import { stripHtml } from '../../shared/html';
import { LanguageNamePipe } from '../../shared/language-name';
import { pageTitle } from '../../shared/page-title';
import { isHistoryNavigation } from '../../shared/page-memory';
import { highlightSegments, markTerms, queryTerms } from '../../shared/highlight';
import { ObListRow } from '../../ui/list-row/list-row';
import { ListKey, ListKeys } from '../../shared/list-keys';
import { Shortcut, ShortcutHelp } from '../../shared/shortcut-help';
import { MeService } from '../../services/me';
import { ReadEvents } from '../../services/read-events';
import { ObIcon } from '../../ui/icon/icon';
import { ReadProgressChip } from '../../shared/read-progress-chip';
import { ObLoading, ObError, ObEmpty } from '../../ui/state/state';
import { ObPageHeader } from '../../ui/page-header/page-header';
import { ObTabs } from '../../ui/tabs/tabs';
import { ToastService } from '../../ui/toast/toast';

const PAGE_SIZE = 20;
/** Same cap as the input's maxlength and the backend's `q` limit. */
const MAX_QUERY = 200;

/** The part of the search that lives in the URL (`/search?q=&tab=&lang=&mine=&sort=&feed=`). */
interface SearchParams {
  q: string;
  tab: number;
  lang: string | null;
  mine: boolean;
  sort: ArticleSearchSort;
  feed: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Full-text search (TODO.md P2 「全文搜尋」): article and feed matches are two
 * separate tabs backed by two separate endpoints (routers/search.py), each
 * cursor-paginated the same way the reading stream and feed article list
 * already are — see loadArticles/loadFeeds below for the same
 * generation-guarded "a fresh search supersedes anything in flight" pattern
 * feed-detail.ts uses for its article list.
 *
 * Both tabs are public (the backend endpoints don't require sign-in); the
 * article tab's is_read/is_bookmarked still reflect the caller's own state
 * when they happen to be signed in, since the auth interceptor attaches a
 * bearer token to every request regardless.
 */
import { subscriptionHealth } from '../../shared/subscription-health';
@Component({
  selector: 'app-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ShortcutHelp,
    LanguageNamePipe,
    ReadProgressChip,
    ListKeys,
    ObIcon,
    RouterLink,
    DatePipe,
    FormsModule,
    ObListRow,
    ObLoading,
    ObError,
    ObEmpty,
    ObPageHeader,
    ObTabs,
  ],
  templateUrl: './search.html',
  styleUrl: './search.scss',
})
export class Search {
  private auth = inject(AuthService);
  private search = inject(SearchService);
  private results = inject(SearchResultsMemory);
  protected recent = inject(RecentSearches);
  private feedService = inject(FeedService);
  private subs = inject(SubscriptionService);
  private toast = inject(ToastService);
  private me = inject(MeService);
  private readEvents = inject(ReadEvents);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private title = inject(Title);

  /** Bumped per URL change so an older one still waiting on the session
   * restore can't apply after a newer one. */
  private paramsToken = 0;

  protected readonly tabs = ['文章', '來源'] as const;
  tabIndex = signal(0);

  /** Plain property, not a signal — bound via [(ngModel)], same as
   * feed-list.ts's own search input. */
  query = '';
  private activeQuery = signal('');
  language = signal<string | null>(null);
  languages = signal<string[]>([]);
  /** 「只搜我訂閱的來源」: article tab only, and only while signed in (the
   * backend answers 401 for an anonymous caller). Cleared on sign-out. */
  subscribedOnly = signal(false);
  /** Article order: 依相關度 or 最新優先. The feed tab is always by relevance. */
  sort = signal<ArticleSearchSort>('relevance');
  /** 「在這個來源裡搜尋」 (`?feed=`, from a source page): articles of that one
   * source, newest first. The scope and order options don't apply then. */
  feedId = signal<string | null>(null);
  /** The source's name for the chip; looked up once per source. */
  feedTitle = signal<string | null>(null);
  private feedTitleFor: string | null = null;
  signedIn = computed(() => !!this.auth.session()?.user?.id);

  articleItems = signal<ArticleSearchResult[]>([]);
  /** 快捷鍵 panel (shared/shortcut-help.ts): what this page handles. */
  showShortcuts = signal(false);
  readonly shortcuts: readonly Shortcut[] = [
    { keys: 'j／k', label: '下一個／上一個結果' },
    { keys: 'Enter', label: '開啟焦點所在的結果' },
    { keys: 'm', label: '切換已讀／未讀（文章、登入後）' },
    { keys: 'f', label: '收藏／取消收藏（文章、登入後）' },
    { keys: '/', label: '回到搜尋框' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
    { keys: 'Esc', label: '關閉快捷鍵說明' },
  ];

  /** The search's words, for marking them in result titles. */
  private terms = computed(() => queryTerms(this.activeQuery()));

  articleRows = computed(() =>
    this.articleItems().map((article) => ({
      article,
      titleSegments: markTerms(article.title, [...this.terms(), ...(article.title_terms ?? [])]),
      preview: stripHtml(article.snippet ?? article.summary),
      // Matched terms are shown highlighted when the server sent a snippet.
      segments: highlightSegments(article.snippet),
    })),
  );
  private articleCursor = signal<string | null>(null);
  articleLoading = signal(false);
  articleLoadingMore = signal(false);
  articleError = signal('');
  hasMoreArticles = () => this.articleCursor() !== null;
  private articleGeneration = 0;
  private articleLoadedForKey: string | null = null;

  /** Identity the currently cached article page was fetched for. `undefined`
   * means "never loaded" — distinct from `null` (anonymous) so the effect
   * below still fires on the very first (anonymous) load, same distinction
   * feed-detail.ts's own `articlesLoadedFor` makes. */
  private articlesIdentity: string | null | undefined = undefined;

  feedItems = signal<FeedSearchResult[]>([]);
  feedRows = computed(() =>
    this.feedItems().map((feed) => ({
      feed,
      titleSegments: markTerms(feed.title, [...this.terms(), ...(feed.title_terms ?? [])]),
      preview: stripHtml(feed.snippet ?? feed.description),
      segments: highlightSegments(feed.snippet),
      health: subscriptionHealth(feed),
    })),
  );
  private feedCursor = signal<string | null>(null);
  feedLoading = signal(false);
  feedLoadingMore = signal(false);
  feedError = signal('');
  hasMoreFeeds = () => this.feedCursor() !== null;
  private feedGeneration = 0;
  private feedLoadedForKey: string | null = null;

  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // Opened with the global `/` shortcut: put the cursor in the box. After
    // render, so it lands after the layout has moved focus to <main>.
    if ((this.router.currentNavigation?.()?.extras.state as { focusQuery?: boolean } | undefined)?.focusQuery) {
      afterNextRender(() => this.host.nativeElement.querySelector<HTMLInputElement>('input[name="q"]')?.focus());
    }

    // The search lives in the URL so that coming back from an article (or
    // reloading, or sharing the link) shows the same results instead of an
    // empty page. User actions update state directly and then the URL; this
    // subscription only acts when the URL says something different, i.e. on
    // the first visit and on browser back/forward between two searches.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe((params) => void this.applyParams(params));

    // The tab and history entry name the search. The router puts the route's
    // own 「搜尋」 title back after every navigation, and each search is one
    // (the query lives in the URL), so it is re-applied once that has run.
    effect(() => this.title.setTitle(this.pageName(this.activeQuery())));
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.title.setTitle(this.pageName(this.activeQuery())));

    // Keep what is on screen for the way back from a result.
    effect(() => {
      this.articleItems();
      this.articleCursor();
      this.articleLoading();
      this.articleError();
      untracked(() => this.rememberArticles());
    });
    effect(() => {
      this.feedItems();
      this.feedCursor();
      this.feedLoading();
      this.feedError();
      untracked(() => this.rememberFeeds());
    });

    // The language filter is a convenience narrowing, not a required part of
    // the page — leaving it unpopulated on failure still leaves search itself
    // usable, so this fetch has no error handler of its own.
    this.feedService.getLanguages().subscribe((langs) => this.languages.set(langs));

    // AuthService restores a persisted session asynchronously — `session()`
    // starts null even for an already-signed-in reader on a direct visit. A
    // search submitted before that resolves goes out anonymous and its
    // is_read/is_bookmarked come back all false; without this, nothing ever
    // reloads once the real session arrives, and the cache key (query +
    // language only) treats a resubmit of the same search as a no-op — the
    // reader is stuck looking at anonymous results indefinitely (same class
    // of bug feed-detail.ts/reading-stream.ts/bookmarks.ts guard their own
    // user-scoped loads against). Invalidating the cached key on every
    // identity change (not just reloading immediately) also covers the
    // feed-search tab being active when identity changes: switching back to
    // articles afterward naturally reloads via loadActiveTab()'s own key
    // check, without needing a second reload path here.
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (this.articlesIdentity === userId) return;
      // The first run only records who is asking: a search the URL started
      // before it already went out as that same identity.
      const first = this.articlesIdentity === undefined;
      this.articlesIdentity = userId;
      if (!userId) this.subscribedOnly.set(false);
      if (first) return;
      this.articleLoadedForKey = null;
      if (this.hasQuery && this.tabIndex() === 0) this.loadArticles();
    });
  }

  get hasQuery(): boolean {
    return this.activeQuery().length > 0;
  }

  get emptyMessage(): string {
    return this.hasQuery ? '沒有符合的結果。' : '輸入關鍵字開始搜尋。';
  }

  get articleEmptyMessage(): string {
    return this.hasQuery && this.subscribedOnly() ? '你訂閱的來源裡沒有符合的文章。' : this.emptyMessage;
  }

  /** Identifies "the same search" across a tab switch or a page-2 request —
   * query text plus the language filter, both of which change what the
   * backend returns. Re-submitting the same query with the same filter while
   * results are already loaded is a no-op rather than a wasted request. */
  private get searchKey(): string {
    const scope = this.subscribedOnly() ? 'mine' : 'all';
    const feed = this.feedId();
    const base = `${this.activeQuery()}\u0000${this.language() ?? ''}\u0000${scope}\u0000${this.sort()}`;
    return feed ? `${base}\u0000feed:${feed}` : base;
  }

  submit(): void {
    const q = this.query.trim();
    if (!q) return;
    const isNew = q !== this.activeQuery();
    this.recent.add(q);
    this.activeQuery.set(q);
    this.loadActiveTab();
    // A new query gets its own history entry, so back returns to the previous search.
    this.syncUrl(isNew);
  }

  /** Runs one of the 最近搜尋 again, as if typed and submitted. */
  searchAgain(q: string): void {
    this.query = q;
    this.submit();
  }

  isSubscribed(feedId: string): boolean {
    return this.subs.isSubscribed(feedId);
  }

  isSubscribePending(feedId: string): boolean {
    return this.subs.isPending(feedId);
  }

  /** 訂閱 on a source result; signed out, the same login-and-come-back as the
   * catalogue (FeedList.quickSubscribe), back to this search. */
  quickSubscribe(feed: FeedSearchResult): void {
    if (!this.signedIn()) {
      void this.router.navigate(['/login'], {
        queryParams: { redirect: this.router.url || '/search', subscribeFeed: feed.id },
      });
      return;
    }
    this.subs.subscribe(feed.id, (err) => this.toast.danger(apiMessage(err, '訂閱失敗')));
  }

  onTab(index: number): void {
    this.tabIndex.set(index);
    if (this.hasQuery) this.loadActiveTab();
    this.syncUrl(false);
  }

  onLanguage(value: string): void {
    this.language.set(value || null);
    if (this.hasQuery) this.loadActiveTab();
    this.syncUrl(false);
  }

  /** 搜尋全部來源: drops the one-source restriction. */
  clearFeed(): void {
    this.setFeed(null);
    if (this.hasQuery && this.tabIndex() === 0) this.loadActiveTab();
    this.syncUrl(false);
  }

  private setFeed(feedId: string | null): void {
    this.feedId.set(feedId);
    if (!feedId) {
      this.feedTitle.set(null);
      this.feedTitleFor = null;
      return;
    }
    if (this.feedTitleFor === feedId) return;
    this.feedTitleFor = feedId;
    this.feedTitle.set(null);
    this.feedService.getFeed(feedId).subscribe({
      next: (feed) => {
        if (this.feedTitleFor === feedId) this.feedTitle.set(feed.title);
      },
      // The chip falls back to 「這個來源」; the search itself still works.
      error: () => undefined,
    });
  }

  onSort(value: string): void {
    this.sort.set(value === 'recent' ? 'recent' : 'relevance');
    if (this.hasQuery && this.tabIndex() === 0) this.loadActiveTab();
    this.syncUrl(false);
  }

  onSubscribedOnly(checked: boolean): void {
    this.subscribedOnly.set(checked);
    if (this.hasQuery && this.tabIndex() === 0) this.loadActiveTab();
    this.syncUrl(false);
  }

  private pageName(q: string): string {
    return pageTitle(q ? `搜尋「${q}」` : null, '搜尋');
  }

  private get currentParams(): SearchParams {
    return {
      q: this.activeQuery(),
      tab: this.tabIndex(),
      lang: this.language(),
      mine: this.subscribedOnly(),
      sort: this.sort(),
      feed: this.feedId(),
    };
  }

  private syncUrl(push: boolean): void {
    const { q, tab, lang, mine, sort, feed } = this.currentParams;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: q || null,
        tab: tab === 1 ? 'feeds' : null,
        lang,
        mine: mine && tab === 0 ? '1' : null,
        sort: sort === 'recent' && tab === 0 ? 'recent' : null,
        feed,
      },
      replaceUrl: !push,
    });
  }

  private async applyParams(params: ParamMap): Promise<void> {
    const token = ++this.paramsToken;
    const next: SearchParams = {
      q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY),
      tab: params.get('tab') === 'feeds' ? 1 : 0,
      lang: params.get('lang') || null,
      mine: params.get('mine') === '1',
      sort: params.get('sort') === 'recent' ? 'recent' : 'relevance',
      feed: UUID_RE.test(params.get('feed') ?? '') ? params.get('feed') : null,
    };
    // The subscriptions-only scope needs a signed-in caller, and a persisted
    // session restores asynchronously; searching before it lands would go out
    // anonymous and fail. An anonymous visitor simply gets the full catalogue.
    if (next.mine && !this.signedIn()) {
      await this.auth.ready;
      if (token !== this.paramsToken) return;
      next.mine = this.signedIn();
    }
    const current = this.currentParams;
    if (
      next.q === current.q &&
      next.tab === current.tab &&
      next.lang === current.lang &&
      next.mine === current.mine &&
      next.sort === current.sort &&
      next.feed === current.feed
    ) {
      return;
    }
    this.query = next.q;
    this.activeQuery.set(next.q);
    this.tabIndex.set(next.tab);
    this.language.set(next.lang);
    this.subscribedOnly.set(next.mine);
    this.sort.set(next.sort);
    this.setFeed(next.feed);
    if (this.hasQuery) {
      this.loadActiveTab();
      return;
    }
    // Back to a bare /search: drop the previous results and anything in flight.
    this.articleGeneration++;
    this.feedGeneration++;
    this.articleLoadedForKey = this.feedLoadedForKey = null;
    this.articleItems.set([]);
    this.feedItems.set([]);
    this.articleCursor.set(null);
    this.feedCursor.set(null);
    this.articleLoading.set(false);
    this.feedLoading.set(false);
    this.articleLoadingMore.set(false);
    this.feedLoadingMore.set(false);
    this.articleError.set('');
    this.feedError.set('');
  }

  private loadActiveTab(): void {
    if (this.tabIndex() === 0) {
      if (this.articleLoadedForKey !== this.searchKey && !this.restoreArticles()) this.loadArticles();
    } else if (this.feedLoadedForKey !== this.searchKey && !this.restoreFeeds()) {
      this.loadFeeds();
    }
  }

  private get owner(): string | null {
    return this.auth.session()?.user?.id ?? null;
  }

  /** Coming back from a result: the rows (and loaded pages) that were on
   * screen, shown before the router restores the scroll position. */
  private restoreArticles(): boolean {
    const key = this.searchKey;
    if (!isHistoryNavigation(this.router)) return false;
    const memo = this.results.restore(`articles\u0000${key}`, this.owner);
    if (memo?.kind !== 'articles') return false;
    this.articleGeneration++;
    this.articleLoadedForKey = key;
    this.articleItems.set(memo.items);
    this.articleCursor.set(memo.cursor);
    this.articleLoading.set(false);
    this.articleLoadingMore.set(false);
    this.articleError.set('');
    return true;
  }

  private restoreFeeds(): boolean {
    const key = this.searchKey;
    if (!isHistoryNavigation(this.router)) return false;
    const memo = this.results.restore(`feeds\u0000${key}`, this.owner);
    if (memo?.kind !== 'feeds') return false;
    this.feedGeneration++;
    this.feedLoadedForKey = key;
    this.feedItems.set(memo.items);
    this.feedCursor.set(memo.cursor);
    this.feedLoading.set(false);
    this.feedLoadingMore.set(false);
    this.feedError.set('');
    return true;
  }

  private rememberArticles(): void {
    const key = this.articleLoadedForKey;
    if (!key || this.articleLoading() || this.articleError()) return;
    const q = this.activeQuery();
    const language = this.language();
    const mine = this.subscribedOnly();
    const sort = this.sort();
    const feed = this.feedId();
    this.results.remember(`articles\u0000${key}`, this.owner, {
      kind: 'articles',
      items: this.articleItems(),
      cursor: this.articleCursor(),
      more: (cursor) => this.search.searchArticles(q, language, cursor, PAGE_SIZE, mine, sort, feed),
    });
  }

  private rememberFeeds(): void {
    const key = this.feedLoadedForKey;
    if (!key || this.feedLoading() || this.feedError()) return;
    this.results.remember(`feeds\u0000${key}`, this.owner, {
      kind: 'feeds',
      items: this.feedItems(),
      cursor: this.feedCursor(),
    });
  }

  /** Tells the article reader which results it was opened from, so 上一篇／
   * 下一篇 walk them. */
  get articleWalk(): { walk: 'search'; key: string } | null {
    const key = this.articleLoadedForKey;
    return key ? { walk: 'search', key: `articles\u0000${key}` } : null;
  }

  /** Opening an article signed in marks it read (the reader does that), so the
   * row kept for the way back already shows it read. */
  private readonly pending = signal<ReadonlySet<string>>(new Set());
  isPending = (kind: 'read' | 'bookmark', id: string) => this.pending().has(`${kind}:${id}`);

  private setPending(kind: 'read' | 'bookmark', id: string, on: boolean): void {
    this.pending.update((keys) => {
      const next = new Set(keys);
      if (on) next.add(`${kind}:${id}`);
      else next.delete(`${kind}:${id}`);
      return next;
    });
  }

  private patchArticle(id: string, patch: Partial<ArticleSearchResult>): void {
    this.articleItems.update((items) => items.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  }

  /** One result's read state, from its button or `m` on its focused title:
   * shown straight away, put back if the write fails. Signed in only. */
  toggleRead(article: ArticleSearchResult): void {
    if (!this.signedIn() || this.isPending('read', article.id)) return;
    const wasRead = article.is_read;
    const generation = this.articleGeneration;
    this.setPending('read', article.id, true);
    this.patchArticle(article.id, { is_read: !wasRead });
    (wasRead ? this.me.markUnread(article.id) : this.me.markRead(article.id)).subscribe({
      next: () => {
        this.setPending('read', article.id, false);
        this.readEvents.announce([article.id], !wasRead);
      },
      error: (e: unknown) => {
        this.setPending('read', article.id, false);
        if (generation !== this.articleGeneration) return;
        this.patchArticle(article.id, { is_read: wasRead });
        this.toast.danger(apiMessage(e, wasRead ? '標為未讀失敗' : '標為已讀失敗'));
      },
    });
  }

  /** 收藏 on one result, the same way. */
  toggleBookmark(article: ArticleSearchResult): void {
    if (!this.signedIn() || this.isPending('bookmark', article.id)) return;
    const was = article.is_bookmarked;
    const generation = this.articleGeneration;
    this.setPending('bookmark', article.id, true);
    this.patchArticle(article.id, { is_bookmarked: !was });
    (was ? this.me.removeBookmark(article.id, 'favorite') : this.me.addBookmark(article.id, 'favorite')).subscribe({
      next: () => this.setPending('bookmark', article.id, false),
      error: (e: unknown) => {
        this.setPending('bookmark', article.id, false);
        if (generation !== this.articleGeneration) return;
        this.patchArticle(article.id, { is_bookmarked: was });
        this.toast.danger(apiMessage(e, was ? '取消收藏失敗' : '收藏失敗'));
      },
    });
  }

  onListKey({ key, index }: ListKey): void {
    const article = this.articleRows()[index]?.article;
    if (!article) return;
    if (key === 'm') this.toggleRead(article);
    else if (key === 'f') this.toggleBookmark(article);
  }

  opened(article: ArticleSearchResult): void {
    if (!this.signedIn() || article.is_read) return;
    this.articleItems.update((items) =>
      items.map((a) => (a.id === article.id ? { ...a, is_read: true } : a)),
    );
    // The page may be torn down before the effect runs again.
    this.rememberArticles();
  }

  loadArticles(): void {
    const key = this.searchKey;
    const q = this.activeQuery();
    const generation = ++this.articleGeneration;
    this.articleLoadedForKey = key;
    this.articleLoading.set(true);
    this.articleLoadingMore.set(false);
    this.articleError.set('');
    const mine = this.subscribedOnly();
    this.search.searchArticles(q, this.language(), null, PAGE_SIZE, mine, this.sort(), this.feedId()).subscribe({
      next: (page) => {
        if (generation !== this.articleGeneration) return;
        this.articleItems.set(page.items);
        this.articleCursor.set(page.next_cursor);
        this.articleLoading.set(false);
      },
      error: (err: unknown) => {
        if (generation !== this.articleGeneration) return;
        this.articleError.set(apiMessage(err, '搜尋文章失敗'));
        this.articleLoading.set(false);
      },
    });
  }

  loadMoreArticles(): void {
    const cursor = this.articleCursor();
    if (!cursor || this.articleLoadingMore()) return;
    const generation = this.articleGeneration;
    this.articleLoadingMore.set(true);
    const q = this.activeQuery();
    const mine = this.subscribedOnly();
    this.search.searchArticles(q, this.language(), cursor, PAGE_SIZE, mine, this.sort(), this.feedId()).subscribe({
      next: (page) => {
        if (generation !== this.articleGeneration) return;
        this.articleItems.update((items) => [...items, ...page.items]);
        this.articleCursor.set(page.next_cursor);
        this.articleLoadingMore.set(false);
      },
      error: (err: unknown) => {
        if (generation !== this.articleGeneration) return;
        this.articleLoadingMore.set(false);
        this.toast.danger(apiMessage(err, '載入更多失敗'));
      },
    });
  }

  loadFeeds(): void {
    const key = this.searchKey;
    const q = this.activeQuery();
    const generation = ++this.feedGeneration;
    this.feedLoadedForKey = key;
    this.feedLoading.set(true);
    this.feedLoadingMore.set(false);
    this.feedError.set('');
    this.search.searchFeeds(q, this.language(), null, PAGE_SIZE).subscribe({
      next: (page) => {
        if (generation !== this.feedGeneration) return;
        this.feedItems.set(page.items);
        this.feedCursor.set(page.next_cursor);
        this.feedLoading.set(false);
      },
      error: (err: unknown) => {
        if (generation !== this.feedGeneration) return;
        this.feedError.set(apiMessage(err, '搜尋來源失敗'));
        this.feedLoading.set(false);
      },
    });
  }

  loadMoreFeeds(): void {
    const cursor = this.feedCursor();
    if (!cursor || this.feedLoadingMore()) return;
    const generation = this.feedGeneration;
    this.feedLoadingMore.set(true);
    this.search.searchFeeds(this.activeQuery(), this.language(), cursor, PAGE_SIZE).subscribe({
      next: (page) => {
        if (generation !== this.feedGeneration) return;
        this.feedItems.update((items) => [...items, ...page.items]);
        this.feedCursor.set(page.next_cursor);
        this.feedLoadingMore.set(false);
      },
      error: (err: unknown) => {
        if (generation !== this.feedGeneration) return;
        this.feedLoadingMore.set(false);
        this.toast.danger(apiMessage(err, '載入更多失敗'));
      },
    });
  }
}
