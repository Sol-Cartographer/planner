import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import { spanText } from '../core/anchor.ts';
import { MAX_RATING, editTask } from '../core/tasks.ts';
import type { Task } from '../core/types.ts';
import { urgencyWords } from '../core/urgency.ts';
import { changedFields, fieldsOf, lengthsFor, showsOwnStep } from './editing.ts';
import { progressText } from './format.ts';
import { useOnLeaving } from './leaving.ts';
import { BottomSheet } from './parts.tsx';
import { PlanLink } from './PlanLink.tsx';
import type { FocusSession, TaskEdit } from './session.ts';

const RATINGS = Array.from({ length: MAX_RATING }, (_, place) => place + 1);

/** Changes that could not be saved when the sheet closed, by task. The next time it is open they are in it again. */
const unsaved = new Map<string, Partial<TaskEdit>>();

/**
 * Everything about a task that can be changed in one place. Nothing here has to be saved or can be
 * lost: whatever was changed is saved when the sheet goes, by any way it can go.
 */
export function EditSheet({ task, session }: { task: Task; session: FocusSession }) {
  const { id } = task;
  const { parts } = session.getState().look;
  // Its note can change while the sheet is open, and only what differs from the task as it was shown is saved.
  const shown = useRef(task);
  const isLetGo = useRef(false);
  const [edit, setEdit] = useState<TaskEdit>(() => ({ ...fieldsOf(task), ...unsaved.get(id) }));
  const change = (part: Partial<TaskEdit>) => setEdit((now) => ({ ...now, ...part }));
  useLayoutEffect(() => void unsaved.delete(id), []);

  const save = () => {
    if (isLetGo.current) return;
    const before = shown.current;
    // From here on this is what was shown, so that saving again on the way out saves nothing twice.
    shown.current = editTask(before, before, edit);
    void session.edit(before, edit).then((isSaved) => {
      if (!isSaved) unsaved.set(id, changedFields(before, edit));
    });
  };
  useOnLeaving(save);

  const letGo = async () => {
    isLetGo.current = true;
    await session.letGo(id);
    // Only when the note could not be moved is the sheet still here, and then what is in it counts again.
    isLetGo.current = false;
  };

  return (
    <BottomSheet title="Edit this card" hasDone onClose={() => session.closeSheet()}>
      <form
        class="focus-edit"
        onSubmit={(event) => {
          event.preventDefault();
          session.closeSheet();
        }}
      >
        <TextField id="focus-edit-title" label="What it is" value={edit.title} onChange={(title) => change({ title })} />
        {showsOwnStep(task) && (
          <TextField id="focus-edit-step" label="First tiny step" value={edit.step} onChange={(step) => change({ step })} />
        )}

        {parts.urgency && (
          <Choices label="How urgent" options={RATINGS} chosen={edit.urgency} onChoose={(urgency) => change({ urgency })}>
            <p class="focus-small" aria-live="polite">
              {edit.urgency === null ? 'Only if it helps.' : urgencyWords(edit.urgency)}
            </p>
          </Choices>
        )}
        {parts.length && (
          <Choices
            label="About how long"
            options={lengthsFor(task)}
            name={spanText}
            chosen={edit.minutes}
            onChoose={(minutes) => change({ minutes })}
          />
        )}

        <div class="focus-edit__field">
          <label class="focus-legend" for="focus-edit-due">
            Due
          </label>
          <div class="focus-edit__due">
            <input
              id="focus-edit-due"
              class="focus-input"
              type="date"
              value={edit.due}
              onInput={(event) => change({ due: event.currentTarget.value })}
            />
            {edit.due !== '' && (
              <button type="button" class="focus-link" onClick={() => change({ due: '' })}>
                No date
              </button>
            )}
          </div>
        </div>

        <Links task={task} session={session} onLeave={save} />
        <p class="focus-edit__let-go">
          <button type="button" class="focus-link" onClick={() => void letGo()}>
            Let it go
          </button>
          <span class="focus-small">Puts its note in the trash. No harm done.</span>
        </p>

        <div class="focus-edit__foot">
          <button type="submit" class="focus-key focus-key--accent">
            Done
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

/** Where one can go from here. What was changed is saved first, so that the next sheet knows of it. */
function Links({ task, session, onLeave }: { task: Task; session: FocusSession; onLeave: () => void }) {
  const openMinis = () => {
    onLeave();
    void session.openAbout('minis', task.id);
  };
  const openNote = () => {
    session.closeSheet();
    session.openTask(task.id);
  };
  return (
    <div class="focus-edit__links">
      {session.getState().look.parts.minis && (
        <button type="button" class="focus-link" onClick={openMinis}>
          {progressText(task) ?? 'Break it up'}
        </button>
      )}
      <PlanLink task={task} session={session} onLeave={onLeave} />
      <button type="button" class="focus-link" onClick={openNote}>
        Open the note
      </button>
    </div>
  );
}

function TextField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div class="focus-edit__field">
      <label class="focus-legend" for={id}>
        {label}
      </label>
      <input
        id={id}
        class="focus-input"
        type="text"
        value={value}
        autocomplete="off"
        onInput={(event) => onChange(event.currentTarget.value)}
      />
    </div>
  );
}

/** Keys of which one at most is chosen. Pressing that one again takes the choice back. */
function Choices({
  label,
  options,
  name = String,
  chosen,
  onChoose,
  children,
}: {
  label: string;
  options: readonly number[];
  name?: (option: number) => string;
  chosen: number | null;
  onChoose: (option: number | null) => void;
  children?: ComponentChildren;
}) {
  return (
    <div class="focus-edit__field" role="group" aria-label={label}>
      <span class="focus-legend">{label}</span>
      <div class="focus-choices" style={{ '--columns': Math.ceil(options.length / 2) }}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            class="focus-switch__side"
            aria-pressed={option === chosen}
            onClick={() => onChoose(option === chosen ? null : option)}
          >
            {name(option)}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
