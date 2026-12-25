import { parseDay } from '../core/dates.ts';
import { minuteOfDay } from '../core/alerts.ts';
import { ASSUMED_APPOINTMENT_MINUTES, MINUTES_PER_DAY, endMinute, timeOf } from '../core/dayplan.ts';
import type { SavedTimer, TimerKind } from '../core/timer.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Block, Day, Energy, Progress, Reward } from '../core/types.ts';

/**
 * The plain-text formats Focus keeps in the vault besides task notes.
 *
 * Each is something a person can read and edit in Obsidian, and each is a
 * list of lines so that an Apple Shortcut can add to it by appending one line.
 * These functions are pure; `VaultStore` does the file work.
 */

const BULLET = /^\s*[-*]\s+(.*\S)\s*$/;
/** A day, a time, the end when it is given, and the space after them: `2026-12-15 09:30-10:15 `. The dash may be a long one, with spaces around it. */
const CLOCK = /(\d{4}-\d{1,2}-\d{1,2})\s+(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?\s+/;
/** The same and then words: `2026-12-15 09:30-10:15 Team call`. */
const TIMED = new RegExp(`^${CLOCK.source}(.+)$`);
/** How a line says that something lasts until the day is over. It is only ever an end: no time of day is written so. */
const END_OF_DAY = timeOf(MINUTES_PER_DAY);
/** A link to a note, with or without other words shown for it. The look-ahead lets a note's own name end in a bracket. */
const LINK = /\[\[(.+?)(?:\|.*?)?\]\](?!\])/;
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

/** The text without the first line that is the one meant, and otherwise exactly as it was. */
function withoutFirstLine(text: string, isMeant: (line: string) => boolean): string {
  const lines = text.split('\n');
  const index = lines.findIndex(isMeant);
  if (index === -1) return text;
  lines.splice(index, 1);
  return lines.join('\n');
}

/** The tray text with the first copy of this thought removed. */
export function removeTrayLine(text: string, thought: string): string {
  return withoutFirstLine(text, (line) => BULLET.exec(line)?.[1] === thought);
}

/** The text with these lines after everything already in it, each on a line of its own. */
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
function readTimedLine(line: string): TimedLine | null {
  const [, date = '', time = '', end, words = ''] = TIMED.exec(BULLET.exec(line)?.[1] ?? '') ?? [];
  const day = parseDay(date);
  const start = minuteOfDay(time);
  if (day === null || start === null) return null;
  return { day, time: timeOf(start), minutes: minutesUntil(end, start), words };
}

