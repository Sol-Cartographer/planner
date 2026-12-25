import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { actOnLeaving } from '../../src/ui/leaving.ts';

/** A page that can be hidden and shown, and how often what is left on it was saved. */
function sheetOnPage() {
  const page = Object.assign(new EventTarget(), { hidden: false });
  let saved = 0;
  const leave = actOnLeaving(page, () => (saved += 1));
  const turn = (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  return { leave, hide: () => turn(true), show: () => turn(false), savedTimes: () => saved };
}

describe('what a sheet holds', () => {
  it('is saved each time the page is hidden, and not when it is shown again', () => {
    const { hide, show, savedTimes } = sheetOnPage();
    hide();
    assert.equal(savedTimes(), 1);
    show();
    assert.equal(savedTimes(), 1);
    hide();
    assert.equal(savedTimes(), 2);
  });

  it('is saved when the sheet goes, and never after that', () => {
    const { leave, hide, savedTimes } = sheetOnPage();
    leave();
    hide();
    assert.equal(savedTimes(), 1);
  });
});
