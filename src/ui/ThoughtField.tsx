import type { RefObject } from 'preact';

import type { FocusSession } from './session.ts';

/**
 * Where a thought is typed. It is as tall as the words in it, so that whoever types the end still sees the beginning. All the
 * same it is a field of one line, for the hands and for a screen reader: Enter catches the thought.
 */
export function ThoughtField({
  id,
  draft,
  session,
  field = null,
}: {
  id: string;
  draft: string;
  session: FocusSession;
  /** For a form that gives it the keyboard. */
  field?: RefObject<HTMLTextAreaElement> | null;
}) {
  return (
    <div class="focus-thought">
      <textarea
        id={id}
        ref={field}
        class="focus-input"
        // Every text area has this role, but Safari takes the next line only from one that says so.
        role="textbox"
        aria-multiline="false"
        rows={1}
        value={draft}
        placeholder="Anything on your mind"
        autocomplete="off"
        onBeforeInput={(event) => {
          // Enter, and whatever else would begin a new line. It is refused, or the browser would go on to scroll to the caret,
          // which is at the end of the page once the field is gone.
          if (event.inputType !== 'insertLineBreak') return;
          event.preventDefault();
          void session.catchDraft();
        }}
        onInput={(event) => session.setDraft(inOneLine(event.currentTarget))}
      />
      {/* The same words once more, unseen. They give the field its height, because not every Safari can do that by itself. */}
      <div class="focus-input" aria-hidden="true">
        {draft}
      </div>
    </div>
  );
}

/**
 * What the field says. As in any field of one line, pasted line breaks become spaces in it, those at the end of a paste
 * nothing, and the caret stays behind what was pasted.
 */
function inOneLine(field: HTMLTextAreaElement): string {
  if (field.value.includes('\n')) {
    const caret = field.selectionEnd;
    const before = field.value.slice(0, caret).replace(/\n+$/, '').replaceAll('\n', ' ');
    field.value = before + field.value.slice(caret);
    field.setSelectionRange(before.length, before.length);
  }
  return field.value;
}
