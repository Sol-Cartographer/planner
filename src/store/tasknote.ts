/**
 * A task as a Markdown note: its fields as properties, and its mini tasks in the body (`taskbody.ts`).
 *
 * Writing is exact; reading is forgiving. People edit their notes by hand, and
 * a planner that drops a task over a typo would teach its user not to trust it.
 */

import { howOften } from '../core/comingback.ts';
import { DEFAULT_STEP, cleanMinutes, cleanRating, cleanTimer } from '../core/tasks.ts';
import type { Day, Task } from '../core/types.ts';
import { readCount, readDay, readMoment, readNumber, readText } from './fieldvalues.ts';
import { lineBreakOf, readNote, withBody, withFields } from './frontmatter.ts';
import type { Fields } from './frontmatter.ts';
import { readBody, writeBody } from './taskbody.ts';

const MAX_ID_LENGTH = 80;
const FALLBACK_ID = 'Task';
const FIRST_DUPLICATE_NUMBER = 2;

/** The length Focus used to write into the note of a task nobody had given one. */
const OLD_GUESSED_MINUTES = 25;

/** Characters that a file system or an Obsidian link cannot carry: \ / : * ? " < > | # ^ [ ] */
const UNSAFE_IN_NOTE_NAMES = /[\\/:*?"<>|#^[\]]/g;
const WHITESPACE_RUN = /\s+/g;
/** Obsidian does not show files whose name starts with a dot. */
const LEADING_DOTS = /^\.+/;

/**
 * The properties of a task's note. The keys are plain words in a fixed order, and every key is always
 * present, so each note doubles as a template for editing by hand.
 */
export function fieldsOf(task: Task): Fields {
  return {
    title: task.title,
    why: task.why === '' ? null : task.why,
    step: task.step,
    'pick-up': task.pickUp === '' ? null : task.pickUp,
    minutes: task.minutes,
    urgency: task.urgency,
    due: task.due,
    'comes-back': task.comesBack,
    timer: task.timer,
    'review-on': task.reviewOn,
    'waiting-on': task.waitingOn,
    created: task.created,
    done: task.done,
    'last-done': task.lastDone,
    deferrals: task.deferrals,
    'last-deferred': task.lastDeferred,
    dread: task.flaggedDread,
    expected: task.expected,
    felt: task.felt,
    starts: task.starts,
    'last-started': task.lastStarted,
    source: task.source === null ? null : `[[${task.source}]]`,
  };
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

/** Every note written since tasks could be rated has an `urgency` key, so without one the old default was Focus's own guess. */
function hasGuessedMinutes(fields: Fields): boolean {
  return !('urgency' in fields) && fields['minutes'] === OLD_GUESSED_MINUTES;
}

/** Until 0.6.0 the line from the win screen was the body of the note, so without its key a body of one line is taken for it. */
function readPickUp(fields: Fields, bodyText: string): string {
  if ('pick-up' in fields) return readText(fields['pick-up']) ?? '';
  return bodyText.includes('\n') ? '' : bodyText;
}

/**
 * The task in a note.
 * Tolerant on purpose: a field that is missing or of the wrong type takes its
 * default and the rest of the note is still read. The title falls back to the
 * note's name, the creation day to today, and the first step to the default
 * one. A length or a rating that is not there stays open: nobody has said.
 */
export function noteToTask(id: string, fields: Fields, body: string, today: Day): Task {
  const { text, miniTasks } = readBody(body);
  return {
    id,
    title: readText(fields['title']) ?? id,
    why: readText(fields['why']) ?? '',
    step: readText(fields['step']) ?? DEFAULT_STEP,
    minutes: hasGuessedMinutes(fields) ? null : cleanMinutes(readNumber(fields['minutes'])),
    urgency: cleanRating(readNumber(fields['urgency'])),
    miniTasks,
    due: readDay(fields['due']),
    comesBack: howOften(readText(fields['comes-back']) ?? ''),
    timer: cleanTimer(readNumber(fields['timer'])),
    reviewOn: readDay(fields['review-on']),
    waitingOn: readText(fields['waiting-on']),
    created: readDay(fields['created']) ?? today,
    done: readDay(fields['done']),
    lastDone: readMoment(fields['last-done']),
    deferrals: readCount(fields['deferrals']),
    lastDeferred: readDay(fields['last-deferred']),
    flaggedDread: fields['dread'] === true,
    expected: cleanRating(readNumber(fields['expected'])),
    felt: cleanRating(readNumber(fields['felt'])),
    starts: readCount(fields['starts']),
    lastStarted: readDay(fields['last-started']),
    pickUp: readPickUp(fields, text),
    source: readSource(fields['source']),
  };
}

/** The task in the text of its note. */
export function readTask(id: string, text: string, today: Day): Task {
  const { fields, body } = readNote(text);
  return noteToTask(id, fields, body, today);
}

/** A first body, under a blank line as in every new note: right behind the closing `---` it could undo the properties. */
function framed(body: string, lineBreak: string): string {
  return body === '' ? '' : `\n${body}\n`.replaceAll('\n', lineBreak);
}

/** The text of a new note for this task, with these words above its mini tasks. */
export function newNote(task: Task, words = ''): string {
  const body = [words, writeBody('', task.miniTasks)].filter((part) => part !== '').join('\n\n');
  return withFields(framed(body, '\n'), fieldsOf(task));
}

/**
 * The note after a change to its task. Only what the change made different is written, so a value
 * Focus cannot read stays as it was typed. The keys that are missing are added at the same time.
 */
export function withTaskChanged(text: string, id: string, today: Day, change: (task: Task) => Task): string {
  const { fields, body } = readNote(text);
  const before = noteToTask(id, fields, body, today);
  const after = change({ ...before });
  const written = writeBody(body, after.miniTasks);
  const newBody = body === '' ? framed(written, lineBreakOf(text)) : written;
  const was = fieldsOf(before);
  const now = Object.entries(fieldsOf(after));
  if (newBody === body && now.every(([key, value]) => value === was[key])) return text;

  // Beside the new `urgency` key a guessed length would pass for the person's own, so it goes now.
  const isStale = (key: string) => key === 'minutes' && hasGuessedMinutes(fields);
  // A line that is read from the body would stand in the note twice.
  const isMissing = (key: string) => !(key in fields) && (key !== 'pick-up' || was[key] === null);
  const wanted = now.filter(([key, value]) => value !== was[key] || isMissing(key) || isStale(key));
  return withFields(withBody(text, newBody), Object.fromEntries(wanted));
}

/** The title with everything removed that a note name cannot hold, at most `MAX_ID_LENGTH` characters. */
function noteSafeName(title: string): string {
  const cleaned = title
    // Obsidian writes accents this way in file names, and an id has to be the name its note gets.
    .normalize('NFC')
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
