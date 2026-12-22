import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { ignoreShortcut } from './shortcuts';

export interface Shortcut {
  keys: string;
  label: string;
}

/**
 * The 快捷鍵 panel of a list page: `?` shows and hides it, Esc closes it, and
 * the page's own 快捷鍵 button binds `[(open)]`. The page passes its table, so
 * what is listed is what that page handles. 我的閱讀 and the reader keep their
 * own panels, wired into their key handlers.
 */
@Component({
  selector: 'app-shortcut-help',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKeydown($event)' },
  template: `
    @if (open()) {
      <section class="shortcuts" [id]="panelId()" aria-label="鍵盤快捷鍵">
        <dl>
          @for (s of shortcuts(); track s.keys) {
            <dt><kbd>{{ s.keys }}</kbd></dt>
            <dd>{{ s.label }}</dd>
          }
        </dl>
      </section>
    }
  `,
  styles: [
    `
      .shortcuts {
        margin-bottom: var(--sp-5);
        padding: var(--sp-3) var(--sp-4);
        background: var(--surface-raised);
        border: var(--border-width) solid var(--border);
      }

      dl {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: var(--sp-2) var(--sp-4);
        margin: 0;
      }

      dd {
        margin: 0;
        color: var(--text-dim);
      }
    `,
  ],
})
export class ShortcutHelp {
  private document = inject(DOCUMENT);

  readonly shortcuts = input.required<readonly Shortcut[]>();
  /** For the page's button `aria-controls`. */
  readonly panelId = input('page-shortcuts');
  readonly open = model(false);

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== '?' && event.key !== 'Escape') return;
    if (event.key === 'Escape' && !this.open()) return;
    if (ignoreShortcut(event, this.document)) return;
    event.preventDefault();
    this.open.set(event.key === '?' ? !this.open() : false);
  }
}
