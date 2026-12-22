import { Router } from '@angular/router';

/**
 * The last list a page showed, kept for this tab so that opening an item and
 * going back rebuilds the page with every page of results already loaded.
 * Without it the page started over from its first page, and the scroll
 * position the router restores pointed past the end of the shorter list.
 *
 * One entry, tied to the reader it was loaded for, and dropped after `ttlMs`
 * so a later visit still sees new items.
 */
export class PageMemory<T> {
  private entry: { key: string; owner: string | null; value: T; at: number } | null = null;

  constructor(private readonly ttlMs: number) {}

  remember(key: string, owner: string | null, value: T): void {
    this.entry = { key, owner, value, at: Date.now() };
  }

  restore(key: string, owner: string | null): T | null {
    const entry = this.entry;
    if (!entry || entry.key !== key || entry.owner !== owner) return null;
    if (Date.now() - entry.at > this.ttlMs) {
      this.entry = null;
      return null;
    }
    return entry.value;
  }

  forget(): void {
    this.entry = null;
  }
}

/**
 * Whether the page is being built for a back/forward step through history,
 * the only time a remembered list is shown. Following a link or the nav bar
 * to the same page loads it fresh, so changes made elsewhere in the meantime
 * (a bookmark removed from 我的閱讀, new articles) are never hidden behind it.
 */
export function isHistoryNavigation(router: Router): boolean {
  return router.currentNavigation()?.trigger === 'popstate';
}

/** How long a list page is kept for the way back. */
export const PAGE_MEMORY_TTL_MS = 10 * 60 * 1000;
