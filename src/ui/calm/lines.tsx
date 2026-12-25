/** The quiet lines every design has. Each design gives them their place; what they say and do is the same everywhere. */

import type { ComponentChildren } from 'preact';

import type { Task } from '../../core/types.ts';
import { factsAsked, factsSaid, noteName } from '../format.ts';
import { PlanLink } from '../PlanLink.tsx';
import type { FocusSession } from '../session.ts';
import type { AskedView } from './keys.ts';
import { isOnlyALook } from './model.ts';
import type { CalmModel } from './model.ts';

interface TaskKeyProps {
  /** Each design has a class of its own for it. */
  class: string;
  task: Task;
  session: FocusSession;
}

/** A task's name, which opens the task: its note in Obsidian, and elsewhere what can be changed about it. */
export function TaskName({ class: name, task, session, children }: TaskKeyProps & { children: ComponentChildren }) {
  return (
    <button type="button" class={name} title={session.isInObsidian ? 'Open the note' : 'Edit this card'} onClick={() => session.openTask(task.id)}>
      {children}
    </button>
  );
}

/** The way back to the note a task was sent from, where a note can be opened. */
export function SourceLink({ class: name, task, session }: TaskKeyProps) {
  if (!task.source || !session.isInObsidian) return null;
  return (
    <button type="button" class={`focus-link ${name}`} onClick={() => session.openSource(task)}>
      From {noteName(task.source)}
    </button>
  );
}

/** What is known about the card, and one small question about the rest. All of it is one key, to the edit sheet. */
export function Facts({ model }: { model: CalmModel }) {
  const { session, card, state } = model;
  if (!card || state.phase !== 'card') return null;
  // A card that is only a look asks how bad it will feel, and that is enough to be asked.
  const asked = isOnlyALook(card) ? null : factsAsked(card.task, state.look.parts);
  const facts = [...factsSaid(card.task, state.look.parts), ...(asked ? [asked] : [])];
  if (facts.length === 0) return null;
  return (
    <button type="button" class="focus-facts" title="Edit this card" onClick={() => void session.openAbout('edit', card.task.id)}>
      {/* The dot goes with what is before it, so that a line never begins with one. */}
      {facts.map((fact, index) => (
        <span class={fact === asked ? 'focus-facts__asked' : undefined}>{index < facts.length - 1 ? `${fact} · ` : fact}</span>
      ))}
    </button>
  );
}

/** Where the person stopped the last time. It stays while the timer runs, because picking a task up again is when it is needed. */
export function LeftOff({ model: { card } }: { model: CalmModel }) {
  if (!card?.task.pickUp) return null;
  return <p class="focus-small focus-left-off">Where you left off: {card.task.pickUp}</p>;
}

/** What "it" is in "Did you get to it?", for under the title. The start of a long step is enough to know it again. */
export function AskedStep({ class: name, asked }: { class: string; asked: AskedView }) {
  if (asked.step === null) return null;
  return (
    <p class={name}>
      <span class="focus-start-of">{asked.step}</span>
    </p>
  );
}

/** The ways past a card that is not for now: it is done already, it can wait, or it gets a time of its own. */
export function WaysPast({ model }: { model: CalmModel }) {
  const { session, card } = model;
  if (!card) return null;
  return (
    <>
      <button type="button" class="focus-link" onClick={() => void session.alreadyDone()}>
        Already done
      </button>
      <button type="button" class="focus-link" onClick={() => void session.notToday()}>
        Not today
      </button>
      <PlanLink task={card.task} session={session} />
    </>
  );
}

/** Said when the time set aside for another task has come. It only offers: the card on screen is not wrong. */
export function PlannedNow({ model }: { model: CalmModel }) {
  const { session, state } = model;
  const task = state.look.parts.day ? session.plannedNow : null;
  if (!task) return null;
  return (
    <p class="focus-planned" role="status">
      <span class="focus-planned__what">Planned for now: {task.title}</span>
      <button type="button" class="focus-link" onClick={() => session.bringUp()}>
        Bring it up
      </button>
    </p>
  );
}

/** How long until the next fixed thing. Pressing it opens the Day, where the rest of the day stands. */
export function Anchor({ model, otherwise }: { model: CalmModel; otherwise?: string }) {
  const { session, state, anchor } = model;
  if (!state.look.parts.day) return anchor ? <p class="focus-anchor">{anchor}</p> : null;
  const words = anchor ?? otherwise;
  if (!words) return null;
  return (
    <button type="button" class="focus-anchor" onClick={() => session.setMode('day')}>
      {words}
    </button>
  );
}

/** The way to the Day in the designs that have no switch. */
export function DayLink({ model }: { model: CalmModel }) {
  const { session, state } = model;
  if (!state.look.parts.day) return null;
  return (
    <button type="button" class="focus-link" onClick={() => session.setMode('day')}>
      Day
    </button>
  );
}
