import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

import type { RunCard } from '../../core/types.ts';
import { minutesText } from '../format.ts';
import { ExpectedScale, FeelingScale, OfferedKey, Pencil } from '../parts.tsx';
import { Braced } from './BraceMark.tsx';
import type { AskedView } from './keys.ts';
import { AskedStep, Facts, LeftOff, SourceLink, TaskName, WaysPast } from './lines.tsx';
import { emptyMessage, isOnlyALook } from './model.ts';
import type { CalmModel } from './model.ts';
import { BACK_TO, ListLink, Step } from './Step.tsx';
import { CaughtOnTheWay, WorkedOn, winTitle } from './Win.tsx';

/** Under "Just look for 2 minutes" the usual hint would only say the length a second time. */
const ONLY_A_LOOK_HINT = 'Then you may stop';

const FINISHED_HINT_ID = 'focus-brace-finished';
const KEEP_GOING_HINT_ID = 'focus-brace-keep-going';
const LEAVE_OFF_ID = 'focus-brace-leave-off';
const PICK_UP_ID = 'focus-brace-pick-up';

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
export function BraceCard({ model }: { model: CalmModel }) {
  const { state, session, card } = model;
  const won = card !== null && state.phase === 'won';
  const running = card !== null && state.phase === 'running';
  const asked = card !== null ? model.asked : null;
  const isBack = state.thoughtsKept > 0;
  // The card as it waits or runs: the only times its left-off line, its quiet row and its context are drawn.
  const open = card !== null && !won && asked === null;
  const [leavingOff, setLeavingOff] = useState(false);

  // The leave-off line starts closed for every win.
  useEffect(() => setLeavingOff(false), [state.phase]);

  return (
    <section class="brace__card">
      {card && asked ? (
        <AskedAbout model={model} card={card} asked={asked} />
      ) : (
        <p class="brace__status">
          <span role="status">{won ? 'That counts' : model.status}</span>
          {state.canUndo && (
            <button type="button" class="focus-link" onClick={() => void session.takeBack()}>
              Undo
            </button>
          )}
          {open && <ListLink model={model} />}
        </p>
      )}

      {open && <LeftOff model={model} />}

      <Braced
        model={model}
        upper={
          !card ? (
            <Nothing model={model} />
          ) : won ? (
            <Reward model={model} card={card} />
          ) : asked ? (
            <p class="brace__lead">{asked.question}</p>
          ) : (
            <>
              {model.timerKind === 'keep-going' && <span class="brace__label">{isBack ? BACK_TO : model.stepLabel}</span>}
              {model.timerKind === 'start' && isBack && <span class="brace__label brace__back-to">{BACK_TO}</span>}
              <p class="brace__lead">
                <Step key={card.task.id} model={model} card={card} />
              </p>
            </>
          )
        }
        lower={
          won ? (
            // Three keys of one size, with what "Keep going" means said beside it and not in it: stopping, in
            // either of its two forms, is drawn no smaller than carrying on.
            <div class="brace__ways-on">
              <button type="button" class="focus-key" aria-describedby={FINISHED_HINT_ID} onClick={model.win.finish.run}>
                Finished
              </button>
              <button
                type="button"
                class="focus-key"
                aria-expanded={leavingOff}
                aria-controls={LEAVE_OFF_ID}
                onClick={model.settled(() => setLeavingOff(!leavingOff))}
              >
                More to do
              </button>
              {model.win.finish.hint && (
                <span id={FINISHED_HINT_ID} class="brace__note brace__finished-hint">
                  {model.win.finish.hint}
                </span>
              )}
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
      <CaughtOnTheWay session={session} />

      {/* The row keeps its height when the links give way to the reassurance, so nothing below moves when the clock starts. */}
      {open && (
        <div class="brace__quiet">
          {running ? (
            <p>Stopping when it reaches zero counts as a win.</p>
          ) : (
            <WaysPast model={model} />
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
 * What stands above the brace while "Did you get to it?" is asked: the task and its step,
 * so the question's "it" has a name, and when it was started. They take the
 * place of the status line, which is from before the timer and would be stale.
 */
function AskedAbout({ model, card, asked }: { model: CalmModel; card: RunCard; asked: AskedView }) {
  return (
    <div class="brace__asked">
      <h1 class="brace__title">
        <TaskName class="brace__open" task={card.task} session={model.session}>
          <span class="focus-start-of">{card.task.title}</span>
        </TaskName>
      </h1>
      <AskedStep class="brace__why" asked={asked} />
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
  const { reward, look } = model.state;
  return (
    <>
      <p class="brace__lead">{winTitle(model.state)}</p>
      {look.parts.island && <p class="brace__note">{reward ? `${reward.reason}. ` : ''}It stays built whatever tomorrow is like.</p>}
      <WorkedOn model={model} />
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
  const { session, card, primary, clock } = model;
  // The time left takes the place of the hint, so the countdown is read where the press is.
  if (primary.kind === 'didIt' && clock !== null) return { label: primary.label, hint: clock };
  if (primary.kind === 'start' && card && isOnlyALook(card)) {
    return { label: `Just look for ${minutesText(session.startSeconds(card))}`, hint: ONLY_A_LOOK_HINT };
  }
  return primary;
}

/** The task the step belongs to, set beneath the brace so that the step is the first thing read. */
function Context({ model, card }: { model: CalmModel; card: RunCard }) {
  const { session } = model;
  return (
    <div class="brace__context">
      {/* The pencil's column stays when the pencil goes, so the title wraps the same way before and after Start. */}
      <div class="brace__heading">
        <h1 class="brace__title">
          <TaskName class="brace__open" task={card.task} session={session}>
            <span class="focus-start-of">{card.task.title}</span>
          </TaskName>
        </h1>
        <Pencil model={model} class="brace__pencil" />
      </div>
      <Facts model={model} />
      {model.why && <p class="brace__why">{model.why}</p>}
      <SourceLink class="brace__source" task={card.task} session={session} />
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
