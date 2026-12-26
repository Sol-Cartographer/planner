/**
 * The preview's sample data. Today's plan is laid around the moment the page is opened, so that some
 * of it is behind, some is on now and some is ahead at any hour of the day.
 */
import { addDays, minuteAt, toDay } from '../src/core/dates.ts';
import { MINUTES_PER_DAY, timeOf } from '../src/core/dayplan.ts';
import { rewardForKeepingGoing, rewardForStart } from '../src/core/rewards.ts';
import { USUAL_START_MINUTES } from '../src/core/run.ts';
import { newTask } from '../src/core/tasks.ts';
import { newSavedTimer } from '../src/core/timer.ts';
import type { SavedTimer } from '../src/core/timer.ts';
import { DEFAULT_PROGRESS } from '../src/core/types.ts';
import type { Appointment, Block, Day, Outside, Task, TaskDraft } from '../src/core/types.ts';
import type { MemorySeed } from '../src/store/memory.ts';

/** The task whose block is on now, and which the timers of `?timer=` are on. */
const LANDLORD = 'Reply to the landlord';
const LANDLORD_STEP = 'Write two lines: yes, and from when';

const MINUTE_MS = 60 * 1000;
const MARK_MINUTES = 5;

const TAX_PAPERS = [
  'Find last year’s return',
  'Payslips, all twelve',
  'Interest from the bank',
  'Donations',
  'Rent paid from home',
  'Train tickets',
  'New laptop, with the receipt',
  'Health insurance letter',
  'Scan what is on paper',
  'Fill in the form',
  'Read it over once',
  'Upload it',
];

/** What came to mind on the way. The third is a whole thought, as somebody types it. */
export const CAUGHT = [
  'Water the plants',
  'Ask Sam about the spare key',
  'The thing Mina said about the school trip, find out whether that was this Friday or the one after and what she needs for it',
  'New bulbs',
  'Is the car insured for Ines?',
  'Look up that song',
];

export interface SampleOptions {
  /** `running`, `expired` or `old`; anything else is no timer. */
  timer: string | null;
  /** As a vault from before the tidy: finished notes still among the open ones, and logs kept by day. */
  untidy: boolean;
}

export function sampleSeed(now: Date, { timer, untidy }: SampleOptions): MemorySeed {
  const today = toDay(now);
  const tasks = sampleTasks(today);
  const saved = sampleTimer(timer, now);
  return {
    tasks,
    ...(untidy ? { dailyLogs: oldDailyLogs(today) } : { archived: tasks.filter((task) => task.done !== null).map((task) => task.id) }),
    ...(saved && { timer: saved }),
    tray: ['Renew the gym, or cancel it?', 'Idea: do invoices every Friday'],
    appointments: sampleAppointments(today),
    blocks: sampleBlocks(now),
    progress: { ...DEFAULT_PROGRESS, timber: 9, stone: 3, lastOpened: addDays(today, -1), energyDay: today },
  };
}

/** What the pretend connected calendar holds. One event gets in the way of a block that is still ahead. */
export function sampleCalendar(now: Date): Outside {
  const today = toDay(now);
  const inTheWay = timeFromNow(now, 100);
  return {
    appointments: [
      ...(inTheWay === null ? [] : [{ day: today, time: inTheWay, title: 'Call from the school', minutes: 30 }]),
      { day: today, time: '18:30', title: 'Choir', minutes: 90 },
      { day: addDays(today, 1), time: '09:00', title: 'Weekly planning', minutes: 45 },
      { day: addDays(today, 1), time: '15:00', title: 'Review with the team', minutes: 60 },
      { day: addDays(today, 4), time: '12:30', title: 'Lunch with Ines', minutes: null },
    ],
    allDay: [
      { day: today, title: 'Paper collection' },
      { day: addDays(today, 2), title: 'Mina’s birthday' },
    ],
  };
}

