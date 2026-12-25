import { useEffect, useRef, useState } from 'preact/hooks';

import { daysBetween, shortDate } from '../../core/dates.ts';
import { isOpen } from '../../core/rank.ts';
import { LOOK_ONLY_SECONDS } from '../../core/run.ts';
import { workMinutes } from '../../core/tasks.ts';
import type { Day, Reward, RunCard, Structure, Task } from '../../core/types.ts';
import { durationText } from '../format.ts';
import { CaptureInPlace, ExpectedScale, FeelingScale, OfferedKey, SecondaryActions, StuckOptions, WinPanel } from '../parts.tsx';
import { Brand, noteName } from './Face.tsx';
import { appointmentsToday, emptyMessage } from './model.ts';
import type { AskedView, CalmModel } from './model.ts';

const SECONDS_PER_MINUTE = 60;

/** How many put-away tasks the drawer lists. The rest stay as notes, out of sight, so it never reads as a backlog. */
const PUT_AWAY_SHOWN = 8;

/** Orders tasks that wait on someone after every return day. */
const WAITING_LAST = Number.MAX_SAFE_INTEGER;

/** The most falling marks one win draws, so a large reward cannot crowd the strip. */
const MAX_DROPS = 6;

const DAY_PANEL_ID = 'focus-sill-day';
const DRAWER_ID = 'focus-sill-put-away';

/** The horizon drawing's own units. Its bottom edge is the ground the buildings stand on. */
const HORIZON = { width: 160, height: 40 } as const;

/**
 * The five buildings as silhouettes standing on the horizon, left to right.
 * `top` is each one's highest point, which the staged reveal measures from.
 */
const SKYLINE: ReadonlyArray<{ id: Structure['id']; top: number; d: string }> = [
  { id: 'dock', top: 33, d: 'M4 33h26v3H4zM8 36h3v4H8zM23 36h3v4h-3z' },
  { id: 'hut', top: 22, d: 'M34 40V30l12-8 12 8v10z' },
  { id: 'observatory', top: 19, d: 'M64 40v-9a12 12 0 0 1 24 0v9z' },
  { id: 'lighthouse', top: 5, d: 'M97 40l2.5-22h7l2.5 22zM98 15h10v3H98zM100 9h6v6h-6zM99 9l4-4 4 4z' },
  {
    id: 'garden',
    top: 19,
    d: 'M121 27a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM125 31h2v9h-2zM133 24a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM137 28h2v12h-2zM145 28a5 5 0 1 0 10 0 5 5 0 1 0-10 0zM149 32h2v8h-2z',
  },
];

/** Where the stars sit in the strip's sky, clear of the lighthouse. Stone earned lights them in this order. */
const HORIZON_STARS: ReadonlyArray<readonly [number, number]> = [
  [40, 6], [124, 10], [72, 4], [148, 5], [14, 9], [86, 12],
  [56, 13], [136, 14], [26, 4], [116, 4], [4, 15], [157, 13],
];

/**
 * Sill (Neon): a dim room crossed by one edge-to-edge band of daylight, like
 * sun on a windowsill. The usual hierarchy is turned over: the task, and
 * everything daunting about it, sits small in a shaded ledge, and only the
 * first tiny step is large and lit. While the timer runs, the same words in
 * the glass colours are wiped across the sill from the left, so time is light
 * crossing a surface and nothing has to tick.
 *
 * Sill is one screen, with no Calm / Full switch and no energy row. The day's
 * appointments open from the top bar, today's run is a thin rail under it,
 * stuck and capture open inside the sill, and the island and everything put
 * away lie along the bottom.
 */
export function Sill({ model }: { model: CalmModel }) {
  const { state, card } = model;

  return (
    <div class="sill" data-running={state.phase === 'running'}>
      <DayBar model={model} />
      <RunRail model={model} />

      {!card ? (
        <Empty model={model} />
      ) : state.phase === 'won' ? (
        <Won model={model} card={card} />
      ) : model.asked ? (
        <Asked model={model} card={card} asked={model.asked} />
      ) : (
        // Keyed, so a different card is new content that arrives, not the old words edited in place.
        <Card key={card.task.id} model={model} card={card} />
      )}

      {/* The row's own spacing would be left behind as a gap, so it goes when no key can act. */}
      {model.smallKeys.length > 0 && (
        <div class="sill__controls">
          <SecondaryActions model={model} />
        </div>
      )}

      <Shore model={model} />
    </div>
  );
}

