import { Alert, Link } from '@beautinique/frontend-components';
import {
  CodeFormField,
  Form,
  FormError,
  PasswordFormField,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { ChevronRightIcon, ExternalLinkIcon, KeyIcon } from '@beautinique/frontend-icons';
import { QRCodeSVG } from 'qrcode.react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { AuthPage } from './auth-page.tsx';
import { STAFF_AUTH_PATHS, useStaffAuth } from './config.tsx';
import { CopyButton } from './copy-button.tsx';
import { useLock } from './countdown.ts';
import { failureOf, withFieldHint, type Failure } from './failure.ts';
import { PROOF_HINTS } from './proof.tsx';
import { RecoveryCodesView } from './recovery-codes.tsx';
import { setupFinishSchema, setupTokenSchema } from './schemas.ts';

// The first setup of a staff account (D-488, D-491, D-504 rules 1 to 3), in its own chunk with the
// QR code's library: the setup token (pasted, never in a URL), then the password, the authenticator
// and its first code, then the recovery codes, once. Then sign-in, with the new password and a new
// code (SR-011): the setup opens no session.

/** What the setup token unlocks: the account's email and its authenticator's secret. */
interface Started {
  token: string;
  email: string;
  secret: string;
  otpauthUri: string;
}

const INVALID_TOKEN = 'This setup token no longer works. Ask for a new one.';

// A failure that does not say whether the server did the work: no answer, one that broke, or a 503,
// which the gateway also gives for an answer that came too late.
const NO_WORD: ReadonlySet<Failure['kind']> = new Set([
  'offline',
  'timeout',
  'unavailable',
  'unknown',
]);

/** The key as people type it: groups of four, `ABCD EFGH …`. */
export function groupSecret(secret: string): string {
  return (secret.match(/.{1,4}/g) ?? []).join(' ');
}

function TokenStep({
  onStarted,
  notice,
}: {
  onStarted: (started: Started) => void;
  notice?: string;
}) {
  const auth = useStaffAuth();
  const form = useZodForm(setupTokenSchema, { defaultValues: { token: '' } });
  const [refused, setRefused] = useState(notice !== undefined);
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Start the setup"
      onSubmit={async (values) => {
        try {
          const answer = await auth.client.setupAuthenticator({ body: { token: values.token } });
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
      <p className="text-sm text-foreground-muted">
        Paste the setup token you were given. It works once, for 72 hours.
      </p>
      <FormError />
      {refused ? (
        // A finished setup spends the token too, and its last answer may have been lost.
        <p className="text-sm text-foreground-muted">
          Finished the setup already?{' '}
          <Link href={STAFF_AUTH_PATHS.signIn}>Sign in with your new password</Link>, and make new
          recovery codes on the Security page if you were not shown yours.
        </p>
      ) : null}
      <TextFormField
        control={form.control}
        name="token"
        label="Setup token"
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

/** The QR code, and the same key as text for whoever cannot scan it (WCAG 1.1.1). */
function AuthenticatorKey({ started }: { started: Started }) {
  const key = useRef<HTMLElement>(null);
  return (
    <section aria-labelledby="setup-scan" className="flex flex-col gap-4">
      <h2 id="setup-scan" className="font-semibold">
        1. Add Beautinique to your authenticator app
      </h2>
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        {/* A QR code needs dark on light in both themes, or some phones cannot read it. */}
        <div className="shrink-0 rounded-lg border border-border bg-surface p-3 text-foreground shadow-sm dark:bg-foreground dark:text-background">
          <QRCodeSVG
            value={started.otpauthUri}
            size={168}
            marginSize={0}
            bgColor="transparent"
            fgColor="currentColor"
            title="QR code of the key for your authenticator app. The key is also written next to it."
            role="img"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-3 text-sm">
          <p className="text-foreground-muted">
            Scan the code with your authenticator app. Or type this key in the app:
          </p>
          <code
            ref={key}
            aria-label={`Key: ${started.secret.split('').join(' ')}`}
            className="font-mono text-base font-medium tracking-wider wrap-anywhere select-all"
          >
            {groupSecret(started.secret)}
          </code>
          <div className="flex flex-wrap gap-2">
            <CopyButton
              text={started.secret}
              label="Copy key"
              copiedLabel="Key copied"
              target={key}
            />
            {/* On a phone the app on the same phone opens the key itself. */}
            <Link
              href={started.otpauthUri}
              variant="standalone"
              className="hidden items-center gap-1 pointer-coarse:inline-flex"
            >
              Open in authenticator app <ExternalLinkIcon size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function FinishStep({
  started,
  onCodes,
  onInvalid,
  onMaybeReady,
}: {
  started: Started;
  onCodes: (codes: string[]) => void;
  onInvalid: () => void;
  /** The token is spent and a try before this one had no answer: that try may have finished. */
  onMaybeReady: () => void;
}) {
  const auth = useStaffAuth();
  const form = useZodForm(setupFinishSchema, { defaultValues: { password: '', code: '' } });
  const { locked, labelOr, lock } = useLock();
  const noWord = useRef(false);
  return (
    <>
      <p className="text-sm text-foreground-muted">
        Setting up{' '}
        <span className="font-medium wrap-anywhere text-foreground">{started.email}</span>.
      </p>
      <AuthenticatorKey started={started} />
      <Form
        form={form}
        aria-label="Password and first code"
        onSubmit={async (values) => {
          try {
            const { recoveryCodes } = await auth.client.setupFinish({
              body: {
                token: started.token,
                password: values.password,
                code: values.code,
                app: auth.app,
              },
            });
            onCodes(recoveryCodes);
          } catch (error) {
            const failure = failureOf(error, auth.client.setupFinish.route);
            if (failure.code === 'IDENTITY_SETUP_INVALID') {
              if (noWord.current) onMaybeReady();
              else onInvalid();
              return;
            }
            if (NO_WORD.has(failure.kind)) noWord.current = true;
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
        <h2 className="font-semibold">2. Choose your password and type the first code</h2>
        <FormError />
        <PasswordFormField
          control={form.control}
          name="password"
          label="New password"
          purpose="new"
          description="At least 12 characters. A few words you can remember work well."
        />
        <CodeFormField
          control={form.control}
          name="code"
          label="Code from your authenticator app"
        />
        <SubmitButton variant="gradient" fullWidth isDisabled={locked}>
          {labelOr('Finish setup')}
        </SubmitButton>
      </Form>
    </>
  );
}

type Step =
  | { kind: 'token'; notice?: string }
  | { kind: 'finish'; started: Started }
  | { kind: 'codes'; email: string; codes: string[] };

/** `/setup`: the setup token, the authenticator and the password, then the recovery codes. */
export function SetupPage() {
  const auth = useStaffAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ kind: 'token' });
  const subtitle =
    step.kind === 'token'
      ? 'Step 1 of 3: your setup token'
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
              <Link href={STAFF_AUTH_PATHS.signIn} variant="standalone">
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
            setStep({ kind: 'codes', email: step.started.email, codes });
          }}
          onInvalid={() => {
            setStep({ kind: 'token', notice: INVALID_TOKEN });
          }}
          onMaybeReady={() => {
            auth.handOff({ email: step.started.email, notice: 'maybeReady' });
            void navigate(STAFF_AUTH_PATHS.signIn, { replace: true });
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
            void navigate(STAFF_AUTH_PATHS.signIn, { replace: true });
          }}
        />
      )}
    </AuthPage>
  );
}

export default SetupPage;
