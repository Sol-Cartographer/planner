/**
 * The iPhone app on a pretended phone, and beside it what that phone holds: the pings that wait, the widget, the timer on
 * the Lock Screen. For seeing what a phone would do, without one. The address chooses what it opens with:
 *
 *   sample=1   the preview's sample tasks; without it the phone is empty, as for a new person
 *   at         what time it is, as HH:MM; the clock runs on from there
 *   w, h       the size of the screen, 393 by 852 unless given
 *   layout, theme   a look to begin with
 */
import { render } from 'preact';

import type { Allowed, PingKey } from '../src/app/phone.ts';
import { PretendPhone } from '../src/app/pretendphone.ts';
import { start } from '../src/app/start.tsx';
import { toDay } from '../src/core/dates.ts';
import type { Ping } from '../src/core/pings.ts';
import type { WidgetEntry } from '../src/core/widget.ts';
import type { MemorySeed } from '../src/store/memory.ts';
import { MemoryFiles } from '../src/store/memoryfiles.ts';
import { blockLine } from '../src/store/plannote.ts';
import { newNote } from '../src/store/tasknote.ts';
import { appointmentLine } from '../src/store/vaultnotes.ts';
import { shiftTo } from './clock.ts';
import { sampleCalendar, sampleSeed } from './samples.ts';

const HALF_AN_HOUR_MS = 30 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SMALL_SCREEN_HEIGHT = 700;

const TAP: ReadonlyArray<{ key: PingKey; label: string }> = [{ key: 'open', label: 'Tap it' }];
const TAP_OR_KEYS: typeof TAP = [
  ...TAP,
  { key: 'start', label: 'Start' },
  { key: 'later', label: 'Later' },
  { key: 'notToday', label: 'Not today' },
];

const query = new URLSearchParams(location.search);
let shift = shiftTo(query.get('at'));
/** The phone's clock. The app's own stands still while the app is away, as everything in it does on a real phone. */
const now = () => new Date(Date.now() + shift);
let leftAt: Date | null = null;

const sampleNotes = notesOf(sampleSeed(now(), { timer: null, untidy: false }));
const phone = new PretendPhone(new MemoryFiles(query.has('sample') ? sampleNotes : {}));
phone.calendar = sampleCalendar(now());
// Less than there is, so that the choice can be seen on the Day screen.
phone.calendarToPick = { ...phone.calendar, allDay: [] };
phone.folderToPick = { name: 'Focus', files: new MemoryFiles(sampleNotes) };
const look = { ...(query.has('layout') && { layout: query.get('layout') }), ...(query.has('theme') && { theme: query.get('theme') }) };
phone.settings = JSON.stringify({ look });

const screen = document.getElementById('app') as HTMLElement;
const height = Number(query.get('h') ?? 852);
screen.style.width = `${query.get('w') ?? 393}px`;
screen.style.height = `${height}px`;
screen.toggleAttribute('data-small', height < SMALL_SCREEN_HEIGHT);

void start(phone, screen, () => leftAt ?? now());
const drawBeside = () => render(<Beside />, document.getElementById('beside') as HTMLElement);
drawBeside();
setInterval(drawBeside, 500);

/** The sample data as the notes the app finds in its folder. */
function notesOf({ tasks = [], appointments = [], blocks = [], tray = [] }: MemorySeed): Record<string, string> {
  const list = (lines: string[]) => lines.map((line) => `${line}\n`).join('');
  return {
    ...Object.fromEntries(tasks.map((task) => [`${task.done === null ? 'tasks' : 'archive'}/${task.id}.md`, newNote(task)])),
    'appointments.md': list(appointments.map(appointmentLine)),
    'plan.md': list(blocks.map(blockLine)),
    'tray.md': list(tray.map((thought) => `- ${thought}`)),
  };
}

function leave(): void {
  leftAt = now();
  phone.leave();
  screen.toggleAttribute('data-away', true);
}

function comeBack(): void {
  leftAt = null;
  phone.comeBack();
  screen.toggleAttribute('data-away', false);
}

function letPass(milliseconds: number): void {
  shift += milliseconds;
  phone.passTo(now());
  // On screen the app keeps up by itself, but only within half a minute.
  if (!leftAt) phone.tell({ name: 'front' });
}

