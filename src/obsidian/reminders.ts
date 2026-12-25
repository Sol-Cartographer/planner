import { alertsDue, blockAlerts, blocksStarting } from '../core/alerts.ts';
import type { Alert } from '../core/alerts.ts';
import { minuteAt, toDay } from '../core/dates.ts';
import type { Settings } from '../settings.ts';
import type { Store } from '../store/store.ts';
import { notify } from './host.ts';

/**
 * The reminders of an appointment, of the hard stop and of a block of time set aside for a task. A connected calendar
 * sends its own.
 */
export class Reminders {
  private readonly store: Store;
  private readonly settings: () => Settings;
  private readonly sent = new Set<string>();

  constructor(store: Store, settings: () => Settings) {
    this.store = store;
    this.settings = settings;
  }

  /** Sends whatever has just come due. */
  async check(): Promise<void> {
    const { hardStop, look } = this.settings();
    const now = new Date();
    const day = toDay(now);
    const minute = minuteAt(now);
    // Appointments that cannot be read must not keep back the reminders of the hard stop and the blocks.
    const appointments = await this.store.loadAppointments(day, day).catch(() => []);
    this.send(alertsDue(appointments, hardStop, day, minute, this.sent));

    if (!look.parts.day) return;
    const starting = blocksStarting(await this.store.loadBlocks(day, day), day, minute);
    // Reading every task note twice a minute would be waste, so they are read only when a block is starting.
    if (starting.length > 0) this.send(blockAlerts(starting, await this.store.loadTasks(), this.sent));
  }

  private send(alerts: readonly Alert[]): void {
    for (const alert of alerts) {
      this.sent.add(alert.key);
      notify(alert.title, alert.body);
    }
  }
}
