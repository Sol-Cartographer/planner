/** What the large key, the small keys and the keys offered beside the large one do, and when each is there. */

import { nextTime } from '../../core/comingback.ts';
import { isListDone } from '../../core/minitasks.ts';
import { isAvailable } from '../../core/rank.ts';
import type { RunCard } from '../../core/types.ts';
import type { LayoutId } from '../../settings.ts';
import { minutesText } from '../format.ts';
import type { FocusSession, SessionState } from '../session.ts';

/**
 * What the large key does. `catch` and `back` are borrowed by an open sheet;
 * the rest are what the key does when left to itself.
 */
export type PrimaryKind = 'catch' | 'back' | RestingKind;
type RestingKind = 'oneMore' | 'sortTray' | 'capture' | 'start' | 'didIt' | 'moreToDo' | 'allFinished' | 'gotToIt';

/** The one large action on the Calm screen. Its meaning follows what the user is in the middle of. */
export interface PrimaryAction {
  kind: PrimaryKind;
  label: string;
  hint: string;
  run: () => void;
}

/** What a key means, and since when, in milliseconds. */
export interface KeyMeaning {
  /** For the large key, and that of "Empty your head", what it does; for a small one on the card which card that is. */
  kind: PrimaryKind | 'sort' | 'add' | number;
  since: number;
}

const SETTLING_MS = 1000;

export function keyMeaning(last: KeyMeaning | null, kind: KeyMeaning['kind'], now: number): KeyMeaning {
  // The first one took no other's place, and typing made the key one that saves: neither came under a finger.
  if (last === null || kind === 'catch') return { kind, since: -Infinity };
  return last.kind === kind ? last : { kind, since: now };
}

/**
 * Whether a press on a key counts. In the first second of a new meaning it was meant for what stood there
 * before: it is the second half of a double tap, or was on its way as the timer ran out.
 */
export function takesPress({ since }: Pick<KeyMeaning, 'since'>, now: number): boolean {
  return now - since >= SETTLING_MS;
}

/** An action a design may draw as a key of its own, beside the large one. */
export interface OfferedAction {
  label: string;
  /** Empty when the label says it all. */
  hint: string;
  run: () => void;
}

/** "Did you get to it?", for a timer found long ended. The yes answer is the large key, `primary`. */
export interface AskedView {
  question: string;
  /** What "it" is in the question. */
  step: string | null;
  /** When the start was: "You started this 32 minutes ago." or "You started this earlier." */
  line: string;
  /** The same action as `primary`, for a design that draws the two answers side by side. */
  yes: OfferedAction;
  no: OfferedAction;
}

/** One of the small keys under the card. */
export type SmallKey = 'stuck' | 'another' | 'capture';

/** The designs that show "I'm stuck" and Capture inside their own layout, where the others raise a bottom sheet. */
const DRAWS_OWN_SHEETS: ReadonlySet<LayoutId> = new Set(['instrument', 'sill']);

export function drawsOwnSheets(layout: LayoutId): boolean {
  return DRAWS_OWN_SHEETS.has(layout);
}

/**
 * What the large key does when no sheet has borrowed it. With no card, a task
 * that could be brought in is offered first, whether the run was worked
 * through or every card of it was put off.
 */
function restingKind(state: SessionState, card: RunCard | null): RestingKind {
  if (!card) {
    const more = state.tasks.some((task) => isAvailable(task, state.today) && !state.run.some((c) => c.task.id === task.id));
    if (more) return 'oneMore';
    return state.tray.length > 0 ? 'sortTray' : 'capture';
  }
  switch (state.phase) {
    case 'card':
      return 'start';
    case 'running':
      return 'didIt';
    case 'won':
      return isListDone(card.task) ? 'allFinished' : 'moreToDo';
    case 'asked':
      return 'gotToIt';
  }
}

/**
 * What the large key does now. Where stuck and capture are drawn in place the key stays in reach and
 * serves what is open: while a thought is being typed it saves it, since a large key that discarded it
 * would be a trap. A bottom sheet covers the key, which then keeps its ordinary words.
 */
export function primaryKind(state: SessionState, card: RunCard | null): PrimaryKind {
  if (drawsOwnSheets(state.look.layout)) {
    if (state.sheet === 'capture') return 'catch';
    if (state.sheet === 'stuck') return 'back';
  }
  return restingKind(state, card);
}

/**
 * The small keys that can do something right now. "I'm stuck" and "Another"
 * need a card that is waiting or being worked on, and "Another" a different
 * card to show. Capture is left out when the large key is itself Capture, so
 * the same key is never drawn twice.
 */
