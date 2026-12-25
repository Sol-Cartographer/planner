import assert from 'node:assert/strict';
import { beforeEach, describe, it, mock } from 'node:test';

import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { Notice } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';

const NOW = new Date('2026-12-15T13:59:40');
const PLANNED = { 'Focus/tasks/Call mum.md': '', 'Focus/plan.md': '- 2026-12-15 14:00-14:30 [[Call mum]]\n' };

/** Half a minute, after which the plugin looks again. */
async function wait(): Promise<void> {
  mock.timers.tick(30_000);
  await settled();
}

describe('the check every half minute', () => {
  beforeEach(() => mock.timers.enable({ apis: ['Date', 'setInterval'], now: NOW }));

  it('keeps the clock of an open tab, and announces what begins today', async () => {
    const { run, session } = await loadPlugin({
      'Focus/tasks/Call mum.md': '',
      'Focus/tasks/Tax.md': '',
      'Focus/plan.md': '- 2026-12-15 14:00-14:30 [[Call mum]]\n- 2026-12-16 14:00-14:30 [[Tax]]\n',
    });
    await run('Open');
    await wait();
    assert.equal(session().getState().minute, 14 * 60);
    assert.deepEqual(Notice.told.map((notice) => notice.split('\n')[0]), ['Planned for now: Call mum']);
  });

  it('announces a block also when the appointments cannot be read', async () => {
    const { app } = await loadPlugin({ ...PLANNED, 'Focus/appointments.md': '' });
    const { read } = app.vault;
    app.vault.read = async (file) => {
      if (file.path === 'Focus/appointments.md') throw new Error('The file is locked.');
      return read.call(app.vault, file);
    };
    await wait();
    assert.equal(Notice.told.length, 1);
  });

  it('announces no blocks when the day is switched off', async () => {
    const { look } = DEFAULT_SETTINGS;
    await loadPlugin(PLANNED, { look: { ...look, parts: { ...look.parts, day: false } } });
    await wait();
    assert.deepEqual(Notice.told, []);
  });
});
