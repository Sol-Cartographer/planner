import { AddAppointment } from './AddAppointment.tsx';
import { Brand } from './calm/Face.tsx';
import { anchorLine, useSession } from './calm/model.ts';
import { longDate } from './dayformat.ts';
import { DayOffer } from './DayOffer.tsx';
import { DayRows } from './DayRows.tsx';
import { DayStrip } from './DayStrip.tsx';
import { ModeSwitch } from './parts.tsx';
import type { FocusSession } from './session.ts';

/**
 * The day, for someone who does not feel time passing: what is on now, what comes next and how much room
 * there is. It is the same screen in all six designs.
 */
export function Day({ session, hardStop }: { session: FocusSession; hardStop: string }) {
  const state = useSession(session);
  const { dayShown, today, outside } = state;
  const anchor = dayShown === today ? anchorLine(state, hardStop) : null;
  const allDay = outside.allDay.filter(({ day }) => day === dayShown);

  return (
    <div class="day">
      <header class="day__top">
        <div class="day__brand">
          <Brand />
          <button type="button" class="focus-link day__look" onClick={() => session.openSheet('look')}>
            Look
          </button>
        </div>
        <ModeSwitch mode={state.mode} onChange={(mode) => session.setMode(mode)} />
      </header>

      <DayStrip state={state} session={session} />

      <div class="day__board">
        <section class="day__plan">
          <div>
            <h1 class="day__title">{longDate(dayShown)}</h1>
            {allDay.length > 0 && <p class="focus-small">All day: {allDay.map(({ title }) => title).join(' · ')}</p>}
            {anchor && <p class="focus-small">{anchor}</p>}
          </div>
          <DayOffer state={state} session={session} />
          <DayRows state={state} session={session} />
        </section>

        <div class="day__aside">
          <AddAppointment state={state} session={session} />
          <CalendarLine unread={state.unreadCalendars} session={session} />
        </div>
      </div>
    </div>
  );
}

function CalendarLine({ unread, session }: { unread: number; session: FocusSession }) {
  if (!session.calendarConnected) {
    return (
      <button type="button" class="focus-link" onClick={() => session.connectCalendar()}>
        Show my own calendar here
      </button>
    );
  }
  if (unread === 0) return null;
  return <p class="focus-small">{unread === 1 ? 'One calendar' : 'Some calendars'} could not be read just now.</p>;
}
