import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { afterStretch, keepGoingMinutes } from '../../src/core/keepgoing.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Progress } from '../../src/core/types.ts';

/** How long Start usually runs, in minutes. */
const START = 5;

const grownTo = (keepGoing: number): Progress => ({ ...DEFAULT_PROGRESS, keepGoing });

/** What is known after these stretches: `+` for each that ran out, and `-` for each that was given up. */
const afterAll = (ends: string, before: Progress, start = START) =>
  [...ends].reduce((progress, end) => afterStretch(progress, end === '+' ? 'ranOut' : 'givenUp', start), before);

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
      assert.equal(keepGoingMinutes(afterAll(ends, DEFAULT_PROGRESS), START), minutes);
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
  for (const [what, before, start, ends, minutes] of bounds) {
    it(what, () => assert.equal(keepGoingMinutes(afterAll(ends, grownTo(before), start), start), minutes));
  }

  it('does not get longer by giving up where Start had kept it long, once Start is shorter again', () => {
    assert.equal(keepGoingMinutes(afterAll('--', grownTo(10), 15), START), 10);
  });
});
