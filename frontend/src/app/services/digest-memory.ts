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
}

/** The memory key for one day in one time zone. */
export function digestKey(day: string, timezone: string): string {
  return `${day}\u0000${timezone}`;
}
