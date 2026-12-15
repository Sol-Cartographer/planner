import { useEffect, useState } from 'preact/hooks';

import { anchorText, nextAnchor } from '../../core/anchor.ts';
import { nextLine, stars, structures } from '../../core/island.ts';
import { whyNow } from '../../core/reason.ts';
import { isAvailable, isOpen } from '../../core/rank.ts';
import { RUN_SIZE } from '../../core/run.ts';
import type { RunCard, Structure } from '../../core/types.ts';
import type { LayoutId } from '../../settings.ts';
import { clockText, elapsedShare, minutesText, runSizeText } from '../format.ts';
import type { FocusSession, SessionState } from '../session.ts';

/**
 * What the large key does. `catch` and `back` are borrowed by an open sheet;
 * the rest are what the key does when left to itself.
 */
export type PrimaryKind = 'catch' | 'back' | RestingKind;
type RestingKind = 'oneMore' | 'sortTray' | 'capture' | 'start' | 'didIt' | 'moreToDo';

/** The one large action on the Calm screen. Its meaning follows what the user is in the middle of. */
export interface PrimaryAction {
  kind: PrimaryKind;
  label: string;
  hint: string;
  run: () => void;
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
  /** The small keys that can do something right now, in the order they are drawn. A key that cannot act is not here. */
  smallKeys: SmallKey[];
  /** Countdown text while running, otherwise null. */
  clock: string | null;
  /** Share of the timer elapsed, 0 to 1; 0 when nothing is running. */
  elapsed: number;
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

/**
 * Escape closes whatever sheet is open. Every sheet, raised from the bottom or
 * drawn in place by a design, is the session's, so listening here covers them all.
 */
function useEscapeToCloseSheet(session: FocusSession, open: boolean): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') session.closeSheet();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [session, open]);
}

export function useCalm(session: FocusSession, hardStop: string): CalmModel {
  const state = useSession(session);
  useEscapeToCloseSheet(session, state.sheet !== null);
  const [felt, setFelt] = useState<number | null>(null);
  const [pickUp, setPickUp] = useState('');
  const [draft, setDraft] = useState('');
  const card = session.card;
  const saveThought = () => {
    void session.capture(draft);
    setDraft('');
  };

  // The win form starts empty for every card.
  useEffect(() => {
    setFelt(null);
    setPickUp('');
  }, [card?.task.id, state.phase]);

  const runIds = new Set(state.run.map((c) => c.task.id));

  return {
    state,
    session,
    card,
    primary: primaryAction(state, session, card, felt, pickUp, saveThought),
    smallKeys: smallKeys(state, card, session.canSwitch),
    clock: state.timer ? clockText(state.timer, state.look.quietClock) : null,
    elapsed: state.timer ? elapsedShare(state.timer) : 0,
    position: card ? `Card ${state.position + 1} of ${state.run.length}` : '',
    runSize: runSizeText(RUN_SIZE[state.progress.energy]),
    putAway: state.tasks.filter((task) => isOpen(task) && !runIds.has(task.id)).length,
    why: card ? whyNow(card, state.today) : '',
    anchor: anchorLine(session, state, hardStop),
    island: {
      structures: structures(state.progress.timber),
      stars: stars(state.progress.stone),
      nextLine: nextLine(state.progress.timber),
    },
    capture: { draft, setDraft, save: saveThought },
    win: { felt, pickUp, setFelt, setPickUp, finish: () => void session.finish(felt, pickUp) },
  };
}

function anchorLine(session: FocusSession, state: SessionState, hardStop: string): string | null {
  const now = session.now();
  const anchor = nextAnchor(state.appointments, hardStop, state.today, now.getHours() * 60 + now.getMinutes());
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
  }
}

/**
 * What the large key does now. While a thought is being typed the largest key
 * must save it; a key that discarded it would be a trap. That can only be
 * promised where the key can be reached. A bottom sheet covers the page, and
 * pressing anything under it closes the sheet without saving, so in those
 * designs the sheet's own Save is the largest key in reach and this one keeps
 * its ordinary words.
 */
export function primaryKind(state: SessionState, card: RunCard | null): PrimaryKind {
  if (state.sheet === 'capture') return drawsOwnSheets(state.look.layout) ? 'catch' : restingKind(state, card);
  if (state.sheet !== null) return 'back';
  return restingKind(state, card);
}

/**
 * The small keys that can do something right now. "I'm stuck" and "Another"
 * need a card that is not yet won, and "Another" a different card to show.
 * Capture is left out when the large key is itself Capture, so the same key is
 * never drawn twice.
 */
export function smallKeys(state: SessionState, card: RunCard | null, canSwitch: boolean): SmallKey[] {
  // On the win screen the card is already dealt with; being stuck on it or swapping it makes no sense.
  const onCard = card !== null && state.phase !== 'won';
  const keys: SmallKey[] = [];
  if (onCard) keys.push('stuck');
  if (onCard && canSwitch) keys.push('another');
  if (restingKind(state, card) !== 'capture') keys.push('capture');
  return keys;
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
  }
}
