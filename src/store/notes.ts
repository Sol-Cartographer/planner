import type { RingFiles } from '../core/rings.ts';
import { newTask } from '../core/tasks.ts';
import { holdsId, otherShelf, withoutShadowed } from '../core/tidy.ts';
import type { Shelf, Shelves } from '../core/tidy.ts';
import type { SavedTimer } from '../core/timer.ts';
import type { Appointment, Block, Day, Progress, Task, TaskDraft } from '../core/types.ts';
import type { Files } from './files.ts';
import { lineBreakOf, readNote, withFields } from './frontmatter.ts';
import { carriedLines, dailyLogDays, logNoteName, withDayLines, withLogLine } from './lognote.ts';
import { parseBlocks, withDayChanged } from './plannote.ts';
import type { Store } from './store.ts';
import { newNote, noteIdForTitle, readTask, withTaskChanged } from './tasknote.ts';
import {
  appointmentLine,
  frontmatterToProgress,
  frontmatterToTimer,
  parseAppointments,
  parseTray,
  progressToFrontmatter,
  removeAppointmentLine,
  removeTrayLine,
  timerToFrontmatter,
  withLinesAtEnd,
} from './vaultnotes.ts';

const ISLAND_NOTE =
  '\nFocus keeps the island here. Timber comes from starting and finishing; stone from facing something you dreaded. Nothing is ever taken away.\n';

const TIMER_NOTE =
  '\nFocus keeps the running timer here, so it knows how much time has really passed when it is opened again. The note goes when the timer ends.\n';

const PLAN_NOTE =
  'Focus keeps the time set aside for tasks here, one line each. It is a plan and not a promise: any line can be changed or taken out.\n\n';

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
}

function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

/** Whether the person filed this note in a folder of their own, further inside. */
function isFiled(path: string): boolean {
  return path.split('/').length > 2;
}

/** The task a note is about, from the note's path in the Focus folder; null for a file that is no task's note. */
export function taskIdAt(path: string): string | null {
  return /^(?:tasks|archive)\/.+\.md$/.test(path) ? nameOf(path) : null;
}

/**
 * Focus's data as plain Markdown notes that a person can read, edit and link to, wherever files are kept.
 *
 * A task's `done` property says whether it is finished; the folder its note is in only follows that,
 * so tasks are always read from both.
 */
export class NoteStore implements Store {
  private readonly files: Files;
  private readonly today: () => Day;
  private lastTaken: Promise<unknown> = Promise.resolve();

  constructor(files: Files, today: () => Day) {
    this.files = files;
    this.today = today;
  }

  /** A note on the tasks shelf that cannot be read just now is still shown, by its name, so that the task does not vanish. */
  async loadTasks(): Promise<Task[]> {
    const today = this.today();
    const read = async ([id, path]: [string, string]): Promise<Task[]> => {
      try {
        const text = await this.files.read(path);
        return text === null ? [] : [readTask(id, text, today)];
      } catch {
        return path.startsWith('tasks/') ? [readTask(id, '', today)] : [];
      }
    };
    return (await Promise.all([...(await this.taskPaths())].map(read))).flat();
  }

  async createTask(draft: TaskDraft, today: Day): Promise<Task> {
    const id = await this.makeNote('tasks', draft.title, (name) => newNote(newTask(draft, name, today), draft.body));
    return newTask(draft, id, today);
  }

  async changeTask(id: string, change: (task: Task) => Task): Promise<Task | null> {
    const path = await this.pathOf(id);
    if (path === null) return null;
    const today = this.today();
    const text = await this.files.change(path, (note) => (note === null ? null : withTaskChanged(note, id, today, change)));
    // The note can have been moved to the other shelf just before, so look again before calling it gone.
    return text === null ? this.changeTask(id, change) : readTask(id, text, today);
  }

  async trashTask(id: string): Promise<(() => Promise<void>) | null> {
    const path = await this.pathOf(id);
    const text = path === null ? null : await this.files.read(path);
    if (path === null || text === null) return null;
    await this.files.trash(path);
    return async () => {
      if (!(await this.makeFile(path, text))) await this.makeNote(folderOf(path), id, () => text);
    };
  }

