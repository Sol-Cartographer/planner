import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isAhead, nextBlock, sameBlock, sameBlocks } from '../../src/core/blocks.ts';
import type { Block } from '../../src/core/types.ts';
import { TODAY } from '../helpers.ts';

const TOMORROW = '2026-12-16';
const NOON = 12 * 60;

const block = (changes: Partial<Block> = {}): Block => ({ day: TODAY, time: '14:00', minutes: 45, taskId: 'a', ...changes });

describe('sameBlock', () => {
  it('goes by the task, the day, the time and the length', () => {
    assert.equal(sameBlock(block(), block()), true);
    for (const change of [{ taskId: 'b' }, { day: TOMORROW }, { time: '14:05' }, { minutes: 30 }]) {
      assert.equal(sameBlock(block(), block(change)), false);
    }
  });
});

describe('sameBlocks', () => {
  it('does not mind the order', () => {
    const [one, other] = [block(), block({ taskId: 'b' })];
    assert.equal(sameBlocks([one, other], [block({ taskId: 'b' }), block()]), true);
    assert.equal(sameBlocks([one, other], [one]), false);
    assert.equal(sameBlocks([one, other], [one, block({ time: '15:00' })]), false);
  });
});

describe('isAhead', () => {
  it('is so until the minute the block begins', () => {
    assert.equal(isAhead(block({ time: '12:01' }), TODAY, NOON), true);
    assert.equal(isAhead(block({ time: '12:00' }), TODAY, NOON), false);
  });

  it('is so for any later day, whatever the time', () => {
    assert.equal(isAhead(block({ day: TOMORROW, time: '08:00' }), TODAY, NOON), true);
  });
});

describe('nextBlock', () => {
  const next = (...blocks: Block[]) => nextBlock(blocks, 'a', TODAY, NOON);

  it('is the first of the task’s blocks, by day and then by time', () => {
    const first = block({ time: '15:00' });
    assert.equal(next(block({ day: TOMORROW, time: '08:00' }), block({ time: '16:00' }), first, block({ taskId: 'b' })), first);
  });

  it('is still the one under way until it is over', () => {
    const underWay = block({ time: '11:30' });
    assert.equal(next(underWay, block()), underWay);
    assert.equal(next(block({ time: '11:15' })), null);
  });
});
