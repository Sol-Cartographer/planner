import { useRef } from 'preact/hooks';

/**
 * A key for one of the phone's own sheets. `open` lasts for as long as that sheet is up, and until then another press does nothing:
 * the second half of a double tap would open the same sheet again as soon as the first has gone.
 */
export function SheetKey({ words, open }: { words: string; open: () => Promise<void> }) {
  const isUp = useRef(false);
  const press = async () => {
    if (isUp.current) return;
    isUp.current = true;
    await open().finally(() => (isUp.current = false));
  };
  return (
    <button type="button" class="focus-key" onClick={() => void press()}>
      {words}
    </button>
  );
}
