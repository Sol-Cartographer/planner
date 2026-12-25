import { useLayoutEffect, useRef } from 'preact/hooks';

type Page = EventTarget & { readonly hidden: boolean };

/** Acts each time the page is hidden, and a last time when what it returns is called. */
export function actOnLeaving(page: Page, act: () => void): () => void {
  const actIfHidden = () => {
    if (page.hidden) act();
  };
  page.addEventListener('visibilitychange', actIfHidden);
  return () => {
    page.removeEventListener('visibilitychange', actIfHidden);
    act();
  };
}

/**
 * Saves what a component holds when it goes, whatever made it go: a key, Escape, another sheet or the tab closing.
 * It saves when the page is hidden too, because a phone may end the app from there without a word. The component
 * can still be up then, so the action has to be one that may run twice.
 */
export function useOnLeaving(action: () => void): void {
  const latest = useRef(action);
  latest.current = action;
  useLayoutEffect(() => actOnLeaving(document, () => latest.current()), []);
}
