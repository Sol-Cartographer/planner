import { isOpen } from '../../core/rank.ts';
import { ShowMore, useShown } from '../lists.tsx';
import { byReturnDay } from '../returning.ts';
import type { CalmModel } from './model.ts';

/**
 * Every open task that is not in today's run, under the day it comes back.
 * Each can be opened, and brought into today with one press, so nothing put
 * away is ever somewhere the person cannot reach. Drawn only while there is
 * at least one.
 */
export function SillPutAway({ model }: { model: CalmModel }) {
  const { state, session } = model;
  const { shown, showMore } = useShown();
  const inRun = new Set(state.run.map((card) => card.task.id));
  const tasks = state.tasks.filter((task) => isOpen(task) && !inRun.has(task.id));
  const groups = byReturnDay(tasks, state.today, { anyDay: 'Ready when you are', anyDayFirst: true, back: 'Back' }, shown);

  return (
    <>
      {groups.map((group) => (
        <section class="sill__group">
          <h2 class="focus-legend">{group.heading}</h2>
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
      {tasks.length > shown && <ShowMore onPress={showMore} />}
    </>
  );
}
