/** Choosing one of a few things by its key, the same way in every sheet and on the Day. */

import type { ComponentChildren } from 'preact';

/** What is to be chosen, over the keys for it. `aside` stands at the far end of its line. */
export function Group({ label, aside, children }: { label: string; aside?: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="focus-field" role="group" aria-label={label}>
      <div class="focus-field__head">
        <span class="focus-legend">{label}</span>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** Keys of which one at most is chosen. A press on the chosen one is passed on too, for a choice that can be taken back. */
export function Choices<Option extends string | number | null>({
  options,
  chosen,
  name,
  said,
  least,
  onChoose,
}: {
  options: readonly Option[];
  chosen: Option | null;
  name: (option: Option) => string;
  /** What a screen reader says, where the name on the key is cut short. */
  said?: (option: Option) => string;
  /** The least width of a key in pixels, for as many to a row as there is room for. Without it they stand in two rows, or one. */
  least?: number;
  onChoose: (option: Option) => void;
}) {
  const fills = least !== undefined;
  return (
    <div
      class={`focus-choices ${fills ? 'focus-choices--fill' : ''}`}
      style={fills ? { '--least': `${least}px` } : { '--columns': Math.ceil(options.length / 2) }}
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          class="focus-switch__side"
          aria-label={said?.(option)}
          aria-pressed={option === chosen}
          onClick={() => onChoose(option)}
        >
          {name(option)}
        </button>
      ))}
    </div>
  );
}
