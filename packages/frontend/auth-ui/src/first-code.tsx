import { NO_WORD_KINDS } from '@beautinique/frontend-api-client';
import {
  CodeFormField,
  Form,
  FormError,
  SubmitButton,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import type { AnyRoute } from '@beautinique/shared-contracts';
import { useRef } from 'react';

import { AuthenticatorKey } from './authenticator-key.tsx';
import { useLock } from './countdown.ts';
import { failureOf, hasCode, withFieldHint } from './failure.ts';
import { PROOF_HINTS } from './proof.tsx';
import { codeStepSchema } from './schemas.ts';

// A new authenticator of an account that has a password already (D-554 rules 2 and 7): at a sign-in
// whose role now needs one, and by choice on the Security page. With the QR code's library, so in their
// chunks.

export interface FirstCodeStepProps {
  /** The new authenticator's key and link, as identity gave them. */
  made: { secret: string; otpauthUri: string };
  submitLabel: string;
  /** The call that takes the first code, and its route for the words of its errors. */
  send: (code: string) => Promise<{ recoveryCodes: string[] }>;
  route: AnyRoute;
  /** The codes of the answers that end the step: a try begins again from before it. */
  overCodes: ReadonlySet<string>;
  onCodes: (codes: string[]) => void | Promise<void>;
  /** The step is over, with the server's words; `maybeDone` after a try that had no answer. */
  onOver: (over: {
    message: string;
    code: string | undefined;
    maybeDone: boolean;
  }) => void | Promise<void>;
}

/** The new authenticator's key, then its first code: the recovery codes come next, once. */
export function FirstCodeStep({
  made,
  submitLabel,
  send,
  route,
  overCodes,
  onCodes,
  onOver,
}: FirstCodeStepProps) {
  const form = useZodForm(codeStepSchema, { defaultValues: { code: '' } });
  const { locked, labelOr, lock } = useLock();
  const noWord = useRef(false);
  return (
    <>
      <AuthenticatorKey secret={made.secret} otpauthUri={made.otpauthUri} />
      <Form
        form={form}
        aria-label="First code"
        onSubmit={async ({ code }) => {
          let answer: { recoveryCodes: string[] };
          try {
            answer = await send(code);
          } catch (error) {
            const failure = failureOf(error, route);
            if (hasCode(failure, overCodes)) {
              const { message, code: over } = failure;
              await onOver({ message, code: over, maybeDone: noWord.current });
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
            return;
          }
          await onCodes(answer.recoveryCodes);
        }}
      >
        <h2 className="font-semibold">2. Type the first code</h2>
        <FormError />
        <CodeFormField
          control={form.control}
          name="code"
          label="Code from your authenticator app"
          submitOnComplete={!locked}
        />
        <SubmitButton variant="gradient" fullWidth isDisabled={locked}>
          {labelOr(submitLabel)}
        </SubmitButton>
      </Form>
    </>
  );
}
