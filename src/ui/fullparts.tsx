/** What every module of Full is made of: its frame, and a task's name. */

import type { ComponentChildren } from 'preact';

import { isOpen } from '../core/rank.ts';
import type { Task } from '../core/types.ts';
import type { FocusSession } from './session.ts';

/** How many rows a list shows before it would start to feel like a backlog. */
export const LIST_LIMIT = 4;

export function Module({
  title,
  note,
  glass = false,
  id,
  children,
}: {
  title: string;
  note?: string;
  glass?: boolean;
  /** For one that a key elsewhere leads to. Its heading takes the keyboard then. */
  id?: string;
  children: ComponentChildren;
}) {
  return (
    <section id={id} class={`full__module ${glass ? 'focus-glass' : 'focus-well'}`}>
      <div class="full__head">
        <h2 class="full__title" tabIndex={id ? -1 : undefined}>
          {title}
        </h2>
        {note && <p class="focus-small">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** A task's name in any of the lists. Pressing it opens what can be changed about the task, unless it is finished. */
export function Title({ task, session, children }: { task: Task; session: FocusSession; children?: ComponentChildren }) {
  if (!isOpen(task)) return <span class="full__strong">{task.title}</span>;
  return (
    <button type="button" class="full__open" title="Edit this card" onClick={() => void session.openAbout('edit', task.id)}>
      <span class="full__strong">{task.title}</span>
      {children && <span class="focus-small">{children}</span>}
    </button>
  );
}
