import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';

import type { TFile } from 'obsidian';

import { TestElement, TestPage } from '../ui/page.ts';
import type { Place } from '../ui/page.ts';
import { Platform } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';

const TWO_TASKS = { 'Focus/tasks/Call mum.md': '', 'Focus/tasks/Tax.md': '' };

/** Longer than the view gathers what it hears. */
const A_MOMENT_MS = 1000;

async function openWith(texts: Record<string, string>) {
  const { app, run, session } = await loadPlugin(texts);
  await run('Open');
  const { vault } = app;
  return {
    app,
    vault,
    session: session(),
    fileAt: (path: string) => vault.getFileByPath(path) as unknown as TFile,
    titles: () => session().getState().tasks.map(({ title }) => title),
  };
}

async function aMomentLater(): Promise<void> {
  mock.timers.tick(A_MOMENT_MS);
  await settled();
}

describe('the Focus tab', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));

  it('shows what was written in a note outside Focus', async () => {
    const { vault, fileAt, titles } = await openWith(TWO_TASKS);
    await vault.process(fileAt('Focus/tasks/Call mum.md'), () => '---\ntitle: Ring mum back\n---\n');
    await aMomentLater();
    assert.deepEqual(titles().sort(), ['Ring mum back', 'Tax']);
  });

  it('reads a note once for changes that come together, and is at rest again after that', async () => {
    const { vault, fileAt, session } = await openWith(TWO_TASKS);
    const noteChanged = mock.method(session, 'noteChanged');
    for (const words of ['Ring', 'Ring her', 'Ring her back']) await vault.process(fileAt('Focus/tasks/Call mum.md'), () => words);
    for (let moment = 0; moment < 3; moment += 1) await aMomentLater();
    assert.equal(noteChanged.mock.callCount(), 1);
  });

  it('takes in a note that sync brought, and lets go of one that it took', async () => {
    const { vault, fileAt, titles } = await openWith(TWO_TASKS);
    vault.folders.add('Focus/tasks');
    await vault.create('Focus/tasks/From the phone.md', '');
    await vault.delete(fileAt('Focus/tasks/Tax.md'));
    await aMomentLater();
    assert.deepEqual(titles().sort(), ['Call mum', 'From the phone']);
  });

  it('keeps the card of a note that gets another name, and drops that of one moved out of the folder', async () => {
    const { vault, fileAt, session } = await openWith({ 'Focus/tasks/Call mum.md': '' });
    await vault.rename(fileAt('Focus/tasks/Call mum.md'), 'Focus/tasks/Call home.md');
    await aMomentLater();
    assert.equal(session.card?.task.id, 'Call home');
    await vault.rename(fileAt('Focus/tasks/Call home.md'), 'Elsewhere/Call home.md');
    await aMomentLater();
    assert.equal(session.card, null);
  });

  it('knows a note by its new name at once, so that nothing typed is saved to one that is gone', async () => {
    const { vault, fileAt, session } = await openWith({ 'Focus/tasks/Call mum.md': '' });
    await vault.rename(fileAt('Focus/tasks/Call mum.md'), 'Focus/tasks/Call home.md');
    await session.minis.add('Call mum', ['Find the number']);
    assert.match(vault.texts.get('Focus/tasks/Call home.md') ?? '', /- \[ \] Find the number/);
    assert.equal(session.card?.task.id, 'Call home');
  });

  it('follows the plan', async () => {
    const { vault, fileAt, session } = await openWith({ ...TWO_TASKS, 'Focus/plan.md': '' });
    await vault.process(fileAt('Focus/plan.md'), () => `- ${session.getState().today} 23:00-23:30 [[Tax]]\n`);
    await aMomentLater();
    assert.deepEqual(session.getState().blocks.map(({ taskId }) => taskId), ['Tax']);
  });

  it('has what is typed saved when its page is hidden, also after it was moved to a window of its own', async () => {
    const { app, session } = await openWith(TWO_TASKS);
    let saved = 0;
    session.onLeaving(() => (saved += 1));
    const hide = (page: TestPage) => {
      page.hidden = true;
      page.dispatchEvent(new Event('visibilitychange'));
      return saved;
    };
    const { contentEl } = app.workspace.leaves[0]!.view!;
    const { ownerDocument: main } = contentEl;
    assert.equal(hide(main), 1);
    const own = new TestPage();
    contentEl.moveTo(own);
    assert.deepEqual([hide(main), hide(own)], [1, 2]);
  });

  it('listens to nothing any more once it is closed', async () => {
    const { app, run } = await loadPlugin(TWO_TASKS);
    const listening = () => app.vault.refs.length + app.workspace.refs.length;
    const before = listening();
    await run('Open');
    assert.ok(listening() > before);
    await app.workspace.leaves[0]?.view?.close();
    assert.equal(listening(), before);
  });
});

