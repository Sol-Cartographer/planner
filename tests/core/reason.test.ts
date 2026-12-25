import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { whyNow } from '../../src/core/reason.ts';
import { toCard } from '../../src/core/run.ts';
import type { RunCard, Task } from '../../src/core/types.ts';
import { URGENT_FROM } from '../../src/core/urgency.ts';
import { TODAY, makeTask } from '../helpers.ts';

const CALLED_URGENT = 'You called this one urgent.';

function reasonFor(task: Partial<Task>, role: RunCard['role'] = 'main'): string {
  return whyNow(toCard(makeTask(task), role), TODAY);
}

// The reasons that come from the date, the dread and the role are tested in anchor.test.ts.
describe('whyNow for a task the person rated', () => {
  it('says so from the rating that counts as urgent', () => {
    assert.equal(reasonFor({ urgency: URGENT_FROM }), CALLED_URGENT);
    assert.equal(reasonFor({ urgency: 10 }), CALLED_URGENT);
  });

  it('says nothing of a lower rating', () => {
    assert.equal(reasonFor({ urgency: URGENT_FROM - 1 }), '');
    assert.equal(reasonFor({ urgency: 1 }, 'warmUp'), 'A quick one to get moving.');
  });

  it('lets the person’s own reason come first', () => {
    assert.equal(reasonFor({ urgency: 10, why: 'Sam is waiting.' }), 'Sam is waiting.');
  });

  it('names the date first when that is what presses', () => {
    assert.equal(reasonFor({ urgency: 10, due: TODAY }), 'It is due today.');
    assert.equal(reasonFor({ urgency: 10, due: addDays(TODAY, 3) }), 'Starting now leaves room before 18 Dec.');
  });

  it('speaks up when the date is still far off', () => {
    assert.equal(reasonFor({ urgency: 8, due: addDays(TODAY, 40) }), CALLED_URGENT);
  });

  it('comes before the dread and before the warm-up', () => {
    assert.equal(reasonFor({ urgency: 8, flaggedDread: true }), CALLED_URGENT);
    assert.equal(reasonFor({ urgency: 8, minutes: 5 }, 'warmUp'), CALLED_URGENT);
  });
});
