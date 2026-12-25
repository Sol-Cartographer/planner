import { shortDate } from '../core/dates.ts';
import { isOpen } from '../core/rank.ts';
import { upcoming } from '../core/startby.ts';
import type { Task } from '../core/types.ts';
import { factsSaid } from './format.ts';
import { LIST_LIMIT, Module, Title } from './fullparts.tsx';
import type { FocusSession, SessionState } from './session.ts';

/** How many put-away tasks to list; the rest stay as notes, out of sight. */
const PUT_AWAY_LIMIT = 8;

/** What is not on today's cards, and where each of it stands. */
export function FullLists({ state, session }: { state: SessionState; session: FocusSession }) {
  return (
    <div class="full__lists">
      <StartByModule state={state} session={session} />
      <WaitingModule state={state} session={session} />
      <TrayModule state={state} session={session} />
      <PutAwayModule state={state} session={session} />
    </div>
  );
}

function StartByModule({ state, session }: { state: SessionState; session: FocusSession }) {
  const rows = upcoming(state.tasks, state.today, LIST_LIMIT);
  return (
    <Module title="Start by" note="Worked back from the due date and how long it takes.">
      {rows.length === 0 ? (
        <p class="focus-small">Nothing has a due date yet. Press the pencil on a card to give it one.</p>
      ) : (
        <ul class="full__list">
          {rows.map((row) => (
            <li class="full__line">
              <Title task={row.task} session={session}>
                {factsSaid(row.task, state.look.parts).join(' · ')}
              </Title>
              <span class="full__chip" data-late={row.late}>
                {row.late ? 'Now' : shortDate(row.startBy)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Module>
  );
}

/** Tasks that cannot move until someone else does. Drawn only when there are some. */
function WaitingModule({ state, session }: { state: SessionState; session: FocusSession }) {
  const waiting = state.tasks.filter((task) => isOpen(task) && task.waitingOn !== null);
  if (waiting.length === 0) return null;

  return (
    <Module title="Waiting on others" note="These cannot be started until what you need arrives.">
      <ul class="full__list">
        {waiting.map((task) => (
          <li class="full__line">
            <Title task={task} session={session}>
              From {task.waitingOn}
            </Title>
            <button type="button" class="focus-key" onClick={() => void session.gotIt(task)}>
              Got it
            </button>
          </li>
        ))}
      </ul>
    </Module>
  );
}

/**
 * Every open task that is not in today's run. Calm mode never shows these; here they can be
 * seen and pulled into today, so a task is never somewhere the user cannot find it.
 */
function PutAwayModule({ state, session }: { state: SessionState; session: FocusSession }) {
  const inRun = new Set(state.run.map((card) => card.task.id));
  const tasks = state.tasks.filter((task) => isOpen(task) && task.waitingOn === null && !inRun.has(task.id));
  if (tasks.length === 0) return null;
  const shown = tasks.slice(0, PUT_AWAY_LIMIT);

  return (
    <Module title="Put away" note="Not in today's run. Each waits its turn.">
      <ul class="full__list">
        {shown.map((task) => (
          <li class="full__line">
            <Title task={task} session={session}>
              {putAwayNote(task, state)}
            </Title>
            <button type="button" class="focus-key" onClick={() => void session.bringToday(task)}>
              Today
            </button>
          </li>
        ))}
      </ul>
      {tasks.length > shown.length && (
        <p class="focus-small">And {tasks.length - shown.length} more, as notes in the Focus folder.</p>
      )}
    </Module>
  );
}

/** When a put-away task comes back, or what is known about it when it could be any day. */
function putAwayNote(task: Task, { today, look }: SessionState): string {
  if (task.reviewOn !== null && task.reviewOn > today) return `Back on ${shortDate(task.reviewOn)}`;
  return factsSaid(task, look.parts).join(' · ');
}

/** Lines that were added to the tray's note from outside, by a Shortcut or by hand. Drawn only when there are some. */
function TrayModule({ state, session }: { state: SessionState; session: FocusSession }) {
  if (state.tray.length === 0) return null;
  const sorting = session.assisted ? 'Sorting gives each a first step and an estimate.' : 'Sorting makes each one a task as written.';
  return (
    <Module title="The tray" note={`Added from outside Focus, by a Shortcut or by hand. ${sorting}`}>
      <ul class="full__tray">
        {state.tray.map((thought) => (
          <li class="full__thought">
            <span>{thought}</span>
            <button type="button" class="focus-link" onClick={() => void session.makeTask(thought)}>
              Make a task
            </button>
            <button type="button" class="focus-link" aria-label={`Drop “${thought}”`} onClick={() => void session.dropThought(thought)}>
              Drop
            </button>
          </li>
        ))}
      </ul>
      <button type="button" class="focus-key" disabled={state.sorting} onClick={() => void session.sortTray()}>
        {state.sorting ? 'Sorting…' : 'Sort the tray'}
      </button>
    </Module>
  );
}
