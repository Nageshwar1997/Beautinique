import { Card } from '@beautinique/frontend-app-shell';
import { ConfirmDialog, useFocusAfterChange } from '@beautinique/frontend-areas';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Button, Dialog } from '@beautinique/frontend-components';
import {
  Form,
  SelectFormField,
  SubmitButton,
  TextAreaFormField,
  useZodForm,
} from '@beautinique/frontend-forms';
import {
  SELLER_NOTE_MAX,
  SELLER_REJECT_REASONS,
  type StoreStateReview,
} from '@beautinique/shared-contracts';
import { useState, type RefObject } from 'react';
import { enum as enumOf, strictObject } from 'zod';

import { useAnswer } from './answer.ts';
import { reasonOptions } from './checks.ts';
import type { SellersAnswerClient } from './client.ts';
import { Detail, Details } from './details.tsx';
import { DocumentList } from './documents.tsx';
import { PagedList } from './list-parts.tsx';
import { NOTE_ASKED, noteField } from './note.ts';
import { usePages } from './pages.ts';
import { Failure, Marks, StopNote } from './parts.tsx';
import { useSellers } from './provider.tsx';
import { dayOf, waitWords } from './words.ts';

// The GSTIN of one more state of an approved seller (D-553 rule 10): a number and its certificate, so
// it is answered here in the list.

const rejectSchema = strictObject({
  reason: enumOf(SELLER_REJECT_REASONS.gst, 'Choose what is wrong.'),
  note: noteField,
}).refine(({ reason, note }) => reason !== 'other' || note !== '', {
  path: ['note'],
  error: NOTE_ASKED,
});

function StateAnswer({
  state,
  decides,
  after,
  onSent,
}: {
  state: StoreStateReview;
  decides: SellersAnswerClient;
  after: RefObject<HTMLElement | null>;
  onSent: () => void;
}) {
  const { toasts } = useDashboardAuth();
  const { isPending, failure, send } = useAnswer();
  const [asked, setAsked] = useState<'approve' | 'reject'>();
  const form = useZodForm(rejectSchema, { defaultValues: { note: '' } });
  const { requestId, version, business, stateName } = state;
  const what = `${business}, ${stateName}`;
  const params = { requestId };
  const close = () => {
    setAsked(undefined);
  };
  const answer = async (
    route: Parameters<typeof send>[0],
    act: () => Promise<unknown>,
    title: string,
  ) => {
    const isTaken = await send(route, act);
    close();
    if (!isTaken) return;
    toasts.add({ tone: 'success', title, description: 'The seller hears of it now.' });
    onSent();
  };
  return (
    <>
      <Failure failure={failure} />
      <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        <Button
          variant="outline"
          aria-label={`Send it back: ${what}`}
          onPress={() => {
            setAsked('reject');
          }}
        >
          Send it back
        </Button>
        <Button
          variant="primary"
          aria-label={`Approve ${what}`}
          onPress={() => {
            setAsked('approve');
          }}
        >
          Approve
        </Button>
      </div>
      <ConfirmDialog
        title={`Add ${stateName} to ${business}?`}
        isOpen={asked === 'approve'}
        focusAfter={after}
        isPending={isPending}
        confirm="Approve"
        onConfirm={() => {
          void answer(
            decides.storeStateApprove.route,
            () => decides.storeStateApprove({ params, body: { version } }),
            `${stateName} is added to ${business}`,
          );
        }}
        onClose={close}
      >
        <p>The seller can sell from the warehouse of {stateName} from now on.</p>
      </ConfirmDialog>
      <Dialog
        title={`Send ${stateName} back?`}
        description={`${business} puts it right and sends it again.`}
        isOpen={asked === 'reject'}
        focusAfter={after}
        onOpenChange={(open) => {
          if (!open && !isPending) close();
        }}
      >
        <Form
          form={form}
          aria-label={`Send ${stateName} back`}
          onSubmit={({ reason, note }) =>
            answer(
              decides.storeStateReject.route,
              () =>
                decides.storeStateReject({
                  params,
                  body: { version, reason, note: note === '' ? null : note },
                }),
              `${stateName} is sent back`,
            )
          }
        >
          <SelectFormField
            control={form.control}
            name="reason"
            label="What is wrong?"
            options={reasonOptions('gst')}
            isRequired
          />
          <TextAreaFormField
            control={form.control}
            name="note"
            label="Note to the seller"
            description="The seller reads it with your answer."
            maxLength={SELLER_NOTE_MAX}
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onPress={close} isDisabled={isPending}>
              Cancel
            </Button>
            <SubmitButton variant="primary">Send it back</SubmitButton>
          </div>
        </Form>
      </Dialog>
    </>
  );
}

function StateCard({
  state,
  index,
  after,
  onSent,
}: {
  state: StoreStateReview;
  index: number;
  after: RefObject<HTMLElement | null>;
  onSent: () => void;
}) {
  const { opens, decides } = useSellers();
  const { requestId, business, brands, stateName, gstin, document, sentAt, days, late, stop } =
    state;
  return (
    <Card
      title={`${business}, ${stateName}`}
      index={index}
      aside={
        <span className="flex flex-wrap gap-2">
          <Marks late={late} marks={state.relatedParty ? ['relatedParty'] : []} />
        </span>
      }
    >
      <p className="text-sm text-foreground-muted">
        Sent on {dayOf(sentAt)}, waits for {waitWords(days)}.
      </p>
      <Details>
        <Detail label="Brands">{brands.join(', ')}</Detail>
        <Detail label={`GSTIN of ${stateName}`}>{gstin}</Detail>
        {state.relatedParty ? (
          <Detail label="Related to Beautinique">
            {`Yes, ${String(state.platformEquityPercent)}% is owned by its group`}
          </Detail>
        ) : null}
      </Details>
      {document === null ? null : (
        <DocumentList
          label={`GST certificate of ${stateName}`}
          documents={[document]}
          {...(opens === null
            ? {}
            : { open: () => opens.storeStateDocumentOpen({ params: { requestId } }) })}
        />
      )}
      {decides === null ? null : stop === null ? (
        <StateAnswer state={state} decides={decides} after={after} onSent={onSent} />
      ) : (
        <StopNote stop={stop} />
      )}
    </Card>
  );
}

/** The new states that wait for an answer, the oldest first. */
export function NewStatesTab({ part }: { part: RefObject<HTMLElement | null> }) {
  const { client } = useSellers();
  const its = usePages(client.storeStateQueue.key({ query: {} }), (cursor, options) =>
    client.storeStateQueue({ query: cursor }, options),
  );
  const focusAfterChange = useFocusAfterChange(its.pages.data);
  return (
    <PagedList
      its={its}
      route={client.storeStateQueue.route}
      what="The new states"
      next="The next states"
      empty="No new state waits."
    >
      <ul ref={its.list} className="grid items-start gap-4 lg:grid-cols-2">
        {its.items.map((state, index) => (
          <li key={`${state.requestId} ${String(state.version)}`}>
            <StateCard
              state={state}
              index={index % 20}
              after={part}
              onSent={() => {
                // Its card goes with the answer.
                focusAfterChange(() => part.current);
              }}
            />
          </li>
        ))}
      </ul>
    </PagedList>
  );
}
