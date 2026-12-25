import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { drawFocus, page } from './drawn.ts';
import { QUICK, noteOf, openSession, settle } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const TITLE = 'focus-edit-title';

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

describe('what is typed in a sheet', () => {
  const ways: [string, (opened: Awaited<ReturnType<typeof typeInPencil>>) => unknown][] = [
    ['by its key', ({ screen }) => screen.press('Done')],
    ['by Escape', () => page.pressKey('Escape')],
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

  it('is saved when the page is hidden, and stays in the sheet', async () => {
    const { screen, saved } = await typeInPencil();
    page.hide();
    await settle();
    assert.equal(await saved(), 'Call Ana');
    assert.equal(screen.field(TITLE).value, 'Call Ana');
  });
});
