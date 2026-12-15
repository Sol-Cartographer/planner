/**
 * A task as a Markdown note: YAML frontmatter for the fields, body for "where do I pick this up?".
 *
 * Writing is exact; reading is forgiving. People edit their notes by hand, and
 * a planner that drops a task over a typo would teach its user not to trust it.
 */

import { parseDay } from '../core/dates.ts';
import { DEFAULT_STEP, cleanMinutes, cleanRating } from '../core/tasks.ts';
import type { Day, Task } from '../core/types.ts';

export interface TaskNote {
  frontmatter: Record<string, unknown>;
  body: string;
}

const MAX_ID_LENGTH = 80;
const FALLBACK_ID = 'Task';
const FIRST_DUPLICATE_NUMBER = 2;
const ISO_DATE_LENGTH = 'YYYY-MM-DD'.length;

/** Characters that a file system or an Obsidian link cannot carry: \ / : * ? " < > | # ^ [ ] */
const UNSAFE_IN_NOTE_NAMES = /[\\/:*?"<>|#^[\]]/g;
const WHITESPACE_RUN = /\s+/g;
/** Obsidian does not show files whose name starts with a dot. */
const LEADING_DOTS = /^\.+/;

/**
 * The note for a task.
 * The keys are plain words in a fixed order, and every key is always present,
 * so each note doubles as a template for editing by hand.
 */
export function taskToNote(task: Task): TaskNote {
  return {
    frontmatter: {
      title: task.title,
      why: task.why,
      step: task.step,
      minutes: task.minutes,
      due: task.due,
      'review-on': task.reviewOn,
      'waiting-on': task.waitingOn,
      created: task.created,
      done: task.done,
      deferrals: task.deferrals,
      'last-deferred': task.lastDeferred,
      dread: task.flaggedDread,
      expected: task.expected,
      felt: task.felt,
      starts: task.starts,
      'last-started': task.lastStarted,
      source: task.source === null ? null : `[[${task.source}]]`,
    },
    body: task.pickUp,
  };
}

/** Trimmed text, or null for anything that is not text or is blank. */
function readText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * A day, from text or from a `Date`.
 * A YAML parser may turn an unquoted `2026-12-22` into a `Date` at midnight
 * UTC, so the day as written is the UTC date; reading it in local time would
 * move it a day back anywhere west of Greenwich.
 */
function readDay(value: unknown): Day | null {
  if (typeof value === 'string') return parseDay(value);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return parseDay(value.toISOString().slice(0, ISO_DATE_LENGTH));
  }
  return null;
}

/**
 * The note a task came from. It is written as a wiki link so Obsidian shows it
 * as one; reading takes the path out of `[[path]]` or `[[path|label]]`, and
 * accepts a bare path too.
 */
function readSource(value: unknown): string | null {
  const text = readText(value);
  if (text === null) return null;
  const path = text.replace(/^\[\[/, '').replace(/\]\]$/, '').split('|')[0]?.trim() ?? '';
  return path === '' ? null : path;
}

/** A whole count of zero or more; anything else counts as zero. */
function readCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/**
 * The task in a note.
 * Tolerant on purpose: a field that is missing or of the wrong type takes its
 * default and the rest of the note is still read. The title falls back to the
 * note's name, the creation day to today, and the estimate and first step to
 * the same defaults a new task gets.
 */
export function noteToTask(
  id: string,
  frontmatter: Record<string, unknown> | null,
  body: string,
  today: Day,
): Task {
  const fields = frontmatter ?? {};
  return {
    id,
    title: readText(fields['title']) ?? id,
    why: readText(fields['why']) ?? '',
    step: readText(fields['step']) ?? DEFAULT_STEP,
    minutes: cleanMinutes(fields['minutes']),
    due: readDay(fields['due']),
    reviewOn: readDay(fields['review-on']),
    waitingOn: readText(fields['waiting-on']),
    created: readDay(fields['created']) ?? today,
    done: readDay(fields['done']),
    deferrals: readCount(fields['deferrals']),
    lastDeferred: readDay(fields['last-deferred']),
    flaggedDread: fields['dread'] === true,
    expected: cleanRating(fields['expected']),
    felt: cleanRating(fields['felt']),
    starts: readCount(fields['starts']),
    lastStarted: readDay(fields['last-started']),
    pickUp: body.trim(),
    source: readSource(fields['source']),
  };
}

/** The title with everything removed that a note name cannot hold, at most `MAX_ID_LENGTH` characters. */
function noteSafeName(title: string): string {
  const cleaned = title
    .replace(UNSAFE_IN_NOTE_NAMES, '')
    .replace(WHITESPACE_RUN, ' ')
    .trim()
    .replace(LEADING_DOTS, '')
    .trim();
  const capped = Array.from(cleaned).slice(0, MAX_ID_LENGTH).join('').trim();
  return capped === '' ? FALLBACK_ID : capped;
}

/**
 * A note name for a new task: the title made safe for a file, and unique.
 * When the name is taken a number is added (" 2", " 3", ...) so that a second
 * task with the same title can never overwrite the first. Names are compared
 * without regard to case, because the file systems of macOS and Windows treat
 * "Call Sam" and "call sam" as the same file.
 */
export function noteIdForTitle(title: string, takenIds: ReadonlySet<string>): string {
  const taken = new Set(Array.from(takenIds, (id) => id.toLowerCase()));
  const base = noteSafeName(title);

  let candidate = base;
  for (let number = FIRST_DUPLICATE_NUMBER; taken.has(candidate.toLowerCase()); number += 1) {
    candidate = `${base} ${number}`;
  }
  return candidate;
}
