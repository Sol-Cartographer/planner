import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import { drawFocus, handsOn } from './drawn.ts';
import { QUICK, noteOf, openSession } from './sessions.ts';
import { OTHER_MINUTES, pause } from './typing.ts';

/** The pencil of a task while Start usually runs this long, and a hand on what stands there about it. */
async function openPencil(task: Partial<Task>, usual = 5) {
  const { session, store, plugin } = await openSession({ tasks: [{ ...QUICK, ...task }] });
  plugin.startMinutes = usual;
  const screen = await drawFocus(session);
  await screen.press('Edit this card');
  return {
    text: () => screen.page().body.textContent,
    close: () => screen.press('Done'),
    start: handsOn(screen.field('Start runs for')),
    inNote: async () => (await noteOf(store, 'quick')).timer,
  };
}

describe('how long Start runs, in the pencil', () => {
  it('can be typed for one task, and is on its card once the pencil is closed', async () => {
    const { text, close, start, inNote } = await openPencil({});
    assert.match(text(), /Start runs forAs usual \(5 min\)/);
    await start.type(OTHER_MINUTES, '12');
    assert.match(text(), /Start runs for12 min/);
    await close();
    assert.match(text(), /12 minutes, then you may stop/);
    assert.equal(await inNote(), 12);
  });

  const waysBack: [string, (start: ReturnType<typeof handsOn>) => Promise<void>][] = [
    ['by its key', (start) => start.press('As usual (5 min)')],
    ['once the field is emptied', (start) => start.type(OTHER_MINUTES, '')],
  ];
  for (const [how, goBack] of waysBack) {
    it(`is as usual again ${how}`, async () => {
      const { start, inNote } = await openPencil({ timer: 12 });
      await goBack(start);
      await pause();
      assert.equal(await inNote(), null);
    });
  }

  it('has one key for the usual length, also when that is another one', async () => {
    const { start } = await openPencil({}, 10);
    assert.ok(start.key('As usual (10 min)') && start.key('5 min'));
    assert.throws(() => start.key('10 min'));
  });

  const looks: [string, Partial<Task>, number, boolean][] = [
    ['says of a dreaded task never started that it has a shorter look first', { flaggedDread: true }, 5, true],
    ['says nothing of a look once the task was started', { flaggedDread: true, starts: 1 }, 5, false],
    ['says nothing of a look that is no shorter', { flaggedDread: true }, 2, false],
  ];
  for (const [what, task, usual, isSaid] of looks) {
    it(what, async () => {
      const { text } = await openPencil(task, usual);
      assert.equal(text().includes('At first it is only a look'), isSaid);
    });
  }
});

describe('the due date, in the pencil', () => {
  it('has a year of four digits, so that a date can be typed in one go', async () => {
    const { session } = await openSession({ tasks: [QUICK] });
    const screen = await drawFocus(session);
    await screen.press('Edit this card');
    assert.equal(screen.field('focus-edit-due').getAttribute('max'), '9999-12-31');
  });
});
