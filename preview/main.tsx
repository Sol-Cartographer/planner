/**
 * The browser preview: the real screens over sample data held in memory, to see the look and the flow
 * without opening Obsidian. Nothing here ships in the plugin.
 *
 * The address chooses what it opens with, for example `?layout=cove&theme=fig&mode=day&at=10:40`:
 *
 *   layout, theme   the look
 *   look            a whole look, as "Copy this look" gives it
 *   size            the text size, such as 1.3
 *   off             the parts that are switched off, such as `urgency,day`
 *   around          the theme Obsidian is pretended to show: `light`, `dark`, or `odd` for one that is hard to
 *                   read; without it there is no Obsidian, and a look follows the device
 *   bar             how much of the foot Obsidian's status bar is pretended to cover, in pixels, such as 27
 *   mode            `calm`, `day` or `full`
 *   at              what time it is, as HH:MM; the clock runs on from there
 *   empty=1         no data at all and no calendar, which is what a new person sees
 *   calendar        `none` when nothing is connected, `broken` when what is connected cannot be read
 *   keepgoing       how many minutes Keep going runs, as if that was set; without it, it grows
 *   start           how many minutes Start usually runs
 *   heap            something is typed under "Empty your head" already, and a pretended assistant finds so many tasks in it,
 *                   such as 7, or `fails`
 *   caught          how many thoughts were caught on the way to a win, such as 2; the win is on screen
 *   timer           as if the planner was closed while a timer ran: `running`, `expired` half an hour
 *                   ago, or `old`, so long ago that the question only says "earlier"
 *   tidy=1          a vault from before the tidy, so that the tidy question is asked
 *   rings=unset     as if the shortcut had not set what is planned, which the Day says; its key pretends to run it
 *   timber, stone   what has been earned, such as `timber=60`; the islands are built from it
 */
import { render } from 'preact';

import { addDays, toDay } from '../src/core/dates.ts';
import { listOf } from '../src/core/rings.ts';
import { cleanTimer } from '../src/core/tasks.ts';
import { NO_TIDY_CONSENT } from '../src/core/tidy.ts';
import { DEFAULT_PROGRESS } from '../src/core/types.ts';
import type { Outside } from '../src/core/types.ts';
import { obsidianSurroundings } from '../src/obsidian/surroundings.ts';
import { DEFAULT_SETTINGS } from '../src/settings.ts';
import type { LayoutId, Look, PartsLook } from '../src/settings.ts';
import { MemoryStore } from '../src/store/memory.ts';
import type { MemorySeed } from '../src/store/memory.ts';
import { App } from '../src/ui/App.tsx';
import { Draft } from '../src/ui/draft.ts';
import { lookFromText } from '../src/ui/looktext.ts';
import { PARTS } from '../src/ui/lookwords.ts';
import { RingList } from '../src/ui/ringlist.ts';
import { FocusSession } from '../src/ui/session.ts';
import { pretendObsidian, pretendStatusBar } from './around.ts';
import { shiftTo } from './clock.ts';
import { pretendedHeap } from './heap.ts';
import { CAUGHT, sampleCalendar, sampleSeed } from './samples.ts';

/** As often as Obsidian does it. */
const BEAT_MS = 30_000;

/** The preview answers the tidy question under this version, as there is no manifest here to read one from. */
const PREVIEW_VERSION = 'preview';

const NOTHING_OUTSIDE: Outside = { appointments: [], allDay: [] };

const query = new URLSearchParams(location.search);
const isEmpty = query.has('empty');
const calendar = query.get('calendar') ?? (isEmpty ? 'none' : 'sample');

const clockShift = shiftTo(query.get('at'));
const now = () => new Date(Date.now() + clockShift);
const openedAt = now();

const seed: MemorySeed = isEmpty ? {} : sampleSeed(openedAt, { timer: query.get('timer'), untidy: query.has('tidy') });
const earned = seed.progress ?? DEFAULT_PROGRESS;
const progress = { ...earned, timber: Number(query.get('timber') ?? earned.timber), stone: Number(query.get('stone') ?? earned.stone) };
const store = new MemoryStore({ ...seed, progress });

