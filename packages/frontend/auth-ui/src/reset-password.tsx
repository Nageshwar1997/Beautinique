import { NO_WORD_KINDS } from '@beautinique/frontend-api-client';
import { Alert, Button, Link } from '@beautinique/frontend-components';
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
import { ChevronRightIcon, MailIcon } from '@beautinique/frontend-icons';
import { formatTime } from '@beautinique/shared-clock';
import { EMAIL_CODE_VALID_MINUTES } from '@beautinique/shared-contracts';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { AuthPage } from './auth-page.tsx';
import { STAFF_AUTH_PATHS, useStaffAuth } from './config.tsx';
import { minutesAndSeconds, useLock, useSecondsUntil, type Lock } from './countdown.ts';
import { failureOf, withFieldHint, type Failure } from './failure.ts';
import { useHandoff } from './handoff.ts';
import { PROOF_HINTS, ProofSwitch, type ProofKind } from './proof.tsx';
import { authenticatorCode, recoveryCode, resetEmailSchema, resetFinishSchema } from './schemas.ts';

// The staff password reset (D-188, D-491, D-504 rule 7): a code by email, then that code, the new
// password and the authenticator's code (or a recovery code). The answer to the email is the same
// whether it has an account or not (SR-019, DS-10.3).

/** A new code waits this long after the last one (D-504 rule 7). */
export const RESEND_AFTER_MS = 60_000;
/** The codes one reset asks for: the first and 3 resends (DS-10.3, SR-015), under the 5 an hour. */
export const MAX_CODES = 4;

interface Sent {
  email: string;
  challengeId: string;
  /** How many codes this reset asked for. */
  count: number;
  resendAt: number;
  expiresAt: number;
}

/** The server names the proof's field `code` or `recoveryCode`; the form has one, `proof`. */
function asProofField(failure: Failure): Failure {
  const { code, recoveryCode: recovery, ...rest } = failure.fieldErrors ?? {};
  const proof = code ?? recovery;
  return { ...failure, fieldErrors: proof === undefined ? rest : { ...rest, proof } };
}

function EmailStep({ email, onSent }: { email: string; onSent: (sent: Sent) => void }) {
  const auth = useStaffAuth();
  const form = useZodForm(resetEmailSchema, { defaultValues: { email } });
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Email for the code"
      onSubmit={async (values) => {
        try {
          const { challengeId } = await auth.client.passwordResetCode({
            body: { email: values.email, app: auth.app },
          });
          const now = auth.clock.now().getTime();
          onSent({
            email: values.email,
            challengeId,
            count: 1,
            resendAt: now + RESEND_AFTER_MS,
            expiresAt: now + EMAIL_CODE_VALID_MINUTES * 60_000,
          });
        } catch (error) {
          const failure = failureOf(error, auth.client.passwordResetCode.route);
          lock(failure.retryAfterSeconds);
          applyServerErrors(form, failure);
        }
      }}
    >
      <p className="text-sm text-foreground-muted">
        We will email you a code. You also need your authenticator app, or a recovery code.
      </p>
      <FormError />
      <TextFormField
        control={form.control}
        name="email"
        label="Work email"
        type="email"
        autoComplete="username"
        placeholder="name@company.in"
        startIcon={<MailIcon size={20} />}
      />
      <SubmitButton
        variant="gradient"
        fullWidth
        isDisabled={locked}
        endIcon={<ChevronRightIcon size={20} />}
      >
        {labelOr('Email me a code')}
      </SubmitButton>
    </Form>
  );
}

interface Typed {
  emailCode: string;
  password: string;
}

function FinishForm({
  kind,
  typed,
  sent,
  wait: { locked, labelOr, lock },
  onKind,
  onDone,
  onExpired,
  onNoWord,
}: {
  kind: ProofKind;
  typed: Typed;
  sent: Sent;
  wait: Lock;
  onKind: (kind: ProofKind, typed: Typed) => void;
  onDone: () => void;
  onExpired: (message: string) => void;
  /** The try had no answer: it may have changed the password. */
  onNoWord: () => void;
}) {
  const auth = useStaffAuth();
  // One form for each kind (its key has the kind), so its check is fixed for the form's life.
  const schema = useMemo(
    () => resetFinishSchema.extend({ proof: kind === 'code' ? authenticatorCode : recoveryCode }),
    [kind],
  );
  const form = useZodForm(schema, { defaultValues: { ...typed, proof: '' } });
  return (
    <Form
      form={form}
      aria-label="Codes and new password"
      onSubmit={async (values) => {
        const { route } = auth.client.passwordResetFinish;
        const proof = kind === 'code' ? { code: values.proof } : { recoveryCode: values.proof };
        try {
          await auth.client.passwordResetFinish({
            body: {
              challengeId: sent.challengeId,
              emailCode: values.emailCode,
              password: values.password,
              app: auth.app,
              ...proof,
            },
          });
          onDone();
        } catch (error) {
          const failure: Failure = failureOf(error, route);
          if (failure.code === 'IDENTITY_CHALLENGE_EXPIRED') {
            onExpired(failure.message);
            return;
          }
          if (NO_WORD_KINDS.has(failure.kind)) onNoWord();
          lock(failure.retryAfterSeconds);
          applyServerErrors(
            form,
            failure.code === 'IDENTITY_CODE_WRONG'
              ? withFieldHint(
                  failure,
                  'proof',
                  `Check the code from the email too. ${PROOF_HINTS[kind]}`,
                )
              : asProofField(failure),
          );
        }
      }}
    >
      <FormError />
      <CodeFormField control={form.control} name="emailCode" label="Code from the email" />
      <PasswordFormField
        control={form.control}
        name="password"
        label="New password"
        purpose="new"
        description="At least 12 characters. A few words you can remember work well."
      />
      {kind === 'code' ? (
        <CodeFormField
          control={form.control}
          name="proof"
          label="Code from your authenticator app"
        />
      ) : (
        <TextFormField
          control={form.control}
          name="proof"
          label="Recovery code"
          description="One of the codes you saved when you set up the authenticator."
          autoComplete="off"
        />
      )}
      <div className="flex justify-end">
        <ProofSwitch
          kind={kind}
          onChange={(next) => {
            onKind(next, {
              emailCode: form.getValues('emailCode'),
              password: form.getValues('password'),
            });
          }}
        />
      </div>
      <SubmitButton variant="gradient" fullWidth isDisabled={locked}>
        {labelOr('Change password')}
      </SubmitButton>
    </Form>
  );
}

