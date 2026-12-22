import { DatePipe, DecimalPipe, DOCUMENT, Location } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { pageTitle } from '../../shared/page-title';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  untracked,
  WritableSignal,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ArticleService } from '../../services/article';
import { MeService } from '../../services/me';
import { ReadingStreamService } from '../../services/reading-stream';
import { BookmarkListMemory } from '../../services/bookmark-list-memory';
import { SearchResultsMemory } from '../../services/search-results-memory';
import { DigestMemory } from '../../services/digest-memory';
import { ReadEvents } from '../../services/read-events';
import { ReaderTextSizeService } from '../../services/reader-text-size';
import { ReadingProgressService } from '../../services/reading-progress';
import { TextSize } from '../text-size/text-size';
import { AuthService } from '../../services/auth';
import { Article, BookmarkType } from '../../models';

/** The list the reader walks, where this article sits in it, and the cursor
 * of the page after the loaded ones (null for the stream, which pages itself). */
interface WalkList {
  items: readonly WalkItem[];
  index: number;
  label: string;
  cursor: string | null;
}

/** A row of the list the reader walks: the stream or a source page. */
interface WalkItem {
  id: string;
  title: string;
  /** Bookmark rows don't carry it; they walk as unread. */
  is_read?: boolean;
}
import { ObIcon } from '../../ui/icon/icon';
import { ObLoading, ObError, ObEmpty } from '../../ui/state/state';
import { isWebUrl, looksLikeHtml } from '../../shared/html';
import { ObContentLinks } from '../../shared/content-links';
import { readingMinutes } from '../../shared/reading-time';
import { ignoreShortcut } from '../../shared/shortcuts';
import { ToastService } from '../../ui/toast/toast';
import { apiMessage, isMissing } from '../../shared/http-errors';

/**
 * Full-text reader.
 *
 * Structure weight drops to ~4 here against 7 everywhere else: no offset shadow on
 * the column, hairlines instead of 2px rules, monospace confined to the metadata
 * line. Long-form Traditional Chinese wants air and a quiet frame; brutalist
 * structure around a wall of text just fights the text.
 */
@Component({
  selector: 'app-article-reader',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, DecimalPipe, ObIcon, ObLoading, ObError, ObEmpty, ObContentLinks, TextSize],
  templateUrl: './article-reader.html',
  styleUrl: './article-reader.scss',
  host: { '(document:keydown)': 'onKeydown($event)', '(window:scroll)': 'onScroll()' },
})
export class ArticleReader implements OnInit {
  private route = inject(ActivatedRoute);
  private articleService = inject(ArticleService);
  private me = inject(MeService);
  protected auth = inject(AuthService);
  private toast = inject(ToastService);
  private location = inject(Location);
  private title = inject(Title);
  private router = inject(Router);
  private stream = inject(ReadingStreamService);
  private bookmarkLists = inject(BookmarkListMemory);
  private searchResults = inject(SearchResultsMemory);
  private digests = inject(DigestMemory);
  private readEvents = inject(ReadEvents);
  private destroyRef = inject(DestroyRef);
  private document = inject(DOCUMENT);
  protected textSize = inject(ReaderTextSizeService);
  private progress = inject(ReadingProgressService);

  /**
   * Where the reader got to last time in this article (a fraction of the
   * page), offered as 從上次的位置繼續 rather than jumped to, since landing
   * mid-article unasked is disorienting. Cleared once used or scrolled past.
   */
  resumeAt = signal<number | null>(null);
  /** How far down the page the reader is, for the progress bar. */
  readonly scrolled = signal(0);
  /** Minutes left from the saved place, rounded up, when the length is known. */
  readonly resumeMinutesLeft = computed(() => {
    const at = this.resumeAt();
    const minutes = this.readingTime();
    return at !== null && minutes ? Math.max(1, Math.ceil(minutes * (1 - at))) : null;
  });
  /** The fraction last saved, so scrolling writes only on real movement. */
  private savedFraction = -1;

