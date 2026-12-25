/** What was finished today: for somebody who forgets whether they did that already. When and what, and nothing is counted. */

import { BottomSheet } from './parts.tsx';
import type { FocusSession } from './session.ts';

/** The way to it, drawn only when there is something. */
export function DoneTodayLink({ session }: { session: FocusSession }) {
  if (session.doneToday.length === 0) return null;
  return (
    <button type="button" class="focus-link" onClick={() => session.openSheet('done')}>
      Done today
    </button>
  );
}

export function DoneTodaySheet({ session }: { session: FocusSession }) {
  return (
    <BottomSheet title="Done today" onClose={() => session.closeSheet()}>
      {/* Left open overnight, it has nothing to show for the new day. */}
      {session.doneToday.length > 0 ? <DoneTodayList session={session} /> : <p class="focus-small">Nothing yet.</p>}
    </BottomSheet>
  );
}

export function DoneTodayList({ session }: { session: FocusSession }) {
  return (
    <ul class="focus-done">
      {session.doneToday.map(({ task, time }) => (
        <li key={session.keyOf(task.id)} class="focus-done__line">
          <span class="focus-done__time">{time}</span>
          <span class="focus-done__what">{task.title}</span>
          <button type="button" class="focus-link" aria-label={`Open again: “${task.title}”`} onClick={() => void session.openAgain(task.id)}>
            Open again
          </button>
        </li>
      ))}
    </ul>
  );
}
