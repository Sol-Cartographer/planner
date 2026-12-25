/**
 * Calendars as the three big services publish them, with everything in them made up, and small ones
 * built from a few lines for the tests that are about one thing.
 */

/** Lines as they travel: ended the way the calendar standard asks. */
function text(...lines: string[]): string {
  return `${lines.join('\r\n')}\r\n`;
}

/** A calendar with these blocks in it and nothing else. */
export function calendar(...blocks: string[]): string {
  return text('BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Example//Test//EN', ...blocks, 'END:VCALENDAR');
}

/** One event, from the lines that matter to the test. */
export function event(...lines: string[]): string {
  return ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
}

/** New York as Google defines it in its calendars. */
export const NEW_YORK = [
  'BEGIN:VTIMEZONE',
  'TZID:America/New_York',
  'X-LIC-LOCATION:America/New_York',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'TZNAME:EDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'TZNAME:EST',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
].join('\r\n');

/** The same place as Outlook defines it: under its Windows name, and from the year 1601. */
export const EASTERN = [
  'BEGIN:VTIMEZONE',
  'TZID:Eastern Standard Time',
  'BEGIN:STANDARD',
  'DTSTART:16010101T020000',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11',
  'END:STANDARD',
  'BEGIN:DAYLIGHT',
  'DTSTART:16010101T020000',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3',
  'END:DAYLIGHT',
  'END:VTIMEZONE',
].join('\r\n');

/**
 * Google's style: a stand-up every Monday at 09:00 in New York, taken out on 14 December and moved
 * from the 21st to the 22nd; one appointment written in UTC; and one that was cancelled.
 */
export const GOOGLE = text(
  'BEGIN:VCALENDAR',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'VERSION:2.0',
  'CALSCALE:GREGORIAN',
  'METHOD:PUBLISH',
  'X-WR-CALNAME:Sample calendar',
  'X-WR-TIMEZONE:America/New_York',
  NEW_YORK,
  'BEGIN:VEVENT',
  'DTSTART;TZID=America/New_York:20261005T090000',
  'DTEND;TZID=America/New_York:20261005T093000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO',
  'EXDATE;TZID=America/New_York:20261214T090000',
  'DTSTAMP:20261201T120000Z',
  'ORGANIZER;CN=Sample calendar:mailto:sample@group.calendar.example.com',
  'UID:5q2standup0sample@example.com',
  'ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=Guest O',
  ' ne;X-NUM-GUESTS=0:mailto:guest.one@example.com',
  'CREATED:20261001T080000Z',
  'DESCRIPTION:<b>Agenda</b>\\n1. What moved\\, what is stuck\\n2. Anything else',
  'LAST-MODIFIED:20261130T101500Z',
  'LOCATION:',
  'SEQUENCE:2',
  'STATUS:CONFIRMED',
  'SUMMARY:Stand-up\\, kitchen table',
  'TRANSP:OPAQUE',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:This is an event reminder',
  'TRIGGER:-P0DT0H10M0S',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=America/New_York:20261222T110000',
  'DTEND;TZID=America/New_York:20261222T113000',
  'DTSTAMP:20261201T120000Z',
  'UID:5q2standup0sample@example.com',
  'RECURRENCE-ID;TZID=America/New_York:20261221T090000',
  'SEQUENCE:3',
  'STATUS:CONFIRMED',
  'SUMMARY:Stand-up\\, a day late',
  'TRANSP:OPAQUE',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261223T190000Z',
  'DTEND:20261223T200000Z',
  'DTSTAMP:20261201T120000Z',
  'UID:7r4dentist0sample@example.com',
  'STATUS:CONFIRMED',
  'SUMMARY:Dentist',
  'TRANSP:OPAQUE',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261223T170000Z',
  'DTEND:20261223T180000Z',
  'DTSTAMP:20261201T120000Z',
  'UID:9t6cancelled0sample@example.com',
  'STATUS:CANCELLED',
  'SUMMARY:Lunch that is off',
  'END:VEVENT',
  'END:VCALENDAR',
);

/**
 * iCloud's style: long lines folded in the middle of a word, a birthday every year since 1988, a trip
 * of four days, and a rehearsal in Paris.
 */