// --- The top of the room: the day's edge and today's run -------------------

/**
 * The top bar. Its right-hand side is the time anchor, "25 min until Team call
 * (09:30)", and pressing it opens today's appointments with a form to add one.
 * Under the name on its left is a way into Look, which is on screen however
 * short the pane is; the one in the last strip of the screen is not.
 */
function DayBar({ model }: { model: CalmModel }) {
  const { state, session, anchor } = model;
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState('');
  const [title, setTitle] = useState('');
  const appointments = appointmentsToday(state);

  const add = async (event: Event) => {
    event.preventDefault();
    if (await session.day.addAppointment({ day: state.today, time, title, minutes: null })) {
      setTime('');
      setTitle('');
    }
  };

  return (
    <>
      <header class="sill__top">
        <div class="sill__name">
          <Brand />
          <button type="button" class="focus-link sill__name-look" onClick={() => session.openSheet('look')}>
            Look
          </button>
        </div>
        <button
          type="button"
          class="focus-link sill__anchor"
          aria-expanded={open}
          aria-controls={DAY_PANEL_ID}
          onClick={() => setOpen(!open)}
        >
          {/* Once the last appointment and the hard stop have passed there is no anchor left to name. */}
          <span>{anchor ?? 'Today'}</span>
          <Chevron />
        </button>
      </header>

      {open && (
        <section id={DAY_PANEL_ID} class="sill__day" aria-label="Today’s appointments">
          {appointments.length > 0 ? (
            <ul class="sill__times">
              {appointments.map((appointment) => (
                <li>
                  <span class="sill__time">{appointment.time}</span>
                  <span>{appointment.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p class="focus-small">Nothing is on the clock today.</p>
          )}
          {/* Both fields are required, so pressing Add with one left empty is answered by the browser, not by silence. */}
          <form class="sill__add" onSubmit={(event) => void add(event)}>
            <input
              class="focus-input"
              type="time"
              aria-label="Time"
              required
              value={time}
              onInput={(event) => setTime(event.currentTarget.value)}
            />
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
            <button type="submit" class="focus-key">
              Add appointment
            </button>
          </form>
        </section>
      )}
    </>
  );
}

/**
 * Today's run as a thin rail: one segment per card, the current one lit, with
 * how long the current task is expected to take. A segment still ahead asks
 * for another card.
 */
function RunRail({ model }: { model: CalmModel }) {
  const { state, session, card, position } = model;
  if (state.run.length === 0) return null;

  // Offered only from a waiting card: a stray tap on a thin rail must never end a running timer.
  const canSwitch = card !== null && state.phase === 'card';

  return (
    <div class="sill__rail" role="group" aria-label={position || 'Today’s run'}>
      <div class="sill__segments">
        {state.run.map((_, index) => {
          const place = index < state.position ? 'done' : index === state.position ? 'current' : 'ahead';
          return place === 'ahead' && canSwitch ? (
            <button
              type="button"
              class="sill__segment"
              data-place={place}
              aria-label="Another card"
              onClick={() => void session.another()}
            />
          ) : (
            <span class="sill__segment" data-place={place} />
          );
        })}
      </div>
      {card && <span class="sill__minutes">About {durationText(workMinutes(card.task))}</span>}
    </div>
  );
}

// --- The card: a shaded ledge over the lit sill -----------------------------

/**
 * A card that is waiting or running: the ledge, then the sill with its words,
 * whatever can be pressed under them, and the primary action.
 */
function Card({ model, card }: { model: CalmModel; card: RunCard }) {
  const { state, session } = model;
  const running = state.phase === 'running';
  const panel = inlinePanel(model);
  // While the timer runs the sill holds nothing to press, unless stuck or capture has been opened in it.
  const tools =
    panel ??
    (running ? null : (
      <>
        <ExpectedScale model={model} />
        <div class="sill__quiet">
          <button type="button" class="focus-link" onClick={() => void session.alreadyDone()}>
            Already done
          </button>
          <button type="button" class="focus-link" onClick={() => void session.notToday()}>
            Not today
          </button>
        </div>
      </>
    ));

  return (
    <>
      <Ledge model={model} card={card} />

      <div class="sill__stage" data-tools={tools !== null}>
        <div class="sill__light">
          <Words model={model} card={card} />
        </div>
        {running && model.showLine && (
          // The daylight: the same words again in the glass colours, uncovered from the left as time passes.
          <div class="sill__light sill__light--glass" style={sweepStyle(model)} aria-hidden="true">
            <Words model={model} card={card} />
          </div>
        )}
        {tools && <div class="sill__tools">{tools}</div>}
        <div class="sill__primary">
          <Primary model={model} />
        </div>
      </div>
    </>
  );
}

/** The shaded ledge: the task itself, kept small. Status, due date, title, why, where it came from and where it was left. */
function Ledge({ model, card }: { model: CalmModel; card: RunCard }) {
  const { state, session, why } = model;
  const { task } = card;

  return (
    <section class="sill__ledge">
      <StatusLine model={model} due={task.due} />

      <div class="sill__heading">
        <h1 class="sill__title">
          <button type="button" class="sill__open" title="Open the note" onClick={() => session.openTask(task.id)}>
            {task.title}
          </button>
        </h1>
        {state.phase !== 'running' && (
          <button type="button" class="sill__pencil" aria-label="Edit this card" onClick={() => void session.openAbout('edit', card.task.id)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
            </svg>
          </button>
        )}
      </div>

      {why && <p class="sill__why">{why}</p>}
      {task.source && (
        <button type="button" class="focus-link sill__source" onClick={() => session.openSource(task)}>
          From {noteName(task.source)}
        </button>
      )}
      {/* Stays while the timer runs: the moment of picking a task back up is when this line is needed. */}
      {task.pickUp && <p class="focus-small sill__left-off">Where you left off: {task.pickUp}</p>}
    </section>
  );
}

/** The short line above everything, with Undo while a "Not today" can still be taken back, and the due date beside it. */
function StatusLine({ model, due }: { model: CalmModel; due: Day | null }) {
  const { state, session } = model;

  return (
    <div class="sill__status">
      <span>
        {model.status}
        {state.canUndo && (
          <button type="button" class="focus-link sill__undo" onClick={() => void session.undoNotToday()}>
            Undo
          </button>
        )}
      </span>
      {due && <span class="sill__due">Due {shortDate(due)}</span>}
    </div>
  );
}

/**
 * What the lit sill says: a small label, the first step set large, and, while
 * the timer runs, the countdown in the label's place. The label is drawn all
 * the same when no numbers are wanted, so the line is never left empty, and
 * beside the countdown when the model has words of its own for the step, so a
 * Keep going run does not set its first step large as if it were the task.
 * It is rendered twice while running, once in each colouring, so it must hold
 * only words.
 */
function Words({ model, card }: { model: CalmModel; card: RunCard }) {
  const running = model.state.phase === 'running';
  const clock = running ? model.clock : null;

  return (
    <>
      <div class="sill__label">
        {clock !== null && (
          <span class="sill__clock" role="timer" aria-live="off">
            {clock}
          </span>
        )}
        {(clock === null || model.stepLabel !== null) && <span class="focus-legend">{model.stepLabel ?? stepLabel(card)}</span>}
      </div>
      <p class="sill__step">{card.step}</p>
      {/* Takes the row the two quiet links leave, so the sill keeps its height when Start is pressed. */}
      {running && <p class="focus-small sill__assure">Stopping when it reaches zero counts as a win.</p>}
    </>
  );
}

/** A dreaded card whose timer is the short one is only a look, and the label says for how long. */
function stepLabel(card: RunCard): string {
  const lookOnly = card.dreaded && card.seconds === LOOK_ONLY_SECONDS;
  return lookOnly ? `${card.seconds / SECONDS_PER_MINUTE}-min look` : 'First step';
}

/**
 * How far the daylight has crossed, as the two custom properties the
 * stylesheet reads: the true share, and the share in whole minutes, which is
 * what moves when the person has asked for reduced motion.
 */
function sweepStyle(model: CalmModel): Record<string, string> {
  const timer = model.state.timer;
  const minutesGone = timer ? Math.floor((timer.total - timer.left) / SECONDS_PER_MINUTE) : 0;
  const steppedShare = timer && timer.total > 0 ? (minutesGone * SECONDS_PER_MINUTE) / timer.total : 0;
  return { '--sill-sweep': percent(model.elapsed), '--sill-sweep-minute': percent(steppedShare) };
}

/** A share from 0 to 1 as a CSS percentage, to one decimal place. */
function percent(share: number): string {
  return `${Math.round(share * 1000) / 10}%`;
}

/**
 * Stuck and capture, opened in place in the band the person is looking at,
 * where the other designs raise a sheet. Null when neither is open. Because
 * they are drawn here, the app must not also raise `CalmSheets` for this layout.
 */
function inlinePanel(model: CalmModel) {
  const { state, session } = model;
  if (state.sheet === 'stuck') {
    return (
      <div class="sill__panel">
        <span class="focus-legend">What is in the way?</span>
        <StuckOptions onChoose={(reason) => void session.stuck(reason)} />
      </div>
    );
  }
  if (state.sheet === 'capture') {
    return (
      <div class="sill__panel">
        <CaptureInPlace model={model} />
      </div>
    );
  }
  return null;
}

/** The one large action: its label over its hint on the left, an arrow on the right. */
function Primary({ model }: { model: CalmModel }) {
  const { primary } = model;

  return (
    <button type="button" class="focus-key focus-key--accent sill__start" onClick={primary.run}>
      <span class="sill__start-words">
        <span class="sill__start-label">{primary.label}</span>
        <span class="sill__start-hint">{primary.hint}</span>
      </span>
      <svg class="sill__arrow" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 8h10M9 4l4 4-4 4" />
      </svg>
    </button>
  );
}

// --- The question about a timer found long ended ----------------------------

/**
 * "Did you get to it?": the ledge keeps only the task's name, and the lit sill
 * asks the question in the type the first step would have, under the line
 * saying when the start was. The yes is the primary bar and "Not yet" stands
 * under it. Capture can still be opened in the sill, and then borrows the bar.
 */
function Asked({ model, card, asked }: { model: CalmModel; card: RunCard; asked: AskedView }) {
  const panel = inlinePanel(model);

  return (
    <>
      <section class="sill__ledge">
        <h1 class="sill__title">
          <button type="button" class="sill__open" title="Open the note" onClick={() => model.session.openTask(card.task.id)}>
            {card.task.title}
          </button>
        </h1>
      </section>

      <div class="sill__stage" data-tools={panel !== null}>
        <div class="sill__light">
          <span class="focus-small sill__label">{asked.line}</span>
          <p class="sill__step">{asked.question}</p>
        </div>
        {panel && <div class="sill__tools">{panel}</div>}
        <div class="sill__primary">
          <Primary model={model} />
        </div>
        {model.notYet && (
          <div class="sill__not-yet">
            <OfferedKey action={model.notYet} />
          </div>
        )}
      </div>
    </>
  );
}

// --- Win and empty: one band in place of the two ----------------------------

/**
 * The win: one glass band, in the colours the daylight has just carried
 * across the sill. It holds both ways to leave the card: "It is all finished",
 * and the primary action, which here is "More to do" and saves the pick-up line.
 * "Keep going" stands beside them as the one plain key, so that leaving is not
 * the lesser choice.
 */
function Won({ model, card }: { model: CalmModel; card: RunCard }) {
  const { state } = model;
  const panel = inlinePanel(model);
  // The run's copy of the task can be older than the saved one, which is where the expected rating is.
  const task = state.tasks.find((candidate) => candidate.id === card.task.id) ?? card.task;

  return (
    <section class="sill__won">
      {panel ?? (
        <>
          <TimberMark />
          {card.dreaded && task.expected !== null && (
            // A record, not a control: `inert` keeps the chips out of reach, so `onChange` is never called.
            <div class="sill__expected" inert>
              <FeelingScale label="You expected" value={task.expected} onChange={() => undefined} />
            </div>
          )}
          <WinPanel model={model} />
        </>
      )}
      <Primary model={model} />
    </section>
  );
}

/** Three logs, stacked end-on. */
function TimberMark() {
  return (
    <svg class="sill__timber" viewBox="0 0 28 28" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
      <circle cx="8" cy="19" r="5.5" />
      <circle cx="20" cy="19" r="5.5" />
      <circle cx="14" cy="8.5" r="5.5" />
      <path d="M8 19h.01M20 19h.01M14 8.5h.01" stroke-linecap="round" stroke-width="2.5" />
    </svg>
  );
}

/** Nothing on a card: one shaded band with a title and a line, and the primary action under it. */
function Empty({ model }: { model: CalmModel }) {
  const panel = inlinePanel(model);
  const empty = emptyMessage(model);

  return (
    <>
      <section class="sill__empty">
        {panel ?? (
          <>
            <StatusLine model={model} due={null} />
            <h1 class="sill__empty-title">{empty.title}</h1>
            <p class="sill__empty-line">{empty.line}</p>
          </>
        )}
      </section>
      <div class="sill__primary">
        <Primary model={model} />
      </div>
    </>
  );
}

// --- The bottom of the room: the island's horizon and what is put away ------

/**
 * The last strip of the screen: the island as a row of silhouettes on a
 * horizon line, with the timber and stone that built it. Under it, the way
 * into Look and a drawer holding everything that is put away.
 */
function Shore({ model }: { model: CalmModel }) {
  const { state, session, island, putAway } = model;
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const hasPutAway = putAway > 0;

  // The drawer opens below the last line of the page, so it is brought into view when it does.
  useEffect(() => {
    if (open) drawer.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  // A drawer emptied while it is open closes, so it cannot spring open by itself the next time something is put away.
  useEffect(() => {
    if (!hasPutAway) setOpen(false);
  }, [hasPutAway]);

  return (
    <footer class="sill__shore">
      <div class="sill__horizon">
        <Horizon structures={island.structures} stars={island.stars} />
        {state.phase === 'won' && state.reward && (
          <span class="sill__drops" aria-hidden="true">
            {dropKinds(state.reward).map((kind, index) => (
              <span class="sill__drop" data-kind={kind} style={{ '--sill-nth': String(index) }} />
            ))}
          </span>
        )}
        <p class="sill__counts">
          <span>Timber {state.progress.timber}</span>
          <span>Stone {state.progress.stone}</span>
        </p>
      </div>

      <div class="sill__foot">
        {/* With nothing put away there is no drawer to open, so only Look is offered. */}
        {hasPutAway && (
          <button type="button" class="focus-link sill__away-toggle" aria-expanded={open} aria-controls={DRAWER_ID} onClick={() => setOpen(!open)}>
            <span>{putAway} put away</span>
            <Chevron />
          </button>
        )}
        <button type="button" class="focus-link sill__look" onClick={() => session.openSheet('look')}>
          Look
        </button>
      </div>

      {open && hasPutAway && (
        <div id={DRAWER_ID} ref={drawer} class="sill__drawer">
          <PutAway model={model} />
        </div>
      )}
    </footer>
  );
}

/** One mark for each piece of timber and stone a win paid, in the order they fall. */
function dropKinds(reward: Reward): Array<'timber' | 'stone'> {
  const timber = Array.from({ length: reward.timber }, () => 'timber' as const);
  const stone = Array.from({ length: reward.stone }, () => 'stone' as const);
  return [...timber, ...stone].slice(0, MAX_DROPS);
}

/**
 * The island, small enough for a 48 px strip. Every building is always there
 * as a faint outline of what is coming, and is filled in from the ground up as
 * its stages are built, so the strip only ever gains.
 */
function Horizon({ structures, stars }: { structures: readonly Structure[]; stars: number }) {
  const builtNames = structures.filter((structure) => structure.built > 0).map((structure) => structure.name.toLowerCase());

  return (
    <svg
      class="sill__island"
      role="img"
      aria-label={builtNames.length > 0 ? `Your island, with ${builtNames.join(', ')}` : 'Your island, waiting to be built'}
      viewBox={`0 0 ${HORIZON.width} ${HORIZON.height}`}
      width={HORIZON.width}
      height={HORIZON.height}
    >
      {HORIZON_STARS.slice(0, stars).map(([x, y]) => (
        <circle class="sill__star" cx={x} cy={y} r="1" />
      ))}
      {SKYLINE.map((building) => {
        const structure = structures.find((candidate) => candidate.id === building.id);
        const builtShare = structure ? structure.built / structure.stages : 0;
        const builtHeight = (HORIZON.height - building.top) * builtShare;
        const builtFrom = HORIZON.height - builtHeight;
        return (
          <g>
            <path class="sill__ghost" d={building.d} />
            {builtHeight > 0 && (
              // A nested viewport clips what is drawn in it, so this shows the building only as high as it is built.
              <svg y={builtFrom} width={HORIZON.width} height={builtHeight} viewBox={`0 ${builtFrom} ${HORIZON.width} ${builtHeight}`}>
                <path class="sill__built" d={building.d} />
              </svg>
            )}
          </g>
        );
      })}
    </svg>
  );
}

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
function PutAway({ model }: { model: CalmModel }) {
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

/** The small arrowhead on the two things that open in place. It turns over while they are open. */
function Chevron() {
  return (
    <svg class="sill__chevron" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 4.5l3 3 3-3" />
    </svg>
  );
}
