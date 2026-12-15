import { useEffect, useState } from 'preact/hooks';

import { anchorText, nextAnchor } from '../../core/anchor.ts';
import { nextStage, stars, structures } from '../../core/island.ts';
import { whyNow } from '../../core/reason.ts';
import { isAvailable, isOpen } from '../../core/rank.ts';
import { RUN_SIZE } from '../../core/run.ts';
import type { RunCard, Structure } from '../../core/types.ts';
import { clockText, elapsedShare, minutesText, runSizeText } from '../format.ts';
import type { FocusSession, SessionState } from '../session.ts';

/** The one large action on the Calm screen. Its meaning follows what the user is in the middle of. */
export interface PrimaryAction {
  label: string;
  hint: string;
  run: () => void;
}

/**
 * Everything a Calm layout needs to draw itself.
 *
 * All three layouts show the same content and offer the same actions, so they
 * share this model and differ only in arrangement and styling.
 */
export interface CalmModel {
  state: SessionState;
  session: FocusSession;
  card: RunCard | null;
  primary: PrimaryAction;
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
  const built = structures(state.progress.timber);
  const next = nextStage(state.progress.timber);

  return {
    state,
    session,
    card,
    primary: primaryAction(state, session, card, felt, pickUp, saveThought),
    clock: state.timer ? clockText(state.timer, state.look.quietClock) : null,
    elapsed: state.timer ? elapsedShare(state.timer) : 0,
    position: card ? `Card ${state.position + 1} of ${state.run.length}` : '',
    runSize: runSizeText(RUN_SIZE[state.progress.energy]),
    putAway: state.tasks.filter((task) => isOpen(task) && !runIds.has(task.id)).length,
    why: card ? whyNow(card, state.today) : '',
    anchor: anchorLine(session, state, hardStop),
    island: {
      structures: built,
      stars: stars(state.progress.stone),
      nextLine: next
        ? `Next on the island: the ${next.structure.name.toLowerCase()}, ${next.timberNeeded} timber away.`
        : 'Everything on the island is built.',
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

function primaryAction(
  state: SessionState,
  session: FocusSession,
  card: RunCard | null,
  felt: number | null,
  pickUp: string,
  saveThought: () => void,
): PrimaryAction {
  // While a thought is being typed the largest key must save it; a key that discarded it would be a trap.
  if (state.sheet === 'capture') {
    const hint = state.run.length === 0 ? 'Becomes your first card' : 'Waits in the tray';
    return { label: 'Catch it', hint, run: saveThought };
  }
  if (state.sheet) return { label: 'Back', hint: 'Nothing is changed', run: () => session.closeSheet() };

  if (!card) {
    const more = state.tasks.some((task) => isAvailable(task, state.today) && !state.run.some((c) => c.task.id === task.id));
    if (state.run.length > 0 && more) {
      return { label: 'One more', hint: 'Or stop here. Both are fine.', run: () => session.oneMore() };
    }
    if (state.tray.length > 0) {
      const hint = state.sorting ? 'Sorting…' : `${state.tray.length} waiting in the tray`;
      return { label: 'Sort the tray', hint, run: () => void session.sortTray() };
    }
    return { label: 'Capture', hint: 'Catch what is on your mind', run: () => session.openSheet('capture') };
  }

  switch (state.phase) {
    case 'card':
      return { label: 'Start', hint: `${minutesText(card.seconds)}, then you may stop`, run: () => session.start() };
    case 'running':
      return { label: 'I did it', hint: 'Or let it run to zero', run: () => void session.didIt() };
    case 'won':
      return { label: 'More to do', hint: 'Keeps it for another time', run: () => void session.keep(felt, pickUp) };
  }
}
