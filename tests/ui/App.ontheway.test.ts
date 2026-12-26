import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LAYOUTS } from '../../src/ui/layouts.ts';
import { drawFocus } from './drawn.ts';
import { URGENT, openSession, settle } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const FIELD = 'focus-capture-input';

/** Focus with the timer running on its only card. */
async function whileRunning(options: SessionOptions = {}) {
  const { session } = await openSession({ tasks: [URGENT], ...options });
  const screen = await drawFocus(session);
  session.start();
  await settle();
  const { body } = screen.page();
  return { session, screen, body, text: () => body.textContent };
}

describe('a thought caught while the timer runs', () => {
  for (const { id, name } of LAYOUTS) {
    it(`is said in ${name} to be kept, over the step it leads back to, and the keyboard is on Capture again`, async () => {
      const { screen, body, text } = await whileRunning({ layout: id });
      await screen.press('Capture');
      await screen.type(FIELD, 'Buy stamps');
      await screen.press('Save');
      assert.match(text(), /Kept\. Back to(Break it up)?Open the file\./);
      assert.equal(body.querySelector('.focus-aloud')?.textContent, 'Kept. Back to Open the file.');
      assert.equal(screen.page().activeElement.textContent, 'Capture');
    });
  }

  it('is read out each time, also when the words are the same', async () => {
    const { session, body } = await whileRunning();
    const sentences = [];
    for (const thought of ['Buy stamps', 'Call mum']) {
      await session.capture(thought);
      await settle();
      sentences.push(body.querySelector('.focus-aloud')?.children[0]);
    }
    assert.ok(sentences[0] !== sentences[1]);
  });

  it('brings up no other key before the timer has ended, because that would move the card', async () => {
    const { session, body, text } = await whileRunning();
    const keys = () => body.everything.filter(({ localName }) => localName === 'button').map(({ textContent }) => textContent);
    const before = keys();
    for (const thought of ['Buy stamps', 'Call mum']) await session.capture(thought);
    await settle();
    assert.deepEqual(keys(), before);
    await session.didIt();
    await session.keep(null, '');
    await settle();
    assert.match(text(), /Another.*Put away · see all/);
  });
});
