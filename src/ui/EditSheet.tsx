import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';

import { spanText } from '../core/anchor.ts';
import { MAX_RATING, editTask } from '../core/tasks.ts';
import type { Task } from '../core/types.ts';
import { urgencyWords } from '../core/urgency.ts';
import { Choices, Group } from './choices.tsx';
import { changedFields, fieldsOf, lengthsFor, showsOwnStep } from './editing.ts';
import { progressText } from './format.ts';
import { BottomSheet } from './parts.tsx';
import { PlanLink } from './PlanLink.tsx';
import { useSaving } from './saving.ts';
import type { FocusSession, TaskEdit } from './session.ts';

const RATINGS = Array.from({ length: MAX_RATING }, (_, place) => place + 1);

/** Changes that could not be saved, by task. The next time its sheet is open they are in it again. */
const unsaved = new Map<string, Partial<TaskEdit>>();

/**
 * Everything about a task that can be changed in one place. Nothing here has to be saved or can be lost: whatever
 * is changed is saved as it is typed, and when the sheet goes, by any way it can go.
 */
export function EditSheet({ task, session }: { task: Task; session: FocusSession }) {
  const { id } = task;
  const { parts } = session.getState().look;
  // What is left blank goes back to this, and the lengths to choose from stay the same while one chooses.
  const opened = useRef(task).current;
  const [edit, setEdit] = useState<TaskEdit>(() => ({ ...fieldsOf(task), ...unsaved.get(id) }));
  const change = (part: Partial<TaskEdit>) => setEdit((now) => ({ ...now, ...part }));

  // Stands before the last saving below, which then keeps what it could not save for the next time.
  useLayoutEffect(() => () => void unsaved.delete(id), [id]);
  const wanted = useMemo(() => editTask(opened, opened, edit), [edit]);
  const { saveNow } = useSaving(session, opened, wanted, async (from, to, isTyping) => {
    // Under the name it has now, because another note can have the one it was opened with.
    const isSaved = await session.edit({ ...from, id }, fieldsOf(to), isTyping);
    if (!isSaved && !isTyping) unsaved.set(id, changedFields(from, fieldsOf(to)));
    return isSaved;
  });

  // Saved first, so that the note says what was typed when it comes back from the trash.
  const letGo = async () => {
    await saveNow();
    await session.letGo(id);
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
          <Group label="How urgent">
            <Choices
              options={RATINGS}
              chosen={edit.urgency}
              name={String}
              onChoose={(urgency) => change({ urgency: urgency === edit.urgency ? null : urgency })}
            />
            <p class="focus-small" aria-live="polite">
              {edit.urgency === null ? 'Only if it helps.' : urgencyWords(edit.urgency)}
            </p>
          </Group>
        )}
        {parts.length && (
          <Group label="About how long">
            <Choices
              options={lengthsFor(opened)}
              chosen={edit.minutes}
              name={spanText}
              onChoose={(minutes) => change({ minutes: minutes === edit.minutes ? null : minutes })}
            />
          </Group>
        )}

        <div class="focus-field">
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

        <Links task={task} session={session} onLeave={() => void saveNow()} />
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
    <div class="focus-field">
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
