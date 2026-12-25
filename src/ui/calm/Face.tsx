import type { ComponentChildren } from 'preact';

import type { RunCard } from '../../core/types.ts';
import { DoneTodayLink } from '../DoneToday.tsx';
import { ExpectedScale, Pencil } from '../parts.tsx';
import type { AskedView } from './keys.ts';
import { Anchor, AskedStep, Facts, LeftOff, SourceLink, TaskName, WaysPast } from './lines.tsx';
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
          <Status model={model} />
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
        <Status model={model} />
        <span class="focus-face__aside" aria-live="off">
          {clockInStatus ? clock : position}
        </span>
      </div>

      <div class="focus-face__heading">
        <h1 class="focus-face__title">
          <TaskName class="focus-face__open" task={card.task} session={session}>
            <span class="focus-start-of">{card.task.title}</span>
          </TaskName>
        </h1>
        <Pencil model={model} class="focus-face__pencil" />
      </div>
      {model.why && <p class="focus-face__why">{model.why}</p>}
      <SourceLink class="focus-face__source" task={card.task} session={session} />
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
        <LeftOff model={model} />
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
 * "Did you get to it?", in the card's place: the task and its step, when it was started, and the question,
 * which stands where the first step would so that it is the line nearest the keys. The two
 * answers are the design's own keys, so they are not drawn here. There is no status row: the
 * session's last line is from before the timer and would be stale.
 */
function AskedFace({ model, card, asked }: { model: CalmModel; card: RunCard; asked: AskedView }) {
  return (
    <div class="focus-face" data-asked="true">
      <div class="focus-face__heading">
        <h1 class="focus-face__title">
          <TaskName class="focus-face__open" task={card.task} session={model.session}>
            <span class="focus-start-of">{card.task.title}</span>
          </TaskName>
        </h1>
      </div>
      <AskedStep class="focus-face__why" asked={asked} />
      <div class="focus-face__step">
        <p class="focus-small">{asked.line}</p>
        <p>{asked.question}</p>
      </div>
    </div>
  );
}

/** What has just become of the last card, read out as it changes, and the way back while there is one. */
function Status({ model }: { model: CalmModel }) {
  return (
    <span>
      <span role="status">{model.status}</span>
      {model.state.canUndo && (
        <button type="button" class="focus-link focus-face__undo" onClick={() => void model.session.takeBack()}>
          Undo
        </button>
      )}
    </span>
  );
}

/** The quiet end of a design's page. `children` are links of its own. */
export function Footer({ model, children }: { model: CalmModel; children?: ComponentChildren }) {
  const { session, hasPutAway } = model;
  return (
    <>
      <Anchor model={model} />
      {(hasPutAway || session.doneToday.length > 0 || children) && (
        <p class="focus-foot">
          {hasPutAway && (
            <button type="button" class="focus-link" onClick={() => session.showPutAway()}>
              Put away · see all
            </button>
          )}
          <DoneTodayLink session={session} />
          {children}
        </p>
      )}
    </>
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
