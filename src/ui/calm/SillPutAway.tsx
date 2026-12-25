import { daysBetween, shortDate } from '../../core/dates.ts';
import { isOpen } from '../../core/rank.ts';
import type { Day, Task } from '../../core/types.ts';
import type { CalmModel } from './model.ts';

/** How many put-away tasks the drawer lists. The rest stay as notes, out of sight, so it never reads as a backlog. */
const PUT_AWAY_SHOWN = 8;

/** Orders tasks that wait on someone after every return day. */
const WAITING_LAST = Number.MAX_SAFE_INTEGER;

interface ReturnGroup {
  label: string;
  tasks: Task[];
}

/**
 * Every open task that is not in today's run, under the day it comes back.
 * Each can be opened, and brought into today with one press, so nothing put
 * away is ever somewhere the person cannot reach. Drawn only while there is
 * at least one.
 */
export function SillPutAway({ model }: { model: CalmModel }) {
  const { state, session } = model;
  const inRun = new Set(state.run.map((card) => card.task.id));
  const tasks = state.tasks.filter((task) => isOpen(task) && !inRun.has(task.id));
  const groups = byReturnDay(tasks, state.today, PUT_AWAY_SHOWN);
  const hidden = Math.max(0, tasks.length - PUT_AWAY_SHOWN);

  return (
    <>
      {groups.map((group) => (
        <section class="sill__group">
          <h2 class="focus-legend">{group.label}</h2>
          <ul>
            {group.tasks.map((task) => (
              <li class="sill__away">
                <div class="sill__away-what">
                  <button type="button" class="sill__away-title" title="Open the note" onClick={() => session.openTask(task.id)}>
                    {task.title}
                  </button>
                  {task.waitingOn !== null && <span class="focus-small">From {task.waitingOn}</span>}
                </div>
                {task.waitingOn !== null ? (
                  // Waiting on someone, so it cannot be started yet. What can be said is that the thing has arrived.
                  <button type="button" class="focus-key" aria-label={`Got it: “${task.title}”`} onClick={() => void session.gotIt(task)}>
                    Got it
                  </button>
                ) : (
                  <button type="button" class="focus-key" aria-label={`Bring “${task.title}” to today`} onClick={() => void session.bringToday(task)}>
                    Bring to today
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {hidden > 0 && <p class="focus-small">And {hidden} more, kept as notes.</p>}
    </>
  );
}

/**
 * The first `limit` put-away tasks, grouped by when each comes back: those
 * that could be done any time first, then by return day, then those waiting on
 * someone. Within a group the tasks keep the order they were given in.
 */
function byReturnDay(tasks: readonly Task[], today: Day, limit: number): ReturnGroup[] {
  const rows = tasks
    .map((task) => ({ task, ...returnOf(task, today) }))
    .sort((a, b) => a.days - b.days)
    .slice(0, limit);

  const groups: ReturnGroup[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last?.label === row.label) last.tasks.push(row.task);
    else groups.push({ label: row.label, tasks: [row.task] });
  }
  return groups;
}

/** When a put-away task comes back: `days` from today, which orders the groups, and the heading it goes under. */
function returnOf(task: Task, today: Day): { days: number; label: string } {
  if (task.waitingOn !== null) return { days: WAITING_LAST, label: 'Waiting on someone' };

  const { reviewOn } = task;
  const days = reviewOn === null ? 0 : daysBetween(today, reviewOn);
  if (reviewOn === null || days <= 0) return { days: 0, label: 'Ready when you are' };
  return { days, label: days === 1 ? 'Back tomorrow' : `Back ${shortDate(reviewOn)}` };
}
