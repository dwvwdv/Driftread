import { decodeEntities } from './html';

/**
 * A search snippet split into plain text and matched terms.
 *
 * PostgreSQL's ts_headline wraps each match in `<b>…</b>` (its default
 * StartSel/StopSel) around text that was already HTML-stripped server-side.
 * The snippet used to go through stripHtml, which removed the markers and
 * with them every visible sign of why a result matched. This keeps the
 * matches as data so the template can wrap them in <mark> by interpolation,
 * never [innerHTML]. Any other tag-like leftover is dropped and entities are
 * decoded, as stripHtml did. Whitespace runs
 * collapse to one space but are kept at segment edges, so "foo <b>bar</b> baz"
 * doesn't run together.
 */
export interface SnippetSegment {
  text: string;
  hit: boolean;
}

const HIT_RE = /<b>([\s\S]*?)<\/b>/gi;
const TAG_RE = /<\/?[a-zA-Z][^>]*>/g;

function clean(text: string): string {
  const collapsed = text.replace(TAG_RE, '').replace(/\s+/g, ' ');
  // The HTML parser behind decodeEntities drops leading whitespace, which is
  // exactly the space between a match and the next word; keep the edges.
  const lead = collapsed.startsWith(' ') ? ' ' : '';
  const trail = collapsed.length > 1 && collapsed.endsWith(' ') ? ' ' : '';
  const core = collapsed.trim();
  return core ? lead + decodeEntities(core) + trail : collapsed;
}

export function highlightSegments(snippet: string | null | undefined): SnippetSegment[] {
  if (!snippet) return [];
  const segments: SnippetSegment[] = [];
  let last = 0;
  for (const match of snippet.matchAll(HIT_RE)) {
    const before = clean(snippet.slice(last, match.index));
    if (before) segments.push({ text: before, hit: false });
    const hit = clean(match[1]);
    if (hit) segments.push({ text: hit, hit: true });
    last = (match.index ?? 0) + match[0].length;
  }
  const rest = clean(snippet.slice(last));
  if (rest) segments.push({ text: rest, hit: false });
  // Trim only the outer edges of the whole snippet.
  if (segments.length) {
    segments[0] = { ...segments[0], text: segments[0].text.replace(/^\s+/, '') };
    const end = segments.length - 1;
    segments[end] = { ...segments[end], text: segments[end].text.replace(/\s+$/, '') };
  }
  return segments.filter((s) => s.text.length > 0);
}

/**
 * The words a search asked for, as the reader typed them: quoted phrases
 * whole, bare words one by one, leaving out `-excluded` ones and the `or`
 * keyword (the syntax the search box explains). Used to mark titles, which
 * the server returns plain.
 */
export function queryTerms(query: string): string[] {
  const terms: string[] = [];
  for (const match of query.matchAll(/(-?)"([^"]*)"|(\S+)/g)) {
    if (match[2] !== undefined) {
      if (!match[1] && match[2].trim()) terms.push(match[2].trim());
      continue;
    }
    const word = match[3].replace(/"/g, '');
    if (!word || word.startsWith('-') || word.toLowerCase() === 'or') continue;
    terms.push(word);
  }
  return terms;
}

/**
 * `text` split around case-insensitive occurrences of any of `terms`, longest
 * first so a phrase wins over a word inside it. Plain substring matching: an
 * English stem the server matched (run → running) may go unmarked, which only
 * means less highlighting, never a wrong one. Nothing matched: one plain
 * segment.
 */
export function markTerms(text: string, terms: readonly string[]): SnippetSegment[] {
  const wanted = [...new Set(terms.map((t) => t.toLowerCase()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!text || wanted.length === 0) return text ? [{ text, hit: false }] : [];
  const lower = text.toLowerCase();
  const segments: SnippetSegment[] = [];
  let plainFrom = 0;
  let i = 0;
  while (i < text.length) {
    const term = wanted.find((t) => lower.startsWith(t, i));
    if (!term) {
      i++;
      continue;
    }
    if (i > plainFrom) segments.push({ text: text.slice(plainFrom, i), hit: false });
    segments.push({ text: text.slice(i, i + term.length), hit: true });
    i += term.length;
    plainFrom = i;
  }
  if (plainFrom < text.length) segments.push({ text: text.slice(plainFrom), hit: false });
  return segments;
}
