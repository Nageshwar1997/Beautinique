import {
  CodeFormField,
  Form,
  FormError,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { useState } from 'react';

import { useStaffAuth } from './config.tsx';
import { useLock } from './countdown.ts';
import { failureOf, withFieldHint } from './failure.ts';
import { MyDevices } from './my-devices.tsx';
import { PROOF_HINTS } from './proof.tsx';
import { RecoveryCodesView } from './recovery-codes.tsx';
import { codeStepSchema } from './schemas.ts';
import { useStaffSession } from './session.tsx';

function NewRecoveryCodes() {
  const auth = useStaffAuth();
  const { session } = useStaffSession();
  const [codes, setCodes] = useState<string[] | null>(null);
  const form = useZodForm(codeStepSchema, { defaultValues: { code: '' } });
  const { locked, labelOr, lock } = useLock();
  if (codes !== null) {
    return (
      <RecoveryCodesView
        codes={codes}
        email={session.email}
        appName={auth.appName}
        clock={auth.clock}
        continueLabel="Done"
        onContinue={() => {
          setCodes(null);
          form.reset();
          auth.toasts.add({
            title: 'New recovery codes are ready',
            description: 'The old ones no longer work.',
            tone: 'success',
          });
        }}
      />
    );
  }
  return (
    <Form
      form={form}
      aria-label="New recovery codes"
      onSubmit={async (values) => {
        try {
          const answer = await auth.client.newRecoveryCodes({ body: { code: values.code } });
          setCodes(answer.recoveryCodes);
        } catch (error) {
          const failure = failureOf(error, auth.client.newRecoveryCodes.route);
          lock(failure.retryAfterSeconds);
          applyServerErrors(
            form,
            failure.code === 'IDENTITY_CODE_WRONG'
              ? withFieldHint(failure, 'code', PROOF_HINTS.code)
              : failure,
          );
        }
      }}
    >
      <p className="text-sm text-foreground-muted">
        A recovery code signs you in once when your authenticator app is not with you. Make new ones
        when few are left or someone may have seen them: the old ones stop working.
      </p>
      <FormError />
      <CodeFormField control={form.control} name="code" label="Code from your authenticator app" />
      <SubmitButton variant="primary" className="self-start" isDisabled={locked}>
        {labelOr('Make new recovery codes')}
      </SubmitButton>
    </Form>
  );
}

/**
 * `/account/security`: "My devices" (D-535), and new recovery codes with the person's own code
 * (D-185).
 */
export function SecurityPage() {
  const { client, toasts } = useStaffAuth();
  const { session } = useStaffSession();
  return (
    <div className="mx-auto flex w-full max-w-192 flex-col gap-6 px-gutter py-6 md:py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-semibold">Security</h1>
        <p className="text-foreground-muted">Your devices and your recovery codes.</p>
      </header>
      <MyDevices client={client} toasts={toasts} email={session.email} />
      <section
        aria-labelledby="security-codes"
        className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6 shadow-sm"
      >
        <h2 id="security-codes" className="text-lg font-semibold">
          Recovery codes
        </h2>
        <NewRecoveryCodes />
      </section>
    </div>
  );
}
