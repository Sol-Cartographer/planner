import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_SETTINGS, migrateLook, withDefaults } from '../src/settings.ts';

const ALL_ON = { minutes: true, seconds: true, line: true };

describe('the default settings', () => {
  it('show minutes, seconds and the line', () => {
    assert.deepEqual(DEFAULT_SETTINGS.look.clock, ALL_ON);
  });

  it('name no Shortcut, so nothing is handed off unless asked for', () => {
    assert.equal(DEFAULT_SETTINGS.shortcut, '');
  });
});

describe('migrateLook', () => {
  it('turns the old quiet clock into seconds off', () => {
    assert.deepEqual(migrateLook({ theme: 'fig', quietClock: true }), { theme: 'fig', clock: { minutes: true, seconds: false, line: true } });
  });

  it('drops the old switch when it was off, leaving the clock to its defaults', () => {
    assert.deepEqual(migrateLook({ theme: 'fig', quietClock: false }), { theme: 'fig' });
  });

  it('leaves a look that already has the three switches as it is', () => {
    const clock = { minutes: false, seconds: true, line: false };
    assert.deepEqual(migrateLook({ clock, quietClock: true }), { clock });
  });

  it('makes nothing of a missing look', () => {
    assert.deepEqual(migrateLook(undefined), {});
  });
});

describe('withDefaults', () => {
  it('gives the defaults when nothing was saved', () => {
    assert.deepEqual(withDefaults(null), DEFAULT_SETTINGS);
  });

  it('loads a save from before 0.3.0 with the quiet clock on as seconds off, and forgets the old switch', () => {
    const settings = withDefaults({ folder: 'Planner', look: { layout: 'cove', theme: 'fig', shape: 'designed', font: 'theme', quietClock: true } });
    assert.deepEqual(settings.look, { layout: 'cove', theme: 'fig', shape: 'designed', font: 'theme', clock: { minutes: true, seconds: false, line: true } });
    assert.equal(settings.folder, 'Planner');
    assert.equal(settings.shortcut, '');
  });

  it('loads a save from before 0.3.0 with the quiet clock off as all three on', () => {
    const settings = withDefaults({ look: { layout: 'sill', quietClock: false } });
    assert.deepEqual(settings.look.clock, ALL_ON);
    assert.equal('quietClock' in settings.look, false);
  });

  it('keeps the switches a person chose and fills in one that is missing', () => {
    const saved = { look: { clock: { minutes: true, seconds: false } } } as unknown as Parameters<typeof withDefaults>[0];
    assert.deepEqual(withDefaults(saved).look.clock, { minutes: true, seconds: false, line: true });
  });

  it('keeps the name of the Shortcut', () => {
    assert.equal(withDefaults({ shortcut: 'Focus timer' }).shortcut, 'Focus timer');
  });

  it('never hands out the shared default clock, so changing one look cannot change the defaults', () => {
    const settings = withDefaults(null);
    settings.look.clock.seconds = false;
    assert.deepEqual(DEFAULT_SETTINGS.look.clock, ALL_ON);
  });
});
