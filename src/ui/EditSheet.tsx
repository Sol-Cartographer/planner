import { useState } from 'preact/hooks';

import type { Task } from '../core/types.ts';
import { BottomSheet } from './parts.tsx';
import type { TaskEdit } from './session.ts';

/**
 * Fixes a card in place: its title and first step, and under them the due
 * date and estimate. A wrong or daunting first step should be easier to
 * change than the card is to abandon.
 */
export function EditSheet({
  task,
  onSave,
  onClose,
}: {
  task: Task;
  onSave: (shown: Task, changes: TaskEdit) => void;
  onClose: () => void;
}) {
  // The task as the sheet opened with it. Its note can change meanwhile, and only what differs from this is saved.
  const [shown] = useState(task);
  const [title, setTitle] = useState(shown.title);
  const [step, setStep] = useState(shown.step);
  const [due, setDue] = useState(shown.due ?? '');
  const [minutes, setMinutes] = useState(String(shown.minutes ?? ''));

  const submit = (event: Event) => {
    event.preventDefault();
    onSave(shown, { title, step, due, minutes: minutes === '' ? null : Number(minutes), urgency: shown.urgency });
  };

  return (
    <BottomSheet title="Edit this card" onClose={onClose}>
      <form class="focus-edit" onSubmit={submit}>
        <label class="focus-legend" for="focus-edit-title">
          What it is
        </label>
        <input id="focus-edit-title" class="focus-input" type="text" value={title} autocomplete="off" onInput={(event) => setTitle(event.currentTarget.value)} />

        <label class="focus-legend" for="focus-edit-step">
          First tiny step
        </label>
        <input id="focus-edit-step" class="focus-input" type="text" value={step} autocomplete="off" onInput={(event) => setStep(event.currentTarget.value)} />

        <div class="focus-edit__row">
          <div>
            <label class="focus-legend" for="focus-edit-due">
              Due (optional)
            </label>
            <input id="focus-edit-due" class="focus-input" type="date" value={due} onInput={(event) => setDue(event.currentTarget.value)} />
          </div>
          <div>
            <label class="focus-legend" for="focus-edit-minutes">
              Minutes it takes
            </label>
            <input
              id="focus-edit-minutes"
              class="focus-input"
              type="number"
              min="5"
              max="480"
              step="5"
              value={minutes}
              onInput={(event) => setMinutes(event.currentTarget.value)}
            />
          </div>
        </div>

        <button type="submit" class="focus-key focus-key--accent">
          Save
        </button>
      </form>
    </BottomSheet>
  );
}
