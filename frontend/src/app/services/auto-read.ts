import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'driftread.stream.autoReadOnScroll';

/**
 * 「捲過自動已讀」 in 我的閱讀: off by default, kept per browser. A service of
 * its own so the stream and the preferences page show and change the same
 * choice.
 */
@Injectable({ providedIn: 'root' })
export class AutoReadPreference {
  private readonly _enabled = signal(read());
  readonly enabled = this._enabled.asReadonly();

  set(enabled: boolean): void {
    this._enabled.set(enabled);
    try {
      if (enabled) localStorage.setItem(STORAGE_KEY, '1');
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable (private mode): the choice lasts for this tab.
    }
  }
}

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}
