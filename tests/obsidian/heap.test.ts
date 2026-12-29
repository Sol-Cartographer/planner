import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { loadPlugin, settled } from './plugin.ts';

const TEXT = 'Call mum\nPay the rent';

describe('“Empty your head” in Obsidian', () => {
  it('opens from its command, also without a tab', async () => {
    const { run, session } = await loadPlugin();
    await run('Empty your head');
    assert.equal(session().getState().sheet, 'heap');
  });

  it('is kept on the device apart from a half typed thought, and is there when Obsidian is started again', async () => {
    const before = await loadPlugin();
    await before.run('Empty your head');
    before.session().typeInHeap(TEXT);
    before.session().setDraft('Buy mi');
    const { run, session } = await loadPlugin({}, {}, before.app.device);
    await run('Open');
    const { heap, draft } = session().getState();
    assert.deepEqual([heap.text, draft], [TEXT, 'Buy mi']);
  });

  it('remembers in the settings how it is to be done', async () => {
    const { run, session, told } = await loadPlugin();
    await run('Empty your head');
    session().chooseHeapWay('doIt');
    await settled();
    assert.equal((told.data as { heapWay: string }).heapWay, 'doIt');
  });

  it('makes a note of each task, and Undo takes them all away again', async () => {
    const { run, session, app } = await loadPlugin();
    await run('Empty your head');
    session().typeInHeap(TEXT);
    await session().sortHeap();
    await session().addFound();
    await settled();
    const notes = () => [...app.vault.texts.keys()].filter((path) => path.startsWith('Focus/tasks/'));
    assert.deepEqual([notes().length, app.device.size], [2, 0]);
    await session().undo();
    await settled();
    assert.deepEqual([notes(), session().getState().heap.text], [[], TEXT]);
  });
});
