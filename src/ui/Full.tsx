import { useState } from 'preact/hooks';

import { Brand } from './calm/Face.tsx';
import { useSession } from './calm/model.ts';
import { FullBack } from './FullBack.tsx';
import { FullLists } from './FullLists.tsx';
import { FullToday } from './FullToday.tsx';
import { ModeSwitch } from './parts.tsx';
import type { FocusSession } from './session.ts';

/**
 * Full mode: the wider view. Today's run, real appointments, start-by dates,
 * how dreaded tasks really felt, the island and the tray.
 *
 * The modules sit in three groups, in the order they are read in one column:
 * today, looking back, and the lists. The stylesheet sets the groups side by
 * side as the pane widens; the order here is also the order the Tab key
 * follows, so it stays the reading order at every width. The last two share
 * a wrapper because at one width they flow together as a single pair of
 * columns.
 */
export function Full({ session, hardStop }: { session: FocusSession; hardStop: string }) {
  const state = useSession(session);
  const { parts } = state.look;

  return (
    <div class="full">
      <header class="full__top">
        <Brand />
        <ModeSwitch mode={state.mode} day={parts.day} onChange={(mode) => session.setMode(mode)} />
        <button type="button" class="focus-key" onClick={() => session.openSheet('look')}>
          Look
        </button>
        <QuickCapture onSave={(thought) => session.capture(thought)} />
      </header>

      <div class="full__board">
        <FullToday state={state} session={session} hardStop={hardStop} />
        <div class="full__rest">
          <FullBack state={state} />
          <FullLists state={state} session={session} />
        </div>
      </div>
    </div>
  );
}

function QuickCapture({ onSave }: { onSave: (thought: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState('');
  const submit = async (event: Event) => {
    event.preventDefault();
    setDraft('');
    // Words that could not be saved go back into the field, unless something new has been typed there.
    if (!(await onSave(draft))) setDraft((typed) => typed || draft);
  };
  return (
    <form class="focus-well full__capture" onSubmit={(event) => void submit(event)}>
      <label class="focus-legend" for="focus-quick-capture">
        Catch
      </label>
      <input
        id="focus-quick-capture"
        class="focus-input"
        type="text"
        value={draft}
        placeholder="Anything on your mind"
        autocomplete="off"
        onInput={(event) => setDraft(event.currentTarget.value)}
      />
      <button type="submit" class="focus-key focus-key--accent">
        Catch it
      </button>
    </form>
  );
}
