import { shortDate } from '../core/dates.ts';
import { isOpen } from '../core/rank.ts';
import { upcoming } from '../core/startby.ts';
import { factsSaid } from './format.ts';
import { LIST_LIMIT, Module, Title } from './fullparts.tsx';
import { ShowMore, useShown } from './lists.tsx';
import { byReturnDay } from './returning.ts';
import type { FocusSession, SessionState } from './session.ts';

const PUT_AWAY_ID = 'focus-put-away';
const WAITING_ID = 'focus-waiting';

/** Takes the page and the keyboard to what is put away, or to what waits on others when there is nothing else. */
export function goToPutAway(scroller: HTMLElement): void {
  const list = scroller.querySelector<HTMLElement>(`#${PUT_AWAY_ID}`) ?? scroller.querySelector<HTMLElement>(`#${WAITING_ID}`);
  if (!list) return;
  // The browser's own way to bring it into view would move what is around Focus as well.
  scroller.scrollTop = list.offsetTop;
  list.querySelector<HTMLElement>('.full__title')?.focus({ preventScroll: true });
}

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
        <p class="focus-small">Nothing has a due date yet.</p>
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
    <Module id={WAITING_ID} title="Waiting on others" note="These cannot be started until what you need arrives.">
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
  const { shown, showMore } = useShown();
  const inRun = new Set(state.run.map((card) => card.task.id));
  const tasks = state.tasks.filter((task) => isOpen(task) && task.waitingOn === null && !inRun.has(task.id));
  if (tasks.length === 0) return null;
  const groups = byReturnDay(tasks, state.today, { anyDay: 'Any day', anyDayFirst: true, back: 'Back on' }, shown);

  return (
    <Module id={PUT_AWAY_ID} title="Put away" note="Not in today’s run. Each waits its turn.">
      {groups.map((group) => (
        <div>
          <h3 class="focus-legend">{group.heading}</h3>
          <ul class="full__list">
            {group.tasks.map((task) => (
              <li class="full__line">
                <Title task={task} session={session}>
                  {factsSaid(task, state.look.parts).join(' · ')}
                </Title>
                <button type="button" class="focus-key" onClick={() => void session.bringToday(task)}>
                  Today
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {tasks.length > shown && <ShowMore onPress={showMore} />}
    </Module>
  );
}

/** What the assistant is still to sort, and lines that were added to the tray's note from outside. Drawn only when there are some. */
function TrayModule({ state, session }: { state: SessionState; session: FocusSession }) {
  if (state.tray.length === 0) return null;
  const sorting = session.assisted ? 'Sorting gives each a first step and an estimate.' : 'Sorting makes each one a task as written.';
  return (
    <Module title="The tray" note={`Thoughts that are not tasks yet. ${sorting}`}>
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
      {state.sorting ? (
        <p class="focus-small">Sorting…</p>
      ) : (
        <button type="button" class="focus-key" onClick={() => void session.sortTray()}>
          Sort the tray
        </button>
      )}
    </Module>
  );
}
