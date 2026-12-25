import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import type { Day } from '../core/types.ts';
import { calendarDays, dayName } from './dayformat.ts';
import type { FocusSession, SessionState } from './session.ts';

/** Radio buttons of one name are one choice, so each strip gets a name of its own. `useId` begins anew in every tab. */
let strips = 0;

/**
 * The days that can be looked at and planned, in a strip that scrolls inside itself. They are radio
 * buttons, so that the arrow keys go from day to day and one press of Tab passes all fourteen.
 */
export function DayStrip({ state, session }: { state: SessionState; session: FocusSession }) {
  const { today, dayShown } = state;
  const [name] = useState(() => `focus-day-${(strips += 1)}`);
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    strip.current?.querySelector(':checked')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [dayShown]);

  const holdsSomething = (day: Day) => session.day.rows(day).some((row) => row.kind !== 'free');
  return (
    <div class="focus-switch day__strip" role="radiogroup" aria-label="Day" ref={strip}>
      {calendarDays(today).map((day) => (
        <label key={day} class="focus-switch__side">
          <input type="radio" name={name} checked={day === dayShown} onChange={() => session.day.show(day)} />
          {dayName(day, today)}
          {holdsSomething(day) && <span class="day__mark" role="img" aria-label="with something on it" />}
        </label>
      ))}
    </div>
  );
}
