// Shared by the dialogs, the sheets and the floating boxes (not exported from the package).
import { useEffect, useRef, type ComponentProps } from 'react';
import type { ModalOverlay } from 'react-aria-components';

/** Chooses where the focus goes as an overlay closes; without one, back to what opened it. */
export type RestoreFocus = Extract<
  ComponentProps<typeof ModalOverlay>['restoreFocus'],
  (details: never) => unknown
>;

/**
 * Gives the focus back on a slow device too. react-aria asks for it on the frame after the overlay
 * is gone, and takes `inert` off the page behind in an effect that can come after that frame: the
 * page then refuses the focus, which stays on `<body>`. So what refused it is asked once more, as
 * soon as those effects have run.
 */
export function useFocusGivenBack(choose?: RestoreFocus): RestoreFocus {
  const asked = useRef<ReturnType<RestoreFocus>>(null);
  useEffect(
    () => () => {
      // The effects of all that went run together, this one before the overlay's own.
      queueMicrotask(() => {
        if (document.activeElement === document.body) asked.current?.focus();
      });
    },
    [],
  );
  return (details) => {
    const chosen = choose?.(details) ?? null;
    asked.current = chosen?.isConnected === true ? chosen : details.defaultTarget;
    return asked.current;
  };
}
