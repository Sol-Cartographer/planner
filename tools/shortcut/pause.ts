import { FOCUS_ADDRESS } from '../../src/core/handoff.ts';
import { LINK_TO_FOCUS, NOTHING_WAITING } from '../../src/core/next.ts';
import { focusFolder, textOf, writeText } from './files.ts';
import { asText, isAfter, isBefore, isEmpty, itself, now, type Step, Steps, type Thing } from './words.ts';

const literally = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);

/** The title and the step in a whole `next.md`. In one that was cut off, or says that nothing is waiting, it finds nothing. */
export const WAITING = String.raw`^(?!${literally(NOTHING_WAITING)}\n)[\s\S]+(?=\n\n${literally(LINK_TO_FOCUS)}\s*$)`;

/** Holds the moment until which no other pause comes, and nothing else. */
const QUIET_UNTIL = 'pause.txt';

/** The steps of “Focus pause”, in the order in which the phone takes them. */
export function pauseSteps(): Step[] {
  const steps = new Steps();
  const folder = focusFolder(steps);
  const inTenMinutes = tenMinutesFromNow(steps);
  // A moment further ahead was written by another clock, and would keep the pause away for who knows how long.
  const quietUntil = steps.add('detect.date', { WFInput: itself(textOf(steps, folder, QUIET_UNTIL)) }, 'Dates');
  steps.whenAll([isAfter(quietUntil, now), isBefore(quietUntil, inTenMinutes)], () => steps.add('exit', {}));

  const note = textOf(steps, folder, 'next.md');
  const next = steps.add('text.match', { WFMatchTextPattern: WAITING, text: asText(note) }, 'Matches');
  steps.when(isEmpty(next), () => steps.add('exit', {}));
  // `next.md` has a “\” before a “#”, so that Obsidian makes no tag of it.
  const plain = steps.add('text.replace', { WFInput: asText(next), WFReplaceTextFind: String.raw`\#`, WFReplaceTextReplace: '#' }, 'Updated Text');
  // Before the pause and not after it: what is opened while it stands is kept by the phone, and would bring one more each.
  // Of a moment with a “T” in it, as computers like it, the phone would later read the day alone.
  writeText(steps, folder, QUIET_UNTIL, steps.add('format.date', {
    WFDate: asText(inTenMinutes), WFDateFormatStyle: 'Custom', WFDateFormat: 'yyyy-MM-dd HH:mm:ss',
  }, 'Formatted Date'));
  steps.choose(plain, {
    'Go there': () => steps.add('openurl', { WFInput: FOCUS_ADDRESS }),
    'Carry on': () => {},
  });
  return steps.all;
}

function tenMinutesFromNow(steps: Steps): Thing {
  return steps.add('adjustdate', {
    WFDate: asText(now), WFAdjustOperation: 'Add',
    WFDuration: { Value: { Magnitude: '10', Unit: 'min' }, WFSerializationType: 'WFQuantityFieldValue' },
  }, 'Adjusted Date');
}
