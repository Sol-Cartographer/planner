import { useEffect, useState } from 'preact/hooks';

import { anchorText, nextAnchor } from '../../core/anchor.ts';
import { blocksAsAppointments } from '../../core/dayplan.ts';
import { nextLine, stars, structures } from '../../core/island.ts';
import { LIST_DONE_STEP } from '../../core/minitasks.ts';
import { whyNow } from '../../core/reason.ts';
import { isAvailable, isOpen } from '../../core/rank.ts';
import { LOOK_ONLY_SECONDS, RUN_SIZE } from '../../core/run.ts';
import { KEEP_GOING_MINUTES } from '../../core/timer.ts';
import type { TimerKind } from '../../core/timer.ts';
import type { RunCard, Structure } from '../../core/types.ts';
import type { ClockLook, LayoutId } from '../../settings.ts';
import { clockText, elapsedShare, minutesText, runSizeText } from '../format.ts';
import type { FocusSession, SessionState } from '../session.ts';
import { useEscapeToCloseSheet, useFocusBackFromSheet, useWorkedMini } from './hooks.ts';
import type { MiniOnCard } from './hooks.ts';

/**
 * What the large key does. `catch` and `back` are borrowed by an open sheet;
 * the rest are what the key does when left to itself.
 */
export type PrimaryKind = 'catch' | 'back' | RestingKind;
type RestingKind = 'oneMore' | 'sortTray' | 'capture' | 'start' | 'didIt' | 'moreToDo' | 'gotToIt';

/** The one large action on the Calm screen. Its meaning follows what the user is in the middle of. */
export interface PrimaryAction {
  kind: PrimaryKind;
  label: string;
  hint: string;
  run: () => void;
}

/** An action a design may draw as a key of its own, beside the large one. */
export interface OfferedAction {
  label: string;
  hint: string;
  run: () => void;
}

/** "Did you get to it?", for a timer found long ended. The yes answer is the large key, `primary`. */
export interface AskedView {
  question: string;
  /** When the start was: "You started this 32 minutes ago." or "You started this earlier." */
  line: string;
  /** The same action as `primary`, for a design that draws the two answers side by side. */
  yes: OfferedAction;
  no: OfferedAction;
}

/** One of the small keys under the card. */
export type SmallKey = 'stuck' | 'another' | 'capture';

/**
 * Everything a Calm layout needs to draw itself.
 *
 * Every design shows the same content and offers the same actions, so they
 * share this model and differ only in arrangement and styling.
 */
export interface CalmModel {
  state: SessionState;
  session: FocusSession;
  card: RunCard | null;
  primary: PrimaryAction;
  /**
   * The short line over the card: the session's own while the card waits, and what the timer is
   * for while it runs. Not for the `asked` phase, where the question's own line takes its place.
   */
  status: string;
  /** What to call the card's step when a design's own label would be wrong; null leaves the design's own. */
  stepLabel: string | null;
  /** The mini task that was last on this card before the win; null when there was none. */
  worked: MiniOnCard | null;
  /** The small keys that can do something right now, in the order they are drawn. A key that cannot act is not here. */
  smallKeys: SmallKey[];
  /** Countdown text while running; null when nothing runs or the look asks for no numbers. */
  clock: string | null;
  /** Whether the design draws its progress line while the timer runs, as the look asks. */
  showLine: boolean;
  /** Share of the timer elapsed, 0 to 1; 0 when nothing is running. */
  elapsed: number;
  /** What began the timer that is running or being asked about; null when there is neither. */
  timerKind: TimerKind | null;
  /** The question about a timer found long ended; null unless it is being asked. */
  asked: AskedView | null;
  /** The no answer as a key beside the large one; null unless the large key is the yes answer. */
  notYet: OfferedAction | null;
  /** "Keep going", offered on the win screen only; null everywhere else. */
  keepGoing: OfferedAction | null;
  /** `Card 1 of 2`, or what to show when there is no card. */
  position: string;
  runSize: string;
  /** Open tasks that are not on screen today. */
  putAway: number;
  /** Why this card matters or why it is first; empty when there is nothing to say. */
  why: string;
  /** How long until the next fixed thing today, for example "2 h 10 min until Lunch (13:00)"; null when nothing is ahead. */
  anchor: string | null;
  island: { structures: Structure[]; stars: number; nextLine: string };
  /** The thought being typed. Held here so that any key on screen can save it, not only the form's own. */
  capture: {
    draft: string;
    setDraft: (text: string) => void;
    save: () => void;
  };
  /** What the win screen has collected so far. */
  win: {
    felt: number | null;
    pickUp: string;
    setFelt: (value: number) => void;
    setPickUp: (text: string) => void;
    finish: () => void;
  };
}

