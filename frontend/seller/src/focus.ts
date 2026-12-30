import { useEffect, useRef } from 'react';

/**
 * Keeps the keyboard on the page when a card goes with the button that was pressed on it, as another
 * one takes its place (DS-8.4). `what` says which card it is; the element of the ref has the new one
 * in it, and needs `tabIndex={-1}`.
 */
export function useFocusOnNew(what: string | undefined) {
  const part = useRef<HTMLDivElement>(null);
  const shown = useRef(what);
  useEffect(() => {
    const before = shown.current;
    shown.current = what;
    if (before === undefined || before === what) return;
    // Somewhere else by now: the person took it there.
    if (document.activeElement === document.body) part.current?.focus();
  }, [what]);
  return part;
}