  /** Bumped per load so a slow response for an article the reader has
   * already moved past can't replace the one on screen. */
  private loadGeneration = 0;
  /** The article id the page is showing or loading; 重試 reloads it. */
  private currentId = '';

  /**
   * Whether this page was reached by navigating inside the app. Angular stamps
   * every history entry it creates with a navigationId; the entry a reader
   * lands on from outside (a shared link, a new tab) is id 1. Readers arrive
   * from the reading stream, search, bookmarks or the digest far more often
   * than from the source page, and returning to the source page threw away
   * where they were.
   */
  readonly canGoBack = ((this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1) > 1;

  /**
   * The list this article was opened from, when it was a source page or a
   * bookmarks tab: those links pass it as navigation state, and 上一篇／下一篇
   * keep passing it on. A shared link or another page passes nothing, so it
   * gets no neighbours from a list the reader didn't come from.
   */
  private readonly walkState = this.location.getState() as { walk?: unknown; key?: unknown } | null;
  private readonly walkFrom = this.walkState?.walk ?? null;
  /** Which search or day, for an article opened from search or 每日閱讀. */
  private readonly walkKey = typeof this.walkState?.key === 'string' ? this.walkState.key : null;

  article = signal<Article | null>(null);
  loading = signal(true);
  error = signal('');
  /** The article is gone (404) or the link is malformed (422): retrying can't help.
   * Articles past a source's cap or the retention period are deleted. */
  notFound = signal(false);
  favorited = signal(false);
  readLater = signal(false);

  /**
   * Whether the summary fallback has to be rendered as HTML rather than text.
   *
   * The parser now stores plain text in `summary`, but rows written before that
   * still hold the publisher's markup, and an article that has scrolled out of
   * its feed's window never gets re-upserted. Checked rather than always using
   * [innerHTML]: a genuinely plain summary containing "if x < 3" would have the
   * rest of the sentence swallowed as a tag.
   */
  /**
   * Position of this article in the reading stream the reader came from, when
   * it is there. Only the loaded pages count; the stream itself pulls the next
   * page when the reader returns to it.
   */
  private streamIndex = computed(() => {
    const id = this.article()?.id;
    if (!id || !this.auth.session()) return -1;
    return this.stream.items().findIndex((a) => a.id === id);
  });

  /**
   * The list 上一篇／下一篇 and j/k walk, in the same order, without going back
   * each time: the reading stream when the article is in it, otherwise the
   * rows of the source page or bookmarks tab it was opened from (signed in
   * or not).
   */
  private walk = computed<WalkList | null>(() => {
    this.walkVersion();
    const a = this.article();
    if (!a) return null;
    const i = this.streamIndex();
    if (i >= 0) {
      return { items: this.stream.items(), index: i, label: '我的閱讀中的上一篇與下一篇', cursor: null };
    }
    const owner = this.auth.session()?.user?.id ?? null;
    let items: readonly WalkItem[] | undefined;
    let cursor: string | null = null;
    let label = '';
    if (this.walkFrom === 'feed') {
      const memo = this.articleService.restoreFeedPage(a.feed_id, owner);
      items = memo?.articles;
      cursor = memo?.nextCursor ?? null;
      label = '這個來源中的上一篇與下一篇';
    } else if (this.walkFrom === 'favorite' || this.walkFrom === 'read_later') {
      const memo = this.bookmarkLists.restore(this.walkFrom, owner);
      items = memo?.items;
      cursor = memo?.nextCursor ?? null;
      label = this.walkFrom === 'favorite' ? '收藏中的上一篇與下一篇' : '稍後閱讀中的上一篇與下一篇';
    } else if (this.walkFrom === 'digest' && this.walkKey) {
      items = this.digests.restore(this.walkKey, owner)?.items;
      label = '每日閱讀中的上一篇與下一篇';
    } else if (this.walkFrom === 'search' && this.walkKey) {
      const page = this.searchResults.restore(this.walkKey, owner);
      if (page?.kind === 'articles') {
        items = page.items;
        cursor = page.more ? page.cursor : null;
      }
      label = '搜尋結果中的上一篇與下一篇';
    }
    const index = items ? items.findIndex((row) => row.id === a.id) : -1;
    return items && index >= 0 ? { items, index, label, cursor } : null;
  });
  /** Bumped when a remembered list grows, since the lists themselves aren't signals. */
  private walkVersion = signal(0);
  /** The list length a next page was last fetched at, so it is fetched once. */
  private walkExtendedAt = -1;
  walkLabel = computed(() => this.walk()?.label ?? '');
  prevInStream = computed(() => {
    const w = this.walk();
    return w && w.index > 0 ? w.items[w.index - 1] : null;
  });
  nextInStream = computed(() => {
    const w = this.walk();
    return w && w.index < w.items.length - 1 ? w.items[w.index + 1] : null;
  });
  /** The next article down the list that is still unread — `n` skips the
   * ones already read, which j would walk through one by one. Only offered
   * when it is not simply the next article. */
  nextUnreadInStream = computed(() => {
    const w = this.walk();
    if (!w) return null;
    const found = w.items.slice(w.index + 1).find((a) => !a.is_read) ?? null;
    return found && found.id !== this.nextInStream()?.id ? found : null;
  });

  /** Rough minutes to read the body shown (content, else the summary). */
  readingTime = computed(() => {
    const a = this.article();
    return a ? readingMinutes(a.content || a.summary) : null;
  });

  summaryIsHtml = computed(() => looksLikeHtml(this.article()?.summary));

  /** Bookmark types the reader has toggled — see applyBookmarkState. */
  private touched = new Set<BookmarkType>();

  /** Bookmark types with a write still in flight — see toggle. */
  private pending = new Set<BookmarkType>();

  /** Article id the signed-in extras have already been run for. */
  private syncedFor: string | null = null;

  /** Whether this article reads as read for the caller. Opening it marks it
   * read; 標為未讀 (or `m`) turns that back, so it stays on the unread list. */
  isRead = signal(false);
  /** A read/unread write outside the stream is in flight. */
  private readPending = false;

  private extendedAtLength = -1;

  constructor() {
    // Moves the stream's j/k selection along with the reader, so going back
    // lands on the article last read.
    effect(() => {
      if (this.streamIndex() < 0) return;
      const id = this.article()?.id;
      if (id) untracked(() => this.stream.selectedId.set(id));
    });

    // On the last article the stream has loaded, the next one may be on a page
    // the stream hasn't fetched yet: fetch it, so 下一篇 and j keep going
    // instead of stopping as if the stream had ended.
    effect(() => {
      const i = this.streamIndex();
      if (i < 0 || i !== this.stream.items().length - 1) return;
      if (!this.stream.hasMore() || this.stream.loadingMore()) return;
      // Once per list length: a failed page leaves loadingMore false again,
      // and retrying it on every change would never stop.
      const length = this.stream.items().length;
      if (length === this.extendedAtLength) return;
      this.extendedAtLength = length;
      untracked(() => this.stream.continueLoaded());
    });

    // The same for a source page, bookmarks tab or search: on its last loaded article,
    // fetch the page after it into the remembered list, so 下一篇 goes on and
    // the list page shows those rows too when the reader goes back.
    effect(() => {
      const w = this.walk();
      if (!w?.cursor || w.index !== w.items.length - 1 || w.items.length === this.walkExtendedAt) return;
      this.walkExtendedAt = w.items.length;
      const cursor = w.cursor;
      untracked(() => this.extendWalk(cursor));
    });

    // Reactive rather than sampled once inside the article callback.
    //
    // AuthService restores the persisted Supabase session asynchronously, and the
    // article itself is a public request that can easily win that race. Checking
    // `session()` once at article-load time therefore saw null on a direct visit,
    // and nothing re-ran when the session arrived a moment later: the bookmark
    // buttons appeared with both states reading "off" even for a saved article,
    // and the read receipt was never sent.
    //
    // As an effect it fires whenever *both* are available, in either order — and
    // also covers signing in while the article is already open.
    effect(() => {
      const session = this.auth.session();
      const article = this.article();
      if (!session || !article || this.syncedFor === article.id) return;

      this.syncedFor = article.id;
      // Through the stream when the article is in it, so its row and unread
      // counts change with the read instead of waiting for the next reload.
      const inStream = untracked(() => this.stream.items().some((a) => a.id === article.id));
      untracked(() => this.isRead.set(true));
      if (inStream) {
        this.stream.markRead(article.id);
      } else {
        this.setFeedPageRead(article, true);
        this.me.markRead(article.id).subscribe({
          next: () => this.readEvents.announce([article.id], true),
          error: () => {
            if (this.article()?.id === article.id) this.isRead.set(false);
            this.setFeedPageRead(article, false);
          },
        });
      }
      this.loadBookmarkState(article.id);
    });
  }

  /**
   * The link still points at the source page, so opening it in a new tab or a
   * direct visit with no history behaves as before. A plain click with
   * in-app history goes back instead, which restores the previous list and
   * its scroll position.
   */
  back(event: MouseEvent): void {
    if (!this.canGoBack || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    this.location.back();
  }

  /** `u`: back to the list the article was opened from, the same as 返回;
   * opened directly, to its source page. */
  private leave(): void {
    if (this.canGoBack) {
      this.location.back();
      return;
    }
    const feedId = this.article()?.feed_id;
    if (feedId) void this.router.navigate(['/feeds', feedId]);
  }

  ngOnInit(): void {
    // The route reuses this component when moving to another article, so the
    // id is followed rather than read once.
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => this.load(params.get('id') ?? ''));
  }

  /** Replaces the history entry, so 返回 still leads back to the stream. */
  goTo(articleId: string): void {
    void this.router.navigate(
      ['/articles', articleId],
      this.walkFrom
        ? { replaceUrl: true, state: { walk: this.walkFrom, ...(this.walkKey ? { key: this.walkKey } : {}) } }
        : { replaceUrl: true },
    );
  }

  /**
   * 標為未讀／已讀 from the reader. Through the stream when the article is in
   * it (rows and counts follow, with its own rollback); otherwise optimistic
   * here with rollback.
   */
  toggleRead(): void {
    const a = this.article();
    if (!a || !this.auth.session() || this.readPending || this.stream.isPending(a.id)) return;
    const next = !this.isRead();
    this.isRead.set(next);
    const failed = (err: unknown) => {
      if (this.article()?.id === a.id) this.isRead.set(!next);
      this.toast.danger(apiMessage(err, next ? '標記已讀失敗' : '標記未讀失敗'));
    };
    if (this.stream.items().some((item) => item.id === a.id)) {
      if (next) this.stream.markRead(a.id, failed);
      else this.stream.markUnread(a.id, failed);
      return;
    }
    this.readPending = true;
    this.setFeedPageRead(a, next);
    (next ? this.me.markRead(a.id) : this.me.markUnread(a.id)).subscribe({
      next: () => {
        this.readPending = false;
        this.readEvents.announce([a.id], next);
      },
      error: (err: unknown) => {
        this.readPending = false;
        this.setFeedPageRead(a, !next);
        failed(err);
      },
    });
  }

  private extendWalk(cursor: string): void {
    const a = this.article();
    if (!a) return;
    const owner = this.auth.session()?.user?.id ?? null;
    const grew = () => this.walkVersion.update((v) => v + 1);
    const ignore = () => {};
    if (this.walkFrom === 'feed') {
      const feedId = a.feed_id;
      this.articleService.getArticles(feedId, cursor).subscribe({
        next: (page) => {
          const memo = this.articleService.restoreFeedPage(feedId, owner);
          // Moved on, or the source page was reloaded meanwhile.
          if (!memo || memo.nextCursor !== cursor) return;
          const seen = new Set(memo.articles.map((row) => row.id));
          this.articleService.rememberFeedPage({
            ...memo,
            articles: [...memo.articles, ...page.items.filter((row) => !seen.has(row.id))],
            nextCursor: page.next_cursor,
          });
          grew();
        },
        // 下一篇 simply stays hidden; the source page's own 載入更多 still works.
        error: ignore,
      });
    } else if (this.walkFrom === 'favorite' || this.walkFrom === 'read_later') {
      const type = this.walkFrom;
      this.me.listBookmarksPage(type, cursor).subscribe({
        next: (page) => {
          const memo = this.bookmarkLists.restore(type, owner);
          if (!memo || memo.nextCursor !== cursor) return;
          const seen = new Set(memo.items.map((row) => row.id));
          this.bookmarkLists.remember(type, owner, {
            items: [...memo.items, ...page.items.filter((row) => !seen.has(row.id))],
            nextCursor: page.next_cursor,
          });
          grew();
        },
        error: ignore,
      });
    } else if (this.walkFrom === 'search' && this.walkKey) {
      const key = this.walkKey;
      const more = this.searchResults.restore(key, owner);
      if (more?.kind !== 'articles' || !more.more) return;
      more.more(cursor).subscribe({
        next: (page) => {
          const memo = this.searchResults.restore(key, owner);
          if (memo?.kind !== 'articles' || memo.cursor !== cursor) return;
          const seen = new Set(memo.items.map((row) => row.id));
          this.searchResults.remember(key, owner, {
            ...memo,
            items: [...memo.items, ...page.items.filter((row) => !seen.has(row.id))],
            cursor: page.next_cursor,
          });
          grew();
        },
        error: ignore,
      });
    }
  }

  /** Keeps the remembered source page's, search results' and day's rows in step,
   * for the way back. */
  private setFeedPageRead(article: Article, isRead: boolean): void {
    const owner = this.auth.session()?.user?.id ?? null;
    this.articleService.setFeedPageRead(article.feed_id, owner, article.id, isRead);
    if (this.walkFrom === 'search' && this.walkKey) {
      this.searchResults.setArticleRead(this.walkKey, owner, article.id, isRead);
    } else if (this.walkFrom === 'digest' && this.walkKey) {
      this.digests.setRead(this.walkKey, owner, article.id, isRead);
    }
  }

  /**
   * j/k walk the stream, n jumps to the next unread; v opens the original in a new tab; +/- change the
   * text size; m toggles read,
   * s toggles 稍後讀 and f toggles 收藏 (those three signed in only) — the
   * same letters the reading stream uses.
   */
  showShortcuts = signal(false);

  /** Shortcut table, also rendered by the help panel so the two can't drift. */
  readonly shortcuts: readonly { keys: string; label: string; signedIn?: boolean }[] = [
    { keys: 'j／k', label: '下一篇／上一篇（打開這篇的列表）' },
    { keys: 'n', label: '下一篇未讀（打開這篇的列表）' },
    { keys: 'u', label: '返回列表' },
    { keys: 'v', label: '在新分頁開啟原文' },
    { keys: 'm', label: '切換已讀／未讀', signedIn: true },
    { keys: 's', label: '加入／移出稍後讀', signedIn: true },
    { keys: 'f', label: '收藏／取消收藏', signedIn: true },
    { keys: '+／-', label: '放大／縮小文字' },
    { keys: '/', label: '搜尋' },
    { keys: '?', label: '顯示／隱藏快捷鍵說明' },
  ];

  visibleShortcuts = computed(() =>
    this.shortcuts.filter((s) => !s.signedIn || !!this.auth.session()),
  );

  onKeydown(event: KeyboardEvent): void {
    if (ignoreShortcut(event, this.document)) return;
    if (event.key === '?') {
      event.preventDefault();
      this.showShortcuts.update((v) => !v);
      return;
    }
    if (event.key === 'Escape' && this.showShortcuts()) {
      event.preventDefault();
      this.showShortcuts.set(false);
      return;
    }
    if (event.key === 'u') {
      event.preventDefault();
      this.leave();
      return;
    }
    if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault();
      if (event.key === '-') this.textSize.shrink();
      else this.textSize.grow();
      return;
    }
    const a = this.article();
    if (event.key === 'v' && a && isWebUrl(a.url)) {
      event.preventDefault();
      this.document.defaultView?.open(a.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if ((event.key === 'm' || event.key === 's' || event.key === 'f') && a && this.auth.session()) {
      event.preventDefault();
      if (event.key === 'm') this.toggleRead();
      else this.toggle(event.key === 's' ? 'read_later' : 'favorite');
      return;
    }
    const next =
      event.key === 'j'
        ? this.nextInStream()
        : event.key === 'k'
          ? this.prevInStream()
          : event.key === 'n'
            ? (this.nextUnreadInStream() ?? this.nextUnreadOrNext())
            : null;
    if (!next) return;
    event.preventDefault();
    this.goTo(next.id);
  }

  /** `n` when the next article is itself unread: that one. */
  private nextUnreadOrNext() {
    const next = this.nextInStream();
    return next && !next.is_read ? next : null;
  }

  private owner(): string | null {
    return this.auth.session()?.user?.id ?? null;
  }

  private scrollFraction(): number | null {
    const view = this.document.defaultView;
    const root = this.document.documentElement;
    if (!view) return null;
    const room = root.scrollHeight - view.innerHeight;
    return room > 0 ? view.scrollY / room : null;
  }

  /** Keeps this article's place as the reader scrolls. */
  onScroll(): void {
    const a = this.article();
    if (!a || this.loading()) return;
    const fraction = this.scrollFraction();
    if (fraction === null) return;
    this.scrolled.set(Math.min(Math.max(fraction, 0), 1));
    const resume = this.resumeAt();
    if (resume !== null && fraction >= resume - 0.02) this.resumeAt.set(null);
    if (Math.abs(fraction - this.savedFraction) < 0.02) return;
    this.savedFraction = fraction;
    this.progress.save(this.owner(), a.id, fraction);
  }

  /** The system share sheet where there is one (phones, the installed app),
   * otherwise a copy of the link. */
  readonly canShare = typeof this.document.defaultView?.navigator?.share === 'function';

  /**
   * Shares the original article: that is the page anyone can open, signed in
   * or not. A link that isn't a web address falls back to this page.
   */
  async share(): Promise<void> {
    const a = this.article();
    const nav = this.document.defaultView?.navigator;
    if (!a || !nav) return;
    const url = isWebUrl(a.url) ? a.url : this.document.location.href;
    if (this.canShare) {
      try {
        await nav.share({ title: a.title, url });
      } catch (e) {
        // Closing the share sheet is not a failure.
        if (!(e instanceof DOMException && e.name === 'AbortError')) this.toast.danger('無法分享這篇文章');
      }
      return;
    }
    try {
      await nav.clipboard.writeText(url);
      this.toast.info('已複製原文連結');
    } catch {
      this.toast.danger('無法複製連結');
    }
  }

  resume(): void {
    const at = this.resumeAt();
    const view = this.document.defaultView;
    if (at === null || !view) return;
    this.resumeAt.set(null);
    const room = this.document.documentElement.scrollHeight - view.innerHeight;
    view.scrollTo({ top: Math.max(0, at * room) });
  }

  load(id: string = this.currentId): void {
    this.currentId = id;
    const generation = ++this.loadGeneration;
    this.loading.set(true);
    this.error.set('');
    this.notFound.set(false);
    // A retry or a new article re-reads the real state, so previous intent
    // no longer wins and the previous article's toggles don't carry over.
    this.touched.clear();
    this.pending.clear();
    this.favorited.set(false);
    this.readLater.set(false);
    this.isRead.set(false);
    this.readPending = false;

    this.articleService.getArticle(id).subscribe({
      next: (a) => {
        if (generation !== this.loadGeneration) return;
        this.article.set(a);
        this.savedFraction = -1;
        this.scrolled.set(0);
        this.resumeAt.set(this.progress.get(this.owner(), a.id));
        // The tab, history and screen readers name the article, not 「文章」.
        this.title.setTitle(pageTitle(a.title, '文章'));
        this.loading.set(false);
        // The signed-in extras (read receipt, bookmark state) are driven by the
        // effect in the constructor, which waits for the session too.
      },
      error: (e: unknown) => {
        if (generation !== this.loadGeneration) return;
        if (isMissing(e)) {
          this.notFound.set(true);
          this.title.setTitle(pageTitle(null, '找不到文章'));
        } else {
          this.error.set('無法載入文章。');
        }
        this.loading.set(false);
      },
    });
  }

  /**
   * Reads back which bookmarks this article already has.
   *
   * Without this both toggles always rendered as "off", so reopening a favourited
   * article showed an empty star and clicking it looked like it did nothing (the
   * write is an upsert, so the state never actually changed).
   *
   * One per-article lookup rather than both whole bookmark lists: the lists grow
   * with every saved article, and past the API's row cap an older bookmark read
   * back as missing.
   */
  private loadBookmarkState(articleId: string): void {
    this.me.bookmarkState(articleId).subscribe({
      next: (state) => {
        this.applyBookmarkState('favorite', state.favorite);
        this.applyBookmarkState('read_later', state.read_later);
      },
      error: () => undefined,
    });
  }

  /**
   * Applies a membership read, unless the reader has already toggled that type.
   *
   * The buttons are live as soon as the article renders, which is before this
   * read lands. Without the guard a click in that window races: the write
   * flips the signal, then the older read — which observed the state from
   * before the write — resolves and sets it back, leaving the UI disagreeing
   * with the server until a reload.
   *
   * Guarding the read is better than disabling the buttons: nothing has to be
   * greyed out, and the user's expressed intent always wins over a snapshot taken
   * before it.
   */
  private applyBookmarkState(type: BookmarkType, isMember: boolean): void {
    if (this.touched.has(type)) return;
    this.flagFor(type).set(isMember);
  }

  /**
   * Optimistic toggle with rollback. A second click while that type's write is
   * still in flight is ignored, so the request order can never disagree with
   * what the button shows.
   */
  toggle(type: BookmarkType): void {
    const a = this.article();
    if (!a || !this.auth.session() || this.pending.has(type)) return;

    // Recorded on intent, not on success — an in-flight read must lose to a click
    // that has already happened, whatever the write goes on to do.
    this.touched.add(type);
    this.pending.add(type);

    const flag = this.flagFor(type);
    const previous = flag();
    const next = !previous;
    flag.set(next);
    const request = next ? this.me.addBookmark(a.id, type) : this.me.removeBookmark(a.id, type);
    request.subscribe({
      next: () => {
        this.pending.delete(type);
        // The bookmarks page the reader may go back to follows this change.
        const owner = this.auth.session()?.user?.id ?? null;
        this.bookmarkLists.changed(type, owner, a.id, next);
      },
      error: () => {
        this.pending.delete(type);
        // Only roll back if this article is still the one on screen.
        if (this.article()?.id === a.id) flag.set(previous);
        const label = type === 'favorite' ? '收藏' : '稍後讀';
        this.toast.danger(next ? `無法加入${label}，請稍後再試。` : `無法移除${label}，請稍後再試。`);
      },
    });
  }

  private flagFor(type: BookmarkType): WritableSignal<boolean> {
    return type === 'favorite' ? this.favorited : this.readLater;
  }
}
