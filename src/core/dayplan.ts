/**
 * The day plan: time set aside for tasks, laid around the things that have a fixed time.
 *
 * Back-to-back plans fail by mid-morning, and a failed plan reads as evidence against the person.
 * So what Focus lays out leaves room around things, asks for little, and can be laid again from
 * now; and a block that went by untouched is only ever "gone", never missed.
 *
 * A minute here is counted from midnight as the clock on the wall shows it. No dates are reckoned
 * with, so a day on which the clocks change is planned like any other.
 */

import { minuteOfDay } from './alerts.ts';
import { isAvailable, isOpen, isUntouchedDread } from './rank.ts';
import { workMinutes } from './tasks.ts';
import type { Appointment, Block, Day, Task } from './types.ts';

/** A stretch of one day, from the minute it starts up to the minute it ends. */
export interface Stretch {
  start: number;
  end: number;
}

/** Left free around things, for overrunning, getting there and coming back to oneself. */
export const BREATHER_MINUTES = 10;

/** Less than this is not worth setting aside: by the time one has settled, it is over. */
export const SHORTEST_BLOCK_MINUTES = 15;

/** Focus never suggests more than this in one go; the person may set any length by hand. */
export const LONGEST_SUGGESTED_BLOCK_MINUTES = 60;

/** What an appointment without a length is taken to need. */
export const ASSUMED_APPOINTMENT_MINUTES = 30;

export const MINUTES_PER_DAY = 24 * 60;

/** How many days can be looked at and planned, today included. */
export const CALENDAR_DAYS = 14;

const MINUTES_PER_HOUR = 60;
const FULL_HOURS = Array.from({ length: 24 }, (_, hour) => hour * MINUTES_PER_HOUR);

/** What Focus lays out starts and lasts in steps of five minutes: 14:05 can be kept in mind, 14:03 cannot. */
export const MARK_MINUTES = 5;

/** How far apart the starts offered are, at the least, so that each is a real alternative to the last. */
const BETWEEN_STARTS_MINUTES = 90;

/** How many starts are offered unless told otherwise: enough to choose from, too few to search through. */
const STARTS_OFFERED = 3;

function upToMark(minutes: number): number {
  return Math.ceil(minutes / MARK_MINUTES) * MARK_MINUTES;
}

function downToMark(minutes: number): number {
  return Math.floor(minutes / MARK_MINUTES) * MARK_MINUTES;
}

function lengthOf(stretch: Stretch): number {
  return stretch.end - stretch.start;
}

// --- Clock times -------------------------------------------------------------

