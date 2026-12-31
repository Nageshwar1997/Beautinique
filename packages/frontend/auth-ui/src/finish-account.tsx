import { NO_WORD_KINDS } from '@beautinique/frontend-api-client';
import {
  CodeFormField,
  Form,
  FormError,
  PasswordFormField,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import type { AnyRoute } from '@beautinique/shared-contracts';
import { useMemo, useRef } from 'react';

import { AuthenticatorKey } from './authenticator-key.tsx';
import { asNoticeField, ConsentTicks } from './consents.tsx';
import { useLock } from './countdown.ts';
import { failureOf, withFieldHint } from './failure.ts';
import { PROOF_HINTS } from './proof.tsx';
import { finishAccountSchema } from './schemas.ts';

// The last form of a new account, or of one that is set up again (D-491, D-551, D-554): a password;
// with it the new authenticator's key and its first code, where the account gets one; and the two
// consents, where an invite of a store is accepted. With the QR code's library, so in the chunks of the
// setup and of the sign-up.

export interface FinishAccountStepProps {
  /** The account's email, and the new authenticator's key and link: `null` for one that gets none. */
  made: { email: string; secret: string | null; otpauthUri: string | null };
  /** What the step does to the account, before its email: "Setting up". */
  doing: string;
  /** The form's button: "Finish setup". */
  submitLabel: string;
  passwordLabel: string;
  /** Asks for the two consents of a new account; those of a sign-up came with its first step. */
  consents?: boolean;
  /**
   * The call that ends the step, its route for the words of its errors, and its "start again" code.
   * `code` is empty where there is no authenticator.
   */
  send: (values: { password: string; code: string }) => Promise<{ recoveryCodes: string[] }>;
  route: AnyRoute;
  overCode: string;
  /** The recovery codes to show, once; none where there is no authenticator. */
  onCodes: (codes: string[]) => void;
  /** What the step began with no longer works. */
  onOver: () => void;
  /** The same, after a try that had no answer: that try may have finished. */
  onMaybeReady: () => void;
}

/** The password that ends a setup or a sign-up, and the authenticator with it. */
export function FinishAccountStep({
  made: { email, secret, otpauthUri },
  doing,
  submitLabel,
  passwordLabel,
  consents = false,
  send,
  route,
  overCode,
  onCodes,
  onOver,
  onMaybeReady,
}: FinishAccountStepProps) {
  const withCode = secret !== null && otpauthUri !== null;
  const schema = useMemo(
    () => finishAccountSchema({ code: withCode, consents }),
    [withCode, consents],
  );
  const form = useZodForm(schema, {
    defaultValues: { password: '', code: '', adult: false, notice: false },
  });
  const { locked, labelOr, lock } = useLock();
  const noWord = useRef(false);
  return (
    <>
      <p className="text-sm text-foreground-muted">
        {doing} <span className="font-medium wrap-anywhere text-foreground">{email}</span>.
      </p>
      {withCode ? <AuthenticatorKey secret={secret} otpauthUri={otpauthUri} /> : null}
      <Form
        form={form}
        aria-label={withCode ? 'Password and first code' : 'Password'}
        onSubmit={async ({ password, code }) => {
          try {
            const { recoveryCodes } = await send({ password, code });
            onCodes(recoveryCodes);
          } catch (error) {
            const failure = failureOf(error, route);
            if (failure.code === overCode) {
              if (noWord.current) onMaybeReady();
              else onOver();
              return;
            }
            if (NO_WORD_KINDS.has(failure.kind)) noWord.current = true;
            lock(failure.retryAfterSeconds);
            applyServerErrors(
              form,
              failure.code === 'IDENTITY_CODE_WRONG'
                ? withFieldHint(failure, 'code', PROOF_HINTS.code)
                : asNoticeField(failure),
            );
          }
        }}
      >
        {withCode ? (
          <h2 className="font-semibold">2. Choose your password and type the first code</h2>
        ) : null}
        <FormError />
        <PasswordFormField
          control={form.control}
          name="password"
          label={passwordLabel}
          purpose="new"
          description="At least 12 characters. A few words you can remember work well."
        />
        {withCode ? (
          <CodeFormField
            control={form.control}
            name="code"
            label="Code from your authenticator app"
          />
        ) : null}
        {consents ? <ConsentTicks /> : null}
        <SubmitButton variant="gradient" fullWidth isDisabled={locked}>
          {labelOr(submitLabel)}
        </SubmitButton>
      </Form>
    </>
  );
}
