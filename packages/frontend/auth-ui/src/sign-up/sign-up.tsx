import { Alert, Link } from '@beautinique/frontend-components';
import {
  CheckboxFormField,
  CodeFormField,
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { ChevronRightIcon, MailIcon, UserIcon } from '@beautinique/frontend-icons';
import { formatTime } from '@beautinique/shared-clock';
import {
  DATA_NOTICE_VERSIONS,
  SIGN_UP_FINISH_MINUTES,
  type RouteOutput,
  type SIGN_UP_APPS,
} from '@beautinique/shared-contracts';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { AuthPage } from '../auth-page.tsx';
import type { SignUpClient } from '../client.ts';
import { AUTH_PATHS, useDashboardAuth } from '../config.tsx';
import { useLock } from '../countdown.ts';
import { ResendCode, sentCode, type SentCode } from '../email-code.tsx';
import { failureOf, type Failure } from '../failure.ts';
import { NewAuthenticatorStep } from '../new-authenticator.tsx';
import { RecoveryCodesView } from '../recovery-codes.tsx';
import { signUpEmailSchema, signUpSchema } from '../schemas.ts';

// The sign-up (D-551 rules 2 and 4), at one go: who the person is with their two ticks, the email's
// code, the password with a new authenticator, and the recovery codes, once. The account is there
// only after the last call, and then sign-in (SR-011): the sign-up opens no session. What the page
// says is the same whether the email has an account or not (SR-019).

/** The codes one sign-up asks for: the first and 2 resends, as many as a mailbox gets in a day. */
export const MAX_SIGN_UP_CODES = 3;

const START_AGAIN =
  'This sign-up ran out of time, or a code was wrong too many times. Start again to get a new code.';

type SignUpApp = (typeof SIGN_UP_APPS)[number];
type NewAuthenticator = RouteOutput<SignUpClient['signUpEmail']['route']>;

/** The first step as it was typed: the same goes out again with "Resend code". */
interface Person {
  name: string;
  email: string;
  adult: boolean;
  notice: boolean;
}

const NOBODY: Person = { name: '', email: '', adult: false, notice: false };

export interface SignUpPageProps {
  /** The app, whose own Data notice the person agrees to. */
  app: SignUpApp;
  /** The app's one client, with `SIGN_UP_ROUTES` among its routes. */
  client: SignUpClient;
  /** The page of the app's Data notice: it opens beside the form, which keeps what was typed. */
  noticeHref: string;
}

/** The call that starts a sign-up, with what the page showed. */
const askCode = (client: SignUpClient, app: SignUpApp, { name, email }: Person) =>
  client.signUpCode({
    body: { name, email, app, adult: true, noticeVersion: DATA_NOTICE_VERSIONS[app] },
  });

/** The server names the notice's version; the form's field for it is the tick. */
function asNoticeField(failure: Failure): Failure {
  const { noticeVersion, ...rest } = failure.fieldErrors ?? {};
  return noticeVersion === undefined
    ? failure
    : { ...failure, fieldErrors: { ...rest, notice: noticeVersion } };
}

/** What every step does with a failure: a sign-up that the owner paused is over for the page. */
type OnPaused = (message: string) => void;
const isPaused = (failure: Failure) => failure.code === 'IDENTITY_SIGN_UPS_PAUSED';

function PersonStep({
  app,
  client,
  noticeHref,
  person,
  onSent,
  onPaused,
}: SignUpPageProps & {
  person: Person;
  onSent: (person: Person, sent: SentCode) => void;
  onPaused: OnPaused;
}) {
  const { clock } = useDashboardAuth();
  const form = useZodForm(signUpSchema, { defaultValues: person });
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Your name and email"
      onSubmit={async (values) => {
        try {
          const { challengeId } = await askCode(client, app, values);
          onSent(values, sentCode(values.email, challengeId, clock));
        } catch (error) {
          const failure = failureOf(error, client.signUpCode.route);
          if (isPaused(failure)) {
            onPaused(failure.message);
            return;
          }
          lock(failure.retryAfterSeconds);
          applyServerErrors(form, asNoticeField(failure));
        }
      }}
    >
      <p className="text-sm text-foreground-muted">
        Keep your phone with you: you will need an authenticator app, such as Google Authenticator.
      </p>
      <FormError />
      <TextFormField
        control={form.control}
        name="name"
        label="Your full name"
        autoComplete="name"
        startIcon={<UserIcon size={20} />}
      />
      <TextFormField
        control={form.control}
        name="email"
        label="Email"
        type="email"
        autoComplete="username"
        placeholder="name@example.com"
        description="We will email you a code. You will sign in with this email."
        startIcon={<MailIcon size={20} />}
      />
      <div className="flex flex-col gap-1">
        <CheckboxFormField control={form.control} name="adult">
          I am 18 or older
        </CheckboxFormField>
        <CheckboxFormField control={form.control} name="notice">
          <span>
            I have read the{' '}
            <Link href={noticeHref} target="_blank">
              Data notice
            </Link>{' '}
            and agree to it
          </span>
        </CheckboxFormField>
      </div>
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

function EmailCodeForm({
  app,
  client,
  sent,
  resending,
  onChecking,
  onMade,
  onOver,
  onPaused,
}: {
  app: SignUpApp;
  client: SignUpClient;
  sent: SentCode;
  /** A new code is on its way, and ends this one: nothing goes out until it is here. */
  resending: boolean;
  onChecking: (checking: boolean) => void;
  onMade: (made: NewAuthenticator) => void;
  onOver: () => void;
  onPaused: OnPaused;
}) {
  const form = useZodForm(signUpEmailSchema, { defaultValues: { emailCode: '' } });
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Your email code"
      onSubmit={async ({ emailCode }) => {
        onChecking(true);
        try {
          onMade(
            await client.signUpEmail({ body: { challengeId: sent.challengeId, emailCode, app } }),
          );
        } catch (error) {
          const failure = failureOf(error, client.signUpEmail.route);
          if (isPaused(failure)) {
            onPaused(failure.message);
            return;
          }
          if (failure.code === 'IDENTITY_CHALLENGE_EXPIRED') {
            onOver();
            return;
          }
          lock(failure.retryAfterSeconds);
          applyServerErrors(form, failure);
        } finally {
          onChecking(false);
        }
      }}
    >
      <FormError />
      <CodeFormField
        control={form.control}
        name="emailCode"
        label="Code from the email"
        submitOnComplete={!locked && !resending}
        // The person just asked for the code: it is next.
        autoFocus
      />
      <SubmitButton variant="gradient" fullWidth isDisabled={locked || resending}>
        {labelOr('Continue')}
      </SubmitButton>
    </Form>
  );
}

type Step =
  | { kind: 'person'; notice?: string }
  | { kind: 'email'; sent: SentCode }
  | { kind: 'finish'; challengeId: string; made: NewAuthenticator; endsAt: number }
  | { kind: 'codes'; email: string; codes: string[] };

const SUBTITLES: Readonly<Record<Step['kind'], string>> = {
  person: 'Step 1 of 4: your name and email',
  email: 'Step 2 of 4: the code from the email',
  finish: 'Step 3 of 4: password and authenticator',
  codes: 'Step 4 of 4: your recovery codes',
};

/** Under the form: the way to sign in, but with codes to save; and that this is a demo (D-515). */
function Footer({ signIn }: { signIn: boolean }) {
  return (
    <div className="flex max-w-dialog flex-col items-center gap-2 text-center text-sm text-foreground-muted">
      {signIn ? (
        <p>
          Have an account already? <Link href={AUTH_PATHS.signIn}>Sign in</Link>
        </p>
      ) : null}
      <p>This is a demo: it has no real payments, sales or deliveries.</p>
    </div>
  );
}

/** `/sign-up`: the person, the email's code, the password and the authenticator, the recovery codes. */
export function SignUpPage({ app, client, noticeHref }: SignUpPageProps) {
  const auth = useDashboardAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ kind: 'person' });
  const [person, setPerson] = useState(NOBODY);
  // The two calls of the code's step go one at a time, the check of a code and a new code: the answer
  // of one would undo what the other just did.
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  // Whether the owner paused sign-ups (SR-009), of use before the first step only. The form does not
  // wait for the answer: the server refuses every step too, and the page then says so.
  const state = useQuery(client.signUpState.query());
  const [refused, setRefused] = useState<string | null>(null);
  const paused = refused ?? (step.kind === 'person' ? (state.data?.paused ?? null) : null);

  const toSignIn = (notice: 'ready' | 'maybeReady', email: string) => {
    auth.handOff({ email, notice });
    void navigate(AUTH_PATHS.signIn, { replace: true });
  };
  const startAgain = () => {
    setStep({ kind: 'person', notice: START_AGAIN });
  };

  if (paused !== null) {
    return (
      <AuthPage title="Create your account" stepKey="paused" footer={<Footer signIn />}>
        <Alert tone="info" live>
          {paused} Come back later. If you have an account already, you can sign in.
        </Alert>
      </AuthPage>
    );
  }
  return (
    <AuthPage
      title="Create your account"
      subtitle={SUBTITLES[step.kind]}
      stepKey={step.kind}
      wide={step.kind === 'finish' || step.kind === 'codes'}
      footer={<Footer signIn={step.kind !== 'codes'} />}
    >
      {step.kind === 'person' ? (
        <>
          {step.notice === undefined ? null : (
            <Alert tone="warning" live>
              {step.notice}
            </Alert>
          )}
          <PersonStep
            app={app}
            client={client}
            noticeHref={noticeHref}
            person={person}
            onSent={(typed, sent) => {
              setPerson(typed);
              setStep({ kind: 'email', sent });
            }}
            onPaused={setRefused}
          />
        </>
      ) : step.kind === 'email' ? (
        <>
          <Alert tone="info" live>
            We&apos;ve sent an email to{' '}
            <span className="font-medium wrap-anywhere">{step.sent.email}</span>. Its code works
            until {formatTime(new Date(step.sent.expiresAt))}, in this browser only.
          </Alert>
          <EmailCodeForm
            // A new code is a new form: the old code no longer works.
            key={step.sent.challengeId}
            app={app}
            client={client}
            sent={step.sent}
            resending={resending}
            onChecking={setChecking}
            onMade={(made) => {
              setStep({
                kind: 'finish',
                challengeId: step.sent.challengeId,
                made,
                endsAt: auth.clock.now().getTime() + SIGN_UP_FINISH_MINUTES * 60_000,
              });
            }}
            onOver={startAgain}
            onPaused={setRefused}
          />
          <ResendCode
            sent={step.sent}
            max={MAX_SIGN_UP_CODES}
            send={async () => {
              setResending(true);
              try {
                return await askCode(client, app, person);
              } finally {
                setResending(false);
              }
            }}
            route={client.signUpCode.route}
            isDisabled={checking}
            onResent={(sent) => {
              setStep({ kind: 'email', sent });
            }}
          />
        </>
      ) : step.kind === 'finish' ? (
        <>
          <p className="text-sm text-foreground-muted">
            Your email is confirmed. Finish by {formatTime(new Date(step.endsAt))}: your account is
            made at the end of this step.
          </p>
          <NewAuthenticatorStep
            made={step.made}
            doing="Making the account of"
            submitLabel="Create my account"
            passwordLabel="Password"
            send={(values) =>
              client.signUpFinish({ body: { ...values, challengeId: step.challengeId, app } })
            }
            route={client.signUpFinish.route}
            overCode="IDENTITY_CHALLENGE_EXPIRED"
            onCodes={(codes) => {
              setStep({ kind: 'codes', email: step.made.email, codes });
            }}
            onOver={startAgain}
            onMaybeReady={() => {
              toSignIn('maybeReady', step.made.email);
            }}
          />
        </>
      ) : (
        <RecoveryCodesView
          codes={step.codes}
          email={step.email}
          appName={auth.appName}
          clock={auth.clock}
          continueLabel="Continue to sign in"
          onContinue={() => {
            toSignIn('ready', step.email);
          }}
        />
      )}
    </AuthPage>
  );
}