/** Anything with a clock time: an appointment or a block. */
interface Timed {
  /** `HH:MM`. */
  time: string;
  minutes: number | null;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/** A minute of the day as the clock shows it: 845 is `14:05`. The very end of the day is `24:00`. */
export function timeOf(minute: number): string {
  return `${twoDigits(Math.floor(minute / MINUTES_PER_HOUR))}:${twoDigits(minute % MINUTES_PER_HOUR)}`;
}

/** The time an entry takes itself, with no room around it. Null when its time cannot be read. */
function stretchOf({ time, minutes }: Timed): Stretch | null {
  const start = minuteOfDay(time);
  if (start === null) return null;
  return { start, end: Math.min(MINUTES_PER_DAY, start + (minutes ?? ASSUMED_APPOINTMENT_MINUTES)) };
}

/**
 * When a block or an appointment ends; one without a length gets the assumed one. Never past
 * midnight. An entry whose time cannot be read takes nothing of the day, and ends at its beginning.
 */
export function endMinute(entry: Timed): number {
  return stretchOf(entry)?.end ?? 0;
}

// --- What is taken and what is free ------------------------------------------

/** The time an entry keeps taken with a breather on both sides of it; none when its time cannot be read. */
function withBreathers(entry: Timed): Stretch[] {
  const own = stretchOf(entry);
  if (own === null) return [];
  return [{ start: Math.max(0, own.start - BREATHER_MINUTES), end: Math.min(MINUTES_PER_DAY, own.end + BREATHER_MINUTES) }];
}

/** The same time in order, with stretches that overlap or touch made one. */
function joined(stretches: readonly Stretch[]): Stretch[] {
  const result: Stretch[] = [];
  for (const { start, end } of [...stretches].sort((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    if (last === undefined || start > last.end) result.push({ start, end });
    else last.end = Math.max(last.end, end);
  }
  return result;
}

/**
 * What cannot be planned over on one day, breathers included, in order and with overlaps joined.
 * Blocks keep a breather on both sides as appointments do, so that Focus never lays anything back
 * to back. The lists hold the entries of that one day, and of its blocks only those `dayRows` has a
 * row for: time set aside for a task that is put off is not taken.
 */
export function busyStretches(appointments: readonly Appointment[], blocks: readonly Block[]): Stretch[] {
  return joined([...appointments, ...blocks].flatMap(withBreathers));
}

/** The free stretches between `from` and `until`, each at least the shortest block long, starting on a five-minute mark. */
export function freeStretches(busy: readonly Stretch[], from: number, until: number): Stretch[] {
  const free: Stretch[] = [];
  let start = from;
  // The end of the span closes the last free stretch just as one more taken stretch would.
  for (const taken of [...joined(busy), { start: until, end: until }]) {
    const stretch = { start: upToMark(start), end: Math.min(taken.start, until) };
    if (lengthOf(stretch) >= SHORTEST_BLOCK_MINUTES) free.push(stretch);
    start = Math.max(start, taken.end);
  }
  return free;
}

// --- Laying out tasks --------------------------------------------------------

/**
 * How much time to suggest for a task at once: its length, brought between the shortest block and
 * the longest suggested. A dreaded task never started gets the shortest block however long it is,
 * because the first contact is only a look.
 */
export function blockMinutes(task: Task): number {
  if (isUntouchedDread(task)) return SHORTEST_BLOCK_MINUTES;
  return upToMark(Math.min(LONGEST_SUGGESTED_BLOCK_MINUTES, Math.max(SHORTEST_BLOCK_MINUTES, workMinutes(task))));
}

/** A task and how much time to set aside for it at once. */
export interface PlanItem {
  task: Task;
  minutes: number;
}

/** A task that has no block yet, with the time Focus suggests for it. */
export function planItem(task: Task): PlanItem {
  return { task, minutes: blockMinutes(task) };
}

/** The longest of these stretches; the earlier one when two are as long. */
function longestOf(stretches: readonly Stretch[]): Stretch | undefined {
  return stretches.reduce<Stretch | undefined>(
    (longest, stretch) => (longest === undefined || lengthOf(stretch) > lengthOf(longest) ? stretch : longest),
    undefined,
  );
}

/**
 * Where a block this long goes: at the start of the first free stretch that holds it whole, or
 * else of the longest there is, cut to fit, so that as much as possible is left of a length the
 * person set. Null when nothing is free.
 */
function roomFor(minutes: number, free: readonly Stretch[]): Stretch | null {
  const whole = free.find((stretch) => lengthOf(stretch) >= minutes);
  if (whole !== undefined) return { start: whole.start, end: whole.start + minutes };
  const longest = longestOf(free);
  return longest === undefined ? null : { start: longest.start, end: longest.start + downToMark(lengthOf(longest)) };
}

/**
 * Sets time aside for these tasks, in this order, in the free time of one day. What fits nowhere
 * comes back as `unplaced`: a day has an end, and a plan that ignores it is not one.
 */
export function placeTasks(
  items: readonly PlanItem[],
  busy: readonly Stretch[],
  day: Day,
  from: number,
  until: number,
): { blocks: Block[]; unplaced: PlanItem[] } {
  const taken = [...busy];
  const blocks: Block[] = [];
  const unplaced: PlanItem[] = [];
  for (const item of items) {
    const room = roomFor(item.minutes, freeStretches(taken, from, until));
    if (room === null) {
      unplaced.push(item);
    } else {
      const block = { day, time: timeOf(room.start), minutes: lengthOf(room), taskId: item.task.id };
      blocks.push(block);
      taken.push(...withBreathers(block));
    }
  }
  return { blocks, unplaced };
}

/** The starts in one free stretch that leave time for this many minutes: its beginning, and every full hour in it. */
function startsIn({ start, end }: Stretch, minutes: number): number[] {
  const hours = FULL_HOURS.filter((hour) => hour > start);
  return [start, ...hours].filter((minute) => minute + minutes <= end);
}

/** Up to `limit` starts to offer for something this long: the earliest, then others spread over the day. */
export function suggestedStarts(minutes: number, free: readonly Stretch[], limit: number = STARTS_OFFERED): number[] {
  const offered: number[] = [];
  for (const start of free.flatMap((stretch) => startsIn(stretch, minutes))) {
    const last = offered.at(-1);
    if (last === undefined || start - last >= BETWEEN_STARTS_MINUTES) offered.push(start);
  }
  return offered.slice(0, limit);
}

// --- How the day stands ------------------------------------------------------

/**
 * Where a block stands. `worked` is one whose time is over and whose task was started; `gone` is
 * one that went by untouched, which is all that is ever said about it.
 */
export type BlockStanding = 'ahead' | 'now' | 'worked' | 'gone' | 'done';

/** One line of the day. */
export type DayRow =
  | {
      kind: 'appointment';
      start: number;
      /** Null when nobody has said how long it lasts. */
      end: number | null;
      appointment: Appointment;
      /** True for one from a connected calendar, which can be shown but not changed. */
      outside: boolean;
      past: boolean;
    }
  | { kind: 'block'; start: number; end: number; block: Block; task: Task; standing: BlockStanding }
  | { kind: 'free'; start: number; end: number };

export interface DayInput {
  day: Day;
  appointments: readonly Appointment[];
  /** From a connected calendar; read only. */
  outside: readonly Appointment[];
  blocks: readonly Block[];
  tasks: readonly Task[];
  /** The part of the day that may be planned. */
  from: number;
  until: number;
  /** The minute it is now, or null when the day shown is not today. */
  now: number | null;
}

/** A block together with its task, the time it takes and where it stands. */
interface PlannedBlock extends Stretch {
  block: Block;
  task: Task;
  standing: BlockStanding;
}

function byId(tasks: readonly Task[]): ReadonlyMap<string, Task> {
  return new Map(tasks.map((task) => [task.id, task]));
}

/** Whether a block of this day takes time: its task can be worked on then, or was finished then, or since. */
function takesTime(task: Task, day: Day): boolean {
  return isAvailable(task, day) || (task.done !== null && task.done >= day);
}

/**
 * The day's blocks that count, in order of time. What was worked on is never taken off the day,
 * whatever has become of its task since. Any other block counts only while its task can be worked
 * on: one that was finished before, was put off with "Not today" or waits on someone is passed
 * over. It stays in the plan, though, so it counts again by itself as soon as its task comes back.
 */
function plannedOn(day: Day, blocks: readonly Block[], tasks: readonly Task[], now: number | null): PlannedBlock[] {
  const tasksById = byId(tasks);
  return blocks
    .filter((block) => block.day === day)
    .flatMap((block) => {
      const task = tasksById.get(block.taskId);
      const stretch = stretchOf(block);
      return task === undefined || stretch === null ? [] : [{ block, task, ...stretch, standing: standingOf(stretch, task, day, now) }];
    })
    .filter(({ task, standing }) => standing === 'worked' || takesTime(task, day))
    .sort((a, b) => a.start - b.start);
}

function standingOf({ start, end }: Stretch, task: Task, day: Day, now: number | null): BlockStanding {
  if (!isOpen(task)) return 'done';
  if (now === null || now < start) return 'ahead';
  if (now < end) return 'now';
  return task.lastStarted !== null && task.lastStarted >= day ? 'worked' : 'gone';
}

/** The appointment as a line of the day; none when its time cannot be read. */
function appointmentRow(appointment: Appointment, outside: boolean, now: number | null): DayRow[] {
  const stretch = stretchOf(appointment);
  if (stretch === null) return [];
  const { start, end } = stretch;
  return [
    { kind: 'appointment', start, end: appointment.minutes === null ? null : end, appointment, outside, past: now !== null && end <= now },
  ];
}

/** Everything on one day in the order it comes, with the free stretches between. */
export function dayRows({ day, appointments, outside, blocks, tasks, from, until, now }: DayInput): DayRow[] {
  const own = appointments.filter((appointment) => appointment.day === day);
  const fromCalendar = outside.filter((appointment) => appointment.day === day);
  const planned = plannedOn(day, blocks, tasks, now);
  // A block that was finished early still takes its time, so a free stretch always lies between the
  // other lines and never runs across one. One that was worked on before its task was put off is
  // past, and takes nothing from what is ahead.
  const busy = busyStretches(
    [...own, ...fromCalendar],
    planned.filter(({ task }) => takesTime(task, day)).map(({ block }) => block),
  );

  const rows: DayRow[] = [
    ...own.flatMap((appointment) => appointmentRow(appointment, false, now)),
    ...fromCalendar.flatMap((appointment) => appointmentRow(appointment, true, now)),
    ...planned.map((entry): DayRow => ({ kind: 'block', ...entry })),
    ...freeStretches(busy, Math.max(from, now ?? from), until).map((stretch): DayRow => ({ kind: 'free', ...stretch })),
  ];
  // Sorting leaves equals in the order they are in, so at the same start an appointment comes before a block.
  return rows.sort((a, b) => a.start - b.start);
}

/** The day's blocks that stand in one of these ways now, in order of time. */
function blocksStanding(
  standings: readonly BlockStanding[],
  blocks: readonly Block[],
  tasks: readonly Task[],
  day: Day,
  now: number,
): PlannedBlock[] {
  return plannedOn(day, blocks, tasks, now).filter(({ standing }) => standings.includes(standing));
}

/** The block whose time it is now, for a task that can be worked on; the one that started last when two overlap. */
export function currentBlock(blocks: readonly Block[], tasks: readonly Task[], day: Day, now: number): Block | null {
  return blocksStanding(['now'], blocks, tasks, day, now).at(-1)?.block ?? null;
}

/** Blocks of this day whose time went by without the task being started that day or finished. */
export function untouchedBlocks(blocks: readonly Block[], tasks: readonly Task[], day: Day, now: number): Block[] {
  return blocksStanding(['gone'], blocks, tasks, day, now).map(({ block }) => block);
}

/**
 * The tasks to lay out again from now: those of the untouched blocks and of the blocks still ahead,
 * in the order they were planned and as long as their blocks were, since the person may have set
 * that length. A task with two such blocks comes once, with the longer: a day that has to be laid
 * out again asks for one go at each.
 */
export function tasksToReplan(blocks: readonly Block[], tasks: readonly Task[], day: Day, now: number): PlanItem[] {
  const longest = new Map<Task, number>();
  for (const { task, block } of blocksStanding(['gone', 'ahead'], blocks, tasks, day, now)) {
    longest.set(task, Math.max(block.minutes, longest.get(task) ?? 0));
  }
  return Array.from(longest, ([task, minutes]) => ({ task, minutes }));
}

/**
 * Blocks as appointments, titled with their tasks' newest titles, for the line that says how long
 * until the next thing. Only blocks whose task can be worked on that day are something to wait for.
 */
export function blocksAsAppointments(blocks: readonly Block[], tasks: readonly Task[]): Appointment[] {
  const tasksById = byId(tasks);
  return blocks.flatMap(({ day, time, minutes, taskId }) => {
    const task = tasksById.get(taskId);
    return task !== undefined && isAvailable(task, day) ? [{ day, time, title: task.title, minutes }] : [];
  });
}
