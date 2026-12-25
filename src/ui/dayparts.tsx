/** What the day's sheets and its form ask for in the same way: which day, how long, what time. */

import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

import { spanText } from '../core/anchor.ts';
import type { Day } from '../core/types.ts';
import { calendarDays, dayName, lengthChoices, lengthName } from './dayformat.ts';

/** How many days are offered before "Another day" brings the rest. */
const FIRST_DAYS = 4;

export function DayChoice({ chosen, today, onChoose }: { chosen: Day; today: Day; onChoose: (day: Day) => void }) {
  const days = calendarDays(today);
  const [showsAll, setShowsAll] = useState(days.indexOf(chosen) >= FIRST_DAYS);
  return (
    <div class="day-choice" role="group" aria-label="Day">
      <div class="day-choice__head">
        <span class="focus-legend">Day</span>
        {!showsAll && (
          <button type="button" class="focus-link" onClick={() => setShowsAll(true)}>
            Another day
          </button>
        )}
      </div>
      <div class="focus-choices" style={{ '--least': '76px' }}>
        {days.slice(0, showsAll ? days.length : FIRST_DAYS).map((day) => (
          <button key={day} type="button" class="focus-switch__side" aria-pressed={day === chosen} onClick={() => onChoose(day)}>
            {dayName(day, today)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LengthChoice({
  label = 'How long',
  chosen,
  onChoose,
}: {
  label?: string;
  chosen: number | null;
  onChoose: (minutes: number) => void;
}) {
  return (
    <div class="day-choice" role="group" aria-label={label}>
      <span class="focus-legend">{label}</span>
      <div class="focus-choices" style={{ '--least': '45px' }}>
        {lengthChoices(chosen).map((minutes) => (
          <button
            key={minutes}
            type="button"
            class="focus-switch__side"
            aria-label={spanText(minutes)}
            aria-pressed={minutes === chosen}
            onClick={() => onChoose(minutes)}
          >
            {lengthName(minutes)}
          </button>
        ))}
      </div>
    </div>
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
    <div class="day-choice">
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
