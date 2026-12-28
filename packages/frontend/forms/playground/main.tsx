import {
  Alert,
  Button,
  Link,
  ToastRegion,
  UiProvider,
  createToastQueue,
} from '@beautinique/frontend-components';
import { ChevronRightIcon, LockIcon, MailIcon } from '@beautinique/frontend-icons';
import { PlaygroundSection, PlaygroundShell } from '@beautinique/frontend-test-utils/playground';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { email, string, strictObject } from 'zod';

import {
  CodeFormField,
  ErrorSummary,
  Form,
  FormError,
  PasswordFormField,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
  type ServerFormError,
} from '../src/index.ts';
import './styles.css';

// A mock of the staff sign-in (CR-25): two steps, answered by a fake server in the page. The real
// screens, with the identity routes, are `frontend-auth-ui` (ST-8).

const toasts = createToastQueue();

/** The fake server: it answers after a moment, as a network would. */
function answer<T>(value: T, ms = 700): Promise<T> {
  return new Promise((resolve) => {
    window.setTimeout(() => {
      resolve(value);
    }, ms);
  });
}

let requests = 0;
function serverError(message: string, fieldErrors?: Record<string, string>): ServerFormError {
  requests += 1;
  return {
    message,
    requestId: `req_demo_${String(requests)}`,
    ...(fieldErrors ? { fieldErrors } : {}),
  };
}

const passwordStep = strictObject({
  email: email('Enter an email address, like name@company.in'),
  password: string().min(1, 'Enter your password'),
});

const codeStep = strictObject({
  code: string().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app'),
});

const recoveryStep = strictObject({
  recoveryCode: string()
    .trim()
    .regex(/^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/, 'Enter a recovery code, like ABCD-1234'),
});

function PasswordStep({ onDone }: { onDone: (email: string) => void }) {
  const form = useZodForm(passwordStep, { defaultValues: { email: '', password: '' } });
  return (
    <Form
      form={form}
      aria-label="Email and password"
      onSubmit={async (values) => {
        if (values.password === 'wrong') {
          applyServerErrors(form, await answer(serverError('Email or password is wrong.')));
          return;
        }
        if (values.email.startsWith('locked')) {
          applyServerErrors(
            form,
            await answer(serverError('This account is locked. Ask a Super Admin to unlock it.')),
          );
          return;
        }
        await answer(null);
        onDone(values.email);
      }}
    >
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
      <PasswordFormField
        control={form.control}
        name="password"
        label="Password"
        startIcon={<LockIcon size={20} />}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="#reset" variant="standalone">
          Forgot password?
        </Link>
        <SubmitButton variant="gradient" endIcon={<ChevronRightIcon size={20} />}>
          Continue
        </SubmitButton>
      </div>
    </Form>
  );
}

