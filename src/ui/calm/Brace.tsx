import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

import { daysBetween, shortDate } from '../../core/dates.ts';
import { isOpen } from '../../core/rank.ts';
import { workMinutes } from '../../core/tasks.ts';
import type { Day, Progress, RunCard, Task } from '../../core/types.ts';
import { durationText, minutesText, rewardText } from '../format.ts';
import { ExpectedScale, FeelingScale, OfferedKey, SecondaryActions } from '../parts.tsx';
import { IslandScene } from '../scenes.tsx';
import type { FocusSession, Timer } from '../session.ts';
import { Brand, noteName } from './Face.tsx';
import { appointmentsToday, emptyMessage } from './model.ts';
import type { AskedView, CalmModel } from './model.ts';

/** The brace is drawn in a gutter this wide with a line this heavy, both in CSS pixels. */
const GUTTER = 16;
const STROKE = 2;

/** The brace's line is measured in these units (SVG `pathLength`), so a share of the timer is a share of the line. */
const PATH_UNITS = 100;

/** A gap longer than the whole line, so a dash pattern never comes round to draw a second dash. */
const BEYOND_THE_LINE = 2 * PATH_UNITS;

const SECONDS_PER_MINUTE = 60;

type Material = 'timber' | 'stone';

/** How long each material's mark is as it travels down the brace, in path units: timber is a short plank, stone a round dot. */
const MARK_LENGTH: Record<Material, number> = { timber: 3, stone: 0 };

/** The most marks sent down the brace for one gain, and the pause between one setting off and the next. */
const MOST_MARKS = 6;
const MARK_STAGGER_MS = 140;

/** How many put-away tasks are listed; the rest stay as notes, so the section never becomes a backlog. */
const PUT_AWAY_SHOWN = 8;

/** Under "Just look for 2 minutes" the usual hint would only say the length a second time. */
const ONLY_A_LOOK_HINT = 'Then you may stop';

const KEEP_GOING_HINT_ID = 'focus-brace-keep-going';
const LEAVE_OFF_ID = 'focus-brace-leave-off';
const PICK_UP_ID = 'focus-brace-pick-up';

/**
 * Brace (Astra): a quiet page of type. A printer's brace in the left margin
 * gathers the one line to read and the one thing to press, so on coming back
 * the eye can go straight to it without taking in the whole task again. The
 * brace is the clock: it is traced in the accent colour as the timer runs.
 *
 * Brace has no Calm / Full switch and no energy picker. It is one continuous
 * page: the card, then the island, then two folded sections for today and
 * for what is put away. Capture stays in the header, always within reach, and
 * so does Look, as a quiet word beside the page's name: the foot, where the
 * other way into Look is, can be more than a screen down.
 */
export function Brace({ model }: { model: CalmModel }) {
  const { state, session } = model;
  const earned = useEarned(state.progress);
  // Capture has its fixed place in the header, so only the other small keys are drawn under the card.
  const ways = model.smallKeys.filter((key) => key !== 'capture');

  return (
    <div class="brace">
      <header class="brace__top">
        <div>
          <div class="brace__name">
            <Brand />
            <button type="button" class="focus-link" onClick={() => session.openSheet('look')}>
              Look
            </button>
          </div>
          {model.anchor && <p class="brace__anchor">{model.anchor}</p>}
        </div>
        <button type="button" class="focus-key" onClick={() => session.openSheet('capture')}>
          Capture
        </button>
      </header>

      <Card model={model} earned={earned} />

      {ways.length > 0 && (
        <div class="brace__ways">
          <SecondaryActions model={model} keys={ways} />
        </div>
      )}

      <section class="brace__island">
        <IslandScene structures={model.island.structures} stars={model.island.stars} />
        <p class="brace__tally">
          Timber {state.progress.timber} · Stone {state.progress.stone} · Stars {model.island.stars}
        </p>
        <p class="brace__note">{model.island.nextLine}</p>
      </section>

      <Today model={model} />
      <PutAway model={model} />

      {/* The page has no shared footer and no Full mode to hold Look, so it ends with the same link the header keeps. */}
      <p class="brace__foot">
        <button type="button" class="focus-link" onClick={() => session.openSheet('look')}>
          Look
        </button>
      </p>
    </div>
  );
}

