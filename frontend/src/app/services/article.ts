import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Article, FeedArticle, FeedWithArticles, PaginatedFeedArticles } from '../models';

/** What a source page had on screen, kept so coming back to it from an
 * article restores the same rows instead of only the first page. */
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

  /**
   * The last source page this tab showed, with every page of articles the
   * reader had loaded. Opening an article and going back recreates the page;
   * without this it started over from the first page, so the scroll position
   * the router restores pointed past the end of the list. One entry, tied to
   * the reader, and dropped after FEED_PAGE_TTL_MS so a later visit still
   * sees new articles.
   */
  private _feedPage: (FeedPageMemory & { at: number }) | null = null;
  private static readonly FEED_PAGE_TTL_MS = 10 * 60 * 1000;

  rememberFeedPage(memory: FeedPageMemory): void {
    this._feedPage = { ...memory, at: Date.now() };
  }

  restoreFeedPage(feedId: string, owner: string | null): FeedPageMemory | null {
    const memo = this._feedPage;
    if (!memo || memo.feedId !== feedId || memo.owner !== owner) return null;
    if (Date.now() - memo.at > ArticleService.FEED_PAGE_TTL_MS) {
      this._feedPage = null;
      return null;
    }
    return memo;
  }

  getArticle(id: string): Observable<Article> {
    return this.http.get<Article>(`${this.base}/articles/${id}`);
  }
}
