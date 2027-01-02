import { FOCUS_ADDRESS } from '../../src/core/handoff.ts';
import { LINK_TO_FOCUS, NOTHING_WAITING } from '../../src/core/next.ts';
import { focusFolder, textOf } from './files.ts';
import { fromNow, isAhead, momentIn, quietUntil, staysQuiet, staysQuietUntil } from './quiet.ts';
import { asText, contains, isAfter, isEmpty, now, type Step, Steps, type Thing } from './words.ts';

const literally = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);

/** The title and the step in a whole `next.md`. In one that was cut off, or says that nothing is waiting, it finds nothing. */
export const WAITING = String.raw`^(?!${literally(NOTHING_WAITING)}\n)[\s\S]+(?=\n\n${literally(LINK_TO_FOCUS)}\s*$)`;

/** The end of a timer in a whole `timer.md`, as Focus writes it there: `2027-01-02T09:37:38.272Z`. */
export const TIMER_END = String.raw`(?<=\nends: "?)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\S*Z(?="?\n[\s\S]*\n---\n)`;

/** The steps of “Focus pause”, in the order in which the phone takes them. */
export function pauseSteps(): Step[] {
  const steps = new Steps();
  const folder = focusFolder(steps);
  const quiet = quietUntil(steps, folder);
  const timerEnd = endOfTimer(steps, folder);
  const inThreeHours = fromNow(steps, 3, 'hr');
  steps.whenAll(isAhead(timerEnd.moment, inThreeHours), () => stayShut(steps, folder, quiet, timerEnd.words));

  const inTenMinutes = fromNow(steps, 10, 'min');
  steps.whenAll(isAhead(quiet.moment, inTenMinutes), () => steps.add('exit', {}));
  const next = whatIsNext(steps, folder);
  steps.when(isEmpty(next), () => steps.add('exit', {}));
  const words = withoutBackslashes(steps, next);
  // Before the pause and not after it: what is opened while it stands is kept by the phone, and would bring one more each.
  staysQuietUntil(steps, folder, inTenMinutes);
  steps.choose(asText(words), {
    'Go there': () => steps.add('openurl', { WFInput: FOCUS_ADDRESS }),
    'Carry on': () => {},
  });
  return steps.all;
}

/** While a timer runs: the way back to it, and one tap for whoever needs the app all the same. */
function stayShut(steps: Steps, folder: Thing, quiet: { words: Thing; moment: Thing }, timerEnd: Thing): void {
  steps.when(contains(quiet.words, timerEnd), () => steps.add('exit', {}));
  // The phone keeps what was opened while the words stood, and starts it after “Back to it”, one after the other and less than
  // two seconds apart. Each passes the quiet on to the next.
  const inAMoment = fromNow(steps, 4, 'sec');
  steps.whenAll(isAhead(quiet.moment, inAMoment), () => {
    staysQuietUntil(steps, folder, inAMoment);
    steps.add('exit', {});
  });

  const next = withoutBackslashes(steps, whatIsNext(steps, folder));
  const step = steps.add('text.match', { WFMatchTextPattern: LAST_LINE, text: asText(next) }, 'Matches');
  // Already now, so that a tap beside the words lets them in as well, and what was opened meanwhile stays quiet.
  staysQuiet(steps, folder, timerEnd);
  const soon = fromNow(steps, 5, 'sec');
  steps.choose(asText(step, 'Your time is still running.\n\n'), {
    'Back to it': () => {
      steps.add('returntohomescreen', {});
      staysQuietUntil(steps, folder, now);
      // Only after a while can something have been opened meanwhile. So whoever answers at once and is back at once is asked again.
      steps.when(isAfter(now, soon), () => staysQuietUntil(steps, folder, fromNow(steps, 4, 'sec')));
    },
    'I need it': () => {},
  });
  steps.add('exit', {});
}

const LAST_LINE = String.raw`[^\n]+$`;

function endOfTimer(steps: Steps, folder: Thing): { words: Thing; moment: Thing } {
  const end = steps.add('text.match', { WFMatchTextPattern: TIMER_END, text: asText(textOf(steps, folder, 'timer.md')) }, 'Matches');
  // With a space for the “T” the phone reads the time as well, and with the “Z” it knows that it is no time of its own zone.
  const words = steps.add('text.replace', {
    WFInput: asText(end), WFReplaceTextFind: String.raw`T(.{8}).*`, WFReplaceTextReplace: ' $1Z', WFReplaceTextRegularExpression: true,
  }, 'Updated Text');
  return { words, moment: momentIn(steps, words) };
}

const whatIsNext = (steps: Steps, folder: Thing): Thing =>
  steps.add('text.match', { WFMatchTextPattern: WAITING, text: asText(textOf(steps, folder, 'next.md')) }, 'Matches');

/** `next.md` has a “\” before a “#”, so that Obsidian makes no tag of it. */
const withoutBackslashes = (steps: Steps, words: Thing): Thing =>
  steps.add('text.replace', { WFInput: asText(words), WFReplaceTextFind: String.raw`\#`, WFReplaceTextReplace: '#' }, 'Updated Text');
