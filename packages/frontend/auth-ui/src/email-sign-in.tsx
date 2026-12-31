import { Alert, Button } from '@beautinique/frontend-components';
import {
  CodeFormField,
  Form,
  FormError,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import { formatTime } from '@beautinique/shared-clock';
import { identityRoutes, type RouteOutput } from '@beautinique/shared-contracts';
import { useState } from 'react';

import { useDashboardAuth, usePagesClient } from './config.tsx';
import { useLock } from './countdown.ts';
import { ResendCode, sentCode, type SentCode } from './email-code.tsx';
import { failureOf, hasCode } from './failure.ts';
import { partnerAppOf } from './family.ts';
import { FirstCodeStep } from './first-code.tsx';
import { useOpenedSession } from './opened-session.ts';
import { emailCodeSchema } from './schemas.ts';

// The steps after the password of an account with no authenticator (D-554 rules 2 and 7), in a chunk of
// their own with the QR code's library: only a store's people see them. The code that went to their
// email opens the session; where their role now needs an authenticator, they set it up first.

export const EMAIL_SIGN_IN_ROUTES = Object.freeze({
  signInEmail: identityRoutes.signIn.email,
  signInSendCode: identityRoutes.signIn.sendCode,
  signInEnroll: identityRoutes.signIn.enroll,
});

/** A new authenticator before its first code, as the email's step gives it. */
export type NewAuthenticator = NonNullable<
  RouteOutput<(typeof EMAIL_SIGN_IN_ROUTES)['signInEmail']>['authenticator']
>;

/** The codes one sign-in asks for: the first and 3 resends (DS-10.3, SR-015), under the 5 an hour. */
export const MAX_SIGN_IN_CODES = 4;

/** The answers that send the person back to the password. */
const OVER: ReadonlySet<string> = new Set([
  'IDENTITY_CHALLENGE_EXPIRED',
  'IDENTITY_SIGN_IN_FAILED',
]);

interface SignInTicket {
  email: string;
  challengeId: string;
}

function CodeForm({
  sent,
  resending,
  onChecking,
  onEnroll,
  onExpired,
}: {
  sent: SentCode;
  /** A new code is on its way, and ends this one: nothing goes out until it is here. */
  resending: boolean;
  onChecking: (checking: boolean) => void;
  onEnroll: (made: NewAuthenticator) => void;
  onExpired: (message: string) => void;
}) {
  const app = partnerAppOf(useDashboardAuth().app);
  const client = usePagesClient(EMAIL_SIGN_IN_ROUTES);
  const { opened, goOn } = useOpenedSession();
  const form = useZodForm(emailCodeSchema, { defaultValues: { emailCode: '' } });
  const { locked, labelOr, lock } = useLock();
  return (
    <Form
      form={form}
      aria-label="Your email code"
      onSubmit={async ({ emailCode }) => {
        onChecking(true);
        try {
          const { authenticator } = await client.signInEmail({
            body: { challengeId: sent.challengeId, emailCode, app },
          });
          if (authenticator !== null) {
            onEnroll(authenticator);
            return;
          }
          await opened();
          goOn();
        } catch (error) {
          const failure = failureOf(error, client.signInEmail.route);
          if (hasCode(failure, OVER)) {
            onExpired(failure.message);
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
        // The person just sent the password: the code is next.
        autoFocus
      />
      <SubmitButton variant="gradient" fullWidth isDisabled={locked || resending}>
        {labelOr('Sign in')}
      </SubmitButton>
    </Form>
  );
}

export interface EmailCodeStepProps {
  ticket: SignInTicket;
  /** The code was right, and the role now needs an authenticator: it is set up before the session. */
  onEnroll: (made: NewAuthenticator) => void;
  onBack: () => void;
  onExpired: (message: string) => void;
}

/** The code that went to the account's email, in a browser that is new to it. */
export function EmailCodeStep({ ticket, onEnroll, onBack, onExpired }: EmailCodeStepProps) {
  const auth = useDashboardAuth();
  const app = partnerAppOf(auth.app);
  const client = usePagesClient(EMAIL_SIGN_IN_ROUTES);
  const [sent, setSent] = useState(() => sentCode(ticket.email, ticket.challengeId, auth.clock));
  // The step's two calls go one at a time: a new code would end the one that is checked.
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  return (
    <>
      <Alert tone="info" live>
        This browser is new to your account. We&apos;ve sent a code to{' '}
        <span className="font-medium wrap-anywhere">{sent.email}</span>: it works until{' '}
        {formatTime(new Date(sent.expiresAt))}, in this browser only.
      </Alert>
      <CodeForm
        // A new code is a new form: the old code no longer works.
        key={sent.count}
        sent={sent}
        resending={resending}
        onChecking={setChecking}
        onEnroll={onEnroll}
        onExpired={onExpired}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Button variant="ghost" size="sm" onPress={onBack}>
          Use another account
        </Button>
        <ResendCode
          sent={sent}
          max={MAX_SIGN_IN_CODES}
          send={async () => {
            setResending(true);
            const { challengeId } = ticket;
            try {
              await client.signInSendCode({ body: { challengeId, app } });
              return { challengeId };
            } catch (error) {
              const failure = failureOf(error, client.signInSendCode.route);
              if (hasCode(failure, OVER)) onExpired(failure.message);
              throw error;
            } finally {
              setResending(false);
            }
          }}
          route={client.signInSendCode.route}
          isDisabled={checking}
          onResent={setSent}
        />
      </div>
    </>
  );
}

export interface EnrollStepProps {
  ticket: SignInTicket;
  made: NewAuthenticator;
  /** The session is open: the recovery codes come next, once. */
  onCodes: (codes: string[]) => void;
  onExpired: (message: string) => void;
  /** The authenticator may be set up: its last answer did not come. */
  onMaybeReady: () => void;
}

/** A new authenticator before the session: the role that the account has now asks for one. */
export function EnrollStep({ ticket, made, onCodes, onExpired, onMaybeReady }: EnrollStepProps) {
  const app = partnerAppOf(useDashboardAuth().app);
  const client = usePagesClient(EMAIL_SIGN_IN_ROUTES);
  const { opened } = useOpenedSession();
  return (
    <>
      <p className="text-sm text-foreground-muted">
        Your role now needs an authenticator app, such as Google Authenticator. Set it up for{' '}
        <span className="font-medium wrap-anywhere text-foreground">{ticket.email}</span>: from now
        on, every sign-in asks for its code.
      </p>
      <FirstCodeStep
        made={made}
        submitLabel="Set up and sign in"
        send={(code) =>
          client.signInEnroll({ body: { challengeId: ticket.challengeId, code, app } })
        }
        route={client.signInEnroll.route}
        overCodes={OVER}
        onCodes={async (codes) => {
          await opened();
          onCodes(codes);
        }}
        onOver={({ message, maybeDone }) => {
          if (maybeDone) onMaybeReady();
          else onExpired(message);
        }}
      />
    </>
  );
}
