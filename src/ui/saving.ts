import { useEffect, useRef } from 'preact/hooks';

import { useOnLeaving } from './leaving.ts';
import type { FocusSession } from './session.ts';

const PAUSE_MS = 400;

/** Acts a moment after `typed` was last changed. An app can end without a word, and then it is too late to save anything. */
export function useAfterTyping(typed: readonly unknown[], act: () => void): void {
  const latest = useRef(act);
  latest.current = act;
  useEffect(() => {
    const pause = setTimeout(() => latest.current(), PAUSE_MS);
    return () => clearTimeout(pause);
  }, typed);
}

/** Saves the change `from` what was saved last, and tells of it unless the person `isTyping`. False when it could not be saved. */
type Save<T> = (from: T, to: T, isTyping: boolean) => Promise<boolean>;

/**
 * Saves what is typed or chosen in a sheet: each time the person pauses, and when the sheet is left. Only then are they
 * told, once, and only when it is not as it was `opened`. `held` stays the same object until something is changed.
 */
export function useSaving<T>(session: FocusSession, opened: T, held: T, save: Save<T>) {
  const latest = useRef({ held, save });
  latest.current = { held, save };
  const saved = useRef(opened);
  const told = useRef(opened);
  const underWay = useRef<Promise<void> | null>(null);
  const isTakenAway = useRef(false);

  const saveNow = async (isTyping: boolean): Promise<void> => {
    // One after the other, because each goes on from what the last one saved.
    while (underWay.current) await underWay.current;
    if (isTakenAway.current) return;
    const { held, save } = latest.current;
    const isAsTold = isSame(held, told.current);
    const isQuiet = isTyping || isAsTold;
    if (!isQuiet || !isSame(held, saved.current)) {
      underWay.current = save(saved.current, held, isQuiet).then((isSaved) => {
        underWay.current = null;
        if (isSaved) saved.current = held;
        if (isSaved && !isQuiet) told.current = held;
      });
      await underWay.current;
    }
    // There is nothing to tell, but what was half typed can have been drawn meanwhile.
    if (isAsTold && !isTyping) session.showTyped();
  };
  useOnLeaving(session, () => void saveNow(false));
  useAfterTyping([held], () => void saveNow(true));

  return {
    saveNow: () => saveNow(false),
    /** Takes away what the sheet is about, and saves nothing of it any more. When that fails, what is in the sheet counts again. */
    takeAway: async (take: (lastSaved: () => Promise<T>) => Promise<void>): Promise<void> => {
      isTakenAway.current = true;
      await take(async () => {
        while (underWay.current) await underWay.current;
        return saved.current;
      });
      isTakenAway.current = false;
    },
  };
}

function isSame(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}
