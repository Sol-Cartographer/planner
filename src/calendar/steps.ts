/**
 * The library's walk along a rule, with an end to it.
 *
 * The library looks for the next match of a rule for as long as it takes. Some rules have none, such
 * as every seventh day but only when that is another weekday, and some have far too many. Anyone can
 * send an invitation with such a rule in it, and following it would freeze the app.
 */

import ICAL from 'ical.js';

/**
 * How far one rule is followed, in days passed over, where a time that is looked at counts as a day
 * more. For a daily event that has to be followed from its start this is some thirty-five years.
 */
const LONGEST_WALK = 40_000;

const DAYS_PER_MONTH = 30;

/**
 * What a year counts for, for each weekday its rule names. It is less than its days, because yearly
 * rules leap over them, and the clock changes of some zones are written from the year 1 on.
 */
const DAYS_PER_WEEKDAY_OF_YEAR = 10;

/** The longest interval followed, in the rule's own unit. The library counts through a long one bit by bit. */
const LONGEST_INTERVAL = 10_000;

/** The library's own walk. It throws once it has gone too far. */
export class BoundedSteps extends ICAL.RecurIterator {
  /** Without a value at first: the library sets off while this is still being constructed, before one could be set. */
  private walked?: number;

  constructor(options: { rule: ICAL.Recur; dtstart: ICAL.Time }) {
    if (options.rule.interval > LONGEST_INTERVAL) throw new Error('This interval is too long to follow.');
    super(options);
  }

  override check_contracting_rules(): boolean {
    this.walk(1);
    return super.check_contracting_rules();
  }

  override increment_monthday(days: number): void {
    this.walk(days);
    super.increment_monthday(days);
  }

  override increment_month(): void {
    this.walk(DAYS_PER_MONTH);
    super.increment_month();
  }

  override expand_year_days(year: number): number {
    this.walk(DAYS_PER_WEEKDAY_OF_YEAR * Math.max(1, this.rule.getComponent('BYDAY').length));
    return super.expand_year_days(year);
  }

  private walk(days: number): void {
    this.walked = (this.walked ?? 0) + days;
    if (this.walked > LONGEST_WALK) throw new Error('This rule goes on for too long.');
  }
}
