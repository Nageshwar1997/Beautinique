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
import {
  DATA_NOTICE_VERSIONS,
  STORE_ROLE_NAMES,
  type StoreRole,
} from '@beautinique/shared-contracts';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { AuthPage } from './auth-page.tsx';
import { AUTH_PATHS, useDashboardAuth, type SignInNotice } from './config.tsx';
import { useLock } from './countdown.ts';
import { failureOf, withFieldHint } from './failure.ts';
import { FAMILY_WORDS, partnerAppOf } from './family.ts';
import { FinishAccountStep } from './finish-account.tsx';
import { RecoveryCodesView } from './recovery-codes.tsx';
import { setupTokenSchema } from './schemas.ts';

// The first setup of a staff account, and every account's setup after its authenticator was reset
// (D-488, D-491, D-504 rules 1 to 3, D-551 rule 5), in its own chunk with the QR code's library: the
// setup token or an invite's code (pasted, never in a URL; D-545), then the password, the
// authenticator and its first code, then the recovery codes, once. Then sign-in, with the new
// password and a new code (SR-011): the setup opens no session. An invite of a store asks for the two
// consents too, and has no authenticator where its role needs none (D-554 rules 4 and 6).

/** What the code unlocks: the account's email, and its authenticator's secret where it gets one. */
interface Started {
  token: string;
  email: string;
  secret: string | null;
  otpauthUri: string | null;
  /** The role in a store, of an invite to one. */
  storeRole: StoreRole | undefined;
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
  const form = useZodForm(setupTokenSchema, { defaultValues: { token: '' } });
  const [refused, setRefused] = useState(notice !== undefined);
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Start the setup"
      onSubmit={async (values) => {
        try {
          const { store, ...made } = await auth.client.setupAuthenticator({
            // The app they are in: an invite of another app's role is told so here, not at the end.
            body: { token: values.token, app: auth.app },
          });
          onStarted({ token: values.token, ...made, storeRole: store?.role });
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
      <p className="text-sm text-foreground-muted">
        Paste the invite code from your email, or the setup token you were given. It works once, for
        72 hours.
      </p>
      <FormError />
      {refused ? (
        // A finished setup spends the token too, and its last answer may have been lost.
        <p className="text-sm text-foreground-muted">
          Finished the setup already?{' '}
          <Link href={AUTH_PATHS.signIn}>Sign in with your new password</Link>. If you set up an
          authenticator and were not shown its recovery codes, make new ones on the Security page.
        </p>
      ) : null}
      <TextFormField
        control={form.control}
        name="token"
        label="Invite code or setup token"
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

function FinishStep({
  started: { token, storeRole, ...made },
  ...on
}: {
  started: Started;
  onCodes: (codes: string[]) => void;
  onOver: () => void;
  onMaybeReady: () => void;
}) {
  const { app, client } = useDashboardAuth();
  const { setupFinish } = client;
  return (
    <FinishAccountStep
      made={made}
      doing={
        storeRole === undefined
          ? 'Setting up'
          : `You are joining a store as ${STORE_ROLE_NAMES[storeRole]}. Setting up`
      }
      submitLabel="Finish setup"
      passwordLabel="New password"
      consents={storeRole !== undefined}
      send={({ password, code }) =>
        setupFinish({
          body: {
            token,
            password,
            app,
            ...(made.secret === null ? {} : { code }),
            ...(storeRole === undefined
              ? {}
              : { adult: true, noticeVersion: DATA_NOTICE_VERSIONS[partnerAppOf(app)] }),
          },
        })
      }
      route={setupFinish.route}
      overCode="IDENTITY_SETUP_INVALID"
      {...on}
    />
  );
}

type Step =
  | { kind: 'token'; notice?: string }
  | { kind: 'finish'; started: Started }
  | { kind: 'codes'; email: string; codes: string[] };

/** The page's line about the step it is at. */
function subtitleOf(step: Step, first: string): string {
  if (step.kind === 'token') return first;
  if (step.kind === 'codes') return 'Step 3 of 3: your recovery codes';
  return step.started.secret === null
    ? 'Last step: your password'
    : 'Step 2 of 3: password and authenticator';
}

/** `/setup`: the setup token, the authenticator and the password, then the recovery codes. */
export function SetupPage() {
  const auth = useDashboardAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ kind: 'token' });
  const toSignIn = (email: string, notice: SignInNotice) => {
    auth.handOff({ email, notice });
    void navigate(AUTH_PATHS.signIn, { replace: true });
  };
  return (
    <AuthPage
      title="Set up your account"
      subtitle={subtitleOf(step, FAMILY_WORDS[auth.family].setupSubtitle)}
      stepKey={step.kind}
      wide={step.kind === 'codes' || (step.kind === 'finish' && step.started.secret !== null)}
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
        <FinishStep
          started={step.started}
          onCodes={(codes) => {
            const { email } = step.started;
            // No authenticator, so no codes to keep: the account is ready.
            if (codes.length === 0) toSignIn(email, 'ready');
            else setStep({ kind: 'codes', email, codes });
          }}
          onOver={() => {
            setStep({ kind: 'token', notice: INVALID_TOKEN });
          }}
          onMaybeReady={() => {
            const { email, secret } = step.started;
            toSignIn(email, secret === null ? 'maybeJoined' : 'maybeReady');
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
            toSignIn(step.email, 'ready');
          }}
        />
      )}
    </AuthPage>
  );
}

export default SetupPage;
