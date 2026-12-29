import type { ComponentChildren, RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

import { STUCK_LABELS } from '../core/stuck.ts';
import type { Energy, StuckReason } from '../core/types.ts';
import type { OfferedAction, SmallKey } from './calm/keys.ts';
import type { CalmModel } from './calm/model.ts';
import { FEELINGS, feelingName } from './format.ts';
import { GrowingField } from './GrowingField.tsx';
import type { FocusSession, Sheet } from './session.ts';

/**
 * Small pieces shared by every layout. Each layout arranges and styles them
 * its own way; the behaviour is the same everywhere.
 */

const ENERGIES: ReadonlyArray<{ id: Energy; label: string; cards: number }> = [
  { id: 'low', label: 'Low', cards: 1 },
  { id: 'normal', label: 'Normal', cards: 2 },
  { id: 'strong', label: 'Strong', cards: 3 },
];

const STUCK_ORDER: readonly StuckReason[] = ['unclear', 'tooBig', 'scared', 'noEnergy'];

/** Low, Normal or Strong. The choice sets how many cards today's run holds. */
export function EnergyPicker({ energy, onChange }: { energy: Energy; onChange: (energy: Energy) => void }) {
  return (
    <div class="focus-energy" role="group" aria-label="Energy today">
      {ENERGIES.map((option) => (
        <button
          type="button"
          class="focus-key focus-energy__key"
          aria-pressed={energy === option.id}
          onClick={() => onChange(option.id)}
        >
          <span class="focus-energy__lamp" aria-hidden="true" />
          <span>{option.label}</span>
          <span class="focus-energy__cards" aria-label={`${option.cards} ${option.cards === 1 ? 'card' : 'cards'}`}>
            {option.cards}
          </span>
        </button>
      ))}
    </div>
  );
}

/** The four answers to "What is in the way?". */
export function StuckOptions({ onChoose }: { onChoose: (reason: StuckReason) => void }) {
  return (
    <div class="focus-stuck">
      {STUCK_ORDER.map((reason) => (
        <button type="button" class="focus-stuck__option" onClick={() => onChoose(reason)}>
          <span>{STUCK_LABELS[reason].label}</span>
          <span class="focus-legend">{STUCK_LABELS[reason].hint}</span>
        </button>
      ))}
      <p class="focus-small">Each answer changes the card. None of them is the wrong one.</p>
    </div>
  );
}

/** One field and a Save key. Catching a thought asks for no decisions. */
export function CaptureForm({ model: { state, session } }: { model: CalmModel }) {
  const field = useRef<HTMLTextAreaElement>(null);
  // A layout effect focuses the field before the next paint, so typing straight after the press loses nothing.
  useLayoutEffect(() => field.current?.focus(), []);

  const submit = (event: Event) => {
    event.preventDefault();
    void session.catchDraft();
  };

  return (
    <form class="focus-capture" onSubmit={submit}>
      <label class="focus-legend" for="focus-capture-input">
        Catch a thought
      </label>
      <div class="focus-capture__row">
        <GrowingField
          id="focus-capture-input"
          words={state.draft}
          onType={(words) => session.setDraft(words)}
          placeholder="Anything on your mind"
          field={field}
        />
        <button type="submit" class="focus-key focus-key--accent">
          Save
        </button>
      </div>
      <p class="focus-small">There is nothing to decide now. It becomes a task.</p>
      <HeapLink session={session} />
    </form>
  );
}

/** From a field for one thought to the one for everything at once. */
export function HeapLink({ session }: { session: FocusSession }) {
  return (
    <button type="button" class="focus-link heap__link" onClick={() => session.openHeap()}>
      Empty your head
    </button>
  );
}

/**
 * Capture drawn in place, for the designs that show it in their own layout.
 * There every key in reach saves, so leaving without saving needs a way of its
 * own. What was typed is kept for the next time capture is opened.
 */
export function CaptureInPlace({ model }: { model: CalmModel }) {
  return (
    <>
      <CaptureForm model={model} />
      <button type="button" class="focus-link focus-capture__close" onClick={() => model.session.closeSheet()}>
        Close
      </button>
    </>
  );
}

/** Five choices for how something feels, or is expected to feel. */
export function FeelingScale({
  label,
  note,
  value,
  onChange,
}: {
  label: string;
  note?: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  return (
    <div class="focus-scale" role="group" aria-label={label}>
      <span class="focus-legend">{label}</span>
      {note && <span class="focus-small">{note}</span>}
      <div class="focus-scale__row">
        {FEELINGS.map((feeling) => (
          <button
            type="button"
            class="focus-scale__choice"
            aria-pressed={value === feeling.value}
            onClick={() => onChange(feeling.value)}
          >
            {feeling.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * A plain key for something the model offers beside the large key: its label over its hint.
 * It is never the accent and never the largest, so "Keep going" cannot outshine stopping at a
 * win, and "Not yet" is as easy to press as the yes it stands beside.
 */
export function OfferedKey({ action }: { action: OfferedAction }) {
  return (
    <button type="button" class="focus-key focus-offer" onClick={action.run}>
      <span>{action.label}</span>
      {action.hint && <span class="focus-offer__hint">{action.hint}</span>}
    </button>
  );
}

/** Asked once, before a dreaded task, so the guess can later be set beside how it really felt. */
export function ExpectedScale({ model }: { model: CalmModel }) {
  const { card, session, state } = model;
  if (!card?.dreaded || state.phase !== 'card') return null;
  const task = state.tasks.find((t) => t.id === card.task.id) ?? card.task;
  if (task.expected !== null) return null;
  const lastTime = task.felt === null ? '' : `Last time: ${feelingName(task.felt)?.toLowerCase()}.`;
  return <FeelingScale label="How bad do you expect it to feel?" note={lastTime} value={null} onChange={(v) => void session.expect(v)} />;
}

/** The way to everything that can be changed about a card, while it waits. Each design has a class of its own for it. */
export function Pencil({ model: { card, session, state }, class: name }: { model: CalmModel; class: string }) {
  if (!card || state.phase !== 'card') return null;
  return (
    <button type="button" class={name} aria-label="Edit this card" title="Edit this card" onClick={() => void session.openAbout('edit', card.task.id)}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
      </svg>
    </button>
  );
}

/** Takes the keyboard into a sheet, and keeps it and a screen reader from the page behind while the sheet is up. */
function useOnlyThisSheet(sheet: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const panel = sheet.current;
    const page = panel?.closest('.focus')?.querySelector<HTMLElement>('.focus__scroll');
    if (!panel || !page) return;
    page.inert = true;
    // A sheet that begins with a field has put the keyboard there already.
    if (!panel.contains(panel.ownerDocument.activeElement)) panel.focus({ preventScroll: true });
    return () => {
      page.inert = false;
    };
  }, [sheet]);
}

/**
 * A panel that rises from the bottom of the pane. Tapping outside it closes it; Escape does too, for
 * every sheet at once, in `useCalm`. A sheet with a Done key of its own has no Close beside it: two
 * words for one thing would make one of them look like a way to lose what was typed.
 */
export function BottomSheet({
  title,
  name = title,
  hasDone = false,
  onClose,
  children,
}: {
  title: string;
  /** What a screen reader calls it, where several sheets have the same title. */
  name?: string;
  hasDone?: boolean;
  onClose: () => void;
  children: ComponentChildren;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useOnlyThisSheet(panel);
  return (
    <div class="focus-sheet">
      <div class="focus-sheet__backdrop" aria-hidden="true" onClick={onClose} />
      <div ref={panel} class="focus-sheet__panel" role="dialog" aria-label={name} tabIndex={-1}>
        <div class="focus-sheet__head">
          <h2 class="focus-sheet__title">{title}</h2>
          {!hasDone && (
            <button type="button" class="focus-link" onClick={onClose}>
              Close
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

/** The stuck and capture sheets, for the layouts that show them as sheets. */
export function CalmSheets({ model }: { model: CalmModel }) {
  const { session } = model;
  const sheet: Sheet | null = model.state.sheet;
  if (sheet === 'stuck') {
    return (
      <BottomSheet title="What is in the way?" onClose={() => session.closeSheet()}>
        <StuckOptions onChoose={(reason) => void session.stuck(reason)} />
      </BottomSheet>
    );
  }
  if (sheet === 'capture') {
    return (
      <BottomSheet title="Capture" onClose={() => session.closeSheet()}>
        <CaptureForm model={model} />
      </BottomSheet>
    );
  }
  return null;
}

const SMALL_KEY_LABELS: Record<SmallKey, string> = { stuck: "I'm stuck", another: 'Another', capture: 'Capture' };

function pressSmallKey(key: SmallKey, session: FocusSession): void {
  switch (key) {
    // In the designs that open stuck and capture in place, the key stays beside its panel, so it also closes it.
    case 'stuck':
      return session.toggleSheet('stuck');
    case 'another':
      return void session.another();
    case 'capture':
      return session.toggleSheet('capture');
  }
}

/**
 * The small keys under the card. Only the keys that can do something are
 * drawn, and with none the row itself is left out, so a design must not keep a
 * frame around it for that case. A design that gives one of the keys a place
 * of its own passes the ones it wants here as `keys`.
 */
export function SecondaryActions({ model, keys = model.smallKeys }: { model: CalmModel; keys?: SmallKey[] }) {
  if (keys.length === 0) return null;
  return (
    <div class="focus-actions">
      {keys.map((key) => (
        <button key={key} type="button" class="focus-key" onClick={() => pressSmallKey(key, model.session)}>
          {SMALL_KEY_LABELS[key]}
        </button>
      ))}
    </div>
  );
}
