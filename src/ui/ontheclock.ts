import { timeOf } from '../core/dayplan.ts';
import type { FocusSession } from './session.ts';

/** Something with a time today, and in a word what it is. */
export interface ClockLine {
  time: string;
  title: string;
  kind: 'Appointment' | 'Calendar' | 'Planned' | 'Done';
}

/** Today's things in order of time, for the short lists outside the Day screen. A plan that went by untouched is not brought up again. */
export function onTheClock(session: FocusSession): ClockLine[] {
  const { today, look } = session.getState();
  return session.day.rows(today).flatMap((row): ClockLine[] => {
    const time = timeOf(row.start);
    if (row.kind === 'appointment') return [{ time, title: row.appointment.title, kind: row.outside ? 'Calendar' : 'Appointment' }];
    if (row.kind === 'free' || row.standing === 'gone' || !look.parts.day) return [];
    return [{ time, title: row.task.title, kind: row.standing === 'done' ? 'Done' : 'Planned' }];
  });
}
