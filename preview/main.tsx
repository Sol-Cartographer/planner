/**
 * The browser preview: the real screens running on sample data held in memory.
 * It exists so the look and the flow can be checked without opening Obsidian.
 * Nothing here ships in the plugin.
 *
 * Query parameters choose the starting look, for example
 * `?layout=cove&theme=fig&mode=full`. `?empty=1` starts with no data at all,
 * which is what a new user sees.
 */
import { render } from 'preact';

import { addDays, toDay } from '../src/core/dates.ts';
import { newTask } from '../src/core/tasks.ts';
import type { Task, TaskDraft } from '../src/core/types.ts';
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

const sampleStore = () =>
  new MemoryStore({
  tasks: [
    sample('Reply to the landlord', {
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
    { day: today, time: '09:30', title: 'Team call' },
    { day: today, time: '13:00', title: 'Lunch with Sam' },
    { day: today, time: '14:30', title: 'Physio, 30 minutes' },
  ],
    progress: { timber: 9, stone: 3, lastOpened: addDays(today, -1), energy: 'normal', energyDay: today, comebackPaid: true },
  });

const store = query.has('empty') ? new MemoryStore() : sampleStore();
const look = {
  ...DEFAULT_SETTINGS.look,
  layout: (query.get('layout') as LayoutId | null) ?? DEFAULT_SETTINGS.look.layout,
  theme: query.get('theme') ?? DEFAULT_SETTINGS.look.theme,
};

const session = new FocusSession(
  store,
  {
    now: () => new Date(),
    notify: (title, body) => console.info(`[notify] ${title}: ${body}`),
    openTask: (id) => console.info(`[open note] ${id}`),
    openNote: (path) => console.info(`[open note] ${path}`),
    saveLook: () => undefined,
    assistant: () => null,
  },
  look,
);

render(<App session={session} hardStop={DEFAULT_SETTINGS.hardStop} />, document.getElementById('app') as HTMLElement);
void session.open().then(() => {
  if (query.get('mode') === 'full') session.setMode('full');
});
