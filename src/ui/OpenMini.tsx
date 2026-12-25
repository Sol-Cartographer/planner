import { useLayoutEffect, useRef } from 'preact/hooks';

/** A mini task that is open to be changed: its words in a field, and what else can be done to it. */
export function OpenMini({
  typed,
  place,
  isLast,
  onType,
  onMove,
  onRemove,
  onClose,
}: {
  typed: string;
  place: number;
  isLast: boolean;
  onType: (typed: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);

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
        <button type="button" class="focus-link" onClick={onRemove}>
          Take it off the list
        </button>
      </div>
    </form>
  );
}
