import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Appointment } from '../../src/core/types.ts';
import { TODAY } from '../helpers.ts';
import { drawFocus } from './drawn.ts';
import { QUICK, openSession, settle } from './sessions.ts';
import { OTHER_MINUTES, pause } from './typing.ts';

/** The sheet that looks for a time for a task, at noon on a day that ends at 17:30, and is free but for these. */
async function openPlan(task = QUICK, appointments: Appointment[] = []) {
  const { session, store } = await openSession({ tasks: [task], appointments });
  const screen = await drawFocus(session);
  await session.openAbout('plan', 'quick');
  await settle();
  return { ...screen, store, starts: () => screen.page().querySelector('.day-starts')?.textContent };
}

describe('the starts that are offered', () => {
  it('wait until a length is typed to its end', async () => {
    const { type, starts } = await openPlan();
    await type(OTHER_MINUTES, '300');
    assert.equal(starts(), '12:0014:0016:00');
    await pause();
    assert.equal(starts(), '12:00');
  });

  it('follow a key at once', async () => {
    const { type, press, starts } = await openPlan();
    await type(OTHER_MINUTES, '300');
    await pause();
    await press('30 min');
    assert.equal(starts(), '12:0014:0016:00');
  });

  it('take the length as it is typed by then', async () => {
    const { store, type, press } = await openPlan();
    await type(OTHER_MINUTES, '25');
    await press('14:00');
    assert.match(store.plan, /14:00-14:25 \[\[quick\]\]/);
  });

  it('take it where there is room for it, also when others would be offered by then', async () => {
    const { store, type, press } = await openPlan(QUICK, [{ day: TODAY, time: '12:40', title: 'Team call', minutes: 10 }]);
    await type(OTHER_MINUTES, '45');
    await press('14:00');
    assert.match(store.plan, /14:00-14:45 \[\[quick\]\]/);
  });

  it('plan nothing where there is no room for it, and give way to those that have it', async () => {
    const { store, type, press, starts } = await openPlan();
    await type(OTHER_MINUTES, '300');
    await press('16:00');
    assert.deepEqual([starts(), store.plan], ['12:00', '']);
  });
});

for (const [how, digits] of [['empty', ''], ['with 0 in it', '0']] as const) {
  it(`the length is the suggested one again once its field was left ${how}`, async () => {
    const { type, field } = await openPlan({ ...QUICK, minutes: 20 });
    await type(OTHER_MINUTES, digits);
    assert.equal(field(OTHER_MINUTES).value, digits);
    field('focus-plan-time').focus();
    await settle();
    assert.equal(field(OTHER_MINUTES).value, '20');
  });
}
