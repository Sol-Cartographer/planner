import { FOCUS_ADDRESS } from '../../src/core/handoff.ts';
import { LINK_TO_FOCUS, NOTHING_WAITING } from '../../src/core/next.ts';
import { focusFolder, textOf } from './files.ts';
import { asText, isEmpty, type Step, Steps } from './words.ts';

const literally = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);

/** The title and the step in a whole `next.md`. In one that was cut off, or says that nothing is waiting, it finds nothing. */
export const WAITING = String.raw`^(?!${literally(NOTHING_WAITING)}\n)[\s\S]+(?=\n\n${literally(LINK_TO_FOCUS)}\s*$)`;

/** The steps of “Focus pause”, in the order in which the phone takes them. */
export function pauseSteps(): Step[] {
  const steps = new Steps();
  const note = textOf(steps, focusFolder(steps), 'next.md');
  const next = steps.add('text.match', { WFMatchTextPattern: WAITING, text: asText(note) }, 'Matches');
  steps.when(isEmpty(next), () => steps.add('exit', {}));
  // `next.md` has a “\” before a “#”, so that Obsidian makes no tag of it.
  const plain = steps.add('text.replace', { WFInput: asText(next), WFReplaceTextFind: String.raw`\#`, WFReplaceTextReplace: '#' }, 'Updated Text');
  steps.choose(plain, {
    'Go there': () => steps.add('openurl', { WFInput: FOCUS_ADDRESS }),
    'Carry on': () => {},
  });
  return steps.all;
}
