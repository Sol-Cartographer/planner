import type { AiSettings } from './ai/provider.ts';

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
  /** Shows "4 min left" instead of a ticking seconds display, for days when a clock adds pressure. */
  quietClock: boolean;
}

export interface Settings {
  look: Look;
  ai: AiSettings;
  /** Vault folder that holds Focus's notes. */
  folder: string;
  /** `HH:MM` after which nothing is planned; shown on the clock. */
  hardStop: string;
}

export const DEFAULT_SETTINGS: Settings = {
  look: { layout: 'instrument', theme: 'graphite', shape: 'designed', font: 'theme', quietClock: false },
  ai: { provider: 'none', apiKey: '', model: '', baseUrl: '' },
  folder: 'Focus',
  hardStop: '17:30',
};

/** Fills in anything missing from saved settings, so an older save keeps working after an update. */
export function withDefaults(saved: Partial<Settings> | null | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    look: { ...DEFAULT_SETTINGS.look, ...saved?.look },
    ai: { ...DEFAULT_SETTINGS.ai, ...saved?.ai },
  };
}
