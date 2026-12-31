import { resetApiState } from '@beautinique/frontend-api-client';
import { readReturnTo } from '@beautinique/frontend-app-shell';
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
import { ChevronRightIcon, LockIcon, MailIcon } from '@beautinique/frontend-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { AuthPage } from './auth-page.tsx';
import { AUTH_PATHS, useDashboardAuth } from './config.tsx';
import { useLock } from './countdown.ts';
import { failureOf, withFieldHint } from './failure.ts';
import { FAMILY_WORDS } from './family.ts';
import { useFewCodesWarning } from './few-codes.ts';
import { SIGN_IN_NOTICES, useHandoff } from './handoff.ts';
import { PROOF_HINTS, ProofSwitch, type ProofKind } from './proof.tsx';
import { codeStepSchema, passwordStepSchema, recoveryStepSchema } from './schemas.ts';
import { isSigningOut, markSignedOut, useUnfinishedSignOut } from './unfinished-sign-out.ts';

// The sign-in (D-489, D-491, D-504): the email and the password give a ticket, and the
// authenticator's code (or a recovery code) opens the session in cookies. Then the page the person
// came from (SR-021), never another host.

interface Ticket {
  email: string;
  challengeId: string;
}

function PasswordStep({ email, onTicket }: { email: string; onTicket: (ticket: Ticket) => void }) {
  const auth = useDashboardAuth();
  const form = useZodForm(passwordStepSchema, { defaultValues: { email, password: '' } });
  const [resetNeeded, setResetNeeded] = useState(false);
  const { locked, labelOr, lock } = useLock();
  const handOffEmail = () => {
    auth.handOff({ email: form.getValues('email') });
  };
  return (
    <Form
      form={form}
      aria-label="Email and password"
      onSubmit={async (values) => {
        setResetNeeded(false);
        try {
          const ticket = await auth.client.signInPassword({
            body: { email: values.email, password: values.password, app: auth.app },
          });
          onTicket({ email: values.email, challengeId: ticket.challengeId });
        } catch (error) {
          const failure = failureOf(error, auth.client.signInPassword.route);
          setResetNeeded(failure.code === 'IDENTITY_PASSWORD_RESET_REQUIRED');
          lock(failure.retryAfterSeconds);
          applyServerErrors(form, failure);
        }
      }}
    >
      <FormError />
      {resetNeeded ? (
        <Link href={AUTH_PATHS.resetPassword} variant="standalone" onPress={handOffEmail}>
          Reset your password
        </Link>
      ) : null}
      <TextFormField
        control={form.control}
        name="email"
        label={FAMILY_WORDS[auth.family].emailLabel}
        type="email"
        autoComplete="username"
        placeholder={FAMILY_WORDS[auth.family].emailPlaceholder}
        startIcon={<MailIcon size={20} />}
      />
      <PasswordFormField
        control={form.control}
        name="password"
        label="Password"
        startIcon={<LockIcon size={20} />}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={AUTH_PATHS.resetPassword} variant="standalone" onPress={handOffEmail}>
          Forgot password?
        </Link>
        <SubmitButton
          variant="gradient"
          isDisabled={locked}
          endIcon={<ChevronRightIcon size={20} />}
        >
          {labelOr('Continue')}
        </SubmitButton>
      </div>
    </Form>
  );
}

