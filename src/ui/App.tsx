import { useLayoutEffect, useRef } from 'preact/hooks';

import { Brace } from './calm/Brace.tsx';
import { Cove } from './calm/Cove.tsx';
import { Folio } from './calm/Folio.tsx';
import { Instrument } from './calm/Instrument.tsx';
import { Lantern } from './calm/Lantern.tsx';
import { Sill } from './calm/Sill.tsx';
import { drawsOwnSheets, useCalm } from './calm/model.ts';
import type { CalmModel } from './calm/model.ts';
import { Full } from './Full.tsx';
import { EditSheet } from './EditSheet.tsx';
import { LookSheet } from './LookSheet.tsx';
import { CalmSheets } from './parts.tsx';
import type { FocusSession, Mode } from './session.ts';
import { TidiedLine, TidyQuestion } from './TidyQuestion.tsx';
import { fontInEffect } from './fonts.ts';
import { shapeById } from './shapes.ts';
import { themeById, themeStyle } from './themes.ts';

/**
 * The root of the Focus view. It applies the theme and layout to one wrapping
 * element, so every style below it is scoped and nothing leaks into Obsidian.
 */
export function App({ session, hardStop }: { session: FocusSession; hardStop: string }) {
  const model = useCalm(session, hardStop);
  const { state } = model;
  const theme = themeById(state.look.theme);
  const shape = shapeById(state.look.shape);
  const font = fontInEffect(state.look.font, theme.id);
  const scroller = useScrollerAtTopOf(state.mode);
  const tidyOffer = session.tidyQuestion;
  // The shape and font attributes are present only when something other than "as designed" is chosen.
  const style = {
    ...themeStyle(theme),
    ...(shape && { '--shape': shape.radius }),
    ...(font && { '--font-ui': font.text, '--font-round': font.text, '--font-display': font.display, '--font-serif': font.display, '--font-mono': font.mono }),
  };

  return (
    <div
      class="focus"
      data-layout={state.look.layout}
      data-mode={state.mode}
      data-dark={theme.dark}
      data-shape={shape?.id}
      data-font={font?.id}
      style={style}
    >
      <div class="focus__scroll" ref={scroller}>
        {/* Inside the scroller and above the design, in Calm and Full alike, so it moves with the page and covers nothing. */}
        {tidyOffer && <TidyQuestion offer={tidyOffer} onYes={() => void session.tidy()} onLater={() => void session.tidyLater()} />}
        {session.saysTidied && <TidiedLine />}
        {!state.ready ? (
          <p class="focus-small focus-loading">Opening…</p>
        ) : state.mode === 'calm' ? (
          <Calm model={model} />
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

      {state.sheet === 'edit' && session.subject && (
        <EditSheet
          key={session.subject.id}
          task={session.subject}
          onSave={(shown, changes) => {
            void session.edit(shown, changes);
            session.closeSheet();
          }}
          onClose={() => session.closeSheet()}
        />
      )}

      {state.sheet === 'look' && (
        <LookSheet look={state.look} onChange={(look) => session.setLook(look)} onClose={() => session.closeSheet()} />
      )}
    </div>
  );
}

/**
 * A ref for the scroller that returns it to its top whenever the mode changes. Calm and Full
 * share the one scroller, so without this the new screen opens as far down as the old one was
 * left, with its own top (and the Calm/Full switch) above the screen. It runs before the paint,
 * so the new screen is never seen part-way down.
 */
function useScrollerAtTopOf(mode: Mode) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [mode]);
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
