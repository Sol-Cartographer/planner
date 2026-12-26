import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';

import type { FocusSession, SessionState } from '../session.ts';
import { keyMeaning, takesPress } from './keys.ts';
import type { KeyMeaning } from './keys.ts';

/** A mini task as it stood on the card: its words, and its place in the list then. */
export interface MiniOnCard {
  words: string;
  index: number;
}

/** Leaves the session each time the page is hidden, because a phone may end the app from there without a word. */
export function useLeavingWithPage(session: FocusSession, page: Document): void {
  useLayoutEffect(() => {
    const leaveIfHidden = () => {
      if (page.hidden) session.leave();
    };
    page.addEventListener('visibilitychange', leaveIfHidden);
    return () => page.removeEventListener('visibilitychange', leaveIfHidden);
  }, [session, page]);
}

/**
 * Escape closes whatever sheet is open. Every sheet, raised from the bottom or
 * drawn in place by a design, is the session's, so listening here covers them all.
 */
export function useEscapeToCloseSheet(session: FocusSession, open: boolean, page: Document): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Obsidian goes to the open note with an Escape that nobody took, and what is typed next would land there.
      event.preventDefault();
      session.closeSheet();
    };
    page.addEventListener('keydown', onKey);
    return () => page.removeEventListener('keydown', onKey);
  }, [session, open, page]);
}

/**
 * Gives the keyboard back to what opened a sheet once it closes, unless something else has it by then.
 * One sheet can lead to another, so this watches them all from outside.
 */
export function useFocusBackFromSheet(open: boolean, page: Document): void {
  const opener = useMemo(() => (open ? (page.activeElement as HTMLElement | null) : null), [open]);
  useLayoutEffect(() => {
    if (!opener) return;
    return () => {
      // The tab may be in another window by now.
      const { activeElement, body } = opener.ownerDocument;
      if (activeElement === body) opener.focus({ preventScroll: true });
    };
  }, [opener]);
}

/** Holds back a press that comes too soon after a key took on another meaning. No `kind` is no key on screen. */
export function useSettled(kind: KeyMeaning['kind'] | null): (press: () => void) => () => void {
  const meaning = useRef<KeyMeaning | null>(null);
  if (kind !== null) meaning.current = keyMeaning(meaning.current, kind, performance.now());
  return (press) => () => {
    if (meaning.current && takesPress(meaning.current, performance.now())) press();
  };
}

/**
 * Whether something is offered. What only a kept thought made possible waits for as long as the card leads back to its step,
 * because a key that comes up would move the card.
 */
export function useAsBefore(isThere: boolean, { thoughtsKept }: SessionState): boolean {
  const wasThere = useRef(isThere);
  if (thoughtsKept === 0) wasThere.current = isThere;
  return isThere && wasThere.current;
}

/** What a card is about: one of its mini tasks, or null for a step that is none. */
export interface About {
  task: number;
  mini: MiniOnCard | null;
}

/** What the card was about right before its win. "I did it" ticks the mini task on it, and it then shows the next one. */
export function aboutBeforeWin(last: About | null, session: FocusSession): About | null {
  const { card } = session;
  if (!card) return null;
  const task = session.keyOf(card.task.id);
  if (session.getState().phase === 'won' && last?.task === task) return last;
  // A timer found just ended is won before it was ever drawn. It has ticked nothing, so the card still says what it was about.
  return { task, mini: card.miniIndex === null ? null : { words: card.step, index: card.miniIndex } };
}

export function useWorkedMini(session: FocusSession): MiniOnCard | null {
  const about = useRef<About | null>(null);
  about.current = aboutBeforeWin(about.current, session);
  return about.current?.mini ?? null;
}