  /** Where the task's note is, for opening it. */
  async pathOf(id: string): Promise<string | null> {
    return (await this.taskPaths()).get(id) ?? null;
  }

  /** Only the notes directly on a shelf, because `moveTask` leaves a note where the person filed it. */
  async loadShelves(): Promise<Shelves> {
    return { tasks: await this.namesDirectlyIn('tasks'), archive: await this.namesDirectlyIn('archive') };
  }

  async moveTask(id: string, shelf: Shelf): Promise<boolean> {
    try {
      const there = (await this.files.list(shelf)).map(nameOf);
      return !holdsId(there, id) && (await this.files.move(`${otherShelf(shelf)}/${id}.md`, `${shelf}/${id}.md`));
    } catch {
      return false;
    }
  }

  async loadTray(): Promise<string[]> {
    return parseTray(await this.readOrEmpty('tray.md'));
  }

  async addToTray(thought: string): Promise<void> {
    await this.changeText('tray.md', (text) => withLinesAtEnd(text, [`- ${thought}`]));
  }

  /** Each waits for the one before, or two tabs that ask for the same thought would both find it there. */
  takeFromTray(thought: string, drafts: readonly TaskDraft[], today: Day): Promise<Task[]> {
    const turn = this.lastTaken.then(() => this.takeNow(thought, drafts, today));
    this.lastTaken = turn.catch(() => undefined);
    return turn;
  }

  async loadAppointments(from: Day, to: Day): Promise<Appointment[]> {
    return parseAppointments(await this.readOrEmpty('appointments.md'), from, to);
  }

  async addAppointment(appointment: Appointment): Promise<void> {
    await this.changeText('appointments.md', (text) => withLinesAtEnd(text, [appointmentLine(appointment)]));
  }

  async removeAppointment(appointment: Appointment): Promise<void> {
    await this.changeText('appointments.md', (text) => removeAppointmentLine(text, appointment));
  }

  async loadBlocks(from: Day, to: Day): Promise<Block[]> {
    return parseBlocks(await this.readOrEmpty('plan.md'), from, to);
  }

  async changeBlocks(day: Day, today: Day, change: (blocks: Block[]) => readonly Block[]): Promise<Block[]> {
    const plan = await this.changeText('plan.md', (text) => {
      const changed = withDayChanged(text === '' ? PLAN_NOTE : text, day, today, change);
      // As long as nothing was ever planned, no note is needed to say so.
      return text === '' && changed === PLAN_NOTE ? '' : changed;
    });
    return parseBlocks(plan, day, day);
  }

  async loadProgress(): Promise<Progress> {
    return frontmatterToProgress(readNote(await this.readOrEmpty('island.md')).fields);
  }

  async changeProgress(change: (progress: Progress) => Progress): Promise<Progress> {
    const text = await this.files.change('island.md', (note) => {
      const before = frontmatterToProgress(readNote(note ?? '').fields);
      const was = progressToFrontmatter(before);
      const now = progressToFrontmatter(change({ ...before }));
      const changed = Object.entries(now).filter(([key, value]) => value !== was[key]);
      if (changed.length === 0) return null;
      return note === null ? withFields(ISLAND_NOTE, now) : withFields(note, Object.fromEntries(changed));
    });
    return frontmatterToProgress(readNote(text ?? '').fields);
  }

  async loadTimer(): Promise<SavedTimer | null> {
    return frontmatterToTimer(readNote(await this.readOrEmpty('timer.md')).fields);
  }

  async saveTimer(timer: SavedTimer): Promise<void> {
    await this.files.change('timer.md', (note) => withFields(note || TIMER_NOTE, timerToFrontmatter(timer)));
  }

  /**
   * The note is emptied in the step that reads it, so that nobody else finds the timer there, and one that cannot be removed
   * after that does no harm. It goes outright: it is Focus's own bookkeeping, and a copy in the trash for every timer would be litter.
   */
  async takeTimer(session: string): Promise<SavedTimer | null> {
    let taken: SavedTimer | null = null;
    await this.files.change('timer.md', (note) => {
      const kept = frontmatterToTimer(readNote(note ?? '').fields);
      taken = kept?.session === session ? kept : null;
      return taken ? '' : null;
    });
    if (taken) await this.files.remove('timer.md').catch(() => undefined);
    return taken;
  }

