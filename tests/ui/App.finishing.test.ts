import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import type { LayoutId } from '../../src/settings.ts';
import { LAYOUTS } from '../../src/ui/layouts.ts';
import { TODAY } from '../helpers.ts';
import { drawFocus } from './drawn.ts';
import { QUICK, URGENT, noteOf, openSession } from './sessions.ts';

async function openFocus(tasks: Task[], layout: LayoutId = 'instrument') {
  const { session, store } = await openSession({ tasks, layout });
  const screen = await drawFocus(session);
  const text = () => screen.page().body.textContent;
  return { session, store, screen, text };
}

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

it('a finish leaves what is typed in the pencil at that moment, and the pencil leaves the date that has moved on', async () => {
  const { session, store, screen } = await openFocus([{ ...QUICK, comesBack: 'every month', due: TODAY }]);
  await screen.press('Edit this card');
  await screen.type('focus-edit-title', 'Call Ana');
  await session.alreadyDone();
  await screen.press('Done');
  const { title, due, lastDone } = await noteOf(store, 'quick');
  assert.deepEqual({ title, due, lastDone }, { title: 'Call Ana', due: '2027-01-15', lastDone: `${TODAY}T12:00:00` });
});

it('a dreaded card says how it was the last time where it asks how bad it will be', async () => {
  const dreaded = { ...QUICK, flaggedDread: true };
  const { text } = await openFocus([{ ...dreaded, felt: 4 }]);
  assert.match(text(), /How bad do you expect it to feel\?Last time: a bit\./);
  assert.doesNotMatch((await openFocus([dreaded])).text(), /Last time/);
});