export function smallKeys(state: SessionState, card: RunCard | null, canSwitch: boolean): SmallKey[] {
  // On the win screen the card is already dealt with; being stuck on it or swapping it makes no sense.
  // While "Did you get to it?" is open, the question comes first: it has two answers and needs no third.
  const onCard = card !== null && (state.phase === 'card' || state.phase === 'running');
  const keys: SmallKey[] = [];
  if (onCard) keys.push('stuck');
  if (onCard && canSwitch) keys.push('another');
  if (restingKind(state, card) !== 'capture') keys.push('capture');
  return keys;
}

/** "Keep going". The hint names the length, so the key never promises an open-ended stretch. */
export function keepGoingAction(session: FocusSession, felt: number | null, pickUp: string): OfferedAction {
  const minutes = session.keepGoingOffer;
  const hint = `${minutes} more ${minutes === 1 ? 'minute' : 'minutes'} on this`;
  return { label: 'Keep going', hint, run: () => void session.keepGoing(felt, pickUp) };
}

/** "More to do", one of the two ways to leave a win. One of them is the large key, and the other stands on the win screen. */
export function keepAction(session: FocusSession, felt: number | null, pickUp: string): OfferedAction {
  return { label: 'More to do', hint: 'Keeps it for another time', run: () => void session.keep(felt, pickUp) };
}

/** "It is all finished", the other one. Of a task that comes back it says when that is. */
export function finishAction(session: FocusSession, felt: number | null, pickUp: string): OfferedAction {
  const { card } = session;
  const next = card && nextTime(card.task, session.getState().today);
  const back = next && session.whenBack(next.reviewOn);
  return { label: 'It is all finished', hint: back ? `Comes back ${back}` : '', run: () => void session.finish(felt, pickUp) };
}

/** Whether the win screen offers "Keep going": only there, and only with a card to keep going on. */
export function offersKeepGoing(state: SessionState, card: RunCard | null): boolean {
  return card !== null && state.phase === 'won';
}

/**
 * The words of the question about a timer found long ended. Yes is believed as said, and no is
 * "Not yet" because the card is still waiting; neither answer is asked to explain itself.
 */
export const ASKED = {
  question: 'Did you get to it?',
  yes: { label: 'I did', hint: 'It counts, whenever it happened' },
  no: { label: 'Not yet', hint: 'The card waits here' },
} as const;

/**
 * Whether "Not yet" is drawn beside the large key: only while that key is the yes answer. A sheet
 * that has borrowed the large key would leave "Not yet" answering a question with no yes beside it.
 */
export function offersNotYet(state: SessionState, card: RunCard | null): boolean {
  return state.phase === 'asked' && primaryKind(state, card) === 'gotToIt';
}

export function askedView(state: SessionState, session: FocusSession): AskedView | null {
  if (state.phase !== 'asked' || state.asked === null) return null;
  return {
    question: ASKED.question,
    step: state.asked.step,
    line: state.asked.line,
    yes: { ...ASKED.yes, run: () => void session.gotToIt() },
    no: { ...ASKED.no, run: () => void session.notYet() },
  };
}

export function primaryAction(
  state: SessionState,
  session: FocusSession,
  card: RunCard | null,
  felt: number | null,
  pickUp: string,
): PrimaryAction {
  const kind = primaryKind(state, card);
  // Read only by `start`, which is chosen only when there is a card.
  const timerLength = card ? minutesText(session.startSeconds(card)) : '';
  switch (kind) {
    case 'catch':
      return { kind, label: 'Catch it', hint: state.run.length === 0 ? 'Becomes your first card' : 'Becomes a task at once', run: () => void session.catchDraft() };
    case 'back':
      return { kind, label: 'Back', hint: 'Nothing is changed', run: () => session.closeSheet() };
    case 'oneMore':
      return { kind, label: 'One more', hint: 'Or stop here. Both are fine.', run: () => session.oneMore() };
    case 'sortTray':
      return { kind, label: 'Sort the tray', hint: state.sorting ? 'Sorting…' : `${state.tray.length} waiting in the tray`, run: () => void session.sortTray() };
    case 'capture':
      return { kind, label: 'Capture', hint: 'Catch what is on your mind', run: () => session.openSheet('capture') };
    case 'start':
      return { kind, label: 'Start', hint: `${timerLength}, then you may stop`, run: () => session.start() };
    case 'didIt':
      return { kind, label: 'I did it', hint: 'Or let it run to zero', run: () => void session.didIt() };
    case 'moreToDo':
      return { kind, ...keepAction(session, felt, pickUp) };
    case 'allFinished': {
      const finish = finishAction(session, felt, pickUp);
      return { kind, ...finish, hint: finish.hint || 'Every mini task is ticked' };
    }
    case 'gotToIt':
      return { kind, ...ASKED.yes, run: () => void session.gotToIt() };
  }
}
