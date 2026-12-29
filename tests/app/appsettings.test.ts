import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { settingsFrom } from '../../src/app/appsettings.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';

const { look, heapWay, dayStart, hardStop, startMinutes, keepGoingMinutes, tidy } = DEFAULT_SETTINGS;
const DEFAULTS = {
  look,
  heapWay,
  dayStart,
  hardStop,
  startMinutes,
  keepGoingMinutes,
  tidy,
  showsCalendar: false,
  pingsPutOffUntil: '',
  dailyWord: true,
  dailyWordAt: '10:00',
  wordAgain: null,
  draft: '',
  heap: '',
};

describe('the settings of the app', () => {
  for (const text of [null, '', '{', 'hello', 'null', '7', '[]', '{}']) {
    it(`are the usual ones when ${text === null ? 'nothing was saved' : `the saved text is “${text}”`}`, () => {
      assert.deepEqual(settingsFrom(text), DEFAULTS);
    });
  }

  it('come back as they were saved', () => {
    const chosen = { showsCalendar: true, pingsPutOffUntil: '2026-12-22', dailyWord: false, dailyWordAt: '09:15', draft: 'Call mu', heap: 'Rent\nMum' };
    const own = { ...DEFAULTS, look: { ...look, theme: 'paper' }, hardStop: '16:00', startMinutes: 12, keepGoingMinutes: 45, ...chosen };
    assert.deepEqual(settingsFrom(JSON.stringify(own)), own);
  });

  it('are filled in where an older version did not know of something', () => {
    const { theme, layout } = settingsFrom('{"look":{"theme":"paper"}}').look;
    assert.deepEqual([theme, layout], ['paper', look.layout]);
  });
});
