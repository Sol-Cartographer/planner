import { useEffect, useState } from 'preact/hooks';

import { anchorText, nextAnchor } from '../../core/anchor.ts';
import { blocksAsAppointments } from '../../core/dayrows.ts';
import { nextLine, stars } from '../../core/island.ts';
import { LIST_DONE_STEP } from '../../core/minitasks.ts';
import { whyNow } from '../../core/reason.ts';
import { LOOK_ONLY_SECONDS, RUN_SIZE } from '../../core/run.ts';
import type { TimerKind } from '../../core/timer.ts';
import type { RunCard } from '../../core/types.ts';
import type { ClockLook } from '../../settings.ts';
import { clockText, elapsedShare, runSizeText } from '../format.ts';
import { useOnLeaving } from '../leaving.ts';
import { awayFromRun } from '../returning.ts';
import { useAfterTyping } from '../saving.ts';
import type { FocusSession, SessionState } from '../session.ts';
import { useAsBefore, useEscapeToCloseSheet, useFocusBackFromSheet, useLeavingWithPage, useSettled, useWorkedMini } from './hooks.ts';
import type { MiniOnCard } from './hooks.ts';
import { askedView, finishAction, keepAction, keepGoingAction, offersKeepGoing, offersNotYet, primaryAction, smallKeys } from './keys.ts';
import type { AskedView, OfferedAction, PrimaryAction, SmallKey } from './keys.ts';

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
  /** Holds back a press that comes too soon, as `primary` does, for a key of a design's own that takes its place. */
  settled: (press: () => void) => () => void;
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
  /** Whether there are open tasks that are not on a card today. How many is not what a person needs to be met with. */
  hasPutAway: boolean;
  /** Why this card matters or why it is first; empty when there is nothing to say. */
  why: string;
  /** How long until the next fixed thing today, for example "2 h 10 min until Lunch (13:00)"; null when nothing is ahead. */
  anchor: string | null;
  island: { stars: number; nextLine: string };
  /** The ways past the card without a timer. */
  waysPast: { alreadyDone: () => void; notToday: () => void };
  /** What the win screen has collected so far, and the ways to leave it. */
  win: {
    felt: number | null;
    pickUp: string;
    setFelt: (value: number) => void;
    setPickUp: (text: string) => void;
    keep: OfferedAction;
    finish: OfferedAction;
  };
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

export function useCalm(session: FocusSession, hardStop: string, page: Document): CalmModel {
  const state = useSession(session);
  useLeavingWithPage(session, page);
  useEscapeToCloseSheet(session, state.sheet !== null, page);
  useFocusBackFromSheet(state.sheet !== null, page);
  const [felt, setFelt] = useState<number | null>(null);
  const [pickUp, setPickUp] = useState('');
  const card = session.card;

  // The win form starts empty for every win.
  useEffect(() => {
    setFelt(null);
    setPickUp('');
  }, [state.phase]);
  const noteAnswers = () => void session.noteAnswers(felt, pickUp);
  useOnLeaving(session, noteAnswers);
  useAfterTyping([felt, pickUp], noteAnswers);

  const worked = useWorkedMini(session);
  const canSwitch = useAsBefore(session.canSwitch, state);
  const hasPutAway = useAsBefore(awayFromRun(state).length > 0, state);
  const asked = askedView(state, session);
  const primary = primaryAction(state, session, card, felt, pickUp);
  // The keys offered beside the large one wait with it, because a card that changes its height moves them to where it was.
  const settled = useSettled(state.ready ? primary.kind : null);
  // The next card has the same keys, and the second half of a double tap on the last one can find them.
  const cardSettled = useSettled(card && session.keyOf(card.task.id));
  const whenSettled = (action: OfferedAction): OfferedAction => ({ ...action, run: settled(action.run) });

  return {
    state,
    session,
    card,
    // Start would take the Undo of the last card away.
    primary: { ...primary, run: settled(state.canUndo ? cardSettled(primary.run) : primary.run) },
    settled,
    status: statusLine(state),
    stepLabel: stepLabel(state, card),
    worked,
    smallKeys: smallKeys(state, card, canSwitch),
    clock: state.timer ? clockText(state.timer, state.look.clock) : null,
    showLine: state.look.clock.line,
    elapsed: state.timer ? elapsedShare(state.timer) : 0,
    timerKind: state.timer?.kind ?? state.asked?.kind ?? null,
    asked,
    notYet: asked && offersNotYet(state, card) ? whenSettled(asked.no) : null,
    keepGoing: offersKeepGoing(state, card) ? whenSettled(keepGoingAction(session, felt, pickUp)) : null,
    position: card ? `Card ${state.position + 1} of ${state.run.length}` : '',
    runSize: runSizeText(RUN_SIZE[state.progress.energy]),
    hasPutAway,
    why: card ? whyLine(state, card) : '',
    anchor: anchorLine(state, hardStop),
    island: {
      stars: stars(state.progress.stone),
      nextLine: nextLine(state.progress.timber),
    },
    waysPast: {
      alreadyDone: cardSettled(() => void session.alreadyDone()),
      notToday: cardSettled(() => void session.notToday()),
    },
    win: {
      felt,
      pickUp,
      setFelt,
      setPickUp,
      keep: whenSettled(keepAction(session, felt, pickUp)),
      finish: whenSettled(finishAction(session, felt, pickUp)),
    },
  };
}

/** With urgency switched off, a rating that is still in the note is no reason to give. */
function whyLine({ look, today }: SessionState, card: RunCard): string {
  return whyNow(look.parts.urgency ? card : { ...card, task: { ...card.task, urgency: null } }, today);
}

/** The hard stop, or blank as long as there is nothing it could be the end of: someone new has not heard of one. */
export function namedHardStop({ tasks, appointments, outside }: SessionState, hardStop: string): string {
  return tasks.length + appointments.length + outside.appointments.length > 0 ? hardStop : '';
}

/** How long until the next fixed thing: an appointment, something in a connected calendar, a block, or the hard stop. */
export function anchorLine(state: SessionState, hardStop: string): string | null {
  const { appointments, outside, blocks, tasks, today, minute, look } = state;
  const planned = look.parts.day ? blocksAsAppointments(blocks, tasks) : [];
  const anchor = nextAnchor([...appointments, ...outside.appointments, ...planned], namedHardStop(state, hardStop), today, minute);
  return anchor ? anchorText(anchor) : null;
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

/**
 * What to say when there is no card: the run is complete, thoughts wait in the
 * tray, everything open is put away for today, or the planner is empty.
 */
export function emptyMessage({ state, hasPutAway }: Pick<CalmModel, 'state' | 'hasPutAway'>): { title: string; line: string } {
  const { run, tray, sorting } = state;
  if (run.length > 0) {
    return { title: 'Today’s run is done', line: 'Anything more is a bonus. Stopping here is a good day.' };
  }
  if (sorting) {
    return { title: 'Nothing is on a card yet', line: 'The tray is being sorted. That takes a moment.' };
  }
  if (tray.length > 0) {
    const thoughts = tray.length === 1 ? '1 thought is' : `${tray.length} thoughts are`;
    return { title: 'Nothing is on a card yet', line: `${thoughts} waiting in the tray. Sort the tray and they become cards.` };
  }
  if (hasPutAway) {
    return { title: 'Nothing is waiting today', line: 'What you have is put away and kept safe. Stopping here is fine, and so is catching something new.' };
  }
  return { title: 'Nothing is waiting', line: 'Catch a thought and it becomes your first card.' };
}
