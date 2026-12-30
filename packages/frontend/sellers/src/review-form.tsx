import { Card } from '@beautinique/frontend-app-shell';
import { ConfirmDialog } from '@beautinique/frontend-areas';
import { LeaveGuard, useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Badge, Button, Radio } from '@beautinique/frontend-components';
import {
  Form,
  RadioGroupFormField,
  SelectFormField,
  TextAreaFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import {
  SELLER_FORM_SECTIONS,
  SELLER_NOTE_MAX,
  type SellerFormSection,
  type SellerReview,
} from '@beautinique/shared-contracts';
import { useState, type RefObject } from 'react';
import { useWatch, type Control } from 'react-hook-form';

import type { Answering } from './answer.ts';
import {
  RIGHT,
  WRONG,
  checksSchema,
  noChecks,
  problemsOf,
  progressOf,
  reasonOptions,
  type Checks,
  type Problem,
} from './checks.ts';
import type { SellersAnswerClient } from './client.ts';
import type { OpenDocument } from './documents.tsx';
import { Failure, Problems } from './parts.tsx';
import { useSellers } from './provider.tsx';
import { ReviewSection } from './sections.tsx';
import { SECTION_TITLES } from './words.ts';

// An application that waits for its answer (D-553 rule 5): every part gets "Looks right" or "Needs a
// change", and only then the whole is approved or sent back, so the seller hears of everything at
// once.

/** How a part looks, and what is wrong with it. */
function PartCheck({
  section,
  control,
}: {
  section: SellerFormSection;
  control: Control<Checks, unknown, Checks>;
}) {
  const result = useWatch({ control, name: `${section}.result` });
  const reason = useWatch({ control, name: `${section}.reason` });
  return (
    <div className="flex flex-col gap-4 border-t border-border pt-4">
      <RadioGroupFormField
        control={control}
        name={`${section}.result`}
        label={`How does ${SECTION_TITLES[section]} look?`}
        orientation="horizontal"
      >
        <Radio value={RIGHT}>Looks right</Radio>
        <Radio value={WRONG}>Needs a change</Radio>
      </RadioGroupFormField>
      {result === WRONG ? (
        <>
          <SelectFormField
            control={control}
            name={`${section}.reason`}
            label="What is wrong?"
            options={reasonOptions(section)}
            isRequired
          />
          <TextAreaFormField
            control={control}
            name={`${section}.note`}
            label="Note to the seller"
            description={
              reason === 'other'
                ? 'The seller reads it with your answer.'
                : 'If it helps them to put it right. The seller reads it with your answer.'
            }
            maxLength={SELLER_NOTE_MAX}
            rows={2}
            isRequired={reason === 'other'}
          />
        </>
      ) : null}
    </div>
  );
}

function PartState({ result }: { result: string }) {
  if (result === '') return null;
  return result === WRONG ? (
    <Badge tone="error" dot>
      Needs a change
    </Badge>
  ) : (
    <Badge tone="success" dot>
      Looks right
    </Badge>
  );
}

const progressWords = ({ looked, of, wrong, isDone }: ReturnType<typeof progressOf>): string => {
  if (!isDone) {
    return `You have looked at ${String(looked)} of ${String(of)} parts. Look at all of them first, so that the seller hears of everything at once.`;
  }
  if (wrong.length === 0) return 'Every part looks right.';
  return wrong.length === 1
    ? 'One part needs a change. The seller puts it right and sends the application again.'
    : `${String(wrong.length)} parts need a change. The seller puts them right and sends the application again.`;
};

type Asked = { what: 'approve' } | { what: 'reject'; problems: readonly Problem[] };

export interface ReviewFormProps {
  review: SellerReview;
  /** The client that answers. */
  decides: SellersAnswerClient;
  answering: Answering;
  open?: OpenDocument;
  /** Where the keyboard goes once the answer is given and its buttons are gone. */
  after: RefObject<HTMLElement | null>;
  onAnswered: () => void;
}

/** The parts of an application with their checks, and the answer to the whole. */
export function ReviewForm({
  review,
  decides,
  answering: { isPending, failure, send },
  open,
  after,
  onAnswered,
}: ReviewFormProps) {
  const { appeals } = useSellers();
  const { toasts } = useDashboardAuth();
  const form = useZodForm(checksSchema, { defaultValues: noChecks() });
  const checks = useWatch({ control: form.control }) as Checks;
  const [asked, setAsked] = useState<Asked>();
  // What was asked stays on the dialog while it leaves.
  const [last, setLast] = useState(asked);
  if (asked !== undefined && asked !== last) setLast(asked);
  const [isAnswered, setAnswered] = useState(false);
  const progress = progressOf(checks);
  const { applicationId, version, business } = review;
  const name = business?.name ?? 'This seller';

  const answer = async (what: Asked) => {
    const params = { applicationId };
    const isTaken =
      what.what === 'approve'
        ? await send(decides.sellerApprove.route, () =>
            decides.sellerApprove({ params, body: { version } }),
          )
        : await send(decides.sellerReject.route, () =>
            decides.sellerReject({ params, body: { version, problems: [...what.problems] } }),
          );
    setAsked(undefined);
    if (!isTaken) return;
    setAnswered(true);
    toasts.add({
      tone: 'success',
      title: what.what === 'approve' ? `${name} is approved` : `${name} is sent back`,
      description: 'The seller hears of it now.',
    });
    onAnswered();
  };

  return (
    <Form
      form={form}
      aria-label="Your answer"
      className="gap-6"
      onSubmit={(values) => {
        const problems = problemsOf(values);
        setAsked(problems.length === 0 ? { what: 'approve' } : { what: 'reject', problems });
      }}
    >
      {SELLER_FORM_SECTIONS.map((section, index) => (
        <Card
          key={section}
          title={SECTION_TITLES[section]}
          index={index}
          headingLevel={2}
          aside={<PartState result={checks[section].result} />}
        >
          <ReviewSection
            section={section}
            review={review}
            {...(open === undefined ? {} : { open })}
          />
          <PartCheck section={section} control={form.control} />
        </Card>
      ))}
      <Card title={SECTION_TITLES.agreement} index={SELLER_FORM_SECTIONS.length} headingLevel={2}>
        <ReviewSection section="agreement" review={review} />
      </Card>
      <Card title="Your answer" index={SELLER_FORM_SECTIONS.length + 1} headingLevel={2}>
        <Failure failure={failure} />
        <p className="text-foreground-muted">{progressWords(progress)}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            type="submit"
            variant="outline"
            isDisabled={!progress.isDone || progress.wrong.length === 0}
          >
            Send it back
          </Button>
          <Button
            type="submit"
            variant="primary"
            isDisabled={!progress.isDone || progress.wrong.length > 0}
          >
            Approve
          </Button>
        </div>
      </Card>
      {progress.wrong.length > 0 && !isAnswered ? (
        <LeaveGuard title="Leave without an answer?" stay="Stay here">
          What you said of each part is not kept.
        </LeaveGuard>
      ) : null}
      <ConfirmDialog
        title={last?.what === 'reject' ? `Send ${name} back?` : `Approve ${name}?`}
        isOpen={asked !== undefined}
        focusAfter={after}
        isPending={isPending}
        confirm={last?.what === 'reject' ? 'Send it back' : 'Approve'}
        onConfirm={() => {
          if (asked !== undefined) void answer(asked);
        }}
        onClose={() => {
          setAsked(undefined);
        }}
      >
        {last?.what === 'reject' ? (
          <>
            <p>The seller gets this, and can put it right and send it again:</p>
            <Problems problems={last.problems} />
            {appeals === null ? null : (
              // Who sent it back does not answer its appeal (AC-ADMIN-2, SR-038).
              <p className="font-medium text-foreground">
                You will not be able to answer an appeal against this.
              </p>
            )}
          </>
        ) : (
          <p>
            It is a seller from now on, with its brand {review.brand?.name ?? ''}. This cannot be
            taken back here.
          </p>
        )}
      </ConfirmDialog>
    </Form>
  );
}
