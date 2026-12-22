import { Injectable, signal } from '@angular/core';

/** Steps the reader offers, smallest first; 1 is the design's own size. */
export const TEXT_SCALES = [0.9, 1, 1.15, 1.3] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

const STORAGE_KEY = 'driftread_reader_text_scale';

/**
 * The article body's text size, kept per browser.
 *
 * Only the reading column scales: the reader overrides the type tokens on
 * `.prose`, so headings, quotes and code in the article grow with the body
 * while the rest of the app keeps its sizes. Stored locally rather than in
 * the account because the right size depends on the screen it is read on.
 */
@Injectable({ providedIn: 'root' })
export class ReaderTextSizeService {
  private _scale = signal<TextScale>(this.read());
  scale = this._scale.asReadonly();

  canGrow(): boolean {
    return this.index() < TEXT_SCALES.length - 1;
  }

  canShrink(): boolean {
    return this.index() > 0;
  }

  grow(): void {
    if (this.canGrow()) this.set(TEXT_SCALES[this.index() + 1]);
  }

  shrink(): void {
    if (this.canShrink()) this.set(TEXT_SCALES[this.index() - 1]);
  }

  private index(): number {
    return TEXT_SCALES.indexOf(this._scale());
  }

  private set(scale: TextScale): void {
    this._scale.set(scale);
    try {
      if (scale === 1) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, String(scale));
    } catch {
      // Private browsing can reject writes; the size still applies until reload.
    }
  }

  private read(): TextScale {
    try {
      const stored = Number(localStorage.getItem(STORAGE_KEY));
      return (TEXT_SCALES as readonly number[]).includes(stored) ? (stored as TextScale) : 1;
    } catch {
      return 1;
    }
  }
}
