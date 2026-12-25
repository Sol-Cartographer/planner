import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';

import type { TFile } from 'obsidian';

import { TestPage } from '../ui/page.ts';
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
