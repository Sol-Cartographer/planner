import { TFile, getFrontMatterInfo, normalizePath, parseYaml, stringifyYaml } from 'obsidian';
import type { App } from 'obsidian';

import { toDay } from '../core/dates.ts';
import { newTask } from '../core/tasks.ts';
import type { SavedTimer } from '../core/timer.ts';
import type { Appointment, Day, Progress, Task, TaskDraft } from '../core/types.ts';
import type { Store } from './store.ts';
import { noteIdForTitle, noteToTask, taskToNote } from './tasknote.ts';
import type { TaskNote } from './tasknote.ts';
import {
  appointmentLine,
  frontmatterToProgress,
  frontmatterToTimer,
  parseAppointments,
  parseTray,
  progressToFrontmatter,
  removeTrayLine,
  timerToFrontmatter,
  trayLine,
} from './vaultnotes.ts';

/**
 * Focus's data as notes in an Obsidian vault.
 *
 *   <folder>/tasks/<title>.md    one note per task, fields in frontmatter
 *   <folder>/tray.md             captured thoughts, one bullet each
 *   <folder>/appointments.md     `- 2026-12-15 09:30 Team call`
 *   <folder>/island.md           timber, stone and today's energy
 *   <folder>/timer.md            the timer running now; there only while one runs
 *   <folder>/log/<day>.md        what happened, one bullet each
 *
 * Everything is plain Markdown the user can read, edit and link to. A task
 * note's own frontmatter keys are updated in place, so tags or anything else
 * the user adds to a note are left alone.
 */
export class VaultStore implements Store {
  private readonly app: App;
  private readonly folder: () => string;

  /** `folder` is read on every use, so changing it in settings takes effect at once. */
  constructor(app: App, folder: () => string) {
    this.app = app;
    this.folder = folder;
  }

  /** The vault path of a task's note, for opening it. */
  taskPath(id: string): string {
    return this.path('tasks', `${id}.md`);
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
    const taken = new Set(this.taskFiles().map((file) => file.basename));
    const task = newTask(draft, noteIdForTitle(draft.title, taken), today);
    await this.ensureFolder(this.path('tasks'));
    await this.app.vault.create(this.taskPath(task.id), composeNote(taskToNote(task)));
    return task;
  }

  async saveTask(task: Task): Promise<void> {
    const note = taskToNote(task);
    const file = this.file(this.taskPath(task.id));
    if (!file) {
      await this.ensureFolder(this.path('tasks'));
      await this.app.vault.create(this.taskPath(task.id), composeNote(note));
      return;
    }
    await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
      Object.assign(frontmatter, note.frontmatter);
    });
    await this.app.vault.process(file, (content) => withBody(content, note.body));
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

  async loadAppointments(day: Day): Promise<Appointment[]> {
    return parseAppointments(await this.readOrEmpty(this.path('appointments.md')), day);
  }

  async addAppointment(appointment: Appointment): Promise<void> {
    await this.appendLine(this.path('appointments.md'), appointmentLine(appointment));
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

  async appendLog(day: Day, line: string): Promise<void> {
    await this.appendLine(this.path('log', `${day}.md`), `- ${line}`);
  }

  // --- File helpers ----------------------------------------------------------

  private path(...parts: string[]): string {
    return normalizePath([this.folder(), ...parts].join('/'));
  }

  private file(path: string): TFile | null {
    const found = this.app.vault.getAbstractFileByPath(path);
    return found instanceof TFile ? found : null;
  }

  private taskFiles(): TFile[] {
    const prefix = `${this.path('tasks')}/`;
    return this.app.vault.getMarkdownFiles().filter((file) => file.path.startsWith(prefix));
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
    const file = this.file(path);
    if (!file) {
      await this.ensureFolder(path.slice(0, path.lastIndexOf('/')));
      await this.app.vault.create(path, `${line}\n`);
      return;
    }
    await this.app.vault.process(file, (content) =>
      content === '' || content.endsWith('\n') ? `${content}${line}\n` : `${content}\n${line}\n`,
    );
  }
}

const ISLAND_NOTE =
  'Focus keeps the island here. Timber comes from starting and finishing; stone from facing something you dreaded. Nothing is ever taken away.';

const TIMER_NOTE =
  'Focus keeps the running timer here, so it knows how much time has really passed when it is opened again. The note goes when the timer ends.';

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

function composeNote(note: TaskNote): string {
  const body = note.body === '' ? '' : `\n${note.body}\n`;
  return `---\n${stringifyYaml(note.frontmatter)}---\n${body}`;
}

/** The note with its body replaced, leaving the frontmatter block exactly as it is. */
function withBody(content: string, body: string): string {
  const info = getFrontMatterInfo(content);
  const head = content.slice(0, info.contentStart);
  if (content.slice(info.contentStart).trim() === body) return content;
  return body === '' ? head : `${head}\n${body}\n`;
}
