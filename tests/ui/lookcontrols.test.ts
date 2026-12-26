import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { drawFocus } from './drawn.ts';
import { openSession, settle } from './sessions.ts';

/** The Look sheet, and what the browser does when one of its parts is folded or unfolded. */
async function openLook() {
  const { session } = await openSession();
  const screen = await drawFocus(session);
  session.openSheet('look');
  await settle();
  const sheet = screen.page().querySelector('.focus-sheet__panel')!;
  const partOf = (title: string) => sheet.everything.find(({ localName, textContent }) => localName === 'details' && textContent.startsWith(title))!;
  const turn = (title: string, open: boolean) => {
    const part = Object.assign(partOf(title), { open });
    part.dispatchEvent(new Event('toggle'));
  };
  return { sheet, partOf, turn };
}

describe('a part of a sheet that folds', () => {
  it('is brought into sight once it is unfolded', async () => {
    const { sheet, partOf, turn } = await openLook();
    turn('Buttons', true);
    assert.equal(sheet.scrollTop, partOf('Buttons').offsetTop);
  });

  it('holds back a second tap on its heading, which would land on what has come to lie there', async () => {
    const { partOf, turn } = await openLook();
    const tap = () => partOf('Buttons').dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { detail: 1 }));
    const counts = [tap()];
    turn('Buttons', true);
    counts.push(tap());
    assert.deepEqual(counts, [true, false]);
  });

  it('moves nothing when it is folded', async () => {
    const { sheet, turn } = await openLook();
    turn('Buttons', false);
    assert.equal(sheet.scrollTop, 0);
  });

  it('moves nothing when it is open from the start, which the browser tells in the same way', async () => {
    const { sheet, turn } = await openLook();
    turn('Design', true);
    assert.equal(sheet.scrollTop, 0);
  });
});
