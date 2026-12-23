import { Title } from '@angular/platform-browser';
import { pageTitle } from '../../shared/page-title';
import { DOCUMENT, DatePipe, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ArticleService } from '../../services/article';
import { FeedService } from '../../services/feed';
import { MeService } from '../../services/me';
import { ReadEvents } from '../../services/read-events';
import { ReadingStreamService } from '../../services/reading-stream';
import { RecommendationService } from '../../services/recommendation';
import { SubscriptionService } from '../../services/subscription';
import { AuthService } from '../../services/auth';
import { FeedArticle, FeedWithArticles } from '../../models';
import { apiMessage, isMissing } from '../../shared/http-errors';
import { isHistoryNavigation } from '../../shared/page-memory';
import { ObIcon } from '../../ui/icon/icon';
import { ObListRow } from '../../ui/list-row/list-row';
import { ListKey, ListKeys } from '../../shared/list-keys';
import { Shortcut, ShortcutHelp } from '../../shared/shortcut-help';
import { ReadProgressChip } from '../../shared/read-progress-chip';
import { ObLoading, ObError, ObEmpty } from '../../ui/state/state';
import { ToastService } from '../../ui/toast/toast';
import { ConfirmService } from '../../ui/confirm/confirm';
import { PlainTextPipe } from '../../shared/plain-text';
import { LanguageNamePipe } from '../../shared/language-name';
import { isWebUrl } from '../../shared/html';
import { replacementSearchSite, subscriptionHealth } from '../../shared/subscription-health';
import { ObCallout } from '../../ui/callout/callout';

const ARTICLES_PAGE_SIZE = 20;

/** One feed: its metadata, subscribe/like/dislike controls, and its full,
 * cursor-paginated article list (TODO.md "Feed 完整文章列表"). */
@Component({
  selector: 'app-feed-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ObCallout, PlainTextPipe, LanguageNamePipe, ShortcutHelp, ReadProgressChip, ListKeys, RouterLink, DatePipe, ObIcon, ObListRow, ObLoading, ObError, ObEmpty],
  templateUrl: './feed-detail.html',
  styleUrl: './feed-detail.scss',
})
export class FeedDetail implements OnInit {
  private route = inject(ActivatedRoute);
  private title = inject(Title);
  private router = inject(Router);
  private feedService = inject(FeedService);
  private articleService = inject(ArticleService);
  private me = inject(MeService);
  private rec = inject(RecommendationService);
  private subs = inject(SubscriptionService);
  protected auth = inject(AuthService);
  private toast = inject(ToastService);
  private readEvents = inject(ReadEvents);
  private confirm = inject(ConfirmService);
  private location = inject(Location);
  private stream = inject(ReadingStreamService);
  private document = inject(DOCUMENT);

