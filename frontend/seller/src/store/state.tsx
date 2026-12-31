import { Card, NotFoundState, ReadProblem } from '@beautinique/frontend-app-shell';
import { NO_WORD_KINDS, toUiError } from '@beautinique/frontend-api-client';
import { useDashboardAuth } from '@beautinique/frontend-auth-ui';
import { Alert, Badge, Button, Link, Skeleton } from '@beautinique/frontend-components';
import {
  Form,
  FormError,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { BackIcon } from '@beautinique/frontend-icons';
import { Detail, Details, DocumentList, reasonWords } from '@beautinique/frontend-sellers';
import type { GstinCheck, StoreState } from '@beautinique/shared-contracts';
import { useParams } from 'react-router';
import { strictObject, string } from 'zod';

import { Failure, useAct } from '../onboarding/act.tsx';
import { FileField } from '../onboarding/documents.tsx';
import { GstinField, gstinProblem } from '../onboarding/gstin.tsx';
import { HoldProvider, useHold } from '../onboarding/hold.tsx';
import { ProblemAlert } from '../onboarding/section-page.tsx';
import { useFocusOnNew } from '../focus.ts';
import { useSellerClient } from '../seller.tsx';
import { STATE_WORDS, useKeepState, useStore } from './store.ts';

// One more state of the store (D-553 rule 10): its GSTIN and its certificate, sent to Seller Ops as
// often as it takes.

const ABOUT = 'We have a warehouse open here. To sell from it, add its GSTIN and certificate.';

function StateForm({ state, gstinCheck }: { state: StoreState; gstinCheck: GstinCheck }) {
  const client = useSellerClient();
  const { toasts } = useDashboardAuth();
  const { keep, readAgain } = useKeepState();
  const { stateCode, name, gstCode, version, document } = state;
  const params = { stateCode: String(stateCode) };
  const form = useZodForm(
    strictObject({
      gstin: string()
        .trim()
        .toUpperCase()
        .superRefine((gstin, context) => {
          const message =
            gstin === '' ? 'Write the GSTIN.' : gstinProblem(gstin, gstCode, gstinCheck);
          if (message !== undefined) context.addIssue({ code: 'custom', message });
        }),
    }),
    { defaultValues: { gstin: state.gstin ?? '' } },
  );
  useHold(form.formState.isDirty && !form.formState.isSubmitting ? 'form' : null);
  return (
    <Card title={`GST of ${name}`} index={0} headingLevel={2}>
      <Form
        form={form}
        aria-label={`GST of ${name}`}
        className="flex flex-col gap-5"
        onSubmit={async ({ gstin }) => {
          const fail = (
            message: string,
            more: Partial<Parameters<typeof applyServerErrors>[1]> = {},
          ) => {
            applyServerErrors(form, { message, fieldErrors: {}, requestId: null, ...more });
          };
          if (document === null) {
            fail(`Add the GST certificate of ${name} first.`);
            return;
          }
          try {
            const after = await client.storeStateSend({ params, body: { version, gstin } });
            form.reset({ gstin });
            keep(after);
            toasts.add({
              tone: 'success',
              title: `${name} is sent to Seller Ops`,
              description: 'You see the answer here and in your inbox.',
            });
          } catch (error) {
            const failure = toUiError(error, client.storeStateSend.route);
            // It may be sent all the same.
            if (failure.kind === 'conflict' || NO_WORD_KINDS.has(failure.kind)) void readAgain();
            fail(failure.message, {
              fieldErrors: failure.fieldErrors,
              requestId: failure.requestId ?? null,
            });
          }
        }}
      >
        <FormError />
        <GstinField form={form} name="gstin" state={state} gstinCheck={gstinCheck} />
        <FileField
          label={`GST certificate of ${name}`}
          description="With the address of our warehouse there as an additional place of business. Only a dummy one. It is kept as soon as it is added."
          documents={document === null ? [] : [document]}
          max={1}
          steps={{
            sign: (body, options) => client.storeStateUpload({ params, body }, options),
            add: async (documentId, options) => {
              const after = await client.storeStateDocument(
                { params: { ...params, documentId } },
                options,
              );
              if (after.added) keep(after.state);
              return after.added;
            },
            readAgain,
          }}
        />
        <SubmitButton variant="primary" className="w-full sm:w-auto sm:self-end">
          Send to Seller Ops
        </SubmitButton>
      </Form>
    </Card>
  );
}

/** What is sent, or on the store. */
function StateDetails({ state }: { state: StoreState }) {
  const { name, gstin, document } = state;
  return (
    <>
      <Details>
        <Detail label="GSTIN">{gstin}</Detail>
      </Details>
      {document === null ? null : (
        <DocumentList label={`GST certificate of ${name}`} documents={[document]} />
      )}
    </>
  );
}

function SentState({ state }: { state: StoreState }) {
  const client = useSellerClient();
  const { toasts } = useDashboardAuth();
  const { keep, readAgain } = useKeepState();
  const { isPending, failure, run } = useAct(readAgain);
  return (
    <Card title="It is with Seller Ops" index={0} headingLevel={2}>
      <Failure failure={failure} />
      <p className="text-foreground-muted">
        They check it, and the answer comes here and to your inbox. To change something, take it
        back.
      </p>
      <StateDetails state={state} />
      <Button
        variant="outline"
        className="w-full sm:w-auto sm:self-start"
        isPending={isPending}
        onPress={() =>
          void run(async () => {
            keep(
              await client.storeStateTakeBack({ params: { stateCode: String(state.stateCode) } }),
            );
            toasts.add({
              tone: 'success',
              title: 'Taken back',
              description: 'Send it again when you are ready.',
            });
          })
        }
      >
        Take it back
      </Button>
    </Card>
  );
}

function StateBody({ state, gstinCheck }: { state: StoreState; gstinCheck: GstinCheck }) {
  switch (state.status) {
    case 'submitted':
      return <SentState state={state} />;
    case 'approved':
      return (
        <Card title={`You sell from ${state.name}`} index={0} headingLevel={2}>
          <StateDetails state={state} />
        </Card>
      );
    case 'toDo':
    case 'rejected':
      return (
        <>
          {state.rejection === null ? null : (
            <ProblemAlert
              problem={{ reason: reasonWords(state.rejection.reason), note: state.rejection.note }}
              at={state.rejection.at}
            />
          )}
          <StateForm state={state} gstinCheck={gstinCheck} />
        </>
      );
  }
}

/** The page of one state, for the route `/states/:stateCode`. */
export function StatePage() {
  const { stateCode = '' } = useParams();
  const client = useSellerClient();
  const { page, isOpening } = useStore();
  const state = page.data?.states.find((one) => String(one.stateCode) === stateCode);
  const part = useFocusOnNew(state?.status);
  if (page.data !== undefined && state === undefined) return <NotFoundState />;
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-6 px-gutter py-8">
      <Link href="/" variant="standalone" className="inline-flex items-center gap-2 self-start">
        <BackIcon size={20} />
        Home
      </Link>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1
            tabIndex={-1}
            className="min-w-0 font-display text-3xl font-semibold wrap-anywhere focus:outline-none"
          >
            {state?.name ?? 'One more state'}
          </h1>
          {state === undefined ? null : (
            <Badge tone={STATE_WORDS[state.status].tone} dot>
              {STATE_WORDS[state.status].label}
            </Badge>
          )}
        </div>
        <p className="text-foreground-muted">{ABOUT}</p>
      </header>
      {isOpening ? (
        <Alert tone="info" title="Your store is not open yet">
          A state is added to the store of an approved seller. Home shows where yours is.
        </Alert>
      ) : (
        <ReadProblem page={page} route={client.store.route} what="Your store" />
      )}
      {page.isPending ? (
        <div aria-busy="true">
          <p role="status" className="sr-only">
            Loading your store
          </p>
          <Skeleton shape="block" className="h-72 w-full" />
        </div>
      ) : null}
      {page.data === undefined || state === undefined ? null : (
        <HoldProvider>
          <div
            ref={part}
            tabIndex={-1}
            className="flex flex-col gap-6 rounded-xl focus-visible:focus-ring"
          >
            <StateBody key={state.status} state={state} gstinCheck={page.data.gstinCheck} />
          </div>
        </HoldProvider>
      )}
    </div>
  );
}
