/** Pretends that Focus sits in Obsidian, by saying what a theme there says. */

const OBSIDIAN_FONTS = {
  '--font-interface': "'??', ui-sans-serif, -apple-system, system-ui, sans-serif",
  '--font-text': "'??', ui-sans-serif, -apple-system, system-ui, sans-serif",
  '--font-monospace': "'??', ui-monospace, Menlo, monospace",
};

/** Obsidian's own two themes, and an ugly one of the kind that communities make, with too little contrast. */
const THEMES: Record<string, { mode: 'light' | 'dark'; variables: Record<string, string> }> = {
  light: {
    mode: 'light',
    variables: {
      '--background-primary': '#ffffff',
      '--background-secondary': '#f6f6f6',
      '--background-modifier-border': '#e4e4e4',
      '--interactive-normal': '#e4e4e4',
      '--interactive-accent': 'hsl(calc(258 - 1), calc(88% * 1.01), calc(66% * 1.075))',
      '--text-normal': '#222222',
      '--text-muted': '#5c5c5c',
      '--text-on-accent': 'white',
      ...OBSIDIAN_FONTS,
    },
  },
  dark: {
    mode: 'dark',
    variables: {
      '--background-primary': '#1c1c1c',
      '--background-secondary': '#282828',
      '--background-modifier-border': '#333333',
      '--interactive-normal': '#333333',
      '--interactive-accent': 'hsl(258, 88%, 66%)',
      '--text-normal': '#dadada',
      '--text-muted': '#b3b3b3',
      '--text-on-accent': 'white',
      ...OBSIDIAN_FONTS,
    },
  },
  odd: {
    mode: 'dark',
    variables: {
      '--background-primary': 'hsl(95deg 12% 40%)',
      '--background-secondary': '#7d8a6b',
      '--background-modifier-border': 'rgba(0, 0, 0, 0.1)',
      '--interactive-normal': 'transparent',
      '--interactive-accent': 'color-mix(in srgb, gold, olive)',
      '--text-normal': '#a9b294',
      '--text-muted': 'rgba(255, 255, 255, 0.3)',
      '--text-on-accent': 'lemonchiffon',
      '--font-interface': "'Gill Sans', sans-serif",
      '--font-text': 'Papyrus, fantasy',
      '--font-monospace': "'Courier New', monospace",
    },
  },
};

export function pretendObsidian(name: string): void {
  const theme = THEMES[name];
  if (!theme) return;
  document.body.classList.add(`theme-${theme.mode}`);
  for (const [variable, value] of Object.entries(theme.variables)) document.body.style.setProperty(variable, value);
}

/** Lays a bar over the foot of the page, as Obsidian does in a docked pane, and tells the stylesheet of it, as the tab does there. */
export function pretendStatusBar(height: number): void {
  const bar = document.createElement('div');
  bar.style.cssText = `position: fixed; inset: auto 0 0; z-index: 9; height: ${height}px; background: #888`;
  document.body.append(bar);
  document.body.style.setProperty('--focus-status-bar', `${height}px`);
}
