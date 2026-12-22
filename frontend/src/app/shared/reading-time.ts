import { stripHtml } from './html';

/**
 * Rough reading time for an article body, in whole minutes (at least 1).
 *
 * CJK text is counted per character and everything else per word, because a
 * Chinese article has no spaces to split on and a word count would read a
 * whole paragraph as one word. Rates are the usual rough figures: about 400
 * CJK characters or 220 words a minute. `null` when there is no text.
 */
const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/g;
const CJK_PER_MINUTE = 400;
const WORDS_PER_MINUTE = 220;

export function readingMinutes(html: string | null | undefined): number | null {
  const text = stripHtml(html);
  if (!text) return null;
  const cjk = text.match(CJK_RE)?.length ?? 0;
  const words = text.replace(CJK_RE, ' ').split(/\s+/).filter((w) => /\w/.test(w)).length;
  const minutes = cjk / CJK_PER_MINUTE + words / WORDS_PER_MINUTE;
  if (minutes === 0) return null;
  return Math.max(1, Math.round(minutes));
}