/* --- The card ------------------------------------------------------------- */

/**
 * The card. Whatever it is showing, the brace gathers two things: a line to
 * read and something to press. Waiting, that is the first step and Start;
 * after "I did it", what was earned and the ways on from there; asked about a
 * timer found long ended, the question and its two answers; with no card,
 * what to say about that and the way to add one.
 *
 * The braced pair stays one element through all of these, so the trace can
 * run on to the foot of the brace when the step is won instead of starting
 * again.
 */
function Card({ model, earned }: { model: CalmModel; earned: Earned | null }) {
  const { state, session, card } = model;
  const won = card !== null && state.phase === 'won';
  const running = card !== null && state.phase === 'running';
  const asked = card !== null ? model.asked : null;
  // The card as it waits or runs: the only times its left-off line, its quiet row and its context are drawn.
  const open = card !== null && !won && asked === null;
  const [leavingOff, setLeavingOff] = useState(false);

  // The leave-off line starts closed for every win.
  useEffect(() => setLeavingOff(false), [card?.task.id, state.phase]);

  return (
    <section class="brace__card">
      {card && asked ? (
        <AskedAbout model={model} card={card} asked={asked} />
      ) : (
        <p class="brace__status">
          <span>{won ? 'That counts' : model.status}</span>
          {state.canUndo && (
            <button type="button" class="focus-link" onClick={() => void session.undoNotToday()}>
              Undo
            </button>
          )}
        </p>
      )}

      {/* Kept while the timer runs: it is where to begin, and taking it away would move the step and the key. */}
      {card && open && card.task.pickUp && (
        <div class="brace__left-off">
          <span class="brace__label">You left off here</span>
          <p>{card.task.pickUp}</p>
        </div>
      )}

      <Braced
        // A won step is traced to the foot whatever the look says: that is the win's mark, not a measure of time.
        traced={won ? 1 : running && state.timer && model.showLine ? tracedShare(state.timer) : null}
        earned={earned}
        upper={
          !card ? (
            <Nothing model={model} />
          ) : won ? (
            <Reward model={model} card={card} />
          ) : asked ? (
            <p class="brace__lead">{asked.question}</p>
          ) : (
            <>
              {model.stepLabel && <span class="brace__label">{model.stepLabel}</span>}
              <p class="brace__lead">{card.step}</p>
            </>
          )
        }
        lower={
          won ? (
            // Three keys of one size, with what "Keep going" means said beside it and not in it: stopping, in
            // either of its two forms, is drawn no smaller than carrying on.
            <div class="brace__ways-on">
              <button type="button" class="focus-key" onClick={model.win.finish}>
                Finished
              </button>
              <button
                type="button"
                class="focus-key"
                aria-expanded={leavingOff}
                aria-controls={LEAVE_OFF_ID}
                onClick={() => setLeavingOff(!leavingOff)}
              >
                More to do
              </button>
              {model.keepGoing && (
                <>
                  <button type="button" class="focus-key" aria-describedby={KEEP_GOING_HINT_ID} onClick={model.keepGoing.run}>
                    {model.keepGoing.label}
                  </button>
                  <span id={KEEP_GOING_HINT_ID} class="brace__note">
                    {model.keepGoing.hint}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div class="brace__answers">
              <PrimaryKey model={model} />
              {model.notYet && <OfferedKey action={model.notYet} />}
            </div>
          )
        }
      />

      {won && leavingOff && <LeaveOff model={model} />}

      {/* The row keeps its height when the links give way to the reassurance, so nothing below moves when the clock starts. */}
      {open && (
        <div class="brace__quiet">
          {running ? (
            <p>Stopping when it reaches zero counts as a win.</p>
          ) : (
            <>
              <button type="button" class="focus-link" onClick={() => void session.alreadyDone()}>
                Already done
              </button>
              <button type="button" class="focus-link" onClick={() => void session.notToday()}>
                Not today
              </button>
            </>
          )}
        </div>
      )}

      {/* While the question is asked the title stands above it, so it is not said again here. */}
      {card && !asked && <Context model={model} card={card} />}

      {/* Below everything the brace gathers: it goes away once answered, and must not move the step or the key when it does. */}
      <ExpectedScale model={model} />
    </section>
  );
}

/**
 * What stands above the brace while "Did you get to it?" is asked: the task,
 * so the question's "it" has a name, and when it was started. They take the
 * place of the status line, which is from before the timer and would be stale.
 */
function AskedAbout({ model, card, asked }: { model: CalmModel; card: RunCard; asked: AskedView }) {
  return (
    <div class="brace__asked">
      <h1 class="brace__title">
        <button type="button" class="brace__open" title="Open the note" onClick={() => model.session.openTask(card.task.id)}>
          {card.task.title}
        </button>
      </h1>
      <p class="brace__note">{asked.line}</p>
    </div>
  );
}

/** What the brace gathers when there is no card: why that is, in the type the step would have. */
function Nothing({ model }: { model: CalmModel }) {
  const empty = emptyMessage(model);
  return (
    <>
      <h1 class="brace__lead">{empty.title}</h1>
      <p class="brace__why">{empty.line}</p>
    </>
  );
}

/** What the brace gathers after "I did it": what was earned and, for a dreaded task, how it really felt. */
function Reward({ model, card }: { model: CalmModel; card: RunCard }) {
  const { reward } = model.state;
  return (
    <>
      <p class="brace__lead">{reward ? rewardText(reward) : 'Done'}</p>
      <p class="brace__note">{reward ? `${reward.reason}. ` : ''}It stays built whatever tomorrow is like.</p>
      {card.dreaded && <FeelingScale label="How did it actually feel?" value={model.win.felt} onChange={model.win.setFelt} />}
    </>
  );
}

/**
 * The one large key. Its action is always the model's; its words are too,
 * except in the two places this design says them its own way.
 */
function PrimaryKey({ model }: { model: CalmModel }) {
  const { label, hint } = keyWords(model);
  return (
    <button type="button" class="focus-key focus-key--accent brace__start" onClick={model.primary.run}>
      <span class="brace__start-label">{label}</span>
      <span class="brace__start-hint">{hint}</span>
    </button>
  );
}

function keyWords(model: CalmModel): { label: string; hint: string } {
  const { card, primary, clock } = model;
  // The time left takes the place of the hint, so the countdown is read where the press is.
  if (primary.kind === 'didIt' && clock !== null) return { label: primary.label, hint: clock };
  // The length is read from the card, so the key can never promise a different timer from the one that runs.
  if (primary.kind === 'start' && card && isOnlyALook(card)) {
    return { label: `Just look for ${minutesText(card.seconds)}`, hint: ONLY_A_LOOK_HINT };
  }
  return primary;
}

/** The shared card's own test for "Only a look": a dreaded task that has never been started. */
function isOnlyALook(card: RunCard): boolean {
  return card.dreaded && card.task.starts === 0;
}

/** The task the step belongs to, set beneath the brace so that the step is the first thing read. */
function Context({ model, card }: { model: CalmModel; card: RunCard }) {
  const { state, session } = model;
  return (
    <div class="brace__context">
      {/* The pencil's column stays when the pencil goes, so the title wraps the same way before and after Start. */}
      <div class="brace__heading">
        <h1 class="brace__title">
          <button type="button" class="brace__open" title="Open the note" onClick={() => session.openTask(card.task.id)}>
            {card.task.title}
          </button>
        </h1>
        {state.phase === 'card' && (
          <button type="button" class="brace__pencil" aria-label="Edit this card" onClick={() => void session.openAbout('edit', card.task.id)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
            </svg>
          </button>
        )}
      </div>
      {model.why && <p class="brace__why">{model.why}</p>}
      {card.task.source && (
        <button type="button" class="focus-link brace__source" onClick={() => session.openSource(card.task)}>
          From {noteName(card.task.source)}
        </button>
      )}
    </div>
  );
}

/** Opened by "More to do": one optional line for next time, and the key that keeps the task. */
function LeaveOff({ model }: { model: CalmModel }) {
  const { session, win } = model;
  const input = useRef<HTMLInputElement>(null);
  // A layout effect focuses the field before the next paint, so typing straight after the press loses nothing.
  useLayoutEffect(() => input.current?.focus(), []);

  const keep = (event: Event) => {
    event.preventDefault();
    void session.keep(win.felt, win.pickUp);
  };

  return (
    <form id={LEAVE_OFF_ID} class="brace__leave-off" onSubmit={keep}>
      <label class="brace__label" for={PICK_UP_ID}>
        Where do you pick this up? (optional)
      </label>
      <div class="brace__field">
        <input
          id={PICK_UP_ID}
          ref={input}
          class="focus-input"
          type="text"
          value={win.pickUp}
          placeholder="One line for next time"
          autocomplete="off"
          onInput={(event) => win.setPickUp(event.currentTarget.value)}
        />
        <button type="submit" class="focus-key focus-key--accent">
          Keep for later
        </button>
      </div>
    </form>
  );
}

/* --- The brace ------------------------------------------------------------ */

/**
 * Where the brace has to reach, in CSS pixels from the top of the pair it
 * gathers: `waist` is the middle of the gap between the two, `foot` the
 * bottom of the lower one.
 */
interface Reach {
  waist: number;
  foot: number;
}

/** Two things, one above the other, with the brace drawn down their left side. */
function Braced({
  upper,
  lower,
  traced,
  earned,
}: {
  upper: ComponentChildren;
  lower: ComponentChildren;
  /** Share of the brace in the accent colour, 0 to 1, or null when no timer has run on this card. */
  traced: number | null;
  earned: Earned | null;
}) {
  const upperBox = useRef<HTMLDivElement>(null);
  const lowerBox = useRef<HTMLDivElement>(null);
  const reach = useReach(upperBox, lowerBox);

  return (
    <div class="brace__pair">
      {reach && <BraceMark reach={reach} traced={traced} earned={earned} />}
      <div ref={upperBox}>{upper}</div>
      <div ref={lowerBox}>{lower}</div>
    </div>
  );
}

/**
 * Measures the two boxes the brace gathers. The step wraps to any number of
 * lines and the key grows with its words, and an SVG path cannot be written
 * in percentages, so the brace is drawn from what the layout actually came to.
 *
 * A ResizeObserver reports once when it starts observing and again whenever
 * either box changes, each time before the frame is painted, so the brace is
 * never a frame behind the text. The offsets are read against `.brace__pair`,
 * which is positioned for the drawing's sake and so is their offset parent.
 */
function useReach(upper: RefObject<HTMLElement>, lower: RefObject<HTMLElement>): Reach | null {
  const [reach, setReach] = useState<Reach | null>(null);

  useLayoutEffect(() => {
    const above = upper.current;
    const below = lower.current;
    if (!above || !below) return;

    const measure = () => {
      const waist = (above.offsetTop + above.offsetHeight + below.offsetTop) / 2;
      const foot = below.offsetTop + below.offsetHeight;
      // A hidden pane measures as nothing; the last shape is kept until it is shown again.
      if (foot === 0) return;
      setReach((was) => (was?.waist === waist && was.foot === foot ? was : { waist, foot }));
    };

    const observer = new ResizeObserver(measure);
    observer.observe(above);
    observer.observe(below);
    return () => observer.disconnect();
  }, [upper, lower]);

  return reach;
}

/**
 * The brace itself: an opening curly brace whose two ends sit level with the
 * top of the upper box and the bottom of the lower one, and whose waist points
 * left at the gap between them.
 *
 * The same path is drawn up to three times: the quiet original, a trace over
 * it in the accent colour that is as long as the timer has run, and one short
 * mark for each material just earned, travelling from the top to the foot.
 */
function BraceMark({ reach, traced, earned }: { reach: Reach; traced: number | null; earned: Earned | null }) {
  const line = bracePath(reach);

  return (
    <svg
      class="brace__mark"
      width={GUTTER}
      height={reach.foot}
      fill="none"
      stroke-width={STROKE}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path class="brace__curve" d={line} />
      {/* Drawn at nothing, the trace is still its round cap, so the top of the brace takes the accent the moment the timer starts. */}
      {traced !== null && (
        <path
          class="brace__trace"
          d={line}
          pathLength={PATH_UNITS}
          stroke-dasharray={`${Math.round(traced * PATH_UNITS)} ${BEYOND_THE_LINE}`}
        />
      )}
      {earned && (
        <g key={earned.stamp}>
          {earned.marks.map((material, index) => (
            <path
              class="brace__mote"
              d={line}
              pathLength={PATH_UNITS}
              stroke-dasharray={`${MARK_LENGTH[material]} ${BEYOND_THE_LINE}`}
              style={{ animationDelay: `${index * MARK_STAGGER_MS}ms` }}
            />
          ))}
        </g>
      )}
    </svg>
  );
}

/**
 * Two mirrored cubic curves that meet at the waist. Each leaves its end
 * level, runs down the middle of the gutter and arrives at the waist level
 * again, which is what gives a brace its curl at both ends of each arm. The
 * arms are as long as the boxes they stand beside, so they are mirrored in
 * shape but seldom equal in length.
 *
 * Everything is kept half a line's width inside the gutter, so the round caps
 * and the point of the waist are not cut off at its edges.
 */
function bracePath({ waist, foot }: Reach): string {
  const inset = STROKE / 2;
  const ends = GUTTER - inset;
  const tip = inset;
  const top = inset;
  const bottom = foot - inset;
  return `M${ends} ${top}C${tip} ${top} ${ends} ${waist} ${tip} ${waist}C${ends} ${waist} ${tip} ${bottom} ${ends} ${bottom}`;
}

/**
 * How much of the brace is traced, 0 to 1. It moves once a minute, not once a
 * second, so the page is still between the moments the time left changes.
 */
function tracedShare(timer: Timer): number {
  if (timer.total === 0) return 1;
  const wholeMinutes = Math.floor((timer.total - timer.left) / SECONDS_PER_MINUTE);
  return Math.min(1, (wholeMinutes * SECONDS_PER_MINUTE) / timer.total);
}

/** One gain of materials. `stamp` is new for every gain, so its marks are drawn afresh and travel once. */
interface Earned {
  stamp: number;
  marks: Material[];
}

/**
 * Watches the totals and reports each rise. A start, a finish and a comeback
 * are all paid by raising the totals, so this sees every one of them without
 * having to know which it was.
 */
function useEarned(progress: Progress): Earned | null {
  const [earned, setEarned] = useState<Earned | null>(null);
  const held = useRef({ timber: progress.timber, stone: progress.stone });

  useEffect(() => {
    // Totals only grow, but a vault edited by hand could lower one; that is not a gain.
    const timber = Math.max(0, progress.timber - held.current.timber);
    const stone = Math.max(0, progress.stone - held.current.stone);
    held.current = { timber: progress.timber, stone: progress.stone };
    if (timber + stone === 0) return;

    const marks = [...Array<Material>(timber).fill('timber'), ...Array<Material>(stone).fill('stone')];
    setEarned((last) => ({ stamp: (last?.stamp ?? 0) + 1, marks: marks.slice(0, MOST_MARKS) }));
  }, [progress.timber, progress.stone]);

  return earned;
}

/* --- The rest of the page -------------------------------------------------- */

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

/** Today's run with how long each task is and when it is due, then what is on the clock. */
function Today({ model }: { model: CalmModel }) {
  const { state, session } = model;
  const appointments = appointmentsToday(state);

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
                  <span class="brace__detail">{lengthAndDue(entry.task)}</span>
                </button>
              ) : (
                <div class="brace__row" aria-current={index === state.position}>
                  <span>{entry.task.title}</span>
                  <span class="brace__detail">
                    {index < state.position ? 'Done for today' : `Now · ${lengthAndDue(entry.task)}`}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {appointments.length > 0 && (
        <ul>
          {appointments.map((appointment) => (
            <li class="brace__line">
              <span class="brace__time">{appointment.time}</span>
              <span>{appointment.title}</span>
            </li>
          ))}
        </ul>
      )}

      <AddAppointment session={session} today={state.today} />
    </Fold>
  );
}

/** `30 minutes`, or `30 minutes · due 22 Dec`. A due date is only ever stated, never coloured. */
function lengthAndDue(task: Task): string {
  const length = durationText(workMinutes(task));
  return task.due === null ? length : `${length} · due ${shortDate(task.due)}`;
}

/**
 * A time, what it is, and a key. The fields empty only when the appointment
 * was taken. Both are required, so that pressing the key with one of them
 * empty is answered by the browser pointing at it, not by nothing at all.
 */
function AddAppointment({ session, today }: { session: FocusSession; today: Day }) {
  const [time, setTime] = useState('');
  const [title, setTitle] = useState('');
  const add = async (event: Event) => {
    event.preventDefault();
    if (await session.day.addAppointment({ day: today, time, title, minutes: null })) {
      setTime('');
      setTitle('');
    }
  };

  return (
    <form class="brace__add" onSubmit={(event) => void add(event)}>
      <input class="focus-input" type="time" aria-label="Time" required value={time} onInput={(event) => setTime(event.currentTarget.value)} />
      <input
        class="focus-input"
        type="text"
        aria-label="What it is"
        placeholder="Something for today"
        autocomplete="off"
        required
        value={title}
        onInput={(event) => setTitle(event.currentTarget.value)}
      />
      <button type="submit" class="focus-key">
        Add appointment
      </button>
    </form>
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
  const tasks = state.tasks
    .filter((task) => isOpen(task) && task.waitingOn === null && !inRun.has(task.id))
    .sort((a, b) => soonestFirst(returnDay(a, state.today), returnDay(b, state.today)));
  const shown = tasks.slice(0, PUT_AWAY_SHOWN);

  return (
    <Fold title="Put away" count={tasks.length}>
      {tasks.length === 0 && <p class="brace__note">Nothing is put away.</p>}

      {byReturnDay(shown, state.today).map(([day, group]) => (
        <div>
          <h3 class="brace__label">{returnHeading(day, state.today)}</h3>
          <ul>
            {group.map((task) => (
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

      {tasks.length > shown.length && <p class="brace__note">And {tasks.length - shown.length} more, kept as notes.</p>}
    </Fold>
  );
}

/** The day a put-away task comes back, or null when it is not waiting for any day. */
function returnDay(task: Task, today: Day): Day | null {
  return task.reviewOn !== null && task.reviewOn > today ? task.reviewOn : null;
}

/** Orders return days with the nearest first and "no day" last. Days are `YYYY-MM-DD`, so they compare as text. */
function soonestFirst(a: Day | null, b: Day | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

/** Tasks already in return-day order, gathered under each day. A Map keeps the order the days were first met in. */
function byReturnDay(tasks: readonly Task[], today: Day): Array<[Day | null, Task[]]> {
  const groups = new Map<Day | null, Task[]>();
  for (const task of tasks) {
    const day = returnDay(task, today);
    groups.set(day, [...(groups.get(day) ?? []), task]);
  }
  return [...groups];
}

function returnHeading(day: Day | null, today: Day): string {
  if (day === null) return 'Any day';
  return daysBetween(today, day) === 1 ? 'Back tomorrow' : `Back on ${shortDate(day)}`;
}
