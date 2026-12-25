import { TFile, getFrontMatterInfo, normalizePath, parseYaml, stringifyYaml } from 'obsidian';
import type { App } from 'obsidian';

import { toDay } from '../core/dates.ts';
import { newTask } from '../core/tasks.ts';
import { holdsId, otherShelf, withoutShadowed } from '../core/tidy.ts';
import type { Shelf, Shelves } from '../core/tidy.ts';
import type { SavedTimer } from '../core/timer.ts';
import type { Appointment, Block, Day, Progress, Task, TaskDraft } from '../core/types.ts';
import { carriedLines, dailyLogDays, logNoteName, withDayLines, withLogLine } from './lognote.ts';
import type { Store } from './store.ts';
import { noteIdForTitle, noteToTask, taskToNote, writeBody } from './tasknote.ts';
import type { TaskNote } from './tasknote.ts';
import {
  appointmentLine,
  frontmatterToProgress,
  frontmatterToTimer,
  parseAppointments,
  parseBlocks,
  parseTray,
  progressToFrontmatter,
  removeAppointmentLine,
  removeTrayLine,
  timerToFrontmatter,
  trayLine,
  withDayChanged,
  withLinesAtEnd,
} from './vaultnotes.ts';

/**
 * Focus's data as notes in an Obsidian vault.
 *
 *   <folder>/tasks/<title>.md    one note per open task, fields in frontmatter
 *   <folder>/archive/<title>.md  the same note once the task is finished
 *   <folder>/tray.md             captured thoughts, one bullet each
 *   <folder>/appointments.md     `- 2026-12-15 09:30-10:15 Team call`; the end may be left out
 *   <folder>/plan.md             time set aside for tasks: `- 2026-12-24 14:00-14:45 [[Tax upload]]`
 *   <folder>/island.md           timber, stone and today's energy
 *   <folder>/timer.md            the timer running now; there only while one runs
 *   <folder>/next.md             what is next, in plain words, for a Home Screen widget to show
 *   <folder>/log/<month>.md      what happened: a heading per day, one bullet each
 *
 * A task's `done` property says whether it is finished; which of the two folders its note is in
 * only follows that, so tasks are always read from both.
 *
 * Everything is plain Markdown the user can read, edit and link to. A task
 * note's own frontmatter keys and the lines of its body are updated in place,
 * so tags or anything else the user adds to a note are left alone.
 */
export class VaultStore implements Store {
  private readonly app: App;
  private readonly folder: () => string;

  /** `folder` is read on every use, so changing it in settings takes effect at once. */
  constructor(app: App, folder: () => string) {
    this.app = app;
    this.folder = folder;
  }

  /** The vault path of a task's note, for opening it: where it is now, or where it would be made. */
  taskPath(id: string): string {
    return this.taskFile(id)?.path ?? this.shelfPath('tasks', id);
  }

  async loadTasks(): Promise<Task[]> {
    const today = toDay(new Date());
    return Promise.all(
      this.taskFiles().map(async (file) => {
        const { frontmatter, body } = splitNote(await this.app.vault.read(file));
        return noteToTask(file.basename, frontmatter, body, today);
      }),
    );
  }

  async createTask(draft: TaskDraft, today: Day): Promise<Task> {
    const taken = new Set([...this.shelfIds('tasks'), ...this.shelfIds('archive')]);
    const task = newTask(draft, noteIdForTitle(draft.title, taken), today);
    await this.ensureFolder(this.path('tasks'));
    await this.app.vault.create(this.shelfPath('tasks', task.id), composeNote(taskToNote(task)));
    return task;
  }

