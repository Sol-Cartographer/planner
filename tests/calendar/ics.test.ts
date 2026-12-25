import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { isCalendar, NotACalendar, outsideFromIcs, together } from '../../src/calendar/ics.ts';
import type { Appointment, Day } from '../../src/core/types.ts';
import { onDeviceIn } from './device.ts';
import { calendar, EASTERN, event, GOOGLE, ICLOUD, NEW_YORK, OUTLOOK, SIGN_IN_PAGE } from './samples.ts';

/** The appointments in a calendar as short lines, `day time minutes title`, which are easy to compare. */
function appointmentsIn(text: string, from: Day, to: Day): string[] {
  return outsideFromIcs(text, from, to).appointments.map(({ day, time, minutes, title }) => `${day} ${time} ${minutes} ${title}`);
}

/** The things that last all day, in the same way. */
function allDayIn(text: string, from: Day, to: Day): string[] {
  return outsideFromIcs(text, from, to).allDay.map(({ day, title }) => `${day} ${title}`);
}

describe('a calendar in Google’s style', () => {
  it('has the weekly meeting without the one taken out, and the moved one where it went', () => {
    onDeviceIn('America/New_York', () => {
      assert.deepEqual(appointmentsIn(GOOGLE, '2026-12-01', '2026-12-31'), [
        '2026-12-07 09:00 30 Stand-up, kitchen table',
        '2026-12-22 11:00 30 Stand-up, a day late',
        '2026-12-23 14:00 60 Dentist',
        '2026-12-28 09:00 30 Stand-up, kitchen table',
      ]);
    });
  });

  it('is shown on the clock of the place the device is in', () => {
    const firstWeek = (): string[] => appointmentsIn(GOOGLE, '2026-12-07', '2026-12-12');
    assert.deepEqual(onDeviceIn('Europe/London', firstWeek), ['2026-12-07 14:00 30 Stand-up, kitchen table']);
    assert.deepEqual(onDeviceIn('Asia/Kolkata', firstWeek), ['2026-12-07 19:30 30 Stand-up, kitchen table']);
    assert.deepEqual(onDeviceIn('Pacific/Auckland', firstWeek), ['2026-12-08 03:00 30 Stand-up, kitchen table']);
  });

  it('shows a moved occurrence on the day it went to and nothing on the day it left', () => {
    onDeviceIn('America/New_York', () => {
      assert.deepEqual(appointmentsIn(GOOGLE, '2026-12-22', '2026-12-22'), ['2026-12-22 11:00 30 Stand-up, a day late']);
      assert.deepEqual(appointmentsIn(GOOGLE, '2026-12-21', '2026-12-21'), []);
    });
  });
});

describe('a calendar in iCloud’s style', () => {
  it('has whole titles where long lines were folded, in the middle of a word too', () => {
    onDeviceIn('Europe/Paris', () => {
      assert.deepEqual(appointmentsIn(ICLOUD, '2026-12-18', '2026-12-18'), [
        '2026-12-18 19:30 120 Rehearsal with the whole choir, bring the blue folder and something warm to drink',
      ]);
    });
  });

  it('has a trip on each of its days, and not on the day after the last', () => {
    assert.deepEqual(allDayIn(ICLOUD, '2026-12-20', '2027-01-05'), [
      '2026-12-26 Lighthouse trip',
      '2026-12-27 Lighthouse trip',
      '2026-12-27 Pim’s birthday',
      '2026-12-28 Lighthouse trip',
      '2026-12-29 Lighthouse trip',
    ]);
  });

  it('has only the days asked about of something that goes on for longer', () => {
    assert.deepEqual(allDayIn(ICLOUD, '2026-12-28', '2026-12-28'), ['2026-12-28 Lighthouse trip']);
  });
});

describe('a calendar in Outlook’s style', () => {
  it('knows a Windows zone name by the definition that comes with it', () => {
    const december = (): string[] => appointmentsIn(OUTLOOK, '2026-12-01', '2027-01-20');
    assert.deepEqual(onDeviceIn('America/New_York', december), [
      '2026-12-03 14:00 45 Planning; part one',
      '2026-12-31 14:00 45 Planning; part one',
    ]);
    assert.deepEqual(onDeviceIn('Europe/London', december), [
      '2026-12-03 19:00 45 Planning; part one',
      '2026-12-31 19:00 45 Planning; part one',
    ]);
  });

  it('has a day off as something that lasts all day', () => {
    assert.deepEqual(allDayIn(OUTLOOK, '2026-12-01', '2026-12-31'), ['2026-12-24 Day off']);
  });
});

