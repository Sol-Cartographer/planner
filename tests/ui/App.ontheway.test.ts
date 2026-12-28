import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LAYOUTS } from '../../src/ui/layouts.ts';
import { slowAssistant } from './assistants.ts';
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

/** The same with two thoughts caught, on the win screen. */
async function won(options?: SessionOptions) {
  const opened = await whileRunning(options);
  for (const thought of ['Buy stamps', 'Call mum']) await opened.session.capture(thought);
  await opened.session.didIt();
  await settle();
  return opened;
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

describe('what was caught on the way', () => {
  for (const { id, name } of LAYOUTS) {
    it(`stands in ${name} under all the keys of the win`, async () => {
      const { text } = await won({ layout: id });
      const [win, list = ''] = text().split('Caught on the way');
      for (const key of [/finished/i, /More to do/, /Keep going/]) assert.match(win ?? '', key);
      assert.match(list, /^Buy stampsLet goCall mumLet go/);
    });
  }

  it('is not on the win screen at all when there is nothing', async () => {
    const { session, text } = await whileRunning();
    await session.didIt();
    await settle();
    assert.doesNotMatch(text(), /Caught/);
  });

  it('can be let go once it has been there for a second, and comes back with Undo', async ({ mock }) => {
    const { screen, text } = await won();
    await screen.press('Let go of “Buy stamps”');
    assert.match(text(), /Buy stampsLet go/);
    const soon = performance.now() + 1000;
    mock.method(performance, 'now', () => soon);
    await screen.press('Let go of “Buy stamps”');
    assert.match(text(), /Caught on the wayCall mumLet go/);
    await screen.press('Undo');
    assert.match(text(), /Caught on the wayBuy stampsLet goCall mumLet go/);
  });

  it('waits that second as well when it comes up late, with the answer of an assistant', async ({ mock }) => {
    const { assistant, answer } = slowAssistant();
    const { session, screen, text } = await won({ assistant });
    // Whole, because a second more than a number with decimals can come out a trifle less.
    let now = Math.ceil(performance.now()) + 5000;
    mock.method(performance, 'now', () => now);
    await answer('Buy stamps');
    await screen.press('Let go of “Buy stamps”');
    assert.match(text(), /Buy stampsLet go/);
    now += 1000;
    await screen.press('Let go of “Buy stamps”');
    assert.deepEqual(session.caughtOnTheWay, []);
  });

  it('loses one at a double tap, and not the next as well', async ({ mock }) => {
    const { screen, text } = await won();
    const soon = performance.now() + 1000;
    mock.method(performance, 'now', () => soon);
    await screen.tap('Let go of “Buy stamps”', 0);
    await screen.tap('Let go of “Call mum”', 150);
    assert.match(text(), /Caught on the wayCall mumLet go/);
  });
});
