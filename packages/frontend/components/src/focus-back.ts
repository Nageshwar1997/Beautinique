// Shared by the dialogs, the sheets and the floating boxes (not exported from the package).
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import type { ModalOverlay } from 'react-aria-components';

/** Chooses where the focus goes as an overlay closes; without one, back to what opened it. */
export type RestoreFocus = Extract<
  ComponentProps<typeof ModalOverlay>['restoreFocus'],
  (details: never) => unknown
>;

/**
 * Gives the focus back at once, and on a slow device too. react-aria does it on the frame after the
 * overlay is gone: a Tab pressed before that starts from nowhere, which in a dialog is its Close
 * button. And it takes `inert` off the page behind in an effect that can come after that frame: the
 * page then refuses the focus, which stays on `<body>`. So as soon as those effects have run, what
 * refused it is asked once more, or before react-aria's turn the element that had the focus.
 */
export function useFocusGivenBack(choose?: RestoreFocus): RestoreFocus {
  const [opener] = useState(() => document.activeElement);
  const asked = useRef<ReturnType<RestoreFocus>>(null);
  useEffect(
    () => () => {
      // The effects of all that went run together, this one before the overlay's own.
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        const target = asked.current ?? opener;
        if (target instanceof HTMLElement) target.focus({ preventScroll: true });
      });
    },
    [opener],
  );
  return (details) => {
    const chosen = choose?.(details) ?? null;
    asked.current = chosen?.isConnected === true ? chosen : details.defaultTarget;
    return asked.current;
  };
}
