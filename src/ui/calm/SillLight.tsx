import type { RunCard } from '../../core/types.ts';
import { SECONDS_PER_MINUTE, elapsedMinutesShare } from '../format.ts';
import { isOnlyALook } from './model.ts';
import type { CalmModel } from './model.ts';
import { BACK_TO, ListLink, StepLabel, StepWords, useStep } from './Step.tsx';
import type { StepView } from './Step.tsx';

/**
 * The lit sill. While the timer runs its words are drawn a second time in the glass colours, and
 * uncovered from the left as time passes: that is the daylight.
 */
export function SillLight({ model, card }: { model: CalmModel; card: RunCard }) {
  const step = useStep(model, card);
  return (
    <>
      <div class="sill__light">
        <Words model={model} card={card} step={step} />
      </div>
      {model.state.phase === 'running' && model.showLine && (
        <div class="sill__light sill__light--glass" style={sweepStyle(model)} aria-hidden="true" inert>
          <Words model={model} card={card} step={step} />
        </div>
      )}
    </>
  );
}

/**
 * What the lit sill says: a small label, the first step set large, and, while
 * the timer runs, the countdown in the label's place. The label is drawn all
 * the same when no numbers are wanted, so the line is never left empty, and
 * beside the countdown when the model has words of its own for the step, so a
 * Keep going run does not set its first step large as if it were the task.
 * The step's state is the caller's, so that it is the same in both drawings.
 */
function Words({ model, card, step }: { model: CalmModel; card: RunCard; step: StepView }) {
  const { phase, thoughtsKept } = model.state;
  const running = phase === 'running';
  const clock = running ? model.clock : null;
  const hasLabel = clock === null || model.stepLabel !== null;

  return (
    <>
      <div class="sill__label">
        {clock !== null && (
          <span class="sill__clock" role="timer" aria-live="off">
            {clock}
          </span>
        )}
        {hasLabel && <StepLabel model={model} own={ownLabel(model, card)} />}
        {!hasLabel && thoughtsKept > 0 && <span class="focus-legend sill__back-to">{BACK_TO}</span>}
        <ListLink model={model} />
      </div>
      <p class="sill__step">
        <StepWords step={step} />
      </p>
      {/* Takes the row the two quiet links leave, so the sill keeps its height when Start is pressed. */}
      {running && <p class="focus-small sill__assure">Stopping when it reaches zero counts as a win.</p>}
    </>
  );
}

/** For a card that is only a look the label says for how long. */
function ownLabel({ session }: CalmModel, card: RunCard): string {
  return isOnlyALook(card) ? `${session.startSeconds(card) / SECONDS_PER_MINUTE}-min look` : 'First step';
}

/**
 * How far the daylight has crossed, as the two custom properties the
 * stylesheet reads: the true share, and the share in whole minutes, which is
 * what moves when the person has asked for reduced motion.
 */
function sweepStyle({ state, elapsed }: CalmModel): Record<string, string> {
  const inMinutes = state.timer ? elapsedMinutesShare(state.timer) : 0;
  return { '--sill-sweep': percent(elapsed), '--sill-sweep-minute': percent(inMinutes) };
}

/** A share from 0 to 1 as a CSS percentage, to one decimal place. */
function percent(share: number): string {
  return `${Math.round(share * 1000) / 10}%`;
}
