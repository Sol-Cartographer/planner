import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { drawFocus } from './drawn.ts';
import { QUICK, openSession, settle } from './sessions.ts';
import { OTHER_MINUTES, pause } from './typing.ts';

/** The sheet that looks for a time for a task, at noon on a free day that ends at 17:30. */
async function openPlan(task = QUICK) {
  const { session, store } = await openSession({ tasks: [task] });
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
