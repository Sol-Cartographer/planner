# Roadmap

## Next, in order

1. **Keep going after the first timer.** The owner liked the original's timer running while they
   worked. Today a Start is five minutes and then the win screen. Add "Keep going" there: a longer
   timer on the same card (25 minutes by default), counted and rewarded like a start.
2. **Try it for a week in the real vault**, on Mac and iPhone, and fix what that turns up. The
   log notes for each start how long the card waited and which design was showing; compare designs
   by the share of opens that reach Start within a minute.
3. **Capture from the iPhone lock screen**: an Apple Shortcut that appends a line to `tray.md`.
   Focus already turns those lines into tasks when it opens.
4. **Live check of the assistant** with a real key, for each provider. So far it is tested against
   stand-ins only.
5. **The hosted version** (on the owner's home server): reminders when Obsidian is closed, a
   friend who can add things and nudge, a shared calendar. It reuses `src/core` unchanged.

## From the original Claude-hosted planner, not carried over

| Original feature | Here |
|---|---|
| A day laid out in time blocks, planned by the assistant | Left out on purpose: back-to-back plans fail by mid-morning. Replaced by a run of one to three cards around real appointments. |
| A block timer with half-way check-ins and "10 minutes left" | A five-minute Start timer only. See item 1. |
| A year of green squares, streaks | Replaced on purpose by the island, which cannot show a bad week. |
| Scores from 1 to 10 and "only three at 8 or more" | Replaced by ranking the person never sees, and a line saying why a card is first. |
| Partner sharing, feed, nudges, focus together | Waiting for the hosted version. |
| iPhone widget, calendar-file export, menu-bar timer, floating window | Not built. The first two belong with the hosted version. |
| Big projects split into checkpoints | Not built. |
| Repeating reminders | Not built; appointments are per day. |
| A two-week test with a daily overwhelm rating | Not built; the daily log records starts instead. |
| A microphone button | Not built; the keyboard's own dictation works in any field. |
| "Waiting on others" | Shown, with "Got it", but can only be set in the note's properties. |

## Ideas kept for later

- Tick the source line's checkbox when a task sent from a note is finished.
- A history view of finished days, for the person who wants to look back.
- A plainer onboarding card on first run.
