import { Card, ReadProblem } from '@beautinique/frontend-app-shell';
import { NO_WORD_KINDS, toUiError } from '@beautinique/frontend-api-client';
import { Alert, Badge, Skeleton } from '@beautinique/frontend-components';
import {
  CheckboxFormField,
  Form,
  FormError,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import {
  ApiError,
  type RouteOutput,
  type SellerApplication,
  type identityRoutes,
} from '@beautinique/shared-contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { boolean, object } from 'zod';

import { useSellerClient } from '../seller.tsx';
import { dayOf, isOpen, useKeep } from './application.tsx';
import { SectionDetails } from './details.tsx';
import { SectionPage } from './section-page.tsx';

// The seller agreement (D-552 rule 6): its version of now, and two empty ticks, one for the text and
// one for the undertaking (D-240). A new version is read and agreed to again.

type Policy = RouteOutput<typeof identityRoutes.policies.get>;

const schema = object({
  agreed: boolean().refine((is) => is, 'Tick this once you have read the agreement.'),
  undertaking: boolean().refine((is) => is, 'Tick this to give the undertaking.'),
});
const NO_TICKS = { agreed: false, undertaking: false };
const PARAMS = { policy: 'sellerAgreement' } as const;

function Agree({
  policy,
  onChanged,
}: {
  policy: Policy;
  /** The text is another one by now: the server's words, for above the new one. */
  onChanged: (message: string) => void;
}) {
  const client = useSellerClient();
  const queryClient = useQueryClient();
  const { readAgain, say } = useKeep();
  const form = useZodForm(schema, { defaultValues: NO_TICKS });
  return (
    <Card title="Do you agree?" index={1} headingLevel={2}>
      <Form
        form={form}
        aria-label="Do you agree?"
        className="flex flex-col gap-5"
        onSubmit={async () => {
          try {
            await client.policyAgree({
              params: PARAMS,
              body: { version: policy.version, agreed: true, undertaking: true },
            });
            await readAgain();
            say('Agreed', `Version ${policy.version} of the seller agreement.`);
          } catch (error) {
            const failure = toUiError(error, client.policyAgree.route);
            if (error instanceof ApiError && error.code === 'IDENTITY_POLICY_CHANGED') {
              // Another text: it is read first, and ticked anew, in a form of its own.
              onChanged(failure.message);
              form.reset(NO_TICKS);
              await queryClient.invalidateQueries({ queryKey: client.policy.routeKey });
              return;
            }
            if (NO_WORD_KINDS.has(failure.kind)) void readAgain();
            applyServerErrors(form, {
              message: failure.message,
              requestId: failure.requestId ?? null,
            });
          }
        }}
      >
        <FormError />
        <CheckboxFormField control={form.control} name="agreed">
          I have read the seller agreement, version {policy.version}, and agree to it
        </CheckboxFormField>
        <div className="flex flex-col gap-3 border-t border-border pt-5">
          <h3 className="font-semibold">Your undertaking</h3>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-foreground-muted">
            {policy.undertaking.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <CheckboxFormField control={form.control} name="undertaking">
            I give this undertaking for everything I sell here
          </CheckboxFormField>
        </div>
        <SubmitButton variant="primary" className="w-full sm:w-auto sm:self-end">
          Agree
        </SubmitButton>
      </Form>
    </Card>
  );
}

function Agreement({ application }: { application: SellerApplication }) {
  const client = useSellerClient();
  const page = useQuery(client.policy.query({ params: PARAMS }));
  const policy = page.data;
  const [changed, setChanged] = useState<string>();
  const { agreed } = application.agreement;
  const isAgreed = policy !== undefined && agreed?.version === policy.version;
  return (
    <>
      <ReadProblem page={page} route={client.policy.route} what="The seller agreement" />
      {page.isPending ? <Skeleton shape="block" className="h-96 w-full" /> : null}
      {policy === undefined ? null : (
        <>
          {isAgreed || !isOpen(application) ? (
            <Alert tone={agreed === null ? 'info' : 'success'}>
              <SectionDetails section="agreement" application={application} />
            </Alert>
          ) : changed !== undefined ? (
            <Alert tone="warning" live title="The agreement has changed">
              {changed}
            </Alert>
          ) : agreed === null ? null : (
            <Alert tone="warning" title="The agreement has changed">
              You agreed to version {agreed.version}. Read this one, and agree to it before you send
              your application.
            </Alert>
          )}
          <Card
            title={policy.title}
            index={0}
            headingLevel={2}
            aside={policy.dummy ? <Badge tone="warning">DUMMY</Badge> : null}
          >
            <p className="text-sm text-foreground-muted">
              Version {policy.version}, from {dayOf(policy.publishedAt)}
              {policy.dummy ? '. No licensed lawyer has checked this text yet.' : '.'}
            </p>
            <ol className="flex flex-col gap-5">
              {policy.sections.map(({ title, paragraphs }) => (
                <li key={title} className="flex flex-col gap-1.5">
                  {/* With its number: the undertaking and Seller Ops name a clause by it. */}
                  <h3 className="font-semibold">{title}</h3>
                  {paragraphs.map((paragraph) => (
                    <p key={paragraph} className="text-foreground-muted">
                      {paragraph}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          </Card>
          {isAgreed || !isOpen(application) ? null : (
            <Agree key={policy.version} policy={policy} onChanged={setChanged} />
          )}
        </>
      )}
    </>
  );
}

export function AgreementPage() {
  const agreement = (application: SellerApplication) => <Agreement application={application} />;
  return (
    <SectionPage section="agreement" details={agreement}>
      {agreement}
    </SectionPage>
  );
}
