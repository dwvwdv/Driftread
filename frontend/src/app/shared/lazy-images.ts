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
  return promoteIn(doc) ? doc.body.innerHTML : html;
}

function promoteIn(doc: Document): boolean {
  let changed = false;
  for (const img of Array.from(doc.querySelectorAll('img'))) {
    const real = LAZY_ATTRIBUTES.map((a) => img.getAttribute(a)?.trim()).find((v) => !!v && !v.startsWith('data:'));
    const src = img.getAttribute('src')?.trim() ?? '';
    if (real && (!src || PLACEHOLDER_SRC.test(src))) {
      img.setAttribute('src', real);
      changed = true;
    }
  }
  return changed;
}

/**
 * Embedded players (<iframe>, usually a YouTube or Vimeo video) are removed
 * by Angular's sanitizer without a trace, so an article built around a video
 * read as if something were missing. Each one with an http(s) address becomes
 * a plain link to it, labelled with its host; anything else is dropped as
 * before. Relative addresses are left for ObContentLinks to resolve.
 */
function linkEmbedsIn(doc: Document): boolean {
  const frames = Array.from(doc.querySelectorAll('iframe'));
  for (const frame of frames) {
    const src = frame.getAttribute('src')?.trim() ?? '';
    let host = '';
    try {
      const url = new URL(src.startsWith('//') ? `https:${src}` : src);
      host = url.protocol === 'http:' || url.protocol === 'https:' ? url.hostname : '';
    } catch {
      host = '';
    }
    if (!host) {
      frame.remove();
      continue;
    }
    const p = doc.createElement('p');
    p.className = 'embed-link';
    const a = doc.createElement('a');
    a.setAttribute('href', src.startsWith('//') ? `https:${src}` : src);
    a.textContent = `嵌入內容：${host.replace(/^www\./, '')}`;
    p.appendChild(a);
    frame.replaceWith(p);
  }
  return frames.length > 0;
}

/** Everything the reader does to a stored body before [innerHTML]. */
export function prepareArticleBody(html: string | null | undefined): string {
  if (!html) return '';
  const lazy = /<img/i.test(html) && LAZY_ATTRIBUTES.some((a) => html.includes(a));
  const embeds = /<iframe/i.test(html);
  if (!lazy && !embeds) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const changed = [lazy && promoteIn(doc), embeds && linkEmbedsIn(doc)].some(Boolean);
  return changed ? doc.body.innerHTML : html;
}

/** `prepareArticleBody` as a pure pipe, for the reader's [innerHTML]. */
@Pipe({ name: 'articleBody' })
export class ArticleBodyPipe implements PipeTransform {
  transform(html: string | null | undefined): string {
    return prepareArticleBody(html);
  }
}
