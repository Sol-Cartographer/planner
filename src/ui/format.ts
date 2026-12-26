import { spanText } from '../core/anchor.ts';
import { clockTimeOf, dayOf, daysBetween, shortDate, weekdayName } from '../core/dates.ts';
import { miniProgress } from '../core/minitasks.ts';
import type { TidyOffer } from '../core/tidy.ts';
import type { Block, Day, Moment, Task } from '../core/types.ts';
import type { ClockLook, PartsLook } from '../settings.ts';
import type { Timer } from './session.ts';

export const SECONDS_PER_MINUTE = 60;

/**
 * The time left as the clock switches ask for it: `04:59` with minutes and seconds, `5 min left`
 * with minutes only, and null when no numbers are wanted. Seconds alone mean nothing (a count of
 * seconds with no minutes cannot be read as a time), so seconds on with minutes off also gives null.
 */
export function clockText(timer: Timer, clock: Pick<ClockLook, 'minutes' | 'seconds'>): string | null {
  if (!clock.minutes) return null;
  if (!clock.seconds) {
    const minutes = Math.ceil(timer.left / SECONDS_PER_MINUTE);
    return minutes <= 1 ? 'Last minute' : `${minutes} min left`;
  }
  const minutes = String(Math.floor(timer.left / SECONDS_PER_MINUTE)).padStart(2, '0');
  const seconds = String(timer.left % SECONDS_PER_MINUTE).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/** How far through the timer we are, from 0 to 1. */
export function elapsedShare(timer: Timer): number {
  return timer.total === 0 ? 1 : (timer.total - timer.left) / timer.total;
}

/** The same in whole minutes, for what may move once a minute but not every second. */
export function elapsedMinutesShare(timer: Timer): number {
  const secondsIntoThisMinute = (timer.total - timer.left) % SECONDS_PER_MINUTE;
  return elapsedShare({ ...timer, left: timer.left + secondsIntoThisMinute });
}

/** `5 minutes` or `1 minute`, from a number of seconds. */
export function minutesText(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / SECONDS_PER_MINUTE));
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
}

/** How often a task comes back, as it is read on a key and on the card: `Every 2 weeks`, `Never`. */
export function comesBackText(comesBack: string | null): string {
  const often = comesBack ?? 'never';
  return often.charAt(0).toUpperCase() + often.slice(1);
}

/** When a task was done last: `Last done at 08:14 today`, and of an earlier day only which it was. */
export function lastDoneText(lastDone: Moment, today: Day): string {
  if (lastDone < today) return `Last done on ${shortDate(dayOf(lastDone))}`;
  const time = clockTimeOf(lastDone);
  return time === '' ? 'Last done today' : `Last done at ${time} today`;
}

/**
 * What has been said about a task: `About 30 min`, `Urgency 8`, `Due 26 Dec`, `Every week`. A length the rules only assume is
 * not said. That it was done already the same day comes first, or somebody could take their pills twice.
 */
export function factsSaid({ minutes, urgency, due, comesBack, lastDone }: Task, parts: PartsLook, today: Day): string[] {
  return [
    lastDone !== null && lastDone >= today ? lastDoneText(lastDone, today) : '',
    parts.length && minutes !== null ? `About ${spanText(minutes)}` : '',
    parts.urgency && urgency !== null ? `Urgency ${urgency}` : '',
    due !== null ? `Due ${shortDate(due)}` : '',
    comesBack !== null ? comesBackText(comesBack) : '',
  ].filter((fact) => fact !== '');
}

/** One small question about what nobody has said, or null. A due date is never asked for: most things have none. */
export function factsAsked({ minutes, urgency }: Task, parts: PartsLook): string | null {
  const asksLength = parts.length && minutes === null;
  const asksUrgency = parts.urgency && urgency === null;
  if (asksLength && asksUrgency) return 'How long, how urgent?';
  if (asksLength) return 'How long?';
  return asksUrgency ? 'How urgent?' : null;
}

/** How far along a task's list is: `2 of 5 mini tasks`. Before the first tick it says only how many there are, never "0 of 5". */
export function progressText(task: Task): string | null {
  const progress = miniProgress(task);
  if (progress === null) return null;
  const { done, total } = progress;
  const minis = total === 1 ? 'mini task' : 'mini tasks';
  return done === 0 ? `${total} ${minis}` : `${done} of ${total} ${minis}`;
}

