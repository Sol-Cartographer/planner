import type { RunCard } from '../../core/types.ts';
import { ExpectedScale } from '../parts.tsx';
import type { AskedView } from './keys.ts';
import { Anchor, Facts, WaysPast } from './lines.tsx';
import { clockForm, emptyMessage, isOnlyALook } from './model.ts';
import type { CalmModel } from './model.ts';
import { ListLink, Step } from './Step.tsx';
import { WinPanel } from './Win.tsx';

/**
 * The face of the card: status, title, why it matters, what is known about it and the first step.
 *
 * Every layout shows this same content. `clockIn` says where the countdown
 * goes while the timer runs: as its own line in the body, or in the status
 * row. With no numbers wanted there is no countdown, and its place closes up.
 */
export function Face({ model, clockIn }: { model: CalmModel; clockIn: 'body' | 'status' }) {
  const { state, session, card, clock, position } = model;

  if (!card) {
    const empty = emptyMessage(model);
    return (
      <div class="focus-face">
        <div class="focus-face__status">
          <span>
            {state.status}
            <UndoNotToday model={model} />
          </span>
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

  if (model.asked) return <AskedFace model={model} card={card} asked={model.asked} />;

  const running = state.phase === 'running';
  const clockInStatus = running && clockIn === 'status' && clock !== null;
  return (
    <div class="focus-face" data-running={running}>
      <div class="focus-face__status">
        <span>
          {model.status}
          <UndoNotToday model={model} />
        </span>
        <span class="focus-face__aside" aria-live="off">
          {clockInStatus ? clock : position}
        </span>
      </div>

      <div class="focus-face__heading">
        <h1 class="focus-face__title">
          <button type="button" class="focus-face__open" title="Open the note" onClick={() => session.openTask(card.task.id)}>
            <span class="focus-start-of">{card.task.title}</span>
          </button>
        </h1>
        {!running && (
          <button type="button" class="focus-face__pencil" aria-label="Edit this card" onClick={() => void session.openAbout('edit', card.task.id)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
            </svg>
          </button>
        )}
      </div>
      {model.why && <p class="focus-face__why">{model.why}</p>}
      {card.task.source && (
        <button type="button" class="focus-link focus-face__source" onClick={() => session.openSource(card.task)}>
          From {noteName(card.task.source)}
        </button>
      )}
      <Facts model={model} />

      {running && clockIn === 'body' && clock !== null && (
        <div class="focus-face__clock" role="timer" aria-live="off" data-form={clockForm(state.look.clock)}>
          {clock}
        </div>
      )}

      <div class="focus-face__step">
        <div class="focus-face__step-head">
          <span class="focus-legend">{model.stepLabel ?? (isOnlyALook(card) ? 'Only a look' : 'First, only this')}</span>
          <ListLink model={model} />
        </div>
        <p>
          <Step key={card.task.id} model={model} card={card} />
        </p>
        {card.task.pickUp && !running && <p class="focus-small">Last time: {card.task.pickUp}</p>}
        {running && <p class="focus-small">Stopping when it reaches zero counts as a win.</p>}
      </div>

      {!running && (
        <div class="focus-face__more">
          <WaysPast model={model} />
        </div>
      )}
      <ExpectedScale model={model} />
    </div>
  );
}

/**
 * "Did you get to it?", in the card's place: the task, when it was started, and the question,
 * which stands where the first step would so that it is the line nearest the keys. The two
 * answers are the design's own keys, so they are not drawn here. There is no status row: the
 * session's last line is from before the timer and would be stale.
 */
function AskedFace({ model, card, asked }: { model: CalmModel; card: RunCard; asked: AskedView }) {
  return (
    <div class="focus-face" data-asked="true">
      <div class="focus-face__heading">
        <h1 class="focus-face__title">
          <button type="button" class="focus-face__open" title="Open the note" onClick={() => model.session.openTask(card.task.id)}>
            <span class="focus-start-of">{card.task.title}</span>
          </button>
        </h1>
      </div>
      <div class="focus-face__step">
        <p class="focus-small">{asked.line}</p>
        <p>{asked.question}</p>
      </div>
    </div>
  );
}

/**
 * The way back from "Not today", beside the status line that announces it.
 * It is drawn with or without a card, because putting off the last card of
 * the run leaves no card on screen and would otherwise leave no way back.
 */
function UndoNotToday({ model }: { model: CalmModel }) {
  if (!model.state.canUndo) return null;
  return (
    <button type="button" class="focus-link focus-face__undo" onClick={() => void model.session.undoNotToday()}>
      Undo
    </button>
  );
}

/** The name of a note from its vault path: `Projects/Tax return.md` is shown as `Tax return`. */
export function noteName(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.md$/, '');
}

/** The quiet last line of the Calm screen: what is put away (tap to see it all) and the way into Look. */
export function Footer({ model }: { model: CalmModel }) {
  return (
    <>
      <Anchor model={model} />
      <FooterLinks model={model} />
    </>
  );
}

function FooterLinks({ model }: { model: CalmModel }) {
  return (
    <p class="focus-foot">
      <button type="button" class="focus-link" onClick={() => model.session.setMode('full')}>
        {model.putAway} put away · see all
      </button>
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
