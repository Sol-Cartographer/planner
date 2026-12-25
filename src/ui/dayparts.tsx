/** What the day's sheets and its form ask for in the same way: which day, how long, what time. */

import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

import { cleanMinutes } from '../core/tasks.ts';
import type { Day } from '../core/types.ts';
import { Choices, Group } from './choices.tsx';
import { calendarDays, dayName } from './dayformat.ts';
import { MinutesChoice } from './MinutesChoice.tsx';

/** How many days are offered before "Another day" brings the rest. */
const FIRST_DAYS = 4;

/** The lengths offered for what has a time, in minutes. */
const DAY_LENGTHS = [15, 30, 45, 60, 90];

export function DayChoice({ chosen, today, onChoose }: { chosen: Day; today: Day; onChoose: (day: Day) => void }) {
  const days = calendarDays(today);
  const [showsAll, setShowsAll] = useState(days.indexOf(chosen) >= FIRST_DAYS);
  const anotherDay = (
    <button type="button" class="focus-link" onClick={() => setShowsAll(true)}>
      Another day
    </button>
  );
  return (
    <Group label="Day" aside={!showsAll && anotherDay}>
      <Choices
        options={showsAll ? days : days.slice(0, FIRST_DAYS)}
        chosen={chosen}
        name={(day) => dayName(day, today)}
        least={76}
        onChoose={onChoose}
      />
    </Group>
  );
}

export function LengthChoice({
  label = 'How long',
  lengths = DAY_LENGTHS,
  chosen,
  onChoose,
  onType,
}: {
  label?: string;
  lengths?: readonly number[];
  chosen: number | null;
  onChoose: (minutes: number) => void;
  onType: (minutes: number | null) => void;
}) {
  return (
    <Group label={label}>
      <MinutesChoice options={lengths} chosen={chosen} clean={cleanMinutes} onChoose={onChoose} onType={onType} />
    </Group>
  );
}

export function TimeField({
  id,
  label,
  time,
  required = false,
  children,
  onChange,
}: {
  id: string;
  label: string;
  time: string;
  required?: boolean;
  /** What stands beside the field, such as the key that takes the time. */
  children?: ComponentChildren;
  onChange: (time: string) => void;
}) {
  return (
    <div class="focus-field">
      <label class="focus-legend" for={id}>
        {label}
      </label>
      <div class="day-time">
        <input id={id} class="focus-input" type="time" required={required} value={time} onInput={(event) => onChange(event.currentTarget.value)} />
        {children}
      </div>
    </div>
  );
}
