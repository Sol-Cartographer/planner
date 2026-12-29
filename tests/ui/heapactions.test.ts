import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { AiProvider } from '../../src/ai/provider.ts';
import { Draft } from '../../src/ui/draft.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import { StubbornStore, URGENT, openSession, settle, writeInNote } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const TEXT = 'call mum\nI am so tired\npay rent';
const REPLY = JSON.stringify({
  tasks: [
    { from: ['call mum'], title: 'Call mum', step: 'Find the phone.' },
    { from: ['pay rent'], title: 'Pay the rent' },
  ],
});

/** An assistant that finds two tasks in the text, once the test lets it. */
function heldAssistant(reply = REPLY) {
  let answer = (): void => undefined;
  let asked = 0;
  const assistant: AiProvider = {
    id: 'anthropic',
    complete: () => {
      asked += 1;
      return new Promise((resolve) => (answer = () => resolve(reply)));
    },
  };
  return { assistant, asked: () => asked, answer: () => (answer(), settle()) };
}

const answering = (reply: string): AiProvider => ({ id: 'anthropic', complete: async () => reply });
const FAILING: AiProvider = { id: 'anthropic', complete: () => Promise.reject(new Error('offline')) };

/** A session with the sheet open and this text in it. */
async function openHeap(options: SessionOptions = {}, text = TEXT) {
  const opened = await openSession({ assistant: answering(REPLY), ...options });
  opened.session.openHeap();
  opened.session.typeInHeap(text);
  return opened;
}

const titles = (session: FocusSession) => session.getState().tasks.map(({ title }) => title);
const heap = (session: FocusSession) => session.getState().heap;
const foundTitles = (session: FocusSession) => heap(session).found.map(({ title }) => title);

describe('opening “Empty your head”', () => {
  it('takes along what stood in the field for a thought, after what is there', async () => {
    const { session } = await openHeap();
    session.closeSheet();
    session.setDraft('buy milk');
    session.openHeap();
    assert.deepEqual([heap(session).text, session.getState().draft], [`${TEXT}\nbuy milk`, '']);
  });

  it('shows what the device kept', async () => {
    const { session } = await openSession({ heap: new Draft('call mum', () => undefined) });
    assert.equal(heap(session).text, 'call mum');
  });
});

describe('sorting a heap', () => {
  it('shows the tasks that were found, and adds none yet', async () => {
    const { session } = await openHeap();
    await session.sortHeap();
    assert.deepEqual([foundTitles(session), heap(session).isChoosing, titles(session)], [['Call mum', 'Pay the rent'], true, []]);
  });

  it('asks once, however often it is pressed', async () => {
    const { assistant, asked, answer } = heldAssistant();
    const { session } = await openHeap({ assistant });
    void session.sortHeap();
    void session.sortHeap();
    await answer();
    assert.equal(asked(), 1);
  });

  it('goes on while the sheet is closed', async () => {
    const { assistant, answer } = heldAssistant();
    const { session } = await openHeap({ assistant });
    void session.sortHeap();
    session.closeSheet();
    await answer();
    session.openHeap();
    assert.deepEqual([foundTitles(session), heap(session).text], [['Call mum', 'Pay the rent'], TEXT]);
  });

  it('counts for the text as it was, and what was added since stays', async () => {
    const { assistant, answer } = heldAssistant();
    const { session } = await openHeap({ assistant });
    void session.sortHeap();
    session.typeInHeap(`${TEXT}\nbuy milk`);
    await answer();
    await session.addFound();
    assert.equal(heap(session).text, 'I am so tired\nbuy milk');
  });

  it('keeps ticks and titles when somebody goes back to the text and changes nothing', async () => {
    const { assistant, asked, answer } = heldAssistant();
    const { session } = await openHeap({ assistant });
    void session.sortHeap();
    await answer();
    session.changeFound(0, { title: 'Ring mum' });
    session.changeFound(1, { isTicked: false });
    session.backToHeap();
    await session.sortHeap();
    assert.deepEqual(heap(session).found.map(({ title, isTicked }) => [title, isTicked]), [['Ring mum', true], ['Pay the rent', false]]);
    assert.equal(asked(), 1);
  });

  it('asks again once the text is another', async () => {
    const { assistant, asked, answer } = heldAssistant();
    const { session } = await openHeap({ assistant });
    void session.sortHeap();
    await answer();
    session.backToHeap();
    session.typeInHeap('buy milk');
    void session.sortHeap();
    await answer();
    assert.equal(asked(), 2);
  });

  it('says so when there is nothing to do in it, and keeps the text', async () => {
    const { session } = await openHeap({ assistant: answering('{"tasks": []}') });
    await session.sortHeap();
    const { line, text, isChoosing } = heap(session);
    assert.deepEqual([line, text, isChoosing], ['Nothing in it needs doing.', TEXT, false]);
  });

  it('adds the tasks at once with “Do it for me”', async () => {
    const { session } = await openHeap();
    session.chooseHeapWay('doIt');
    await session.sortHeap();
    assert.deepEqual([titles(session), session.getState().sheet], [['Call mum', 'Pay the rent'], null]);
  });

  it('makes a task of each line without an assistant, at once with “Do it for me”', async () => {
    const { session } = await openHeap({ assistant: null });
    session.chooseHeapWay('doIt');
    await session.sortHeap();
    assert.deepEqual(titles(session), ['call mum', 'I am so tired', 'pay rent']);
  });

  it('shows the lines first when the assistant fails, also with “Do it for me”, and asks again the next time', async () => {
    const { session, plugin } = await openHeap({ assistant: FAILING });
    session.chooseHeapWay('doIt');
    await session.sortHeap();
    assert.deepEqual([foundTitles(session), titles(session)], [['call mum', 'I am so tired', 'pay rent'], []]);
    assert.match(heap(session).line, /could not sort it/);
    assert.equal(plugin.heapWay, 'doIt');
    session.backToHeap();
    await session.sortHeap();
    assert.equal(heap(session).isChoosing, true);
  });
});