/** The way to the list from the card. On a card that is only a look, how long the list is would be one thing too many. */
export function listLinkText(task: Task, isLook: boolean): string {
  const progress = miniProgress(task);
  if (progress === null) return 'Break it up';
  if (isLook) return 'See all';
  const { done, total } = progress;
  if (done > 0) return `${done} of ${total} · see all`;
  return total === 1 ? 'See all' : `See all ${total}`;
}

const DAYS_A_WEEKDAY_IS_CLEAR = 6;

/** `Planned for 14:00`, `Planned for Fri 14:00`, and from a week ahead, when Friday could be either, `Planned for 2 Jan 14:00`. */
export function plannedText({ day, time }: Block, today: Day): string {
  const days = daysBetween(today, day);
  if (days === 0) return `Planned for ${time}`;
  const when = days <= DAYS_A_WEEKDAY_IS_CLEAR ? weekdayName(day).slice(0, 3) : shortDate(day);
  return `Planned for ${when} ${time}`;
}

/** When a task is back: `tomorrow`, `on Friday`, and from a week ahead `on 2 Jan`. */
export function backWords(day: Day, today: Day): string {
  const days = daysBetween(today, day);
  if (days === 1) return 'tomorrow';
  return `on ${days <= DAYS_A_WEEKDAY_IS_CLEAR ? weekdayName(day) : shortDate(day)}`;
}

/** How a feeling is asked for and said: five plain words, kept as 2 to 10. */
export const FEELINGS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 2, label: 'Barely' },
  { value: 4, label: 'A bit' },
  { value: 6, label: 'Medium' },
  { value: 8, label: 'A lot' },
  { value: 10, label: 'Awful' },
];

/** The word for a rating. One from the note can lie between two words, and takes the stronger. */
export function feelingName(rating: number): string | undefined {
  return FEELINGS.find(({ value }) => value >= rating)?.label;
}

/** `1 card today` or `3 cards today`. */
export function runSizeText(size: number): string {
  return size === 1 ? '1 card today' : `${size} cards today`;
}

/** The name of a note from its vault path: `Projects/Tax return.md` is shown as `Tax return`. */
export function noteName(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.md$/, '');
}

/** `+1 timber`, `+2 timber · +1 stone`. */
export function rewardText(reward: { timber: number; stone: number }): string {
  const parts: string[] = [];
  if (reward.timber > 0) parts.push(`+${reward.timber} timber`);
  if (reward.stone > 0) parts.push(`+${reward.stone} stone`);
  return parts.join(' · ');
}

export type Material = 'timber' | 'stone';

/** The most marks a gain is drawn with, so that a large one cannot crowd the place they fall in. */
const MOST_MARKS = 6;

/** One mark for each piece of timber and stone, in the order they are drawn. */
export function rewardMarks({ timber, stone }: { timber: number; stone: number }): Material[] {
  return [...Array<Material>(timber).fill('timber'), ...Array<Material>(stone).fill('stone')].slice(0, MOST_MARKS);
}

/** What a yes would do with the finished notes still among the open ones: `12 finished tasks move to archive`. */
function finishedPart(finished: number): string {
  return finished === 1 ? '1 finished task moves to archive' : `${finished} finished tasks move to archive`;
}

/** What a yes would do with the logs still kept by day: `9 daily logs are joined into one note per month`. */
function dailyLogsPart(dailyLogs: number): string {
  return dailyLogs === 1 ? "1 daily log is joined into its month's note" : `${dailyLogs} daily logs are joined into one note per month`;
}

/** Where the emptied daily notes go, said because "moved to the trash" could otherwise be taken for deleted. */
function trashPart(dailyLogs: number): string {
  return dailyLogs === 1 ? 'the emptied daily note goes to the trash' : 'the emptied daily notes go to the trash';
}

/**
 * The tidy question in full: exactly what would move and how many, and that nothing is deleted.
 * Only the parts that apply are said, so a count of none is never read out.
 */
export function tidyQuestion(offer: TidyOffer): string {
  const { finished, dailyLogs } = offer;
  if (dailyLogs === 0) return `${finishedPart(finished)}. Nothing is deleted.`;
  const moves = finished === 0 ? dailyLogsPart(dailyLogs) : `${finishedPart(finished)}, and ${dailyLogsPart(dailyLogs)}`;
  return `${moves}. Nothing is deleted: ${trashPart(dailyLogs)}.`;
}
