import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import type { LayoutId } from '../../src/settings.ts';
import { LAYOUTS } from '../../src/ui/layouts.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { drawFocus } from './drawn.ts';
import { PACKING, QUICK, TOMORROW, URGENT, noteOf, openSession, settle } from './sessions.ts';

async function openFocus(tasks: Task[], layout: LayoutId = 'instrument') {
  const { session, store, clock } = await openSession({ tasks, layout });
  const screen = await drawFocus(session);
  const text = () => screen.page().body.textContent;
  return { session, store, clock, screen, text };
}

const PILLS = makeTask({ id: 'pills', title: 'Take the pills', comesBack: 'every day', lastDone: `${TODAY}T08:14:00`, reviewOn: TOMORROW });

describe('how often a task comes back', () => {
  it('is chosen in the pencil, saved in its note and said on its card', async () => {
    const { store, screen, text } = await openFocus([QUICK]);
    await screen.press('Edit this card');
    await screen.press('Every week');
    assert.match(text(), /Counted from the day you finish it\./);
    await screen.press('Done');
    assert.equal((await noteOf(store, 'quick')).comesBack, 'every week');
    assert.match(text(), /Every week/);
  });

  it('ends with “Never”, where the pencil says no more about it', async () => {
    const { store, screen, text } = await openFocus([{ ...QUICK, comesBack: 'every day', lastDone: '2026-12-14T09:00:00' }]);
    await screen.press('Edit this card');
    assert.match(text(), /Last done on 14 Dec\./);
    await screen.press('Never');
    assert.doesNotMatch(text(), /Last done/);
    await screen.press('Done');
    assert.equal((await noteOf(store, 'quick')).comesBack, null);
  });
});

describe('something that was done already the same day', () => {
  for (const { id, name } of LAYOUTS) {
    it(`says so on its card in ${name}, when it is back past midnight`, async () => {
      const { session, clock, text } = await openFocus([{ ...QUICK, comesBack: 'every day' }], id);
      clock.advance(11.9 * 60 * 60);
      session.start();
      clock.advance(0.2 * 60 * 60);
      await session.didIt();
      await session.finish(null, '');
      await session.beat();
      await settle();
      assert.match(text(), /Last done at 00:06 today/);
    });
  }

  it('says so in the lists of Full, where it could be brought back today', async () => {
    const { session, text } = await openFocus([PILLS]);
    session.setMode('full');
    await settle();
    assert.match(text(), /Take the pillsLast done at 08:14 today/);
  });
});

describe('a finish', () => {
  for (const { id, name } of LAYOUTS) {
    it(`is taken back by the Undo beside its line in ${name}`, async () => {
      const { store, screen, text } = await openFocus([{ ...QUICK, comesBack: 'every 3 days' }, URGENT], id);
      await screen.press('Already done');
      assert.match(text(), /Finished\. Back on Friday\.Undo/);
      await screen.press('Undo');
      assert.doesNotMatch(text(), /Finished/);
      assert.equal((await noteOf(store, 'quick')).lastDone, null);
    });
  }
});

for (const key of ['Already done', 'Not today']) {
  it(`“${key}” leaves the next card alone when it is pressed twice`, async () => {
    const { session, store, screen } = await openFocus([QUICK, URGENT]);
    const next = session.getState().run[1]!.task;
    await screen.press(key);
    await screen.press(key);
    assert.deepEqual(await noteOf(store, next.id), next);
  });
}

it('Start takes no Undo away when it comes to lie under the second press on “Already done”', async () => {
  const { session, screen } = await openFocus([QUICK, URGENT]);
  await screen.press('Already done');
  await screen.press('Start5 minutes, then you may stop');
  assert.equal(session.getState().canUndo, true);
});

