import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { PAGE_MEMORY_TTL_MS, PageMemory } from '../shared/page-memory';
import { Article, FeedArticle, FeedWithArticles, PaginatedFeedArticles } from '../models';

/** What a source page had on screen, kept so coming back to it from an
 * article restores the same rows instead of only the first page (see
 * shared/page-memory.ts). */
export interface FeedPageMemory {
  feedId: string;
  owner: string | null;
  feed: FeedWithArticles;
  articles: FeedArticle[];
  nextCursor: string | null;
}

@Injectable({ providedIn: 'root' })
export class ArticleService {
  private http = inject(HttpClient);
  private base = environment.apiUrl;

  /**
   * A feed's full article list (TODO.md "Feed 完整文章列表"), cursor
   * (keyset) paginated the same way GET /me/stream is — see
   * routers/articles.py for why offset pagination was replaced. Public
   * endpoint; the auth interceptor still attaches a bearer token when the
   * caller is signed in, so each row's `is_read`/`is_bookmarked` reflects
   * their own state.
   */
  getArticles(feedId: string, cursor?: string | null, limit = 20): Observable<PaginatedFeedArticles> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<PaginatedFeedArticles>(`${this.base}/feeds/${feedId}/articles`, { params });
  }

  /** The last source page this tab showed, for the way back from an article. */
  private feedPage = new PageMemory<FeedPageMemory>(PAGE_MEMORY_TTL_MS);

  rememberFeedPage(memory: FeedPageMemory): void {
    this.feedPage.remember(memory.feedId, memory.owner, memory);
  }

  restoreFeedPage(feedId: string, owner: string | null): FeedPageMemory | null {
    return this.feedPage.restore(feedId, owner);
  }

  /** Marks one row of the remembered source page read or unread, so the page
   * shows what the reader did after walking it with 下一篇. */
  setFeedPageRead(feedId: string, owner: string | null, articleId: string, isRead: boolean): void {
    const memo = this.restoreFeedPage(feedId, owner);
    if (!memo || !memo.articles.some((a) => a.id === articleId)) return;
    this.rememberFeedPage({
      ...memo,
      articles: memo.articles.map((a) => (a.id === articleId ? { ...a, is_read: isRead } : a)),
    });
  }

  getArticle(id: string): Observable<Article> {
    return this.http.get<Article>(`${this.base}/articles/${id}`);
  }
}
