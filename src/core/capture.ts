/**
 * Turning a line of someone's notes into a task title, for "Send to Focus".
 */

/** A list bullet or number, an optional checkbox, or heading marks, at the start of a line. */
const LINE_MARKER = /^\s*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)/;

/**
 * The title for a task made from selected text: its first line that says
 * something, without the list marker, checkbox or heading marks. Null when the
 * text is blank.
 */
export function titleFromText(text: string): string | null {
  for (const line of text.split('\n')) {
    const title = line.replace(LINE_MARKER, '').trim();
    if (title !== '') return title;
  }
  return null;
}
