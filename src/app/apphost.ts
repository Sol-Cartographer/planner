/** What a Focus session needs from the app on a phone. There is no assistant here, and no network. */

import { HEADS_UP_MINUTES } from '../core/alerts.ts';
import type { Outside } from '../core/types.ts';
import type { Host } from '../ui/session.ts';
import type { PhoneApp, PhoneAppOptions } from './phoneapp.ts';

const NOTHING_OUTSIDE: Outside = { appointments: [], allDay: [] };

const REMINDED = `Your phone rings ${HEADS_UP_MINUTES} minutes before your own appointments, and at their time.`;
const NOT_REMINDED = `Focus can ring ${HEADS_UP_MINUTES} minutes before your own appointments. To allow it, go to Look, then More settings.`;

export function createHost(app: PhoneApp, { isDark, version }: Pick<PhoneAppOptions, 'isDark' | 'version'>): Host {
  return {
    now: app.now,
    // The phone rings by itself at the end of a timer, and shows it until then: `ahead.ts` has told it.
    notify: () => undefined,
    timerStarted: () => undefined,
    openTask: (id) => void app.session.openAbout('edit', id),
    draft: app.draft,
    heap: app.heap,
    heapWay: () => app.settings.heapWay,
    saveHeapWay: (heapWay) => app.changeSettings({ heapWay }),
    saveLook: (look) => app.changeSettings({ look }),
    assistant: () => null,
    outside: async (from, to) => {
      if (!app.settings.showsCalendar) return { outside: NOTHING_OUTSIDE, unread: 0 };
      try {
        return { outside: await app.phone.ask('calendar.read', { from, to }), unread: 0 };
      } catch {
        return { outside: NOTHING_OUTSIDE, unread: 1 };
      }
    },
    calendarConnected: () => app.settings.showsCalendar,
    connectCalendar: () => void app.connectCalendar(),
    planHours: () => ({ from: app.settings.dayStart, until: app.settings.hardStop }),
    startMinutes: () => app.settings.startMinutes,
    keepGoingMinutes: () => app.settings.keepGoingMinutes,
    version: () => version,
    tidyConsent: () => app.settings.tidy,
    saveTidyConsent: (tidy) => app.changeSettings({ tidy }),
    surroundings: () => ({ dark: isDark(), theme: null }),
    openSettings: () => app.session.openSheet('settings'),
    aboutReminders: () => (app.phoneSays.pings === 'yes' ? REMINDED : NOT_REMINDED),
  };
}
