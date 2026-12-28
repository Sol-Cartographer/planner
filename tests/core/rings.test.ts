import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { MOST_PINGS, moment, pingsAhead } from '../../src/core/pings.ts';
import type { PingInput } from '../../src/core/pings.ts';
import { clockAt, isSomeUnset, listOf, newList, ringsAhead, standing } from '../../src/core/rings.ts';
import type { Ring } from '../../src/core/rings.ts';
import { newSavedTimer } from '../../src/core/timer.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const [TOMORROW, IN_TWO_DAYS, IN_THREE_DAYS] = [1, 2, 3].map((later) => addDays(TODAY, later)) as [string, string, string];

const LETTER = makeTask({ id: 'letter', title: 'Write the letter', step: 'Open the folder' });
const LETTER_BLOCK: Block = { day: TODAY, time: '09:00', minutes: 45, taskId: 'letter' };
const DENTIST: Appointment = { day: TODAY, time: '14:00', title: 'Dentist', minutes: null };

/** Eight in the morning with nothing planned, no hard stop, no word a day and no timer. */
const NOTHING: PingInput = { today: TODAY, minute: 8 * 60, appointments: [], blocks: [], tasks: [LETTER], hardStop: '', dailyWordAt: '', timer: null };

const EIGHT = `${TODAY} 08:00`;

const ringsWith = (changes: Partial<PingInput>, asAlarm = true, now = EIGHT) => ringsAhead({ ...NOTHING, ...changes }, asAlarm, now);

/** A timer on the letter that was started today at this time. */
const timerFrom = (time: string, minutes: number) => newSavedTimer('letter', 'start', new Date(`${TODAY}T${time}`), minutes * 60, null);

describe('what has to ring', () => {
  const words: [string, Partial<PingInput>, [when: string, title: string, alarm: boolean][]][] = [
    ['a planned task, with the step on its card', { blocks: [LETTER_BLOCK] }, [[`${TODAY} 09:00`, 'Write the letter: Open the folder', true]]],
    ['an appointment, ten minutes before and as it begins', { appointments: [DENTIST] }, [
      [`${TODAY} 13:50`, 'Dentist at 14:00', true],
      [`${TODAY} 14:00`, 'Dentist', true],
    ]],
    ['the end of a timer, up to the next full minute', { timer: timerFrom('08:00:30', 5) }, [[`${TODAY} 08:06`, 'Time is up: Write the letter', true]]],
    ['the hard stop, today only', { hardStop: '17:30' }, [[`${TODAY} 17:30`, 'Hard stop', false]]],
    ['a word a day, of which the third is the last', { dailyWordAt: '10:00' }, [
      [`${TOMORROW} 10:00`, 'One small step: Write the letter: Open the folder', false],
      [`${IN_TWO_DAYS} 10:00`, 'One small step: Write the letter: Open the folder', false],
      [`${IN_THREE_DAYS} 10:00`, 'Everything is where you left it', false],
    ]],
  ];
  for (const [what, changes, rings] of words) {
    it(`names ${what}`, () => {
      assert.deepEqual(ringsWith(changes).map(({ when, title, alarm }) => [when, title, alarm]), rings);
    });
  }

  it('rings at the moments of a phone’s pings', () => {
    const plan: PingInput = {
      ...NOTHING,
      appointments: [DENTIST, { ...DENTIST, time: '07:00' }, { ...DENTIST, day: IN_TWO_DAYS, time: '00:05' }],
      blocks: [LETTER_BLOCK, { ...LETTER_BLOCK, time: '08:10' }, { ...LETTER_BLOCK, taskId: 'gone' }],
      hardStop: '17:30',
      dailyWordAt: '10:00',
    };
    assert.deepEqual(ringsAhead(plan, true, EIGHT).map(({ when }) => when), pingsAhead(plan).map(moment));
  });

  it('is never an alarm when the person wants none', () => {
    const rings = ringsWith({ blocks: [LETTER_BLOCK], appointments: [DENTIST], timer: timerFrom('08:00', 5) }, false);
    assert.deepEqual(rings.map(({ alarm }) => alarm), [false, false, false, false]);
  });

  const ends: [string, string, number, string][] = [
    ['on the minute stays there', '08:00:00', 5, `${TODAY} 08:05`],
    ['in the last minute of the day comes on the next', '23:29:30', 30, `${TOMORROW} 00:00`],
    ['after midnight has the day of its end', '23:30:00', 45, `${TOMORROW} 00:15`],
  ];
  for (const [what, start, minutes, when] of ends) {
    it(`a timer that ends ${what}`, () => {
      assert.deepEqual(ringsWith({ timer: timerFrom(start, minutes) }).map((ring) => ring.when), [when]);
    });
  }

  it('leaves out a timer that is over', () => {
    assert.deepEqual(ringsWith({ timer: timerFrom('08:00:30', 5) }, true, `${TODAY} 08:06`), []);
  });

  it('keeps the soonest, the timer among them, when there are more than a phone holds', () => {
    const every = Array.from({ length: 40 }, (_, days) => ({ ...DENTIST, day: addDays(TODAY, days) }));
    const rings = ringsWith({ appointments: every, timer: timerFrom('08:00', 5) });
    assert.deepEqual([rings.length, rings[0]?.title], [MOST_PINGS, 'Time is up: Write the letter']);
  });

  it('rings once for what was written down twice', () => {
    assert.equal(ringsWith({ appointments: [DENTIST, { ...DENTIST }] }).length, 2);
  });

  it('has its words in one line, without the brackets of a link', () => {
    const task = { ...LETTER, title: 'Write to [[People/Sam|Sam]]', step: 'Open\nthe folder' };
    assert.equal(ringsWith({ blocks: [LETTER_BLOCK], tasks: [task] })[0]?.title, 'Write to Sam: Open the folder');
  });
});

