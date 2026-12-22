import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'driftread.search.recent';
const MAX = 8;

/**
 * The last few searches the reader submitted on this browser, newest first,
 * offered on an empty search page so a repeated search is one tap.
 *
 * Kept in localStorage like the reader's text size; what someone searched for
 * is a trace on a shared computer, so signing out clears it (PublicLayout),
 * the same as the half-read positions. Anonymous searches are kept too and
 * go with the next sign-out or 清除.
 */
@Injectable({ providedIn: 'root' })
export class RecentSearches {
  private readonly _items = signal<readonly string[]>(load());
  readonly items = this._items.asReadonly();

  add(query: string): void {
    const q = query.trim();
    if (!q) return;
    const key = q.toLowerCase();
    const next = [q, ...this._items().filter((item) => item.toLowerCase() !== key)].slice(0, MAX);
    this.save(next);
  }

  clear(): void {
    this.save([]);
  }

  private save(items: readonly string[]): void {
    this._items.set(items);
    try {
      if (items.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable (private mode): the list lasts for this page.
    }
  }
}

function load(): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '').slice(0, MAX);
  } catch {
    return [];
  }
}
