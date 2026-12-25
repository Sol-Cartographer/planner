import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { anchorText, nextAnchor } from '../../src/core/anchor.ts';
import { whyNow } from '../../src/core/reason.ts';
import { toCard } from '../../src/core/run.ts';
import type { Appointment } from '../../src/core/types.ts';
import { TODAY, makeTask } from '../helpers.ts';

const CALL: Appointment = { day: TODAY, time: '09:30', title: 'Team call', minutes: null };
const LUNCH: Appointment = { day: TODAY, time: '13:00', title: 'Lunch with Sam', minutes: null };

describe('nextAnchor', () => {
  it('is the nearest appointment still ahead today', () => {
    assert.deepEqual(nextAnchor([LUNCH, CALL], '17:30', TODAY, 9 * 60), { minutes: 30, title: 'Team call', time: '09:30' });
    assert.deepEqual(nextAnchor([LUNCH, CALL], '17:30', TODAY, 10 * 60 + 50), { minutes: 130, title: 'Lunch with Sam', time: '13:00' });
  });

  it('falls back to the hard stop, and is null once that has passed too', () => {
    assert.deepEqual(nextAnchor([CALL], '17:30', TODAY, 16 * 60), { minutes: 90, title: 'your hard stop', time: '17:30' });
    assert.equal(nextAnchor([CALL], '17:30', TODAY, 18 * 60), null);
  });

  it('ignores other days and an unreadable hard stop', () => {
    assert.equal(nextAnchor([{ ...CALL, day: '2026-12-16' }], 'later', TODAY, 8 * 60), null);
  });
});

describe('anchorText', () => {
  it('reads as minutes, hours, or both', () => {
    assert.equal(anchorText({ minutes: 25, title: 'Team call', time: '09:30' }), '25 min until Team call (09:30)');
    assert.equal(anchorText({ minutes: 120, title: 'Lunch', time: '13:00' }), '2 h until Lunch (13:00)');
    assert.equal(anchorText({ minutes: 130, title: 'Lunch', time: '13:00' }), '2 h 10 min until Lunch (13:00)');
  });
});

describe('whyNow', () => {
  it('uses the person’s own reason when there is one', () => {
    assert.equal(whyNow(toCard(makeTask({ why: 'Sam is waiting.', due: TODAY }), 'main'), TODAY), 'Sam is waiting.');
  });

  it('says when it is due', () => {
    assert.equal(whyNow(toCard(makeTask({ due: TODAY }), 'main'), TODAY), 'It is due today.');
    assert.equal(whyNow(toCard(makeTask({ due: '2026-12-16' }), 'main'), TODAY), 'It is due tomorrow.');
    assert.equal(whyNow(toCard(makeTask({ due: '2026-12-10' }), 'main'), TODAY), 'Its date has passed. A first step still counts.');
  });

  it('says when starting now is what makes a later date reachable', () => {
    const big = makeTask({ due: '2026-12-19', minutes: 240 });
    assert.equal(whyNow(toCard(big, 'main'), TODAY), 'Starting now leaves room before 19 Dec.');
  });

  it('names avoidance and the warm-up, and otherwise says nothing', () => {
    assert.equal(whyNow(toCard(makeTask({ deferrals: 2 }), 'main'), TODAY), 'It keeps slipping, so today it is only a look.');
    assert.equal(whyNow(toCard(makeTask(), 'warmUp'), TODAY), 'A quick one to get moving.');
    assert.equal(whyNow(toCard(makeTask(), 'main'), TODAY), '');
  });
});
