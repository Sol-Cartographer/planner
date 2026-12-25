import type { Files } from './files.ts';

/** One save leads to the next, as finishing a task does to moving its note, so quiet is only what has lasted this long. */
const A_MOMENT_MS = 50;
const LONGEST_WAIT_MS = 5000;

/** Counts what is being read and saved, so that an app that is about to quit can wait for it. */
export class UnderWay {
  private begun = 0;
  private ended = 0;

  /** Counts this until it has come to its end, a good one or a bad one. */
  count<T>(work: Promise<T>): Promise<T> {
    this.begun += 1;
    const end = () => {
      this.ended += 1;
    };
    work.then(end, end);
    return work;
  }

  /** The same files, with all that is done to them counted. */
  counted(files: Files): Files {
    return {
      list: (folder) => this.count(files.list(folder)),
      read: (path) => this.count(files.read(path)),
      change: (path, change) => this.count(files.change(path, change)),
      move: (from, to) => this.count(files.move(from, to)),
      trash: (path) => this.count(files.trash(path)),
      remove: (path) => this.count(files.remove(path)),
    };
  }

  /** Waits until nothing is under way and nothing new has begun a moment later, but for five seconds at most. Never rejects. */
  async quiet(): Promise<void> {
    const latest = Date.now() + LONGEST_WAIT_MS;
    let endedBefore = -1;
    while (this.begun > endedBefore && Date.now() < latest) {
      endedBefore = this.ended;
      await new Promise((resolve) => setTimeout(resolve, A_MOMENT_MS));
    }
  }
}
