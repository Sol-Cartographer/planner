import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Draft } from '../../src/ui/draft.ts';
import { makeTask } from '../helpers.ts';
import { drawFocus } from './drawn.ts';
import type { TestElement } from './page.ts';
import { openSession, settle } from './sessions.ts';

const IN_CALM = 'focus-capture-input';
const IN_FULL = 'focus-quick-capture';
const IN_PENCIL = 'focus-edit-title';

/** Focus with one of the fields that grow on the screen, and these words in it. */
async function openField(where: typeof IN_CALM | typeof IN_FULL | typeof IN_PENCIL, words = '') {
  const tasks = where === IN_PENCIL ? [makeTask({ id: 'call', title: words })] : [];
  const { session } = await openSession({ tasks, draft: new Draft(words, () => undefined) });
  if (where === IN_CALM) session.openSheet('capture');
  else if (where === IN_FULL) session.setMode('full');
  else await session.openAbout('edit', 'call');
  const { field } = await drawFocus(session);
  return { session, field: () => field(where), titles: () => session.getState().tasks.map(({ title }) => title) };
}

/** What the browser does when `text` is to come in. Unless the page refuses it, it stands before the caret, and the page is told. */
async function insert(field: TestElement, text: string, inputType: string): Promise<{ isRefused: boolean }> {
  const isRefused = !field.dispatchEvent(Object.assign(new Event('beforeinput', { cancelable: true }), { inputType }));
  if (!isRefused) {
    const caret = field.selectionEnd;
    field.value = field.value.slice(0, caret) + text + field.value.slice(caret);
    field.selectionEnd = caret + text.length;
    field.dispatchEvent(Object.assign(new Event('input'), { inputType }));
  }
  await settle();
  return { isRefused };
}

describe('a field that grows with its words', () => {
  for (const where of [IN_CALM, IN_FULL] as const) {
    it(`catches the thought at Enter: ${where}`, async () => {
      const { field, titles } = await openField(where, 'Call mum');
      await insert(field(), '\n', 'insertLineBreak');
      assert.deepEqual(titles(), ['Call mum']);
    });
  }

  it('closes the pencil at Enter, with the title saved, as Done does', async () => {
    const { session, field, titles } = await openField(IN_PENCIL, 'Call mum');
    await insert(field(), ' and dad', 'insertText');
    await insert(field(), '\n', 'insertLineBreak');
    assert.deepEqual([session.getState().sheet, titles()], [null, ['Call mum and dad']]);
  });

  for (const where of [IN_CALM, IN_FULL, IN_PENCIL] as const) {
    it(`has a copy of the words behind it from the start, which makes it as tall as they are: ${where}`, async () => {
      const { field } = await openField(where, 'Call the dentist about the tooth');
      assert.equal(field().nextSibling?.textContent, 'Call the dentist about the tooth');
    });
  }

  it('refuses the line break of Enter, or the browser would go on to scroll to a caret whose field is gone', async () => {
    const { field } = await openField(IN_CALM, 'Call mum');
    assert.deepEqual(await insert(field(), '\n', 'insertLineBreak'), { isRefused: true });
  });

  it('begins no new line at Enter when there is nothing to catch', async () => {
    const { field } = await openField(IN_FULL);
    await insert(field(), '\n', 'insertLineBreak');
    assert.equal(field().value, '');
  });

  for (const [pasted, becomes] of [
    ['milk\neggs', 'milk eggs'],
    ['milk\n\neggs', 'milk  eggs'],
    ['milk\n', 'milk'],
  ] as const) {
    it(`takes ${JSON.stringify(pasted)} as “${becomes}”, and leaves the caret behind it`, async () => {
      const { field } = await openField(IN_CALM, 'Buy  today');
      field().selectionEnd = 'Buy '.length;
      await insert(field(), pasted, 'insertFromPaste');
      const { value, selectionEnd } = field();
      assert.deepEqual([value, selectionEnd], [`Buy ${becomes} today`, `Buy ${becomes}`.length]);
    });
  }

  it('is a field of one line for a screen reader, which hears the words once', async () => {
    const { field } = await openField(IN_CALM, 'Call mum');
    assert.equal(field().attributes.get('aria-multiline'), 'false');
    assert.equal(field().nextSibling?.attributes.get('aria-hidden'), 'true');
  });
});
