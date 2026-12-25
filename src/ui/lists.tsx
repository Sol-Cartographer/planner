/** What the lists of the designs, of Full and of the sheets have in common. */

import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/** How many tasks a list begins with, and how many each press adds. More at once would read as a backlog. */
const AT_ONCE = 8;

/** How much of a list is shown. A list opened anew begins anew: with its component, or by `beginAnew` where that stays. */
export function useShown() {
  const [shown, setShown] = useState(AT_ONCE);
  return { shown, showMore: () => setShown(shown + AT_ONCE), beginAnew: () => setShown(AT_ONCE) };
}

export function ShowMore({ onPress }: { onPress: () => void }) {
  return (
    <button type="button" class="focus-link focus-more" onClick={onPress}>
      Show more
    </button>
  );
}

/** A line that is a key while a press on it does something, and words to read while it does not. */
export function Line({ class: name, onPress, children }: { class: string; onPress: (() => void) | null; children: ComponentChildren }) {
  if (!onPress) return <div class={name}>{children}</div>;
  return (
    <button type="button" class={name} onClick={onPress}>
      {children}
    </button>
  );
}