/** A ping has to ring before it can be pressed, so the clock goes on to its time. */
function press(ping: Ping, key: PingKey): void {
  letPass(Math.max(0, Date.parse(`${ping.day}T${ping.time}`) - now().getTime()));
  const opensApp = key === 'open' || key === 'start';
  if (opensApp && leftAt) comeBack();
  phone.press(ping, key, now());
}

/** The widget opens the app at an address of its own. */
function openAt(url: string): void {
  if (leftAt) comeBack();
  phone.tell({ name: 'opened', url });
}

function setPings(allowed: Allowed): void {
  phone.pingsAllowed = allowed;
  phone.tell({ name: 'front' });
}

function Beside() {
  phone.passTo(now());
  // The copy to bring back is the last one that was saved here.
  phone.copyToPick = phone.shared?.text ?? 'A file that is no copy.';
  return (
    <>
      <h2>
        {now().toLocaleTimeString('en-GB')}, {leftAt ? 'Focus is not on the screen' : 'Focus is on the screen'}
      </h2>
      <button type="button" onClick={leftAt ? comeBack : leave}>
        {leftAt ? 'Come back' : 'Go away'}
      </button>
      <button type="button" onClick={() => letPass(HALF_AN_HOUR_MS)}>
        Let half an hour pass
      </button>
      <button type="button" onClick={() => letPass(ONE_DAY_MS)}>
        Let a day pass
      </button>
      <button type="button" onClick={() => phone.catchThought('Call the vet')}>
        Say “Call the vet” to it
      </button>

      <h2>When the phone asks, the person says</h2>
      <Choice options={['yes', 'no']} chosen={phone.says} onChoose={(says) => (phone.says = says)} />
      <h2>What the phone’s settings say about pings</h2>
      <Choice options={['notAsked', 'yes', 'no']} chosen={phone.pingsAllowed} onChoose={setPings} />

      <h2>On the Lock Screen</h2>
      {phone.timer && (
        <p>
          <strong>{timeLeft(phone.timer.endsAt)}</strong> {phone.timer.title}: {phone.timer.step} {!phone.timer.ring && 'It will not ring.'}
        </p>
      )}
      {phone.rung.length > 0 && <Pings pings={phone.rung} />}
      {!phone.timer && phone.rung.length === 0 && <p>Nothing.</p>}

      <h2>The widget</h2>
      <Widget entry={onShow(phone.widget)} />
      <button type="button" onClick={() => openAt('focus://open')}>
        Tap it
      </button>
      <button type="button" onClick={() => openAt('focus://open?screen=capture')}>
        Its key for a thought
      </button>

      <h2>Pings that wait: {phone.pings.length}</h2>
      <Pings pings={phone.pings} />
    </>
  );
}

function Choice<Option extends string>({ options, chosen, onChoose }: { options: Option[]; chosen: Option; onChoose: (option: Option) => void }) {
  return (
    <div role="group">
      {options.map((option) => (
        <button type="button" aria-pressed={option === chosen} onClick={() => onChoose(option)}>
          {option}
        </button>
      ))}
    </div>
  );
}

function Pings({ pings }: { pings: Ping[] }) {
  return (
    <ul>
      {pings.map((ping) => (
        <li key={ping.id}>
          {ping.day === toDay(now()) ? '' : `${ping.day} `}
          {ping.time} <strong>{ping.title}</strong> {ping.body}
          <div>
            {(ping.taskId === null ? TAP : TAP_OR_KEYS).map(({ key, label }) => (
              <button type="button" onClick={() => press(ping, key)}>
                {label}
              </button>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Widget({ entry }: { entry: WidgetEntry | undefined }) {
  return (
    <div class="widget">
      {entry?.label && <small>{entry.label}</small>}
      <strong>{entry?.title}</strong>
      <span>{entry?.step}</span>
      <small>{entry?.ahead}</small>
    </div>
  );
}

function onShow(entries: readonly WidgetEntry[]): WidgetEntry | undefined {
  const moment = `${toDay(now())} ${now().toTimeString().slice(0, 5)}`;
  return entries.filter(({ day, time }) => `${day} ${time}` <= moment).at(-1);
}

function timeLeft(endsAt: string): string {
  const seconds = Math.round((Date.parse(endsAt) - now().getTime()) / 1000);
  return seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'Time is up';
}
