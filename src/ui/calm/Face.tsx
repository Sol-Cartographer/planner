import { ExpectedScale, WinPanel, emptyMessage } from '../parts.tsx';
import type { CalmModel } from './model.ts';

/**
 * The face of the card: status, title, why it matters and the first step.
 *
 * Every layout shows this same content. `clockIn` says where the countdown
 * goes while the timer runs: as its own line in the body, or in the status row.
 */
export function Face({ model, clockIn }: { model: CalmModel; clockIn: 'body' | 'status' }) {
  const { state, session, card, clock, position } = model;

  if (!card) {
    const empty = emptyMessage(model);
    return (
      <div class="focus-face">
        <div class="focus-face__status">
          <span>{state.status}</span>
        </div>
        <h1 class="focus-face__title">{empty.title}</h1>
        <p class="focus-face__why">{empty.line}</p>
      </div>
    );
  }

  if (state.phase === 'won') {
    return (
      <div class="focus-face">
        <WinPanel model={model} />
      </div>
    );
  }

  const running = state.phase === 'running';
  return (
    <div class="focus-face" data-running={running}>
      <div class="focus-face__status">
        <span>{running ? 'Just this step' : state.status}</span>
        <span class="focus-face__aside" aria-live="off">
          {running && clockIn === 'status' ? clock : position}
        </span>
      </div>

      <h1 class="focus-face__title">
        <button type="button" class="focus-face__open" title="Open the note" onClick={() => session.openTask(card.task.id)}>
          {card.task.title}
        </button>
      </h1>
      {card.task.why && <p class="focus-face__why">{card.task.why}</p>}

      {running && clockIn === 'body' && (
        <div class="focus-face__clock" role="timer" aria-live="off">
          {clock}
        </div>
      )}

      <div class="focus-face__step">
        <span class="focus-legend">{card.dreaded && card.task.starts === 0 ? 'Only a look' : 'First, only this'}</span>
        <p>{card.step}</p>
        {card.task.pickUp && !running && <p class="focus-small">Last time: {card.task.pickUp}</p>}
        {running && <p class="focus-small">Stopping when it reaches zero counts as a win.</p>}
      </div>

      <ExpectedScale model={model} />
    </div>
  );
}

/** The quiet last line of the Calm screen, with the way into the Look sheet. */
export function Footer({ model }: { model: CalmModel }) {
  return (
    <p class="focus-foot">
      <span>{model.putAway} put away · no backlog here</span>
      <button type="button" class="focus-link" onClick={() => model.session.openSheet('look')}>
        Look
      </button>
    </p>
  );
}

/** The mark and name at the top of every layout. */
export function Brand() {
  return (
    <div class="focus-brand">
      <span class="focus-brand__lamp" aria-hidden="true" />
      <span>Focus</span>
    </div>
  );
}
