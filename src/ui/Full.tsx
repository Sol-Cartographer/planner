import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

import { shortDate } from '../core/dates.ts';
import { dreadRecord } from '../core/dread.ts';
import { nextStage, stars, structures } from '../core/island.ts';
import { isOpen } from '../core/rank.ts';
import { upcoming } from '../core/startby.ts';
import { workMinutes } from '../core/tasks.ts';
import type { Day, RunCard, Task } from '../core/types.ts';
import { Brand } from './calm/Face.tsx';
import { appointmentsToday, useSession } from './calm/model.ts';
import { durationText, minutesText } from './format.ts';
import { ModeSwitch } from './parts.tsx';
import { RUN_CARD_WORDS, runCardOffer } from './runcards.ts';
import { IslandScene } from './scenes.tsx';
import type { FocusSession, SessionState } from './session.ts';

/** How many rows the two list modules show before they would start to feel like a backlog. */
const LIST_LIMIT = 4;

/** How many put-away tasks to list; the rest stay as notes, out of sight. */
const PUT_AWAY_LIMIT = 8;

const ROLE_LABEL: Record<RunCard['role'], string> = { warmUp: 'Warm-up', main: 'Main', bonus: 'Bonus' };

/**
 * Full mode: the wider view. Today's run, real appointments, start-by dates,
 * how dreaded tasks really felt, the island and the tray.
 *
 * The modules sit in three groups, in the order they are read in one column:
 * today, looking back, and the lists. The stylesheet sets the groups side by
 * side as the pane widens; the order here is also the order the Tab key
 * follows, so it stays the reading order at every width. The last two share
 * a wrapper because at one width they flow together as a single pair of
 * columns.
 */
