import { useEffect } from 'react';

/**
 * Puts scroll-padding classes on the page while a layout is there: what focus or a link scrolls to
 * stops beside its sticky bars, not under them (DS-8.3, WCAG 2.4.11). Give a constant list.
 */
export function useScrollRoom(classes: readonly string[]): void {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add(...classes);
    return () => {
      root.classList.remove(...classes);
    };
  }, [classes]);
}
