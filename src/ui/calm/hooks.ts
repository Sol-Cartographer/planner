import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';

import type { RunCard } from '../../core/types.ts';
import type { FocusSession, SessionState } from '../session.ts';
import { keyMeaning, takesPress } from './keys.ts';
import type { KeyMeaning, PrimaryKind } from './keys.ts';

/** A mini task as it stood on the card: its words, and its place in the list then. */
export interface MiniOnCard {
  words: string;
  index: number;
}

/**
 * Escape closes whatever sheet is open. Every sheet, raised from the bottom or
 * drawn in place by a design, is the session's, so listening here covers them all.
 */
export function useEscapeToCloseSheet(session: FocusSession, open: boolean): void {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') session.closeSheet();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [session, open]);
}

/**
 * Gives the keyboard back to what opened a sheet once it closes, unless something else has it by then.
 * One sheet can lead to another, so this watches them all from outside.
 */
export function useFocusBackFromSheet(open: boolean): void {
  const opener = useMemo(() => (open ? document.activeElement : null), [open]);
  useLayoutEffect(() => {
    if (!(opener instanceof HTMLElement)) return;
    return () => {
      if (document.activeElement === document.body) opener.focus({ preventScroll: true });
    };
  }, [opener]);
}

/** Holds back a press that comes too soon after the large key took on another meaning. No `kind` is no key on screen. */
export function useSettled(kind: PrimaryKind | null): (press: () => void) => () => void {
  const meaning = useRef<KeyMeaning | null>(null);
  if (kind !== null) meaning.current = keyMeaning(meaning.current, kind, performance.now());
  return (press) => () => {
    if (meaning.current && takesPress(meaning.current, performance.now())) press();
  };
}

/** "I did it" ticks the mini task on the card, which then shows the next one. This remembers which it was. */
export function useWorkedMini(state: SessionState, card: RunCard | null): MiniOnCard | null {
  const last = useRef<(MiniOnCard & { id: string }) | null>(null);
  const onCard = card && card.miniIndex !== null ? { id: card.task.id, words: card.step, index: card.miniIndex } : null;
  if (onCard && state.phase !== 'won') last.current = onCard;
  // A timer found just ended is won before it was ever drawn; it has ticked nothing, so the card still says what it was about.
  return last.current?.id === card?.task.id ? last.current : onCard;
}
