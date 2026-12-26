import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { afterStretch, keepGoingMinutes } from '../../src/core/keepgoing.ts';
import type { TimerLengths } from '../../src/core/keepgoing.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Progress } from '../../src/core/types.ts';

const USUAL: TimerLengths = { startMinutes: 5, keepGoingMinutes: null };

const grownTo = (keepGoing: number): Progress => ({ ...DEFAULT_PROGRESS, keepGoing });

/** What is known after these stretches: `+` for each that ran out, and `-` for each that was given up. */
const afterAll = (ends: string, before: Progress, lengths: TimerLengths) =>
  [...ends].reduce((progress, end) => afterStretch(progress, end === '+' ? 'ranOut' : 'givenUp', lengths), before);

describe('how long “Keep going” runs', () => {
  const inARow: [string, string, number][] = [
    ['is ten minutes at first', '', 10],
    ['stays after two that ran out', '++', 10],
    ['is two minutes more after three that ran out', '+++', 12],
    ['is counted anew after that', '+++++', 12],
    ['goes on growing', '++++++', 14],
    ['stays after one that was given up', '-', 10],
    ['is two minutes less after two that were given up', '--', 8],
    ['is counted anew after that as well', '---', 8],
    ['goes on getting shorter', '----', 6],
    ['stays when one was given up in between', '++-++', 10],
    ['stays when one ran out in between', '-+-', 10],
    ['comes back from growing', '+++--', 10],
  ];
  for (const [what, ends, minutes] of inARow) {
    it(`${what}: ${ends || 'none yet'}`, () => {
      assert.equal(keepGoingMinutes(afterAll(ends, DEFAULT_PROGRESS, USUAL), USUAL), minutes);
    });
  }

  const bounds: [string, number, number, string, number][] = [
    ['is never less than Start usually runs', 10, 15, '', 15],
    ['grows from there', 10, 15, '+++', 17],
    ['gets no shorter than that', 6, 5, '--', 5],
    ['is never more than an hour', 59, 5, '+++', 60],
    ['is an hour also where Start runs longer', 10, 90, '', 60],
    ['gets shorter again from an hour', 60, 5, '--', 58],
  ];
  for (const [what, before, startMinutes, ends, minutes] of bounds) {
    it(what, () => {
      const lengths = { ...USUAL, startMinutes };
      assert.equal(keepGoingMinutes(afterAll(ends, grownTo(before), lengths), lengths), minutes);
    });
  }

  it('does not get longer by giving up where Start had kept it long, once Start is shorter again', () => {
    const progress = afterAll('--', grownTo(10), { ...USUAL, startMinutes: 15 });
    assert.equal(keepGoingMinutes(progress, USUAL), 10);
  });

  it('is what the person has set, whatever that is, and nothing grows meanwhile', () => {
    for (const minutes of [3, 90]) {
      const asSet = { ...USUAL, keepGoingMinutes: minutes };
      const progress = afterAll('+++', DEFAULT_PROGRESS, asSet);
      assert.equal(keepGoingMinutes(progress, asSet), minutes);
      assert.deepEqual(progress, DEFAULT_PROGRESS);
    }
  });
});
