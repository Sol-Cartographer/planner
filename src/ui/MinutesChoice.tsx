import { useState } from 'preact/hooks';

import { spanText } from '../core/anchor.ts';
import { Choices } from './choices.tsx';
import { lengthName } from './dayformat.ts';

/** A number of minutes: one of a few by its key, or any other in the field beside the keys. */
export function MinutesChoice({
  options,
  chosen,
  clean,
  onChoose,
  onType,
}: {
  options: readonly number[];
  chosen: number | null;
  /** Brings a number into the range that is allowed here. Null for one that is no length. */
  clean: (minutes: number) => number | null;
  onChoose: (minutes: number) => void;
  /** Null once the field is emptied, or says 0. */
  onType: (minutes: number | null) => void;
}) {
  // It stands as it was typed until the field is left, or 15 would go to its key on the way to 150. An iPhone leaves the
  // keyboard there when a key is pressed or a form is sent, so it also gives way to whatever is chosen since.
  const [typed, setTyped] = useState<string | null>(null);
  // An empty field reads as 0.
  const lengthOf = (digits: string) => clean(Number(digits));
  const isAsTyped = typed !== null && (lengthOf(typed) ?? chosen) === chosen;
  const other = chosen === null || options.includes(chosen) ? '' : String(chosen);
  const shown = isAsTyped ? typed : other;

  const type = (field: HTMLInputElement) => {
    const digits = field.value.replace(/\D/g, '');
    if (field.value !== digits) field.value = digits;
    // Whoever hit a letter in the empty field has not taken back what is on a key.
    if (digits === shown) return;
    setTyped(digits);
    onType(lengthOf(digits));
  };
  const choose = (minutes: number) => {
    setTyped(null);
    onChoose(minutes);
  };

  return (
    <div class="focus-minutes">
      <Choices options={options} chosen={chosen} name={lengthName} said={spanText} onChoose={choose} />
      <label class="focus-input focus-minutes__other">
        <input
          type="text"
          inputMode="numeric"
          maxLength={3}
          autocomplete="off"
          aria-label="Another number of minutes"
          value={shown}
          onInput={(event) => type(event.currentTarget)}
          onBlur={() => setTyped(null)}
        />
        <span aria-hidden="true">min</span>
      </label>
    </div>
  );
}
