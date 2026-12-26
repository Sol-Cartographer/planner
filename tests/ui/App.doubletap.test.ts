import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LayoutId } from '../../src/settings.ts';
import type { Mode } from '../../src/ui/session.ts';
import { makeTask } from '../helpers.ts';
import { click, drawFocus } from './drawn.ts';
import { LATER, PACKING, QUICK, TOMORROW, URGENT, onWinScreen, openSession, runIds, settle } from './sessions.ts';

/** On each of these screens something else lies where the first half was by the time that the second half comes. */
describe('a double tap', () => {
  it('on “More to do” shows the next card, and not another one in its place', async ({ mock }) => {
    const { session } = await onWinScreen({ tasks: [QUICK, URGENT, LATER] });
    const screen = await drawFocus(session);
    const soon = performance.now() + 1000;
    mock.method(performance, 'now', () => soon);
    await screen.tap('More to doKeeps it for another time', 0);
    await screen.tap('Another', 150);
    assert.equal(session.getState().status, 'Kept for later');
  });

  for (const isMoved of [false, true]) {
    it(`on “Open again” shows the card and not the Day${isMoved ? ', also in a window of its own' : ''}`, async () => {
      const { session } = await openSession({ tasks: [QUICK] });
      const screen = await drawFocus(session);
      if (isMoved) await screen.moveToOwnWindow();
      await session.alreadyDone();
      await screen.press('Done today');
      await screen.tap('Open again: “Quick”', 0);
      await screen.tap('Day', 150);
      assert.deepEqual([session.getState().mode, session.card?.task.id], ['calm', 'quick']);
    });
  }

  it('on the pencil leaves the keyboard on the sheet, and does not take it into a field', async () => {
    const { session } = await openSession({ tasks: [QUICK] });
    const screen = await drawFocus(session);
    await screen.tap('Edit this card', 0);
    click(screen.field('focus-edit-title'), { at: 150 });
    assert.equal(screen.page().activeElement.attributes.get('role'), 'dialog');
  });

  it('on the box of the card ticks its mini task, and not the next one', async ({ mock }) => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { session } = await openSession({ tasks: [PACKING] });
    const screen = await drawFocus(session);
    const box = () => screen.page().body.querySelector('.focus-tick__input')!;
    click(box(), { at: 0 });
    await settle();
    mock.timers.tick(499);
    await settle();
    click(box(), { at: 499 });
    await settle();
    assert.deepEqual(session.card?.task.miniTasks.map(({ done }) => done), [true, true, false]);
  });

  const lists: [string, LayoutId, Mode, first: string, second: string][] = [
    ['“Today” in Full', 'instrument', 'full', 'Today', 'Today'],
    ['“Bring to today” in Sill', 'sill', 'calm', 'Bring “Plants” to today', 'Bring “Rent” to today'],
    ['“Bring into today” in Brace', 'brace', 'calm', 'Bring into today', 'Bring into today'],
  ];
  for (const [key, layout, mode, first, second] of lists) {
    it(`on ${key} brings one task, and not the next of the list as well`, async () => {
      const tasks = ['Plants', 'Rent'].map((id) => makeTask({ id, title: id, reviewOn: TOMORROW }));
      const { session } = await openSession({ tasks, layout });
      session.setMode(mode);
      const screen = await drawFocus(session);
      if (layout === 'sill') await screen.press('Put away');
      await screen.tap(first, 0);
      await screen.tap(second, 150);
      assert.deepEqual(runIds(session), ['Plants']);
    });
  }

  it('on a later task in the list of Brace leaves that one up', async () => {
    const { session } = await openSession({ tasks: [QUICK, URGENT], layout: 'brace' });
    const screen = await drawFocus(session);
    await screen.tap('UrgentAbout 25 min · Due 15 Dec', 0);
    await screen.tap('QuickAbout 5 min', 150);
    assert.equal(session.card?.task.id, 'urgent');
  });
});