  async saveNext(text: string): Promise<void> {
    await this.files.change('next.md', () => text);
  }

  async loadRings(): Promise<RingFiles> {
    const [list, receipt] = await Promise.all([this.files.read('rings.json'), this.files.read('rings-set.json')]);
    return { list, receipt };
  }

  async changeRings(change: (list: string | null) => string | null): Promise<void> {
    await this.files.change('rings.json', change);
  }

  async appendLog(day: Day, line: string): Promise<void> {
    await this.changeText(`log/${logNoteName(day)}.md`, (text) => withLogLine(text, day, line));
  }

  async loadDailyLogs(): Promise<Day[]> {
    return dailyLogDays(await this.namesDirectlyIn('log'));
  }

  /** The day's note goes to the trash only once its lines are safely in the month's note. */
  async mergeDailyLog(day: Day): Promise<boolean> {
    const path = `log/${day}.md`;
    try {
      const lines = carriedLines(await this.readOrEmpty(path));
      if (lines.length > 0) await this.changeText(`log/${logNoteName(day)}.md`, (text) => withDayLines(text, day, lines));
      return await this.files.trash(path);
    } catch {
      return false;
    }
  }

  private async takeNow(thought: string, drafts: readonly TaskDraft[], today: Day): Promise<Task[]> {
    if (!(await this.loadTray()).includes(thought)) return [];
    const tasks: Task[] = [];
    for (const draft of drafts) tasks.push(await this.createTask(draft, today));
    await this.changeText('tray.md', (text) => removeTrayLine(text, thought));
    return tasks;
  }

  /**
   * The note of every task, by the task's id. When several have the same name, the task is the one
   * where Focus itself puts it, on the tasks shelf first; only then one the person filed further inside.
   */
  private async taskPaths(): Promise<Map<string, string>> {
    const tasks = await this.files.list('tasks');
    const archive = await this.files.list('archive');
    const isOnShelf = (path: string) => !isFiled(path);
    const paths = new Map<string, string>();
    for (const place of [tasks.filter(isOnShelf), archive.filter(isOnShelf), tasks.filter(isFiled), archive.filter(isFiled)]) {
      const free = new Set(withoutShadowed(place.map(nameOf), [...paths.keys()]));
      for (const path of place) if (free.delete(nameOf(path))) paths.set(nameOf(path), path);
    }
    return paths;
  }

  private async namesDirectlyIn(folder: string): Promise<string[]> {
    return (await this.files.list(folder)).filter((path) => !isFiled(path)).map(nameOf);
  }

  /** Makes a file, unless there is one by now. Says whether it did. */
  private async makeFile(path: string, text: string): Promise<boolean> {
    let isFree = false;
    await this.files.change(path, (there) => {
      isFree = there === null;
      return isFree ? text : null;
    });
    return isFree;
  }

  /** Makes a task's note under the first free name for this title, and gives that name. */
  private async makeNote(folder: string, title: string, textFor: (id: string) => string): Promise<string> {
    const taken = new Set([...(await this.files.list('tasks')), ...(await this.files.list('archive'))].map(nameOf));
    for (;;) {
      const id = noteIdForTitle(title, taken);
      if (await this.makeFile(`${folder}/${id}.md`, textFor(id))) return id;
      taken.add(id);
    }
  }

  private async readOrEmpty(path: string): Promise<string> {
    return (await this.files.read(path)) ?? '';
  }

  /**
   * Changes a note's text. One that is not there counts as empty, and is not made to hold nothing.
   * `change` sees plain line breaks, and the note keeps the kind it has.
   */
  private async changeText(path: string, change: (text: string) => string): Promise<string> {
    const text = await this.files.change(path, (there) => {
      const before = (there ?? '').replaceAll('\r\n', '\n');
      const after = change(before);
      return after === before ? null : after.replaceAll('\n', lineBreakOf(there ?? ''));
    });
    return text ?? '';
  }
}
