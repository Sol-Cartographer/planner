import { useLayoutEffect, useRef } from 'preact/hooks';

import type { FocusSession } from './session.ts';

/**
 * Saves what a component holds when it goes, whatever made it go: a key, Escape, another sheet or the tab closing.
 * It saves whenever the app may be left, too. The component can still be up then, so the action has to be one that
 * may run twice.
 */
export function useOnLeaving(session: FocusSession, action: () => void): void {
  const latest = useRef(action);
  latest.current = action;
  useLayoutEffect(() => session.onLeaving(() => latest.current()), [session]);
}
