import { Location } from '@angular/common';
import { Injectable, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { Article } from '../../models';
import { ArticleService } from '../../services/article';
import { AuthService } from '../../services/auth';
import { BookmarkListMemory } from '../../services/bookmark-list-memory';
import { DigestMemory } from '../../services/digest-memory';
import { MeService } from '../../services/me';
import { ReadingStreamService } from '../../services/reading-stream';
import { SearchResultsMemory } from '../../services/search-results-memory';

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

/**
 * 上一篇／下一篇 and j/k for the article reader: the list it walks, in the
 * same order, without going back each time. That is the reading stream when
 * the article is in it, otherwise the rows of the list it was opened from (a
 * source page, a bookmarks tab, a search or a day of 每日閱讀, signed in or
 * not), as remembered for the way back (see shared/page-memory.ts).
 *
 * The list is named by navigation state those links pass (`{ walk, key }`),
 * and 上一篇／下一篇 keep passing it on. A shared link or another page passes
 * nothing, so it gets no neighbours from a list the reader didn't come from.
 *
 * Provided by ArticleReader itself, so each reader reads its own state.
 */
@Injectable()
export class ReaderWalk {
  private stream = inject(ReadingStreamService);
  private articleService = inject(ArticleService);
  private me = inject(MeService);
  private auth = inject(AuthService);
  private bookmarkLists = inject(BookmarkListMemory);
  private searchResults = inject(SearchResultsMemory);
  private digests = inject(DigestMemory);

  private readonly state = inject(Location).getState() as { walk?: unknown; key?: unknown } | null;
  private readonly from = this.state?.walk ?? null;
  /** Which search or day, for an article opened from search or 每日閱讀. */
  private readonly key = typeof this.state?.key === 'string' ? this.state.key : null;

  private article: Signal<Article | null> = signal(null);
  private streamIndex: Signal<number> = signal(-1);

  /** Bumped when a remembered list grows, since the lists themselves aren't signals. */
  private version = signal(0);
  /** The list length a next page was last fetched at, so it is fetched once. */
  private extendedAt = -1;

  private list = computed<WalkList | null>(() => {
    this.version();
    const a = this.article();
    if (!a) return null;
    const i = this.streamIndex();
    if (i >= 0) {
      return { items: this.stream.items(), index: i, label: '我的閱讀中的上一篇與下一篇', cursor: null };
    }
    const owner = this.owner();
    let items: readonly WalkItem[] | undefined;
    let cursor: string | null = null;
    let label = '';
    if (this.from === 'feed') {
      const memo = this.articleService.restoreFeedPage(a.feed_id, owner);
      items = memo?.articles;
      cursor = memo?.nextCursor ?? null;
      label = '這個來源中的上一篇與下一篇';
    } else if (this.from === 'favorite' || this.from === 'read_later') {
      const memo = this.bookmarkLists.restore(this.from, owner);
      items = memo?.items;
      cursor = memo?.nextCursor ?? null;
      label = this.from === 'favorite' ? '收藏中的上一篇與下一篇' : '稍後閱讀中的上一篇與下一篇';
    } else if (this.from === 'digest' && this.key) {
      items = this.digests.restore(this.key, owner)?.items;
      label = '每日閱讀中的上一篇與下一篇';
    } else if (this.from === 'search' && this.key) {
      const page = this.searchResults.restore(this.key, owner);
      if (page?.kind === 'articles') {
        items = page.items;
        cursor = page.more ? page.cursor : null;
      }
      label = '搜尋結果中的上一篇與下一篇';
    }
    const index = items ? items.findIndex((row) => row.id === a.id) : -1;
    return items && index >= 0 ? { items, index, label, cursor } : null;
  });

  readonly label = computed(() => this.list()?.label ?? '');
  readonly prev = computed(() => {
    const w = this.list();
    return w && w.index > 0 ? w.items[w.index - 1] : null;
  });
  readonly next = computed(() => {
    const w = this.list();
    return w && w.index < w.items.length - 1 ? w.items[w.index + 1] : null;
  });
  /** The next article down the list that is still unread — `n` skips the
   * ones already read, which j would walk through one by one. Only offered
   * when it is not simply the next article. */
  readonly nextUnread = computed(() => {
    const w = this.list();
    if (!w) return null;
    const found = w.items.slice(w.index + 1).find((a) => !a.is_read) ?? null;
    return found && found.id !== this.next()?.id ? found : null;
  });

  constructor() {
    // On the last loaded article of a source page, bookmarks tab or search,
    // fetch the page after it into the remembered list, so 下一篇 goes on and
    // the list page shows those rows too when the reader goes back. (The
    // stream pages itself; see ArticleReader.)
    effect(() => {
      const w = this.list();
      if (!w?.cursor || w.index !== w.items.length - 1 || w.items.length === this.extendedAt) return;
      this.extendedAt = w.items.length;
      const cursor = w.cursor;
      untracked(() => this.extend(cursor));
    });
  }

  /** The reader's own article and its place in the stream. */
  bind(article: Signal<Article | null>, streamIndex: Signal<number>): void {
    this.article = article;
    this.streamIndex = streamIndex;
  }

  /** Navigation state for 上一篇／下一篇, so the next article walks the same list. */
  navigationState(): { walk: unknown; key?: string } | null {
    if (!this.from) return null;
    return this.key ? { walk: this.from, key: this.key } : { walk: this.from };
  }

  /** Keeps the remembered source page's, search results' and day's rows in
   * step with a read or unread written here, for the way back. */
  setRead(article: Article, isRead: boolean): void {
    const owner = this.owner();
    this.articleService.setFeedPageRead(article.feed_id, owner, article.id, isRead);
    if (this.from === 'search' && this.key) {
      this.searchResults.setArticleRead(this.key, owner, article.id, isRead);
    } else if (this.from === 'digest' && this.key) {
      this.digests.setRead(this.key, owner, article.id, isRead);
    }
  }

  private owner(): string | null {
    return this.auth.session()?.user?.id ?? null;
  }

  private extend(cursor: string): void {
    const a = this.article();
    if (!a) return;
    const owner = this.owner();
    const grew = () => this.version.update((v) => v + 1);
    // 下一篇 simply stays hidden; the list page's own 載入更多 still works.
    const ignore = () => {};
    if (this.from === 'feed') {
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
        error: ignore,
      });
    } else if (this.from === 'favorite' || this.from === 'read_later') {
      const type = this.from;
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
    } else if (this.from === 'search' && this.key) {
      const key = this.key;
      const start = this.searchResults.restore(key, owner);
      if (start?.kind !== 'articles' || !start.more) return;
      start.more(cursor).subscribe({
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
}
