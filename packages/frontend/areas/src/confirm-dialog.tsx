import { Button, Dialog } from '@beautinique/frontend-components';
import type { ReactNode, RefObject } from 'react';

export interface ConfirmDialogProps {
  title: string;
  isOpen: boolean;
  /** Where the focus goes when the button that opened it has gone (DS-8.4). */
  focusAfter?: RefObject<HTMLElement | null>;
  isPending: boolean;
  confirm: string;
  /** The way out, in other words where the action is itself a cancel. @default 'Cancel' */
  dismiss?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** A yes-or-no dialog of a page (DS-6.12): the action waits for its answer and closes after it. */
export function ConfirmDialog({
  title,
  isOpen,
  focusAfter,
  isPending,
  confirm,
  dismiss = 'Cancel',
  destructive,
  onConfirm,
  onClose,
  children,
}: ConfirmDialogProps) {
  return (
    <Dialog
      role="alertdialog"
      size="sm"
      title={title}
      isOpen={isOpen}
      {...(focusAfter === undefined ? {} : { focusAfter })}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close} isDisabled={isPending}>
            {dismiss}
          </Button>
          <Button
            variant={destructive === true ? 'destructive' : 'primary'}
            isPending={isPending}
            onPress={onConfirm}
          >
            {confirm}
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-2 text-sm text-foreground-muted">{children}</div>
    </Dialog>
  );
}
