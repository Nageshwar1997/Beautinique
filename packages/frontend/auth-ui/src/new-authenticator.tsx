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
import { useRef } from 'react';

import { AuthenticatorKey } from './authenticator-key.tsx';
import { useLock } from './countdown.ts';
import { failureOf, withFieldHint } from './failure.ts';
import { PROOF_HINTS } from './proof.tsx';
import { passwordAndCodeSchema } from './schemas.ts';

// The last step before the recovery codes, in the setup and in the sign-up (D-491, D-551): the new
// authenticator's key, a password and the first code. With the QR code's library, so in their chunks.

export interface NewAuthenticatorStepProps {
  /** The account's email, and the new authenticator's key and link, as identity gave them. */
  made: { email: string; secret: string; otpauthUri: string };
  /** What the step does to the account, before its email: "Setting up". */
  doing: string;
  /** The form's button: "Finish setup". */
  submitLabel: string;
  passwordLabel: string;
  /** The call that ends the step, its route for the words of its errors, and its "start again" code. */
  send: (values: { password: string; code: string }) => Promise<{ recoveryCodes: string[] }>;
  route: AnyRoute;
  overCode: string;
  onCodes: (codes: string[]) => void;
  /** What the step began with no longer works. */
  onOver: () => void;
  /** The same, after a try that had no answer: that try may have finished. */
  onMaybeReady: () => void;
}

/** The new authenticator with its password: the recovery codes come next, once. */
export function NewAuthenticatorStep({
  made,
  doing,
  submitLabel,
  passwordLabel,
  send,
  route,
  overCode,
  onCodes,
  onOver,
  onMaybeReady,
}: NewAuthenticatorStepProps) {
  const form = useZodForm(passwordAndCodeSchema, { defaultValues: { password: '', code: '' } });
  const { locked, labelOr, lock } = useLock();
  const noWord = useRef(false);
  return (
    <>
      <p className="text-sm text-foreground-muted">
        {doing} <span className="font-medium wrap-anywhere text-foreground">{made.email}</span>.
      </p>
      <AuthenticatorKey secret={made.secret} otpauthUri={made.otpauthUri} />
      <Form
        form={form}
        aria-label="Password and first code"
        onSubmit={async (values) => {
          try {
            const { recoveryCodes } = await send(values);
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
          label={passwordLabel}
          purpose="new"
          description="At least 12 characters. A few words you can remember work well."
        />
        <CodeFormField
          control={form.control}
          name="code"
          label="Code from your authenticator app"
        />
        <SubmitButton variant="gradient" fullWidth isDisabled={locked}>
          {labelOr(submitLabel)}
        </SubmitButton>
      </Form>
    </>
  );
}