describe('time zones', () => {
  /** Mondays at 09:00 in New York, whose clocks went forward on 8 March 2026, three weeks before London's. */
  const mondays = (zoneName: string, ...definitions: string[]): string =>
    calendar(
      ...definitions,
      event('UID:mondays', `DTSTART;TZID=${zoneName}:20260202T090000`, 'DURATION:PT30M', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Call'),
    );
  const IN_LONDON = [
    '2026-03-02 14:00 30 Call',
    '2026-03-09 13:00 30 Call',
    '2026-03-16 13:00 30 Call',
    '2026-03-23 13:00 30 Call',
    '2026-03-30 14:00 30 Call',
  ];

  it('keeps a weekly 09:00 at 09:00 there when the clocks change, by the calendar’s own definition', () => {
    onDeviceIn('Europe/London', () => {
      assert.deepEqual(appointmentsIn(mondays('America/New_York', NEW_YORK), '2026-03-01', '2026-03-31'), IN_LONDON);
      assert.deepEqual(appointmentsIn(mondays('"Eastern Standard Time"', EASTERN), '2026-03-01', '2026-03-31'), IN_LONDON);
    });
  });

  it('knows a real zone by its name when the calendar does not define it', () => {
    onDeviceIn('Europe/London', () => {
      assert.deepEqual(appointmentsIn(mondays('America/New_York'), '2026-03-01', '2026-03-31'), IN_LONDON);
    });
  });

  it('takes a zone nobody knows, and a time without one, for the device’s own time', () => {
    const text = calendar(
      event('DTSTART;TZID=Middle-earth/Shire:20261224T090000', 'SUMMARY:Second breakfast'),
      event('DTSTART:20261224T110000', 'SUMMARY:Elevenses'),
    );
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-24'), [
      '2026-12-24 09:00 null Second breakfast',
      '2026-12-24 11:00 null Elevenses',
    ]);
  });

  it('reads the other times of an event in the zone of its start when they name none', () => {
    const text = calendar(
      event(
        'DTSTART;TZID=America/New_York:20261221T090000',
        'DTEND:20261221T100000',
        'RRULE:FREQ=DAILY;COUNT=3',
        'EXDATE:20261222T090000',
        'SUMMARY:Swim',
      ),
    );
    onDeviceIn('Europe/London', () => {
      assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), ['2026-12-21 14:00 60 Swim', '2026-12-23 14:00 60 Swim']);
    });
  });

  it('finds an event whose own clock is up to two days away from the device’s', () => {
    const behind = calendar(event('DTSTART;TZID=Etc/GMT+12:20261222T233000', 'SUMMARY:Far west'));
    const ahead = calendar(event('DTSTART;TZID=Pacific/Kiritimati:20261226T003000', 'SUMMARY:Far east'));
    onDeviceIn('Pacific/Kiritimati', () => {
      assert.deepEqual(appointmentsIn(behind, '2026-12-24', '2026-12-24'), ['2026-12-24 01:30 null Far west']);
    });
    onDeviceIn('Etc/GMT+12', () => {
      assert.deepEqual(appointmentsIn(ahead, '2026-12-24', '2026-12-24'), ['2026-12-24 22:30 null Far east']);
    });
  });

  it('puts something that lasts all day on its own day wherever the device is', () => {
    const text = calendar(event('DTSTART;VALUE=DATE:20261224', 'SUMMARY:Day off'));
    for (const zone of ['Pacific/Kiritimati', 'Pacific/Honolulu', 'UTC']) {
      onDeviceIn(zone, () => assert.deepEqual(allDayIn(text, '2026-12-20', '2026-12-31'), ['2026-12-24 Day off']));
    }
  });
});