const partsOff = (query.get('off') ?? '').split(',');
const given: Look = { ...DEFAULT_SETTINGS.look, ...lookFromText(query.get('look') ?? '') };
const look: Look = {
  ...given,
  layout: (query.get('layout') as LayoutId | null) ?? given.layout,
  theme: query.get('theme') ?? given.theme,
  size: Number(query.get('size') ?? given.size),
  parts: Object.fromEntries(PARTS.map(({ id }) => [id, !partsOff.includes(id)])) as unknown as PartsLook,
};

let tidyConsent = NO_TIDY_CONSENT;

const heap = query.has('heap') ? pretendedHeap(query.get('heap') ?? '', toDay(openedAt)) : null;
let { heapWay } = DEFAULT_SETTINGS;

const around = query.get('around');
if (around !== null) pretendObsidian(around);
if (query.has('bar')) pretendStatusBar(Number(query.get('bar')));
const deviceIsDark = matchMedia('(prefers-color-scheme: dark)');

const isUnset = query.get('rings') === 'unset';
if (isUnset) store.rings.list = listOf([{ when: `${addDays(toDay(openedAt), 1)} 11:20`, title: 'Haircut at 11:30', alarm: true, link: '' }]);
const rings: RingList = new RingList({
  store,
  now,
  settings: () => ({ ...DEFAULT_SETTINGS, rings: { ...DEFAULT_SETTINGS.rings, on: true } }),
  state: () => session.getState(),
  isSeen: () => true,
  timer: () => session.running,
  runShortcut: () => {
    store.rings.receipt = store.rings.list;
    rings.comeBack();
  },
});

const session = new FocusSession(
  store,
  {
    now,
    notify: (title, body) => console.info(`[notify] ${title}: ${body}`),
    openTask: (id) => console.info(`[open note] ${id}`),
    openNote: (path) => console.info(`[open note] ${path}`),
    draft: new Draft('', () => undefined),
    heap: new Draft(heap?.text ?? '', () => undefined),
    heapWay: () => heapWay,
    saveHeapWay: (way) => {
      heapWay = way;
    },
    saveLook: () => undefined,
    assistant: () => heap?.assistant ?? null,
    timerStarted: (seconds) => console.info(`[timer started] ${seconds}s`),
    outside: async () => ({
      outside: calendar === 'none' || calendar === 'broken' ? NOTHING_OUTSIDE : sampleCalendar(openedAt),
      unread: calendar === 'broken' ? 1 : 0,
    }),
    calendarConnected: () => calendar !== 'none',
    connectCalendar: () => console.info('[connect a calendar] opens the settings page'),
    planHours: () => ({ from: DEFAULT_SETTINGS.dayStart, until: DEFAULT_SETTINGS.hardStop }),
    startMinutes: () => Number(query.get('start') ?? DEFAULT_SETTINGS.startMinutes),
    keepGoingMinutes: () => cleanTimer(Number(query.get('keepgoing'))),
    version: () => PREVIEW_VERSION,
    tidyConsent: () => tidyConsent,
    saveTidyConsent: (consent) => {
      tidyConsent = consent;
    },
    surroundings: () => (around === null ? { dark: deviceIsDark.matches, theme: null } : obsidianSurroundings()),
    openSettings: () => console.info('[settings] opens the settings page'),
    ...(isUnset && { rings }),
  },
  look,
);

const draw = () => render(<App session={session} hardStop={DEFAULT_SETTINGS.hardStop} page={document} />, document.getElementById('app') as HTMLElement);
draw();
deviceIsDark.addEventListener('change', draw);
setInterval(() => void session.beat(), BEAT_MS);
void session.open().then(async () => {
  if (query.has('caught')) {
    // The card has to be drawn before it is won, or the win does not know what was on it.
    await new Promise((drawn) => setTimeout(drawn, 100));
    session.start();
    for (const thought of CAUGHT.slice(0, Number(query.get('caught')))) await session.capture(thought);
    await session.didIt();
  }
  const mode = query.get('mode');
  if (mode === 'day' || mode === 'full') session.setMode(mode);
});
