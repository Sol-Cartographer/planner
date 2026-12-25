import { Brand } from './calm/Face.tsx';
import type { FocusSession, Mode, SessionState } from './session.ts';

const MODES: ReadonlyArray<{ id: Mode; label: string }> = [
  { id: 'calm', label: 'Calm' },
  { id: 'day', label: 'Day' },
  { id: 'full', label: 'Full' },
];

/**
 * The head of every screen with the Calm / Day / Full switch. Look stands under the name, so that it is on
 * screen however short the pane is.
 */
export function Head({ state, session }: { state: SessionState; session: FocusSession }) {
  // Someone who has switched the day plan off has no Day to go to.
  const modes = MODES.filter(({ id }) => id !== 'day' || state.look.parts.day);
  return (
    <header class="focus-head">
      <div class="focus-head__name">
        <Brand />
        <button type="button" class="focus-link focus-head__look" onClick={() => session.openSheet('look')}>
          Look
        </button>
      </div>
      <div class="focus-switch" role="group" aria-label="Mode">
        {modes.map(({ id, label }) => (
          <button type="button" class="focus-switch__side" aria-pressed={state.mode === id} onClick={() => session.setMode(id)}>
            {label}
          </button>
        ))}
      </div>
    </header>
  );
}
