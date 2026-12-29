import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import type { ProviderId } from '../../src/ai/provider.ts';
import { click, drawFocus } from './drawn.ts';
import { URGENT, openSession, settle } from './sessions.ts';

const FIELD = 'Everything on your mind';

/** Focus with the sheet open and this typed in it. A key counts once it has meant the same for a second. */
async function drawHeap({ mock }: Pick<TestContext, 'mock'>, text: string) {
  let time = 0;
  mock.method(performance, 'now', () => time);
  const { session } = await openSession({ tasks: [URGENT] });
  const screen = await drawFocus(session);
  await screen.press('Capture');
  await screen.press('Empty your head');
  await screen.type(FIELD, text);
  const words = () => screen.page().body.querySelector('.focus-sheet')?.textContent ?? '';
  return { session, screen, words, waitASecond: () => (time += 1000) };
}

describe('the sheet “Empty your head”', () => {
  it('opens from the field for a thought, with the keyboard in its own', async (test) => {
    const { screen } = await drawHeap(test, '');
    assert.equal(screen.page().activeElement, screen.field(FIELD));
  });

  it('has no large key while there is nothing to sort', async (test) => {
    const { screen, words } = await drawHeap(test, ' \n');
    assert.doesNotMatch(words(), /Sort it/);
    await screen.type(FIELD, 'call mum');
    assert.match(words(), /Sort it/);
  });

  it('counts the ticks on its large key, which goes with the last of them', async (test) => {
    const { screen, words } = await drawHeap(test, 'call mum\npay rent');
    const tick = (title: string) => {
      click(screen.field(title));
      return settle();
    };
    await screen.press('Sort it');
    assert.match(words(), /Add 2 tasks/);
    await tick('call mum');
    assert.match(words(), /Add 1 task(?!s)/);
    await tick('pay rent');
    assert.doesNotMatch(words(), /Add \d/);
  });

  it('adds nothing by the second half of a double tap on “Sort it”', async (test) => {
    const { session, screen, waitASecond } = await drawHeap(test, 'call mum');
    const titles = () => session.getState().tasks.map(({ title }) => title);
    await screen.press('Sort it');
    await screen.press('Add 1 task');
    assert.deepEqual(titles(), ['Urgent']);
    waitASecond();
    await screen.press('Add 1 task');
    assert.deepEqual(titles(), ['Urgent', 'call mum']);
  });

  it('goes back to the text, which has the keyboard again', async (test) => {
    const { screen } = await drawHeap(test, 'call mum');
    await screen.press('Sort it');
    await screen.press('Back to the text');
    assert.equal(screen.field(FIELD).value, 'call mum');
    assert.equal(screen.page().activeElement, screen.field(FIELD));
  });

  const readers: [ProviderId | null, string][] = [
    ['anthropic', 'Claude (Anthropic) sorts this, with your key.'],
    ['local', 'The model on your own machine sorts this.'],
    [null, 'Each line becomes a task.'],
  ];
  for (const [id, line] of readers) {
    it(`says who reads it: ${line}`, async () => {
      const { session } = await openSession({ assistant: id && { id, complete: async () => '' } });
      session.openHeap();
      const screen = await drawFocus(session);
      assert.ok(screen.page().body.textContent.includes(line));
    });
  }
});