function ProofStep({
  ticket,
  onBack,
  onExpired,
}: {
  ticket: Ticket;
  onBack: () => void;
  onExpired: (message: string) => void;
}) {
  const auth = useDashboardAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const queryClient = useQueryClient();
  const warnFewCodes = useFewCodesWarning();
  const [kind, setKind] = useState<ProofKind>('code');
  const { locked, labelOr, lock } = useLock();
  const codeForm = useZodForm(codeStepSchema, { defaultValues: { code: '' } });
  const recoveryForm = useZodForm(recoveryStepSchema, { defaultValues: { recoveryCode: '' } });

  const send = async (proof: { code: string } | { recoveryCode: string }) => {
    const { route } = auth.client.signInAuthenticator;
    try {
      const opened = await auth.client.signInAuthenticator({
        body: { challengeId: ticket.challengeId, app: auth.app, ...proof },
      });
      // A new session: what another account left in memory goes, here and in the other tabs.
      await resetApiState(queryClient);
      auth.onClear();
      markSignedOut();
      auth.events.broadcastSignedOut();
      warnFewCodes(opened.recoveryCodesLeft);
      void navigate(readReturnTo(search, AUTH_PATHS.signIn), { replace: true });
      return undefined;
    } catch (error) {
      const failure = failureOf(error, route);
      if (
        failure.code === 'IDENTITY_CHALLENGE_EXPIRED' ||
        failure.code === 'IDENTITY_SIGN_IN_FAILED'
      ) {
        onExpired(failure.message);
        return undefined;
      }
      lock(failure.retryAfterSeconds);
      const field: ProofKind = 'code' in proof ? 'code' : 'recoveryCode';
      return failure.code === 'IDENTITY_CODE_WRONG'
        ? withFieldHint(failure, field, PROOF_HINTS[field])
        : failure;
    }
  };

  return (
    <>
      <p className="text-sm text-foreground-muted">
        Signing in as{' '}
        <span className="font-medium wrap-anywhere text-foreground">{ticket.email}</span>.
      </p>
      {kind === 'code' ? (
        <Form
          form={codeForm}
          aria-label="Authenticator code"
          onSubmit={async (values) => {
            const failure = await send({ code: values.code });
            if (failure !== undefined) applyServerErrors(codeForm, failure);
          }}
        >
          <FormError />
          <CodeFormField
            control={codeForm.control}
            name="code"
            label="Code from your authenticator app"
            submitOnComplete={!locked}
            // The person just sent the password, or chose the authenticator: the code is next.
            autoFocus
          />
          <SubmitButton variant="gradient" fullWidth isDisabled={locked}>
            {labelOr('Sign in')}
          </SubmitButton>
        </Form>
      ) : (
        <Form
          form={recoveryForm}
          aria-label="Sign in with a recovery code"
          onSubmit={async (values) => {
            const failure = await send({ recoveryCode: values.recoveryCode });
            if (failure !== undefined) applyServerErrors(recoveryForm, failure);
          }}
        >
          <FormError />
          <TextFormField
            control={recoveryForm.control}
            name="recoveryCode"
            label="Recovery code"
            description="One of the codes you saved when you set up the authenticator."
            autoComplete="off"
            spellCheck="false"
            autoFocus
          />
          <SubmitButton variant="gradient" fullWidth isDisabled={locked}>
            {labelOr('Sign in')}
          </SubmitButton>
        </Form>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        <Button variant="ghost" size="sm" onPress={onBack}>
          Use another account
        </Button>
        <ProofSwitch kind={kind} onChange={setKind} />
      </div>
    </>
  );
}

/** In place of the form while the last sign-out is not finished: its late answer ends no new session. */
function SigningOut({ failed, tryAgain }: { failed: boolean; tryAgain: () => void }) {
  return (
    <>
      {failed ? (
        <Alert tone="warning" live>
          You are not signed out yet: the server has not confirmed it. Until it does, this browser
          can still open your account.
        </Alert>
      ) : null}
      <Button variant="gradient" fullWidth isPending={!failed} onPress={tryAgain}>
        {failed ? 'Try again' : 'Signing you out'}
      </Button>
    </>
  );
}

const SUBTITLES = {
  'signing-out': 'Finishing your sign-out',
  password: 'Step 1 of 2: your password',
  proof: 'Step 2 of 2: your authenticator',
};

/**
 * A sign-in in another tab says "signed out" too (D-504 rule 6). This browser then has a session
 * again, and a second sign-in here would end it: the page goes on with that one.
 */
function useSignInElsewhere() {
  const { client, events } = useDashboardAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  useEffect(() => {
    let isHere = true;
    const off = events.onSignedOutElsewhere(({ byOtherDevice }) => {
      if (byOtherDevice || isSigningOut()) return;
      client.currentSession().then(
        () => {
          if (!isHere) return;
          void navigate(readReturnTo(search, AUTH_PATHS.signIn), { replace: true });
        },
        // Nobody is signed in: it was a sign-out, and the form stays as it is.
        () => undefined,
      );
    });
    return () => {
      isHere = false;
      off();
    };
  }, [client, events, navigate, search]);
}

/** Under the form: how a person who has no account yet gets one, each family in its own way. */
function NoAccountYet() {
  const { family } = useDashboardAuth();
  if (family === 'staff') {
    return (
      <p className="text-sm text-foreground-muted">
        First time here? <Link href={AUTH_PATHS.setup}>Set up your account</Link>
      </p>
    );
  }
  return (
    <div className="flex flex-col items-center gap-2 text-center text-sm text-foreground-muted">
      <p>
        New here? <Link href={AUTH_PATHS.signUp}>Create your account</Link>
      </p>
      <p>
        Were you given a setup token? <Link href={AUTH_PATHS.setup}>Set up your account again</Link>
      </p>
    </div>
  );
}

/**
 * `/sign-in`: the two steps, and why the page opened when a page sent the person here. A sign-out
 * the server has not answered is finished first.
 */
export function SignInPage() {
  const auth = useDashboardAuth();
  useSignInElsewhere();
  const { state: signingOut, tryAgain } = useUnfinishedSignOut();
  const handoff = useHandoff();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [email, setEmail] = useState(handoff.email ?? '');
  const [alert, setAlert] = useState<{ tone: 'success' | 'info' | 'warning'; text: string } | null>(
    () => (handoff.notice === undefined ? null : SIGN_IN_NOTICES[handoff.notice]),
  );
  const step = signingOut === undefined ? (ticket === null ? 'password' : 'proof') : 'signing-out';
  return (
    <AuthPage
      title={`Sign in to ${auth.appName}`}
      subtitle={SUBTITLES[step]}
      stepKey={step}
      footer={<NoAccountYet />}
    >
      {alert === null || signingOut !== undefined ? null : (
        <Alert tone={alert.tone} live>
          {alert.text}
        </Alert>
      )}
      {signingOut !== undefined ? (
        <SigningOut failed={signingOut === 'failed'} tryAgain={tryAgain} />
      ) : ticket === null ? (
        <PasswordStep
          email={email}
          onTicket={(next) => {
            setAlert(null);
            setEmail(next.email);
            setTicket(next);
          }}
        />
      ) : (
        <ProofStep
          ticket={ticket}
          onBack={() => {
            setEmail('');
            setTicket(null);
          }}
          onExpired={(message) => {
            setAlert({ tone: 'warning', text: message });
            setTicket(null);
          }}
        />
      )}
    </AuthPage>
  );
}