  async saveTask(task: Task): Promise<void> {
    const note = taskToNote(task);
    const file = this.taskFile(task.id);
    if (!file) {
      await this.ensureFolder(this.path('tasks'));
      await this.app.vault.create(this.shelfPath('tasks', task.id), composeNote(note));
      return;
    }
    await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
      Object.assign(frontmatter, note.frontmatter);
    });
    await this.app.vault.process(file, (content) => withBody(content, task));
  }

  /**
   * Only the notes that sit directly on a shelf, because those are the only ones `moveTask` can
   * move. A note the person filed in a subfolder of `tasks/` is still read as a task and its name
   * still counts as taken, but it is never offered for a move that would fail.
   */
  async loadShelves(): Promise<Shelves> {
    return { tasks: this.namesDirectlyIn(this.path('tasks')), archive: this.namesDirectlyIn(this.path('archive')) };
  }

  /** Obsidian's own rename does the move, which is what keeps links to the note pointing at it. */
  async moveTask(id: string, shelf: Shelf): Promise<boolean> {
    const file = this.file(this.shelfPath(otherShelf(shelf), id));
    if (!file || holdsId(this.shelfIds(shelf), id)) return false;
    try {
      await this.ensureFolder(this.path(shelf));
      await this.app.fileManager.renameFile(file, this.shelfPath(shelf, id));
      return true;
    } catch {
      return false;
    }
  }

  async loadTray(): Promise<string[]> {
    return parseTray(await this.readOrEmpty(this.path('tray.md')));
  }

  async addToTray(thought: string): Promise<void> {
    await this.appendLine(this.path('tray.md'), trayLine(thought));
  }

  async removeFromTray(thought: string): Promise<void> {
    const file = this.file(this.path('tray.md'));
    if (file) await this.app.vault.process(file, (content) => removeTrayLine(content, thought));
  }

  async loadAppointments(from: Day, to: Day): Promise<Appointment[]> {
    return parseAppointments(await this.readOrEmpty(this.path('appointments.md')), from, to);
  }

  async addAppointment(appointment: Appointment): Promise<void> {
    await this.appendLine(this.path('appointments.md'), appointmentLine(appointment));
  }

  async removeAppointment(appointment: Appointment): Promise<void> {
    const file = this.file(this.path('appointments.md'));
    if (file) await this.app.vault.process(file, (content) => removeAppointmentLine(content, appointment));
  }

  async loadBlocks(from: Day, to: Day): Promise<Block[]> {
    return parseBlocks(await this.readOrEmpty(this.path('plan.md')), from, to);
  }

  /** Reading and writing are one step for Obsidian, so nothing can come between them. */
  async changeBlocks(day: Day, today: Day, change: (blocks: Block[]) => readonly Block[]): Promise<Block[]> {
    const plan = await this.changeNote(this.path('plan.md'), (content) => withDayChanged(content === '' ? PLAN_NOTE : content, day, today, change));
    return parseBlocks(plan, day, day);
  }

  async loadProgress(): Promise<Progress> {
    const { frontmatter } = splitNote(await this.readOrEmpty(this.path('island.md')));
    return frontmatterToProgress(frontmatter);
  }

  async saveProgress(progress: Progress): Promise<void> {
    const path = this.path('island.md');
    const file = this.file(path);
    const fields = progressToFrontmatter(progress);
    if (!file) {
      await this.ensureFolder(this.folder());
      await this.app.vault.create(path, composeNote({ frontmatter: fields, body: ISLAND_NOTE }));
      return;
    }
    await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
      Object.assign(frontmatter, fields);
    });
  }

  async loadTimer(): Promise<SavedTimer | null> {
    const { frontmatter } = splitNote(await this.readOrEmpty(this.path('timer.md')));
    return frontmatterToTimer(frontmatter);
  }

  async saveTimer(timer: SavedTimer): Promise<void> {
    const path = this.path('timer.md');
    const file = this.file(path);
    const fields = timerToFrontmatter(timer);
    if (!file) {
      await this.ensureFolder(this.folder());
      await this.app.vault.create(path, composeNote({ frontmatter: fields, body: TIMER_NOTE }));
      return;
    }
    await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
      Object.assign(frontmatter, fields);
    });
  }

  /** Deletes the note outright: it is Focus's own bookkeeping, and a copy in the trash for every timer would be litter. */
  async clearTimer(): Promise<void> {
    const file = this.file(this.path('timer.md'));
    if (file) await this.app.vault.delete(file);
  }

  /** The note is read first and left alone when it already says this, so it is not written, or synced, for nothing. */
  async saveNext(text: string): Promise<void> {
    const path = this.path('next.md');
    if ((await this.readOrEmpty(path)) === text) return;
    await this.changeNote(path, () => text);
  }

  async appendLog(day: Day, line: string): Promise<void> {
    await this.changeNote(this.monthLogPath(day), (text) => withLogLine(text, day, line));
  }

  async loadDailyLogs(): Promise<Day[]> {
    return dailyLogDays(this.namesDirectlyIn(this.path('log')));
  }

  /**
   * The day's note goes to the vault's own `.trash` folder, whatever the person chose for deleted
   * files, so it can always be brought back; and only once its lines are safely in the month's note.
   */
  async mergeDailyLog(day: Day): Promise<boolean> {
    const file = this.file(this.path('log', `${day}.md`));
    if (!file) return false;
    try {
      const lines = carriedLines(await this.app.vault.read(file));
      if (lines.length > 0) await this.changeNote(this.monthLogPath(day), (text) => withDayLines(text, day, lines));
      await this.app.vault.trash(file, false);
      return true;
    } catch {
      return false;
    }
  }

  // --- File helpers ----------------------------------------------------------

  private path(...parts: string[]): string {
    return normalizePath([this.folder(), ...parts].join('/'));
  }

  private file(path: string): TFile | null {
    const found = this.app.vault.getAbstractFileByPath(path);
    return found instanceof TFile ? found : null;
  }

  private shelfPath(shelf: Shelf, id: string): string {
    return this.path(shelf, `${id}.md`);
  }

  private monthLogPath(day: Day): string {
    return this.path('log', `${logNoteName(day)}.md`);
  }

  /** The names of the notes in this folder itself, leaving out any in folders inside it. */
  private namesDirectlyIn(folder: string): string[] {
    return this.app.vault.getMarkdownFiles().filter((file) => file.parent?.path === folder).map((file) => file.basename);
  }

  private shelfFiles(shelf: Shelf): TFile[] {
    const prefix = `${this.path(shelf)}/`;
    return this.app.vault.getMarkdownFiles().filter((file) => file.path.startsWith(prefix));
  }

  private shelfIds(shelf: Shelf): string[] {
    return this.shelfFiles(shelf).map((file) => file.basename);
  }

  /** The task's note on whichever shelf it is; when both hold one, the note under `tasks` is the task. */
  private taskFile(id: string): TFile | null {
    return this.file(this.shelfPath('tasks', id)) ?? this.file(this.shelfPath('archive', id));
  }

  /** Every note that is a task, from both shelves, with an archive note left out when `tasks` has one of the same name. */
  private taskFiles(): TFile[] {
    const unshadowed = new Set(withoutShadowed(this.shelfIds('archive'), this.shelfIds('tasks')));
    return [...this.shelfFiles('tasks'), ...this.shelfFiles('archive').filter((file) => unshadowed.has(file.basename))];
  }

  private async readOrEmpty(path: string): Promise<string> {
    const file = this.file(path);
    return file ? this.app.vault.read(file) : '';
  }

  private async ensureFolder(path: string): Promise<void> {
    const normalised = normalizePath(path);
    if (this.app.vault.getAbstractFileByPath(normalised)) return;
    // Another device may create the same folder through sync at the same moment; that is fine.
    await this.app.vault.createFolder(normalised).catch(() => undefined);
  }

  /** Adds one line to a note, creating the note and its folder when needed. */
  private async appendLine(path: string, line: string): Promise<void> {
    await this.changeNote(path, (content) => withLinesAtEnd(content, [line]));
  }

  /** Rewrites a note's text, starting from an empty note, made with its folder, when there is none yet. Returns the new text. */
  private async changeNote(path: string, change: (content: string) => string): Promise<string> {
    const file = this.file(path);
    if (file) return this.app.vault.process(file, change);
    await this.ensureFolder(path.slice(0, path.lastIndexOf('/')));
    const content = change('');
    await this.app.vault.create(path, content);
    return content;
  }
}

