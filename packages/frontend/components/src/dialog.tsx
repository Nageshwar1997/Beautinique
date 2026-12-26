import { CloseIcon } from '@beautinique/frontend-icons';
import {
  AnimatePresence,
  m,
  useDragControls,
  useIsPresent,
  type TargetAndTransition,
} from 'motion/react';
import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Dialog as AriaDialog,
  Heading,
  Modal,
  ModalOverlay,
  OverlayTriggerStateContext,
} from 'react-aria-components';

import { IconButton } from './button.tsx';
import { useFocusGivenBack, type RestoreFocus } from './focus-back.ts';
import { cn, tv } from './merge.ts';
import { useMotionPreset } from './provider.tsx';

// react-aria keeps the focus inside, closes on Escape, hides the page from screen readers and gives
// the focus back to the trigger; `motion` animates the way in and out. The open state comes from a
// `DialogTrigger` around the trigger, or from `isOpen` and `onOpenChange` (D-498).
const MotionOverlay = m.create(ModalOverlay);
const MotionModal = m.create(Modal);

/**
 * Where react-aria can see animations (a browser, not jsdom) it says when a modal enters, through
 * `onEnter`; elsewhere it never does, so there the way in starts at once.
 */
const WAITS_FOR_ENTER = typeof Element !== 'undefined' && 'getAnimations' in Element.prototype;

type OverlayFrameProps = Omit<
  ComponentProps<typeof MotionOverlay>,
  'initial' | 'animate' | 'exit' | 'onEnter' | 'restoreFocus' | 'children'
> & { restoreFocus?: RestoreFocus; children: ReactNode };

/** The backdrop has entered: its panel comes in with it. */
const EnteredContext = createContext(false);

/**
 * The backdrop of a dialog or a sheet. It fades in, and out as `AnimatePresence` takes it away. While
 * it leaves, react-aria lets go of the focus instead of holding it inside the leaving panel.
 *
 * The way in starts when react-aria says the modal enters. On a touch screen react-aria keeps a new
 * modal hidden (opacity 0) until the keyboard for its focused field is up, up to 600 ms, and then
 * writes back the opacity it found. Started at once, motion's way in would end at 1 before that and
 * be written over with its first value: a dialog nobody sees that still takes every tap.
 */
function LeavingOverlay({ children, ...props }: OverlayFrameProps) {
  const present = useIsPresent();
  const preset = useMotionPreset();
  const [entered, setEntered] = useState(!WAITS_FOR_ENTER);
  const restoreFocus = useFocusGivenBack(props.restoreFocus);
  return (
    <MotionOverlay
      {...props}
      restoreFocus={restoreFocus}
      onOpenChange={(open) => {
        // It is closed already: a second click or Escape as it leaves is no news.
        if (present) props.onOpenChange?.(open);
      }}
      initial={{ opacity: 0 }}
      animate={entered ? { opacity: 1, transition: preset.enter } : { opacity: 0 }}
      exit={{ opacity: 0, transition: preset.exit }}
      onEnter={() => {
        setEntered(true);
      }}
      isExiting={!present}
    >
      <EnteredContext value={entered}>{children}</EnteredContext>
    </MotionOverlay>
  );
}

type PanelProps = Omit<ComponentProps<typeof MotionModal>, 'initial' | 'animate' | 'exit'> & {
  /** Before it comes in, in its place, and as it leaves. */
  moments: Record<'hidden' | 'shown' | 'leaving', TargetAndTransition>;
};

/**
 * The panel on the backdrop, which moves with it but by itself. By the names of the backdrop's
 * `variants`, one that closed as motion's features came got its way in after its way out: that one
 * then never ended, and the closed dialog lay unseen over the page and took every press.
 */
function LeavingPanel({ moments: { hidden, shown, leaving }, ...props }: PanelProps) {
  const entered = useContext(EnteredContext);
  return (
    <MotionModal {...props} initial={hidden} animate={entered ? shown : hidden} exit={leaving} />
  );
}

/**
 * The place of a phone's keyboard: the screen less the part that shows (react-aria's
 * `--visual-viewport-height`), nothing without a keyboard. It is padding, never the end of the
 * backdrop or the sheet: a browser with a bar at its bottom hides the bar for the keyboard and can
 * still tell the height without the bar's place, and the page showed in that strip.
 */
const KEYBOARD = {
  dialog: [
    'pb-[calc(max(0px,100dvh-var(--visual-viewport-height))+--spacing(3))]',
    'sm:pb-[calc(max(0px,100dvh-var(--visual-viewport-height))+--spacing(6))]',
    'scroll-pb-[calc(max(0px,100dvh-var(--visual-viewport-height))+--spacing(3))]',
  ],
  sheet: [
    'max-h-[calc(100dvh-0.15*var(--visual-viewport-height))]',
    'pb-[max(0px,100dvh-var(--visual-viewport-height))]',
  ],
};

interface OpenState {
  isOpen: boolean;
  setOpen: (open: boolean) => void;
}

