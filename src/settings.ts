import type { AiSettings } from './ai/provider.ts';
import { NO_TIDY_CONSENT } from './core/tidy.ts';
import type { TidyConsent } from './core/tidy.ts';

/**
 * The home-screen designs. The first three follow the owner's brief for physical depth;
 * Folio and those after it were each drawn from a blank page.
 */
export type LayoutId = 'instrument' | 'lantern' | 'cove' | 'folio' | 'brace' | 'sill';

/** Everything about how Focus looks. Switchable at any time from the Look sheet. */
export interface Look {
  layout: LayoutId;
  /** A theme id from `ui/themes.ts`. */
  theme: string;
  /** A shape id from `ui/shapes.ts`, or `designed` to keep each design's own corners. */
  shape: string;
  /** A font id from `ui/fonts.ts`, `theme` to follow the theme's font, or `designed`. */
  font: string;
  clock: ClockLook;
}

/**
 * What the running timer shows: three switches, all on unless turned off. Seconds are a finer
 * reading of the minutes, so without minutes they are not shown either; `ui/format.ts` holds that rule.
 */
export interface ClockLook {
  /** The time left as numbers. */
  minutes: boolean;
  /** `04:59` when on; "5 min left" when off, for days when a ticking clock adds pressure. */
  seconds: boolean;
  /** Each design's own drawing of how far the timer has come. */
  line: boolean;
}

export interface Settings {
  look: Look;
  ai: AiSettings;
  /** Vault folder that holds Focus's notes. */
  folder: string;
  /** `HH:MM` before which nothing is planned. */
  dayStart: string;
  /** `HH:MM` after which nothing is planned; shown on the clock. */
  hardStop: string;
  /**
   * The name of an Apple Shortcut run when a timer starts on a phone or tablet, so it can ring at
   * the end while Obsidian is paused. Empty for none.
   */
  shortcut: string;
  /** What the person answered about tidying notes that already existed. */
  tidy: TidyConsent;
}

/** A look as an older version saved it: before 0.3.0 the clock was one switch, `quietClock`. */
type SavedLook = Partial<Look> & { quietClock?: boolean };
type SavedSettings = Partial<Omit<Settings, 'look' | 'tidy'>> & { look?: SavedLook; tidy?: Partial<TidyConsent> };

const DEFAULT_CLOCK: ClockLook = { minutes: true, seconds: true, line: true };

export const DEFAULT_SETTINGS: Settings = {
  look: { layout: 'instrument', theme: 'graphite', shape: 'designed', font: 'theme', clock: DEFAULT_CLOCK },
  ai: { provider: 'none', apiKey: '', model: '', baseUrl: '' },
  folder: 'Focus',
  dayStart: '08:00',
  hardStop: '17:30',
  shortcut: '',
  tidy: NO_TIDY_CONSENT,
};

/**
 * A saved look in today's shape. The old "Quiet clock" showed minutes without seconds, so a save
 * that had it on becomes seconds off. A save that already has the three switches is left as it is.
 */
export function migrateLook(saved: SavedLook | undefined): Partial<Look> {
  const { quietClock, ...look } = saved ?? {};
  if (look.clock !== undefined || quietClock !== true) return look;
  return { ...look, clock: { ...DEFAULT_CLOCK, seconds: false } };
}

/** Fills in anything missing from saved settings, so an older save keeps working after an update. */
export function withDefaults(saved: SavedSettings | null | undefined): Settings {
  const look = migrateLook(saved?.look);
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    look: { ...DEFAULT_SETTINGS.look, ...look, clock: { ...DEFAULT_CLOCK, ...look.clock } },
    ai: { ...DEFAULT_SETTINGS.ai, ...saved?.ai },
    tidy: { ...NO_TIDY_CONSENT, ...saved?.tidy },
  };
}