export const ICLOUD = text(
  'BEGIN:VCALENDAR',
  'CALSCALE:GREGORIAN',
  'PRODID:-//Apple Inc.//iPhone OS 27.2//EN',
  'VERSION:2.0',
  'X-APPLE-CALENDAR-COLOR:#1BADF8',
  'X-WR-CALNAME:Home',
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Paris',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'DTSTART:19810329T020000',
  'TZNAME:GMT+2',
  'TZOFFSETTO:+0200',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'DTSTART:19961027T030000',
  'TZNAME:GMT+1',
  'TZOFFSETTO:+0100',
  'END:STANDARD',
  'END:VTIMEZONE',
  'BEGIN:VEVENT',
  'CREATED:20261110T190000Z',
  'DTEND;TZID=Europe/Paris:20261218T213000',
  'DTSTAMP:20261110T190100Z',
  'DTSTART;TZID=Europe/Paris:20261218T193000',
  'LAST-MODIFIED:20261110T190100Z',
  'SEQUENCE:1',
  'SUMMARY:Rehearsal with the whole choir\\, bring the blue folder and somethi',
  ' ng warm to dri',
  '\tnk',
  'UID:0A1B2C3D-0000-4000-8000-00000000000A',
  'X-APPLE-TRAVEL-ADVISORY-BEHAVIOR:AUTOMATIC',
  'BEGIN:VALARM',
  'ACTION:DISPLAY',
  'DESCRIPTION:Reminder',
  'TRIGGER:-PT30M',
  'UID:0A1B2C3D-0000-4000-8000-00000000000B',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTEND;VALUE=DATE:20261230',
  'DTSTAMP:20261110T190100Z',
  'DTSTART;VALUE=DATE:20261226',
  'SUMMARY:Lighthouse trip',
  'UID:0A1B2C3D-0000-4000-8000-00000000000C',
  'TRANSP:TRANSPARENT',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTEND;VALUE=DATE:19881228',
  'DTSTAMP:20261110T190100Z',
  'DTSTART;VALUE=DATE:19881227',
  'RRULE:FREQ=YEARLY',
  'SUMMARY:Pim’s birthday',
  'UID:0A1B2C3D-0000-4000-8000-00000000000D',
  'END:VEVENT',
  'END:VCALENDAR',
);

/**
 * Outlook's style: a Windows zone name with its own definition, a planning meeting every other
 * Thursday until New Year's Eve with one occurrence cancelled, and a day off.
 */
export const OUTLOOK = text(
  'BEGIN:VCALENDAR',
  'METHOD:PUBLISH',
  'PRODID:Microsoft Exchange Server 2010',
  'VERSION:2.0',
  'X-WR-CALNAME:Calendar',
  EASTERN,
  'BEGIN:VEVENT',
  'DESCRIPTION:\\n________________________________________________________________',
  ' ________________\\nJoin the made-up meeting\\n',
  'RRULE:FREQ=WEEKLY;UNTIL=20261231T190000Z;INTERVAL=2;BYDAY=TH;WKST=SU',
  'UID:040000008200E00074C5B7101A82E00800000000SAMPLE',
  'SUMMARY;LANGUAGE=en-us:Planning\\; part one',
  'DTSTART;TZID=Eastern Standard Time:20261203T140000',
  'DTEND;TZID=Eastern Standard Time:20261203T144500',
  'CLASS:PUBLIC',
  'PRIORITY:5',
  'DTSTAMP:20261201T093000Z',
  'TRANSP:OPAQUE',
  'STATUS:CONFIRMED',
  'SEQUENCE:0',
  'LOCATION;LANGUAGE=en-us:Room with the plant',
  'X-MICROSOFT-CDO-APPT-SEQUENCE:0',
  'X-MICROSOFT-CDO-BUSYSTATUS:BUSY',
  'X-MICROSOFT-CDO-INTENDEDSTATUS:BUSY',
  'X-MICROSOFT-CDO-ALLDAYEVENT:FALSE',
  'X-MICROSOFT-CDO-INSTTYPE:1',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:040000008200E00074C5B7101A82E00800000000SAMPLE',
  'RECURRENCE-ID;TZID=Eastern Standard Time:20261217T140000',
  'SUMMARY;LANGUAGE=en-us:Canceled: Planning\\; part one',
  'DTSTART;TZID=Eastern Standard Time:20261217T140000',
  'DTEND;TZID=Eastern Standard Time:20261217T144500',
  'DTSTAMP:20261201T093000Z',
  'TRANSP:TRANSPARENT',
  'STATUS:CANCELLED',
  'X-MICROSOFT-CDO-BUSYSTATUS:FREE',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:040000008200E00074C5B7101A82E00800000000DAYOFF',
  'SUMMARY;LANGUAGE=en-us:Day off',
  'DTSTART;VALUE=DATE:20261224',
  'DTEND;VALUE=DATE:20261225',
  'DTSTAMP:20261201T093000Z',
  'TRANSP:TRANSPARENT',
  'STATUS:CONFIRMED',
  'X-MICROSOFT-CDO-BUSYSTATUS:OOF',
  'X-MICROSOFT-CDO-ALLDAYEVENT:TRUE',
  'END:VEVENT',
  'END:VCALENDAR',
);

/** What an address gives when the site wants the person to sign in first. */
export const SIGN_IN_PAGE =
  '<!doctype html>\n<html lang="en">\n<head><title>Sign in</title></head>\n<body><p>Please sign in to continue.</p></body>\n</html>\n';