describe('how long it lasts', () => {
  it('is null when the calendar gives neither an end nor a length, or gives none to speak of', () => {
    const text = calendar(
      event('DTSTART:20261224T080000', 'SUMMARY:No end'),
      event('DTSTART:20261224T090000', 'DTEND:20261224T090000', 'SUMMARY:Ends as it starts'),
      event('DTSTART:20261224T100000', 'DTEND:20261224T093000', 'SUMMARY:Ends before it starts'),
      event('DTSTART:20261224T110000', 'DURATION:PT0S', 'SUMMARY:No length'),
      event('DTSTART:20261224T120000', 'DTEND:20261223T130000', 'SUMMARY:Ends the day before'),
    );
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-24'), [
      '2026-12-24 08:00 null No end',
      '2026-12-24 09:00 null Ends as it starts',
      '2026-12-24 10:00 null Ends before it starts',
      '2026-12-24 11:00 null No length',
      '2026-12-24 12:00 null Ends the day before',
    ]);
  });

  it('is split at midnight, so that each day holds its own part', () => {
    const text = calendar(event('DTSTART:20261224T220000', 'DTEND:20261225T060000', 'SUMMARY:Night shift'));
    const parts = ['2026-12-24 22:00 120 Night shift', '2026-12-25 00:00 360 Night shift'];
    assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), parts);
    assert.deepEqual(appointmentsIn(text, '2026-12-25', '2026-12-31'), parts.slice(1));
  });

  it('leaves nothing on the day that begins as it ends', () => {
    const text = calendar(event('DTSTART:20261224T220000', 'DTEND:20261225T000000', 'SUMMARY:Till midnight'));
    assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), ['2026-12-24 22:00 120 Till midnight']);
  });

  it('is cut to the days asked about when it goes on for longer', () => {
    const text = calendar(event('DTSTART:20261201T180000', 'DTEND:20270115T120000', 'SUMMARY:On call'));
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-25'), [
      '2026-12-24 00:00 1440 On call',
      '2026-12-25 00:00 1440 On call',
    ]);
  });

  it('can be for ever, as far as anyone can tell', () => {
    for (const end of ['DTEND:99991231T235959', 'DURATION:P9999999D', 'DURATION:P999999999W']) {
      for (const rule of [[], ['RRULE:FREQ=YEARLY']]) {
        const text = calendar(event('DTSTART:20261005T090000', end, ...rule, 'SUMMARY:No end in sight'));
        assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-24'), ['2026-12-24 00:00 1440 No end in sight'], `${end} ${rule}`);
      }
    }
    const allDay = calendar(event('DTSTART;VALUE=DATE:20261005', 'DTEND;VALUE=DATE:99991231', 'RRULE:FREQ=YEARLY', 'SUMMARY:No end in sight'));
    assert.deepEqual(allDayIn(allDay, '2026-12-24', '2026-12-24'), ['2026-12-24 No end in sight']);
  });

  it('counts the minutes the clock on the wall counts, also on the night the clocks change', () => {
    const text = calendar(event('DTSTART:20260307T220000', 'DTEND:20260308T060000', 'SUMMARY:Night shift'));
    onDeviceIn('America/New_York', () => {
      assert.deepEqual(appointmentsIn(text, '2026-03-07', '2026-03-08'), [
        '2026-03-07 22:00 120 Night shift',
        '2026-03-08 00:00 360 Night shift',
      ]);
    });
  });
});

