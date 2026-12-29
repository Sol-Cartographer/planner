# Changelog

## 0.10.0

- **Empty your head.** Write down everything on your mind at once, in any order, or speak it into your phone's keyboard. If you
  have set up an assistant, it finds the tasks in it, each with a first step, a length and the date you said. "Suggest" shows
  them first, so that you can change a title or leave one out; "Do it for me" adds them at once. One Undo takes all of it back.
- What became no task stays in the text, word for word. A task that is not made of your own words is dropped.
- Without an assistant, or when it cannot be reached, each line becomes a task.
- It is wherever a thought is caught, and a command. It makes tasks and puts none of them at a time of the day.

## 0.9.1

Update every device before you switch from one AI to another: 0.9.0 has a single key for all of them.

- **The shape you choose in Look holds for everything**: the cards, fields, tick boxes, sheets, the Day and the timer's bar, and
  not only for the large keys. "As designed" looks as it did.
- **Each AI has a key, a model and an address of its own.** There was one of each for all of them, so whoever switched from one
  company to another sent the old key to the new one. The key you have stays with the AI you had chosen; one that was typed
  before "None" was chosen is dropped, because nobody can say whose it was.
- The README says where setting up the ringing on an iPhone is easy to miss.
- In the iPhone app, a thought that was sent while its folder could not be reached is shown once the folder is back.

## 0.9.0

- **Your iPhone can ring for what you planned while Obsidian is closed**, on silent too. Focus keeps a list of what has to ring,
  and one shortcut makes reminders of it in Apple's Reminders. It is off until you turn on "Ring while Obsidian is closed" in the
  settings; the README says how to set it up. No app, no account and no fee, but the titles are then in Reminders as well.
- When something you planned is not set to ring, the Day says so, with a key that sets it.
- On days when nothing is planned it can send one small step to begin with. After three days it keeps quiet until you look in.
- On a phone, Obsidian's floating bar no longer covers the lowest keys, such as "Plan it", "Done" and "Save".
- This repo also holds an iPhone app over the same notes, for people without Obsidian. It has only run in Apple's simulator.

## 0.8.0

- **"Keep going" grows with you.** It offered 25 minutes to everybody. Now it begins with ten, offers a little more when that
  goes well and a little less when it was too long, and says nothing about either. Set a length of your own in the settings,
  and that is what it offers.
- **A thought caught while the timer runs leads straight back to your step.** The card says "Kept. Back to" and the step, and
  nothing else moves. When the time is up, the win screen shows once what you caught on the way, so that you can let go of
  what was only passing. What you leave alone is kept.
- **A long title can be read whole in the pencil.** Its field grows with the words, as the one for a thought does, and so does
  the one for the first tiny step.
- Obsidian's tips no longer lie over the words in Focus, nor stay on the screen when a sheet has closed.
- In a docked pane, Obsidian's status bar no longer covers the foot of the page or of a sheet, and Look fits a very narrow one.
- "Make a table of my tasks" has a column that says when a task that is away is back. A table you have already stays as it is.
- With Focus open in two tabs, a start pays once and not twice.
- `tools/install.sh` shows the line to copy when it cannot find your vault.

A device that still runs an older version goes on offering 25 minutes, and nothing is lost by it.

## 0.7.0

Update every device before you let a task come back: an older version finishes such a task for good.

- **Things that come back.** The plants, the bins, the rent: a task can come back every day, week, month or year, or every so
  many of them. Choose it with the pencil on its card, or type `comes-back: every 2 weeks` in its note. Finishing it puts it
  away until the next time, with its mini tasks open again. Without a date that counts from the day you did it, and a date
  moves on, also one on the 31st. However long you leave it, it is one card, and nothing says that it was missed.
- **Done today.** What you finished today, and when, for when you wonder whether you took your pills already. Beside each
  stands "Open again". A card that is back the same day says when it was done last.
- **Undo for a finish.** The line that says "Finished." has an Undo now, as the one for "Not today" has.
- **Any length.** Type any number of minutes, from one minute to eight hours, for a task, for time set aside and for an
  appointment.
