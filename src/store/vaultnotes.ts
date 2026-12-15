import { parseDay } from '../core/dates.ts';
import { minuteOfDay } from '../core/alerts.ts';
import type { SavedTimer, TimerKind } from '../core/timer.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Day, Energy, Progress, Reward } from '../core/types.ts';

/**
 * The plain-text formats Focus keeps in the vault besides task notes.
 *
 * Each is something a person can read and edit in Obsidian, and each is a
 * list of lines so that an Apple Shortcut can add to it by appending one line.
 * These functions are pure; `VaultStore` does the file work.
 */

const BULLET = /^\s*[-*]\s+(.*\S)\s*$/;
const APPOINTMENT = /^(\d{4}-\d{1,2}-\d{1,2})\s+(\d{1,2}:\d{2})\s+(.+)$/;
const ENERGIES: readonly Energy[] = ['low', 'normal', 'strong'];
const TIMER_KINDS: readonly TimerKind[] = ['start', 'keep-going'];

/** One thought as a line of the tray. Line breaks are flattened so a thought stays one line. */
export function trayLine(thought: string): string {
  return `- ${thought.replace(/\s+/g, ' ').trim()}`;
}

/** The thoughts in the tray note: every bullet line, in order. */
export function parseTray(text: string): string[] {
  return text.split('\n').flatMap((line) => {
    const match = BULLET.exec(line);
    return match?.[1] ? [match[1]] : [];
  });
}

/** The tray text with the first copy of this thought removed. */
export function removeTrayLine(text: string, thought: string): string {
  const lines = text.split('\n');
  const index = lines.findIndex((line) => BULLET.exec(line)?.[1] === thought);
  if (index === -1) return text;
  lines.splice(index, 1);
  return lines.join('\n');
}

/**
 * Appointments are bullets written `- 2026-12-15 09:30 Team call`.
 * Lines in any other shape are ignored, so the note can also hold headings and remarks.
 */
export function parseAppointments(text: string, day: Day): Appointment[] {
  return parseTray(text).flatMap((line) => {
    const match = APPOINTMENT.exec(line);
    if (!match) return [];
    const [, date = '', time = '', title = ''] = match;
    if (parseDay(date) !== day || minuteOfDay(time) === null) return [];
    return [{ day, time: time.padStart(5, '0'), title: title.trim() }];
  });
}

/** One appointment as a line of the appointments note, in the shape `parseAppointments` reads. */
export function appointmentLine(appointment: Appointment): string {
  return `- ${appointment.day} ${appointment.time} ${appointment.title.replace(/\s+/g, ' ').trim()}`;
}

/** The island's state as frontmatter. */
export function progressToFrontmatter(progress: Progress): Record<string, unknown> {
  return {
    timber: progress.timber,
    stone: progress.stone,
    'last-opened': progress.lastOpened,
    energy: progress.energy,
    'energy-day': progress.energyDay,
    'comeback-paid': progress.comebackPaid,
  };
}

function readDay(value: unknown): Day | null {
  return typeof value === 'string' ? parseDay(value) : null;
}

function readCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** The island's state from frontmatter. Anything missing or mistyped takes its default. */
export function frontmatterToProgress(frontmatter: Record<string, unknown> | null): Progress {
  const fields = frontmatter ?? {};
  const energy = ENERGIES.find((option) => option === fields['energy']) ?? DEFAULT_PROGRESS.energy;
  return {
    timber: readCount(fields['timber']),
    stone: readCount(fields['stone']),
    lastOpened: readDay(fields['last-opened']),
    energy,
    energyDay: readDay(fields['energy-day']),
    comebackPaid: fields['comeback-paid'] !== false,
  };
}

/**
 * The running timer as frontmatter. Every key is always written, so saving a timer over an older
 * one leaves nothing of the older one behind. The reward is three plain properties, because
 * Obsidian shows a nested value as raw text.
 */
export function timerToFrontmatter(timer: SavedTimer): Record<string, unknown> {
  return {
    session: timer.session,
    task: timer.task,
    kind: timer.kind,
    started: timer.startedAt,
    ends: timer.endsAt,
    seconds: timer.seconds,
    'reward-timber': timer.reward?.timber ?? 0,
    'reward-stone': timer.reward?.stone ?? 0,
    'reward-reason': timer.reward?.reason ?? null,
  };
}

function readText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** An instant as an ISO string, from text or from the `Date` a YAML parser may make of an unquoted timestamp. */
function readInstant(value: unknown): string | null {
  const time = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** A reward with no reason was never written as one; that is how "this start earns nothing" is kept. */
function readReward(fields: Record<string, unknown>): Reward | null {
  const reason = readText(fields['reward-reason']);
  if (reason === null) return null;
  return { timber: readCount(fields['reward-timber']), stone: readCount(fields['reward-stone']), reason };
}

/**
 * The running timer from frontmatter, or null when the note does not hold a whole one. A timer that
 * cannot be read is treated as no timer: guessing at an end time could pay for work never started.
 */
export function frontmatterToTimer(frontmatter: Record<string, unknown> | null): SavedTimer | null {
  const fields = frontmatter ?? {};
  const session = readText(fields['session']);
  const task = readText(fields['task']);
  const kind = TIMER_KINDS.find((option) => option === fields['kind']);
  const startedAt = readInstant(fields['started']);
  const endsAt = readInstant(fields['ends']);
  const seconds = readCount(fields['seconds']);
  if (session === null || task === null || kind === undefined || startedAt === null || endsAt === null || seconds === 0) return null;
  return { session, task, kind, startedAt, endsAt, seconds, reward: readReward(fields) };
}
