import { useCalm } from '../../src/ui/calm/model.ts';
import type { FocusSession } from '../../src/ui/session.ts';

/** The screens without their drawing, because Node does not read TSX: what is left is all they do besides. */
export function App({ session, hardStop, page }: { session: FocusSession; hardStop: string; page: Document }): null {
  useCalm(session, hardStop, page);
  return null;
}
