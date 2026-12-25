import { useLayoutEffect, useRef } from 'preact/hooks';

/** Runs once when a component goes, whatever made it go: a key, Escape, another sheet or the tab closing. */
export function useOnLeaving(action: () => void): void {
  const latest = useRef(action);
  latest.current = action;
  useLayoutEffect(() => () => latest.current(), []);
}
