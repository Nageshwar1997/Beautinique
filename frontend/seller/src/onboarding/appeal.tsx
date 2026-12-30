import { Card } from '@beautinique/frontend-app-shell';
import { NO_WORD_KINDS, toUiError } from '@beautinique/frontend-api-client';
import { Alert, Badge, Button, Dialog, Link } from '@beautinique/frontend-components';
import {
  Form,
  FormError,
  SubmitButton,
  TextAreaFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import {
  LINK_LIKE,
  SELLER_APPEAL_MAX,
  type SellerApplication,
} from '@beautinique/shared-contracts';
import { useState } from 'react';
import { strictObject, string } from 'zod';

import { useSellerClient } from '../seller.tsx';
import { Failure, useAct } from './act.tsx';
import { REVIEW_PATH, dayOf, useKeep } from './application.tsx';

// The appeal of an answer (D-553 rule 6): once for each, as long as nothing was changed since and
// the files are there. While it is with the Lead of Seller Ops, the application stays as it was.

const appealSchema = strictObject({
  text: string()
    .trim()
    .min(10, 'Write why the answer is wrong, in 10 characters or more.')
    .max(SELLER_APPEAL_MAX, `Write ${String(SELLER_APPEAL_MAX)} characters or fewer.`)
    .refine((text) => !LINK_LIKE.test(text), 'Leave links out: nobody opens them.'),
});

function AppealForm({
  application,
  onClose,
  onSending,
}: {
  application: SellerApplication;
  onClose: () => void;
  onSending: (is: boolean) => void;
}) {
  const client = useSellerClient();
  const { keep, readAgain, say } = useKeep();
  const form = useZodForm(appealSchema, { defaultValues: { text: '' } });
  return (
    <Form
      form={form}
      aria-label="Your appeal"
      onSubmit={async ({ text }) => {
        onSending(true);
        try {
          keep(await client.appealSend({ body: { version: application.version, text } }));
          say('Your appeal is sent', 'You see the answer on this page.');
        } catch (error) {
          const failure = toUiError(error, client.appealSend.route);
          applyServerErrors(form, {
            message: failure.message,
            fieldErrors: failure.fieldErrors,
            requestId: failure.requestId ?? null,
          });
          if (failure.kind === 'conflict' || NO_WORD_KINDS.has(failure.kind)) void readAgain();
        } finally {
          onSending(false);
        }
      }}
    >
      <FormError />
      <TextAreaFormField
        control={form.control}
        name="text"
        label="Why the answer is wrong"
        description="Say what they missed, and where to find it in your application or its documents."
        maxLength={SELLER_APPEAL_MAX}
        rows={5}
        isRequired
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onPress={onClose} isDisabled={form.formState.isSubmitting}>
          Cancel
        </Button>
        <SubmitButton variant="primary">Send my appeal</SubmitButton>
      </div>
    </Form>
  );
}

/** Under an answer that was sent back: the way to appeal it, or what became of an appeal. */
export function AppealPart({ application }: { application: SellerApplication }) {
  const [isOpen, setOpen] = useState(false);
  const [isSending, setSending] = useState(false);
  const appeal = application.rejection?.appeal;
  if (appeal?.state === 'kept') {
    return (
      <Alert tone="info" title="The answer stays after your appeal">
        {appeal.note === null ? null : (
          <p className="wrap-anywhere whitespace-pre-line">{appeal.note}</p>
        )}
        <p>From the Lead of Seller Ops. Put it right as it says, and send it again.</p>
      </Alert>
    );
  }
  if (appeal?.state !== 'open') return null;
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-foreground-muted">
        Is everything right already? You can appeal this answer once, before you change anything.
      </p>
      <Button
        variant="outline"
        className="shrink-0"
        onPress={() => {
          setOpen(true);
        }}
      >
        Appeal
      </Button>
      <Dialog
        title="Appeal the answer"
        description="The Lead of Seller Ops looks at your application again, never the one who answered it. It goes as it was, and you cannot change it while they look."
        isOpen={isOpen}
        onOpenChange={(open) => {
          if (!open && !isSending) setOpen(false);
        }}
      >
        <AppealForm
          application={application}
          onSending={setSending}
          onClose={() => {
            setOpen(false);
          }}
        />
      </Dialog>
    </div>
  );
}

/** While the appeal is with Seller Ops. */
export function AppealedCard({ application }: { application: SellerApplication }) {
  const client = useSellerClient();
  const { keep, readAgain, say } = useKeep();
  const { isPending, failure, run } = useAct(readAgain);
  const appeal = application.rejection?.appeal;
  return (
    <Card
      title="Your appeal is with Seller Ops"
      index={0}
      headingLevel={2}
      aside={
        <Badge tone="info" dot>
          Appeal sent
        </Badge>
      }
    >
      <Failure failure={failure} />
      <p className="text-foreground-muted">
        {appeal?.sentAt == null ? '' : `You sent it on ${dayOf(appeal.sentAt)}. `}
        The Lead looks at your application once more, and the answer comes here. Its documents stay
        until then. To change something instead, take the appeal back; you cannot send it a second
        time.
      </p>
      {appeal?.text == null ? null : (
        <blockquote className="border-s-2 border-border ps-4 wrap-anywhere whitespace-pre-line">
          {appeal.text}
        </blockquote>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          variant="outline"
          isPending={isPending}
          onPress={() =>
            void run(async () => {
              keep(await client.appealTakeBack());
              say('The appeal is taken back', 'Put right what the answer says, and send it again.');
            })
          }
        >
          Take the appeal back
        </Button>
        <Link href={REVIEW_PATH} className="self-start sm:self-center">
          See your application
        </Link>
      </div>
    </Card>
  );
}
