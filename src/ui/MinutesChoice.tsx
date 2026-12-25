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
  /** Brings a number into the range that is allowed here. */
  clean: (minutes: number) => number | null;
  onChoose: (minutes: number) => void;
  /** Null once the field is emptied. */
  onType: (minutes: number | null) => void;
}) {
  // It stands as it was typed until the field is left, or 15 would go to its key on the way to 150.
  const [typed, setTyped] = useState<string | null>(null);
  // Something else can be chosen since: an iPhone leaves the keyboard in the field when a key is pressed or a form is sent.
  const isAsTyped = typed === '' || (typed !== null && clean(Number(typed)) === chosen);
  const other = chosen === null || options.includes(chosen) ? '' : String(chosen);

  const type = (field: HTMLInputElement) => {
    const digits = field.value.replace(/\D/g, '');
    if (field.value !== digits) field.value = digits;
    setTyped(digits);
    onType(digits === '' ? null : clean(Number(digits)));
  };

  return (
    <div class="focus-minutes">
      <Choices options={options} chosen={chosen} name={lengthName} said={spanText} onChoose={onChoose} />
      <label class="focus-input focus-minutes__other">
        <input
          type="text"
          inputMode="numeric"
          maxLength={3}
          autocomplete="off"
          aria-label="Another number of minutes"
          value={isAsTyped ? typed : other}
          onInput={(event) => type(event.currentTarget)}
          onBlur={() => setTyped(null)}
        />
        <span aria-hidden="true">min</span>
      </label>
    </div>
  );
}
