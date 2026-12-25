/**
 * The tick box of a mini task. The words beside it are its name, but only the box is pressed: a thumb
 * that lands on the words must not tick anything.
 */
export function Tick({ words, done, onTick }: { words: string; done: boolean; onTick: () => void }) {
  return (
    <span class="focus-tick">
      <input
        type="checkbox"
        class="focus-tick__input"
        aria-label={words}
        checked={done}
        onChange={(event) => {
          // The browser flips the box by itself. It shows what the list says, also when a press is not taken.
          event.currentTarget.checked = done;
          onTick();
        }}
      />
      <span class="focus-tick__box" aria-hidden="true" />
    </span>
  );
}
