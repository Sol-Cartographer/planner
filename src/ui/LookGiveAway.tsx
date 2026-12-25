import { useState } from 'preact/hooks';

import type { Look } from '../settings.ts';
import { lookAsText, lookFromText } from './looktext.ts';

const PASTE_ID = 'focus-look-paste';

/** Copies the look as one line of text, and puts on one that was given. */
export function LookGiveAway({ look, onChange }: { look: Look; onChange: (changes: Partial<Look>) => void }) {
  const [text, setText] = useState('');
  const [said, setSaid] = useState('');
  const [mine, setMine] = useState<Look | null>(null);

  const copy = async () => {
    const line = lookAsText(look);
    try {
      await navigator.clipboard.writeText(line);
      setSaid('Copied. Send it to anyone who has Focus.');
    } catch {
      setText(line);
      setSaid('It could not be copied for you. It is in the field, to copy by hand.');
    }
  };

  const paste = (event: Event) => {
    event.preventDefault();
    const given = lookFromText(text);
    if (given) {
      setMine(look);
      onChange(given);
      setText('');
    }
    setSaid(given ? 'That look is on.' : 'There is no look in that, so nothing was changed.');
  };

  const putBack = () => {
    if (mine) onChange(mine);
    setMine(null);
    setSaid('Yours is back.');
  };

  return (
    <>
      <p class="focus-small">One line of text with the design, colours, buttons and font. Text size, the timer and what you see stay your own.</p>
      <button type="button" class="focus-key" onClick={() => void copy()}>
        Copy this look
      </button>
      <form class="look__field" onSubmit={paste}>
        <label class="focus-legend" for={PASTE_ID}>
          Paste a look
        </label>
        <div class="look__paste">
          <input id={PASTE_ID} class="focus-input" type="text" autocomplete="off" value={text} onInput={(event) => setText(event.currentTarget.value)} />
          <button type="submit" class="focus-key">
            Put it on
          </button>
        </div>
      </form>
      <p class="look__said" role="status">
        {said}
        {mine && (
          <button type="button" class="focus-link" onClick={putBack}>
            Put mine back
          </button>
        )}
      </p>
    </>
  );
}
