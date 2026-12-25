import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { toCard } from '../../src/core/run.ts';
import { gapChoices } from '../../src/ui/gapchoices.ts';
import type { GapChoice } from '../../src/ui/gapchoices.ts';
import type { Gap } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { LATER, QUICK, TOMORROW, URGENT } from './sessions.ts';

const AFTERNOON: Gap = { day: TODAY, start: 14 * 60, end: 16 * 60 };
const AWAY = makeTask({ id: 'away', reviewOn: TOMORROW });

const day = {
  today: TODAY,
  minute: 12 * 60,
  tasks: [URGENT, QUICK, LATER, AWAY, makeTask({ id: 'lease', waitingOn: 'Sam' }), makeTask({ id: 'finished', done: TODAY })],
  run: [toCard(QUICK, 'warmUp'), toCard(LATER, 'main')],
  position: 0,
};

const ids = (choices: GapChoice[]) => choices.map(({ task }) => task.id);
const times = (choices: GapChoice[]) => choices.map(({ task, block }) => `${block.time} ${block.minutes} ${task.id}`);

describe('what a free place is offered to', () => {
  it('is today’s cards first, and then the rest that can be worked on', () => {
    const { cards, others } = gapChoices(day, AFTERNOON, 8);
    assert.deepEqual([ids(cards), ids(others)], [['quick', 'later'], ['urgent']]);
  });

  it('leaves out a card already dealt with, among the cards and among the rest', () => {
    const { cards, others } = gapChoices({ ...day, position: 1, tasks: [URGENT, { ...QUICK, done: TODAY }, LATER] }, AFTERNOON, 8);
    assert.deepEqual([ids(cards), ids(others)], [['later'], ['urgent']]);
  });

  it('is everything that is back by then on another day, most pressing first', () => {
    const { cards, others } = gapChoices(day, { ...AFTERNOON, day: TOMORROW }, 8);
    assert.deepEqual([ids(cards), ids(others)], [[], ['urgent', 'later', 'quick', 'away']]);
  });

  const parts: [number, string[], string[], boolean][] = [
    [1, ['quick'], [], true],
    [2, ['quick', 'later'], [], true],
    [3, ['quick', 'later'], ['urgent'], false],
  ];
  for (const [shown, cards, others, hasMore] of parts) {
    it(`is only the best ${shown} when no more are asked for, and says whether there are more`, () => {
      const choices = gapChoices(day, AFTERNOON, shown);
      assert.deepEqual([ids(choices.cards), ids(choices.others), choices.hasMore], [cards, others, hasMore]);
    });
  }
});

describe('what a task would get there', () => {
  const lengths: [string, Gap, string[]][] = [
    ['its whole length at the start', AFTERNOON, ['14:00 15 quick', '14:00 60 later']],
    ['what there is, when that is less', { ...AFTERNOON, end: 14 * 60 + 33 }, ['14:00 15 quick', '14:00 30 later']],
    ['the time from now on, when some of it has gone by', { ...AFTERNOON, start: 11 * 60 }, ['12:00 15 quick', '12:00 60 later']],
    ['nothing, when all of it has', { ...AFTERNOON, start: 10 * 60, end: 12 * 60 }, []],
  ];
  for (const [what, gap, expected] of lengths) {
    it(`is ${what}`, () => assert.deepEqual(times(gapChoices(day, gap, 8).cards), expected));
  }
});
