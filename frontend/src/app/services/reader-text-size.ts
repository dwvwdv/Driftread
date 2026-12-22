import { Injectable, computed, signal } from '@angular/core';

/** Steps the reader offers, smallest first; 1 is the design's own size. */
export const TEXT_SCALES = [0.9, 1, 1.15, 1.3] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

const STORAGE_KEY = 'driftread_reader_text_scale';
const FONT_KEY = 'driftread_reader_font';

/**
 * The article body's text size and typeface, kept per browser.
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

  /**
   * 黑體 instead of the reading column's own 明體 (serif) stack. A browser
   * without a Traditional Chinese serif font, Windows by default, falls back
   * to an old bitmap-era 明體 that is hard to read at length.
   */
  private _sans = signal(this.readFont());
  sans = this._sans.asReadonly();
  /** The value for the column's --font-read, or null to keep the design's. */
  fontFamily = computed(() => (this._sans() ? 'var(--font-sans)' : null));

  toggleFont(): void {
    const sans = !this._sans();
    this._sans.set(sans);
    try {
      if (sans) localStorage.setItem(FONT_KEY, 'sans');
      else localStorage.removeItem(FONT_KEY);
    } catch {
      // Private browsing can reject writes; the font still applies until reload.
    }
  }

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

  private readFont(): boolean {
    try {
      return localStorage.getItem(FONT_KEY) === 'sans';
    } catch {
      return false;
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
