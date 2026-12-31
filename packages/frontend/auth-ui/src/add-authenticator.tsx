import { Alert, Button } from '@beautinique/frontend-components';
import {
  Form,
  FormError,
  PasswordFormField,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { identityRoutes, type RouteOutput } from '@beautinique/shared-contracts';
import { useState } from 'react';

import { useDashboardAuth, usePagesClient } from './config.tsx';
import { useLock } from './countdown.ts';
import { failureOf } from './failure.ts';
import { FirstCodeStep } from './first-code.tsx';
import { RecoveryCodesView } from './recovery-codes.tsx';
import { passwordAgainSchema } from './schemas.ts';
import { useDashboardSession } from './session.tsx';

// An authenticator by one's own choice (D-554 rule 7), of an account whose role asks for none: the
// password again, the key with its first code, and the recovery codes, once. In a chunk of its own with
// the QR code's library.

export const ADD_AUTHENTICATOR_ROUTES = Object.freeze({
  authenticatorStart: identityRoutes.authenticator.start,
  authenticatorAdd: identityRoutes.authenticator.add,
});

type Started = RouteOutput<(typeof ADD_AUTHENTICATOR_ROUTES)['authenticatorStart']>;

const EXISTS = 'IDENTITY_AUTHENTICATOR_EXISTS';
/** The answers after which the first code is of no use any more. */
const OVER: ReadonlySet<string> = new Set(['IDENTITY_CHALLENGE_EXPIRED', EXISTS]);

function PasswordAgain({
  notice,
  onStarted,
  onExists,
}: {
  notice: string | undefined;
  onStarted: (started: Started) => void;
  onExists: () => Promise<void>;
}) {
  const client = usePagesClient(ADD_AUTHENTICATOR_ROUTES);
  const form = useZodForm(passwordAgainSchema, { defaultValues: { password: '' } });
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Add an authenticator app"
      onSubmit={async (values) => {
        try {
          onStarted(await client.authenticatorStart({ body: values }));
        } catch (error) {
          const failure = failureOf(error, client.authenticatorStart.route);
          if (failure.code === EXISTS) {
            await onExists();
            return;
          }
          lock(failure.retryAfterSeconds);
          applyServerErrors(form, failure);
        }
      }}
    >
      <p className="text-sm text-foreground-muted">
        An app on your phone, such as Google Authenticator, gives a new code every 30 seconds. With
        it, every sign-in asks for your password and that code, so a stolen password alone opens
        nothing. Once it is added, it stays on.
      </p>
      {notice === undefined ? null : (
        <Alert tone="warning" live>
          {notice}
        </Alert>
      )}
      <FormError />
      <PasswordFormField control={form.control} name="password" label="Your password" />
      <SubmitButton variant="primary" className="self-start" isDisabled={locked}>
        {labelOr('Add an authenticator app')}
      </SubmitButton>
    </Form>
  );
}

type Step =
  | { kind: 'password'; notice?: string }
  | { kind: 'code'; started: Started }
  | { kind: 'codes'; codes: string[] };

export interface AddAuthenticatorProps {
  /** The codes are on the screen: the page keeps this part until `onDone`. */
  onCodes: () => void;
  /**
   * The account has an authenticator now. `unseen`: its recovery codes were never shown here, for the
   * last answer did not come, or another tab added it. Settles once the session says so too.
   */
  onDone: (done: { unseen: boolean }) => Promise<void>;
}

export default function AddAuthenticator({ onCodes, onDone }: AddAuthenticatorProps) {
  const auth = useDashboardAuth();
  const { session } = useDashboardSession();
  const client = usePagesClient(ADD_AUTHENTICATOR_ROUTES);
  const [step, setStep] = useState<Step>({ kind: 'password' });
  if (step.kind === 'password') {
    return (
      <PasswordAgain
        notice={step.notice}
        onStarted={(started) => {
          setStep({ kind: 'code', started });
        }}
        onExists={() => onDone({ unseen: true })}
      />
    );
  }
  if (step.kind === 'code') {
    const { challengeId } = step.started;
    return (
      <>
        <FirstCodeStep
          made={step.started}
          submitLabel="Turn it on"
          send={(code) => client.authenticatorAdd({ body: { challengeId, code } })}
          route={client.authenticatorAdd.route}
          overCodes={OVER}
          onCodes={(codes) => {
            setStep({ kind: 'codes', codes });
            onCodes();
          }}
          onOver={async ({ message, code, maybeDone }) => {
            if (code === EXISTS || maybeDone) await onDone({ unseen: true });
            setStep({ kind: 'password', notice: message });
          }}
        />
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onPress={() => {
            setStep({ kind: 'password' });
          }}
        >
          Not now
        </Button>
      </>
    );
  }
  return (
    <RecoveryCodesView
      codes={step.codes}
      email={session.email}
      appName={auth.appName}
      clock={auth.clock}
      continueLabel="Done"
      onContinue={() => {
        void onDone({ unseen: false }).then(() => {
          setStep({ kind: 'password' });
        });
      }}
    />
  );
}
