import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

import { useOnLeaving } from './leaving.ts';
import type { FocusSession } from './session.ts';

const PAUSE_MS = 400;

const unsaved = new Map<string, unknown>();

/** Keeps what could not be saved until it is taken back where it was typed: at once, or the next time that is open. */
export function keepUnsaved(session: FocusSession, name: string, typed: unknown): void {
  unsaved.set(name, typed);
  session.showTyped();
}

export function takeUnsaved<T>(name: string): T | undefined {
  const typed = unsaved.get(name) as T | undefined;
  unsaved.delete(name);
  return typed;
}

/** For an app that goes on in another folder, where a task of the same name is another one. */
export function forgetUnsaved(): void {
  unsaved.clear();
}

/** Acts a moment after `typed` was last changed. An app can end without a word, and then it is too late to save anything. */
export function useAfterTyping(typed: unknown, act: () => void): void {
  const latest = useRef(act);
  latest.current = act;
  useEffect(() => {
    const pause = setTimeout(() => latest.current(), PAUSE_MS);
    return () => clearTimeout(pause);
  }, [JSON.stringify(typed)]);
}

interface Saving<T> {
  /** What it was when this was opened, and what it is to be. */
  opened: T;
  held: T;
  /** Saves the change `from` what was saved last, and tells no screen of it. False when it could not be saved. */
  save: (from: T, to: T) => Promise<boolean>;
  /** Tells of what was saved, once the person is done. */
  tell: (saved: T) => void;
  /** What to keep when it could not be saved, with a name. `saved` is what was saved last. */
  toKeep: (saved: T) => [name: string, typed: unknown];
}

/** Saves what is typed or chosen each time the person pauses, and when they leave it. Only then are they told, and only of a change. */
export function useSaving<T>(session: FocusSession, saving: Saving<T>) {
  const latest = useRef(saving);
  latest.current = saving;
  const saved = useRef(saving.opened);
  const told = useRef(saving.opened);
  const isSaved = () => isSame(latest.current.held, saved.current);

  const saveNow = async (): Promise<void> => {
    const { held, save, toKeep } = latest.current;
    if (isSaved() || !(await save(saved.current, held))) return;
    // What could not be saved before is older than this.
    unsaved.delete(toKeep(saved.current)[0]);
    saved.current = held;
  };
  const saveAndTell = async (): Promise<void> => {
    const answer = saveNow();
    // On its card at once, and not only when the note has answered.
    session.showTyped();
    await answer;
    // There is nothing to tell, but a block that goes back moves only now.
    if (!isSaved() || isSame(saved.current, told.current)) return session.showTyped();
    told.current = saved.current;
    latest.current.tell(saved.current);
  };
  const keep = async (): Promise<void> => {
    if (!isSaved()) keepUnsaved(session, ...latest.current.toKeep(saved.current));
  };

  const underWay = useRef(Promise.resolve());
  const isTakenAway = useRef(false);
  /** One after the other, because each goes on from what the last one saved. Nothing is saved of what is being taken away. */
  const inTurn = (act: () => Promise<void>): Promise<void> => {
    if (!isTakenAway.current) underWay.current = underWay.current.then(act);
    return underWay.current;
  };
  const leave = () => inTurn(saveAndTell);
  useAfterTyping(saving.held, () => inTurn(saveNow));
  useOnLeaving(session, leave);
  // Stands after the line above, which saves for the last time.
  useLayoutEffect(() => () => void inTurn(keep), []);

  /** Takes away what this is about, as it was `saved` last. When that fails, what is typed here counts again. */
  const takeAway = async (take: (saved: Promise<T>) => Promise<void>): Promise<void> => {
    isTakenAway.current = true;
    await take(underWay.current.then(() => saved.current));
    isTakenAway.current = false;
  };
  return { leave, takeAway };
}

function isSame(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}