describe('repeating events', () => {
  const daily = (...lines: string[]): string =>
    calendar(event('UID:tea', 'DTSTART:20261221T160000', 'DURATION:PT15M', 'SUMMARY:Tea', ...lines));
  const teaOn = (...dates: number[]): string[] => dates.map((date) => `2026-12-${date} 16:00 15 Tea`);

  it('go on without an end from years ago', () => {
    const text = calendar(event('DTSTART:20090105T080000', 'DURATION:PT5M', 'RRULE:FREQ=DAILY', 'SUMMARY:Vitamins'));
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-26'), [
      '2026-12-24 08:00 5 Vitamins',
      '2026-12-25 08:00 5 Vitamins',
      '2026-12-26 08:00 5 Vitamins',
    ]);
  });

  it('end with the last one their rule allows, however the end is written', () => {
    const until = teaOn(21, 22, 23, 24);
    assert.deepEqual(appointmentsIn(daily('RRULE:FREQ=DAILY;COUNT=4'), '2026-12-20', '2026-12-31'), until);
    assert.deepEqual(appointmentsIn(daily('RRULE:FREQ=DAILY;UNTIL=20261224'), '2026-12-20', '2026-12-31'), until);
    assert.deepEqual(appointmentsIn(daily('RRULE:FREQ=DAILY;UNTIL=20261224T160000'), '2026-12-20', '2026-12-31'), until);
  });

  it('end at a moment given in UTC, which can be another day by the clock of the event', () => {
    const bathsUntil = (end: string): string[] => {
      const rule = `RRULE:FREQ=DAILY;UNTIL=${end}`;
      return appointmentsIn(
        calendar(event('DTSTART;TZID=America/New_York:20261221T200000', rule, 'SUMMARY:Bath')),
        '2026-12-20',
        '2026-12-31',
      );
    };
    const baths = ['2026-12-21 20:00 null Bath', '2026-12-22 20:00 null Bath', '2026-12-23 20:00 null Bath'];
    onDeviceIn('America/New_York', () => {
      assert.deepEqual(bathsUntil('20261224T010000Z'), baths);
      assert.deepEqual(bathsUntil('20261224T005959Z'), baths.slice(0, 2));
    });
  });

  it('leave out every start that was taken out, also after one that was listed twice or never there', () => {
    const text = daily('RRULE:FREQ=DAILY;COUNT=6', 'EXDATE:20261221T093000,20261222T160000', 'EXDATE:20261222T160000', 'EXDATE:20261224T160000');
    assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), teaOn(21, 23, 25, 26));
  });

  it('leave out a whole day when only the day was given', () => {
    const text = daily('RRULE:FREQ=DAILY;COUNT=3', 'EXDATE;VALUE=DATE:20261222');
    assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), teaOn(21, 23));
  });

  it('take in the starts that were added', () => {
    assert.deepEqual(appointmentsIn(daily('RDATE:20261223T160000,20261226T160000'), '2026-12-20', '2026-12-31'), teaOn(21, 23, 26));
    assert.deepEqual(appointmentsIn(daily('RDATE;VALUE=PERIOD:20261224T160000/PT2H'), '2026-12-20', '2026-12-31'), teaOn(21, 24));
  });

  it('count their first start even when their rule would not give it', () => {
    const text = daily('RRULE:FREQ=WEEKLY;BYDAY=WE');
    assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), teaOn(21, 23, 30));
  });

  it('are not there at all when their rule ended before they began', () => {
    assert.deepEqual(appointmentsIn(daily('RRULE:FREQ=DAILY;UNTIL=20261220T235959Z'), '2026-12-01', '2026-12-31'), []);
    const bins = calendar(event('DTSTART;VALUE=DATE:20261207', 'RRULE:FREQ=WEEKLY;UNTIL=20261206', 'SUMMARY:Bins'));
    assert.deepEqual(allDayIn(bins, '2026-12-01', '2026-12-31'), []);
  });

  it('can have one occurrence renamed and another cancelled', () => {
    const text = calendar(
      event('UID:tea', 'DTSTART:20261221T160000', 'RRULE:FREQ=DAILY;COUNT=4', 'SUMMARY:Tea'),
      event('UID:tea', 'RECURRENCE-ID:20261222T160000', 'DTSTART:20261222T160000', 'SUMMARY:Tea and cake'),
      event('UID:tea', 'RECURRENCE-ID:20261223T160000', 'DTSTART:20261223T160000', 'STATUS:CANCELLED', 'SUMMARY:Tea'),
      event('UID:another', 'RECURRENCE-ID:20261224T160000', 'DTSTART:20261224T170000', 'SUMMARY:Only one I was asked to'),
    );
    assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), [
      '2026-12-21 16:00 null Tea',
      '2026-12-22 16:00 null Tea and cake',
      '2026-12-24 16:00 null Tea',
      '2026-12-24 17:00 null Only one I was asked to',
    ]);
  });

  it('can have one occurrence changed that is known by its moment in another zone', () => {
    const text = calendar(
      event('UID:tea', 'DTSTART;TZID=America/New_York:20261221T160000', 'RRULE:FREQ=DAILY;COUNT=2', 'SUMMARY:Tea'),
      event('UID:tea', 'RECURRENCE-ID:20261222T210000Z', 'DTSTART:20261222T220000Z', 'SUMMARY:Late tea'),
    );
    onDeviceIn('America/New_York', () => {
      assert.deepEqual(appointmentsIn(text, '2026-12-20', '2026-12-31'), ['2026-12-21 16:00 null Tea', '2026-12-22 17:00 null Late tea']);
    });
  });

  it('work the same for things that last all day', () => {
    const text = calendar(
      event('UID:bins', 'DTSTART;VALUE=DATE:20261207', 'RRULE:FREQ=WEEKLY;UNTIL=20261228', 'EXDATE;VALUE=DATE:20261214', 'SUMMARY:Bins'),
      event('UID:bins', 'RECURRENCE-ID;VALUE=DATE:20261221', 'DTSTART;VALUE=DATE:20261222', 'SUMMARY:Bins a day late'),
    );
    assert.deepEqual(allDayIn(text, '2026-12-01', '2027-01-31'), ['2026-12-07 Bins', '2026-12-22 Bins a day late', '2026-12-28 Bins']);
  });

  it('that started before these days are there while they still go on', () => {
    const text = calendar(event('DTSTART;VALUE=DATE:20261211', 'DTEND;VALUE=DATE:20261215', 'RRULE:FREQ=WEEKLY;INTERVAL=2', 'SUMMARY:With the kids'));
    assert.deepEqual(allDayIn(text, '2026-12-27', '2026-12-31'), ['2026-12-27 With the kids', '2026-12-28 With the kids']);
  });
});

