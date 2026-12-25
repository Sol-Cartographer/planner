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
        <QuickCapture draft={state.draft} session={session} />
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

function QuickCapture({ draft, session }: { draft: string; session: FocusSession }) {
  const submit = (event: Event) => {
    event.preventDefault();
    void session.catchDraft();
  };
  return (
    <form class="focus-well full__capture" onSubmit={submit}>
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
        onInput={(event) => session.setDraft(event.currentTarget.value)}
      />
      <button type="submit" class="focus-key focus-key--accent">
        Catch it
      </button>
    </form>
  );
}
