/** Browser tab and history title for a page about one item. Third-party
 * titles are plain text here (document.title never parses markup); an empty
 * one falls back to the page kind. */
export const SITE_TITLE = '漂流閱讀 Driftread';

export function pageTitle(name: string | null | undefined, fallback: string): string {
  const text = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `${text || fallback} — ${SITE_TITLE}`;
}
