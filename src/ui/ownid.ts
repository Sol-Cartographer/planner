import { useState } from 'preact/hooks';

let given = 0;

/** An id that nothing else in the window has. `useId` begins anew in every Focus tab, and two of them can stand side by side. */
export function useOwnId(): string {
  const [id] = useState(() => `focus-${(given += 1)}`);
  return id;
}
