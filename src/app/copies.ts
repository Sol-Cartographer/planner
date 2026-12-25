/** A copy of the whole planner in one file: handed out, and brought back. */

import { shortDate, toDay } from '../core/dates.ts';
import { backupText, bringBack, notesIn } from '../store/backup.ts';
import type { Backup } from '../store/backup.ts';
import type { SessionState } from '../ui/session.ts';
import type { PhoneApp } from './phoneapp.ts';

/** Hands a copy to the share sheet, and tells in words what came of it: nothing when the person closed the sheet. */
export async function shareCopy({ phone, files, now }: PhoneApp): Promise<string> {
  const notes = await notesIn(files).catch(() => null);
  if (!notes) return 'Not everything could be read just now, so no copy was made.';
  const today = toDay(now());
  const sharing = phone.ask('copy.share', { name: `Focus ${today}.json`, text: backupText(notes, today) });
  return sharing.then((isShared) => (isShared ? 'Saved.' : ''), () => 'The copy could not be handed over just now.');
}

/** Makes the planner what the copy says. That can be undone until something else is changed. */
export async function bringBackCopy(app: PhoneApp, { made, notes }: Backup): Promise<void> {
  const before = await bringBack(app.files, notes);
  await app.open();
  const said = ({ tasks, blocks, appointments }: SessionState) => JSON.stringify([tasks, blocks, appointments]);
  const asBroughtBack = said(app.session.getState());
  app.session.offerUndo({
    line: `The copy of ${shortDate(made)} is back`,
    stands: (state) => said(state) === asBroughtBack,
    putBack: async () => {
      const isBack = await bringBack(app.files, before).then(() => true, () => false);
      await app.open();
      return isBack;
    },
  });
}
