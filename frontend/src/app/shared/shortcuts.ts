/**
 * Whether a document-level keydown should be left alone by a page's
 * single-letter shortcuts.
 *
 * Skipped: an event another handler already took, any modifier (browser and
 * OS shortcuts stay intact), typing in a field, and a modal dialog being open
 * (the confirm dialog owns the keyboard then).
 *
 * A modal is recognised by its CDK backdrop, not by any overlay pane: the toast
 * host is a backdrop-less overlay that is created on the first toast and kept
 * for the rest of the session, so testing for a pane turned every shortcut off
 * after the first 「已加入稍後讀」.
 */
export function ignoreShortcut(event: KeyboardEvent, doc: Document): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return true;
  if (isTypingTarget(event.target)) return true;
  return doc.querySelector('.cdk-overlay-backdrop') !== null;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}
