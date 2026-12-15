import { parseDay } from '../core/dates.ts';
import { minuteOfDay } from '../core/alerts.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Day, Energy, Progress } from '../core/types.ts';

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