function sampleTasks(today: Day): Task[] {
  // A task's id is its title, as the name of its note would be, unless `extra` says otherwise.
  const sample = (draft: TaskDraft, extra: Partial<Task> = {}): Task => ({ ...newTask(draft, draft.title, today), ...extra });
  return [
    sample(
      {
        title: LANDLORD,
        why: 'The renewal closes tomorrow.',
        step: 'Open the email and read the last paragraph.',
        minutes: 25,
        urgency: 8,
        due: addDays(today, 1),
      },
      {
        miniTasks: [
          { text: 'Read the last paragraph again', done: true },
          { text: 'Look up what the rent is now', done: true, remarks: ['  940 since May, page 3 of the lease'] },
          { text: LANDLORD_STEP, done: false },
          { text: 'Ask about the broken window', done: false, remarks: ['  The one in the kitchen'] },
          { text: 'Send it', done: false },
        ],
        starts: 1,
        lastStarted: addDays(today, -1),
        pickUp: 'Second paragraph. Mention May, and ask for a new lease.',
      },
    ),
    sample({
      title: 'Send the invoice',
      why: 'Someone is waiting on it.',
      step: 'Open last month’s invoice and change the date.',
      minutes: 10,
      urgency: 10,
    }),
    sample(
      { title: 'Book the dentist', why: 'It has been three weeks.', step: 'Open the booking page and look at the times.', minutes: 10 },
      { deferrals: 2 },
    ),
    sample(
      { title: 'Tax upload', step: 'Find last year’s return.', minutes: 240, urgency: 3, miniTasks: TAX_PAPERS, due: addDays(today, 16) },
      { starts: 1, lastStarted: today },
    ),
    sample({ title: 'Passport renewal', step: 'Find the old passport.', minutes: 120, due: addDays(today, 36) }),
    sample({ title: 'New lamp for the hall' }),
    // One that is back again, one that was done this morning, and one with a date that moves on.
    sample(
      { title: 'Water the plants', minutes: 15, miniTasks: ['The kitchen', 'The hall', 'The balcony'] },
      { comesBack: 'every week', lastDone: `${addDays(today, -8)}T17:20:00`, reviewOn: addDays(today, -1) },
    ),
    sample({ title: 'Take the pills', minutes: 5 }, { comesBack: 'every day', lastDone: `${today}T08:14:00`, reviewOn: addDays(today, 1) }),
    sample(
      { title: 'Pay the rent', minutes: 10, due: addDays(today, 7) },
      { comesBack: 'every month', lastDone: `${addDays(today, -24)}T10:05:00`, reviewOn: addDays(today, 6) },
    ),
    sample({ title: 'Call the bank', minutes: 15 }, { done: addDays(today, -2), flaggedDread: true, expected: 8, felt: 4 }),
    sample({ title: 'Open the tax letter', minutes: 5 }, { done: addDays(today, -4), flaggedDread: true, expected: 10, felt: 4 }),
    sample({ title: 'Check the lease clause', minutes: 20, waitingOn: 'Sam' }, { id: 'Lease clause' }),
  ];
}

function sampleAppointments(today: Day): Appointment[] {
  return [
    { day: today, time: '09:30', title: 'Team call', minutes: 45 },
    { day: today, time: '13:00', title: 'Lunch with Sam', minutes: null },
    { day: today, time: '14:30', title: 'Physio', minutes: 30 },
    { day: addDays(today, 1), time: '11:30', title: 'Haircut', minutes: 45 },
    { day: addDays(today, 3), time: '16:00', title: 'Ring the grandparents', minutes: null },
  ];
}

function sampleBlocks(now: Date): Block[] {
  const today = toDay(now);
  const fromNow = (taskId: string, start: number, minutes: number): Block[] => {
    const time = timeFromNow(now, start);
    return time === null ? [] : [{ day: today, time, minutes, taskId }];
  };
  return [
    ...fromNow('Book the dentist', -150, 15),
    ...fromNow('Tax upload', -90, 45),
    ...fromNow(LANDLORD, -5, 25),
    // Its note is not there, as when it was deleted on another device.
    ...fromNow('Repair the bike', 45, 30),
    ...fromNow('Send the invoice', 90, 15),
    { day: addDays(today, 1), time: '10:00', minutes: 60, taskId: 'Passport renewal' },
  ];
}

/** The time this many minutes from now, on a five-minute mark; null when that is no longer today. */
function timeFromNow(now: Date, minutes: number): string | null {
  const minute = Math.floor((minuteAt(now) + minutes) / MARK_MINUTES) * MARK_MINUTES;
  return minute >= 0 && minute < MINUTES_PER_DAY ? timeOf(minute) : null;
}

function sampleTimer(which: string | null, now: Date): SavedTimer | null {
  const today = toDay(now);
  const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * MINUTE_MS);
  const firstStart = rewardForStart(newTask({ title: LANDLORD }, LANDLORD, today), today);
  switch (which) {
    case 'running':
      return newSavedTimer(LANDLORD, 'keep-going', minutesAgo(4), DEFAULT_PROGRESS.keepGoing * 60, rewardForKeepingGoing(), LANDLORD_STEP);
    case 'expired':
      return newSavedTimer(LANDLORD, 'start', minutesAgo(32), USUAL_START_MINUTES * 60, firstStart, LANDLORD_STEP);
    case 'old':
      return newSavedTimer(LANDLORD, 'start', minutesAgo(3 * 60 + USUAL_START_MINUTES), USUAL_START_MINUTES * 60, firstStart, LANDLORD_STEP);
    default:
      return null;
  }
}

function oldDailyLogs(today: Day): Record<Day, string> {
  return {
    [addDays(today, -4)]: '- 09:12 opened\n- 09:14 started “Open the tax letter”\n- 09:19 finished “Open the tax letter”\n',
    [addDays(today, -2)]: '- 10:40 opened\n- 10:42 finished “Call the bank” (already done)\n',
    [addDays(today, -1)]: '- 08:55 opened\n',
  };
}