function CodeStep({ email: address, onBack }: { email: string; onBack: () => void }) {
  const [recovery, setRecovery] = useState(false);
  const codeForm = useZodForm(codeStep, { defaultValues: { code: '' } });
  const recoveryForm = useZodForm(recoveryStep, { defaultValues: { recoveryCode: '' } });
  const signedIn = () => {
    toasts.add({ title: 'Signed in (mock)', description: address, tone: 'success' });
  };
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-foreground-muted">
        Signing in as <span className="font-medium text-foreground">{address}</span>.
      </p>
      {recovery ? (
        <Form
          form={recoveryForm}
          aria-label="Recovery code"
          onSubmit={async (values) => {
            if (values.recoveryCode.toUpperCase().startsWith('USED')) {
              applyServerErrors(
                recoveryForm,
                await answer(
                  serverError('That recovery code was used already.', {
                    recoveryCode: 'Each recovery code works once. Try another.',
                  }),
                ),
              );
              return;
            }
            await answer(null);
            signedIn();
          }}
        >
          <FormError />
          <TextFormField
            control={recoveryForm.control}
            name="recoveryCode"
            label="Recovery code"
            description="One of the codes you saved when you set up the authenticator."
            autoComplete="off"
          />
          <SubmitButton variant="gradient" fullWidth>
            Sign in
          </SubmitButton>
        </Form>
      ) : (
        <Form
          form={codeForm}
          aria-label="Authenticator code"
          onSubmit={async (values) => {
            if (values.code === '000000') {
              applyServerErrors(
                codeForm,
                await answer(
                  serverError("That code didn't work.", {
                    code: 'Check that the time on your phone is right, then try the newest code.',
                  }),
                ),
              );
              return;
            }
            await answer(null);
            signedIn();
          }}
        >
          <FormError />
          <CodeFormField
            control={codeForm.control}
            name="code"
            label="Code from your authenticator app"
            submitOnComplete
          />
          <SubmitButton variant="gradient" fullWidth>
            Sign in
          </SubmitButton>
        </Form>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        <Button variant="ghost" size="sm" onPress={onBack}>
          Use another account
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onPress={() => {
            setRecovery((value) => !value);
          }}
        >
          {recovery ? 'Use the authenticator app' : 'Use a recovery code'}
        </Button>
      </div>
    </div>
  );
}

function SignInMock() {
  const [address, setAddress] = useState<string | null>(null);
  return (
    <div className="mx-auto flex w-full max-w-dialog flex-col gap-6 rounded-xl border border-border bg-surface p-6 shadow-xl inset-shadow-highlight sm:p-8">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-brand-gradient shadow-md shadow-brand/30 inset-shadow-highlight">
          <LockIcon size={20} />
        </span>
        <div>
          <h2 className="text-xl font-semibold">Sign in to Master</h2>
          <p className="text-sm text-foreground-muted">
            {address === null ? 'Step 1 of 2: your password' : 'Step 2 of 2: your authenticator'}
          </p>
        </div>
      </div>
      {address === null ? (
        <PasswordStep onDone={setAddress} />
      ) : (
        <CodeStep
          email={address}
          onBack={() => {
            setAddress(null);
          }}
        />
      )}
    </div>
  );
}

const storeDetails = strictObject({
  name: string().trim().min(2, 'Enter the store name'),
  contactEmail: email('Enter the contact email, like care@store.in'),
  city: string().trim().min(2, 'Enter the city'),
  pincode: string().regex(/^\d{6}$/, 'Enter the 6-digit PIN code'),
});

function LongForm() {
  const form = useZodForm(storeDetails, {
    defaultValues: { name: '', contactEmail: '', city: '', pincode: '' },
  });
  return (
    <Form
      form={form}
      aria-label="Store details"
      onSubmit={async (values) => {
        if (values.name.toLowerCase() === 'taken') {
          const error = serverError('There is a store with this name already. Choose another.');
          applyServerErrors(form, await answer(error, 500));
          return;
        }
        await answer(null, 500);
        toasts.add({ title: 'Store details saved (mock)', tone: 'success' });
      }}
    >
      <ErrorSummary />
      <FormError />
      <div className="grid gap-5 md:grid-cols-2">
        <TextFormField control={form.control} name="name" label="Store name" />
        <TextFormField
          control={form.control}
          name="contactEmail"
          label="Contact email"
          type="email"
        />
        <TextFormField control={form.control} name="city" label="City" />
        <TextFormField control={form.control} name="pincode" label="PIN code" inputMode="numeric" />
      </div>
      <SubmitButton className="self-start">Save details</SubmitButton>
    </Form>
  );
}

function App() {
  return (
    <UiProvider motion="staff">
      <PlaygroundShell title="@beautinique/frontend-forms">
        <h1 className="font-display text-4xl font-semibold">Forms</h1>
        <PlaygroundSection title="Staff sign-in (mock)">
          <div className="flex flex-col gap-6">
            <Alert tone="info" title="Try the fake server">
              Password <code className="font-mono">wrong</code> or an email starting with{' '}
              <code className="font-mono">locked</code> fails; code{' '}
              <code className="font-mono">000000</code> is refused, and so is a recovery code
              starting with <code className="font-mono">USED</code>. Anything else signs in. In the
              longer form, the store name <code className="font-mono">taken</code> is refused.
            </Alert>
            <SignInMock />
          </div>
        </PlaygroundSection>
        <PlaygroundSection title="A longer form, with the error summary">
          <LongForm />
        </PlaygroundSection>
      </PlaygroundShell>
      <ToastRegion queue={toasts} />
    </UiProvider>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
