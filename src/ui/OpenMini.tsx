import { useLayoutEffect, useRef } from 'preact/hooks';

import { wordsTyped } from '../core/minitasks.ts';
import { useSaving } from './saving.ts';
import type { FocusSession } from './session.ts';

interface OpenMiniProps {
  session: FocusSession;
  /** The words it had when it was opened. Left blank, it has them again. */
  opened: string;
  typed: string;
  /** Where it is in the list. */
  place: number;
  isLast: boolean;
  onType: (typed: string) => void;
  onSave: (from: string, to: string, isTyping: boolean) => Promise<boolean>;
  onMove: (by: -1 | 1) => void;
  onRemove: () => Promise<void>;
  onClose: () => void;
}

/** A mini task that is open to be changed: its words in a field, and what else can be done to it. */
export function OpenMini({ session, opened, typed, place, isLast, onType, onSave, onMove, onRemove, onClose }: OpenMiniProps) {
  const field = useRef<HTMLInputElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);
  const { takeAway } = useSaving(session, opened, wordsTyped(typed, opened), onSave);

  // A line that moves loses the keyboard. It comes back to the key that was pressed, or at the end of the list to the words.
  useLayoutEffect(() => (pressed.current?.isConnected ? pressed.current : field.current)?.focus(), [place]);

  const move = (by: -1 | 1) => (event: { currentTarget: HTMLButtonElement }) => {
    pressed.current = event.currentTarget;
    onMove(by);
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
        value={typed}
        aria-label="Its words"
        autocomplete="off"
        onInput={(event) => onType(event.currentTarget.value)}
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
        <button type="button" class="focus-link" onClick={() => void takeAway(onRemove)}>
          Take it off the list
        </button>
      </div>
    </form>
  );
}
