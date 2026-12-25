# AGENTS.md: rules for any AI agent working in this repo

These add to the owner's global rules; they do not replace them. This is the only file that holds
rules for this project. Keep it short: detail lives in `docs/`, and is read only when needed.

## What this is

Focus is a calm planner that runs inside Obsidian, for someone with ADHD who procrastinates,
forgets, and avoids some tasks out of anxiety. The purpose comes first: making it easy to start
and safe to come back. Obsidian, the look and the game all serve that.

## Read in this order, and stop when you have enough

1. `docs/handoff.md`: where things stand right now and what is next.
2. `docs/architecture.md`: how the code is laid out and the rules it keeps.
3. `docs/decisions.md`: why it works the way it does. Check here before changing behaviour.
4. `docs/roadmap.md`: what is planned and what was left out on purpose.

Do not read the whole of `src/` to get oriented. Open the file you are changing and its test.

## Where things live

| Folder | What is in it |
|---|---|
| `src/core` | the rules, as pure functions with no Obsidian and no screen |
| `src/store` | where data is kept: the interface, the notes over any set of files, an in-memory one |
| `src/ai` | the optional assistant: one interface, one file per provider |
| `src/calendar` | reading a calendar the person has published as an `.ics` address |
| `src/ui` | the screens, the session that drives them, themes, shapes, fonts |
| `src/ui/calm` | one file per home-screen design |
| `src/styles` | one stylesheet per design, plus the shared ones |
| `src/obsidian`, `src/main.ts` | the only code that knows about Obsidian |
| `tests` | mirrors `src`, one or more test files per source file, split by subject |
| `preview` | the same screens in a browser on sample data |
| `tools` | scripts a person runs |
| `docs` | the four documents above |
| `council` | briefs to the outside advisors and their replies; on this machine only |

Nothing belongs at the top level except config and the three documents (`README.md`,
`CHANGELOG.md`, this file). Nothing this project needs lives outside this folder.

## Commands

```
npm test            # must pass before every commit
npm run check       # type-check, including unused code
npm run preview     # browser preview into build/preview (launch entry: focus-preview)
npm run build       # the plugin into build/plugin
tools/install.sh "<vault path>"
```

## How to work

- **Verify, then say.** A change is done when its test passes and, for anything on screen, when
  it has been looked at in the preview, starting from an empty planner (`?empty=1`) as a new
  person would. Say plainly what was not verified.
- **Rules before screens.** Behaviour goes in `src/core` or the session, with a test. Screens
  only draw and call.
- **Written for a person to review** (owner, 24 Dec 2026). Someone who has never seen this repo should
  be able to read a file in one go, follow it, and change it.
  - Plain names, plain control flow, small functions, one job per file, files under about 300 lines.
  - A comment says why, in a line or two, and only where the code cannot. Nothing is retold: not the
    code, not a decision already in `docs/`. Most helpers need none.
  - No layer, type or option with a single use that only adds a name; no guard against what cannot
    happen; no dead code, no TODOs.
  - A test is one sentence about behaviour and proves one thing. Where only the input varies, a table.
  - Before calling it done, read the whole diff as a stranger who has to approve it, and cut.
- **One source of truth.** A fact is written once: the plugin's name in `manifest.json`, a theme's
  colours in `src/ui/themes.ts`, a decision in `docs/decisions.md`.
- **Commit** one change at a time, small enough to review, in plain sentences saying what changed
  and why. Bump the version in `manifest.json` and `package.json` together, add a `CHANGELOG.md`
  entry, and publish a release whose tag is the bare version with `main.js`, `manifest.json` and
  `styles.css` attached.

## Architect and workers

- One **architect** chat plans, decides and checks. It hands each piece of work to a worker
  (a subagent, or its own chat for larger pieces) with a brief that names the files, the contract
  to read, what done looks like and what not to touch. Workers own separate files.
- The architect checks a worker's result itself (tests, preview) before calling it done.
- **Context stays under half.** Before a chat passes about 50% of its context, it updates
  `docs/handoff.md` and a new architect chat takes over from that file. Prefer handing a search or
  a build to a worker over reading files into the architect's own context.
- The outside advisors (Gemini Neon, GPT Astra) are asked sparingly: one brief per decision,
  filed in `council/` with the reply beside it.

## This repo is public

- Never commit `council/`, anything naming the owner, their vault, their friend or their other
  projects, or any key. Those folders are excluded in `.git/info/exclude`; keep it that way.
- Commits here use the GitHub no-reply address already set in this repo.
- The README is written for a stranger.
