import { useEffect, useState } from 'preact/hooks';

import type { RunCard } from '../../core/types.ts';
import { listLinkText } from '../format.ts';
import { Tick } from '../Tick.tsx';
import { isOnlyALook } from './model.ts';
import type { CalmModel } from './model.ts';

/** Over the step, once a thought was kept while it is worked on. */
export const BACK_TO = 'Kept. Back to';

/** How long a mini task stays after its tick, so that the tick is seen before the next one stands there. */
const TICKED_FOR_MS = 420;

/** The step as it is drawn: its words, and for a mini task its tick box. */
export interface StepView {
  words: string;
  isTicked: boolean;
  /** Null when there is nothing to tick. */
  tick: (() => void) | null;
}

/** One for each card: a component that calls this is given the task's id as its key. */
export function useStep({ session, state }: CalmModel, card: RunCard): StepView {
  const [ticked, setTicked] = useState<string | null>(null);

  useEffect(() => {
    if (ticked === null) return;
    const showNext = setTimeout(() => setTicked(null), TICKED_FOR_MS);
    return () => clearTimeout(showNext);
  }, [ticked]);

  const { miniIndex } = card;
  const tick = () => {
    // A second tap while the words still stand there would tick the next one unseen.
    if (ticked !== null || miniIndex === null) return;
    setTicked(card.step);
    void session.minis.tick(card.task.id, miniIndex, true);
  };
  const hasBox = state.look.parts.minis && (ticked !== null || miniIndex !== null);
  return { words: ticked ?? card.step, isTicked: ticked !== null, tick: hasBox ? tick : null };
}

/** The words of a step behind its tick box. The design sets the type of both on what it puts around them. */
export function StepWords({ step }: { step: StepView }) {
  if (!step.tick) return <>{step.words}</>;
  return (
    <span class="focus-step">
      <Tick words={step.words} done={step.isTicked} onTick={step.tick} />
      <span class="focus-step__words" aria-live="polite">
        <span key={step.words}>{step.words}</span>
      </span>
    </span>
  );
}

export function Step({ model, card }: { model: CalmModel; card: RunCard }) {
  return <StepWords step={useStep(model, card)} />;
}

/** The line over the step. What leads back covers the usual words, which keep their room, so that the step stays where it is. */
export function StepLabel({ model: { stepLabel, state }, own }: { model: CalmModel; own: string }) {
  return (
    <span class="focus-legend focus-step-label">
      <span>{stepLabel ?? own}</span>
      {state.thoughtsKept > 0 && <span>{BACK_TO}</span>}
    </span>
  );
}

/** The line over the step and the step in one sentence, for a screen reader to say at each thought that is kept. */
export function BackToStep({ model: { state, card } }: { model: CalmModel }) {
  const { thoughtsKept } = state;
  return (
    <p class="focus-aloud" role="status">
      {card && thoughtsKept > 0 && <span key={thoughtsKept}>{`${BACK_TO} ${card.step}`}</span>}
    </p>
  );
}

/** The way to the whole list, or to making one. It stands at the far end of the line over the step. */
export function ListLink({ model }: { model: CalmModel }) {
  const { session, card, state } = model;
  if (!card || !state.look.parts.minis) return null;
  return (
    <button type="button" class="focus-link focus-list-link" onClick={() => void session.openAbout('minis', card.task.id)}>
      {listLinkText(card.task, isOnlyALook(card))}
    </button>
  );
}
