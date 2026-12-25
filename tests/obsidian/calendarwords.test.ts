import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { understood } from '../../src/obsidian/calendarwords.ts';

describe('what the settings page says about the typed addresses', () => {
  for (const [what, typed, said] of [
    ['nothing while there is none', ' \n', ''],
    ['one', 'https://example.com/a.ics', '1 address understood.'],
    ['several, with blank lines between', 'https://example.com/a.ics\n\nwebcal://example.com/b.ics', '2 addresses understood.'],
    ['a line that is no address', 'my calendar', 'Line 1 is not an address: it must begin with https or webcal.'],
    [
      'one of each',
      'https://example.com/a.ics\nhttp://example.com/b.ics',
      '1 address understood. Line 2 is not an address: it must begin with https or webcal.',
    ],
  ] as const) {
    it(`counts them and points out the first slip: ${what}`, () => assert.equal(understood(typed), said));
  }
});
