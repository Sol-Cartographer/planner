import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { NO_TIDY_CONSENT } from '../src/core/tidy.ts';
import { DEFAULT_SETTINGS, migrateAi, migrateLook, withDefaults } from '../src/settings.ts';

const ALL_ON = { minutes: true, seconds: true, line: true };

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

describe('migrateAi', () => {
  const typed = { apiKey: 'key-of-openai', model: 'my-model', baseUrl: 'http://localhost:1234/v1' };

  it('gives the one key, model and address of an older version to the provider chosen then', () => {
    assert.deepEqual(migrateAi({ provider: 'openai', ...typed }), { provider: 'openai', own: { openai: typed } });
  });

  it('gives them to nobody when none was chosen then', () => {
    assert.deepEqual(migrateAi({ provider: 'none', ...typed }), { provider: 'none', own: {} });
  });

  it('keeps every provider’s own when a device on 0.9.0 has chosen another and saved its empty fields beside them', () => {
    const saved = { provider: 'anthropic', own: { openai: typed }, apiKey: '', model: '', baseUrl: '' } as const;
    assert.deepEqual(migrateAi(saved), { provider: 'anthropic', own: { openai: typed } });
  });

  it('leaves out a key typed on a device on 0.9.0, which may have changed the provider since', () => {
    assert.deepEqual(migrateAi({ provider: 'anthropic', own: {}, ...typed }), { provider: 'anthropic', own: {} });
  });
});

describe('withDefaults', () => {
  it('gives the defaults when nothing was saved', () => {
    assert.deepEqual(withDefaults(null), DEFAULT_SETTINGS);
  });

  it('loads a save from before 0.3.0 with the quiet clock on as seconds off, and forgets the old switch', () => {
    const settings = withDefaults({ folder: 'Planner', look: { layout: 'cove', theme: 'fig', shape: 'designed', font: 'theme', quietClock: true } });
    assert.deepEqual(settings.look, { ...DEFAULT_SETTINGS.look, layout: 'cove', theme: 'fig', clock: { minutes: true, seconds: false, line: true } });
    assert.equal(settings.folder, 'Planner');
    assert.equal(settings.shortcut, '');
  });

  it('shows a look from before 0.6.0 as it was: one theme, its own accent, the size it was drawn at, and every part', () => {
    const { look } = withDefaults({ look: { layout: 'folio', theme: 'inkwell', shape: 'pill', font: 'bookish', clock: ALL_ON } });
    assert.deepEqual([look.theme, look.darkTheme, look.accent, look.own, look.size], ['inkwell', '', '', null, 1]);
    assert.equal(Object.values(look.parts).every(Boolean), true);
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

  it('keeps what was chosen about ringing, and fills in the rest', () => {
    assert.deepEqual(withDefaults({ rings: { on: true, dailyWordAt: '' } }).rings, { on: true, alarm: true, dailyWordAt: '' });
  });

  it('has Start run as usual when what was saved about that is no length', () => {
    for (const startMinutes of [null, 0, 'ten']) {
      assert.equal(withDefaults({ startMinutes } as Parameters<typeof withDefaults>[0]).startMinutes, 5, `for ${JSON.stringify(startMinutes)}`);
    }
  });

  it('lets “Keep going” grow when what was saved about that is no length', () => {
    for (const keepGoingMinutes of [undefined, 0, 'ten']) {
      assert.equal(withDefaults({ keepGoingMinutes } as Parameters<typeof withDefaults>[0]).keepGoingMinutes, null);
    }
    assert.equal(withDefaults({ keepGoingMinutes: 45 }).keepGoingMinutes, 45);
  });

  it('treats a save from before the tidy as never asked', () => {
    assert.deepEqual(withDefaults({ folder: 'Planner', shortcut: 'Focus timer' }).tidy, NO_TIDY_CONSENT);
  });

  it('keeps the answer about tidying and the version it was given in', () => {
    assert.deepEqual(withDefaults({ tidy: { answer: 'notNow', version: '0.4.0' } }).tidy, { answer: 'notNow', version: '0.4.0' });
    assert.deepEqual(withDefaults({ tidy: { answer: 'yes', version: '0.4.0' } }).tidy, { answer: 'yes', version: '0.4.0' });
  });

  it('fills in whichever half of the answer is missing', () => {
    assert.deepEqual(withDefaults({ tidy: { answer: 'yes' } }).tidy, { answer: 'yes', version: '' });
    assert.deepEqual(withDefaults({ tidy: { version: '0.4.0' } }).tidy, { answer: 'unasked', version: '0.4.0' });
  });

  it('never hands out the shared "not asked" answer, so recording one answer cannot change the defaults', () => {
    const settings = withDefaults(null);
    settings.tidy.answer = 'yes';
    assert.deepEqual(NO_TIDY_CONSENT, { answer: 'unasked', version: '' });
    assert.deepEqual(DEFAULT_SETTINGS.tidy, { answer: 'unasked', version: '' });
  });

  it('never hands out the shared default clock, so changing one look cannot change the defaults', () => {
    const settings = withDefaults(null);
    settings.look.clock.seconds = false;
    assert.deepEqual(DEFAULT_SETTINGS.look.clock, ALL_ON);
  });

  it('never hands out the shared defaults about the assistant, so that a key typed is not in them', () => {
    withDefaults(null).ai.own.openai = { apiKey: 'key-of-openai', model: '', baseUrl: '' };
    assert.deepEqual(DEFAULT_SETTINGS.ai.own, {});
  });

  it('never hands out the shared defaults about ringing, so that switching it on does not change them', () => {
    withDefaults(null).rings.on = true;
    assert.equal(DEFAULT_SETTINGS.rings.on, false);
  });
});
