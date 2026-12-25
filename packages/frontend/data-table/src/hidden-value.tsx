import {
  Alert,
  Button,
  Dialog,
  Select,
  TextArea,
  useMotionPreset,
} from '@beautinique/frontend-components';
import { m } from 'motion/react';
import { useRef, useState, type RefObject, type SyntheticEvent } from 'react';

// Hidden facts in a staff list (DS-10.5, SR-039): the list shows a masked form ("R••• K•••"); "Show
// details" asks why (a reason from the list and a few words), then the app's route gives the value
// and keeps the reason in audit. The value is shown here only, never kept.

/** Why a hidden fact is asked for: one reason of the list, and a few words. */
export interface RevealWhy {
  reason: string;
  note: string;
}

/** The fewest characters of the words with a reason. */
export const REVEAL_NOTE_MIN = 10;
/** The most characters of the words with a reason. */
export const REVEAL_NOTE_MAX = 300;

export interface HiddenValueProps {
  /** What is hidden, such as "Phone": the dialog's title and the button's name say it. */
  label: string;
  /** The masked form the list shows. */
  masked: string;
  /** The reasons one may give, the list of the dialog (DS-10.5). */
  reasons: readonly string[];
  /**
   * Asks the app's route for the value with why; the route writes the audit entry. Rejects with a
   * message to show when the value is not given.
   */
  onReveal: (why: RevealWhy) => Promise<string>;
}

/** A masked fact with "Show details": the value after a reason, in place of the mask. */
export function HiddenValue({ label, masked, reasons, onReveal }: HiddenValueProps) {
  const preset = useMotionPreset();
  const [value, setValue] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const shown = useRef<HTMLSpanElement>(null);
  if (value !== null) {
    return (
      <m.span
        // The button that opened the dialog went with the mask: the value takes the focus, and a
        // screen reader reads it (DS-8.4).
        ref={shown}
        tabIndex={-1}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: preset.enter }}
        className="rounded-sm wrap-anywhere outline-none focus-visible:focus-ring"
      >
        {value}
      </m.span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className="wrap-anywhere">{masked}</span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Show details: ${label}`}
        onPress={() => {
          setOpen(true);
        }}
      >
        Show details
      </Button>
      <RevealDialog
        label={label}
        reasons={reasons}
        isOpen={open}
        onOpenChange={setOpen}
        focusAfter={shown}
        onReveal={async (why) => {
          setValue(await onReveal(why));
          setOpen(false);
        }}
      />
    </span>
  );
}

interface RevealDialogProps {
  label: string;
  reasons: readonly string[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  focusAfter: RefObject<HTMLElement | null>;
  onReveal: (why: RevealWhy) => Promise<void>;
}

function RevealDialog({
  label,
  reasons,
  isOpen,
  onOpenChange,
  focusAfter,
  onReveal,
}: RevealDialogProps) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const formId = `reveal-${label.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
  const reasonError = checked && reason === null ? 'Choose a reason.' : undefined;
  const noteError =
    checked && note.trim().length < REVEAL_NOTE_MIN
      ? `Write ${String(REVEAL_NOTE_MIN)} characters or more.`
      : undefined;

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setChecked(true);
    if (reason === null || note.trim().length < REVEAL_NOTE_MIN) return;
    setPending(true);
    setFailure(null);
    try {
      await onReveal({ reason, note: note.trim() });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'The details did not come. Try again.');
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      title={`Show ${label.toLowerCase()}`}
      description="Why you need it is kept with your name in the audit."
      isOpen={isOpen}
      // While the question is on its way the dialog stays: a refusal must find its form.
      onOpenChange={(open) => {
        if (!pending) onOpenChange(open);
      }}
      focusAfter={focusAfter}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close} isDisabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} isPending={pending}>
            Show
          </Button>
        </>
      )}
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-4"
      >
        {failure === null ? null : (
          <Alert tone="error" live>
            {failure}
          </Alert>
        )}
        <Select
          label="Reason"
          options={reasons.map((each) => ({ value: each, label: each }))}
          value={reason}
          onChange={setReason}
          {...(reasonError === undefined ? {} : { errorMessage: reasonError })}
          isRequired
        />
        <TextArea
          label="In a few words"
          maxLength={REVEAL_NOTE_MAX}
          value={note}
          onChange={setNote}
          {...(noteError === undefined ? {} : { errorMessage: noteError })}
          isRequired
        />
      </form>
    </Dialog>
  );
}
