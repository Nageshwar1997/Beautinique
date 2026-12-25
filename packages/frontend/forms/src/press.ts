import { useCallback, useEffect, useRef } from 'react';

interface Press {
  ended: Promise<undefined>;
  end: (value: undefined) => void;
}

const STARTS = ['pointerdown', 'mousedown'] as const;
// The last two: a menu that opens under the press takes its release, and a person who types has
// long let go (a mouse let go of outside the window, say). Neither may hold a check for ever.
const ENDS = ['pointerup', 'pointercancel', 'mouseup', 'contextmenu', 'keydown'] as const;

/**
 * Gives a function to wait for the press under way, if there is one, until its click is there.
 * A press takes the focus out of a field first: an error drawn then moves the pressed button from
 * under the finger, and the browser gives the click to what lies there now.
 */
export function usePressEnd(): () => Promise<undefined> | undefined {
  const press = useRef<Press | null>(null);

  useEffect(() => {
    const start = (event: MouseEvent) => {
      if (event.button !== 0 || press.current !== null) return;
      const { promise, resolve } = Promise.withResolvers<undefined>();
      press.current = { ended: promise, end: resolve };
    };
    const end = (over: Press | null) => {
      over?.end(undefined);
      if (press.current === over) press.current = null;
    };
    // The click comes in the same task as the release: in the next one it is over.
    const release = () => {
      setTimeout(end, 0, press.current);
    };
    for (const type of STARTS) document.addEventListener(type, start, true);
    for (const type of ENDS) document.addEventListener(type, release, true);
    return () => {
      for (const type of STARTS) document.removeEventListener(type, start, true);
      for (const type of ENDS) document.removeEventListener(type, release, true);
      end(press.current);
    };
  }, []);

  return useCallback(() => press.current?.ended, []);
}
