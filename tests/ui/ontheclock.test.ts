import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { onTheClock } from '../../src/ui/ontheclock.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import { QUICK, TOMORROW, URGENT, openSession, settle } from './sessions.ts';

const appointment = (time: string, title: string, day = TODAY) => ({ day, time, title, minutes: null });
const block = (time: string, taskId: string) => ({ day: TODAY, time, minutes: 30, taskId });

/** At noon: one plan went by untouched, everything else but the team call is still to come. */
async function openDay(): Promise<FocusSession> {
  const { session } = await openSession({
    tasks: [URGENT, QUICK],
    appointments: [appointment('16:00', 'Dentist'), appointment('9:00', 'Team call'), appointment('08:00', 'Lunch', TOMORROW)],
    outside: { appointments: [appointment('15:00', 'School run')], allDay: [] },
    blocks: [block('10:00', 'quick'), block('14:00', 'urgent')],
  });
  await settle();
  return session;
}

const linesOf = (session: FocusSession) => onTheClock(session).map(({ time, title, kind }) => `${time} ${title}, ${kind}`);

describe('the short list of today', () => {
  it('has all three kinds in order of time, and leaves a plan that went by untouched alone', async () => {
    const session = await openDay();
    assert.deepEqual(linesOf(session), [
      '09:00 Team call, Appointment',
      '14:00 Urgent, Planned',
      '15:00 School run, Calendar',
      '16:00 Dentist, Appointment',
    ]);
  });

  it('has no plans in it while the day is switched off', async () => {
    const session = await openDay();
    const { look } = session.getState();
    session.setLook({ ...look, parts: { ...look.parts, day: false } });
    assert.deepEqual(linesOf(session), ['09:00 Team call, Appointment', '15:00 School run, Calendar', '16:00 Dentist, Appointment']);
  });
});
