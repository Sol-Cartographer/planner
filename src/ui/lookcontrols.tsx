/** The pieces the sections of the Look sheet are made of. */

import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';

import { scrollTo, useMoving } from './scrolling.ts';
import type { ThemeTokens } from './themes.ts';

/** A heading that folds away what is under it, with what is chosen there said beside it, so that a closed one still tells. */
export function Section({ title, chosen, open = false, children }: { title: string; chosen: string; open?: boolean; children: ComponentChildren }) {
  const { move, onClickCapture } = useMoving();
  // The browser tells of a part that is open from the start as if somebody had unfolded it.
  const isFromStart = useRef(open);
  const bringIntoSight = ({ currentTarget: part }: { currentTarget: HTMLDetailsElement }) => {
    const sheet = part.closest<HTMLElement>('.focus-sheet__panel');
    if (sheet && part.open && !isFromStart.current) move(sheet, () => scrollTo(sheet, part));
    isFromStart.current = false;
  };

  return (
    <details class="look__section" open={open} onToggle={bringIntoSight} onClickCapture={onClickCapture}>
      <summary class="look__heading">
        <span class="look__title">{title}</span>
        <span class="focus-small">{chosen}</span>
      </summary>
      <div class="look__body">{children}</div>
    </details>
  );
}

/** One choice in a row of them; `style` lets it show itself, in its own shape or typeface. */
export function Option({
  label,
  chosen,
  title,
  style,
  onChoose,
}: {
  label: string;
  chosen: boolean;
  title?: string;
  style?: Record<string, string>;
  onChoose: () => void;
}) {
  return (
    <button type="button" class="look__option" aria-pressed={chosen} title={title} style={style} onClick={onChoose}>
      {label}
    </button>
  );
}

/** One switch with its name and a line saying what it does. The whole row is the target, not only the switch. */
export function Toggle({
  label,
  note,
  on,
  unavailable = false,
  onChange,
}: {
  label: string;
  note: string;
  on: boolean;
  unavailable?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label class="look__toggle" data-unavailable={unavailable}>
      <span>
        {label}
        <span class="focus-small">{note}</span>
      </span>
      <input type="checkbox" role="switch" checked={on} disabled={unavailable} onChange={(event) => onChange(event.currentTarget.checked)} />
    </label>
  );
}

/** One theme to choose, with a tiny picture of it: its card on its page, with its display and its accent. */
export function ThemeTile({
  name,
  note,
  colours,
  chosen,
  title,
  onChoose,
}: {
  name: string;
  note?: string;
  colours: ThemeTokens;
  chosen: boolean;
  title?: string;
  onChoose: () => void;
}) {
  return (
    <button type="button" class={note ? 'look__theme look__theme--wide' : 'look__theme'} aria-pressed={chosen} title={title} onClick={onChoose}>
      <span class="look__swatch" aria-hidden="true" style={{ background: colours.body, borderColor: colours.ground }}>
        <span style={{ background: colours.glass }} />
        <span style={{ background: colours.accent }} />
      </span>
      <span class="look__name">
        {name}
        {note && <span class="focus-small">{note}</span>}
      </span>
    </button>
  );
}
