/** What Focus finds around it. Asked for again at every draw, so it follows whatever changes there. */
export interface Surroundings {
  dark: boolean;
  /** The theme of the app Focus runs in, or null where there is none to match. */
  theme: AppTheme | null;
}

/** An app's own theme, with every colour as `#RRGGBB` and every font as a CSS font list. */
export interface AppTheme {
  page: string;
  card: string;
  key: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  interfaceFont: string;
  textFont: string;
  monospaceFont: string;
}

/** For an app that says nothing about itself. Dark, as Focus's own first theme is. */
export const UNKNOWN_SURROUNDINGS: Surroundings = { dark: true, theme: null };