it('a finish leaves what is typed in the pencil at that moment, and the pencil leaves the date that has moved on', async () => {
  const { session, store, screen } = await openFocus([{ ...QUICK, comesBack: 'every month', due: TODAY }]);
  await screen.press('Edit this card');
  await screen.type('focus-edit-title', 'Call Ana');
  await session.alreadyDone();
  await screen.press('Done');
  const { title, due, lastDone } = await noteOf(store, 'quick');
  assert.deepEqual({ title, due, lastDone }, { title: 'Call Ana', due: '2027-01-15', lastDone: `${TODAY}T12:00:00` });
});

describe('“It is all finished” on the large key', () => {
  it('does nothing for a second when the last tick came with the win, and then finishes', async ({ mock }) => {
    const { session, screen } = await openFocus([{ ...PACKING, miniTasks: PACKING.miniTasks.slice(0, 2) }]);
    session.start();
    await session.didIt();
    await settle();
    const large = () => screen.page().body.querySelector('.instrument__start')!;
    assert.match(large().textContent, /It is all finished/);
    large().dispatchEvent(new Event('click'));
    await settle();
    assert.equal(session.getState().phase, 'won');

    const soon = performance.now() + 1000;
    mock.method(performance, 'now', () => soon);
    large().dispatchEvent(new Event('click'));
    await settle();
    assert.equal(session.getState().tasks[0]?.done, TODAY);
  });

  it('leaves “More to do” among the other ways on', async ({ mock }) => {
    const { session, store, screen } = await openFocus([{ ...PACKING, miniTasks: PACKING.miniTasks.slice(0, 1) }]);
    session.start();
    await session.didIt();
    await settle();
    const soon = performance.now() + 1000;
    mock.method(performance, 'now', () => soon);
    await screen.press('More to doKeeps it for another time');
    assert.equal(session.getState().status, 'Kept for later');
    assert.equal((await noteOf(store, 'packing')).done, null);
  });
});

describe('“Done today”', () => {
  for (const { id, name } of LAYOUTS) {
    it(`is in ${name} as soon as there is something, says when, and opens it again`, async () => {
      const { session, screen, text } = await openFocus([QUICK, PILLS], id);
      await screen.press('Done today');
      assert.match(text(), /08:14Take the pills/);
      await screen.press('Open again: “Take the pills”');
      assert.deepEqual([session.getState().sheet, session.card?.task.id], [null, 'pills']);
    });
  }

  for (const mode of ['day', 'full'] as const) {
    it(`is on the ${mode} screen as well, and leads from there to the card`, async () => {
      const { session, screen } = await openFocus([QUICK, PILLS]);
      session.setMode(mode);
      await settle();
      if (mode === 'day') await screen.press('Done today');
      await screen.press('Open again: “Take the pills”');
      assert.deepEqual([session.getState().mode, session.card?.task.id], ['calm', 'pills']);
    });
  }

  it('says that there is nothing yet when it was left open overnight', async () => {
    const { session, clock, screen, text } = await openFocus([PILLS]);
    await screen.press('Done today');
    clock.advance(24 * 60 * 60);
    await session.beat();
    await settle();
    assert.match(text(), /Nothing yet\./);
  });

  it('is nowhere while nothing is done, or when it is switched off', async () => {
    const { session, text } = await openFocus([QUICK]);
    assert.doesNotMatch(text(), /Done today/);
    await session.alreadyDone();
    await settle();
    assert.match(text(), /Done today/);
    const { look } = session.getState();
    session.setLook({ ...look, parts: { ...look.parts, done: false } });
    await settle();
    assert.doesNotMatch(text(), /Done today/);
  });
});

it('a dreaded card says how it was the last time where it asks how bad it will be', async () => {
  const dreaded = { ...QUICK, flaggedDread: true };
  const { text } = await openFocus([{ ...dreaded, felt: 4 }]);
  assert.match(text(), /How bad do you expect it to feel\?Last time: a bit\./);
  assert.doesNotMatch((await openFocus([dreaded])).text(), /Last time/);
});
