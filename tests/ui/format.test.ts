import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clockText, elapsedShare } from '../../src/ui/format.ts';
import type { Timer } from '../../src/ui/session.ts';

const timer = (left: number, total = 300): Timer => ({ total, left, kind: 'start' });

const WITH_SECONDS = { minutes: true, seconds: true };
const MINUTES_ONLY = { minutes: true, seconds: false };
const NO_NUMBERS = { minutes: false, seconds: false };
const SECONDS_ALONE = { minutes: false, seconds: true };

describe('clockText', () => {
  it('shows minutes and seconds, each as two digits', () => {
    assert.equal(clockText(timer(299), WITH_SECONDS), '04:59');
    assert.equal(clockText(timer(300), WITH_SECONDS), '05:00');
    assert.equal(clockText(timer(9), WITH_SECONDS), '00:09');
  });

  it('reads 24:59 a second into a 25-minute timer', () => {
    assert.equal(clockText({ total: 1500, left: 1499, kind: 'keep-going' }, WITH_SECONDS), '24:59');
  });

  it('shows whole minutes left when seconds are off, counting a started minute', () => {
    assert.equal(clockText(timer(300), MINUTES_ONLY), '5 min left');
    assert.equal(clockText(timer(241), MINUTES_ONLY), '5 min left');
    assert.equal(clockText(timer(240), MINUTES_ONLY), '4 min left');
    assert.equal(clockText(timer(1499, 1500), MINUTES_ONLY), '25 min left');
  });

  it('says “Last minute” for the last one, with no number to watch', () => {
    assert.equal(clockText(timer(60), MINUTES_ONLY), 'Last minute');
    assert.equal(clockText(timer(1), MINUTES_ONLY), 'Last minute');
  });

  it('shows no numbers at all when minutes are off', () => {
    assert.equal(clockText(timer(299), NO_NUMBERS), null);
  });

  it('treats seconds without minutes as no numbers, since seconds alone tell no time', () => {
    assert.equal(clockText(timer(299), SECONDS_ALONE), null);
  });
});

describe('elapsedShare', () => {
  it('goes from 0 to 1 over the timer, whatever its length', () => {
    assert.equal(elapsedShare(timer(300)), 0);
    assert.equal(elapsedShare(timer(0)), 1);
    assert.equal(elapsedShare({ total: 1500, left: 750, kind: 'keep-going' }), 0.5);
  });
});
