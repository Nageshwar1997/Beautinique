import { toUiError } from '@beautinique/frontend-api-client';
import { Button, Dialog } from '@beautinique/frontend-components';
import {
  CodeFormField,
  Form,
  FormError,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
} from '@beautinique/frontend-forms';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useDashboardAuth } from './config.tsx';
import { useLock, type Lock } from './countdown.ts';
import { failureOf, withFieldHint } from './failure.ts';
import { useFewCodesWarning } from './few-codes.ts';
import { PROOF_HINTS, ProofSwitch, type ProofKind } from './proof.tsx';
import { codeStepSchema, recoveryStepSchema } from './schemas.ts';

// The step-up (D-185, DS-10.2, D-504 rule 4): a fresh authenticator code counts for 5 minutes. Before
// an action that needs it, the session's `stepUpUntil` decides: still ahead, the action goes at once;
// otherwise the dialog asks first. If the server still answers 403 `STEP_UP_REQUIRED` (it did
// nothing), the dialog asks, and the same request goes once more with the same idempotency key.

/** A step-up that ends this soon counts as gone, so the action does not reach the server late. */
export const STEP_UP_MARGIN_MS = 5_000;

/** The person closed the dialog: the action did not go. */
export class StepUpCancelled extends Error {
  constructor() {
    super('The step-up was cancelled.');
    this.name = 'StepUpCancelled';
  }
}

export const isStepUpCancelled = (error: unknown): error is StepUpCancelled =>
  error instanceof StepUpCancelled;

export interface StepUp {
  /**
   * Sends an action that needs a fresh code. `send` must send the same request each time, with the
   * same idempotency key (make it once, before `run`). `action` names it in the dialog, such as
   * "Reset the authenticator of ravi@example.com". Rejects with `StepUpCancelled` when the person
   * closes the dialog, and with the action's own error otherwise.
   */
  run: <T>(send: () => Promise<T>, action: string) => Promise<T>;
}

const StepUpContext = createContext<StepUp | null>(null);

/** The step-up of the signed-in session; only under `DashboardSession`. */
export function useStepUp(): StepUp {
  const stepUp = useContext(StepUpContext);
  if (stepUp === null) throw new Error('useStepUp works only inside DashboardSession.');
  return stepUp;
}

interface Asking {
  action: string;
  promise: Promise<undefined>;
  resolve: (value: undefined) => void;
  reject: (error: StepUpCancelled) => void;
}

export interface StepUpProviderProps {
  /** Until when the last code counts as fresh: from the session route. */
  stepUpUntil: string | null;
  /** A fresh code: the session's new `stepUpUntil`, for the query cache. */
  onVerified: (stepUpUntil: string) => void;
  children: ReactNode;
}

export function StepUpProvider({ stepUpUntil, onVerified, children }: StepUpProviderProps) {
  const { clock, toasts } = useDashboardAuth();
  const warnFewCodes = useFewCodesWarning();
  const [asking, setAsking] = useState<Asking | null>(null);
  const current = useRef<Asking | null>(null);
  const until = useRef(stepUpUntil);
  until.current = stepUpUntil;
  const verified = useRef(onVerified);
  verified.current = onVerified;

  const ask = useCallback((action: string): Promise<undefined> => {
    // Two actions at once share one dialog: one code is enough for both.
    if (current.current !== null) return current.current.promise;
    const { promise, resolve, reject } = Promise.withResolvers<undefined>();
    const next: Asking = { action, promise, resolve, reject };
    current.current = next;
    setAsking(next);
    return promise;
  }, []);

  const stepUp = useMemo<StepUp>(
    () => ({
      run: async (send, action) => {
        const end = until.current === null ? Number.NaN : Date.parse(until.current);
        const fresh = end - clock.now().getTime() > STEP_UP_MARGIN_MS;
        if (!fresh) await ask(action);
        try {
          return await send();
        } catch (error) {
          if (toUiError(error).kind !== 'step-up') throw error;
          await ask(action);
          return send();
        }
      },
    }),
    [ask, clock],
  );

  const close = (outcome: 'verified' | 'cancelled') => {
    const open = current.current;
    current.current = null;
    setAsking(null);
    if (open === null) return;
    if (outcome === 'verified') open.resolve(undefined);
    else open.reject(new StepUpCancelled());
  };

  return (
    <StepUpContext.Provider value={stepUp}>
      {children}
      <StepUpDialog
        action={asking?.action ?? ''}
        isOpen={asking !== null}
        onVerified={(answer) => {
          until.current = answer.stepUpUntil;
          verified.current(answer.stepUpUntil);
          toasts.add({ title: 'Verified for 5 minutes', tone: 'success' });
          warnFewCodes(answer.recoveryCodesLeft);
          close('verified');
        }}
        onCancel={() => {
          close('cancelled');
        }}
      />
    </StepUpContext.Provider>
  );
}

