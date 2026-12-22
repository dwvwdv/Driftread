import { Pipe, PipeTransform } from '@angular/core';

/** Attributes lazy-loading scripts keep the real image address in. */
const LAZY_ATTRIBUTES = ['data-src', 'data-original', 'data-lazy-src', 'data-actualsrc'] as const;
/** A src that only stands in until a script swaps the real one in. */
const PLACEHOLDER_SRC = /^data:|placeholder|blank|spacer|loading|lazy|pixel|grey\.gif|1x1/i;

/**
 * Article bodies saved from sites that lazy-load images keep the real address
 * in `data-src` (or a sibling attribute) and put a placeholder — or nothing —
 * in `src`. Without the site's script the image never appears, and Angular's
 * sanitizer drops `data-*` attributes anyway, so the address is lost. This
 * moves it into `src` before the body is bound with [innerHTML]; the
 * sanitizer then checks it like any other URL.
 *
 * The body is parsed into an inert document (DOMParser runs no scripts and
 * loads nothing), and only when it mentions both an <img and a lazy
 * attribute, so ordinary bodies pass through untouched.
 */
export function promoteLazyImages(html: string | null | undefined): string {
  if (!html || !/<img/i.test(html) || !LAZY_ATTRIBUTES.some((a) => html.includes(a))) return html ?? '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let changed = false;
  for (const img of Array.from(doc.querySelectorAll('img'))) {
    const real = LAZY_ATTRIBUTES.map((a) => img.getAttribute(a)?.trim()).find((v) => !!v && !v.startsWith('data:'));
    const src = img.getAttribute('src')?.trim() ?? '';
    if (real && (!src || PLACEHOLDER_SRC.test(src))) {
      img.setAttribute('src', real);
      changed = true;
    }
  }
  return changed ? doc.body.innerHTML : html;
}

@Pipe({ name: 'lazyImages' })
export class LazyImagesPipe implements PipeTransform {
  transform(html: string | null | undefined): string {
    return promoteLazyImages(html);
  }
}
