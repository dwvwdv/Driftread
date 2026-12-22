import { Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';

/**
 * Post-processing for a sanitized article body rendered with [innerHTML].
 *
 * - Images and embeds load lazily and decode off the main thread: a long
 *   article could otherwise pull every image on the page at once.
 * - Absolute http(s) links open in a new tab without an opener, so following
 *   a link in the article doesn't navigate the reader away and lose their
 *   place. In-page anchors (`#note-1`) and relative links are left alone.
 *
 * Only attributes are set; nothing is parsed or inserted, so the sanitizer's
 * output stays the only markup on the page. Bind the same value given to
 * [innerHTML] to `obContentLinks` so this re-runs whenever the body changes.
 */
@Directive({ selector: '[obContentLinks]' })
export class ObContentLinks {
  readonly obContentLinks = input<string | null | undefined>();
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      this.obContentLinks();
      decorate(this.host.nativeElement);
    });
  }
}

export function decorate(root: HTMLElement): void {
  for (const media of Array.from(root.querySelectorAll<HTMLImageElement | HTMLIFrameElement>('img, iframe'))) {
    media.setAttribute('loading', 'lazy');
    if (media instanceof HTMLImageElement) media.setAttribute('decoding', 'async');
  }
  for (const link of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    const href = link.getAttribute('href') ?? '';
    if (!/^https?:\/\//i.test(href)) continue;
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  }
}
