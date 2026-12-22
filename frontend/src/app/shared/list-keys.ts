import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, inject, input, output } from '@angular/core';
import { ignoreShortcut } from './shortcuts';

/** A row key pressed while that row's title has focus. */
export interface ListKey {
  key: string;
  /** Position among the list's row titles, as rendered. */
  index: number;
}

/**
 * `j`／`k` move focus down and up the article titles of a list, the same
 * letters 我的閱讀 and the reader use; Enter then opens the focused one as any
 * link would. Put on the element that holds the list's `ob-list-row`s.
 *
 * Focus is the selection: it is already shown, read out and scrolled into
 * view by the browser, and it leaves Tab and the row buttons as they were.
 *
 * A page can also name row keys (`[listKeys]="['m', 'f']"`): pressed while a
 * row title has focus, they come out as `(listKey)` with that row's index, so
 * the page acts on the same row the reader is looking at.
 */
@Directive({
  selector: '[appListKeys]',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class ListKeys {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private document = inject(DOCUMENT);

  readonly listKeys = input<readonly string[]>([]);
  readonly listKey = output<ListKey>();

  onKeydown(event: KeyboardEvent): void {
    const rowKey = this.listKeys().includes(event.key);
    if (event.key !== 'j' && event.key !== 'k' && !rowKey) return;
    if (ignoreShortcut(event, this.document)) return;
    const links = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('a[rowTitle]'));
    if (links.length === 0) return;
    const current = links.indexOf(this.document.activeElement as HTMLElement);
    if (rowKey) {
      // Only for a row the reader has chosen; otherwise the key is not ours.
      if (current < 0) return;
      event.preventDefault();
      this.listKey.emit({ key: event.key, index: current });
      return;
    }
    const step = event.key === 'j' ? 1 : -1;
    // Nothing chosen yet: either key starts at the top.
    const next = current < 0 ? 0 : Math.min(Math.max(current + step, 0), links.length - 1);
    event.preventDefault();
    links[next].focus();
  }
}
