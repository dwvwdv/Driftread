import { Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';

/**
 * Post-processing for a sanitized article body rendered with [innerHTML].
 *
 * - Images and embeds load lazily and decode off the main thread: a long
 *   article could otherwise pull every image on the page at once.
 * - Relative image, media and link addresses ("/images/a.png") are resolved
 *   against the article's own address (`obContentBase`). The feed wrote them
 *   for its own site; left as they were, they pointed at Driftread and every
 *   such image was broken.
 * - Absolute http(s) links open in a new tab without an opener, so following
 *   a link in the article doesn't navigate the reader away and lose their
 *   place. In-page anchors (`#note-1`) are left alone.
 *
 * Only attributes are set; nothing is parsed or inserted, so the sanitizer's
 * output stays the only markup on the page. Bind the same value given to
 * [innerHTML] to `obContentLinks` so this re-runs whenever the body changes.
 */
@Directive({ selector: '[obContentLinks]' })
export class ObContentLinks {
  readonly obContentLinks = input<string | null | undefined>();
  /** The article's original address, for resolving relative ones. */
  readonly obContentBase = input<string | null | undefined>();
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      this.obContentLinks();
      decorate(this.host.nativeElement, this.obContentBase());
    });
  }
}

const URL_ATTRIBUTES: readonly [string, string][] = [
  ['img', 'src'],
  ['iframe', 'src'],
  ['source', 'src'],
  ['video', 'src'],
  ['audio', 'src'],
  ['video', 'poster'],
  ['a', 'href'],
];

/** `value` resolved against an http(s) `base` when it is relative; null to leave it. */
function resolveRelative(value: string, base: URL): string | null {
  const trimmed = value.trim();
  // Absolute (any scheme), in-page anchors and empty values stay as they are.
  if (!trimmed || trimmed.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
  try {
    const resolved = new URL(trimmed, base);
    return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : null;
  } catch {
    return null;
  }
}

export function decorate(root: HTMLElement, base?: string | null): void {
  let baseUrl: URL | null = null;
  try {
    baseUrl = base ? new URL(base) : null;
  } catch {
    baseUrl = null;
  }
  if (baseUrl && baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') baseUrl = null;
  if (baseUrl) {
    for (const [tag, attribute] of URL_ATTRIBUTES) {
      for (const el of Array.from(root.querySelectorAll(`${tag}[${attribute}]`))) {
        const resolved = resolveRelative(el.getAttribute(attribute) ?? '', baseUrl);
        if (resolved) el.setAttribute(attribute, resolved);
      }
    }
    // A browser that understands srcset loads from it instead of src, so a
    // relative candidate there kept the image broken even with src fixed.
    for (const el of Array.from(root.querySelectorAll('img[srcset], source[srcset]'))) {
      const srcset = el.getAttribute('srcset') ?? '';
      const fixed = srcset
        .split(',')
        .map((candidate) => {
          const [address, ...descriptor] = candidate.trim().split(/\s+/);
          const resolved = address ? resolveRelative(address, baseUrl) : null;
          return resolved ? [resolved, ...descriptor].join(' ') : candidate.trim();
        })
        .join(', ');
      if (fixed !== srcset) el.setAttribute('srcset', fixed);
    }
  }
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
