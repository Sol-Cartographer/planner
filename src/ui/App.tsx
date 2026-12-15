import { Cove } from './calm/Cove.tsx';
import { Instrument } from './calm/Instrument.tsx';
import { Lantern } from './calm/Lantern.tsx';
import { useCalm } from './calm/model.ts';
import type { CalmModel } from './calm/model.ts';
import { Full } from './Full.tsx';
import { EditSheet } from './EditSheet.tsx';
import { LookSheet } from './LookSheet.tsx';
import { CalmSheets } from './parts.tsx';
import type { FocusSession } from './session.ts';
import { themeById, themeStyle } from './themes.ts';

/**
 * The root of the Focus view. It applies the theme and layout to one wrapping
 * element, so every style below it is scoped and nothing leaks into Obsidian.
 */
export function App({ session, hardStop }: { session: FocusSession; hardStop: string }) {
  const model = useCalm(session);
  const { state } = model;
  const theme = themeById(state.look.theme);

  return (
    <div
      class="focus"
      data-layout={state.look.layout}
      data-mode={state.mode}
      data-dark={theme.dark}
      style={themeStyle(theme)}
    >
      <div class="focus__scroll">
        {!state.ready ? (
          <p class="focus-small focus-loading">Opening…</p>
        ) : state.mode === 'calm' ? (
          <Calm model={model} />
        ) : (
          <Full session={session} hardStop={hardStop} />
        )}
      </div>

      {/* Instrument shows stuck and capture on its own display; the other layouts use sheets. */}
      {state.mode === 'calm' && state.look.layout !== 'instrument' && (
        <CalmSheets model={model} />
      )}

      {state.problem && (
        <p class="focus-problem" role="alert">
          {state.problem}
        </p>
      )}

      {state.sheet === 'edit' && model.card && (
        <EditSheet
          task={state.tasks.find((task) => task.id === model.card?.task.id) ?? model.card.task}
          onSave={(edit) => void session.edit(edit)}
          onClose={() => session.closeSheet()}
        />
      )}

      {state.sheet === 'look' && (
        <LookSheet look={state.look} onChange={(look) => session.setLook(look)} onClose={() => session.closeSheet()} />
      )}
    </div>
  );
}

function Calm({ model }: { model: CalmModel }) {
  switch (model.state.look.layout) {
    case 'lantern':
      return <Lantern model={model} />;
    case 'cove':
      return <Cove model={model} />;
    case 'instrument':
      return <Instrument model={model} />;
  }
}
