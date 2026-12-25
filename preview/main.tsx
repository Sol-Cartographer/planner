/**
 * The browser preview: the real screens running on sample data held in memory.
 * It exists so the look and the flow can be checked without opening Obsidian.
 * Nothing here ships in the plugin.
 *
 * Query parameters choose the starting look, for example
 * `?layout=cove&theme=fig&mode=full`. `?empty=1` starts with no data at all,
 * which is what a new user sees.
 *
 * `?timer=` opens with a timer already saved on the first sample task, as if
 * the planner had been closed while it ran:
 *   `running`  a "Keep going" timer part-way through
 *   `expired`  a Start made 32 minutes ago, so the question says how long ago
 *   `old`      a timer that ended three hours ago, so the question says "earlier"
 *
 * `?tidy=1` opens as a vault from before the tidy: the finished sample tasks
 * are still among the open ones and three old daily logs exist, so the tidy
 * question is asked. Without it every note is already in its place.
 */
import { render } from 'preact';

import { addDays, toDay } from '../src/core/dates.ts';
import { rewardForKeepingGoing, rewardForStart } from '../src/core/rewards.ts';
import { FIRST_TIMER_SECONDS } from '../src/core/run.ts';
import { newTask } from '../src/core/tasks.ts';
import { NO_TIDY_CONSENT } from '../src/core/tidy.ts';
import { KEEP_GOING_SECONDS, newSavedTimer } from '../src/core/timer.ts';
import type { SavedTimer } from '../src/core/timer.ts';
import type { Day, Task, TaskDraft } from '../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../src/settings.ts';
import type { LayoutId } from '../src/settings.ts';
import { MemoryStore } from '../src/store/memory.ts';
import { App } from '../src/ui/App.tsx';
import { FocusSession } from '../src/ui/session.ts';

const today = toDay(new Date());

function sample(id: string, draft: TaskDraft, extra: Partial<Task> = {}): Task {
  return { ...newTask(draft, id, today), ...extra };
}

const query = new URLSearchParams(location.search);

/** The id of the first sample task, which the saved timers of `?timer=` are on. */
const FIRST_SAMPLE = 'Reply to the landlord';

/** The ids of the sample tasks that are finished. Their notes are in the archive, except under `?tidy=1`. */
const FINISHED_SAMPLES = ['Call the bank', 'Open the tax letter'];

/** The version the preview answers the tidy question under. There is no manifest here to read one from. */
const PREVIEW_VERSION = 'preview';

/** Daily log notes as a version before the tidy left them, for `?tidy=1`. */
function oldDailyLogs(): Record<Day, string> {
  return {
    [addDays(today, -4)]: '- 09:12 opened\n- 09:14 started “Open the tax letter”\n- 09:19 finished “Open the tax letter”\n',
    [addDays(today, -2)]: '- 10:40 opened\n- 10:42 finished “Call the bank” (already done)\n',
    [addDays(today, -1)]: '- 08:55 opened\n',
  };
}

const MINUTE_MS = 60 * 1000;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * MINUTE_MS);

/** The saved timer `?timer=` asks for, or none. */
function sampleTimer(which: string | null): SavedTimer | undefined {
  const firstStart = rewardForStart(newTask({ title: FIRST_SAMPLE }, FIRST_SAMPLE, today), today);
  switch (which) {
    case 'running':
      return newSavedTimer(FIRST_SAMPLE, 'keep-going', minutesAgo(10), KEEP_GOING_SECONDS, rewardForKeepingGoing());
    case 'expired':
      return newSavedTimer(FIRST_SAMPLE, 'start', minutesAgo(32), FIRST_TIMER_SECONDS, firstStart);
    case 'old':
      return newSavedTimer(FIRST_SAMPLE, 'start', minutesAgo(3 * 60 + FIRST_TIMER_SECONDS / 60), FIRST_TIMER_SECONDS, firstStart);
    default:
      return undefined;
  }
}