- **Start runs as long as you say.** It begins with five minutes. Set another length for every task in the settings, or for
  one with the pencil on its card.
- **The field for a thought grows** with what you type, up to four lines, so that you still see how it began.
- **The island goes on.** A finished one stays on the horizon, and the next begins.
- **"It is all finished" is the large key** once every mini task is ticked.
- **A double tap does what one tap does.** Its second half no longer presses what has come to lie under your finger
  meanwhile: the next card, a sheet, or the screen behind one.
- **A new card shows itself from its title**, and "Finished" with its Undo is in sight, however far down you had scrolled.
  What you unfold in the pencil comes into sight, too.
- **"Did you get to it?"** names the step you started on, and "Put away · see all" opens at what is put away.
- A field stays readable while you type in it, whichever of Obsidian and Focus is the light one, and after a start of
  Obsidian its status bar no longer covers Undo.
- A due date can be typed in one go, also where dates begin with the year.
- Look says what a design, a colour or a font is like, and no longer who drew it.
- `tools/install.sh` puts the newest release into a vault. With `--build` it takes the folder it is in, as before.
- An iPhone app over the same notes is begun, in `src/app` and `ios`. It cannot be installed yet.

## 0.6.0

Update every device, and start Obsidian again on each, before you add mini tasks: an older version that is still
running can write over them. Focus now needs Obsidian 1.8.7 or later.

- **Mini tasks.** A task can hold a list of small ones. The card shows only the next one, with a box to
  tick; the whole list is one tap away. In the note they are ordinary checkboxes.
- **How urgent, from 1 to 10**, with words beside each number, and **about how long** a task takes. Both can
  be left out, and a length nobody gave is never shown.
- **Day, a new screen.** Two weeks of what has a time, what is planned and what is free. Set time aside
  for a task from its card or from a free stretch of the day, let Focus plan it, move it, or lay the rest
  of today out again from now. A reminder comes when a block begins.
- **Your own calendar beside the plan.** Paste the private address of a Google, Apple or Outlook calendar in
  settings. Focus only reads it, and nothing of it is written into a note.
- **Undo for whatever takes something away**: a mini task, a block, an appointment, a task let go.
- **Let go of a task** without calling it done. Its note goes to the trash.
- **Look has more to choose from.** Match Obsidian's own colours and fonts, make a theme from three colours, give
  the light and the dark a theme each, use any font by its name, change the text size, and switch off
  the parts you do not use. A look can be copied and given away. `docs/theming.md` is for CSS snippets.
- **Commands** for everything a card can do, so each can have a hotkey, and "Make a table of my tasks" for
  Obsidian's Bases.
- **What you write in a note is yours.** Every change now touches only the words it is about, in the note as it
  is at that moment. Before, an open tab could write over a change made in the note meanwhile. The
  line from the win screen has a property of its own, `pick-up`; earlier versions kept it in the
  body of the note.
- **A start is not lost for asking.** After "I'm stuck", "Another" or "Not yet", the next start on that task that
  day pays what the first would have.
- **What you typed stays.** What is in a card's sheet or on the win screen is saved while you type, each time you pause,
  and when you leave or quit Obsidian. A half typed thought waits in the field, on whatever screen you come back to,
  until you catch it or take it out.
- **An assistant never costs you a word.** A thought is saved before the assistant is asked, and after twenty seconds
  without an answer it becomes a task as you typed it. Words that the new title leaves out stand in the note.
- **A double tap no longer runs past the next screen.** For a second after the large key changes what it does, a
  press on it does nothing.
- **Everything put away can be reached** in Full, Sill and Brace, eight at a time, by the day it comes back.
- Focus can be used by keyboard alone, and says aloud to a screen reader what happened to a card. Not yet tried
  with a real screen reader.
- Settings changed on one device are no longer written over by another that was open, and Focus follows its
  folder when you rename it.

## 0.5.0

