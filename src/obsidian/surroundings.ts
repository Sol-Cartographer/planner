import type { AppTheme, Surroundings } from '../ui/surroundings.ts';

/** What Obsidian calls the things a look can match (docs.obsidian.md, Reference, CSS variables). */
const VARIABLES: Record<keyof AppTheme, string> = {
  page: '--background-primary',
  card: '--background-secondary',
  key: '--interactive-normal',
  border: '--background-modifier-border',
  text: '--text-normal',
  muted: '--text-muted',
  accent: '--interactive-accent',
  onAccent: '--text-on-accent',
  interfaceFont: '--font-interface',
  textFont: '--font-text',
  monospaceFont: '--font-monospace',
};

let last: { said: string; surroundings: Surroundings } | null = null;

/** The theme Obsidian is showing. The screens ask at every draw, so it is worked out anew only when a variable has changed. */
export function obsidianSurroundings(): Surroundings {
  const { classList } = document.body;
  const style = getComputedStyle(document.body);
  const dark = classList.contains('theme-dark');
  const said = [dark, ...Object.values(VARIABLES).map((name) => style.getPropertyValue(name))].join();
  if (last?.said !== said) last = { said, surroundings: { dark, theme: themeOf(style, dark) } };
  return last.surroundings;
}

function themeOf(style: CSSStyleDeclaration, dark: boolean): AppTheme {
  const page = colourOf(VARIABLES.page, dark ? '#000000' : '#FFFFFF');
  const accent = colourOf(VARIABLES.accent, page);
  return {
    page,
    card: colourOf(VARIABLES.card, page),
    key: colourOf(VARIABLES.key, page),
    border: colourOf(VARIABLES.border, page),
    text: colourOf(VARIABLES.text, page),
    muted: colourOf(VARIABLES.muted, page),
    accent,
    onAccent: colourOf(VARIABLES.onAccent, accent),
    interfaceFont: style.getPropertyValue(VARIABLES.interfaceFont),
    textFont: style.getPropertyValue(VARIABLES.textFont),
    monospaceFont: style.getPropertyValue(VARIABLES.monospaceFont),
  };
}

/**
 * What a variable looks like over `under`, as `#RRGGBB`. A theme may say a colour in any way CSS knows, sums and
 * see-through ones included, so an element wears it and a single pixel is painted with what that comes to.
 */
function colourOf(variable: string, under: string): string {
  const wearer = document.body.appendChild(document.createElement('div'));
  wearer.style.color = `var(${variable})`;
  const colour = getComputedStyle(wearer).color;
  wearer.remove();

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const brush = canvas.getContext('2d') as CanvasRenderingContext2D;
  for (const layer of [under, colour]) {
    brush.fillStyle = layer;
    brush.fillRect(0, 0, 1, 1);
  }
  const [red = 0, green = 0, blue = 0] = brush.getImageData(0, 0, 1, 1).data;
  return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
