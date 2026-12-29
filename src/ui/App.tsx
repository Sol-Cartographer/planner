import { options } from 'preact';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

import { Brace } from './calm/Brace.tsx';
import { Cove } from './calm/Cove.tsx';
import { Folio } from './calm/Folio.tsx';
import { Instrument } from './calm/Instrument.tsx';
import { Lantern } from './calm/Lantern.tsx';
import { Sill } from './calm/Sill.tsx';
import { drawsOwnSheets } from './calm/keys.ts';
import { useCalm } from './calm/model.ts';
import type { CalmModel } from './calm/model.ts';
import { BackToStep } from './calm/Step.tsx';
import { appearance } from './appearance.ts';
import { BlockSheet } from './BlockSheet.tsx';
import { Day } from './Day.tsx';
import { DoneTodaySheet } from './DoneToday.tsx';
import { useDoubleTapGuard } from './doubletap.ts';
import { EditSheet } from './EditSheet.tsx';
import { Full } from './Full.tsx';
import { goToPutAway } from './FullLists.tsx';
import { GapSheet } from './GapSheet.tsx';
import { drawKeepingKeyboard, useKeptKeyboard } from './keyboard.ts';
import { HeapSheet } from './HeapSheet.tsx';
import { LookSheet } from './LookSheet.tsx';
import { MinisSheet } from './MinisSheet.tsx';
import { CalmSheets } from './parts.tsx';
import { PlanSheet } from './PlanSheet.tsx';
import type { FocusSession } from './session.ts';
import { TidiedLine, TidyQuestion } from './TidyQuestion.tsx';
import { UndoLine } from './UndoLine.tsx';

// Preact hands every change of the screen to this function.
options.debounceRendering = (draw) => queueMicrotask(() => drawKeepingKeyboard(draw));

interface AppProps {
  session: FocusSession;
  hardStop: string;
  /** The page it is drawn on, which is another one in a window of its own. */
  page: Document;
  /** What an app outside Obsidian adds, such as its own page of settings. */
  children?: ComponentChildren;
}

/**
 * The root of the Focus view. It applies the theme and layout to one wrapping
 * element, so every style below it is scoped and nothing leaks into Obsidian.
 */
export function App({ session, hardStop, page, children }: AppProps) {
  const model = useCalm(session, hardStop, page);
  const { state } = model;
  const { attributes, style } = appearance(state.look, session.surroundings);
  const focus = useRef<HTMLDivElement>(null);
  useKeptKeyboard(focus);
  useDoubleTapGuard(focus);
  const scroller = useScrollerAtStartOf(model);
  const tidyOffer = session.tidyQuestion;
  const { subject } = session;
  // The same when the note is renamed, so that what is typed in its sheet stays there.
  const key = subject && session.keyOf(subject.id);

  return (
    <div
      ref={focus}
      class="focus"
      {...attributes}
      data-mode={state.mode}
      style={style}
    >
      <div class="focus__scroll" ref={scroller} tabIndex={-1}>
        {/* Inside the scroller and above the page, in every mode, so it moves with the page and covers nothing. */}
        {tidyOffer && <TidyQuestion offer={tidyOffer} onYes={() => void session.tidy()} onLater={() => void session.tidyLater()} />}
        {session.saysTidied && <TidiedLine />}
        {!state.ready ? (
          <p class="focus-small focus-loading">Opening…</p>
        ) : state.mode === 'calm' ? (
          <Calm model={model} />
        ) : state.mode === 'day' ? (
          <Day session={session} hardStop={hardStop} />
        ) : (
          <Full session={session} hardStop={hardStop} />
        )}
      </div>

      {/* Instrument and Sill show stuck and capture in place; the other designs use sheets. */}
      {state.mode === 'calm' && !drawsOwnSheets(state.look.layout) && (
        <CalmSheets model={model} />
      )}

      {state.problem && (
        <p class="focus-problem" role="alert">
          {state.problem}
        </p>
      )}

      {state.sheet === 'edit' && subject && <EditSheet key={key} task={subject} session={session} />}
      {state.sheet === 'minis' && subject && <MinisSheet key={key} task={subject} session={session} />}
      {state.sheet === 'plan' && subject && <PlanSheet key={key} task={subject} session={session} hardStop={hardStop} />}
      {state.sheet === 'gap' && state.gap && <GapSheet gap={state.gap} session={session} />}
      {state.sheet === 'block' && state.blockOpen && <BlockSheet block={state.blockOpen} session={session} />}
      {state.sheet === 'done' && <DoneTodaySheet session={session} />}
      {state.sheet === 'heap' && <HeapSheet session={session} />}
      <UndoLine session={session} />
      {/* Beside the page, which cannot be heard while a sheet is up. */}
      <BackToStep model={model} />

      {state.sheet === 'look' && <LookSheet session={session} look={state.look} />}
      {children}
    </div>
  );
}

/**
 * A ref for the scroller, which returns to its top whenever something else comes up, or goes to the list that was asked for.
 * Everything shares the one scroller, and what comes up would begin as far down as the last thing was left. It runs
 * before the paint, so nothing is ever seen part-way down.
 */
function useScrollerAtStartOf({ session, card, state }: CalmModel) {
  const { mode, phase, sheet, look, atPutAway } = state;
  const scroller = useRef<HTMLDivElement>(null);
  // In Calm that is another card as well, or another side of the same one. A timer that runs on it changes no side.
  const side = card && `${session.keyOf(card.task.id)} ${phase === 'running' ? 'card' : phase}`;
  // In Instrument the answers of "I'm stuck" take the card's place. In Sill they open under the step, in sight already.
  const areAnswersUp = look.layout === 'instrument' && sheet === 'stuck';
  useLayoutEffect(() => {
    if (!scroller.current) return;
    scroller.current.scrollTop = 0;
    if (atPutAway) goToPutAway(scroller.current);
  }, [mode, mode === 'calm' && side, areAnswersUp]);
  return scroller;
}

function Calm({ model }: { model: CalmModel }) {
  switch (model.state.look.layout) {
    case 'lantern':
      return <Lantern model={model} />;
    case 'cove':
      return <Cove model={model} />;
    case 'folio':
      return <Folio model={model} />;
    case 'brace':
      return <Brace model={model} />;
    case 'sill':
      return <Sill model={model} />;
    case 'instrument':
      return <Instrument model={model} />;
  }
}
