/** What the app keeps of its own, outside the notes: one JSON text that the phone holds. */

import type { Ping } from '../core/pings.ts';
import type { Day } from '../core/types.ts';
import { withDefaults } from '../settings.ts';
import type { Settings } from '../settings.ts';

export interface AppSettings extends Pick<Settings, 'look' | 'heapWay' | 'dayStart' | 'hardStop' | 'startMinutes' | 'keepGoingMinutes' | 'tidy'> {
  /** Whether the phone's own calendar is shown beside the plan. */
  showsCalendar: boolean;
  /** The day until which "Not now" holds for the question about pings; blank when nobody has said it. */
  pingsPutOffUntil: Day;
  /** Whether a word comes on a day on which nothing else rings (`src/core/dailyword.ts`), and at what time. */
  dailyWord: boolean;
  dailyWordAt: string;
  /** The word a day that Later was pressed on last, with the day and time at which it comes again. */
  wordAgain: Ping | null;
  /** The half typed thought, so that it is there again after the phone has ended the app. */
  draft: string;
  /** The same for what is typed under "Empty your head". */
  heap: string;
}

/** The settings in a saved text, with the usual ones for whatever it does not say. A text that cannot be read says nothing. */
export function settingsFrom(text: string | null): AppSettings {
  const saved = savedIn(text);
  const { look, heapWay, dayStart, hardStop, startMinutes, keepGoingMinutes, tidy } = withDefaults(saved);
  const { showsCalendar = false, pingsPutOffUntil = '', dailyWord = true, dailyWordAt = '10:00', wordAgain = null, draft = '', heap = '' } = saved;
  const own = { showsCalendar, pingsPutOffUntil, dailyWord, dailyWordAt, wordAgain, draft, heap };
  return { look, heapWay, dayStart, hardStop, startMinutes, keepGoingMinutes, tidy, ...own };
}

function savedIn(text: string | null): Partial<AppSettings> {
  try {
    return (JSON.parse(text ?? '') ?? {}) as Partial<AppSettings>;
  } catch {
    return {};
  }
}
