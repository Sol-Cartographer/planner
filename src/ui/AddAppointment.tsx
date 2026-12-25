import { useState } from 'preact/hooks';

import { whenWords } from '../core/dates.ts';
import type { Day } from '../core/types.ts';
import { LengthChoice, TimeField } from './dayparts.tsx';
import type { FocusSession } from './session.ts';

/** Puts something with a time on a day: what it is, when, and how long if they like. */
export function AddAppointment({ day, today, session }: { day: Day; today: Day; session: FocusSession }) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [minutes, setMinutes] = useState<number | null>(null);
  // Said beside the key, because a time that has gone by lands out of sight, among what was earlier today.
  const [added, setAdded] = useState('');

  const add = async (event: Event) => {
    event.preventDefault();
    if (!(await session.day.addAppointment({ day, time, title, minutes }))) return;
    setAdded(`Added: ${title.trim()}, ${time}`);
    setTitle('');
    setTime('');
    setMinutes(null);
  };

  return (
    <form class="day__add" onSubmit={(event) => void add(event)}>
      <label class="day__add-title" for="focus-day-title">
        Add something with a time
      </label>
      <input
        id="focus-day-title"
        class="focus-input"
        type="text"
        placeholder="What it is"
        autocomplete="off"
        required
        value={title}
        onInput={(event) => {
          setTitle(event.currentTarget.value);
          setAdded('');
        }}
      />
      <TimeField id="focus-day-time" label={`When ${whenWords(day, today)}`} time={time} required onChange={setTime} />
      <LengthChoice
        label="How long, if you like"
        chosen={minutes}
        onChoose={(chosen) => setMinutes(chosen === minutes ? null : chosen)}
        onType={setMinutes}
      />
      <button type="submit" class="focus-key">
        Add it
      </button>
      <p class="focus-small" role="status">
        {added}
      </p>
    </form>
  );
}