describe('adding what was found', () => {
  async function chosen(options: SessionOptions = {}) {
    const opened = await openHeap(options);
    await opened.session.sortHeap();
    return opened;
  }

  it('adds what is ticked under the title it was given, and leaves the rest in the text', async () => {
    const { session } = await chosen();
    session.changeFound(0, { title: 'Ring mum' });
    session.changeFound(1, { isTicked: false });
    await session.addFound();
    assert.deepEqual([titles(session), heap(session).text], [['Ring mum'], 'I am so tired\npay rent']);
  });

  it('goes back to the title that was found where it was left blank', async () => {
    const { session } = await chosen();
    session.changeFound(0, { title: ' ' });
    await session.addFound();
    assert.deepEqual(titles(session), ['Call mum', 'Pay the rent']);
  });

  it('closes the sheet, leaves the card on screen and says what came of it', async () => {
    const { session } = await chosen({ tasks: [URGENT] });
    await session.addFound();
    const { sheet, undoLine } = session.getState();
    assert.deepEqual([sheet, session.card?.task.id], [null, 'urgent']);
    assert.equal(undoLine, '2 tasks from what you wrote. The rest is still there.');
  });

  it('says nothing of a rest where there is none', async () => {
    const { session } = await openHeap({}, 'pay rent');
    await session.sortHeap();
    await session.addFound();
    assert.equal(session.getState().undoLine, '1 task from what you wrote.');
  });

  it('brings the first card where there was none', async () => {
    const { session } = await openHeap({}, 'pay rent');
    await session.sortHeap();
    await session.addFound();
    assert.deepEqual([session.card?.task.title, session.getState().status], ['Pay the rent', 'Your first card']);
  });

  it('leads back to the step while a timer runs, and does not call the tasks caught on the way', async () => {
    const { session } = await openHeap({ tasks: [URGENT] });
    session.start();
    session.openHeap();
    await session.sortHeap();
    await session.addFound();
    assert.equal(session.getState().thoughtsKept, 1);
    await session.didIt();
    assert.deepEqual(session.caughtOnTheWay, []);
  });

  it('is done once, however often it is pressed', async () => {
    const { session } = await chosen();
    await Promise.all([session.addFound(), session.addFound()]);
    assert.equal(titles(session).length, 2);
  });

  it('keeps what could not be saved, in the text and on the screen', async () => {
    const store = new StubbornStore();
    const { session } = await chosen({ store });
    const { createTask } = store;
    store.createTask = async (...draft) => {
      const task = await createTask.apply(store, draft);
      store.refusing = true;
      return task;
    };
    await session.addFound();
    assert.deepEqual([titles(session), foundTitles(session)], [['Call mum'], ['Pay the rent']]);
    assert.deepEqual([heap(session).text, heap(session).isChoosing, session.getState().sheet], ['I am so tired\npay rent', true, 'heap']);
    store.refusing = false;
    await session.addFound();
    assert.deepEqual(titles(session), ['Call mum', 'Pay the rent']);
  });
});

describe('Undo of a heap', () => {
  async function added(options: SessionOptions = {}) {
    const opened = await openHeap(options);
    await opened.session.sortHeap();
    await opened.session.addFound();
    return opened;
  }

  it('takes every task away again and gives the text back, with the card as it was', async () => {
    const { session, store } = await added({ tasks: [URGENT] });
    const { status } = session.getState();
    await session.undo();
    assert.deepEqual([titles(session), (await store.loadTasks()).length, heap(session).text], [['Urgent'], 1, TEXT]);
    assert.deepEqual([session.getState().status, session.getState().undoLine], [status, null]);
  });

  it('leaves a task that was changed since as it is, and its words out of the text', async () => {
    const { session, store } = await added();
    await writeInNote(store, 'Call mum', { due: TODAY });
    await session.undo();
    assert.deepEqual([titles(session), heap(session).text], [['Call mum'], 'I am so tired\npay rent']);
  });

  it('is still offered when it could not be done, and goes on from there', async () => {
    const store = new StubbornStore();
    const { session } = await added({ store });
    store.refusing = true;
    await session.undo();
    assert.notEqual(session.getState().undoLine, null);
    store.refusing = false;
    await session.undo();
    assert.deepEqual([titles(session), heap(session).text], [[], TEXT]);
  });
});