const sampleStore = (timer: SavedTimer | undefined, untidy: boolean) =>
  new MemoryStore({
  ...(timer && { timer }),
  ...(untidy ? { dailyLogs: oldDailyLogs() } : { archived: FINISHED_SAMPLES }),
  tasks: [
    sample(FIRST_SAMPLE, {
      title: 'Reply to the landlord',
      why: 'The renewal closes tomorrow.',
      step: 'Open the email and read the last paragraph.',
      minutes: 25,
      due: addDays(today, 1),
    }),
    sample('Send the invoice', {
      title: 'Send the invoice',
      why: 'Someone is waiting on it.',
      step: 'Open last month’s invoice and change the date.',
      minutes: 10,
    }),
    sample(
      'Book the dentist',
      { title: 'Book the dentist', why: 'It has been three weeks.', step: 'Open the booking page and look at the times.', minutes: 10 },
      { deferrals: 2 },
    ),
    sample('Tax upload', { title: 'Tax upload', step: 'Find last year’s return.', minutes: 240, due: addDays(today, 16) }),
    sample('Passport renewal', { title: 'Passport renewal', step: 'Find the old passport.', minutes: 120, due: addDays(today, 36) }),
    sample(
      'Call the bank',
      { title: 'Call the bank', minutes: 15 },
      { done: addDays(today, -2), flaggedDread: true, expected: 8, felt: 4 },
    ),
    sample(
      'Open the tax letter',
      { title: 'Open the tax letter', minutes: 5 },
      { done: addDays(today, -4), flaggedDread: true, expected: 10, felt: 4 },
    ),
    sample('Lease clause', { title: 'Check the lease clause', minutes: 20, waitingOn: 'Sam' }),
  ],
  tray: ['Renew the gym, or cancel it?', 'Idea: do invoices every Friday'],
  appointments: [
    { day: today, time: '09:30', title: 'Team call', minutes: null },
    { day: today, time: '13:00', title: 'Lunch with Sam', minutes: null },
    { day: today, time: '14:30', title: 'Physio, 30 minutes', minutes: null },
  ],
    progress: { timber: 9, stone: 3, lastOpened: addDays(today, -1), energy: 'normal', energyDay: today, comebackPaid: true },
  });

const store = query.has('empty') ? new MemoryStore() : sampleStore(sampleTimer(query.get('timer')), query.has('tidy'));
const look = {
  ...DEFAULT_SETTINGS.look,
  layout: (query.get('layout') as LayoutId | null) ?? DEFAULT_SETTINGS.look.layout,
  theme: query.get('theme') ?? DEFAULT_SETTINGS.look.theme,
};

/** The answer to the tidy question, kept for as long as the page is open. */
let tidyConsent = NO_TIDY_CONSENT;

const session = new FocusSession(
  store,
  {
    now: () => new Date(),
    notify: (title, body) => console.info(`[notify] ${title}: ${body}`),
    openTask: (id) => console.info(`[open note] ${id}`),
    openNote: (path) => console.info(`[open note] ${path}`),
    saveLook: () => undefined,
    assistant: () => null,
    timerStarted: (seconds) => console.info(`[timer started] ${seconds}s`),
    outside: async () => ({ outside: { appointments: [], allDay: [] }, unread: 0 }),
    calendarConnected: () => false,
    connectCalendar: () => undefined,
    planHours: () => ({ from: DEFAULT_SETTINGS.dayStart, until: DEFAULT_SETTINGS.hardStop }),
    version: () => PREVIEW_VERSION,
    tidyConsent: () => tidyConsent,
    saveTidyConsent: (consent) => {
      tidyConsent = consent;
    },
  },
  look,
);

render(<App session={session} hardStop={DEFAULT_SETTINGS.hardStop} />, document.getElementById('app') as HTMLElement);
void session.open().then(() => {
  if (query.get('mode') === 'full') session.setMode('full');
});
