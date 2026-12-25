# Theming Focus with CSS

You seldom need CSS. **Look**, at the top of every screen, has the themes, a match for Obsidian's own colours
and fonts, an accent and a theme of your own, any font by its name, the shape of the buttons and the text size.

For anything else, a CSS snippet can set the colours below. They all sit on one element, `.focus`, and nothing
Focus does reaches outside it. These names are kept: a snippet you write now goes on working.

## A small example

In Obsidian, open Settings, Appearance, and under "CSS snippets" open the folder. Save this there as
`focus.css`, reload the list and turn it on:

```css
/* A calm green for the Start key, and a darker one at night. */
.focus {
  --accent: #2e6b4f !important;
  --accent-ink: #ffffff !important;
}

.theme-dark .focus {
  --accent: #8fd1b0 !important;
  --accent-ink: #0c1f16 !important;
}
```

`!important` is needed because the theme you chose in Look is written on the same element.

## The colours

| Variable | What it is |
|---|---|
| `--ground` | the page, behind everything |
| `--body` | the card, and the sheets that rise over the page |
| `--well` | whatever is set into the card: fields, and the bed the keys lie in |
| `--key` | the keys |
| `--ink` | the words, on all four of those |
| `--muted` | the quieter words, on the same four |
| `--glass` | the display: the task in Instrument and Lantern, the sky in Cove, the passing light in Sill |
| `--glass-ink` | the words on the display |
| `--glass-muted` | the quieter words on the display |
| `--accent` | the Start key, the progress of the timer, and whatever is chosen |
| `--accent-ink` | the words on the accent |

Highlights, the sides of the keys, hairlines and shadows are worked out from these, so there is no need to
set them.

## Keeping it readable

In every theme of its own, Focus holds `--ink` and `--glass-ink` to a contrast of at least 7 to 1 with what is
behind them, and the other words to 4.5 to 1. It cannot check a snippet, so look at the quieter words after
changing a surface: they are the first to go.
