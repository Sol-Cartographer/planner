import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import ICAL from 'ical.js';

import { dayShown, deviceZone, zoneFinder } from '../../src/calendar/zones.ts';
import type { Zone } from '../../src/calendar/zones.ts';
import { onDeviceIn } from './device.ts';
import { EASTERN, NEW_YORK } from './samples.ts';

/** The moment at which the clocks of a zone show this time, in UTC. */
function utcOf(zone: Zone, shown: string): string {
  return new Date(zone(ICAL.Time.fromString(shown, null))).toISOString().slice(0, 16);
}

/** A definition with a single season, which starts on the given line and stays an hour ahead of UTC. */
function definition(name: string, ...lines: string[]): string {
  return ['BEGIN:VTIMEZONE', `TZID:${name}`, ...lines, 'END:VTIMEZONE'].join('\r\n');
}

describe('zoneFinder', () => {
  /** New York in every way it can be found: by a definition, by a Windows name with one, by name, and as the device's own zone. */
  const newYork: Array<[string, Zone]> = [
    ['a definition', zoneFinder([NEW_YORK], 2027)('America/New_York')],
    ['a definition from 1601', zoneFinder([EASTERN], 2027)('Eastern Standard Time')],
    ['the name alone', zoneFinder([], 2027)('America/New_York')],
    ['the device', (shown) => onDeviceIn('America/New_York', () => deviceZone(shown))],
  ];

  for (const [how, zone] of newYork) {
    it(`knows summer from winter by ${how}`, () => {
      assert.equal(utcOf(zone, '2026-12-24T09:00:00'), '2026-12-24T14:00');
      assert.equal(utcOf(zone, '2026-07-24T09:00:00'), '2026-07-24T13:00');
    });

    it(`changes at the right hour by ${how}`, () => {
      assert.equal(utcOf(zone, '2026-03-08T01:59:00'), '2026-03-08T06:59');
      assert.equal(utcOf(zone, '2026-03-08T03:00:00'), '2026-03-08T07:00');
      assert.equal(utcOf(zone, '2026-11-01T00:59:00'), '2026-11-01T04:59');
      assert.equal(utcOf(zone, '2026-11-01T02:00:00'), '2026-11-01T07:00');
    });

    it(`reads the hour that is skipped, and the one that comes twice, as it was before the change by ${how}`, () => {
      assert.equal(utcOf(zone, '2026-03-08T02:30:00'), '2026-03-08T07:30');
      assert.equal(utcOf(zone, '2026-11-01T01:30:00'), '2026-11-01T05:30');
    });
  }

  it('knows the southern summer, and a zone that is not a whole hour off', () => {
    const find = zoneFinder([], 2027);
    assert.equal(utcOf(find('Pacific/Auckland'), '2026-12-24T09:00:00'), '2026-12-23T20:00');
    assert.equal(utcOf(find('Pacific/Auckland'), '2026-06-24T09:00:00'), '2026-06-23T21:00');
    assert.equal(utcOf(find('Asia/Kolkata'), '2026-12-24T09:00:00'), '2026-12-24T03:30');
    assert.equal(utcOf(find('Australia/Lord_Howe'), '2026-10-04T02:15:00'), '2026-10-03T15:45');
  });

  it('goes by the definition even when the name is a real zone', () => {
    const odd = definition('Europe/Paris', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0500', 'TZOFFSETTO:+0500', 'END:STANDARD');
    assert.equal(utcOf(zoneFinder([odd], 2027)('Europe/Paris'), '2026-12-24T09:00:00'), '2026-12-24T04:00');
  });

  it('goes by the name when the definition says nothing, or cannot be read', () => {
    const useless = [
      definition('Europe/Paris'),
      definition('Europe/Paris', 'BEGIN:STANDARD', 'DTSTART:some day', 'TZOFFSETFROM:+0500', 'TZOFFSETTO:+0500', 'END:STANDARD'),
      definition('Europe/Paris', 'a line that means nothing'),
    ];
    for (const text of useless) {
      assert.equal(utcOf(zoneFinder([text], 2027)('Europe/Paris'), '2026-12-24T09:00:00'), '2026-12-24T08:00');
    }
  });

  it('follows a definition that is written from the year 1 on', () => {
    const old = definition(
      'Somewhere',
      'BEGIN:STANDARD',
      'DTSTART:00010101T030000',
      'TZOFFSETFROM:+0200',
      'TZOFFSETTO:+0100',
      'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10',
      'END:STANDARD',
      'BEGIN:DAYLIGHT',
      'DTSTART:00010101T020000',
      'TZOFFSETFROM:+0100',
      'TZOFFSETTO:+0200',
      'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3',
      'END:DAYLIGHT',
    );
    const zone = zoneFinder([old], 2027)('Somewhere');
    assert.equal(utcOf(zone, '2026-12-24T09:00:00'), '2026-12-24T08:00');
    assert.equal(utcOf(zone, '2026-07-24T09:00:00'), '2026-07-24T07:00');
  });

  it('does not follow a definition whose clocks change every second', () => {
    const endless = definition(
      'Europe/Paris',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0500',
      'TZOFFSETTO:+0500',
      'RRULE:FREQ=SECONDLY',
      'END:STANDARD',
    );
    assert.equal(utcOf(zoneFinder([endless], 2027)('Europe/Paris'), '2026-12-24T09:00:00'), '2026-12-24T08:00');
  });

  it('reads a time from before the first change by the offset that change ended', () => {
    const recent = definition('Somewhere', 'BEGIN:DAYLIGHT', 'DTSTART:20260308T020000', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'END:DAYLIGHT');
    const zone = zoneFinder([recent], 2027)('Somewhere');
    assert.equal(utcOf(zone, '2026-02-10T09:00:00'), '2026-02-10T14:00');
    assert.equal(utcOf(zone, '2026-04-10T09:00:00'), '2026-04-10T13:00');
  });

  it('takes a name nobody knows for the device’s own zone', () => {
    onDeviceIn('Asia/Tokyo', () => {
      assert.equal(utcOf(zoneFinder([], 2027)('Middle-earth/Shire'), '2026-12-24T09:00:00'), '2026-12-24T00:00');
    });
  });
});

describe('dayShown', () => {
  it('is the day as written, with or without a time', () => {
    assert.equal(dayShown(ICAL.Time.fromString('2026-12-24', null)), '2026-12-24');
    assert.equal(dayShown(ICAL.Time.fromString('2026-12-24T23:59:59Z', null)), '2026-12-24');
  });
});
