import type { ComponentChildren } from 'preact';

import { isOpen } from '../../core/rank.ts';
import { factsSaid } from '../format.ts';
import { onTheClock } from '../ontheclock.ts';
import { PUT_AWAY_SHOWN, byReturnDay } from '../returning.ts';
import type { CalmModel } from './model.ts';

/** Two folded sections: today, and what is put away. */
export function BraceLists({ model }: { model: CalmModel }) {
  return (
    <>
      <Today model={model} />
      <PutAway model={model} />
    </>
  );
}

/** A section that is folded away until asked for. It is always there, even with nothing in it. */
function Fold({ title, count, children }: { title: string; count: number; children: ComponentChildren }) {
  return (
    <details class="brace__fold">
      <summary>
        <span>{title}</span>
        <span class="brace__count">{count}</span>
      </summary>
      <div class="brace__fold-body">{children}</div>
    </details>
  );
}

/** Today's run with what is known about each task, then what has a time. The Day is where that is changed. */
function Today({ model }: { model: CalmModel }) {
  const { state, session } = model;
  const clock = onTheClock(session);

  return (
    <Fold title="Today" count={state.run.length}>
      {state.run.length === 0 ? (
        <p class="brace__note">Nothing is in today’s run.</p>
      ) : (
        <ul>
          {state.run.map((entry, index) => (
            <li>
              {index > state.position ? (
                // Jumping to another card drops a running timer or an unanswered win, so it waits until this card is at rest.
                <button type="button" class="brace__row" disabled={state.phase !== 'card'} onClick={() => session.show(index)}>
                  <span>{entry.task.title}</span>
                  <span class="brace__detail">{factsSaid(entry.task, state.look.parts).join(' · ')}</span>
                </button>
              ) : (
                <div class="brace__row" aria-current={index === state.position}>
                  <span>{entry.task.title}</span>
                  <span class="brace__detail">
                    {index < state.position ? 'Done for today' : ['Now', ...factsSaid(entry.task, state.look.parts)].join(' · ')}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {clock.length > 0 && (
        <ul>
          {clock.map(({ time, title, kind }) => (
            <li class="brace__line">
              <span class="brace__time">{time}</span>
              <span class="brace__what">{title}</span>
              <span class="brace__detail">{kind}</span>
            </li>
          ))}
        </ul>
      )}

      {state.look.parts.day && (
        <button type="button" class="focus-link brace__whole-day" onClick={() => session.setMode('day')}>
          See the whole day
        </button>
      )}
    </Fold>
  );
}

/**
 * Every open task that is not in today's run, grouped by the day it comes
 * back, so a task is never somewhere it cannot be found. Tasks waiting on
 * someone else are left out: they cannot be started, so they cannot be brought
 * into today.
 */
function PutAway({ model }: { model: CalmModel }) {
  const { state, session } = model;
  const inRun = new Set(state.run.map((entry) => entry.task.id));
  const tasks = state.tasks.filter((task) => isOpen(task) && task.waitingOn === null && !inRun.has(task.id));
  const groups = byReturnDay(tasks, state.today, { anyDay: 'Any day', anyDayFirst: false, back: 'Back on' });
  const hidden = tasks.length - PUT_AWAY_SHOWN;

  return (
    <Fold title="Put away" count={tasks.length}>
      {tasks.length === 0 && <p class="brace__note">Nothing is put away.</p>}

      {groups.map((group) => (
        <div>
          <h3 class="brace__label">{group.heading}</h3>
          <ul>
            {group.tasks.map((task) => (
              <li class="brace__line">
                <button type="button" class="brace__open" title="Open the note" onClick={() => session.openTask(task.id)}>
                  {task.title}
                </button>
                <button type="button" class="focus-key" onClick={() => void session.bringToday(task)}>
                  Bring into today
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {hidden > 0 && <p class="brace__note">And {hidden} more, kept as notes.</p>}
    </Fold>
  );
}
