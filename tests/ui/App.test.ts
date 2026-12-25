import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { drawFocus } from './drawn.ts';
import { QUICK, noteOf, openSession, settle } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const TITLE = 'focus-edit-title';
const PICK_UP = 'focus-pick-up';

async function openFocus(options: SessionOptions) {
  const { session, store } = await openSession(options);
  return { session, store, screen: await drawFocus(session) };
}

/** Focus with the pencil open, and another title typed there. */
async function typeInPencil() {
  const opened = await openFocus({ tasks: [QUICK] });
  await opened.screen.press('Edit this card');
  await opened.screen.type(TITLE, 'Call Ana');
  return { ...opened, saved: async () => (await noteOf(opened.store, 'quick')).title };
}

type Opened = Awaited<ReturnType<typeof typeInPencil>>;

describe('what is typed in a sheet', () => {
  const ways: [string, (opened: Opened) => unknown][] = [
    ['by its key', ({ screen }) => screen.press('Done')],
    ['by Escape', ({ screen }) => screen.page().pressKey('Escape')],
    ['for another sheet', ({ session }) => session.openSheet('look')],
    ['with its tab', ({ screen }) => screen.close()],
  ];
  for (const [how, close] of ways) {
    it(`is saved when the sheet is closed ${how}`, async () => {
      const opened = await typeInPencil();
      await close(opened);
      await settle();
      assert.equal(await opened.saved(), 'Call Ana');
    });
  }

  const leaves: [string, (opened: Opened) => void][] = [
    ['the page is hidden', ({ screen }) => screen.page().hide()],
    ['the app says that it is about to quit', ({ session }) => session.leave()],
  ];
  for (const [when, leave] of leaves) {
    it(`is saved when ${when}, and stays in the sheet`, async () => {
      const opened = await typeInPencil();
      leave(opened);
      await settle();
      assert.equal(await opened.saved(), 'Call Ana');
      assert.equal(opened.screen.field(TITLE).value, 'Call Ana');
    });
  }
});

describe('a sheet that was open when its tab was moved to a window of its own', () => {
  async function moveWithPencil() {
    const opened = await typeInPencil();
    await opened.screen.moveToOwnWindow();
    return { ...opened, keyboardIsAt: (selector: string) => opened.screen.page().activeElement.matches(selector) };
  }

  it('is saved when that window is hidden', async () => {
    const { screen, saved } = await moveWithPencil();
    screen.page().hide();
    await settle();
    assert.equal(await saved(), 'Call Ana');
  });

  it('closes at Escape, and gives the keyboard back to the key that opened it', async () => {
    const { session, screen, keyboardIsAt } = await moveWithPencil();
    screen.page().pressKey('Escape');
    await settle();
    assert.equal(session.getState().sheet, null);
    assert.ok(keyboardIsAt('.focus-face__pencil'));
  });

  it('keeps the keyboard when a key goes away with its own press', async () => {
    const { screen, keyboardIsAt } = await moveWithPencil();
    await screen.type('focus-edit-due', '2026-12-20');
    await screen.press('No date');
    assert.ok(keyboardIsAt('.focus-sheet__panel'));
  });
});

describe('what is typed on the win screen', () => {
  it('is saved when the app may be left', async () => {
    const { session, store, screen } = await openFocus({ tasks: [QUICK] });
    session.start();
    await session.didIt();
    await settle();
    await screen.type(PICK_UP, 'Page two.');
    session.leave();
    await settle();
    assert.equal((await noteOf(store, 'quick')).pickUp, 'Page two.');
  });
});
