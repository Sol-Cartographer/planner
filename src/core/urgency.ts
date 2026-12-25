/**
 * What the person's own rating of a task, from 1 to 10, is worth and what it means.
 *
 * Bare numbers drift: everything ends up a 9, and Friday's 6 is not Monday's. So each rating is
 * also said in words of time, and none can do more than a due date that is very close.
 */

import { MIN_RATING, cleanRating } from './tasks.ts';

/** From this rating up, a card says it is first because the person called it urgent. */
export const URGENT_FROM = 7;

interface Level {
  pressure: number;
  words: string;
}

/** A 5 is worth exactly what no rating is worth for a task without a due date: it says nothing either way. */
const MIDDLE: Level = { pressure: 10, words: 'This week' };

/**
 * The ratings from 1 up. Below the middle a task goes behind those nobody rated; above it the steps
 * are wide, so that it climbs past due dates that are further off.
 */
const LEVELS: readonly Level[] = [
  { pressure: 2, words: 'No rush' },
  { pressure: 4, words: 'No rush' },
  { pressure: 6, words: 'This month' },
  { pressure: 8, words: 'This month' },
  MIDDLE,
  { pressure: 30, words: 'This week' },
  { pressure: 50, words: 'In a day or two' },
  { pressure: 70, words: 'In a day or two' },
  { pressure: 90, words: 'Today' },
  { pressure: 100, words: 'Today' },
];

/** The level of a rating brought into range. Something that is not a number has said nothing, like the middle. */
function levelOf(rating: number): Level {
  const usable = cleanRating(rating);
  return (usable === null ? undefined : LEVELS[usable - MIN_RATING]) ?? MIDDLE;
}

/** How much a rating alone presses, on the same scale as a due date does (`pressure` in rank.ts). */
export function pressureOfRating(rating: number): number {
  return levelOf(rating).pressure;
}

/** The rating in plain words, so that a number means the same thing on Monday and on Friday. */
export function urgencyWords(rating: number): string {
  return levelOf(rating).words;
}
