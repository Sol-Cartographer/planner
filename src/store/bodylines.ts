/**
 * The body of a task note line by line: which lines are mini tasks, which are remarks written under
 * one, and which are free text.
 */

import { lineParts } from '../core/capture.ts';
import { cleanWords } from '../core/minitasks.ts';
import type { MiniTask } from '../core/types.ts';

/** A line, and the line break after it, which goes wherever the line goes. */
export interface Line {
  text: string;
  end: string;
}

/** A mini task as it stands in the note. */
export interface Box extends MiniTask {
  remarks: string[];
  /** Its place among the lines. */
  at: number;
  /** The places of its remarks. */
  under: number[];
  /** Its indentation, bullet and brackets, up to the words. */
  marker: string;
}

/** A tab, as wide as Obsidian draws it. */
const TAB_IN_SPACES = '    ';

/** A code block: a fence, lines that are as far in as it is or blank, and the same fence again. */
const CODE_BLOCK = /^([ \t]*)(`{3,}|~{3,})[^`\n]*\n(?:\1[^\n]*\n|(?!\1)[ \t]*\n)*?\1\2[ \t]*$/gm;

export function linesOf(text: string): Line[] {
  const ends = text.match(/\r?\n/g) ?? [];
  return text.split(/\r?\n/).map((line, at) => ({ text: line, end: ends[at] ?? '' }));
}

/** The lines as one text. This line break is for those that are new, or were the last until now. */
export function joined(lines: readonly Line[], lineBreak: string): string {
  return lines.map(({ text, end }, at) => (at === lines.length - 1 ? text : text + (end || lineBreak))).join('');
}

export function isBlank(line: string): boolean {
  return line.trim() === '';
}

export function indentation(line: string): number {
  return line.replaceAll('\t', TAB_IN_SPACES).search(/\S/);
}

/** The places of the lines in code blocks, where a checkbox is only code. */
function placesInCode(lines: readonly Line[]): Set<number> {
  const places = new Set<number>();
  const text = lines.map((line) => line.text).join('\n');
  for (const { 0: block, index } of text.matchAll(CODE_BLOCK)) {
    const first = text.slice(0, index).split('\n').length - 1;
    for (const at of block.split('\n').keys()) places.add(first + at);
  }
  return places;
}

/**
 * The mini tasks on these lines. A line is a remark on the nearest one above it that it is indented
 * further than, as long as every line between the two is as well. So what follows a nested mini task
 * can still be a remark on the one around it.
 */
export function boxesIn(lines: readonly Line[]): Box[] {
  const code = placesInCode(lines);
  const boxes: Box[] = [];
  let around: Box[] = [];
  let blanks: number[] = [];
  for (const [at, { text }] of lines.entries()) {
    if (isBlank(text)) {
      blanks.push(at);
      continue;
    }
    around = around.filter(({ marker }) => indentation(marker) < indentation(text));
    const { marker, ticked, words } = lineParts(text);
    if (ticked === null || words === '' || code.has(at)) {
      around.at(-1)?.under.push(...blanks, at);
    } else {
      const box = { text: cleanWords(words), done: ticked, remarks: [], at, under: [], marker };
      boxes.push(box);
      around.push(box);
    }
    blanks = [];
  }
  return boxes.map((box) => ({ ...box, remarks: box.under.map((at) => lines[at]?.text ?? '') }));
}

export function placesTakenBy(boxes: readonly Box[]): Set<number> {
  return new Set(boxes.flatMap(({ at, under }) => [at, ...under]));
}

/** The lines without the ones taken out (null), and with the blank lines left behind there closed up to one. */
export function closedUp(lines: ReadonlyArray<Line | null>): Line[] {
  const kept: Line[] = [];
  let blanks: Line[] = [];
  let tookOut = false;
  for (const line of lines) {
    if (line === null) {
      tookOut = true;
    } else if (isBlank(line.text)) {
      blanks.push(line);
    } else {
      kept.push(...(tookOut ? blanks.slice(0, 1) : blanks), line);
      blanks = [];
      tookOut = false;
    }
  }
  // The last blank is what comes after the final line break, so that is the one to keep.
  return [...kept, ...(tookOut ? blanks.slice(-1) : blanks)];
}

/** What the lines say besides these mini tasks and their remarks. */
export function freeLines(lines: readonly Line[], boxes: readonly Box[]): Line[] {
  const taken = placesTakenBy(boxes);
  return closedUp(lines.map((line, at) => (taken.has(at) ? null : line)));
}

export function freeText(lines: readonly Line[], boxes: readonly Box[]): string {
  return freeLines(lines, boxes).map(({ text }) => text).join('\n').trim();
}
