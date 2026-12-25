/**
 * Reading a line of someone's notes: its words, apart from the list marks in front of them.
 *
 * "Send to Focus" makes a title of the words, a pasted list becomes mini tasks, and the checkboxes
 * in a task's own note are read the same way, so a line means one thing wherever it is met.
 */

/**
 * A list bullet or number, an optional checkbox, or heading marks, at the start of a line. The
 * group is the character in the checkbox. A bullet or checkbox with nothing after it is a mark too.
 */
const LINE_MARKER = /^\s*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])(?:\s+|$)(?:\[(.)\](?:\s+|$))?)/u;

/** A line taken apart into its marks and its words. */
export interface LineParts {
  /** Everything in front of the words as it was written, indentation and spaces too; empty when there are no marks. */
  marker: string;
  /**
   * Whether the checkbox is ticked; null when the line has none. Any character but a space ticks
   * it, because themes use marks of their own, such as `[-]`.
   */
  ticked: boolean | null;
  /** The words, with no space around them; empty for a line that says nothing. */
  words: string;
}

export function lineParts(line: string): LineParts {
  const [marker = '', mark] = LINE_MARKER.exec(line) ?? [];
  return {
    marker,
    ticked: mark === undefined ? null : mark.trim() !== '',
    words: line.slice(marker.length).trim(),
  };
}

/**
 * The title for a task made from selected text: its first line that says
 * something, without the list marker, checkbox or heading marks. Null when the
 * text is blank.
 */
export function titleFromText(text: string): string | null {
  for (const line of text.split('\n')) {
    const { words } = lineParts(line);
    if (words !== '') return words;
  }
  return null;
}