/** The designs that show "I'm stuck" and Capture inside their own layout, where the others raise a bottom sheet. */
const DRAWS_OWN_SHEETS: ReadonlySet<LayoutId> = new Set(['instrument', 'sill']);

export function drawsOwnSheets(layout: LayoutId): boolean {
  return DRAWS_OWN_SHEETS.has(layout);
}

/** Subscribes a component to the session and returns its current state. */
export function useSession(session: FocusSession): SessionState {
  const [state, setState] = useState(session.getState());
  useEffect(() => {
    const sync = () => setState(session.getState());
    // The session can change between the first render and this effect, so catch up before listening.
    sync();
    return session.subscribe(sync);
  }, [session]);
  return state;
}

export function useCalm(session: FocusSession, hardStop: string): CalmModel {
  const state = useSession(session);
  useEscapeToCloseSheet(session, state.sheet !== null);
  useFocusBackFromSheet(state.sheet !== null);
  const [felt, setFelt] = useState<number | null>(null);
  const [pickUp, setPickUp] = useState('');
  const [draft, setDraft] = useState('');
  const card = session.card;
  const saveThought = async () => {
    setDraft('');
    // Words that could not be saved go back into the field, unless something new has been typed there.
    if (!(await session.capture(draft))) setDraft((typed) => typed || draft);
  };

  // The win form starts empty for every card.
  useEffect(() => {
    setFelt(null);
    setPickUp('');
  }, [card?.task.id, state.phase]);

  const worked = useWorkedMini(state, card);
  const runIds = new Set(state.run.map((c) => c.task.id));
  const asked = askedView(state, session);

  return {
    state,
    session,
    card,
    primary: primaryAction(state, session, card, felt, pickUp, () => void saveThought()),
    status: statusLine(state),
    stepLabel: stepLabel(state, card),
    worked,
    smallKeys: smallKeys(state, card, session.canSwitch),
    clock: state.timer ? clockText(state.timer, state.look.clock) : null,
    showLine: state.look.clock.line,
    elapsed: state.timer ? elapsedShare(state.timer) : 0,
    timerKind: state.timer?.kind ?? state.asked?.kind ?? null,
    asked,
    notYet: asked && offersNotYet(state, card) ? asked.no : null,
    keepGoing: offersKeepGoing(state, card) ? { ...KEEP_GOING, run: () => void session.keepGoing(felt, pickUp) } : null,
    position: card ? `Card ${state.position + 1} of ${state.run.length}` : '',
    runSize: runSizeText(RUN_SIZE[state.progress.energy]),
    putAway: state.tasks.filter((task) => isOpen(task) && !runIds.has(task.id)).length,
    why: card ? whyLine(state, card) : '',
    anchor: anchorLine(state, hardStop),
    island: {
      structures: structures(state.progress.timber),
      stars: stars(state.progress.stone),
      nextLine: nextLine(state.progress.timber),
    },
    capture: { draft, setDraft, save: () => void saveThought() },
    win: { felt, pickUp, setFelt, setPickUp, finish: () => void session.finish(felt, pickUp) },
  };
}

/** With urgency switched off, a rating that is still in the note is no reason to give. */
function whyLine({ look, today }: SessionState, card: RunCard): string {
  return whyNow(look.parts.urgency ? card : { ...card, task: { ...card.task, urgency: null } }, today);
}

