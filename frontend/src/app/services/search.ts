import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ArticleSearchResult,
  FeedSearchResult,
  PaginatedArticleSearchResults,
  PaginatedFeedSearchResults,
} from '../models';
import { PAGE_MEMORY_TTL_MS, PageMemory } from '../shared/page-memory';

/** The results tab the search page last showed, every loaded page of it. */
export type SearchResultsMemory =
  | { kind: 'articles'; items: ArticleSearchResult[]; cursor: string | null }
  | { kind: 'feeds'; items: FeedSearchResult[]; cursor: string | null };

/**
 * Full-text search (TODO.md P2 「全文搜尋」). Two independent endpoints, not
 * one merged "search everything" call — the backend keeps article and feed
 * matches separate (see routers/search.py), and so does this service.
 */
@Injectable({ providedIn: 'root' })
export class SearchService {
  private http = inject(HttpClient);
  private base = environment.apiUrl;

  /** For the way back from a result to the search page (see shared/page-memory.ts). */
  readonly results = new PageMemory<SearchResultsMemory>(PAGE_MEMORY_TTL_MS);

  searchArticles(
    q: string,
    language?: string | null,
    cursor?: string | null,
    limit = 20,
    subscribedOnly = false,
  ): Observable<PaginatedArticleSearchResults> {
    let params = new HttpParams().set('q', q).set('limit', limit);
    if (language) params = params.set('language', language);
    if (subscribedOnly) params = params.set('subscribed_only', true);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<PaginatedArticleSearchResults>(`${this.base}/search/articles`, { params });
  }

  searchFeeds(
    q: string,
    language?: string | null,
    cursor?: string | null,
    limit = 20,
  ): Observable<PaginatedFeedSearchResults> {
    let params = new HttpParams().set('q', q).set('limit', limit);
    if (language) params = params.set('language', language);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<PaginatedFeedSearchResults>(`${this.base}/search/feeds`, { params });
  }
}
