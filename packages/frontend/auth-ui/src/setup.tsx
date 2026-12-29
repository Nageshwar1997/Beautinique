import { Alert, Link } from '@beautinique/frontend-components';
import {
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { ChevronRightIcon, KeyIcon } from '@beautinique/frontend-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { AuthPage } from './auth-page.tsx';
import { AUTH_PATHS, useDashboardAuth } from './config.tsx';
import { useLock } from './countdown.ts';
import { failureOf, withFieldHint } from './failure.ts';
import { FAMILY_WORDS } from './family.ts';
import { NewAuthenticatorStep } from './new-authenticator.tsx';
import { RecoveryCodesView } from './recovery-codes.tsx';
import { setupTokenSchema } from './schemas.ts';

// The first setup of a staff account, and every account's setup after its authenticator was reset
// (D-488, D-491, D-504 rules 1 to 3, D-551 rule 5), in its own chunk with the QR code's library: the
// setup token or an invite's code (pasted, never in a URL; D-545), then the password, the
// authenticator and its first code, then the recovery codes, once. Then sign-in, with the new
// password and a new code (SR-011): the setup opens no session.

/** What the setup token unlocks: the account's email and its authenticator's secret. */
interface Started {
  token: string;
  email: string;
  secret: string;
  otpauthUri: string;
}

const INVALID_TOKEN = 'This code no longer works. Ask for a new one.';

function TokenStep({
  onStarted,
  notice,
}: {
  onStarted: (started: Started) => void;
  notice?: string;
}) {
  const auth = useDashboardAuth();
  const words = FAMILY_WORDS[auth.family];
  const form = useZodForm(setupTokenSchema, { defaultValues: { token: '' } });
  const [refused, setRefused] = useState(notice !== undefined);
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Start the setup"
      onSubmit={async (values) => {
        try {
          const answer = await auth.client.setupAuthenticator({
            // The app they are in: an invite of another app's role is told so here, not at the end.
            body: { token: values.token, app: auth.app },
          });
          onStarted({ token: values.token, ...answer });
        } catch (error) {
          const failure = failureOf(error, auth.client.setupAuthenticator.route);
          setRefused(failure.code === 'IDENTITY_SETUP_INVALID');
          lock(failure.retryAfterSeconds);
          applyServerErrors(
            form,
            failure.code === 'IDENTITY_SETUP_INVALID'
              ? withFieldHint({ ...failure, message: INVALID_TOKEN }, 'token', INVALID_TOKEN)
              : failure,
          );
        }
      }}
    >
      {notice === undefined ? null : (
        <Alert tone="warning" live>
          {notice}
        </Alert>
      )}
      <p className="text-sm text-foreground-muted">{words.setupHint}</p>
      <FormError />
      {refused ? (
        // A finished setup spends the token too, and its last answer may have been lost.
        <p className="text-sm text-foreground-muted">
          Finished the setup already?{' '}
          <Link href={AUTH_PATHS.signIn}>Sign in with your new password</Link>, and make new
          recovery codes on the Security page if you were not shown yours.
        </p>
      ) : null}
      <TextFormField
        control={form.control}
        name="token"
        label={words.setupLabel}
        autoComplete="off"
        spellCheck="false"
        startIcon={<KeyIcon size={20} />}
      />
      <SubmitButton
        variant="gradient"
        fullWidth
        isDisabled={locked}
        endIcon={<ChevronRightIcon size={20} />}
      >
        {labelOr('Continue')}
      </SubmitButton>
    </Form>
  );
}

type Step =
  | { kind: 'token'; notice?: string }
  | { kind: 'finish'; started: Started }
  | { kind: 'codes'; email: string; codes: string[] };

/** `/setup`: the setup token, the authenticator and the password, then the recovery codes. */
export function SetupPage() {
  const auth = useDashboardAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ kind: 'token' });
  const subtitle =
    step.kind === 'token'
      ? FAMILY_WORDS[auth.family].setupSubtitle
      : step.kind === 'finish'
        ? 'Step 2 of 3: password and authenticator'
        : 'Step 3 of 3: your recovery codes';
  return (
    <AuthPage
      title="Set up your account"
      subtitle={subtitle}
      stepKey={step.kind}
      wide={step.kind !== 'token'}
      {...(step.kind === 'codes'
        ? {}
        : {
            footer: (
              <Link href={AUTH_PATHS.signIn} variant="standalone">
                Back to sign in
              </Link>
            ),
          })}
    >
      {step.kind === 'token' ? (
        <TokenStep
          {...(step.notice === undefined ? {} : { notice: step.notice })}
          onStarted={(started) => {
            setStep({ kind: 'finish', started });
          }}
        />
      ) : step.kind === 'finish' ? (
        <NewAuthenticatorStep
          made={step.started}
          doing="Setting up"
          submitLabel="Finish setup"
          passwordLabel="New password"
          send={(values) =>
            auth.client.setupFinish({
              body: { ...values, token: step.started.token, app: auth.app },
            })
          }
          route={auth.client.setupFinish.route}
          overCode="IDENTITY_SETUP_INVALID"
          onCodes={(codes) => {
            setStep({ kind: 'codes', email: step.started.email, codes });
          }}
          onOver={() => {
            setStep({ kind: 'token', notice: INVALID_TOKEN });
          }}
          onMaybeReady={() => {
            auth.handOff({ email: step.started.email, notice: 'maybeReady' });
            void navigate(AUTH_PATHS.signIn, { replace: true });
          }}
        />
      ) : (
        <RecoveryCodesView
          codes={step.codes}
          email={step.email}
          appName={auth.appName}
          clock={auth.clock}
          continueLabel="Continue to sign in"
          onContinue={() => {
            auth.handOff({ email: step.email, notice: 'ready' });
            void navigate(AUTH_PATHS.signIn, { replace: true });
          }}
        />
      )}
    </AuthPage>
  );
}

export default SetupPage;