- **Your next card on the Home Screen.** Focus keeps a note, `next.md`, that names the card in
  hand and its first step, for Obsidian's own "View a note" widget on iPhone to show. It never
  shows a count, a date or anything overdue. The README's iPhone section says how to add it.

## 0.4.0

The vault tidy: Focus keeps its own folder in order, so your graph and search stay yours.

- **Finished tasks move to `archive/`.** The note moves whole, under the same name, the moment the
  task is finished. To reopen one, clear its `done` property; Focus puts it back under `tasks/`.
- **The log is one note per month**, with a heading per day, written in plain words so it never
  makes a link or a tag.
- **One question before anything that already exists is moved.** It says how many finished notes
  and daily logs there are and that nothing is deleted. "Not now" leaves everything alone and is
  asked again at most once per version; the command "Tidy the Focus folder" asks whenever you like.
- Focus never changes Obsidian's own settings. The README describes the two that hide the archive
  and the log from search and the graph.
- **Look is always in reach.** Every design shows it in its first screen (in Folio it was only at
  the foot of the page), and the command "Focus: Look" opens it from anywhere.

## 0.3.0

- **Keep going.** The win screen offers 25 more minutes on the same card, counted and paid like a
  start. Stopping at the win is still a win.
- **The timer goes by the real clock and is kept in the vault.** Reopen Obsidian, on either
  device, and it shows the true time left.
- **"Did you get to it?"** A timer that ended while you were away asks once, and takes your word:
  yes pays and shows the win screen, "Not yet" puts the card back without comment. This replaces
  setting the card aside in silence.
- **The clock is three switches** in the Look sheet: minutes, seconds and the progress line, all
  on to begin with. They replace "Quiet clock".
- **`obsidian://focus`** opens Focus from a Home Screen icon or a Shortcut, and with `capture=`
  adds a thought.
- **Optional, for iPhone:** name an Apple Shortcut in settings and Start hands it the timer's
  length, so the phone's own Clock can ring while Obsidian is paused.
- In Full, a card that is running or being asked about offers a way back to it, not a dead key.

## 0.2.1

Every design was walked from an empty planner, at phone width and in a wide pane, and what that
turned up is fixed.

- Choosing a later card no longer makes the cards before it vanish for the day.
- Keys appear only when they can do something: no second Capture on an empty planner, no greyed
  "I'm stuck" or "Another". "One more" is offered whenever something is left to bring in.
- The large key no longer reads "Catch it" where it could only close the capture sheet. Capture
  opened in place (Instrument, Sill) has a Close, and Escape closes any open panel.
- Undo appears after putting off the last card, and goes once it would undo something else.
- Full uses the whole pane, from a narrow sidebar to a wide window, and opens at its top.
- Putty is readable on every design. Themes are now also tested for text on the page ground, and
  nothing is dimmed while the timer runs.
- A chosen button shape reaches Folio's Start bar; chosen fonts draw figures that read as figures.
- Long unbroken titles wrap; nothing scrolls sideways at 280px; small links have a full-size
  touch area; a sheet's title and Close stay put while it scrolls.
- Truthful words: the empty message when everything is put away, the island's next line, the
  status after editing a card.

## 0.2.0

- Three more designs, each drawn from a blank page: Folio, Sill and Brace.
- Nine more colour themes, three made for each new design (twenty-five in all).
- Button shape and font are now separate choices in the Look sheet, nine of each. A theme brings
  its own font, which can be overridden.
- The screen says how long there is until the next fixed thing today.
- A card says why it is first when it has no reason of its own.

## 0.1.1

- Every captured thought becomes a task at once; the main key saves what is being typed.
- "Already done", "Not today" (back tomorrow, with Undo) and editing a card in place.
- First steps chosen from the task's opening verb when no assistant is set up.
- "Another" never returns to a finished card and is not counted as avoidance.
- Full mode lists everything put away and has a form for appointments.
- New command: "Send this line to Focus", with a link back to the note.

## 0.1.0

- First test version: Calm and Full modes, three designs, sixteen themes, an optional assistant,
  reminders while Obsidian is open.
