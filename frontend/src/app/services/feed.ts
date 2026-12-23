import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { FeedWithArticles, PaginatedFeeds } from '../models';

/** Catalogue order: 最新收錄 (default), 文章最多, 最近有新文章 or 名稱 (GET /feeds?sort=). */
export type FeedSort = 'newest' | 'articles' | 'updated' | 'title';

@Injectable({ providedIn: 'root' })
export class FeedService {
  private http = inject(HttpClient);
  private base = environment.apiUrl;

  getFeeds(
    page = 1,
    pageSize = 20,
    category?: string,
    language?: string,
    tag?: string,
    search?: string,
    sort?: FeedSort,
  ): Observable<PaginatedFeeds> {
    let params = new HttpParams().set('page', page).set('page_size', pageSize);
    if (sort && sort !== 'newest') params = params.set('sort', sort);
    if (category) params = params.set('category', category);
    if (language) params = params.set('language', language);
    if (tag) params = params.set('tag', tag);
    if (search) params = params.set('search', search);
    return this.http.get<PaginatedFeeds>(`${this.base}/feeds`, { params });
  }

  getFeed(id: string): Observable<FeedWithArticles> {
    return this.http.get<FeedWithArticles>(`${this.base}/feeds/${id}`);
  }

  getCategories(): Observable<string[]> {
    return this.http.get<string[]>(`${this.base}/feeds/categories`);
  }

  getLanguages(): Observable<string[]> {
    return this.http.get<string[]>(`${this.base}/feeds/languages`);
  }
}
