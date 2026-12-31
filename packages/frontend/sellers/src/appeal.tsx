import { Card } from '@beautinique/frontend-app-shell';
import { ConfirmDialog } from '@beautinique/frontend-areas';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Button, Dialog } from '@beautinique/frontend-components';
import { Form, SubmitButton, TextAreaFormField, useZodForm } from '@beautinique/frontend-forms';
import { SELLER_NOTE_MAX, type SellerReview } from '@beautinique/shared-contracts';
import { useState, type RefObject } from 'react';
import { strictObject } from 'zod';

import type { Answering } from './answer.ts';
import type { SellersAnswerClient } from './client.ts';
import { noteField } from './note.ts';
import { Failure } from './parts.tsx';
import { dayOf } from './words.ts';

// The appeal of an application that was sent back (D-553 rule 6): what the seller says, and the
// Lead's one answer to it.

/** What the seller says of the answer, and what came of it. */
export function AppealCard({ review, index }: { review: SellerReview; index: number }) {
  const { appeal } = review;
  if (appeal === null) return null;
  return (
    <Card title="The seller’s appeal" index={index} headingLevel={2}>
      <p className="text-sm text-foreground-muted">
        Sent on {dayOf(appeal.sentAt)}: why the answer is wrong.
      </p>
      <p className="wrap-anywhere whitespace-pre-line">{appeal.text}</p>
      {appeal.note === null ? null : (
        <p className="border-t border-border pt-4 wrap-anywhere">The answer stays: {appeal.note}</p>
      )}
    </Card>
  );
}

const keepSchema = strictObject({
  note: noteField.refine((note) => note !== '', 'Write why the answer stays.'),
});

export interface AppealAnswerProps {
  review: SellerReview;
  /** The client that answers: the Lead's. */
  appeals: SellersAnswerClient;
  answering: Answering;
  index: number;
  after: RefObject<HTMLElement | null>;
  onAnswered: () => void;
}

/** The two answers to an appeal: the seller is approved now, or the answer stays with a note why. */
export function AppealAnswer({
  review,
  appeals,
  answering: { isPending, failure, send },
  index,
  after,
  onAnswered,
}: AppealAnswerProps) {
  const { toasts } = useDashboardAuth();
  const [asked, setAsked] = useState<'approve' | 'keep'>();
  const form = useZodForm(keepSchema, { defaultValues: { note: '' } });
  const { applicationId, version, business } = review;
  const name = business?.name ?? 'This seller';
  const params = { applicationId };
  const close = () => {
    setAsked(undefined);
  };
  // One that was not taken says why on the card, with the note still in its dialog.
  const answer = async (
    route: Parameters<Answering['send']>[0],
    act: () => Promise<unknown>,
    title: string,
  ) => {
    const isTaken = await send(route, act);
    close();
    if (!isTaken) return;
    toasts.add({ tone: 'success', title, description: 'The seller hears of it now.' });
    onAnswered();
  };
  return (
    <Card title="Your answer" index={index} headingLevel={2}>
      <Failure failure={failure} />
      <p className="text-foreground-muted">
        Approve it as it was sent, or keep the answer with a note why. The seller has no other
        appeal against it, and can always put the application right and send it again.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          onPress={() => {
            setAsked('keep');
          }}
        >
          Keep the answer
        </Button>
        <Button
          variant="primary"
          onPress={() => {
            setAsked('approve');
          }}
        >
          Approve
        </Button>
      </div>
      <ConfirmDialog
        title={`Approve ${name}?`}
        isOpen={asked === 'approve'}
        focusAfter={after}
        isPending={isPending}
        confirm="Approve"
        onConfirm={() => {
          void answer(
            appeals.appealApprove.route,
            () => appeals.appealApprove({ params, body: { version } }),
            `${name} is approved`,
          );
        }}
        onClose={close}
      >
        <p>
          It is a seller from now on, with its brand {review.brand?.name ?? ''}. This cannot be
          taken back here.
        </p>
      </ConfirmDialog>
      <Dialog
        title="Keep the answer?"
        description="The application stays as it was sent back. The seller reads your note."
        isOpen={asked === 'keep'}
        focusAfter={after}
        onOpenChange={(open) => {
          if (!open && !isPending) close();
        }}
      >
        <Form
          form={form}
          aria-label="Keep the answer"
          onSubmit={({ note }) =>
            answer(
              appeals.appealKeep.route,
              () => appeals.appealKeep({ params, body: { version, note } }),
              'The answer stays',
            )
          }
        >
          <TextAreaFormField
            control={form.control}
            name="note"
            label="Why the answer stays"
            maxLength={SELLER_NOTE_MAX}
            isRequired
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onPress={close} isDisabled={isPending}>
              Cancel
            </Button>
            <SubmitButton variant="primary">Keep the answer</SubmitButton>
          </div>
        </Form>
      </Dialog>
    </Card>
  );
}
