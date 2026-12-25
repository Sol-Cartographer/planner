import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planItem } from '../../src/core/dayplan.ts';
import { dayRows } from '../../src/core/dayrows.ts';
import type { DayInput } from '../../src/core/dayrows.ts';
import { layOut, layOutAgain, needsLayingOut } from '../../src/core/layout.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const TOMORROW = '2026-12-16';

const TASKS = [
  makeTask({ id: 'a', minutes: 30 }),
  makeTask({ id: 'b', minutes: 30 }),
  makeTask({ id: 'worked', lastStarted: TODAY }),
  makeTask({ id: 'put off', reviewOn: TOMORROW }),
];

const block = (time: string, minutes: number, taskId: string): Block => ({ day: TODAY, time, minutes, taskId });
const appointment = (time: string, minutes: number | null): Appointment => ({ day: TODAY, time, title: 'Team call', minutes });

/** Today at noon, planned from 08:00 to 17:00. */
const today = (changes: Partial<DayInput>): DayInput => ({
  day: TODAY,
  appointments: [],
  outside: [],
  blocks: [],
  tasks: TASKS,
  from: 8 * 60,
  until: 17 * 60,
  now: 12 * 60,
  ...changes,
});

const lines = (blocks: readonly Block[]) => blocks.map(({ time, minutes, taskId }) => `${time} ${minutes} ${taskId}`);
const [A, B] = TASKS.slice(0, 2).map(planItem);

describe('layOut', () => {
  it('begins now and keeps clear of appointments, whoever’s they are, and of blocks', () => {
    const day = today({
      appointments: [appointment('12:30', 30)],
      outside: [appointment('14:00', 30)],
      blocks: [block('13:10', 30, 'worked')],
    });
    assert.deepEqual(lines(layOut(day, [A!, B!]).placed), ['14:40 30 a', '15:20 30 b']);
  });

  it('begins with the planned part of the day when that is still to come, and on another day', () => {
    assert.deepEqual(lines(layOut(today({ now: 60 }), [A!]).placed), ['08:00 30 a']);
    assert.deepEqual(lines(layOut(today({ now: null }), [A!]).placed), ['08:00 30 a']);
  });

  it('plans over the time of a task that was put off, and leaves its block in the plan', () => {
    const laid = layOut(today({ blocks: [block('12:00', 60, 'put off')] }), [A!]);
    assert.deepEqual(lines(laid.blocks), ['12:00 60 put off', '12:00 30 a']);
  });

  it('says what found no room', () => {
    const laid = layOut(today({ until: 12 * 60 + 40 }), [A!, B!]);
    assert.deepEqual(lines(laid.placed), ['12:00 30 a']);
    assert.deepEqual(laid.unplaced, [B!]);
  });
});

describe('layOutAgain', () => {
  it('moves untouched blocks and those still ahead, with their lengths, and leaves the others where they are', () => {
    const staying = [block('10:00', 30, 'worked'), block('12:00', 45, 'deleted'), block('09:00', 15, 'put off')];
    const laid = layOutAgain(today({ blocks: [block('09:00', 40, 'a'), ...staying, block('16:00', 20, 'b')] }));
    assert.deepEqual(lines(laid.blocks), [...lines(staying), '12:00 40 a', '12:50 20 b']);
    assert.deepEqual(lines(laid.replaced), ['09:00 40 a', '16:00 20 b']);
  });

  it('works around the block that is under way', () => {
    const laid = layOutAgain(today({ blocks: [block('11:30', 60, 'a'), block('09:00', 30, 'b')] }));
    assert.deepEqual(lines(laid.blocks), ['11:30 60 a', '12:40 30 b']);
  });

  it('takes a block that finds no room out of the plan, and says so', () => {
    const laid = layOutAgain(today({ blocks: [block('09:00', 30, 'a')], until: 12 * 60 }));
    assert.deepEqual(laid.blocks, []);
    assert.deepEqual(laid.unplaced.map(({ task }) => task.id), ['a']);
  });
});

describe('needsLayingOut', () => {
  const needed = (changes: Partial<DayInput>) => needsLayingOut(dayRows(today(changes)));

  const helps: [string, Partial<DayInput>][] = [
    ['a block went by untouched', { blocks: [block('10:00', 30, 'a')] }],
    ['two blocks ahead overlap', { blocks: [block('14:00', 60, 'a'), block('14:30', 60, 'b')] }],
    ['an appointment falls in a block ahead', { blocks: [block('14:00', 60, 'a')], appointments: [appointment('14:30', 60)] }],
    ['a calendar entry without a length runs into one', { blocks: [block('14:00', 60, 'a')], outside: [appointment('13:45', null)] }],
  ];
  for (const [what, changes] of helps) it(`is so when ${what}`, () => assert.equal(needed(changes), true));

  const fine: [string, Partial<DayInput>][] = [
    ['blocks only touch', { blocks: [block('14:00', 60, 'a'), block('15:00', 60, 'b')] }],
    ['the block that overlaps something is under way', { blocks: [block('11:45', 30, 'a')], appointments: [appointment('12:00', 30)] }],
    ['a block that went by was worked', { blocks: [block('10:00', 30, 'worked')] }],
    ['the task was put off', { blocks: [block('10:00', 30, 'put off'), block('14:00', 60, 'put off'), block('14:30', 60, 'a')] }],
  ];
  for (const [what, changes] of fine) it(`is not so when ${what}`, () => assert.equal(needed(changes), false));
});
