import type { FocusSession } from './session.ts';

/** What was just taken away, and the way back. The element is always there, so that a screen reader hears the line arrive. */
export function UndoLine({ session }: { session: FocusSession }) {
  const { undoLine } = session.getState();
  return (
    <div class="focus-undo" role="status">
      {undoLine && <span class="focus-undo__what">{undoLine}</span>}
      {undoLine && (
        <button type="button" class="focus-link" onClick={() => void session.undo()}>
          Undo
        </button>
      )}
    </div>
  );
}
