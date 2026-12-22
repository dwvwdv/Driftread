import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'driftread_reading_progress';
/** Articles remembered per browser; the oldest are dropped past this. */
const MAX_ENTRIES = 200;
/** Below this the article counts as not started, at or above as finished. */
export const PROGRESS_START = 0.05;
export const PROGRESS_END = 0.95;

interface Entry {
  /** Fraction of the page scrolled, 0–1. */
  p: number;
  /** When it was saved, ms since the epoch. */
  t: number;
}

/**
 * How far down each long article the reader got, kept per browser so coming
 * back to it can offer to continue from there. Keyed by reader and article, so
 * another account on a shared browser never sees someone else's place.
 *
 * Only the middle of an article is kept: the top is where any article starts,
 * and the end means it was finished.
 */
@Injectable({ providedIn: 'root' })
export class ReadingProgressService {
  /** Read once per tab and kept as a signal, so lists can mark the articles
   * left half read without parsing storage for every row. */
  private entries = signal<Record<string, Entry>>(this.read());

  get(owner: string | null, articleId: string): number | null {
    const entry = this.entries()[this.key(owner, articleId)];
    return entry && entry.p >= PROGRESS_START && entry.p < PROGRESS_END ? entry.p : null;
  }

  save(owner: string | null, articleId: string, fraction: number): void {
    if (fraction < PROGRESS_START) return;
    const all = { ...this.entries() };
    const key = this.key(owner, articleId);
    if (fraction >= PROGRESS_END) {
      if (!(key in all)) return;
      delete all[key];
    } else {
      all[key] = { p: Math.round(fraction * 1000) / 1000, t: Date.now() };
    }
    const keys = Object.keys(all);
    if (keys.length > MAX_ENTRIES) {
      keys
        .sort((a, b) => all[a].t - all[b].t)
        .slice(0, keys.length - MAX_ENTRIES)
        .forEach((k) => delete all[k]);
    }
    this.entries.set(all);
    this.write(all);
  }

  /** How many half-read articles this reader has a place kept for. */
  count(owner: string): number {
    const prefix = this.key(owner, '');
    return Object.keys(this.entries()).filter((key) => key.startsWith(prefix)).length;
  }

  /** Drops every place kept for this reader, so signing out of a shared
   * browser leaves no trace of which articles they were reading. */
  forget(owner: string): void {
    const prefix = this.key(owner, '');
    const all = this.entries();
    const kept = Object.fromEntries(Object.entries(all).filter(([key]) => !key.startsWith(prefix)));
    if (Object.keys(kept).length === Object.keys(all).length) return;
    this.entries.set(kept);
    this.write(kept);
  }

  private key(owner: string | null, articleId: string): string {
    return `${owner ?? ''}:${articleId}`;
  }

  private read(): Record<string, Entry> {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, Entry>)
        : {};
    } catch {
      return {};
    }
  }

  private write(all: Record<string, Entry>): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Private browsing can reject writes; the place is simply not kept.
    }
  }
}