export interface StepUpDialogProps {
  /** What the code is for, such as "Approve payout batch PB-12" (DS-10.2). */
  action: string;
  isOpen: boolean;
  onVerified: (answer: { stepUpUntil: string; recoveryCodesLeft: number }) => void;
  onCancel: () => void;
}

/** The dialog: the action's name, the 6 digits (or a recovery code), and the 5 minutes it gives. */
export function StepUpDialog({ action, isOpen, onVerified, onCancel }: StepUpDialogProps) {
  const auth = useDashboardAuth();
  const [kind, setKind] = useState<ProofKind>('code');
  // Of the dialog, not of a form: it also holds for the other kind of code and when asked again.
  const wait = useLock();
  return (
    <Dialog
      size="sm"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title="Confirm it's you"
      description={action}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-foreground-muted">
          {kind === 'code'
            ? 'Enter the code from your authenticator app.'
            : 'Enter one of your recovery codes.'}{' '}
          It confirms it&apos;s you for 5 minutes.
        </p>
        <StepUpForm
          key={kind}
          kind={kind}
          wait={wait}
          onVerified={(answer) => {
            setKind('code');
            onVerified(answer);
          }}
          onCancel={onCancel}
          send={async (proof) => auth.client.stepUp({ body: proof })}
        />
        <div className="flex justify-start">
          <ProofSwitch kind={kind} onChange={setKind} />
        </div>
      </div>
    </Dialog>
  );
}

type Answer = { stepUpUntil: string; recoveryCodesLeft: number };

function StepUpForm({
  kind,
  wait: { locked, labelOr, lock },
  send,
  onVerified,
  onCancel,
}: {
  kind: ProofKind;
  wait: Lock;
  send: (proof: { code: string } | { recoveryCode: string }) => Promise<Answer>;
  onVerified: (answer: Answer) => void;
  onCancel: () => void;
}) {
  const auth = useDashboardAuth();
  // Checked on Confirm only, not as the field is left: leaving it is how the dialog is closed
  // (Cancel, a tap outside it, Escape), and a "6-digit code" message then would answer a close
  // with a mistake, and on a phone push Cancel down under the finger (D-521).
  const codeForm = useZodForm(codeStepSchema, { mode: 'onSubmit', defaultValues: { code: '' } });
  const recoveryForm = useZodForm(recoveryStepSchema, {
    mode: 'onSubmit',
    defaultValues: { recoveryCode: '' },
  });
  /** The answer goes on; a failure comes back for the form, with a hint for a wrong code. */
  const submit = async (proof: { code: string } | { recoveryCode: string }) => {
    try {
      onVerified(await send(proof));
      return undefined;
    } catch (error) {
      const failure = failureOf(error, auth.client.stepUp.route);
      lock(failure.retryAfterSeconds);
      return failure.code === 'IDENTITY_CODE_WRONG'
        ? withFieldHint(failure, kind, PROOF_HINTS[kind])
        : failure;
    }
  };
  const buttons = (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="outline" onPress={onCancel}>
        Cancel
      </Button>
      <SubmitButton variant="gradient" isDisabled={locked}>
        {labelOr('Confirm')}
      </SubmitButton>
    </div>
  );
  return kind === 'code' ? (
    <Form
      form={codeForm}
      aria-label="Authenticator code"
      onSubmit={async (values) => {
        const failure = await submit({ code: values.code });
        if (failure !== undefined) applyServerErrors(codeForm, failure);
      }}
    >
      <FormError />
      <CodeFormField
        control={codeForm.control}
        name="code"
        label="Code from your authenticator app"
        submitOnComplete={!locked}
        // The dialog asks for the code and nothing else: it has the focus as the dialog opens, and
        // a phone its number keys (as at sign-in, D-513).
        autoFocus
      />
      {buttons}
    </Form>
  ) : (
    <Form
      form={recoveryForm}
      aria-label="Confirm with a recovery code"
      onSubmit={async (values) => {
        const failure = await submit({ recoveryCode: values.recoveryCode });
        if (failure !== undefined) applyServerErrors(recoveryForm, failure);
      }}
    >
      <FormError />
      <TextFormField
        control={recoveryForm.control}
        name="recoveryCode"
        label="Recovery code"
        autoComplete="off"
        // Chosen with "Use a recovery code": the field it asks for is next.
        autoFocus
      />
      {buttons}
    </Form>
  );
}