function useOpenState(
  isOpen: boolean | undefined,
  onOpenChange?: (open: boolean) => void,
): OpenState {
  // In the content of another dialog this is that dialog's state, so only one without `isOpen`, which
  // its own trigger opened, may close it.
  const trigger = useContext(OverlayTriggerStateContext);
  return {
    isOpen: isOpen ?? trigger?.isOpen ?? false,
    setOpen: (open) => {
      onOpenChange?.(open);
      if (isOpen === undefined) trigger?.setOpen(open);
    },
  };
}

const panelStyles = tv({
  slots: {
    header: 'flex items-start justify-between gap-4',
    title: 'text-lg font-semibold tracking-[-0.01em] wrap-anywhere text-foreground',
    description: 'mt-1 text-sm wrap-anywhere text-foreground-muted',
    body: 'mt-4 text-base text-foreground',
    footer: 'mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end',
  },
});
const panel = panelStyles();

export interface OverlayProps {
  /** The heading every dialog has; screen readers read it as the dialog's name. */
  title: string;
  /** A line under the title. */
  description?: ReactNode;
  /** The content; a function gets `close` for a Cancel button. */
  children: ReactNode | ((close: () => void) => ReactNode);
  /**
   * The actions at the bottom, such as "Cancel" and "Confirm": in a row at the end, and on a phone
   * one above the other with the main action on top (DS-6.12).
   */
  footer?: ReactNode | ((close: () => void) => ReactNode);
  /** Open without a `DialogTrigger`. */
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

function DialogBody({
  title,
  description,
  descriptionId,
  children,
  footer,
  close,
  dismissable,
}: Pick<OverlayProps, 'title' | 'description' | 'children' | 'footer'> & {
  descriptionId: string;
  close: () => void;
  dismissable: boolean;
}) {
  return (
    <>
      <div className={panel.header()}>
        <div className="min-w-0">
          <Heading slot="title" className={panel.title()}>
            {title}
          </Heading>
          {description === undefined ? null : (
            <p id={descriptionId} className={panel.description()}>
              {description}
            </p>
          )}
        </div>
        {dismissable ? (
          <IconButton
            label="Close"
            icon={<CloseIcon size={20} />}
            size="sm"
            className="-me-2 -mt-1"
            onPress={close}
          />
        ) : null}
      </div>
      <div className={panel.body()}>
        {typeof children === 'function' ? children(close) : children}
      </div>
      {footer === undefined ? null : (
        <div className={panel.footer()}>
          {typeof footer === 'function' ? footer(close) : footer}
        </div>
      )}
    </>
  );
}

export type DialogSize = 'sm' | 'md' | 'lg';

/** DS-5.2: how wide a dialog grows (384, 512 or 720 px); on a phone it takes the width there is. */
const DIALOG_WIDTHS: Record<DialogSize, string> = {
  sm: 'max-w-dialog-sm',
  md: 'max-w-dialog',
  lg: 'max-w-dialog-lg',
};

export interface DialogProps extends OverlayProps {
  /**
   * `alertdialog` for a question that needs an answer, such as "Delete this?": no close button,
   * and a click outside does not close it (DS-6.3). @default 'dialog'
   */
  role?: 'dialog' | 'alertdialog';
  /** `sm` for a short question, `lg` for a form or a table. @default 'md' */
  size?: DialogSize;
  /**
   * Where the focus goes as it closes when the button that opened it went with the change, such as
   * with its row (DS-8.4). It needs `tabIndex={-1}` when it is no control.
   */
  focusAfter?: RefObject<HTMLElement | null>;
}

/** The dialog an element is in; `null` on the page itself. */
const layerOf = (element: Element | null): Element | null =>
  element?.closest('[role="dialog"], [role="alertdialog"]') ?? null;

/** A dialog in the middle of the screen, as wide as its `size`; it scrolls on a short screen. */
export function Dialog({
  role = 'dialog',
  size = 'md',
  isOpen,
  onOpenChange,
  className,
  focusAfter,
  ...content
}: DialogProps) {
  const state = useOpenState(isOpen, onOpenChange);
  const preset = useMotionPreset();
  const descriptionId = useId();
  const describedBy =
    content.description === undefined ? {} : { 'aria-describedby': descriptionId };
  const dismissable = role === 'dialog';
  return (
    <AnimatePresence>
      {state.isOpen ? (
        <LeavingOverlay
          isOpen
          onOpenChange={state.setOpen}
          isDismissable={dismissable}
          isKeyboardDismissDisabled={!dismissable}
          {...(focusAfter === undefined
            ? {}
            : {
                // With the opener gone from inside another dialog, react-aria's own choice is the
                // button that opened that one, behind it: only a target of the same layer counts.
                restoreFocus: ({ defaultTarget }) =>
                  layerOf(defaultTarget) === layerOf(focusAfter.current)
                    ? (defaultTarget ?? focusAfter.current)
                    : focusAfter.current,
              })}
          // Safe alignment: a dialog taller than the screen starts at the top and scrolls, so its
          // title and Close are never cut off (WCAG 1.4.10). A phone's keyboard is the backdrop's
          // bottom padding (see KEYBOARD), so the dialog, and a field it scrolls to, sit above it.
          className={cn(
            'fixed inset-0 z-modal flex items-end-safe justify-center overflow-y-auto bg-overlay/60 p-3 backdrop-blur-sm sm:items-center-safe sm:p-6',
            KEYBOARD.dialog,
          )}
        >
          <LeavingPanel
            className={cn(
              'w-full rounded-xl border border-border bg-surface p-6 shadow-xl inset-shadow-highlight',
              DIALOG_WIDTHS[size],
              className,
            )}
            moments={{
              hidden: { opacity: 0, y: preset.rise, scale: 0.98 },
              shown: { opacity: 1, y: 0, scale: 1, transition: preset.enter },
              leaving: { opacity: 0, scale: 0.98, transition: preset.exit },
            }}
          >
            <AriaDialog role={role} {...describedBy} className="outline-none">
              {({ close }) => (
                <DialogBody
                  {...content}
                  descriptionId={descriptionId}
                  close={close}
                  dismissable={dismissable}
                />
              )}
            </AriaDialog>
          </LeavingPanel>
        </LeavingOverlay>
      ) : null}
    </AnimatePresence>
  );
}

// The panel cuts its corners and the part inside scrolls, with a thin bar (DS-6.14); the bottom
// of a phone's screen (its home bar) stays clear. A bottom sheet goes down behind the keyboard, and
// what is in it takes at most 85% of the screen above that.
const sheetStyles = tv({
  slots: {
    root: [
      'fixed flex flex-col overflow-hidden border-border bg-surface shadow-xl',
      // Motion's features are late: it stands in its place without its way in (motion-load.ts).
      'in-data-motion-late:transform-none!',
    ],
    content: [
      'flex min-h-0 flex-1 flex-col overflow-y-auto p-6 outline-none',
      'pb-[max(--spacing(6),env(safe-area-inset-bottom))]',
    ],
  },
  variants: {
    side: {
      start: { root: 'inset-y-0 inset-s-0 w-[85vw] max-w-sheet border-e' },
      end: { root: 'inset-y-0 inset-e-0 w-[85vw] max-w-sheet border-s' },
      bottom: {
        root: ['absolute inset-x-0 bottom-0 rounded-t-xl border-t', KEYBOARD.sheet],
        content: 'pt-0',
      },
    },
  },
});

/** A bottom sheet pulled down this far (px), or flung this fast (px/s), closes (DS-4.11). */
const PULL_DISTANCE = 96;
const PULL_SPEED = 500;

export interface SheetProps extends OverlayProps {
  /** Where it comes in from: a menu from the start, details from the end. @default 'end' */
  side?: 'start' | 'end' | 'bottom';
}

const SHEET_FROM = { start: { x: '-100%' }, end: { x: '100%' }, bottom: { y: '100%' } } as const;
const SHEET_AT = { start: { x: 0 }, end: { x: 0 }, bottom: { y: 0 } } as const;

/** A panel that slides in from a side of the screen, like the menu of a phone. */
export function Sheet({ side = 'end', isOpen, onOpenChange, className, ...content }: SheetProps) {
  const state = useOpenState(isOpen, onOpenChange);
  const preset = useMotionPreset();
  const descriptionId = useId();
  const pull = useDragControls();
  const styles = sheetStyles({ side });
  const describedBy =
    content.description === undefined ? {} : { 'aria-describedby': descriptionId };
  const bottom = side === 'bottom';
  return (
    <AnimatePresence>
      {state.isOpen ? (
        <LeavingOverlay
          isOpen
          onOpenChange={state.setOpen}
          isDismissable
          className="fixed inset-0 z-modal bg-overlay/60 backdrop-blur-sm"
        >
          <LeavingPanel
            className={styles.root({ className })}
            moments={{
              hidden: SHEET_FROM[side],
              shown: { ...SHEET_AT[side], transition: preset.sheet },
              leaving: { ...SHEET_FROM[side], transition: preset.exit },
            }}
            // A bottom sheet is pulled down by its handle to close (touch or mouse); its Close
            // button does the same for everyone. Only from the handle: a drag in the content scrolls.
            {...(bottom
              ? {
                  drag: 'y' as const,
                  dragControls: pull,
                  dragListener: false,
                  dragConstraints: { top: 0, bottom: 0 },
                  dragElastic: { top: 0, bottom: 1 },
                  onDragEnd: (
                    _event: unknown,
                    info: { offset: { y: number }; velocity: { y: number } },
                  ) => {
                    if (info.offset.y > PULL_DISTANCE || info.velocity.y > PULL_SPEED) {
                      state.setOpen(false);
                    }
                  },
                }
              : {})}
          >
            {bottom ? (
              <div
                aria-hidden="true"
                data-sheet-handle=""
                onPointerDown={(event) => {
                  pull.start(event);
                }}
                className="flex h-11 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
              >
                <span className="h-1.5 w-10 rounded-full bg-border-strong" />
              </div>
            ) : null}
            <AriaDialog {...describedBy} className={styles.content()}>
              {({ close }) => (
                <DialogBody {...content} descriptionId={descriptionId} close={close} dismissable />
              )}
            </AriaDialog>
          </LeavingPanel>
        </LeavingOverlay>
      ) : null}
    </AnimatePresence>
  );
}
