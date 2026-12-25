import type { Files } from '../store/files.ts';
import type { Phone } from './phone.ts';

/** The notes on a phone, in the app's own folder or one the person picked. */
export class PhoneFiles implements Files {
  private readonly phone: Phone;

  constructor(phone: Phone) {
    this.phone = phone;
  }

  async list(folder: string): Promise<string[]> {
    return (await this.phone.ask('files.list', { folder })).sort();
  }

  read(path: string): Promise<string | null> {
    return this.phone.ask('files.read', { path });
  }

  /** `change` cannot run on the phone's side, so it is worked out here, and again if the file changed meanwhile. */
  async change(path: string, change: (text: string | null) => string | null): Promise<string | null> {
    let was = await this.read(path);
    for (;;) {
      const now = change(was);
      if (now === null || now === was) return was;
      const swap = await this.phone.ask('files.swap', { path, was, now });
      if (swap.done) return now;
      was = swap.is;
    }
  }

  move(from: string, to: string): Promise<boolean> {
    return this.phone.ask('files.move', { from, to });
  }

  trash(path: string): Promise<boolean> {
    return this.phone.ask('files.trash', { path });
  }

  remove(path: string): Promise<void> {
    return this.phone.ask('files.remove', { path });
  }
}
