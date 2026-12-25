import type { Task } from '../core/types.ts';
import { plannedText } from './format.ts';
import type { FocusSession } from './session.ts';

/** The way to give a task a time of its own, or to the time it has. */
export function PlanLink({ task, session, onLeave }: { task: Task; session: FocusSession; onLeave?: () => void }) {
  const { look, today } = session.getState();
  // Time set aside for something that waits on someone would not show anywhere.
  if (!look.parts.day || task.waitingOn !== null) return null;
  const block = session.day.nextBlock(task.id);
  const open = () => {
    onLeave?.();
    if (block) session.day.openBlock(block);
    else void session.openAbout('plan', task.id);
  };
  return (
    <button type="button" class="focus-link" onClick={open}>
      {block ? plannedText(block, today) : 'Plan it'}
    </button>
  );
}