describe('titles', () => {
  /** The title a `SUMMARY` line comes out as; no line at all for undefined. */
  function titleFrom(summary: string | undefined): string | undefined {
    const text = calendar(event('DTSTART:20261224T090000', ...(summary === undefined ? [] : [summary])));
    return outsideFromIcs(text, '2026-12-24', '2026-12-24').appointments[0]?.title;
  }

  it('are Busy when there is none', () => {
    assert.equal(titleFrom(undefined), 'Busy');
    assert.equal(titleFrom('SUMMARY:'), 'Busy');
    assert.equal(titleFrom('SUMMARY: \\n '), 'Busy');
  });

  it('are plain words on one line', () => {
    assert.equal(titleFrom('SUMMARY:Lunch\\, then a walk\\; back\\nby  three'), 'Lunch, then a walk; back by three');
    assert.equal(titleFrom('SUMMARY;LANGUAGE=en-us:Time: 10\\:30'), 'Time: 10:30');
    assert.equal(titleFrom('SUMMARY:The \\"big\\" one'), 'The "big" one');
    assert.equal(titleFrom('SUMMARY:Q&amp;A with Pim&#39;s team'), "Q&A with Pim's team");
  });

  it('keep what only looks like an escape', () => {
    assert.equal(titleFrom('SUMMARY:Copy C:\\\\notes'), 'Copy C:\\notes');
    assert.equal(titleFrom('SUMMARY:Fish & chips &c.'), 'Fish & chips &c.');
  });

  it('keep words that would mean something elsewhere as the words they are', () => {
    assert.equal(titleFrom('SUMMARY:<img src=x> [[note]] #tag'), '<img src=x> [[note]] #tag');
  });
});

describe('what cannot be read', () => {
  const good = event('DTSTART:20261224T090000', 'SUMMARY:Still here');

  it('is left out without costing the other events', () => {
    const text = calendar(
      event('DTSTART:tomorrow at nine', 'SUMMARY:Bad start'),
      event('SUMMARY:No start'),
      good,
      'BEGIN:VEVENT\r\nDTSTART:20261224T100000\r\nSUMMARY:Never closed',
      event('DTSTART:20261224T110000', 'SUMMARY:After it'),
    );
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-24'), ['2026-12-24 09:00 null Still here', '2026-12-24 11:00 null After it']);
  });

  it('is left out in the same way when it only turns out later to make no sense', () => {
    const clock = mock.method(Intl.DateTimeFormat.prototype, 'formatToParts', () => {
      throw new RangeError('Invalid time value');
    });
    try {
      const text = calendar(event('DTSTART;TZID=Europe/Paris:20261224T100000', 'SUMMARY:No telling when'), good);
      assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-24'), ['2026-12-24 09:00 null Still here']);
      assert.equal(clock.mock.callCount(), 1);
    } finally {
      clock.mock.restore();
    }
  });

  it('costs an event only the line it is on', () => {
    const text = calendar(
      event(
        'DTSTART:20261224T090000',
        'DTEND:whenever',
        'RRULE:FREQ=NOW AND THEN',
        'EXDATE:',
        'DESCRIPTION:A description that was not folded',
        'and so goes on as a line that means nothing',
        'ATTENDEE;CN="Guest:mailto:guest@example.com',
        'SUMMARY:Still here',
      ),
    );
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-31'), ['2026-12-24 09:00 null Still here']);
  });

  it('says nothing about the event when it is about an alarm inside it', () => {
    const text = calendar(
      event('BEGIN:VALARM', 'SUMMARY:Alarm', 'DURATION:PT5M', 'END:VALARM', 'DTSTART:20261224T090000', 'SUMMARY:Still here'),
    );
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-24'), ['2026-12-24 09:00 null Still here']);
  });

  it('is not a calendar when there is none in the text, and the error does not quote it', () => {
    for (const text of ['', '  \n', SIGN_IN_PAGE, good]) {
      assert.equal(isCalendar(text), false);
      assert.throws(() => outsideFromIcs(text, '2026-12-24', '2026-12-24'), (error) => {
        assert.ok(error instanceof NotACalendar);
        assert.equal(error.message, 'This is not a calendar.');
        assert.equal(error.cause, undefined);
        return true;
      });
    }
  });

  it('is not a calendar when it was cut off on its way', () => {
    assert.throws(() => outsideFromIcs(GOOGLE.slice(0, GOOGLE.length / 2), '2026-12-01', '2026-12-31'), NotACalendar);
  });

  it('is empty, and still a calendar, when there are no events', () => {
    assert.deepEqual(outsideFromIcs(calendar(), '2026-12-01', '2026-12-31'), { appointments: [], allDay: [] });
  });

  it('does not include odd but honest ways to write a calendar', () => {
    const plain = calendar(event('DTSTART:20261224', 'SUMMARY:Day off'));
    for (const text of [`\uFEFF${plain}`, plain.replaceAll('\r\n', '\n'), plain.replaceAll('\r\n', '\r'), plain.toLowerCase()]) {
      assert.equal(allDayIn(text, '2026-12-24', '2026-12-24')[0]?.toLowerCase(), '2026-12-24 day off');
    }
  });
});

