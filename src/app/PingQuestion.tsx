import { useOwnId } from '../ui/ownid.ts';
import type { PhoneApp } from './phoneapp.ts';

/**
 * Asks once whether Focus may ring, before the phone does, because the phone does not say what for. The element round it
 * is always there, so that a screen reader hears the question arrive.
 */
export function PingQuestion({ app }: { app: PhoneApp }) {
  const id = useOwnId();
  return (
    <div class="app-ask" role="status">
      {app.asksAboutPings && (
        <section aria-labelledby={id}>
          <p id={id}>May Focus ring for timers, planned times and a word a day?</p>
          <button type="button" class="focus-link" onClick={() => void app.allowPings()}>
            Yes
          </button>
          <button type="button" class="focus-link" onClick={() => app.changeSettings({ pingsPutOff: true })}>
            Not now
          </button>
        </section>
      )}
    </div>
  );
}
