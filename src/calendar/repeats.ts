/**
 * Repeating events: the times a rule such as "every other Tuesday" gives on some days.
 *
 * The library knows the rules; what is decided here is how it is asked. It walks from one time to
 * the next, so it is set off near the days in question and not from the event's first day, which can
 * be years back.
 *
 * Everything here is what the clock in the event's own zone shows, so a weekly 09:00 stays at 09:00
 * whatever the clocks do.
 */

import ICAL from 'ical.js';

import { daysBetween } from '../core/dates.ts';
import type { Day } from '../core/types.ts';
import { BoundedSteps } from './steps.ts';
import { dayShown } from './zones.ts';

/** The most times one event is given. An event every hour for months is within it; one every minute is no event. */
const MOST_TIMES = 2_000;

/** Every month has a day of this number; the ones after it are missing from some. */
const LAST_DAY_OF_EVERY_MONTH = 28;

const DAYS_PER_WEEK = 7;
const LONGEST_MONTH_DAYS = 31;
const LONGEST_YEAR_DAYS = 366;

/**
 * The times a rule gives from the first day to the last, both included, for an event that starts at
 * `start`. The start itself is not always among them. The end a rule sets itself (`UNTIL`) is left
 * to the caller: it is a moment, and here there are only clocks.
 */
export function repeatsBetween(rule: ICAL.Recur, start: ICAL.Time, first: Day, last: Day): ICAL.Time[] {
  const times: ICAL.Time[] = [];
  if (!canFollow(rule)) return times;
  try {
    const steps = new BoundedSteps({ rule: withoutEnd(rule), dtstart: startNear(first, rule, start) });
    for (let time = steps.next(); time !== null && dayShown(time) <= last; time = steps.next()) {
      if (times.length === MOST_TIMES) break;
      // Copied, because the library moves this same object on at the next step.
      if (dayShown(time) >= first && !isMadeUp(time, rule, start)) times.push(time.clone());
    }
  } catch {
    // The rule makes no sense, or goes on for too long. What it gave before that stands.
  }
  return times;
}

/**
 * Whether the library can be trusted with a rule. It gets two rare kinds wrong, and would put
 * something on every week of the year: by week number, where it gives every week but the one that
 * is meant, and by a weekday past the ninth of the year ("the 20th Monday"), where it drops the number.
 */
function canFollow(rule: ICAL.Recur): boolean {
  return rule.getComponent('BYWEEKNO').length === 0 && !rule.getComponent('BYDAY').some((day) => /\d\d/.test(day));
}

/**
 * Whether the library made this date up. For a yearly event on a date that some years do not have,
 * such as 29 February, it gives the day after instead; the calendar standard leaves that year out.
 */
function isMadeUp(time: ICAL.Time, rule: ICAL.Recur, start: ICAL.Time): boolean {
  const namesItsDays = ['BYDAY', 'BYMONTHDAY', 'BYYEARDAY'].some((part) => rule.getComponent(part).length > 0);
  return rule.freq === 'YEARLY' && !namesItsDays && time.day !== start.day;
}

function withoutEnd(rule: ICAL.Recur): ICAL.Recur {
  const endless = rule.clone();
  endless.until = null;
  return endless;
}

/**
 * A start from which the rule gives the same times on the days in question. It is the real start
 * moved on by whole rounds, so "every other week" stays in step, and to at least one round before
 * the first day, because the round it lands in can be incomplete. A rule that counts how often it
 * has been has to be followed from its real start.
 */
function startNear(first: Day, rule: ICAL.Recur, start: ICAL.Time): ICAL.Time {
  const near = start.clone();
  if (rule.count !== null) return near;

  const days = daysBetween(dayShown(start), first);
  const unitsBefore = (longestUnitDays: number): number =>
    Math.max(0, Math.floor(days / (longestUnitDays * rule.interval)) - 1) * rule.interval;
  const isInEveryMonth = start.day <= LAST_DAY_OF_EVERY_MONTH;

  if (rule.freq === 'YEARLY') {
    if (isInEveryMonth) near.year += unitsBefore(LONGEST_YEAR_DAYS);
  } else if (rule.freq === 'MONTHLY') {
    if (isInEveryMonth) near.month += unitsBefore(LONGEST_MONTH_DAYS);
  } else if (rule.freq === 'WEEKLY') {
    near.day += unitsBefore(DAYS_PER_WEEK) * DAYS_PER_WEEK;
  } else {
    // Daily, or several times a day: that many days are a whole number of rounds of hours or minutes as well.
    near.day += unitsBefore(1);
  }
  // Day 5,000 of a month becomes a real date here: the library loses what is over when it copies a time.
  return near.adjust(0, 0, 0, 0);
}