describe('what a tab keeps free at its foot for the status bar', () => {
  const AT_THE_RIGHT: Place = { left: 980, top: 40, right: 1280, bottom: 800 };
  const BAR: Place = { left: 900, top: 773, right: 1280, bottom: 800 };
  /** As it is before any plugin has put its words there. */
  const EMPTY_BAR: Place = { ...BAR, top: 782 };

  /** An open tab that lies there, in a window whose status bar lies there. */
  async function openBeside(pane: Place, bar: Place) {
    const { app, run } = await loadPlugin(TWO_TASKS);
    const statusBar = Object.assign(new TestElement('div', app.page), { place: bar });
    statusBar.setAttribute('class', 'status-bar');
    app.page.body.insertBefore(statusBar, null);
    await run('Open');
    const view = app.workspace.leaves[0]!.view!;
    const { contentEl } = view;
    contentEl.place = pane;
    view.onResize();
    return { app, view, contentEl, statusBar, kept: () => contentEl.properties.get('--focus-status-bar') };
  }

  const places: [string, Place, Place, string][] = [
    ['is as much as that covers of it', AT_THE_RIGHT, BAR, '27px'],
    ['is nothing when it lies beside the bar', { ...AT_THE_RIGHT, left: 0, right: 600 }, BAR, '0px'],
    ['is nothing when it ends above the bar', { ...AT_THE_RIGHT, bottom: 770 }, BAR, '0px'],
    ['is nothing when a theme has the bar at the top', AT_THE_RIGHT, { ...BAR, top: 45, bottom: 72 }, '0px'],
    ['is nothing when a theme has the bar at the left', AT_THE_RIGHT, { ...BAR, left: 0, right: 380 }, '0px'],
  ];
  for (const [what, pane, bar, room] of places) {
    it(what, async () => assert.equal((await openBeside(pane, bar)).kept(), room));
  }

  it('is what Obsidian itself keeps free for its floating bar on a phone', async (t) => {
    Platform.isMobile = true;
    t.after(() => (Platform.isMobile = false));
    assert.equal((await openBeside(AT_THE_RIGHT, BAR)).kept(), 'var(--view-bottom-spacing)');
  });

  it('is nothing once it is in a window of its own, which has no bar', async () => {
    const { contentEl, kept } = await openBeside(AT_THE_RIGHT, BAR);
    contentEl.moveTo(new TestPage());
    assert.equal(kept(), '0px');
  });

  it('grows with the bar, which is still empty when Obsidian starts', async () => {
    const { statusBar, kept } = await openBeside(AT_THE_RIGHT, EMPTY_BAR);
    assert.equal(kept(), '18px');
    statusBar.resizeTo(BAR);
    assert.equal(kept(), '27px');
  });

  it('grows with the bar also after the tab came back from a window of its own', async () => {
    const { app, contentEl, statusBar, kept } = await openBeside(AT_THE_RIGHT, EMPTY_BAR);
    contentEl.moveTo(new TestPage());
    contentEl.moveTo(app.page);
    statusBar.resizeTo(BAR);
    assert.equal(kept(), '27px');
  });

  it('is not measured any more once the tab is closed', async () => {
    const { view, statusBar } = await openBeside(AT_THE_RIGHT, BAR);
    await view.close();
    assert.equal(statusBar.sizeWatchers.size, 0);
  });
});