/** `09:30-10:15`, or only `09:30` when nobody has said how long it lasts. */
function clockText(entry: { time: string; minutes: number | null }): string {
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

/** The name of the note a plan line is about: the one it links to, in whatever folder, or else its words as they are. */
function noteName(words: string): string {
  const target = LINK.exec(words)?.[1] ?? words;
  return target.slice(target.lastIndexOf('/') + 1).trim().replace(/\.md$/, '');
}

/**
 * Blocks are bullets written `- 2026-12-24 14:00-14:45 [[Tax upload]]`. A line somebody wrote
 * without an end is still a plan, so it is taken to last as long as an appointment without one.
 */
function readBlock(line: string): Block | null {
  const timed = readTimedLine(line);
  if (timed === null) return null;
  const taskId = noteName(timed.words);
  return taskId === '' ? null : { day: timed.day, time: timed.time, minutes: timed.minutes ?? ASSUMED_APPOINTMENT_MINUTES, taskId };
}

/** The blocks on these days, both included, in the order they are written. */
export function parseBlocks(text: string, from: Day, to: Day): Block[] {
  return between(text.split('\n').flatMap((line) => readBlock(line) ?? []), from, to);
}

/**
 * One block as a line of the plan note, in the shape `parseBlocks` reads. The task is a link, which
 * the log avoids on purpose and the plan wants: Obsidian then follows the note when the person
 * renames it, and the plan is one tap from the task.
 */
export function blockLine(block: Block): string {
  return `- ${block.day} ${clockText(block)} [[${block.taskId}]]`;
}

/** A piece of the plan note that stays whole: a block with whatever is written under it, further in, or any other line by itself. */
interface PlanPiece {
  /** Null for the person's own text. */
  block: Block | null;
  text: string;
}

/** How far in a text starts; -1 for a blank line, which is under nothing. */
function indentation(text: string): number {
  return text.search(/\S/);
}

function planPieces(text: string): PlanPiece[] {
  const pieces: PlanPiece[] = [];
  for (const line of text.split('\n')) {
    const block = readBlock(line);
    const above = pieces.at(-1);
    const isUnderBlock = above !== undefined && above.block !== null && block === null && indentation(line) > indentation(above.text);
    if (isUnderBlock) above.text += `\n${line}`;
    else pieces.push({ block, text: line });
  }
  return pieces;
}

/** Whether a piece is a block and nothing else. Words beside its link, shown for it or written under it are the person's. */
function isOnlyABlock({ text }: PlanPiece): boolean {
  const words = readTimedLine(text)?.words ?? '';
  const target = LINK.exec(words)?.[1];
  return target !== undefined && words === `[[${target}]]`;
}

/** What stays of a piece whose block is gone: nothing when it was only a block, and otherwise all of it but the time. */
function remains(piece: PlanPiece): string[] {
  return isOnlyABlock(piece) ? [] : [piece.text.replace(CLOCK, '')];
}

/** Takes the first piece whose block is the one meant out of the list. */
function take(pieces: PlanPiece[], isMeant: (block: Block) => boolean): string | undefined {
  const index = pieces.findIndex(({ block }) => block !== null && isMeant(block));
  return index === -1 ? undefined : pieces.splice(index, 1)[0]?.text;
}

/**
 * The text for each of these blocks. It takes what it can use out of the day's old pieces: the one
 * that says the block already, as it is written, or one of the same task with only its time
 * changed. The person may have added words to it, and Obsidian a folder to its link.
 */
function textsFor(blocks: readonly Block[], old: PlanPiece[]): string[] {
  const staying = blocks.map((block) => take(old, (was) => blockLine(was) === blockLine(block)));
  const moved = (block: Block) => take(old, (was) => was.taskId === block.taskId)?.replace(CLOCK, `${block.day} ${clockText(block)} `);
  return blocks.map((block, index) => staying[index] ?? moved(block) ?? blockLine(block));
}

/**
 * The plan note with these as all the blocks of the day, in order of time. They stand where the
 * day's old lines were, or at the end when it had none.
 *
 * Plans of days before `today` go at the same time: they are Focus's own bookkeeping, the log says
 * what happened, and a task that was avoided must not collect them as backlinks. Nothing the
 * person wrote ever goes, on a line of its own or added to a block.
 */
export function withDayBlocks(text: string, day: Day, today: Day, blocks: readonly Block[]): string {
  const isOfDay = ({ block }: PlanPiece) => block?.day === day;
  const isOldPlan = (piece: PlanPiece) => piece.block !== null && piece.block.day < today && isOnlyABlock(piece);
  const pieces = planPieces(text).filter((piece) => isOfDay(piece) || !isOldPlan(piece));

  const old = pieces.filter(isOfDay);
  const wanted = between(blocks, day, day).sort((a, b) => a.time.localeCompare(b.time));
  // What this uses it takes out of `old`, so what is left there afterwards is for blocks that are gone.
  const written = textsFor(wanted, old);
  const others = pieces.filter((piece) => !isOfDay(piece)).map((piece) => piece.text);

  const place = pieces.findIndex(isOfDay);
  if (place === -1) return withLinesAtEnd(others.join('\n'), written);
  return [...others.slice(0, place), ...written, ...old.flatMap(remains), ...others.slice(place)].join('\n');
}

/** The plan note with one day's blocks changed: `change` is handed the ones the text has, and gives back the ones it should have. */
export function withDayChanged(text: string, day: Day, today: Day, change: (blocks: Block[]) => readonly Block[]): string {
  return withDayBlocks(text, day, today, change(parseBlocks(text, day, day)));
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
