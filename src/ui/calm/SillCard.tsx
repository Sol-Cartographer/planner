import type { RunCard } from '../../core/types.ts';
import { CaptureInPlace, ExpectedScale, FeelingScale, OfferedKey, StuckOptions } from '../parts.tsx';
import { noteName } from './Face.tsx';
import type { AskedView } from './keys.ts';
import { WaysPast } from './lines.tsx';
import { emptyMessage } from './model.ts';
import type { CalmModel } from './model.ts';
import { SillLight } from './SillLight.tsx';
import { WinPanel } from './Win.tsx';

/** The middle of the room: the card, the question about its timer, what a win earned, or a word about why there is no card. */
export function SillCard({ model }: { model: CalmModel }) {
  const { state, card, asked } = model;
  if (!card) return <Empty model={model} />;
  if (state.phase === 'won') return <Won model={model} card={card} />;
  if (asked) return <Asked model={model} card={card} asked={asked} />;
  // Keyed, so a different card is new content that arrives, not the old words edited in place.
  return <Card key={card.task.id} model={model} card={card} />;
}

/**
 * A card that is waiting or running: the ledge, then the sill with its words,
 * whatever can be pressed under them, and the primary action.
 */
function Card({ model, card }: { model: CalmModel; card: RunCard }) {
  const running = model.state.phase === 'running';
  const panel = inlinePanel(model);
  // While the timer runs nothing is asked under the words, unless stuck or capture has been opened there.
  const tools =
    panel ??
    (running ? null : (
      <>
        <div class="sill__quiet">
          <WaysPast model={model} />
        </div>
        <ExpectedScale model={model} />
      </>
    ));

  return (
    <>
      <Ledge model={model} card={card} />

      <div class="sill__stage" data-tools={tools !== null}>
        <SillLight model={model} card={card} />
        {tools && <div class="sill__tools">{tools}</div>}
        <div class="sill__primary">
          <Primary model={model} />
        </div>
      </div>
    </>
  );
}

/** The shaded ledge: the task itself, kept small. Status, title, why, where it came from and where it was left. */
function Ledge({ model, card }: { model: CalmModel; card: RunCard }) {
  const { state, session, why } = model;
  const { task } = card;

  return (
    <section class="sill__ledge">
      <StatusLine model={model} />

      <div class="sill__heading">
        <h1 class="sill__title">
          <button type="button" class="sill__open" title="Open the note" onClick={() => session.openTask(task.id)}>
            <span class="focus-start-of">{task.title}</span>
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

/** The short line above everything, with Undo while a "Not today" can still be taken back. */
function StatusLine({ model }: { model: CalmModel }) {
  return (
    <p class="sill__status">
      <span role="status">{model.status}</span>
      {model.state.canUndo && (
        <button type="button" class="focus-link sill__undo" onClick={() => void model.session.undoNotToday()}>
          Undo
        </button>
      )}
    </p>
  );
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
            <span class="focus-start-of">{card.task.title}</span>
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
          {state.look.parts.island && <TimberMark />}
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
            <StatusLine model={model} />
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