function CodeSent({
  sent,
  onResent,
  onExpired,
}: {
  sent: Sent;
  onResent: (sent: Sent) => void;
  onExpired: (message: string) => void;
}) {
  const auth = useStaffAuth();
  const navigate = useNavigate();
  const waitLeft = useSecondsUntil(sent.resendAt, auth.clock);
  const [resend, setResend] = useState<{ pending: boolean; error?: string; lockedUntil?: number }>({
    pending: false,
  });
  const lockLeft = useSecondsUntil(resend.lockedUntil, auth.clock);
  const [kind, setKind] = useState<ProofKind>('code');
  const [typed, setTyped] = useState<Typed>({ emailCode: '', password: '' });
  // Of the step, not of a form: it also holds for the other kind of code.
  const wait = useLock();
  // A try without an answer may have changed the password, and that spends the codes.
  const noWord = useRef(false);
  // A new code is a new form: the old code no longer works.
  const formKey = `${sent.challengeId}:${kind}`;
  const left = Math.max(waitLeft, lockLeft);
  return (
    <>
      <Alert tone="info" live>
        If an account exists, we&apos;ve sent a code to{' '}
        <span className="font-medium wrap-anywhere">{sent.email}</span>. Code expires at{' '}
        {formatTime(new Date(sent.expiresAt))}.
      </Alert>
      <FinishForm
        key={formKey}
        kind={kind}
        typed={typed}
        sent={sent}
        wait={wait}
        onKind={(next, values) => {
          setTyped(values);
          setKind(next);
        }}
        onDone={() => {
          auth.handOff({ email: sent.email, notice: 'reset' });
          void navigate(STAFF_AUTH_PATHS.signIn, { replace: true });
        }}
        onNoWord={() => {
          noWord.current = true;
        }}
        onExpired={(message) => {
          if (!noWord.current) {
            onExpired(message);
            return;
          }
          auth.handOff({ email: sent.email, notice: 'maybeReset' });
          void navigate(STAFF_AUTH_PATHS.signIn, { replace: true });
        }}
      />
      <div className="flex flex-col items-start gap-1 text-sm">
        {sent.count >= MAX_CODES ? (
          <p className="text-foreground-muted">You can ask for a new code again later.</p>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            isDisabled={left > 0}
            isPending={resend.pending}
            onPress={() => {
              setResend({ pending: true });
              auth.client.passwordResetCode({ body: { email: sent.email, app: auth.app } }).then(
                ({ challengeId }) => {
                  const now = auth.clock.now().getTime();
                  setResend({ pending: false });
                  setTyped({ emailCode: '', password: '' });
                  onResent({
                    ...sent,
                    challengeId,
                    count: sent.count + 1,
                    resendAt: now + RESEND_AFTER_MS,
                    expiresAt: now + EMAIL_CODE_VALID_MINUTES * 60_000,
                  });
                },
                (error: unknown) => {
                  const failure = failureOf(error, auth.client.passwordResetCode.route);
                  setResend({
                    pending: false,
                    error: failure.message,
                    ...(failure.retryAfterSeconds === undefined
                      ? {}
                      : {
                          lockedUntil:
                            auth.clock.now().getTime() + failure.retryAfterSeconds * 1000,
                        }),
                  });
                },
              );
            }}
          >
            {left > 0 ? `Resend code in ${minutesAndSeconds(left)}` : 'Resend code'}
          </Button>
        )}
        {resend.error === undefined ? null : (
          <p role="alert" className="text-error-subtle-foreground">
            {resend.error}
          </p>
        )}
      </div>
    </>
  );
}

/** `/reset-password`: the email, then the codes and the new password, then sign-in. */
export function ResetPasswordPage() {
  const handoff = useHandoff();
  const [sent, setSent] = useState<Sent | null>(null);
  const [email, setEmail] = useState(handoff.email ?? '');
  const [expired, setExpired] = useState<string | null>(null);
  return (
    <AuthPage
      title="Reset your password"
      subtitle={sent === null ? 'Step 1 of 2: your email' : 'Step 2 of 2: the codes'}
      stepKey={sent === null ? 'email' : 'codes'}
      footer={
        <Link href={STAFF_AUTH_PATHS.signIn} variant="standalone">
          Back to sign in
        </Link>
      }
    >
      {expired === null ? null : (
        <Alert tone="warning" live>
          {expired}
        </Alert>
      )}
      {sent === null ? (
        <EmailStep
          email={email}
          onSent={(next) => {
            setExpired(null);
            setEmail(next.email);
            setSent(next);
          }}
        />
      ) : (
        <CodeSent
          sent={sent}
          onResent={setSent}
          onExpired={(message) => {
            setExpired(message);
            setSent(null);
          }}
        />
      )}
    </AuthPage>
  );
}