const ISLAND_NOTE =
  'Focus keeps the island here. Timber comes from starting and finishing; stone from facing something you dreaded. Nothing is ever taken away.';

const TIMER_NOTE =
  'Focus keeps the running timer here, so it knows how much time has really passed when it is opened again. The note goes when the timer ends.';

/** What a new plan note starts with, and the blank line before the first block. */
const PLAN_NOTE =
  'Focus keeps the time set aside for tasks here, one line each. It is a plan and not a promise: any line can be changed or taken out.\n\n';

/** A note's frontmatter and body. Frontmatter that does not parse is treated as absent, never as an error. */
function splitNote(content: string): { frontmatter: Record<string, unknown> | null; body: string } {
  const info = getFrontMatterInfo(content);
  if (!info.exists) return { frontmatter: null, body: content };
  let frontmatter: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = parseYaml(info.frontmatter);
    if (parsed !== null && typeof parsed === 'object') frontmatter = parsed as Record<string, unknown>;
  } catch {
    frontmatter = null;
  }
  return { frontmatter, body: content.slice(info.contentStart) };
}

/** A body as it follows the frontmatter: under a blank line, and with its last line ended. */
function framed(body: string): string {
  return body === '' ? '' : `\n${body}\n`;
}

function composeNote(note: TaskNote): string {
  return `---\n${stringifyYaml(note.frontmatter)}---\n${framed(note.body)}`;
}

/**
 * The note with its body saying what the task says, and the frontmatter block exactly as it is. It
 * is the same text when the body already did, and Obsidian then leaves the file alone. A first body
 * is framed as in a new note: put straight after the closing `---` it could undo the frontmatter.
 */
function withBody(content: string, task: Task): string {
  const { contentStart } = getFrontMatterInfo(content);
  const body = content.slice(contentStart);
  return content.slice(0, contentStart) + (body === '' ? framed(writeBody('', task)) : writeBody(body, task));
}
