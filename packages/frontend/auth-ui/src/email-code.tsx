import { Button } from '@beautinique/frontend-components';
import type { Clock } from '@beautinique/shared-clock';
import { EMAIL_CODE_VALID_MINUTES, type AnyRoute } from '@beautinique/shared-contracts';
import { useState } from 'react';

import { useDashboardAuth } from './config.tsx';
import { timeLeft, useSecondsUntil } from './countdown.ts';
import { failureOf } from './failure.ts';

// A code sent by email, of the password reset and of the sign-up: until when it works, and
// "Resend code" with its wait (DS-10.3).

/** A new code waits this long after the last one (D-504 rule 7). */
export const RESEND_AFTER_MS = 60_000;

export interface SentCode {
  email: string;
  challengeId: string;
  /** How many codes this page asked for. */
  count: number;
  resendAt: number;
  expiresAt: number;
}

/** The code the server just sent: the first one, or the next after `count` before it. */
export function sentCode(email: string, challengeId: string, clock: Clock, count = 1): SentCode {
  const now = clock.now().getTime();
  return {
    email,
    challengeId,
    count,
    resendAt: now + RESEND_AFTER_MS,
    expiresAt: now + EMAIL_CODE_VALID_MINUTES * 60_000,
  };
}

export interface ResendCodeProps {
  sent: SentCode;
  /** The codes one page asks for, the first and its resends: no more than the server sends. */
  max: number;
  /** The call that sends a code, and its route, for the words of its errors. */
  send: () => Promise<{ challengeId: string }>;
  route: AnyRoute;
  /** Off for now: while the code of the last one is checked, a new code would end it. */
  isDisabled?: boolean;
  onResent: (sent: SentCode) => void;
}

/** "Resend code", with its wait on the button, until the page has asked for `max` codes. */
export function ResendCode({
  sent,
  max,
  send,
  route,
  isDisabled = false,
  onResent,
}: ResendCodeProps) {
  const { clock } = useDashboardAuth();
  const waitLeft = useSecondsUntil(sent.resendAt, clock);
  const [resend, setResend] = useState<{ pending: boolean; error?: string; lockedUntil?: number }>({
    pending: false,
  });
  const lockLeft = useSecondsUntil(resend.lockedUntil, clock);
  const left = Math.max(waitLeft, lockLeft);
  return (
    <div className="flex flex-col items-start gap-1 text-sm">
      {sent.count >= max ? (
        <p className="text-foreground-muted">You can ask for a new code again later.</p>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          isDisabled={left > 0 || isDisabled}
          isPending={resend.pending}
          onPress={() => {
            setResend({ pending: true });
            send().then(
              ({ challengeId }) => {
                setResend({ pending: false });
                onResent(sentCode(sent.email, challengeId, clock, sent.count + 1));
              },
              (error: unknown) => {
                const failure = failureOf(error, route);
                setResend({
                  pending: false,
                  error: failure.message,
                  ...(failure.retryAfterSeconds === undefined
                    ? {}
                    : { lockedUntil: clock.now().getTime() + failure.retryAfterSeconds * 1000 }),
                });
              },
            );
          }}
        >
          {left > 0 ? `Resend code in ${timeLeft(left)}` : 'Resend code'}
        </Button>
      )}
      {resend.error === undefined ? null : (
        <p role="alert" className="text-error-subtle-foreground">
          {resend.error}
        </p>
      )}
    </div>
  );
}
