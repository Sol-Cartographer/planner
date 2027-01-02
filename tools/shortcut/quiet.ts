import { textOf, writeText } from './files.ts';
import { asText, isAfter, isBefore, itself, now, type Question, type Steps, type Thing } from './words.ts';

/** Holds the moment until which “Focus pause” is quiet, and nothing else. */
const QUIET_UNTIL = 'pause.txt';

/** What that file says, in its words and as a moment. */
export function quietUntil(steps: Steps, folder: Thing): { words: Thing; moment: Thing } {
  const words = textOf(steps, folder, QUIET_UNTIL);
  return { words, moment: momentIn(steps, words) };
}

export const staysQuiet = (steps: Steps, folder: Thing, words: Thing): void => writeText(steps, folder, QUIET_UNTIL, words);

export function staysQuietUntil(steps: Steps, folder: Thing, moment: Thing): void {
  // Of a moment with a “T” in it, as computers like it, the phone would later read the day alone.
  staysQuiet(steps, folder, steps.add('format.date', {
    WFDate: asText(moment), WFDateFormatStyle: 'Custom', WFDateFormat: 'yyyy-MM-dd HH:mm:ss',
  }, 'Formatted Date'));
}

export const momentIn = (steps: Steps, words: Thing): Thing => steps.add('detect.date', { WFInput: itself(words) }, 'Dates');

export function fromNow(steps: Steps, amount: number, unit: 'sec' | 'min' | 'hr'): Thing {
  return steps.add('adjustdate', {
    WFDate: asText(now), WFAdjustOperation: 'Add',
    WFDuration: { Value: { Magnitude: String(amount), Unit: unit }, WFSerializationType: 'WFQuantityFieldValue' },
  }, 'Adjusted Date');
}

/** Whether a moment is still to come, but before the limit. One further ahead was written by another clock, and would hold for who knows how long. */
export const isAhead = (moment: Thing, limit: Thing): Question[] => [isAfter(moment, now), isBefore(moment, limit)];
