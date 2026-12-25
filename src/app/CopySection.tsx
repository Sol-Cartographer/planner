import { useState } from 'preact/hooks';

import { shortDate } from '../core/dates.ts';
import { backupIn } from '../store/backup.ts';
import type { Backup } from '../store/backup.ts';
import { Section } from '../ui/lookcontrols.tsx';
import { bringBackCopy, shareCopy } from './copies.ts';
import type { PhoneApp } from './phoneapp.ts';

const WHAT_IT_IS = 'One file with everything in it, to keep somewhere safe or to take to another phone.';

/** Saves everything in one file, and brings such a file back once the person has read what that does. */
export function CopySection({ app }: { app: PhoneApp }) {
  const [said, setSaid] = useState('');
  const [picked, setPicked] = useState<Backup | null>(null);
  const say = (words: string, copy: Backup | null = null) => {
    setSaid(words);
    setPicked(copy);
  };

  const share = async () => {
    say('');
    say(await shareCopy(app));
  };

  const pick = async () => {
    say('');
    const text = await app.phone.ask('copy.pick');
    if (text === null) return;
    const copy = backupIn(text);
    if (!copy) return say('That file is not a copy of Focus, so nothing was changed.');
    say(`Everything here is replaced by the copy of ${shortDate(copy.made)}, and what is here now goes to the trash. You can undo it.`, copy);
  };

  const bringBack = (copy: Backup) => {
    say('');
    bringBackCopy(app, copy).catch(() => say('That could not be finished just now. Bring the copy back once more.'));
  };

  const bringKey = (words: string, onClick: () => void) =>
    app.session.isBusy ? (
      <p>One can be brought back once the timer or its win is done.</p>
    ) : (
      <button type="button" class="focus-key" onClick={onClick}>
        {words}
      </button>
    );

  return (
    <Section title="A copy" chosen="">
      <p class={said === '' ? 'focus-small' : undefined} role="status">
        {said || WHAT_IT_IS}
      </p>
      {picked ? (
        <>
          {bringKey('Bring it back', () => bringBack(picked))}
          <button type="button" class="focus-key" onClick={() => say('')}>
            Leave it
          </button>
        </>
      ) : (
        <>
          <button type="button" class="focus-key" onClick={() => void share()}>
            Save a copy
          </button>
          {bringKey('Bring one back', () => void pick())}
        </>
      )}
    </Section>
  );
}
