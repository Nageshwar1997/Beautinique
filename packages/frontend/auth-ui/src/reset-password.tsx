import { NO_WORD_KINDS } from '@beautinique/frontend-api-client';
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
import { ChevronRightIcon, MailIcon } from '@beautinique/frontend-icons';
import { formatTime } from '@beautinique/shared-clock';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { string } from 'zod';

import { AuthPage } from './auth-page.tsx';
import { AUTH_PATHS, useDashboardAuth } from './config.tsx';
import { useLock, type Lock } from './countdown.ts';
import { ResendCode, sentCode, type SentCode } from './email-code.tsx';
import { failureOf, withFieldHint, type Failure } from './failure.ts';
import { FAMILY_WORDS } from './family.ts';
import { useHandoff } from './handoff.ts';
import { PROOF_HINTS, ProofSwitch, type ProofKind } from './proof.tsx';
import { authenticatorCode, recoveryCode, resetEmailSchema, resetFinishSchema } from './schemas.ts';

// The password reset (D-188, D-491, D-504 rule 7): a code by email, then that code, the new
// password and the authenticator's code (or a recovery code). The answer to the email is the same
// whether it has an account or not (SR-019, DS-10.3). In a partner app an account may have no
// authenticator (D-554 rule 7), and the page must not know before the email's code is right: it asks
// for the authenticator once the server does.

/** What the last step asks for beside the email's code. */
type Asked = ProofKind | 'nothing';

/** The codes one reset asks for: the first and 3 resends (DS-10.3, SR-015), under the 5 an hour. */
export const MAX_CODES = 4;

/** The server names the proof's field `code` or `recoveryCode`; the form has one, `proof`. */
function asProofField(failure: Failure): Failure {
  const { code, recoveryCode: recovery, ...rest } = failure.fieldErrors ?? {};
  const proof = code ?? recovery;
  return { ...failure, fieldErrors: proof === undefined ? rest : { ...rest, proof } };
}

function EmailStep({ email, onSent }: { email: string; onSent: (sent: SentCode) => void }) {
  const auth = useDashboardAuth();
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
          onSent(sentCode(values.email, challengeId, auth.clock));
        } catch (error) {
          const failure = failureOf(error, auth.client.passwordResetCode.route);
          lock(failure.retryAfterSeconds);
          applyServerErrors(form, failure);
        }
      }}
    >
      <p className="text-sm text-foreground-muted">{FAMILY_WORDS[auth.family].resetHint}</p>
      <FormError />
      <TextFormField
        control={form.control}
        name="email"
        label={FAMILY_WORDS[auth.family].emailLabel}
        type="email"
        autoComplete="username"
        placeholder={FAMILY_WORDS[auth.family].emailPlaceholder}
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

const PROOF_CHECKS: Readonly<Record<Asked, typeof authenticatorCode>> = Object.freeze({
  nothing: string(),
  code: authenticatorCode,
  recoveryCode,
});

function FinishForm({
  kind,
  told,
  typed,
  sent,
  wait: { locked, labelOr, lock },
  onKind,
  onDone,
  onExpired,
  onNoWord,
}: {
  kind: Asked;
  /** The server's words when it asked for the authenticator too. */
  told: string | undefined;
  typed: Typed;
  sent: SentCode;
  wait: Lock;
  /** Another kind of proof; `told` when it is the server that asked for one. */
  onKind: (kind: ProofKind, typed: Typed, told?: string) => void;
  onDone: () => void;
  onExpired: (message: string) => void;
  /** The try had no answer: it may have changed the password. */
  onNoWord: () => void;
}) {
  const auth = useDashboardAuth();
  // One form for each kind (its key has the kind), so its check is fixed for the form's life.
  const schema = useMemo(() => resetFinishSchema.extend({ proof: PROOF_CHECKS[kind] }), [kind]);
  const form = useZodForm(schema, { defaultValues: { ...typed, proof: '' } });
  const toKind = (next: ProofKind, words?: string) => {
    const { emailCode, password } = form.getValues();
    onKind(next, { emailCode, password }, words);
  };
  return (
    <Form
      form={form}
      aria-label="Codes and new password"
      onSubmit={async (values) => {
        const { route } = auth.client.passwordResetFinish;
        const proof = kind === 'nothing' ? {} : { [kind]: values.proof };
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
          const asksProof = kind === 'nothing' ? failure.fieldErrors?.['code'] : undefined;
          if (asksProof !== undefined) {
            toKind('code', asksProof);
            return;
          }
          if (NO_WORD_KINDS.has(failure.kind)) onNoWord();
          lock(failure.retryAfterSeconds);
          applyServerErrors(
            form,
            failure.code === 'IDENTITY_CODE_WRONG' && kind !== 'nothing'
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
      {told === undefined ? null : (
        <Alert tone="info" live>
          {told}
        </Alert>
      )}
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
      ) : kind === 'recoveryCode' ? (
        <TextFormField
          control={form.control}
          name="proof"
          label="Recovery code"
          description="One of the codes you saved when you set up the authenticator."
          autoComplete="off"
        />
      ) : null}
      {kind === 'nothing' ? null : (
        <div className="flex justify-end">
          <ProofSwitch kind={kind} onChange={toKind} />
        </div>
      )}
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
  sent: SentCode;
  onResent: (sent: SentCode) => void;
  onExpired: (message: string) => void;
}) {
  const auth = useDashboardAuth();
  const navigate = useNavigate();
  // Every account of a staff app has an authenticator (SR-011): there it is asked for at once.
  const [{ kind, told }, setAsked] = useState<{ kind: Asked; told?: string | undefined }>({
    kind: auth.family === 'staff' ? 'code' : 'nothing',
  });
  const [typed, setTyped] = useState<Typed>({ emailCode: '', password: '' });
  // Of the step, not of a form: it also holds for the other kind of code.
  const wait = useLock();
  // A try without an answer may have changed the password, and that spends the codes.
  const noWord = useRef(false);
  // A new code is a new form: the old code no longer works.
  const formKey = `${sent.challengeId}:${kind}`;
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
        told={told}
        typed={typed}
        sent={sent}
        wait={wait}
        onKind={(next, values, words) => {
          setTyped(values);
          setAsked({ kind: next, told: words });
        }}
        onDone={() => {
          auth.handOff({ email: sent.email, notice: 'reset' });
          void navigate(AUTH_PATHS.signIn, { replace: true });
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
          void navigate(AUTH_PATHS.signIn, { replace: true });
        }}
      />
      <ResendCode
        sent={sent}
        max={MAX_CODES}
        send={() => auth.client.passwordResetCode({ body: { email: sent.email, app: auth.app } })}
        route={auth.client.passwordResetCode.route}
        onResent={(next) => {
          setTyped({ emailCode: '', password: '' });
          onResent(next);
        }}
      />
    </>
  );
}

/** `/reset-password`: the email, then the codes and the new password, then sign-in. */
export function ResetPasswordPage() {
  const handoff = useHandoff();
  const [sent, setSent] = useState<SentCode | null>(null);
  const [email, setEmail] = useState(handoff.email ?? '');
  const [expired, setExpired] = useState<string | null>(null);
  return (
    <AuthPage
      title="Reset your password"
      subtitle={sent === null ? 'Step 1 of 2: your email' : 'Step 2 of 2: the codes'}
      stepKey={sent === null ? 'email' : 'codes'}
      footer={
        <Link href={AUTH_PATHS.signIn} variant="standalone">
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
