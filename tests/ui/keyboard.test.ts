import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { drawKeepingKeyboard } from '../../src/ui/keyboard.ts';

const MARKED = '.focus-sheet [data-keyboard]';
const SHEET = '.focus-sheet__panel';
const SWITCH = '.focus-head [aria-pressed="true"]';
const PAGE = '.focus__scroll';

interface Place {
  name: string;
  isInFocus: boolean;
  focus(): void;
}

/** A page with a key inside Focus and an editor beside it. After a drawing only `left` is there in Focus. */
function pageWith(left: string[]) {
  const body = { name: 'nowhere', isInFocus: false, focus: () => undefined };
  const page = { body, activeElement: body as Place };
  const place = (name: string, isInFocus = true): Place => ({
    name,
    isInFocus,
    focus() {
      page.activeElement = this;
    },
  });
  const focus = {
    ownerDocument: page,
    contains: (element: Place) => element.isInFocus,
    querySelector: (selector: string) => (left.includes(selector) ? place(selector) : null),
  } as unknown as HTMLElement;
  return {
    focus,
    key: place('key'),
    field: place('field'),
    editor: place('editor', false),
    draw: (drawing: () => void) => drawKeepingKeyboard(drawing, [focus]),
    takeAway: () => (page.activeElement = body),
    holder: () => page.activeElement.name,
  };
}

describe('the keyboard, when the key that was pressed goes away with the press', () => {
  const places: [string, string[], string][] = [
    ['goes to the switch, which says what screen this is', [PAGE, SWITCH], SWITCH],
    ['goes to the page where there is no switch', [PAGE], PAGE],
    ['stays in the sheet that is open', [PAGE, SWITCH, SHEET], SHEET],
    ['goes to the field that a sheet has marked for it', [PAGE, SWITCH, SHEET, MARKED], MARKED],
  ];
  for (const [what, left, home] of places) {
    it(what, () => {
      const { key, draw, takeAway, holder } = pageWith(left);
      key.focus();
      draw(takeAway);
      assert.equal(holder(), home);
    });
  }

  it('is left with a field that asked for it in the same drawing', () => {
    const { key, field, draw, holder } = pageWith([PAGE, SWITCH]);
    key.focus();
    draw(() => field.focus());
    assert.equal(holder(), 'field');
  });

  it('is never taken from outside Focus', () => {
    const { editor, draw, takeAway, holder } = pageWith([PAGE, SWITCH]);
    editor.focus();
    draw(() => undefined);
    assert.equal(holder(), 'editor');
    draw(takeAway);
    assert.equal(holder(), 'nowhere');
  });

  it('is looked after on the page of each Focus, since one can be in a window of its own', () => {
    const [main, own] = [pageWith([PAGE]), pageWith([PAGE, SWITCH])];
    main.editor.focus();
    own.key.focus();
    drawKeepingKeyboard(own.takeAway, [main.focus, own.focus]);
    assert.deepEqual([main.holder(), own.holder()], ['editor', SWITCH]);
  });
});