export function Full({ session, hardStop }: { session: FocusSession; hardStop: string }) {
  const state = useSession(session);

  return (
    <div class="full">
      <header class="full__top">
        <Brand />
        <ModeSwitch mode={state.mode} onChange={(mode) => session.setMode(mode)} />
        <button type="button" class="focus-key" onClick={() => session.openSheet('look')}>
          Look
        </button>
        <QuickCapture onSave={(thought) => session.capture(thought)} />
      </header>

      <div class="full__board">
        <div class="full__today">
          <RunModule state={state} session={session} />
          <ClockModule state={state} session={session} hardStop={hardStop} />
        </div>

        <div class="full__rest">
          <div class="full__back">
            <FeltModule state={state} />
            <IslandModule state={state} />
          </div>

          <div class="full__lists">
            <StartByModule state={state} />
            <WaitingModule state={state} session={session} />
            <TrayModule state={state} session={session} />
            <PutAwayModule state={state} session={session} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Module({
  title,
  note,
  glass = false,
  children,
}: {
  title: string;
  note?: string;
  glass?: boolean;
  children: ComponentChildren;
}) {
  return (
    <section class={`full__module ${glass ? 'focus-glass' : 'focus-well'}`}>
      <div class="full__head">
        <h2 class="full__title">{title}</h2>
        {note && <p class="focus-small">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function QuickCapture({ onSave }: { onSave: (thought: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState('');
  const submit = async (event: Event) => {
    event.preventDefault();
    setDraft('');
    // Words that could not be saved go back into the field, unless something new has been typed there.
    if (!(await onSave(draft))) setDraft((typed) => typed || draft);
  };
  return (
    <form class="focus-well full__capture" onSubmit={(event) => void submit(event)}>
      <label class="focus-legend" for="focus-quick-capture">
        Catch
      </label>
      <input
        id="focus-quick-capture"
        class="focus-input"
        type="text"
        value={draft}
        placeholder="Anything on your mind"
        autocomplete="off"
        onInput={(event) => setDraft(event.currentTarget.value)}
      />
      <button type="submit" class="focus-key focus-key--accent">
        Catch it
      </button>
    </form>
  );
}

/** Today's cards. What each one offers is decided by `runCardOffer`; this only draws it. */
function RunModule({ state, session }: { state: SessionState; session: FocusSession }) {
  return (
    <Module title="Today's run" note="Sized by today's energy. Nothing else is asked of today.">
      {state.run.length === 0 ? (
        <p class="focus-small">Nothing is waiting. Catch a thought and it becomes your first card.</p>
      ) : (
        <div class="full__cards">
          {state.run.map((card, index) => (
            <article class="full__card" data-current={index === state.position} data-done={index < state.position}>
              <span class="focus-legend">
                {index + 1} · {ROLE_LABEL[card.role]} · {minutesText(card.seconds)}
              </span>
              <h3 class="full__card-title">{card.task.title}</h3>
              <p class="full__card-step">{card.step}</p>
              {card.dreaded && (
                <p class="focus-small full__flag">
                  <span class="focus-brand__lamp" aria-hidden="true" />
                  It keeps slipping, so today it is only a look.
                </p>
              )}
              <RunCardOffered index={index} state={state} session={session} />
            </article>
          ))}
        </div>
      )}
    </Module>
  );
}

/**
 * The foot of a run card: the key that opens it, the key that leads back to it in Calm while its
 * timer, win or question is waiting there, the plain words for a card already dealt with, or
 * nothing. A key is drawn only when it can do something.
 */
function RunCardOffered({ index, state, session }: { index: number; state: SessionState; session: FocusSession }) {
  const offer = runCardOffer(state, index);
  const current = index === state.position;
  switch (offer) {
    case 'open':
      return (
        <button type="button" class={`focus-key ${current ? 'focus-key--accent' : ''}`} onClick={() => session.show(index)}>
          {RUN_CARD_WORDS.open}
        </button>
      );
    case 'backToIt':
      return (
        <button type="button" class="focus-key focus-key--accent" onClick={() => session.setMode('calm')}>
          {RUN_CARD_WORDS.backToIt}
        </button>
      );
    case 'done':
      return <p class="focus-small full__card-done">{RUN_CARD_WORDS.done}</p>;
    case 'none':
      return null;
  }
}

/**
 * The clock and the form that adds to it. Both fields are required, so pressing Add with one of
 * them empty is answered by the browser pointing at it, not by silence. What it is comes first
 * and has a line to itself; beside the time field its placeholder was cut off.
 */
function ClockModule({ state, session, hardStop }: { state: SessionState; session: FocusSession; hardStop: string }) {
  const rows = appointmentsToday(state);
  const [time, setTime] = useState('');
  const [title, setTitle] = useState('');
  const add = async (event: Event) => {
    event.preventDefault();
    if (await session.day.addAppointment({ day: state.today, time, title, minutes: null })) {
      setTime('');
      setTitle('');
    }
  };

  return (
    <Module title="On the clock" note="Only real appointments." glass>
      <ul class="full__list full__clock">
        {rows.map((appointment) => (
          <li class="full__time-row">
            <span class="full__time">{appointment.time}</span>
            <span>{appointment.title}</span>
          </li>
        ))}
        <li class="full__time-row">
          <span class="full__time">{hardStop}</span>
          <span>Hard stop</span>
        </li>
      </ul>
      <form class="full__add-time" onSubmit={(event) => void add(event)}>
        <input
          class="focus-input"
          type="text"
          aria-label="What it is"
          placeholder="Add something for today"
          autocomplete="off"
          required
          value={title}
          onInput={(event) => setTitle(event.currentTarget.value)}
        />
        <input
          class="focus-input"
          type="time"
          aria-label="Time"
          required
          value={time}
          onInput={(event) => setTime(event.currentTarget.value)}
        />
        <button type="submit" class="focus-key">
          Add
        </button>
      </form>
      <p class="focus-small">You get a reminder ten minutes before each, while Obsidian is open.</p>
    </Module>
  );
}

function StartByModule({ state }: { state: SessionState }) {
  const rows = upcoming(state.tasks, state.today, LIST_LIMIT);
  return (
    <Module title="Start by" note="Worked back from the due date and how long it takes.">
      {rows.length === 0 ? (
        <p class="focus-small">Nothing has a due date yet. Open a card's note to give it one.</p>
      ) : (
        <ul class="full__list">
          {rows.map((row) => (
            <li class="full__line">
              <div>
                <span class="full__strong">{row.task.title}</span>
                <span class="focus-small">
                  Due {shortDate(row.task.due as string)} · about {durationText(workMinutes(row.task))}
                </span>
              </div>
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

function FeltModule({ state }: { state: SessionState }) {
  const record = dreadRecord(state.tasks, LIST_LIMIT);
  return (
    <Module title="How it really felt" note="What you expected against what it was, out of 10.">
      {record.entries.length === 0 ? (
        <p class="focus-small">It fills in as you face things you were dreading.</p>
      ) : (
        <div class="full__felt">
          {record.entries.map((entry) => (
            <div class="full__felt-row">
              <span class="full__strong">{entry.title}</span>
              <Bar label="Expected" value={entry.expected} />
              <Bar label="Felt" value={entry.felt} accent />
            </div>
          ))}
          <p class="focus-small">
            Across these you expected {record.averageExpected} and it felt like {record.averageFelt}.
          </p>
        </div>
      )}
    </Module>
  );
}

function Bar({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div class="full__bar" role="img" aria-label={`${label}: ${value} out of 10`}>
      <span class="focus-legend">{label}</span>
      <div class="full__bar-track">
        <div class="full__bar-fill" data-accent={accent} style={{ width: `${value * 10}%` }} />
      </div>
      <span class="full__bar-value">{value}</span>
    </div>
  );
}

function IslandModule({ state }: { state: SessionState }) {
  const next = nextStage(state.progress.timber);
  return (
    <Module title="The island" note={`Timber ${state.progress.timber} · Stone ${state.progress.stone}`} glass>
      <IslandScene structures={structures(state.progress.timber)} stars={stars(state.progress.stone)} />
      <p class="focus-small">
        {next ? `${next.timberNeeded} timber to the next part of the ${next.structure.name.toLowerCase()}. ` : ''}
        Nothing here decays. A quiet week just leaves the fire lit.
      </p>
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
            <div>
              <span class="full__strong">{task.title}</span>
              <span class="focus-small">From {task.waitingOn}</span>
            </div>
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
    <Module title="Put away" note="Not in today's run. Nothing here is overdue; each waits its turn.">
      <ul class="full__list">
        {shown.map((task) => (
          <li class="full__line">
            <button type="button" class="full__open" onClick={() => session.openTask(task.id)}>
              <span class="full__strong">{task.title}</span>
              <span class="focus-small">{putAwayNote(task, state.today)}</span>
            </button>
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

function putAwayNote(task: Task, today: Day): string {
  if (task.reviewOn !== null && task.reviewOn > today) return `Back on ${shortDate(task.reviewOn)}`;
  if (task.due !== null) return `Due ${shortDate(task.due)}`;
  return `About ${durationText(workMinutes(task))}`;
}

function TrayModule({ state, session }: { state: SessionState; session: FocusSession }) {
  return (
    <Module
      title="The tray"
      note={
        session.assisted
          ? 'Caught, not sorted yet. Sorting gives each a first step and an estimate.'
          : 'Caught, not sorted yet. Sorting makes each one a task as written.'
      }
    >
      {state.tray.length === 0 ? (
        <p class="focus-small">Empty. Anything you catch lands here.</p>
      ) : (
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
      )}
      {state.tray.length > 0 && (
        <button type="button" class="focus-key" disabled={state.sorting} onClick={() => void session.sortTray()}>
          {state.sorting ? 'Sorting…' : 'Sort the tray'}
        </button>
      )}
    </Module>
  );
}
