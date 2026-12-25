/** What the app keeps of its own, outside the notes: one JSON text that the phone holds. */

import { withDefaults } from '../settings.ts';
import type { Settings } from '../settings.ts';

export interface AppSettings extends Pick<Settings, 'look' | 'dayStart' | 'hardStop' | 'tidy'> {
  /** Whether the phone's own calendar is shown beside the plan. */
  showsCalendar: boolean;
  /** "Not now" to the question about pings, which is not asked again. */
  pingsPutOff: boolean;
  /** The half typed thought, so that it is there again after the phone has ended the app. */
  draft: string;
}

/** The settings in a saved text, with the usual ones for whatever it does not say. A text that cannot be read says nothing. */
export function settingsFrom(text: string | null): AppSettings {
  const saved = savedIn(text);
  const { look, dayStart, hardStop, tidy } = withDefaults(saved);
  const { showsCalendar = false, pingsPutOff = false, draft = '' } = saved;
  return { look, dayStart, hardStop, tidy, showsCalendar, pingsPutOff, draft };
}

function savedIn(text: string | null): Partial<AppSettings> {
  try {
    return (JSON.parse(text ?? '') ?? {}) as Partial<AppSettings>;
  } catch {
    return {};
  }
}
