/** What the settings page says about connecting a calendar. */

import { calendarAddresses } from '../calendar/feeds.ts';

export const ABOUT_ADDRESSES =
  'Focus shows what is in these calendars beside your plan, and only reads them. One address on a line; where to find it is said below. Anyone who has the address can read the calendar, so give it to nobody. It is kept in Focus’s own settings file in this vault.';

/** Where the address is, as each company's own help pages had it in December 2026. */
export const WHERE_THE_ADDRESS_IS: ReadonlyArray<{ calendar: string; steps: string }> = [
  {
    calendar: 'Google Calendar',
    steps:
      'On a computer, open Google Calendar, then Settings at the top right. Choose the calendar’s name on the left, then “Integrate calendar”, and copy the “Secret address in iCal format”.',
  },
  {
    calendar: 'Apple Calendar',
    steps:
      'On an iPhone, open Calendar, tap Calendars, then the info button beside an iCloud calendar. On a computer, do the same at icloud.com/calendar. Turn on “Public Calendar” and copy the link. This lets anyone who has the link read that calendar.',
  },
  {
    calendar: 'Outlook',
    steps:
      'In Outlook on the web, open Settings, then Calendar, then “Shared calendars”. Under “Publish a calendar” choose the calendar and how much of it may be seen, press “Publish”, and copy the ICS link.',
  },
];

/** What was understood of the addresses as typed. A wrong line is named by its number and never quoted, since it may hold most of a key. */
export function understood(text: string): string {
  const count = calendarAddresses(text).length;
  const found = count === 0 ? [] : [`${count} ${count === 1 ? 'address' : 'addresses'} understood.`];
  const wrong = text.split('\n').findIndex((line) => line.trim() !== '' && calendarAddresses(line).length === 0);
  const slip = wrong === -1 ? [] : [`Line ${wrong + 1} is not an address: it must begin with https or webcal.`];
  return [...found, ...slip].join(' ');
}
