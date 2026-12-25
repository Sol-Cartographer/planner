/** How a day stands: everything on it in the order it comes, the free time between, and what became of each block. */

import { busyStretches, freeStretches, stretchOf, timeOf } from './dayplan.ts';
import type { PlanItem, Stretch } from './dayplan.ts';
import { isAvailable, isFinishedSince } from './rank.ts';
import type { Appointment, Block, Day, Task } from './types.ts';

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

/** Whether a block takes time on this day: it is done, or its task can be worked on then. */
function takesTime({ task, standing }: PlannedBlock, day: Day): boolean {
  return standing === 'done' || isAvailable(task, day);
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
    .filter((entry) => entry.standing === 'worked' || takesTime(entry, day))
    .sort((a, b) => a.start - b.start);
}

function standingOf({ start, end }: Stretch, task: Task, day: Day, now: number | null): BlockStanding {
  // Time that was set aside after it was finished is for the next time.
  if (isFinishedSince(task, `${day}T${timeOf(start)}`)) return 'done';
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
    planned.filter((entry) => takesTime(entry, day)).map(({ block }) => block),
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
