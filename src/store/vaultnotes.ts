import { parseDay } from '../core/dates.ts';
import { minuteOfDay } from '../core/alerts.ts';
import { MINUTES_PER_DAY, endMinute, timeOf } from '../core/dayplan.ts';
import { cleanMinutes } from '../core/tasks.ts';
import type { SavedTimer, TimerKind } from '../core/timer.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Day, Energy, Progress, Reward } from '../core/types.ts';
import { readCount, readDay, readNumber, readText } from './fieldvalues.ts';
import type { Fields } from './frontmatter.ts';

/**
 * The plain-text formats Focus keeps in the vault besides task notes.
 *
 * Each is something a person can read and edit in Obsidian, and each is a
 * list of lines so that an Apple Shortcut can add to it by appending one line.
 * These functions are pure; `NoteStore` does the file work.
 */

const BULLET = /^\s*[-*]\s+(.*\S)\s*$/;
/** A day, a time, the end when it is given, and the space after them: `2026-12-15 09:30-10:15 `. The dash may be a long one, with spaces around it. */
export const CLOCK = /(\d{4}-\d{1,2}-\d{1,2})\s+(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?\s+/;
/** The same and then words: `2026-12-15 09:30-10:15 Team call`. */
const TIMED = new RegExp(`^${CLOCK.source}(.+)$`);
/** How a line says that something lasts until the day is over. It is only ever an end: no time of day is written so. */
const END_OF_DAY = timeOf(MINUTES_PER_DAY);
const ENERGIES: readonly Energy[] = ['low', 'normal', 'strong'];
const TIMER_KINDS: readonly TimerKind[] = ['start', 'keep-going'];

/** The thoughts in the tray note: every bullet line, in order. */
export function parseTray(text: string): string[] {
  return text.split('\n').flatMap((line) => {
    const match = BULLET.exec(line);
    return match?.[1] ? [match[1]] : [];
  });
}

/** The text without the first line that is the one meant, and otherwise exactly as it was. */
function withoutFirstLine(text: string, isMeant: (line: string) => boolean): string {
  const lines = text.split('\n');
  const index = lines.findIndex(isMeant);
  if (index === -1) return text;
  lines.splice(index, 1);
  return lines.join('\n');
}

export function removeTrayLine(text: string, thought: string): string {
  return withoutFirstLine(text, (line) => BULLET.exec(line)?.[1] === thought);
}

export function withLinesAtEnd(text: string, added: readonly string[]): string {
  if (added.length === 0) return text;
  const before = text === '' || text.endsWith('\n') ? text : `${text}\n`;
  return `${before}${added.join('\n')}\n`;
}

/** What a line of the appointments note or the plan note says. */
interface TimedLine {
  day: Day;
  time: string;
  minutes: number | null;
  words: string;
}

/** How long from `start` to a written end; null when there is no end, or none after the start. */
function minutesUntil(end: string | undefined, start: number): number | null {
  const until = end === END_OF_DAY ? MINUTES_PER_DAY : minuteOfDay(end ?? '');
  return until !== null && until > start ? until - start : null;
}

/** Reads a bullet that has a day and a time. A line in any other shape is null, so both notes can also hold headings and remarks. */
export function readTimedLine(line: string): TimedLine | null {
  const [, date = '', time = '', end, words = ''] = TIMED.exec(BULLET.exec(line)?.[1] ?? '') ?? [];
  const day = parseDay(date);
  const start = minuteOfDay(time);
  if (day === null || start === null) return null;
  return { day, time: timeOf(start), minutes: minutesUntil(end, start), words };
}

/** `09:30-10:15`, or only `09:30` when nobody has said how long it lasts. */
export function clockText(entry: { time: string; minutes: number | null }): string {
  return entry.minutes === null ? entry.time : `${entry.time}-${timeOf(endMinute(entry))}`;
}

/** What falls on these days, both included. Days are written so that they sort as text. */
export function between<Entry extends { day: Day }>(entries: readonly Entry[], from: Day, to: Day): Entry[] {
  return entries.filter(({ day }) => day >= from && day <= to);
}

/** Appointments are bullets written `- 2026-12-15 09:30 Team call`, or `- 2026-12-15 09:30-10:15 Team call`. */
function readAppointment(line: string): Appointment | null {
  const timed = readTimedLine(line);
  return timed === null ? null : { day: timed.day, time: timed.time, title: timed.words, minutes: timed.minutes };
}

/** The appointments on these days, both included, in the order they are written. */
export function parseAppointments(text: string, from: Day, to: Day): Appointment[] {
  return between(text.split('\n').flatMap((line) => readAppointment(line) ?? []), from, to);
}

/** One appointment as a line of the appointments note, in the shape `parseAppointments` reads. */
export function appointmentLine(appointment: Appointment): string {
  return `- ${appointment.day} ${clockText(appointment)} ${appointment.title.replace(/\s+/g, ' ').trim()}`;
}

/** Whether two appointments are the same one, which is when Focus would write the same line for both. */
export function isSameAppointment(one: Appointment, other: Appointment): boolean {
  return appointmentLine(one) === appointmentLine(other);
}

/** The appointments text without the first line that reads as exactly this appointment, however that line is spaced. */
export function removeAppointmentLine(text: string, appointment: Appointment): string {
  return withoutFirstLine(text, (line) => {
    const read = readAppointment(line);
    return read !== null && isSameAppointment(read, appointment);
  });
}

export function progressToFrontmatter(progress: Progress): Fields {
  return {
    timber: progress.timber,
    stone: progress.stone,
    'last-opened': progress.lastOpened,
    energy: progress.energy,
    'energy-day': progress.energyDay,
    'comeback-paid': progress.comebackPaid,
    'keep-going': progress.keepGoing,
    'keep-going-in-a-row': progress.keepGoingInARow,
  };
}

/** The island's state from frontmatter. Anything missing or mistyped takes its default. */
export function frontmatterToProgress(fields: Fields): Progress {
  const energy = ENERGIES.find((option) => option === fields['energy']) ?? DEFAULT_PROGRESS.energy;
  return {
    timber: readCount(fields['timber']),
    stone: readCount(fields['stone']),
    lastOpened: readDay(fields['last-opened']),
    energy,
    energyDay: readDay(fields['energy-day']),
    comebackPaid: fields['comeback-paid'] !== false,
    keepGoing: cleanMinutes(readNumber(fields['keep-going'])) ?? DEFAULT_PROGRESS.keepGoing,
    keepGoingInARow: readNumber(fields['keep-going-in-a-row']) ?? DEFAULT_PROGRESS.keepGoingInARow,
  };
}

/**
 * The running timer as frontmatter. Every key is always written, so saving a timer over an older
 * one leaves nothing of the older one behind. The reward is three plain properties, because
 * Obsidian shows a nested value as raw text.
 */
export function timerToFrontmatter(timer: SavedTimer): Fields {
  return {
    session: timer.session,
    task: timer.task,
    step: timer.step,
    kind: timer.kind,
    started: timer.startedAt,
    ends: timer.endsAt,
    seconds: timer.seconds,
    'reward-timber': timer.reward?.timber ?? 0,
    'reward-stone': timer.reward?.stone ?? 0,
    'reward-reason': timer.reward?.reason ?? null,
  };
}

function readInstant(value: unknown): string | null {
  const time = Date.parse(readText(value) ?? '');
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** A reward with no reason was never written as one; that is how "this start earns nothing" is kept. */
function readReward(fields: Fields): Reward | null {
  const reason = readText(fields['reward-reason']);
  if (reason === null) return null;
  return { timber: readCount(fields['reward-timber']), stone: readCount(fields['reward-stone']), reason };
}

/**
 * The running timer from frontmatter, or null when the note does not hold a whole one. A timer that
 * cannot be read is treated as no timer: guessing at an end time could pay for work never started.
 */
export function frontmatterToTimer(fields: Fields): SavedTimer | null {
  const session = readText(fields['session']);
  const task = readText(fields['task']);
  const kind = TIMER_KINDS.find((option) => option === fields['kind']);
  const startedAt = readInstant(fields['started']);
  const endsAt = readInstant(fields['ends']);
  const seconds = readCount(fields['seconds']);
  if (session === null || task === null || kind === undefined || startedAt === null || endsAt === null || seconds === 0) return null;
  return { session, task, step: readText(fields['step']), kind, startedAt, endsAt, seconds, reward: readReward(fields) };
}
