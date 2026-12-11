import { CloseIcon } from '@beautinique/frontend-icons';
import { AnimatePresence, m, useIsPresent } from 'motion/react';
import { useContext, useId, type ComponentProps, type ReactNode } from 'react';
import {
  Dialog as AriaDialog,
  Heading,
  Modal,
  ModalOverlay,
  OverlayTriggerStateContext,
} from 'react-aria-components';

import { IconButton } from './button.tsx';
import { cn, tv } from './merge.ts';
import { useMotionPreset } from './provider.tsx';

// react-aria keeps the focus inside, closes on Escape, hides the page from screen readers and gives
// the focus back to the trigger; `motion` animates the way in and out. The open state comes from a
// `DialogTrigger` around the trigger, or from `isOpen` and `onOpenChange` (D-498).
const MotionOverlay = m.create(ModalOverlay);
const MotionModal = m.create(Modal);

/**
 * The backdrop of a dialog or a sheet, told by `AnimatePresence` when it is fading out, so
 * react-aria lets go of the focus then instead of holding it inside the leaving panel.
 */
function LeavingOverlay(props: ComponentProps<typeof MotionOverlay>) {
  const present = useIsPresent();
  return <MotionOverlay {...props} isExiting={!present} />;
}

interface OpenState {
  isOpen: boolean;
  setOpen: (open: boolean) => void;
}

function useOpenState(
  isOpen: boolean | undefined,
  onOpenChange?: (open: boolean) => void,
): OpenState {
  const trigger = useContext(OverlayTriggerStateContext);
  return {
    isOpen: isOpen ?? trigger?.isOpen ?? false,
    setOpen: (open) => {
      onOpenChange?.(open);
      trigger?.setOpen(open);
    },
  };
}

const panelStyles = tv({
  slots: {
    header: 'flex items-start justify-between gap-4',
    title: 'text-lg font-semibold tracking-[-0.01em] text-foreground',
    description: 'mt-1 text-sm text-foreground-muted',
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
}

/** A dialog in the middle of the screen, as wide as its `size`; it scrolls on a short screen. */
export function Dialog({
  role = 'dialog',
  size = 'md',
  isOpen,
  onOpenChange,
  className,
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
          className="fixed inset-0 z-modal flex min-h-full items-end justify-center overflow-y-auto bg-overlay/60 p-3 backdrop-blur-sm sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: preset.enter }}
          exit={{ opacity: 0, transition: preset.exit }}
        >
          <MotionModal
            className={cn(
              'w-full rounded-xl border border-border bg-surface p-6 shadow-xl inset-shadow-highlight',
              DIALOG_WIDTHS[size],
              className,
            )}
            initial={{ opacity: 0, y: preset.rise, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: preset.enter }}
            exit={{ opacity: 0, scale: 0.98, transition: preset.exit }}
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
          </MotionModal>
        </LeavingOverlay>
      ) : null}
    </AnimatePresence>
  );
}

const sheetStyles = tv({
  base: 'fixed flex flex-col overflow-y-auto border-border bg-surface p-6 shadow-xl',
  variants: {
    side: {
      start: 'inset-y-0 start-0 w-[85vw] max-w-sheet border-e',
      end: 'inset-y-0 end-0 w-[85vw] max-w-sheet border-s',
      bottom: 'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-xl border-t pt-3',
    },
  },
});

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
  const describedBy =
    content.description === undefined ? {} : { 'aria-describedby': descriptionId };
  return (
    <AnimatePresence>
      {state.isOpen ? (
        <LeavingOverlay
          isOpen
          onOpenChange={state.setOpen}
          isDismissable
          className="fixed inset-0 z-modal bg-overlay/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: preset.enter }}
          exit={{ opacity: 0, transition: preset.exit }}
        >
          <MotionModal
            className={sheetStyles({ side, className })}
            initial={SHEET_FROM[side]}
            animate={{ ...SHEET_AT[side], transition: preset.sheet }}
            exit={{ ...SHEET_FROM[side], transition: preset.exit }}
          >
            {side === 'bottom' ? (
              <span
                aria-hidden="true"
                className="mx-auto mb-4 h-1.5 w-10 shrink-0 rounded-full bg-border-strong"
              />
            ) : null}
            <AriaDialog {...describedBy} className="flex min-h-0 flex-1 flex-col outline-none">
              {({ close }) => (
                <DialogBody {...content} descriptionId={descriptionId} close={close} dismissable />
              )}
            </AriaDialog>
          </MotionModal>
        </LeavingOverlay>
      ) : null}
    </AnimatePresence>
  );
}
