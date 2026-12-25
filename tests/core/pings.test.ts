import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HEADS_UP_MINUTES } from '../../src/core/alerts.ts';
import { addDays } from '../../src/core/dates.ts';
import { MOST_PINGS, againAt, pingsAhead, timerPing } from '../../src/core/pings.ts';
import type { PingInput } from '../../src/core/pings.ts';
import { newSavedTimer } from '../../src/core/timer.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const TOMORROW = addDays(TODAY, 1);
const TEN = 10 * 60;

const TAX = makeTask({ id: 'tax', title: 'Tax return', step: 'Find last year’s return.' });
const TAX_BLOCK: Block = { day: TODAY, time: '14:00', minutes: 45, taskId: 'tax' };
const DENTIST: Appointment = { day: TODAY, time: '15:00', title: 'Dentist', minutes: null };

/** A morning with nothing planned, no hard stop, no word a day and no timer. */
function pings(changes: Partial<PingInput> = {}) {
  const nothing: PingInput = { today: TODAY, minute: TEN, appointments: [], blocks: [], tasks: [TAX], hardStop: '', dailyWordAt: '', timer: null };
  return pingsAhead({ ...nothing, ...changes });
}

function times(changes: Partial<PingInput>): string[] {
  return pings(changes).map(({ day, time }) => `${day} ${time}`);
}

/** A timer on the tax return from this time today, for this many minutes. */
function timerFrom(hours: number, minutes: number, length: number) {
  return newSavedTimer('tax', 'start', new Date(2026, 11, 15, hours, minutes, 30), length * 60, null);
}

describe('pingsAhead', () => {
  it('has none when nothing has a time', () => {
    assert.deepEqual(pings(), []);
  });

  it('gives an appointment a heads-up and one at its time, without keys', () => {
    assert.deepEqual(
      pings({ appointments: [DENTIST] }).map(({ time, title, body, taskId }) => [time, title, body, taskId]),
      [
        ['14:50', `In ${HEADS_UP_MINUTES} minutes`, 'Dentist', null],
        ['15:00', 'Now', 'Dentist', null],
      ],
    );
  });

  it('gives a block one ping, which names the first step and its task', () => {
    const [ping, ...more] = pings({ blocks: [TAX_BLOCK] });
    assert.deepEqual(more, []);
    assert.deepEqual(
      [ping?.time, ping?.title, ping?.body, ping?.taskId],
      ['14:00', 'Planned for now: Tax return', 'First: Find last year’s return.', 'tax'],
    );
  });

  it('has none for a block whose task cannot be worked on that day', () => {
    const cannot = { done: { done: TODAY }, 'put off': { reviewOn: TOMORROW }, waiting: { waitingOn: 'Sam' } };
    for (const [why, changes] of Object.entries(cannot)) {
      assert.deepEqual(pings({ blocks: [TAX_BLOCK], tasks: [{ ...TAX, ...changes }] }), [], why);
    }
  });

  it('comes in order of time, over the days', () => {
    const early: Block = { ...TAX_BLOCK, day: TOMORROW, time: '8:15' };
    assert.deepEqual(times({ appointments: [DENTIST], blocks: [early, TAX_BLOCK] }), [
      `${TODAY} 14:00`,
      `${TODAY} 14:50`,
      `${TODAY} 15:00`,
      `${TOMORROW} 08:15`,
    ]);
  });

  it('leaves out what is over, and what is due this very minute', () => {
    const past = { ...DENTIST, time: '09:00' };
    const now = { ...DENTIST, time: '10:00' };
    const soon = { ...DENTIST, time: '10:05' };
    assert.deepEqual(times({ appointments: [past, now, soon] }), [`${TODAY} 10:05`]);
  });

  it('gives no heads-up on the day before', () => {
    assert.deepEqual(times({ appointments: [{ ...DENTIST, day: TOMORROW, time: '00:05' }] }), [`${TOMORROW} 00:05`]);
  });

  it('says the hard stop today, and on no other day', () => {
    assert.deepEqual(times({ hardStop: '17:30' }), [`${TODAY} 17:30`]);
  });

  it('gives the word a day the keys of the task it offers', () => {
    assert.deepEqual(
      pings({ dailyWordAt: '09:30' }).map(({ day, time, taskId }) => [day, time, taskId]),
      [[TOMORROW, '09:30', 'tax'], [addDays(TODAY, 2), '09:30', 'tax'], [addDays(TODAY, 3), '09:30', null]],
    );
  });

  for (const [what, changes, isLeftOut] of [
    ['an appointment', { appointments: [{ ...DENTIST, day: TOMORROW }] }, true],
    ['a planned time', { blocks: [{ ...TAX_BLOCK, day: TOMORROW }] }, true],
    ['time for a task that is gone, which does not ring', { blocks: [{ ...TAX_BLOCK, day: TOMORROW, taskId: 'gone' }] }, false],
  ] as const) {
    it(`${isLeftOut ? 'has no' : 'has the'} word a day on a day with ${what}`, () => {
      const words = pings({ dailyWordAt: '09:30', ...changes }).filter(({ time }) => time === '09:30');
      assert.equal(words.some(({ day }) => day === TOMORROW), !isLeftOut);
    });
  }

  it('leaves the end of a timer to the timer', () => {
    assert.deepEqual(pings({ timer: timerFrom(10, 0, 5) }), []);
  });

  it('does not say it is time for the task that is being worked on', () => {
    const during: Block = { ...TAX_BLOCK, time: '10:15' };
    const after: Block = { ...TAX_BLOCK, time: '11:00' };
    assert.deepEqual(times({ blocks: [during, after], timer: timerFrom(10, 0, 25) }), [`${TODAY} 11:00`]);
  });

  it('still says so of another task', () => {
    const other = makeTask({ id: 'rent' });
    const during: Block = { ...TAX_BLOCK, time: '10:15', taskId: 'rent' };
    assert.deepEqual(times({ blocks: [during], tasks: [TAX, other], timer: timerFrom(10, 0, 25) }), [`${TODAY} 10:15`]);
  });

  it('keeps the soonest when there are more than a phone holds', () => {
    const every = Array.from({ length: 40 }, (_, index) => ({ ...DENTIST, day: addDays(TODAY, index) }));
    const kept = times({ appointments: every.reverse() });
    assert.equal(kept.length, MOST_PINGS);
    assert.deepEqual([kept[0], kept.at(-1)], [`${TODAY} 14:50`, `${addDays(TODAY, 29)} 15:00`]);
  });

  it('shows the words of a link and not the link', () => {
    assert.equal(pings({ appointments: [{ ...DENTIST, title: 'Call [[People/Sam|Sam]]' }] })[0]?.body, 'Call Sam');
  });
});

describe('timerPing', () => {
  it('rings to the second at the end of the timer, and names its task', () => {
    const { day, time, title, body, taskId } = timerPing(timerFrom(10, 0, 5), [TAX]);
    assert.deepEqual([day, time, title, body, taskId], [TODAY, '10:05:30', 'Time is up', 'Tax return. Stopping here counts.', null]);
  });
});

describe('againAt', () => {
  for (const [pressed, again] of [['12:00:59', '13:00'], ['12:01', '13:05'], ['22:55', '23:55'], ['22:56', undefined], ['23:30', undefined]] as const) {
    it(`gives ${again ?? 'no time that day'} for ${pressed}`, () => {
      assert.equal(againAt(new Date(`${TODAY}T${pressed}`))?.time, again);
    });
  }
});
