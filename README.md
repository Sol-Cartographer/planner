# Focus

A calm planner that runs inside Obsidian, built for ADHD and for the tasks you
keep avoiding: one card at a time, a tiny first step, and an island that only
grows. This is an early test version.

## Install

Focus is not in Obsidian's plugin list yet, so it is installed with BRAT, a
plugin for trying plugins early. It works the same on Mac and iPhone.

1. In Obsidian, open Settings, then Community plugins. Turn community plugins
   on if they are off, choose Browse, and install and enable **BRAT**.
2. Open BRAT's settings, choose **Add beta plugin**, and paste
   `https://github.com/Sol-Cartographer/planner`.
3. Back in Community plugins, turn on **Focus**. Open it from the target icon
   in the ribbon, or with the command "Focus: Open".

To install by hand instead, download `main.js`, `manifest.json` and
`styles.css` from the latest release into `<your vault>/.obsidian/plugins/focus/`.

On an iPhone the steps are the same, in the Obsidian app. If your vault syncs
through iCloud and Focus is already installed on your Mac, it is already on the
phone: open the vault there, go to Settings, Community plugins, and turn it on.

## On an iPhone

This is about Focus inside the Obsidian app. There is also [an app of its own](#the-iphone-app).

- **One tap to open.** Focus answers to the address `obsidian://focus`. In the Shortcuts app,
  make a shortcut with the single action "Open URLs" set to that address and add it to the Home
  Screen. `obsidian://focus?capture=Call%20the%20bank` opens Focus and adds the thought, and
  `obsidian://focus?screen=day` opens the Day screen.
- **Your next card on the Home Screen.** Focus keeps a small note, `next.md` in its folder, that
  names the card in hand and its first step. Obsidian's own widget can show it: touch and hold
  the Home Screen, tap Edit, then Add Widget, choose Obsidian and "View a note", then touch and
  hold the new widget, choose Edit Widget and pick your vault and the note `next`. Tapping the
  widget opens the note; its last line, "Open Focus", opens the planner. The widget shows what
  Focus last wrote, so it changes when Focus has been open. Obsidian's widgets need iOS 18 or
  later and are not offered while "Require Face ID" is on in Obsidian's settings.
- **A timer that rings.** iOS pauses Obsidian when you leave it, so Focus cannot ring by itself.
  Make a shortcut, named for example `Focus bell`, that receives text and runs "Start Timer" for
  that many seconds. Put its name in Focus's settings under Timer. Start then hands it the
  timer's length and comes straight back; the phone's own Clock rings at the end.
- **Ringing for what you planned**, on silent too, while Obsidian is closed: [below](#ringing-while-obsidian-is-closed). It rings
  at a timer's end as well, and then you need no `Focus bell`.
- **Coming back.** The running timer is kept in the vault with its real start and end, so
  reopening Obsidian shows the true time left. If it ended while you were away, Focus asks once,
  "Did you get to it?", and takes your word.

### Ringing while Obsidian is closed

A plugin cannot ring while Obsidian is closed, but Apple's Reminders can. So Focus keeps a list of what has to ring: what you
planned, your appointments, a timer that runs. A shortcut, "Focus rings", makes reminders of it whenever you leave Obsidian on
the iPhone, and every morning. It costs nothing, and there is nothing to renew. The titles are then in Reminders, too.

It needs iOS 27.3 and Reminders in iCloud, and once a Mac with Node, where the shortcut is made. Download this repo there, and run
in its folder:

```
npm run shortcut
shortcuts sign --mode people-who-know-me --input "build/shortcut/Focus rings.shortcut" --output "Focus rings.shortcut"
```

An iPhone takes only a shortcut that Apple has signed. Then, once:

1. On the iPhone, open Obsidian afresh and turn on "Ring while Obsidian is closed" in Focus's settings.
2. Send `Focus rings.shortcut` to the iPhone by AirDrop, tap it, then "Set Up Shortcut". The question about the folder is easy
   to miss: tap the blue word, choose the folder where Focus keeps its notes (iCloud Drive, Obsidian, your vault, `Focus`), then
   "Open" and "Add Shortcut". If the first step of the shortcut says "Shortcuts" and not `Focus`, tap that word and choose again.
3. Tap "Edit". Beside each of the two automations, "Closed" and "5:00 AM", tap the round arrow and choose "Enabled". On some
   iPhones there is a switch called "Automation" instead: turn it on.
4. Open Obsidian once and leave it. Should the phone ask anything, answer "Always Allow".

A change that you make on the Mac rings once the iPhone has run the shortcut again. When something is not set, the Day says so,
with a key that sets it. A reminder that you tick off does not finish the task in Focus.

### A pause before an app that swallows you

A second shortcut, "Focus pause", waits at the door of the apps you choose. When you open one, the iPhone shows what is next in
Focus, the title and the first step, with two keys: "Go there" opens Focus, "Carry on" leaves you where you are. After that
it is quiet for ten minutes, whatever you chose and whichever of these apps you open. When nothing is waiting, nothing comes up.
It works while Obsidian is closed, changes none of your notes and counts nothing. All it remembers is until when it is quiet, in
the file `pause.txt` in Focus's folder.

While a timer runs, started on the phone or on another device, it says instead "Your time is still running." with the step
under it. "Back to it" takes you to the Home Screen, and the next opening is asked again. "I need it", or a tap beside the keys,
lets you in, and it stays quiet until that timer ends. It is an offer, not a lock.

`npm run shortcut` makes it together with "Focus rings". Sign it in the same way, with "Focus pause" in place of "Focus rings",
and send it to the iPhone. Then, once:

1. Tap the file, then "Set Up Shortcut". Choose the folder where Focus keeps its notes, as for "Focus rings", then "Next". Tap
   "Choose", pick the app that swallows you most, and add the shortcut.
2. Tap "Edit". The "+" beside the app adds another one. Tap the round arrow after "Opened" and turn on "Enabled".
3. Open one of the apps. The pause comes after about two seconds. Should the phone ask anything, answer "Always Allow" or "OK".

A tap beside the usual pause is "Carry on". It also comes when you unlock the phone with one of these apps in front.

To be rid of it for a while, switch the automation off in the same place. To be rid of it for good, delete the shortcut.

## What it does

- **Calm:** one card at a time, with a Start key, "I'm stuck", "Another" and "Capture". Start runs for five
  minutes, unless you set another length: for every task in the settings, or for one with the pencil on its card.
  "Keep going" then offers a short stretch more, and that grows with you, unless you set it yourself.
  "Already done" and "Not today" (back tomorrow) leave a card without a timer, and both have an Undo.
- **Mini tasks:** a task can hold a list of small ones. The card shows only the next, with a box to
  tick, and the whole list is one tap away.
- **Things that come back:** the plants, the bins, the rent. A task can come back every day, week or month, and without a
  date it counts from the day you did it. If it has a date, that moves on. However long you leave it, it is one card.
- **Done today:** what you finished today, and when, for when you wonder whether you took your pills already. Something
  finished by mistake can be opened again there, or taken back at once with Undo.
- **How urgent, how long, when due:** urgency goes from 1 to 10, with words beside each number, and a
  length can be given, down to a minute, or left out. Nothing has to be filled in: Focus also goes by dates and age.
- **Day:** two weeks of what has a time, what is planned and what is free. Tap free time to choose
  something for it, or let Focus plan the day and lay it out again when it went another way. A block
  that went by is never called missed.
- **Your own calendar:** paste the private address of a Google, Apple or Outlook calendar in Focus's
  settings, which say where to find it. Focus only reads it, and puts none of it in your notes. Obsidian itself
  keeps a picture of its last screen and a cache on the device, and an event can be in those.
- **Full:** today's run, everything with a time, start-by dates, how dreaded tasks really felt, the
  island, and everything put away.
- **Capture:** every thought is saved at once and becomes a task, and the card on screen does not move. While the timer
  runs, it leads you straight back to your step, and when you are done it shows once what you caught on the way, so that you
  can let go of what was only a passing thought.
- **Empty your head:** write down everything on your mind at once, in any order. Your assistant finds the tasks in it, and you
  look them over first or have them added at once. What became no task stays in the text, and one Undo takes all of it back.
  Without an assistant, each line becomes a task.
- **Look:** six designs, twenty-five themes, Obsidian's own colours or a theme of your own, one theme for
  the light and one for the dark, button shapes, fonts and text size. Parts you do not use can be
  switched off, and a look can be copied and given away. [docs/theming.md](docs/theming.md) says what a
  CSS snippet can change.
- **Undo** for whatever takes something away.
- **Reminders** while Obsidian is open: before and at each appointment, when a planned block begins, at
  the hard stop, and when a timer ends. On an iPhone they can [ring while it is closed](#ringing-while-obsidian-is-closed).
- **An assistant, if you want one:** Claude, OpenAI, Gemini or a local model, with your own key. It gives a
  new task its first step, length and date, and makes a step smaller when you are stuck. Without it,
  simple rules do that. What you typed is saved before it is asked, and every word of it stays in the note.
  Each thought you catch, a heap you have sorted, and the title and step of a card you are stuck on then go to the
  company you chose, or to your own machine. Nothing else does, and without an assistant nothing is sent.

## Working with your notes

- Each task is a note, and the title on a card opens it. Its fields are the note's properties and its
  mini tasks are ordinary checkboxes, so both can be changed in Obsidian too. Whatever else you write
  in a note stays exactly as you wrote it.
- **Send this line to Focus** (a command): put the cursor on a line of any note, or select some text. It
  becomes a task, your note is left as it was, and the card shows the way back to it.
- **Catch a thought** (a command): a small box from anywhere in Obsidian.
- **Make a table of my tasks** (a command): all open tasks as a table you can sort and edit, with
  Obsidian's Bases (1.10 or later). For a task that is away it says when it is back.
- **How often a task comes back** stands in its property `comes-back`, in plain words: `every day`, `every 2 weeks`,
  `monthly on the 1st`. To end it, choose "Never" where you edit the card, or fill in `done`.
- What a card can do is also a command, so it can have a hotkey: "Start, or I did it", "Already done",
  "Not today", "Break it up" and more.
- A line added to `tray.md` from outside, for example by an Apple Shortcut, becomes a task the next time
  Focus opens.

## Where your data lives

Plain notes in the vault, in the folder named in settings (default `Focus`):

| Note | Holds |
|---|---|
| `tasks/<title>.md` | one open task: its fields as properties, its mini tasks as checkboxes |
| `archive/<title>.md` | the same note once the task is finished, moved whole |
| `plan.md` | time set aside for tasks: `- 2026-12-24 14:00-14:45 [[Tax upload]]` |
| `appointments.md` | `- 2026-12-15 09:30-10:15 Team call`, one per line; the end may be left out |
| `tray.md` | thoughts that are not tasks yet, one bullet each: added from outside Focus, or waiting for the assistant |
| `island.md` | timber, stone, today's energy, and how long "Keep going" runs |
| `next.md` | what is next, in two lines, kept up to date for a Home Screen widget |
| `timer.md` | the timer that is running, with its real start and end; removed when it ends |
| `log/<month>.md` | what happened, a heading per day, in plain words with no links |
| `rings.json`, `rings-set.json` | what has to ring while Obsidian is closed, and what the shortcut has set of it, once you turn that on |
| `Tasks.base` | the table of open tasks, once you have asked for it |

## Keeping your graph and search your own

Focus keeps its notes in one folder and tidies after itself: a finished task's note moves from
`tasks/` to `archive/`, and the log is one note per month. To open a finished task again, clear
its `done` property; the note goes back to `tasks/` the next time Focus opens.

If you used an earlier version, Focus asks once before moving what is already there, and says
how many notes. Nothing is deleted: finished notes are moved, and each old daily log is copied
into its month before the emptied note goes to the vault's `.trash` folder. "Not now" leaves
everything as it is; the command "Focus: Tidy the Focus folder" asks again whenever you like.

Focus never changes Obsidian's own settings. Two of them, set by you, keep its notes out of
your way (replace `Focus` with your folder's name if you changed it):

- **Search and suggestions.** Settings, Files and links, Excluded files (under Advanced), Manage:
  add `Focus/archive` and `Focus/log`. Obsidian then hides those notes in search, the graph and
  unlinked mentions, and makes them less noticeable in the quick switcher and link suggestions.
  They stay in the vault and Focus still reads them.
- **Graph.** Open the graph, then Filters, and put `-path:Focus` in its search box. The graph
  then shows your notes without any of the planner's, open tasks included.

## The iPhone app

For people without Obsidian, and to ring while it is closed, Focus is also an iPhone app. Its notes are the same plain files,
which the Files app shows, or those in a folder that you pick. It has widgets, shows the timer on the Lock Screen and takes a
thought by voice. It is not in the App Store, and so far it has only run in Apple's simulator, never on an iPhone.

You can put it onto your own iPhone all the same, from a Mac with Xcode 27 and XcodeGen (`brew install xcodegen`). A free Apple
Account is enough. Download this repo, run `npm install` in it, connect the iPhone with a cable, unlock it and run
`npm run phone`. Where something is missing that only you can do, it says what and ends, and you run it again after that. The
first time there are a few such things: the iPhone has to trust the Mac, Developer Mode has to be on, you sign in to Xcode,
`codesign` asks for the Mac's password, and the iPhone, which has to be online for it, has to trust you as a developer.

An app that is signed for free opens for
[seven days](https://developer.apple.com/help/account/basics/about-your-developer-account). `npm run phone` says until when,
and running it again starts them anew. Your notes and settings stay, unless you delete the app. After the first time it needs no
cable if the iPhone and the Mac are in the same Wi-Fi. The team that signs the app is kept in `ios/signing.xcconfig`, which git
ignores. Delete that file to sign with another; its Focus is then a second app, without your notes.

## Working on it

```
npm install
npm test            # the rules, the notes, the session, the plugin over a stand-in for Obsidian
npm run check       # type-check
npm run preview     # builds the browser preview into build/preview
npm run build       # builds the plugin into build/plugin
npm run app         # builds the page of the iPhone app into build/app
npm run shortcut    # writes the shortcut that rings while Obsidian is closed
npm run ios         # builds the iPhone app for the simulator
npm run phone       # puts the iPhone app onto the iPhone that is connected to this Mac
tools/install.sh "<path to the vault>"          # puts the newest release into a vault
tools/install.sh --build "<path to the vault>"  # puts this folder there as it is, to try a change
```

Without a path, `tools/install.sh` shows the line to copy for each vault that Obsidian knows. Afterwards Obsidian goes on
running the copy it already loaded. Turn Focus off and on again under Settings, Community plugins, or quit Obsidian and
open it again, to run the new one.

[docs/architecture.md](docs/architecture.md) says how the code is laid out, and
[docs/decisions.md](docs/decisions.md) why Focus works the way it does.

Focus contains [Preact](https://preactjs.com) (MIT), [yaml](https://eemeli.org/yaml) (ISC) and
[ical.js](https://github.com/kewisch/ical.js) (MPL-2.0), unchanged. Their licences are at the end of `main.js`.

## Not built yet

Sharing with another person.
