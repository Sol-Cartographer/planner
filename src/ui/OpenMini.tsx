import { useLayoutEffect, useRef } from 'preact/hooks';

import { findMiniTask, wordsTyped } from '../core/minitasks.ts';
import type { Task } from '../core/types.ts';
import { useSaving } from './saving.ts';
import type { FocusSession } from './session.ts';

/** A line of the list that is open to be changed. */
export interface OpenLine {
  /** Tells it from any that was open before, which can have had the same words. */
  number: number;
  /** Where it stood. */
  index: number;
  /** The words it had when it was opened. Left blank, it has them again. */
  opened: string;
  /** What is in its field. */
  typed: string;
  /** What it can say in the list by now: any words that are being saved or were refused, and last those that were saved. */
  words: readonly string[];
}

/** Where an open line is by now. The list can change in the note meanwhile, so it is followed by its words. */
export function placeOf(task: Task, { index, words }: OpenLine): number | null {
  return words.flatMap((each) => findMiniTask(task, each, index) ?? [])[0] ?? null;
}

interface OpenMiniProps {
  /** The task it belongs to. */
  id: string;
  session: FocusSession;
  line: OpenLine;
  setLine: (change: (now: OpenLine | null) => OpenLine | null) => void;
  /** Opens it again when its words could not be saved. */
  giveBack: (typed: { line: OpenLine }) => void;
  /** Where it is in the list. */
  place: number;
  isLast: boolean;
  onClose: () => void;
}

/** A mini task that is open to be changed: its words in a field, and what else can be done to it. */
export function OpenMini({ id, session, line, setLine, giveBack, place, isLast, onClose }: OpenMiniProps) {
  const field = useRef<HTMLInputElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);
  const change = (part: Partial<OpenLine>) => setLine((now) => (now?.number === line.number ? { ...now, ...part } : now));

  const { takeAway } = useSaving(session, line.opened, wordsTyped(line.typed, line.opened), async (from, to, isTyping) => {
    const words = [to, ...line.words];
    change({ words });
    const isSaved = await session.minis.rename(id, place, from, to, isTyping);
    if (isSaved) change({ words: [to] });
    else if (!isTyping) giveBack({ line: { ...line, opened: from, words } });
    return isSaved;
  });

  // A line that moves loses the keyboard. It comes back to the key that was pressed, or at the end of the list to the words.
  useLayoutEffect(() => (pressed.current?.isConnected ? pressed.current : field.current)?.focus(), [place]);

  const move = (by: -1 | 1) => (event: { currentTarget: HTMLButtonElement }) => {
    pressed.current = event.currentTarget;
    void session.minis.move(id, place, by);
    change({ index: place + by });
  };
  const remove = () => {
    setLine(() => null);
    return session.minis.remove(id, place);
  };

  return (
    <form
      class="minis__open"
      onSubmit={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <input
        ref={field}
        class="focus-input"
        type="text"
        value={line.typed}
        aria-label="Its words"
        autocomplete="off"
        onInput={(event) => change({ typed: event.currentTarget.value })}
      />
      <div class="minis__keys">
        {place > 0 && (
          <button type="button" class="focus-link" onClick={move(-1)}>
            Up
          </button>
        )}
        {!isLast && (
          <button type="button" class="focus-link" onClick={move(1)}>
            Down
          </button>
        )}
        <button type="button" class="focus-link" onClick={() => void takeAway(remove)}>
          Take it off the list
        </button>
      </div>
    </form>
  );
}
