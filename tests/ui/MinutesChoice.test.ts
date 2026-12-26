import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { drawFocus } from './drawn.ts';
import { QUICK, noteOf, openSession, settle } from './sessions.ts';
import { OTHER_MINUTES, pause } from './typing.ts';

type Shown = [inField: string, pressed: string | null];

/** The pencil of a task that takes this long. */
async function openPencil(minutes: number | null) {
  const { session, store } = await openSession({ tasks: [{ ...QUICK, minutes }] });
  const screen = await drawFocus(session);
  await screen.press('Edit this card');
  return {
    ...screen,
    type: (text: string) => screen.type(OTHER_MINUTES, text),
    leaveField: async () => {
      screen.field('focus-edit-title').focus();
      await settle();
    },
    shown: (): Shown => {
      const pressed = screen.page().querySelector('.focus-sheet .focus-minutes [aria-pressed="true"]');
      return [screen.field(OTHER_MINUTES).value, pressed?.textContent ?? null];
    },
    inNote: async () => (await noteOf(store, 'quick')).minutes,
  };
}

describe('a number of minutes', () => {
  const lengths: [string, number | null, Shown][] = [
    ['stands in the field when there is no key for it', 25, ['25', null]],
    ['is on its key when there is one', 30, ['', '30']],
    ['is nowhere while nobody has said', null, ['', null]],
  ];
  for (const [what, minutes, shown] of lengths) {
    it(what, async () => assert.deepEqual((await openPencil(minutes)).shown(), shown));
  }

  it('is typed in digits and nothing else', async () => {
    const { type, shown } = await openPencil(null);
    await type('4 b5');
    assert.deepEqual(shown(), ['45', null]);
  });

  const typed: [string, string, Shown][] = [
    ['stays in the field', '7', ['7', null]],
    ['goes to the key there is for it', '15', ['', '15']],
    ['becomes the longest there is when it is longer', '600', ['480', null]],
    ['goes when it is none', '0', ['', null]],
  ];
  for (const [what, digits, left] of typed) {
    it(`${what}, but only once the field is left: ${digits}`, async () => {
      const { type, field, leaveField, shown } = await openPencil(30);
      await type(digits);
      assert.equal(field(OTHER_MINUTES).value, digits);
      await leaveField();
      assert.deepEqual(shown(), left);
    });
  }

  it('presses the key there is for it at once, so that nobody presses that to be sure and takes it back', async () => {
    const { type, shown } = await openPencil(null);
    await type('15');
    assert.deepEqual(shown(), ['15', '15']);
  });

  for (const digits of ['7', '', '0']) {
    it(`gives way to a key that is pressed, though an iPhone leaves the keyboard in the field: “${digits}”`, async () => {
      const { type, key, shown } = await openPencil(25);
      await type(digits);
      key('30 min').dispatchEvent(new Event('click'));
      await settle();
      assert.deepEqual(shown(), ['', '30']);
    });
  }

  for (const [how, digits] of [['is emptied', ''], ['says 0', '0']] as const) {
    it(`is what nobody has said once the field ${how}`, async () => {
      const { type, inNote } = await openPencil(25);
      await type(digits);
      await pause();
      assert.equal(await inNote(), null);
    });
  }

  for (const stray of ['x', '.', ' ', 'about an hour']) {
    it(`stays on its key, and in the note, when this comes into the empty field: “${stray}”`, async () => {
      const { type, shown, inNote } = await openPencil(30);
      await type(stray);
      await pause();
      assert.deepEqual([shown(), await inNote()], [['', '30'], 30]);
    });
  }
});

it('the field is empty for the next appointment, though the keyboard is still in it', async () => {
  const { session } = await openSession();
  const screen = await drawFocus(session);
  session.setMode('day');
  await settle();
  await screen.type('focus-day-title', 'Haircut');
  await screen.type('focus-day-time', '15:00');
  await screen.type(OTHER_MINUTES, '25');
  screen.field(OTHER_MINUTES).closest('form')?.dispatchEvent(new Event('submit'));
  await settle();
  assert.equal(session.getState().appointments[0]?.minutes, 25);
  assert.equal(screen.field(OTHER_MINUTES).value, '');
});
