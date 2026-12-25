# Roadmap

## Next, in order

1. **Done in 0.3.0:** "Keep going", the saved timer and its question, the clock switches, the
   `obsidian://focus` address and the Shortcut hand-off. None of it has run in Obsidian yet.
2. **Done in 0.4.0:** the vault tidy. Finished tasks move to `archive/`, the log is one note
   per month, one question before moving what already exists, and the README's section on
   Obsidian's "Excluded files" and the graph filter. None of the file moves has run in Obsidian.
   **Done in 0.5.0:** `next.md`, the card in hand as a note, for Obsidian's Home Screen widget.
   Not yet seen in the widget on a real phone.
3. **Try it for a week in the real vault**, on Mac and iPhone, and fix what that turns up. Log
   every opening, not only starts, so designs can be compared by the share of opens that reach
   Start within a minute.
4. **Things other people add.** One Apple Shortcut, run on a schedule, that copies a shared
   Reminders list and today's calendar into a file Focus reads on both devices (needs a rule
   against duplicates); and a setting for a published calendar address (`.ics`) fetched by the
   plugin. Obsidian itself cannot reach Reminders or Calendar.
5. **Parked and Let go.** A place for things that are not for now, which does not count toward
   dread, and a way to drop a task without finishing it.
6. **Real minutes.** After "Did you get to it?", an optional one-tap answer for how long it took,
   kept to correct estimates, never shown as a score.
7. **Live check of the assistant** with a real key, for each provider.
8. **A server, only if still wanted** after the above: reminders with Obsidian closed and a
   friend's nudges. It would reuse `src/core` unchanged.

## From the original Claude-hosted planner, not carried over

| Original feature | Here |
|---|---|
| A day laid out in time blocks, planned by the assistant | Built after all, by rules and with room around every block (owner, 24 Dec 2026); see `docs/decisions.md`. |
| A block timer with half-way check-ins and "10 minutes left" | A five-minute Start, then "Keep going" for 25. No check-ins. |
| A year of green squares, streaks | Replaced on purpose by the island, which cannot show a bad week. |
| Scores from 1 to 10 and "only three at 8 or more" | The person may rate urgency from 1 to 10, with words beside the number (owner, 24 Dec 2026). No limit on how many are high: dates and age decide between them. |
| Partner sharing, feed, nudges, focus together | Waiting for the hosted version. |
| iPhone widget, calendar-file export, menu-bar timer, floating window | Not built. The first two belong with the hosted version. |
| Big projects split into checkpoints | Mini tasks inside a task, ticked off one at a time (owner, 24 Dec 2026). |
| Repeating reminders | Not built; appointments are per day. |
| A two-week test with a daily overwhelm rating | Not built; the daily log records starts instead. |
| A microphone button | Not built; the keyboard's own dictation works in any field. |
| "Waiting on others" | Shown, with "Got it", but can only be set in the note's properties. |

## Ideas kept for later

- Tick the source line's checkbox when a task sent from a note is finished.
- A history view of finished days, for the person who wants to look back.
- A plainer onboarding card on first run.
- A card's own link to where the work is (a document, a draft), opened at Start.
- A kept card ("More to do") cannot be reopened the same day in Sill; Full lists it elsewhere.
- Appointments can be added but not removed or corrected from the screens.
- Putty's accent is faint as a drawn line on its new, lighter ground.
