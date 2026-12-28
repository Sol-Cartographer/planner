import type { PhoneApp } from './phoneapp.ts';

/**
 * What stands in the place of the planner while the folder with the notes is out of reach. The element round it is always there,
 * so that a screen reader hears it arrive.
 */
export function OutOfReach({ app }: { app: PhoneApp }) {
  return (
    <div class="app-away" role="status">
      {app.isOutOfReach && (
        <section>
          <p>
            Your notes cannot be reached just now.
            <br />
            Focus goes on trying.
          </p>
          <button type="button" class="focus-link" onClick={() => app.session.openSheet('settings')}>
            Settings
          </button>
        </section>
      )}
    </div>
  );
}
