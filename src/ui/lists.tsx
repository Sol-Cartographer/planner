/** What the lists of the designs, of Full and of the sheets have in common. */

import type { ComponentChildren } from 'preact';

/** A line that is a key while a press on it does something, and words to read while it does not. */
export function Line({ class: name, onPress, children }: { class: string; onPress: (() => void) | null; children: ComponentChildren }) {
  if (!onPress) return <div class={name}>{children}</div>;
  return (
    <button type="button" class={name} onClick={onPress}>
      {children}
    </button>
  );
}
