import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bringBackCopy, shareCopy } from '../../src/app/copies.ts';
import { backupIn } from '../../src/store/backup.ts';
import type { Backup } from '../../src/store/backup.ts';
import { TODAY } from '../helpers.ts';
import { settle } from '../ui/sessions.ts';
import { openApp, stillInICloud } from './apps.ts';

const COPY: Backup = { made: '2026-12-03', notes: { 'tasks/Old.md': '' } };

const taskIds = ({ state }: Awaited<ReturnType<typeof openApp>>) => state().tasks.map(({ id }) => id);

async function broughtBack() {
  const opened = await openApp({ notes: { 'tasks/New.md': '' } });
  await bringBackCopy(opened.app, COPY);
  await settle();
  return opened;
}

describe('a copy', () => {
  it('is handed to the share sheet under the day it was made', async () => {
    const { app, phone } = await openApp({ notes: { 'tasks/New.md': 'as it is' } });
    assert.equal(await shareCopy(app), 'Saved.');
    const copy = backupIn(phone.shared?.text ?? '');
    assert.deepEqual([phone.shared?.name, copy?.made, copy?.notes['tasks/New.md']], [`Focus ${TODAY}.json`, TODAY, 'as it is']);
  });

  it('needs no word when the person closed the share sheet', async () => {
    const { app, phone } = await openApp();
    phone.sendsCopy = false;
    assert.equal(await shareCopy(app), '');
  });

  it('is not handed out when a note cannot be read', async () => {
    const { app, phone } = await openApp({ notes: { 'tasks/New.md': '' } });
    stillInICloud('tasks/New.md')(phone);
    assert.match(await shareCopy(app), /Not everything could be read/);
    assert.equal(phone.shared, null);
  });

  it('is not said to be unreadable when it is the share sheet that fails', async () => {
    const { app, phone } = await openApp();
    phone.before = (name) => {
      if (name === 'copy.share') throw new Error('No room for the file.');
    };
    assert.match(await shareCopy(app), /could not be handed over/);
  });

  it('that is brought back is what the planner shows, and what was there is in the trash', async () => {
    const opened = await broughtBack();
    assert.deepEqual(taskIds(opened), ['Old']);
    assert.ok(opened.phone.files.trashed.some(({ path }) => path === 'tasks/New.md'));
  });

  it('can be undone', async () => {
    const opened = await broughtBack();
    assert.equal(opened.state().undoLine, 'The copy of 3 Dec is back');
    await opened.app.session.undo();
    assert.deepEqual([taskIds(opened), opened.state().undoLine], [['New'], null]);
  });

  it('can be undone until something else is changed, which would be lost', async () => {
    const opened = await broughtBack();
    await opened.app.session.capture('Call Sam');
    assert.equal(opened.state().undoLine, null);
  });
});
