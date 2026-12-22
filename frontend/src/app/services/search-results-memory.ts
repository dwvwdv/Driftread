import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ArticleSearchResult, FeedSearchResult, PaginatedArticleSearchResults } from '../models';
import { PAGE_MEMORY_TTL_MS, PageMemory } from '../shared/page-memory';

/** The results tab the search page last showed, every loaded page of it. */
export type SearchResultsPage =
  | {
      kind: 'articles';
      items: ArticleSearchResult[];
      cursor: string | null;
      /** Fetches the page after `cursor` for the same search, so the article
       * reader can go on past the loaded results without knowing the query. */
      more?: (cursor: string) => Observable<PaginatedArticleSearchResults>;
    }
  | { kind: 'feeds'; items: FeedSearchResult[]; cursor: string | null };

/**
 * The search page's results kept for the way back from a result (see
 * shared/page-memory.ts). The key names the search and its tab. Kept apart
 * from SearchService so the article reader can walk and update the article
 * results without depending on HttpClient.
 */
@Injectable({ providedIn: 'root' })
export class SearchResultsMemory {
  private memory = new PageMemory<SearchResultsPage>(PAGE_MEMORY_TTL_MS);

  remember(key: string, owner: string | null, page: SearchResultsPage): void {
    this.memory.remember(key, owner, page);
  }

  restore(key: string, owner: string | null): SearchResultsPage | null {
    return this.memory.restore(key, owner);
  }

  /** Marks one article result read or unread, so the search page shows what
   * the reader did after walking the results with 下一篇. */
  setArticleRead(key: string, owner: string | null, articleId: string, isRead: boolean): void {
    const page = this.memory.restore(key, owner);
    if (page?.kind !== 'articles' || !page.items.some((a) => a.id === articleId)) return;
    this.memory.remember(key, owner, {
      ...page,
      items: page.items.map((a) => (a.id === articleId ? { ...a, is_read: isRead } : a)),
    });
  }
}
