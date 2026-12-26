import { useRef, useState } from 'preact/hooks';

import { spanText } from '../core/anchor.ts';
import { isUntouchedDread } from '../core/rank.ts';
import { LOOK_ONLY_SECONDS } from '../core/run.ts';
import { MAX_RATING, cleanTimer, editTask } from '../core/tasks.ts';
import type { Task } from '../core/types.ts';
import { urgencyWords } from '../core/urgency.ts';
import { Choices, Group } from './choices.tsx';
import { LengthChoice } from './dayparts.tsx';
import { START_LENGTHS, TASK_LENGTHS, changedFields, comesBackRule, fieldsOf, rhythmsFor, showsOwnStep } from './editing.ts';
import { comesBackText, progressText } from './format.ts';
import { Section } from './lookcontrols.tsx';
import { MinutesChoice } from './MinutesChoice.tsx';
import { BottomSheet } from './parts.tsx';
import { PlanLink } from './PlanLink.tsx';
import { takeUnsaved, useSaving } from './saving.ts';
import type { FocusSession, TaskEdit } from './session.ts';

const RATINGS = Array.from({ length: MAX_RATING }, (_, place) => place + 1);

/**
 * Everything about a task that can be changed in one place. Nothing here has to be saved or can be lost: whatever
 * is changed is saved as it is typed, and when the sheet goes, by any way it can go.
 */
export function EditSheet({ task, session }: { task: Task; session: FocusSession }) {
  const { id } = task;
  const { look, today } = session.getState();
  const { parts } = look;
  // What is left blank goes back to this, and what the note says stands among the choices while one chooses.
  const opened = useRef(task).current;
  const [edit, setEdit] = useState<TaskEdit>(() => ({ ...fieldsOf(task), ...takeUnsaved<Partial<TaskEdit>>(`card ${id}`) }));
  const change = (part: Partial<TaskEdit>) => setEdit((now) => ({ ...now, ...part }));

  const wanted = editTask(opened, opened, edit);
  const { leave } = useSaving(session, {
    opened,
    held: wanted,
    // Under the name it has now, because another note can have the one it was opened with. `edit` says what was left blank.
    save: (from) => session.edit({ ...from, id }, edit, opened),
    tell: () => session.sayEdited(id),
    toKeep: (saved) => [`card ${id}`, changedFields(saved, fieldsOf(wanted))],
  });

  // Saved first, so that the note says what was typed when it comes back from the trash.
  const letGo = async () => {
    await leave();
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
          <LengthChoice
            label="About how long"
            lengths={TASK_LENGTHS}
            chosen={edit.minutes}
            onChoose={(minutes) => change({ minutes: minutes === edit.minutes ? null : minutes })}
            onType={(minutes) => change({ minutes })}
          />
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
              // Without it a year takes six digits, and where a date begins with the year, 20270131 would be no date at all.
              max="9999-12-31"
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

        <div>
          <Section title="Comes back" chosen={comesBackText(edit.comesBack)}>
            <Choices
              options={rhythmsFor(opened)}
              chosen={edit.comesBack}
              name={comesBackText}
              least={100}
              onChoose={(comesBack) => change({ comesBack })}
            />
            {edit.comesBack !== null && (
              <p class="focus-small" aria-live="polite">
                {comesBackRule(edit.due, task.lastDone, today)}
              </p>
            )}
          </Section>
          <StartLength task={task} timer={edit.timer} usual={session.startMinutes} onChange={(timer) => change({ timer })} />
        </div>

        <Links task={task} session={session} onLeave={leave} />
        <p class="focus-edit__let-go">
          <button type="button" class="focus-link" onClick={() => void letGo()}>
            Let it go
          </button>
          <span class="focus-small">Goes to the trash. No harm done.</span>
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

interface StartLengthProps {
  task: Task;
  /** The length that is chosen for this task alone, in minutes; null for as long as usual. */
  timer: number | null;
  usual: number;
  onChange: (timer: number | null) => void;
}

/** How long Start runs on this task. "As usual" follows the usual length, also when that is changed later. */
function StartLength({ task, timer, usual, onChange }: StartLengthProps) {
  const title = 'Start runs for';
  const asUsual = `As usual (${spanText(usual)})`;
  const others = START_LENGTHS.filter((minutes) => minutes !== usual);
  const isLookShorter = isUntouchedDread(task) && (timer ?? usual) * 60 > LOOK_ONLY_SECONDS;
  return (
    <Section title={title} chosen={timer === null ? asUsual : spanText(timer)}>
      <div class="focus-field" role="group" aria-label={title}>
        <Choices options={[null]} chosen={timer} name={() => asUsual} onChoose={onChange} />
        <MinutesChoice options={others} chosen={timer} clean={cleanTimer} onChoose={onChange} onType={onChange} />
      </div>
      {isLookShorter && <p class="focus-small">At first it is only a look, for two minutes.</p>}
    </Section>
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
      {session.isInObsidian && (
        <button type="button" class="focus-link" onClick={openNote}>
          Open the note
        </button>
      )}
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
