import { timeOf } from '../core/dayplan.ts';
import type { DayRow as Row } from '../core/dayrows.ts';
import { DayRow } from './DayRow.tsx';
import { daySentence, placeOf } from './dayformat.ts';
import { DoneTodayLink } from './DoneToday.tsx';
import type { FocusSession, SessionState } from './session.ts';

/** The day in order of time: what is over, folded away, then the present minute, then what is on and what comes. */
export function DayRows({ state, session }: { state: SessionState; session: FocusSession }) {
  const isToday = state.dayShown === state.today;
  const now = isToday ? state.minute : null;
  const rows = session.day.rows();
  const behind = rows.filter((row) => placeOf(row, now) === 'behind');
  const ahead = rows.filter((row) => !behind.includes(row));
  const sentence = daySentence(rows, now);
  const draw = (row: Row) => <DayRow key={keyOf(row)} row={row} now={now} state={state} session={session} />;

  return (
    <>
      {(behind.length > 0 || (isToday && session.doneToday.length > 0)) && (
        <div class="day__back">
          <DoneTodayLink session={session} />
          {behind.length > 0 && (
            <details class="day__earlier">
              <summary class="focus-link">Earlier today</summary>
              <ul>{behind.map(draw)}</ul>
            </details>
          )}
        </div>
      )}
      {now !== null && (
        <p class="day__now">
          <span class="focus-brand__lamp" aria-hidden="true" />
          {timeOf(now)}
        </p>
      )}
      {sentence && <p class="focus-small">{sentence}</p>}
      {ahead.length > 0 && <ul class="day__ahead">{ahead.map(draw)}</ul>}
    </>
  );
}

function keyOf(row: Row): string {
  switch (row.kind) {
    case 'free':
      // While it is on, its start moves with the clock.
      return `free until ${row.end}`;
    case 'block':
      return `${row.block.time} ${row.block.taskId}`;
    case 'appointment':
      return `${row.appointment.time} ${row.appointment.title}`;
  }
}
