import { useEffect, useRef } from 'react';

/**
 * Keeps the keyboard on the page when a button goes with the change it made, such as "Retry" with
 * its row (DS-8.4). The answer that takes it away can come long after its dialog has closed, so
 * that dialog's `focusAfter` alone is not enough. Call what this gives as the change is sent or
 * done, with where the focus goes; `shown` is the data that the change makes other.
 */
export function useFocusAfterChange(shown: unknown) {
  const next = useRef<(() => HTMLElement | null | undefined) | null>(null);
  useEffect(() => {
    const target = next.current;
    next.current = null;
    // Somewhere else by now: the person took it there, or a dialog has it and gives it back itself.
    if (target !== null && document.activeElement === document.body) target()?.focus();
  }, [shown]);
  return (target: () => HTMLElement | null | undefined) => {
    next.current = target;
  };
}
