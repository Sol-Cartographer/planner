import { useState } from 'preact/hooks';

import { useSession } from './calm/model.ts';
import { FullBack } from './FullBack.tsx';
import { FullLists } from './FullLists.tsx';
import { FullToday } from './FullToday.tsx';
import { Head } from './Head.tsx';
import type { FocusSession } from './session.ts';

/** Full mode: today, looking back, and the lists, in the order they are read and tabbed. */
export function Full({ session, hardStop }: { session: FocusSession; hardStop: string }) {
  const state = useSession(session);

  return (
    <div class="full">
      <div class="full__top">
        <Head state={state} session={session} />
        <QuickCapture onSave={(thought) => session.capture(thought)} />
      </div>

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