/** How long until the next fixed thing: an appointment, something in a connected calendar, a block, or the hard stop. */
export function anchorLine(state: SessionState, hardStop: string): string | null {
  const { appointments, outside, blocks, tasks, today, minute, look } = state;
  const planned = look.parts.day ? blocksAsAppointments(blocks, tasks) : [];
  const anchor = nextAnchor([...appointments, ...outside.appointments, ...planned], hardStop, today, minute);
  return anchor ? anchorText(anchor) : null;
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
      return 'moreToDo';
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

/** What the status row says while a timer runs. A Keep going run is past the first step, so it is not called one. */
export const RUNNING_STATUS: Record<TimerKind, string> = { start: 'Just this step', 'keep-going': 'Keeping going' };

/** The short line over the card: what the timer is for while it runs, and the session's own line otherwise. */
export function statusLine(state: SessionState): string {
  return state.phase === 'running' && state.timer ? RUNNING_STATUS[state.timer.kind] : state.status;
}

/** Over the step during a Keep going run: by then the step is where the card began, no longer the only thing asked. */
export const BEGAN_WITH = 'You began with';

/** Over a step that came up later on a list, which is not the first any more. */
export const NOW_ONLY_THIS = 'Now, only this';

/** The step's label when a design's own ("First, only this") would be wrong; null when the design's own stands. */
export function stepLabel({ phase, timer }: SessionState, card: RunCard | null): string | null {
  if (!card) return null;
  const isKeepingGoing = phase === 'running' && timer?.kind === 'keep-going';
  const isFromList = card.miniIndex !== null || card.step === LIST_DONE_STEP;
  if (!isFromList) return isKeepingGoing ? BEGAN_WITH : null;
  return isKeepingGoing || card.task.miniTasks.some(({ done }) => done) ? NOW_ONLY_THIS : null;
}

/** Whether the card asks for no more than two minutes of looking. It stays so while that timer runs. */
export function isOnlyALook(card: RunCard): boolean {
  return card.dreaded && card.seconds === LOOK_ONLY_SECONDS;
}

/**
 * How the clock reads: as digits (`04:59`), which a design may set as large as it likes, or as a
 * phrase (`5 min left`), which needs a line of ordinary type or it breaks in two.
 */
export type ClockForm = 'digits' | 'phrase';

export function clockForm(clock: Pick<ClockLook, 'seconds'>): ClockForm {
  return clock.seconds ? 'digits' : 'phrase';
}

/** Whether the Seconds switch can do anything. Seconds alone are never shown (see `clockText`), so only with Minutes on. */
export function secondsAvailable(clock: Pick<ClockLook, 'minutes'>): boolean {
  return clock.minutes;
}

/** The words of "Keep going". The hint names the length, so the key never promises an open-ended stretch. */
export const KEEP_GOING = { label: 'Keep going', hint: `${KEEP_GOING_MINUTES} more minutes on this` } as const;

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

function askedView(state: SessionState, session: FocusSession): AskedView | null {
  if (state.phase !== 'asked' || state.asked === null) return null;
  return {
    question: ASKED.question,
    line: state.asked.line,
    yes: { ...ASKED.yes, run: () => void session.gotToIt() },
    no: { ...ASKED.no, run: () => void session.notYet() },
  };
}

/**
 * What to say when there is no card: the run is complete, thoughts wait in the
 * tray, everything open is put away for today, or the planner is empty.
 */
export function emptyMessage({ state, putAway }: Pick<CalmModel, 'state' | 'putAway'>): { title: string; line: string } {
  const { run, tray } = state;
  if (run.length > 0) {
    return { title: 'Today’s run is done', line: 'Anything more is a bonus. Stopping here is a good day.' };
  }
  if (tray.length > 0) {
    const thoughts = tray.length === 1 ? '1 thought is' : `${tray.length} thoughts are`;
    return { title: 'Nothing is on a card yet', line: `${thoughts} waiting in the tray. Sort the tray and they become cards.` };
  }
  if (putAway > 0) {
    // Said without a count: how much was put off is not what the person needs to be met with here.
    return { title: 'Nothing is waiting today', line: 'What you have is put away and kept safe. Stopping here is fine, and so is catching something new.' };
  }
  return { title: 'Nothing is waiting', line: 'Catch a thought and it becomes your first card.' };
}

function primaryAction(
  state: SessionState,
  session: FocusSession,
  card: RunCard | null,
  felt: number | null,
  pickUp: string,
  saveThought: () => void,
): PrimaryAction {
  const kind = primaryKind(state, card);
  // Read only by `start`, which is chosen only when there is a card.
  const timerLength = card ? minutesText(card.seconds) : '';
  switch (kind) {
    case 'catch':
      return { kind, label: 'Catch it', hint: state.run.length === 0 ? 'Becomes your first card' : 'Becomes a task at once', run: saveThought };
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
      return { kind, label: 'More to do', hint: 'Keeps it for another time', run: () => void session.keep(felt, pickUp) };
    case 'gotToIt':
      return { kind, ...ASKED.yes, run: () => void session.gotToIt() };
  }
}
