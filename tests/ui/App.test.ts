import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import type { LayoutId } from '../../src/settings.ts';
import { Draft } from '../../src/ui/draft.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { drawFocus } from './drawn.ts';
import { OPENED_TODAY, PACKING, QUICK, StubbornStore, URGENT, noteOf, openSession, renameNote, settle } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const TITLE = 'focus-edit-title';
const PICK_UP = 'focus-pick-up';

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

type Opened = Awaited<ReturnType<typeof typeInPencil>>;

/** Goes from the card on screen to its win screen. */
async function win(session: FocusSession): Promise<void> {
  session.start();
  await session.didIt();
  await settle();
}

describe('what is typed in a sheet', () => {
  const ways: [string, (opened: Opened) => unknown][] = [
    ['by its key', ({ screen }) => screen.press('Done')],
    ['by Escape', ({ screen }) => screen.page().pressKey('Escape')],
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

  const leaves: [string, (opened: Opened) => void][] = [
    ['the page is hidden', ({ screen }) => screen.page().hide()],
    ['the app says that it is about to quit', ({ session }) => session.leave()],
  ];
  for (const [when, leave] of leaves) {
    it(`is saved when ${when}, and stays in the sheet`, async () => {
      const opened = await typeInPencil();
      leave(opened);
      await settle();
      assert.equal(await opened.saved(), 'Call Ana');
      assert.equal(opened.screen.field(TITLE).value, 'Call Ana');
    });
  }
});

describe('Escape', () => {
  it('goes no further when it closes a sheet, and is left to the app when there is none', async () => {
    const { screen } = await typeInPencil();
    const isFree = [screen.page().pressKey('Escape')];
    await settle();
    isFree.push(screen.page().pressKey('Escape'));
    assert.deepEqual(isFree, [false, true]);
  });
});

describe('a sheet that was open when its tab was moved to a window of its own', () => {
  async function moveWithPencil() {
    const opened = await typeInPencil();
    await opened.screen.moveToOwnWindow();
    return { ...opened, keyboardIsAt: (selector: string) => opened.screen.page().activeElement.matches(selector) };
  }

  it('is saved when that window is hidden', async () => {
    const { screen, saved } = await moveWithPencil();
    screen.page().hide();
    await settle();
    assert.equal(await saved(), 'Call Ana');
  });

  it('closes at Escape, and gives the keyboard back to the key that opened it', async () => {
    const { session, screen, keyboardIsAt } = await moveWithPencil();
    screen.page().pressKey('Escape');
    await settle();
    assert.equal(session.getState().sheet, null);
    assert.ok(keyboardIsAt('.focus-face__pencil'));
  });

  it('keeps the keyboard when a key goes away with its own press', async () => {
    const { screen, keyboardIsAt } = await moveWithPencil();
    await screen.type('focus-edit-due', '2026-12-20');
    await screen.press('No date');
    assert.ok(keyboardIsAt('.focus-sheet__panel'));
  });
});

describe('what is typed on the win screen', () => {
  async function typeAfterWin() {
    const opened = await openFocus({ tasks: [QUICK, URGENT] });
    await win(opened.session);
    await opened.screen.type(PICK_UP, 'Page two.');
    return opened;
  }

  it('is saved when the app may be left', async () => {
    const { session, store } = await typeAfterWin();
    session.leave();
    await settle();
    assert.equal((await noteOf(store, 'quick')).pickUp, 'Page two.');
  });

  it('is not there any more at the next win', async () => {
    const { session, screen } = await typeAfterWin();
    await session.keep(null, 'Page two.');
    await win(session);
    assert.equal(screen.field(PICK_UP).value, '');
  });
});

describe('a half typed thought', () => {
  const IN_CALM = 'focus-capture-input';
  const IN_FULL = 'focus-quick-capture';

  async function openCapture(options: SessionOptions) {
    const opened = await openFocus(options);
    opened.session.openSheet('capture');
    await settle();
    return opened;
  }

  it('is the same on every screen and in every tab', async () => {
    const draft = new Draft('', () => undefined);
    const [one, other] = [await openCapture({ draft }), await openCapture({ draft })];
    await one.screen.type(IN_CALM, 'Call mu');
    assert.equal(other.screen.field(IN_CALM).value, 'Call mu');
    one.session.setMode('full');
    await settle();
    assert.equal(one.screen.field(IN_FULL).value, 'Call mu');
  });

  it('becomes a task only when it is caught, and then leaves the field', async () => {
    const { session, screen } = await openCapture({});
    await screen.type(IN_CALM, 'Call mum');
    session.setMode('full');
    await settle();
    assert.equal(session.getState().tasks.length, 0);
    await screen.press('Catch it');
    assert.deepEqual(session.getState().tasks.map(({ title }) => title), ['Call mum']);
    assert.equal(screen.field(IN_FULL).value, '');
  });

  it('is in the field again when it could not be saved', async () => {
    const store = new StubbornStore({ progress: OPENED_TODAY });
    const { screen } = await openCapture({ store });
    store.refusing = true;
    await screen.type(IN_CALM, 'Call mum');
    await screen.press('Save');
    assert.equal(screen.field(IN_CALM).value, 'Call mum');
  });
});

describe('what is typed about a task whose note gets another name', () => {
  /** Focus with one task, and the way to rename its note. */
  async function openWith(task: Task, layout: LayoutId = 'instrument') {
    const opened = await openFocus({ tasks: [task], layout });
    const rename = async () => {
      await renameNote(opened.store, task.id, 'Another name');
      await opened.session.noteRenamed(task.id, 'Another name');
      await settle();
    };
    return { ...opened, rename, renamed: () => noteOf(opened.store, 'Another name') };
  }

  it('stays in the pencil, and is saved in that note', async () => {
    const { screen, rename, renamed } = await openWith(QUICK);
    await screen.press('Edit this card');
    await screen.type(TITLE, 'Call Ana');
    await rename();
    assert.equal(screen.field(TITLE).value, 'Call Ana');
    await screen.press('Done');
    assert.equal((await renamed()).title, 'Call Ana');
  });

  it('goes from the pencil into that note, and not into another that has its old name by then', async () => {
    const { session, store, screen, rename, renamed } = await openWith(QUICK);
    await screen.press('Edit this card');
    await screen.type(TITLE, 'Call Ana');
    await rename();
    // Catching a thought closes the pencil, which saves what is typed there.
    await session.capture('quick');
    await settle();
    assert.equal((await renamed()).title, 'Call Ana');
    assert.equal((await noteOf(store, 'quick')).title, 'quick');
  });

  it('stays among the mini tasks, one that is half typed and one that is reworded', async () => {
    const { session, screen, rename, renamed } = await openWith(PACKING);
    await session.openAbout('minis', 'packing');
    await settle();
    await screen.type('Add one', 'Find the k');
    await screen.press('Change “Weigh the bag”');
    await screen.type('Its words', 'Weigh the big bag');
    await rename();
    assert.deepEqual([screen.field('Add one').value, screen.field('Its words').value], ['Find the k', 'Weigh the big bag']);
    await screen.press('Close');
    assert.deepEqual((await renamed()).miniTasks.slice(-2).map(({ text }) => text), ['Weigh the big bag', 'Find the k']);
  });

  it('stays on the plan sheet', async () => {
    const { session, store, screen, rename } = await openWith(QUICK);
    await session.openAbout('plan', 'quick');
    await settle();
    await screen.type('focus-plan-time', '16:10');
    await rename();
    await screen.press('Plan it');
    assert.match(store.plan, /16:10-16:25 \[\[Another name\]\]/);
  });

  it('stays on the win screen', async () => {
    const { session, screen, rename, renamed } = await openWith(QUICK);
    await win(session);
    await screen.type(PICK_UP, 'Page two.');
    await rename();
    assert.equal(screen.field(PICK_UP).value, 'Page two.');
    await screen.close();
    assert.equal((await renamed()).pickUp, 'Page two.');
  });

  it('stays in the field that the win screen of Brace opens with a key', async ({ mock }) => {
    const { session, screen, rename } = await openWith(QUICK, 'brace');
    await win(session);
    // For a second after the win its keys do nothing.
    const soon = performance.now() + 1000;
    mock.method(performance, 'now', () => soon);
    await screen.press('More to do');
    await screen.type('focus-brace-pick-up', 'Page two.');
    await rename();
    assert.equal(screen.field('focus-brace-pick-up').value, 'Page two.');
  });
});
