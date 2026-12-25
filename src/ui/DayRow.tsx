import { spanText } from '../core/anchor.ts';
import { timeOf } from '../core/dayplan.ts';
import type { DayRow as RowOfDay } from '../core/dayrows.ts';
import { toCard } from '../core/run.ts';
import { lengthOfRow, placeOf, rowHeight, taskNote } from './dayformat.ts';
import type { Place } from './dayformat.ts';
import { useOwnId } from './ownid.ts';
import { RUN_CARD_WORDS } from './runcards.ts';
import type { FocusSession, SessionState } from './session.ts';

type RowKind<K extends RowOfDay['kind']> = Extract<RowOfDay, { kind: K }>;

interface RowProps<R = RowOfDay> {
  row: R;
  place: Place;
  /** The id of the row's time, which is read out with whatever can be pressed. */
  timeId: string;
  state: SessionState;
  session: FocusSession;
}

/** One line of the day: its time at the left, and what it is. */
export function DayRow({ row, now, state, session }: { row: RowOfDay; now: number | null; state: SessionState; session: FocusSession }) {
  const timeId = useOwnId();
  const place = placeOf(row, now);
  const props = { place, timeId, state, session };
  const height = place === 'behind' ? undefined : { minHeight: `${rowHeight((row.end ?? row.start) - row.start)}px` };
  return (
    <li class="day__row" data-fixed={row.kind === 'appointment'} style={height}>
      <span class="day__time" id={timeId}>
        {place === 'on' ? <strong>Now</strong> : timeOf(row.start)}
      </span>
      {row.kind === 'free' && <Free row={row} {...props} />}
      {row.kind === 'block' && (row.standing === 'done' ? <Finished row={row} {...props} /> : <Planned row={row} {...props} />)}
      {row.kind === 'appointment' && (row.outside ? <FromCalendar row={row} {...props} /> : <Own row={row} {...props} />)}
    </li>
  );
}

function Free({ row: { start, end }, timeId, state, session }: RowProps<RowKind<'free'>>) {
  return (
    <button type="button" class="day__free" aria-describedby={timeId} onClick={() => session.day.openGap({ day: state.dayShown, start, end })}>
      <span class="day__name">Free, {spanText(end - start)}</span>
      <Glyph shape="add" />
    </button>
  );
}

function Planned(props: RowProps<RowKind<'block'>>) {
  const { row, place, timeId, state, session } = props;
  const { block, task } = row;
  const isOn = place === 'on';
  return (
    <div class="day__block" data-on={isOn}>
      <button type="button" class="day__open" aria-describedby={timeId} onClick={() => session.day.openBlock(block)}>
        <span class="day__words">
          <span class="day__name">{task.title}</span>
          {!isOn && <Length {...props} />}
          {/* It is not raised any more, and something else has to say that it can be opened. */}
          {place === 'behind' && <Glyph shape="into" />}
        </span>
        {place !== 'behind' && <span class="focus-small">{isOn ? toCard(task, 'main').step : taskNote(task, state.look.parts.minis)}</span>}
      </button>
      {isOn && (
        <div class="day__start">
          <StartKey {...props} />
          <Length {...props} />
        </div>
      )}
    </div>
  );
}

function StartKey({ row: { task }, state, session }: RowProps<RowKind<'block'>>) {
  if (!session.canShowCard(task.id)) return null;
  return (
    <button type="button" class="focus-key focus-key--accent" onClick={() => session.startCard(task.id)}>
      {state.phase === 'card' ? 'Start' : RUN_CARD_WORDS.backToIt}
    </button>
  );
}

function Finished({ row }: RowProps<RowKind<'block'>>) {
  return (
    <div class="day__finished">
      <span class="day__name">{row.task.title}</span>
      <span class="day__length">Done</span>
      <Glyph shape="tick" />
    </div>
  );
}

function Own(props: RowProps<RowKind<'appointment'>>) {
  const { row, timeId, session } = props;
  return (
    <details class="day__own">
      <summary class="day__words" aria-describedby={timeId}>
        <span class="day__name">{row.appointment.title}</span>
        <Length {...props} />
        <Glyph shape="open" />
      </summary>
      <button type="button" class="focus-link" onClick={() => void session.day.removeAppointment(row.appointment)}>
        Take it off the day
      </button>
    </details>
  );
}

function FromCalendar(props: RowProps<RowKind<'appointment'>>) {
  return (
    <div class="day__outside">
      <span class="day__name">{props.row.appointment.title}</span>
      <Length {...props} />
      <Glyph shape="calendar" label="From your calendar" />
    </div>
  );
}

function Length({ row, place, state }: RowProps<RowKind<'block' | 'appointment'>>) {
  const length = lengthOfRow(row, place, state.look.parts.length);
  return length === '' ? null : <span class="day__length">{length}</span>;
}

const GLYPHS = {
  add: 'M8 3v10M3 8h10',
  into: 'M6 4l4 4-4 4',
  open: 'M4 6l4 4 4-4',
  tick: 'M4 8.5l2.7 2.7L12 5.5',
  calendar: 'M2.5 6.5h11M5.5 1.5v3M10.5 1.5v3M4.5 3h7a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
};

function Glyph({ shape, label }: { shape: keyof typeof GLYPHS; label?: string }) {
  const said = label === undefined ? { 'aria-hidden': true } : { role: 'img' as const, 'aria-label': label };
  return (
    <svg class="day__glyph" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" {...said}>
      <path d={GLYPHS[shape]} />
    </svg>
  );
}
