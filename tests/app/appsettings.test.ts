import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { settingsFrom } from '../../src/app/appsettings.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';

const { look, dayStart, hardStop, tidy } = DEFAULT_SETTINGS;
const DEFAULTS = { look, dayStart, hardStop, tidy, showsCalendar: false, pingsPutOff: false, draft: '' };

describe('the settings of the app', () => {
  for (const text of [null, '', '{', 'hello', 'null', '7', '[]', '{}']) {
    it(`are the usual ones when ${text === null ? 'nothing was saved' : `the saved text is “${text}”`}`, () => {
      assert.deepEqual(settingsFrom(text), DEFAULTS);
    });
  }

  it('come back as they were saved', () => {
    const own = { ...DEFAULTS, look: { ...look, theme: 'paper' }, hardStop: '16:00', showsCalendar: true, pingsPutOff: true, draft: 'Call mu' };
    assert.deepEqual(settingsFrom(JSON.stringify(own)), own);
  });

  it('are filled in where an older version did not know of something', () => {
    const { theme, layout } = settingsFrom('{"look":{"theme":"paper"}}').look;
    assert.deepEqual([theme, layout], ['paper', look.layout]);
  });
});