describe('the link of a ring', () => {
  const [ring] = ringsWith({ blocks: [LETTER_BLOCK] });

  it('opens Focus, and is the same each time', () => {
    assert.match(ring?.link ?? '', /^obsidian:\/\/focus\?ring=[0-9a-f]{8}$/);
    assert.equal(ringsWith({ blocks: [{ ...LETTER_BLOCK }] })[0]?.link, ring?.link);
  });

  const others: [string, Ring[]][] = [
    ['time', ringsWith({ blocks: [{ ...LETTER_BLOCK, time: '09:05' }] })],
    ['step', ringsWith({ blocks: [LETTER_BLOCK], tasks: [{ ...LETTER, step: 'Open the drawer' }] })],
    ['way to ring', ringsWith({ blocks: [LETTER_BLOCK] }, false)],
  ];
  for (const [what, [other]] of others) {
    it(`is another when it has another ${what}`, () => assert.notEqual(other?.link, ring?.link));
  }
});

describe('the list', () => {
  it('says what it is, and has each link as it is, because that is what the shortcut looks for in its text', () => {
    const rings = ringsWith({ blocks: [LETTER_BLOCK] });
    const text = listOf(rings);
    assert.deepEqual(JSON.parse(text), { about: 'Written by Focus. The shortcut “Focus rings” makes reminders of it.', rings });
    assert.ok(text.includes(`"${rings[0]?.link}"`));
  });
});

describe('what is on the list already', () => {
  const NOON = `${TODAY} 12:00`;
  const all = ringsWith({ blocks: [LETTER_BLOCK], appointments: [DENTIST] });
  const ahead = all.slice(1);

  const same: [string, string][] = [
    ['it says so already', listOf(ahead)],
    ['only what is over is on it besides', listOf(all)],
  ];
  for (const [when, list] of same) {
    it(`is not written again when ${when}`, () => assert.equal(newList(list, ahead, NOON), null));
  }

  const others: [string, string | null][] = [
    ['there is none', null],
    ['it was cut off', listOf(ahead).slice(0, 80)],
    ['it is empty', ''],
    ['it is no list', '{}'],
    ['something is missing on it', listOf(ahead.slice(1))],
    ['something is on it that does not ring any more', listOf([...ahead, ...ringsWith({ hardStop: '17:30' })])],
  ];
  for (const [when, list] of others) {
    it(`is written when ${when}`, () => assert.equal(newList(list, ahead, NOON), listOf(ahead)));
  }

  it('is made also when nothing has to ring, so that the shortcut finds something to read', () => {
    assert.equal(newList(null, [], NOON), listOf([]));
  });
});

describe('what the shortcut has set', () => {
  const letter = ringsWith({ blocks: [LETTER_BLOCK] });
  const dentist = ringsWith({ appointments: [DENTIST] });
  const both = [...letter, ...dentist];
  const nothing = listOf([]);

  const CHANGED = 'The last changes are not set yet. Your iPhone sets them once you have left Obsidian there.';
  const cases: [string, Ring[] | null, Ring[] | null, string, boolean, string][] = [
    ['all of it', both, both, EIGHT, false, 'Set to ring until Tuesday 15 Dec.'],
    ['nothing ever', both, null, EIGHT, true, 'Nothing is set yet. Run the shortcut “Focus rings” once.'],
    ['nothing ever, and there is nothing', [], null, EIGHT, false, 'Nothing is set yet. Run the shortcut “Focus rings” once.'],
    ['nothing ever, for want of a list', null, null, EIGHT, false, 'Nothing is set yet. Open Focus once, and then run the shortcut “Focus rings”.'],
    ['all but the last change', both, letter, EIGHT, true, CHANGED],
    ['something that was taken off since', letter, both, EIGHT, false, CHANGED],
    ['all but what is over by now', both, dentist, `${TODAY} 09:00`, false, 'Set to ring until Tuesday 15 Dec.'],
    ['the last there was', both, both, `${TODAY} 14:00`, false, 'Nothing is planned that could ring.'],
  ];
  for (const [what, list, set, now, isMissing, words] of cases) {
    const files = { list: list && listOf(list), receipt: set && listOf(set) };
    it(`is ${what}, and ${isMissing ? 'something' : 'nothing'} still to come is missing`, () => assert.equal(isSomeUnset(files, now), isMissing));
    it(`is ${what}, in the words of the settings`, () => assert.equal(standing(files, now), words));
  }

  it('counts for nothing when its receipt was cut off', () => {
    assert.equal(isSomeUnset({ list: listOf(letter), receipt: listOf(letter).slice(0, 80) }, EIGHT), true);
    assert.equal(isSomeUnset({ list: nothing, receipt: '' }, EIGHT), false);
  });
});

describe('clockAt', () => {
  it('writes a moment by the clock on the wall, as it is on the list', () => {
    assert.equal(clockAt(new Date(`${TODAY}T09:05:59`)), `${TODAY} 09:05`);
  });
});
