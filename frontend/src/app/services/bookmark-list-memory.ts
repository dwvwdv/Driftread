import { Injectable } from '@angular/core';
import { BookmarkType, BookmarkedArticle } from '../models';
import { PAGE_MEMORY_TTL_MS, PageMemory } from '../shared/page-memory';

export interface BookmarkListPage {
  items: BookmarkedArticle[];
  nextCursor: string | null;
}

/**
 * The 收藏／稍後閱讀 list the bookmarks page last showed (see
 * shared/page-memory.ts), keyed by tab. Kept apart from MeService so the
 * article reader can keep it in step when a bookmark is added or removed
 * there, without every MeService double needing to know about it.
 */
@Injectable({ providedIn: 'root' })
export class BookmarkListMemory {
  private memory = new PageMemory<BookmarkListPage>(PAGE_MEMORY_TTL_MS);

  remember(type: BookmarkType, owner: string | null, page: BookmarkListPage): void {
    this.memory.remember(type, owner, page);
  }

  restore(type: BookmarkType, owner: string | null): BookmarkListPage | null {
    return this.memory.restore(type, owner);
  }

  /** A bookmark of `type` was added or removed somewhere else. A removed one
   * leaves the remembered list; an added one would belong at its top, so the
   * list is simply forgotten and the page loads fresh next time. */
  changed(type: BookmarkType, owner: string | null, articleId: string, saved: boolean): void {
    const page = this.memory.restore(type, owner);
    if (!page) return;
    if (saved) {
      this.memory.forget();
      return;
    }
    this.memory.remember(type, owner, { ...page, items: page.items.filter((a) => a.id !== articleId) });
  }
}