describe('the order', () => {
  it('is by day, then time, then title, with what is there twice only once', () => {
    const swim = event('UID:1', 'DTSTART:20261225T090000', 'DURATION:PT1H', 'SUMMARY:Swim');
    const text = calendar(
      swim,
      event('DTSTART:20261224T140000', 'SUMMARY:Walk'),
      event('DTSTART:20261224T140000', 'SUMMARY:Call'),
      event('DTSTART:20261224T090000', 'SUMMARY:Zoo'),
      swim.replace('UID:1', 'UID:2'),
      event('DTSTART:20261225T090000', 'DURATION:PT2H', 'SUMMARY:Swim'),
    );
    assert.deepEqual(appointmentsIn(text, '2026-12-24', '2026-12-25'), [
      '2026-12-24 09:00 null Zoo',
      '2026-12-24 14:00 null Call',
      '2026-12-24 14:00 null Walk',
      '2026-12-25 09:00 60 Swim',
      '2026-12-25 09:00 120 Swim',
    ]);
  });

  it('holds across calendars that are put together', () => {
    const early: Appointment = { day: '2026-12-24', time: '08:00', title: 'Early', minutes: 30 };
    const late: Appointment = { day: '2026-12-24', time: '18:00', title: 'Late', minutes: null };
    const dayOff = { day: '2026-12-24', title: 'Day off' };
    assert.deepEqual(
      together([
        { appointments: [late], allDay: [dayOff] },
        { appointments: [early, { ...late }], allDay: [{ ...dayOff }] },
      ]),
      { appointments: [early, late], allDay: [dayOff] },
    );
  });
});

describe('a calendar of many years', () => {
  /** Five thousand events over twenty years, of which three hundred repeat without an end. */
  function manyYears(): string {
    const twoDigits = (value: number): string => String(value).padStart(2, '0');
    const rules = ['FREQ=DAILY', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', 'FREQ=WEEKLY;INTERVAL=2', 'FREQ=MONTHLY;BYDAY=2TH', 'FREQ=YEARLY'];
    const events = Array.from({ length: 5000 }, (_, index) => {
      const day = `${2009 + (index % 20)}${twoDigits(1 + (index % 12))}${twoDigits(1 + (index % 28))}`;
      const rule = index < 300 ? [`RRULE:${rules[index % rules.length]}`] : [];
      return event(
        `UID:made-up-${index}@example.com`,
        `DTSTART;TZID=America/New_York:${day}T090000`,
        `DTEND;TZID=America/New_York:${day}T093000`,
        ...rule,
        `SUMMARY:Thing ${index}`,
        'DESCRIPTION:Something about it\\, with a second line\\nfor good measure',
      );
    });
    return calendar(NEW_YORK, ...events);
  }

  it('is read for two weeks of it', () => {
    onDeviceIn('America/New_York', () => {
      const { appointments } = outsideFromIcs(manyYears(), '2026-12-21', '2027-01-03');
      const everyDay = appointments.filter(({ title }) => title === 'Thing 0');
      assert.equal(everyDay.length, 14);
      assert.ok(appointments.length > 14 * 50, `only ${appointments.length} appointments`);
      assert.ok(appointments.every(({ time, minutes }) => time === '09:00' && minutes === 30));
    });
  });
});
