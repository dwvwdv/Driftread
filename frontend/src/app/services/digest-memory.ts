import { Injectable } from '@angular/core';
import { DailyDigestResult } from './digest';
import { PAGE_MEMORY_TTL_MS, PageMemory } from '../shared/page-memory';

/**
 * The day 每日閱讀 last showed (see shared/page-memory.ts), keyed by the day
 * and time zone it was asked for. Going back from an article shows it again
 * at once, and the article reader walks its list with 上一篇／下一篇.
 */
@Injectable({ providedIn: 'root' })
export class DigestMemory {
  private memory = new PageMemory<DailyDigestResult>(PAGE_MEMORY_TTL_MS);

  remember(key: string, owner: string | null, result: DailyDigestResult): void {
    this.memory.remember(key, owner, result);
  }

  restore(key: string, owner: string | null): DailyDigestResult | null {
    return this.memory.restore(key, owner);
  }

  /** Marks one article of the remembered day read or unread, so the day shows
   * what the reader did after walking it with 下一篇. */
  setRead(key: string, owner: string | null, articleId: string, isRead: boolean): void {
    const day = this.memory.restore(key, owner);
    if (!day || !day.items.some((a) => a.id === articleId)) return;
    this.memory.remember(key, owner, {
      ...day,
      items: day.items.map((a) => (a.id === articleId ? { ...a, is_read: isRead } : a)),
    });
  }
}

/** The memory key for one day in one time zone. */
export function digestKey(day: string, timezone: string): string {
  return `${day}\u0000${timezone}`;
}
