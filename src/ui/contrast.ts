/** Colours as numbers: how well two can be told apart, and what lies between them. Every colour is `#RRGGBB`. */

type Rgb = [red: number, green: number, blue: number];

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as Rgb;
}

/** Relative luminance as WCAG 2 has it, from 0 for black to 1 for white. */
export function luminance(hex: string): number {
  const [red, green, blue] = toRgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Contrast ratio between two colours, from 1 for the same one to 21 for black on white. */
export function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

/** `from` with a share of `to` in it, from 0 to 1, as CSS mixes them with `color-mix(in srgb, …)`. */
export function mix(from: string, to: string, share: number): string {
  const [red, green, blue] = toRgb(from);
  const [toRed, toGreen, toBlue] = toRgb(to);
  const mixed = [red + (toRed - red) * share, green + (toGreen - green) * share, blue + (toBlue - blue) * share];
  return `#${mixed.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