  /**
   * Whether this page was reached by navigating inside the app (same test as
   * the article reader). Readers arrive from 我的訂閱, the stream, search or
   * an article as often as from the catalogue, and 返回信息源 always sent them
   * to the catalogue instead.
   */
  readonly canGoBack = ((this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1) > 1;

  /** A plain click goes back; modified or middle clicks still open the catalogue. */
  /** Why this source may show no new articles (archived, failing, quiet),
   * the same judgement 我的訂閱 shows on its cards. */
  protected readonly health = computed(() => {
    const f = this.feed();
    return f ? subscriptionHealth(f) : null;
  });

  /** Where to look for this source's new feed, when it is failing or stopped. */
  protected readonly findSite = computed(() => {
    const f = this.feed();
    return f ? replacementSearchSite(f, this.health()) : null;
  });

  /** When the newest article landed: how active the source is, at a glance. */
  protected readonly latestAt = computed(() => {
    const stored = this.feed()?.latest_article_at;
    if (stored) return stored;
    const first = this.articles()[0];
    return first ? (first.published_at ?? first.fetched_at) : null;
  });

  /** The feed's own address is what another RSS reader needs. */
  protected readonly feedUrl = computed(() => {
    const url = this.feed()?.url ?? '';
    return isWebUrl(url) ? url : null;
  });

  async copyFeedUrl(): Promise<void> {
    const url = this.feedUrl();
    const clipboard = this.document.defaultView?.navigator?.clipboard;
    if (!url) return;
    try {
      if (!clipboard) throw new Error('no clipboard');
      await clipboard.writeText(url);
      this.toast.info('已複製 feed 網址，可以貼到其他 RSS 閱讀器');
    } catch {
      this.toast.danger('無法複製 feed 網址');
    }
  }

  back(event: MouseEvent): void {
    if (!this.canGoBack || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.location.back();
  }

  feed = signal<FeedWithArticles | null>(null);
  loading = signal(true);
  error = signal('');
  /** The source doesn't exist (404) or the link is malformed (422). */
  notFound = signal(false);

  articles = signal<FeedArticle[]>([]);
  /** 隱藏已讀: the loaded rows narrowed to unread ones, on this page only
   * (the list kept for the way back and 上一篇／下一篇 still hold them all). */
  hideRead = signal(false);
  /** 快捷鍵 panel (shared/shortcut-help.ts): what this page handles. */
  showShortcuts = signal(false);
  readonly shortcuts: readonly Shortcut[] = [
    { keys: 'j／k', label: '下一篇／上一篇文章' },
    { keys: 'Enter', label: '開啟焦點所在的文章' },
    { keys: 'm', label: '切換已讀／未讀（登入後）' },
    { keys: 'f', label: '收藏／取消收藏（登入後）' },
    { keys: '/', label: '搜尋' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
    { keys: 'Esc', label: '關閉快捷鍵說明' },
  ];

  visibleArticles = computed(() => (this.hideRead() ? this.articles().filter((a) => !a.is_read) : this.articles()));
  articlesLoading = signal(true);
  articlesLoadingMore = signal(false);
  articlesError = signal('');
  private nextCursor = signal<string | null>(null);
  hasMoreArticles = () => this.nextCursor() !== null;

  /** Bumped by every `loadArticles()` call. A fresh load (fired for the
   * initial anonymous page, an identity change from the effect below, or a
   * manual retry) supersedes anything already in flight — `loadArticles()`
   * and `loadMoreArticles()` both capture this when they fire and drop
   * their response if a newer `loadArticles()` has since started, so a slow
   * anonymous response can't land after the authenticated reload and wipe
   * out its is_read/is_bookmarked flags (same generation-counter pattern
   * `ReadingStreamService` uses for the same reason). */
  private articlesGeneration = 0;

  /** Article ids with an in-flight read/bookmark toggle — separate sets since
   * the two actions are independent and can both be in flight at once. */
  private pendingRead = signal<ReadonlySet<string>>(new Set());
  private pendingBookmark = signal<ReadonlySet<string>>(new Set());
  isReadPending = (id: string) => this.pendingRead().has(id);
  isBookmarkPending = (id: string) => this.pendingBookmark().has(id);

  /** Identity the currently loaded article page was fetched for.
   * `undefined` means "never loaded" — distinct from `null` (anonymous) so
   * the effect below still fires the very first load. */
  private articlesLoadedFor: string | null | undefined = undefined;

  /** The page was rebuilt from what this tab last showed for this source. */
  private restored = false;

  constructor() {
    // Coming back from an article: show the rows (and loaded pages) that were
    // on screen right away, before the router restores the scroll position.
    const owner = this.auth.session()?.user?.id ?? null;
    const memo = isHistoryNavigation(this.router)
      ? this.articleService.restoreFeedPage(this.feedId, owner)
      : null;
    if (memo) {
      this.restored = true;
      this.feed.set(memo.feed);
      this.title.setTitle(pageTitle(memo.feed.title, '信息源'));
      this.loading.set(false);
      this.articles.set(memo.articles);
      this.nextCursor.set(memo.nextCursor);
      this.articlesLoading.set(false);
      this.articlesLoadedFor = owner;
    }
    effect(() => {
      this.feed();
      this.articles();
      this.nextCursor();
      if (this.articlesLoading() || this.articlesError()) return;
      untracked(() => this.rememberPage());
    });
    // AuthService restores a persisted session asynchronously — `session()`
    // starts null even for an already-signed-in reader on a direct visit —
    // so a one-shot load in ngOnInit can go out anonymous, get back
    // is_read/is_bookmarked all false, and never refresh once the real
    // session arrives (same class of bug bookmarks.ts and my-feeds.ts guard
    // against for their own user-scoped loads). Reacting to identity here
    // instead covers the initial anonymous load, the async session-restore
    // case, and sign-out/account-switch — all of which change what
    // is_read/is_bookmarked should read.
    effect(() => {
      const userId = this.auth.session()?.user?.id ?? null;
      if (this.articlesLoadedFor === userId) return;
      this.articlesLoadedFor = userId;
      this.loadArticles();
    });
  }

  get feedId(): string {
    return this.route.snapshot.paramMap.get('id') ?? '';
  }

  get isLiked(): boolean {
    return this.rec.liked().includes(this.feedId);
  }

  get isDisliked(): boolean {
    return this.rec.disliked().includes(this.feedId);
  }

  get isSubscribed(): boolean {
    return this.subs.isSubscribed(this.feedId);
  }

  get subscribePending(): boolean {
    return this.subs.isPending(this.feedId);
  }

  ngOnInit(): void {
    this.load(this.restored);
  }

  /** `quiet` refreshes a restored page's details in place: the restored
   * header stays on screen meanwhile, and a failed refresh keeps it. */
  load(quiet = false): void {
    if (!quiet) this.loading.set(true);
    this.error.set('');
    this.notFound.set(false);
    this.feedService.getFeed(this.feedId).subscribe({
      next: (f) => {
        this.feed.set(f);
        this.title.setTitle(pageTitle(f.title, '信息源'));
        this.loading.set(false);
      },
      error: (e: unknown) => {
        if (quiet && !isMissing(e)) return;
        if (isMissing(e)) {
          this.notFound.set(true);
          this.title.setTitle(pageTitle(null, '找不到信息源'));
        } else {
          this.error.set('無法載入信息源。');
        }
        this.loading.set(false);
      },
    });
  }

  /** Replaces `articles` with the first page. Independent of `load()` above —
   * a feed with metadata that fails to load could still, in principle, list
   * its articles, and the two requests have no reason to block each other. */
  loadArticles(): void {
    const generation = ++this.articlesGeneration;
    this.articlesLoading.set(true);
    // A fresh load supersedes any load-more, or read/bookmark toggle, in
    // flight for the previous generation — those requests' own callbacks
    // will now bail out on the generation check without ever clearing their
    // flag themselves, so the flags have to be reset here instead. Without
    // this, a toggle started under a since-replaced identity would leave its
    // article permanently stuck "pending" once that same article id
    // reappears under the new identity's freshly loaded page.
    this.articlesLoadingMore.set(false);
    this.pendingRead.set(new Set());
    this.pendingBookmark.set(new Set());
    this.articlesError.set('');
    this.articleService.getArticles(this.feedId, null, ARTICLES_PAGE_SIZE).subscribe({
      next: (page) => {
        if (generation !== this.articlesGeneration) return;
        this.articles.set(page.items);
        this.nextCursor.set(page.next_cursor);
        this.articlesLoading.set(false);
      },
      error: () => {
        if (generation !== this.articlesGeneration) return;
        this.articlesError.set('無法載入文章列表。');
        this.articlesLoading.set(false);
      },
    });
  }

  /** Appends the next page. No-op if there is no next page or a load-more is
   * already in flight — guards a double click / scroll-triggered double fire. */
  loadMoreArticles(): void {
    const cursor = this.nextCursor();
    if (!cursor || this.articlesLoadingMore()) return;
    const generation = this.articlesGeneration;
    this.articlesLoadingMore.set(true);
    this.articleService.getArticles(this.feedId, cursor, ARTICLES_PAGE_SIZE).subscribe({
      next: (page) => {
        if (generation !== this.articlesGeneration) return;
        this.articles.update((current) => [...current, ...page.items]);
        this.nextCursor.set(page.next_cursor);
        this.articlesLoadingMore.set(false);
      },
      error: (err: unknown) => {
        if (generation !== this.articlesGeneration) return;
        this.articlesLoadingMore.set(false);
        this.toast.danger(apiMessage(err, '載入更多文章失敗'));
      },
    });
  }

  markingAll = signal(false);

  /** 這個來源全部已讀: subscribers only (the server scope is the reader's own
   * subscribed stream), with something unread among the loaded rows. */
  get canMarkAllRead(): boolean {
    return !!this.auth.session() && this.isSubscribed && (this.unreadCount > 0 || this.articles().some((a) => !a.is_read));
  }

  /** This source's unread count, from the counts the nav badge shows (kept
   * current by reads anywhere); 0 when not subscribed, muted or signed out. */
  get unreadCount(): number {
    const id = this.feed()?.id;
    return (id && this.stream.feedCounts().find((c) => c.feed_id === id)?.unread_count) || 0;
  }

  /** Marks every article of this source read, loaded or not
   * (POST /me/reads/mark-all with feed_id), then the rows on screen; 我的閱讀
   * hears about the loaded ones and reads its counts again. */
  async markAllRead(): Promise<void> {
    if (this.markingAll()) return;
    const ok = await this.confirm.ask({
      heading: '標為已讀',
      body: '將把這個來源的所有文章標記為已讀，包含尚未載入的部分。',
      confirmLabel: '標為已讀',
    });
    if (!ok) return;
    const generation = this.articlesGeneration;
    this.markingAll.set(true);
    this.me.markAllRead({ feed_id: this.feedId }).subscribe({
      next: ({ marked }) => {
        this.markingAll.set(false);
        this.toast.info(`已標記 ${marked} 篇為已讀`);
        if (generation !== this.articlesGeneration) return;
        const ids = this.articles().filter((a) => !a.is_read).map((a) => a.id);
        this.articles.update((items) => items.map((a) => (a.is_read ? a : { ...a, is_read: true })));
        this.rememberPage();
        this.readEvents.announce(ids, true);
      },
      error: (err: unknown) => {
        this.markingAll.set(false);
        this.toast.danger(apiMessage(err, '標記已讀失敗'));
      },
    });
  }

  /** Row keys on the focused title (shared/list-keys.ts): `m` read／unread
   * and `f` 收藏, the same letters 我的閱讀 uses; signed in only, like the
   * row buttons. */
  onListKey({ key, index }: ListKey): void {
    const article = this.visibleArticles()[index];
    if (!article || !this.auth.session()) return;
    if (key === 'm') this.toggleRead(article);
    else if (key === 'f') this.toggleBookmark(article);
  }

  /** Opening an article signed in marks it read (the reader does that), so the
   * row this page keeps for the way back already shows it read. */
  opened(article: FeedArticle): void {
    if (!this.auth.session() || article.is_read) return;
    this.patchArticle(article.id, { is_read: true });
    // The page may be torn down before the effect above runs again.
    this.rememberPage();
  }

  private rememberPage(): void {
    const feed = this.feed();
    if (!feed || this.articlesLoading() || this.articlesError()) return;
    this.articleService.rememberFeedPage({
      feedId: this.feedId,
      owner: this.articlesLoadedFor ?? null,
      feed,
      articles: this.articles(),
      nextCursor: this.nextCursor(),
    });
  }

  private patchArticle(articleId: string, patch: Partial<FeedArticle>): void {
    this.articles.update((items) =>
      items.map((a) => (a.id === articleId ? { ...a, ...patch } : a)),
    );
  }

  private setPending(set: 'read' | 'bookmark', articleId: string, pending: boolean): void {
    const target = set === 'read' ? this.pendingRead : this.pendingBookmark;
    const next = new Set(target());
    if (pending) next.add(articleId);
    else next.delete(articleId);
    target.set(next);
  }

  /** Requires sign-in — the row's toggle button is only rendered once
   * `auth.session()` is truthy, same guard `toggleSubscribe()` needs for the
   * unauthenticated case (there the click itself redirects to login instead,
   * since subscribing has a place to resume to; a single article's read
   * state does not, so the button simply doesn't appear signed out). */
  toggleRead(article: FeedArticle): void {
    if (this.isReadPending(article.id)) return;
    const wasRead = article.is_read;
    // If sign-out/account-switch reloads the list before this settles, the
    // reload bumps articlesGeneration — this toggle's own callback below
    // then knows its optimistic patch and pending flag belong to a list
    // that's no longer on screen, and skips touching the new one.
    const generation = this.articlesGeneration;
    this.setPending('read', article.id, true);
    this.patchArticle(article.id, { is_read: !wasRead });

    const request = wasRead ? this.me.markUnread(article.id) : this.me.markRead(article.id);
    request.subscribe({
      next: () => {
        this.readEvents.announce([article.id], !wasRead);
        if (generation !== this.articlesGeneration) return;
        this.setPending('read', article.id, false);
      },
      error: (err: unknown) => {
        if (generation !== this.articlesGeneration) return;
        this.setPending('read', article.id, false);
        this.patchArticle(article.id, { is_read: wasRead });
        this.toast.danger(apiMessage(err, wasRead ? '標為未讀失敗' : '標為已讀失敗'));
      },
    });
  }

  toggleBookmark(article: FeedArticle): void {
    if (this.isBookmarkPending(article.id)) return;
    const wasBookmarked = article.is_bookmarked;
    const generation = this.articlesGeneration;
    this.setPending('bookmark', article.id, true);
    this.patchArticle(article.id, { is_bookmarked: !wasBookmarked });

    const request = wasBookmarked
      ? this.me.removeBookmark(article.id, 'favorite')
      : this.me.addBookmark(article.id, 'favorite');
    request.subscribe({
      next: () => {
        if (generation !== this.articlesGeneration) return;
        this.setPending('bookmark', article.id, false);
      },
      error: (err: unknown) => {
        if (generation !== this.articlesGeneration) return;
        this.setPending('bookmark', article.id, false);
        this.patchArticle(article.id, { is_bookmarked: wasBookmarked });
        this.toast.danger(apiMessage(err, wasBookmarked ? '取消收藏失敗' : '收藏失敗'));
      },
    });
  }

  like(): void {
    this.rec.like(this.feedId);
  }

  dislike(): void {
    this.rec.dislike(this.feedId);
  }

  /**
   * Not signed in: sends the reader to log in first, then straight back to this
   * feed with the subscription completed — rather than dropping the click
   * entirely or landing them on the home page with no memory of what they meant
   * to do.
   */
  toggleSubscribe(): void {
    const feedId = this.feedId;
    if (!this.auth.session()) {
      void this.router.navigate(['/login'], {
        queryParams: { redirect: `/feeds/${feedId}`, subscribeFeed: feedId },
      });
      return;
    }

    if (this.isSubscribed) {
      this.subs.unsubscribe(feedId, (err) => this.toast.danger(apiMessage(err, '取消訂閱失敗')));
    } else {
      this.subs.subscribe(feedId, (err) => this.toast.danger(apiMessage(err, '訂閱失敗')));
    }
  }
}
