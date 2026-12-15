import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

import { STUCK_LABELS } from '../core/stuck.ts';
import type { Energy, StuckReason } from '../core/types.ts';
import type { CalmModel, OfferedAction, SmallKey } from './calm/model.ts';
import { rewardText } from './format.ts';
import type { FocusSession, Mode, Sheet } from './session.ts';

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

/** How a feeling is asked for: five plain choices, stored as 2 to 10. */
const FEELINGS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 2, label: 'Barely' },
  { value: 4, label: 'A bit' },
  { value: 6, label: 'Medium' },
  { value: 8, label: 'A lot' },
  { value: 10, label: 'Awful' },
];

/** The Calm / Full switch. The selected side sits on a raised thumb. */
export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div class="focus-switch" role="group" aria-label="Mode">
      {(['calm', 'full'] as const).map((option) => (
        <button
          type="button"
          class="focus-switch__side"
          aria-pressed={mode === option}
          onClick={() => onChange(option)}
        >
          {option === 'calm' ? 'Calm' : 'Full'}
        </button>
      ))}
    </div>
  );
}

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
export function CaptureForm({ capture }: { capture: CalmModel['capture'] }) {
  const input = useRef<HTMLInputElement>(null);
  // A layout effect focuses the field before the next paint, so typing straight after the press loses nothing.
  useLayoutEffect(() => input.current?.focus(), []);

  const submit = (event: Event) => {
    event.preventDefault();
    capture.save();
  };

  return (
    <form class="focus-capture" onSubmit={submit}>
      <label class="focus-legend" for="focus-capture-input">
        Catch a thought
      </label>
      <div class="focus-capture__row">
        <input
          id="focus-capture-input"
          ref={input}
          class="focus-input"
          type="text"
          value={capture.draft}
          placeholder="Anything on your mind"
          autocomplete="off"
          onInput={(event) => capture.setDraft(event.currentTarget.value)}
        />
        <button type="submit" class="focus-key focus-key--accent">
          Save
        </button>
      </div>
      <p class="focus-small">There is nothing to decide now. It is kept, and sorted later.</p>
    </form>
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
      <CaptureForm capture={model.capture} />
      <button type="button" class="focus-link focus-capture__close" onClick={() => model.session.closeSheet()}>
        Close
      </button>
    </>
  );
}

/** Five choices for how something feels, or is expected to feel. */
export function FeelingScale({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  return (
    <div class="focus-scale" role="group" aria-label={label}>
      <span class="focus-legend">{label}</span>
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
      <span class="focus-offer__hint">{action.hint}</span>
    </button>
  );
}

/**
 * Shown after a start or a finish: what was earned, and the ways on from here that are not the
 * large key: "It is all finished" and, beside it, "Keep going".
 */
export function WinPanel({ model }: { model: CalmModel }) {
  const { state, card, win, island, keepGoing } = model;
  return (
    <div class="focus-win">
      <span class="focus-legend">That counts</span>
      <p class="focus-win__reward">{state.reward ? rewardText(state.reward) : 'Done'}</p>
      <p class="focus-small">
        {state.reward ? `${state.reward.reason}. ` : ''}
        {island.nextLine} It stays built whatever tomorrow is like.
      </p>
      {card?.dreaded && <FeelingScale label="How did it actually feel?" value={win.felt} onChange={win.setFelt} />}
      <label class="focus-legend" for="focus-pick-up">
        Where do you pick this up? (optional)
      </label>
      <input
        id="focus-pick-up"
        class="focus-input"
        type="text"
        value={win.pickUp}
        placeholder="One line for next time"
        autocomplete="off"
        onInput={(event) => win.setPickUp(event.currentTarget.value)}
      />
      <div class="focus-win__ways">
        <button type="button" class="focus-key" onClick={win.finish}>
          It is all finished
        </button>
        {keepGoing && <OfferedKey action={keepGoing} />}
      </div>
    </div>
  );
}

/** Asked once, before a dreaded task, so the guess can later be set beside how it really felt. */
export function ExpectedScale({ model }: { model: CalmModel }) {
  const { card, session, state } = model;
  if (!card?.dreaded || state.phase !== 'card') return null;
  const task = state.tasks.find((t) => t.id === card.task.id) ?? card.task;
  if (task.expected !== null) return null;
  return <FeelingScale label="How bad do you expect it to feel?" value={null} onChange={(v) => void session.expect(v)} />;
}

/** A panel that rises from the bottom of the pane. Tapping outside it closes it; Escape does too, for every sheet at once, in `useCalm`. */
export function BottomSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}) {
  return (
    <div class="focus-sheet">
      <button type="button" class="focus-sheet__backdrop" aria-label="Close" onClick={onClose} />
      <div class="focus-sheet__panel" role="dialog" aria-label={title}>
        <div class="focus-sheet__head">
          <h2 class="focus-sheet__title">{title}</h2>
          <button type="button" class="focus-link" onClick={onClose}>
            Close
          </button>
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
        <CaptureForm capture={model.capture} />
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
