import { renderUi } from '@beautinique/frontend-test-utils';
import { act, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { email, object, string, strictObject } from 'zod';

import {
  CodeFormField,
  ErrorSummary,
  Form,
  FormError,
  PACKAGE_NAME,
  PasswordFormField,
  SubmitButton,
  TextFormField,
  applyServerErrors,
  useZodForm,
  type ServerFormError,
  type ZodForm,
} from '../src/index.ts';

const signIn = strictObject({
  email: email('Enter an email address, like name@company.in'),
  password: string().min(1, 'Enter your password'),
});

interface SignInProps {
  onSubmit: (values: { email: string; password: string }) => Promise<void> | void;
  serverError?: ServerFormError;
  onForm?: (form: ZodForm<typeof signIn>) => void;
}

function SignIn({ onSubmit, serverError, onForm }: SignInProps) {
  const form = useZodForm(signIn, { defaultValues: { email: '', password: '' } });
  useEffect(() => {
    onForm?.(form);
  }, [form, onForm]);
  return (
    <Form
      form={form}
      aria-label="Sign in"
      onSubmit={async (values) => {
        await onSubmit(values);
        if (serverError) applyServerErrors(form, serverError);
      }}
    >
      <ErrorSummary />
      <FormError />
      <TextFormField control={form.control} name="email" label="Email" type="email" />
      <PasswordFormField control={form.control} name="password" label="Password" />
      <SubmitButton>Continue</SubmitButton>
    </Form>
  );
}

describe('@beautinique/frontend-forms', () => {
  it('exports its name', () => {
    expect(PACKAGE_NAME).toBe('@beautinique/frontend-forms');
  });
});

describe('Form', () => {
  it('sends the checked values', async () => {
    const onSubmit = vi.fn();
    const { getByRole, getByLabelText, user } = renderUi(<SignIn onSubmit={onSubmit} />);
    await user.type(getByRole('textbox', { name: 'Email' }), 'asha@glow.in');
    await user.type(getByLabelText('Password'), 'secret');
    await user.click(getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ email: 'asha@glow.in', password: 'secret' });
    });
    expect(getByRole('form', { name: 'Sign in' })).toHaveAttribute('novalidate');
  });

  it('checks a field when it is left, then as it is typed in (DS-6.11)', async () => {
    const { getByRole, queryByText, findByText, user } = renderUi(<SignIn onSubmit={vi.fn()} />);
    const input = getByRole('textbox', { name: 'Email' });
    await user.type(input, 'asha');
    expect(queryByText(/Enter an email address/)).toBeNull();
    await user.tab();
    expect(await findByText(/Enter an email address/)).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await user.type(input, '@glow.in');
    await waitFor(() => {
      expect(queryByText(/Enter an email address/)).toBeNull();
    });
  });

  it('moves the focus to the first wrong field on submit and lists the problems', async () => {
    const onSubmit = vi.fn();
    const { getByRole, getByLabelText, findByText, user } = renderUi(
      <SignIn onSubmit={onSubmit} />,
    );
    await user.click(getByRole('button', { name: 'Continue' }));
    expect(await findByText('Fix 2 problems to continue')).toBeInTheDocument();
    expect(getByRole('textbox', { name: 'Email' })).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(getByRole('link', { name: 'Enter your password' }));
    expect(getByLabelText('Password')).toHaveFocus();
    await user.type(getByRole('textbox', { name: 'Email' }), 'asha@glow.in');
    expect(await findByText('Fix 1 problem to continue')).toBeInTheDocument();
  });

  it('shows the button pending while the submit runs, so it is not sent twice', async () => {
    let finish = () => {};
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { getByRole, getByLabelText, user } = renderUi(<SignIn onSubmit={onSubmit} />);
    await user.type(getByRole('textbox', { name: 'Email' }), 'asha@glow.in');
    await user.type(getByLabelText('Password'), 'secret');
    const button = getByRole('button', { name: 'Continue' });
    await user.click(button);
    await waitFor(() => {
      expect(button).toHaveAttribute('data-pending', 'true');
    });
    await user.click(button);
    expect(onSubmit).toHaveBeenCalledOnce();
    act(() => {
      finish();
    });
    await waitFor(() => {
      expect(button).not.toHaveAttribute('data-pending');
    });
  });

  it('takes one submit at a time: Enter in a field while one runs sends nothing more', async () => {
    let finish = () => {};
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { getByRole, getByLabelText, user } = renderUi(<SignIn onSubmit={onSubmit} />);
    await user.type(getByRole('textbox', { name: 'Email' }), 'asha@glow.in');
    await user.type(getByLabelText('Password'), 'secret{Enter}');
    const button = getByRole('button', { name: 'Continue' });
    await waitFor(() => {
      expect(button).toHaveAttribute('data-pending', 'true');
    });
    // A pending button is no longer a submit button; the browser still submits on Enter.
    await user.type(getByLabelText('Password'), '{Enter}');
    act(() => {
      (getByRole('form', { name: 'Sign in' }) as HTMLFormElement).requestSubmit();
    });
    expect(onSubmit).toHaveBeenCalledOnce();
    act(() => {
      finish();
    });
    await waitFor(() => {
      expect(button).not.toHaveAttribute('data-pending');
    });
    await user.type(getByLabelText('Password'), '{Enter}');
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(2);
    });
  });

  it("puts the server's errors on their fields and its message above, with the Ref", async () => {
    const { getByRole, getByLabelText, findByRole, user } = renderUi(
      <SignIn
        onSubmit={vi.fn()}
        serverError={{
          message: "Those details don't match an account.",
          requestId: 'req_7f3a',
          fieldErrors: { password: 'Wrong password' },
        }}
      />,
    );
    await user.type(getByRole('textbox', { name: 'Email' }), 'asha@glow.in');
    await user.type(getByLabelText('Password'), 'secret');
    await user.click(getByRole('button', { name: 'Continue' }));
    const alert = await findByRole('alert');
    expect(alert).toHaveTextContent("Those details don't match an account.");
    expect(alert).toHaveTextContent('Ref: req_7f3a');
    expect(getByLabelText('Password')).toHaveAccessibleDescription(/Wrong password/);
    expect(getByLabelText('Password')).toHaveFocus();
  });

  it('clears the server message on the next submit', async () => {
    const onSubmit = vi.fn();
    let form: ZodForm<typeof signIn> | undefined;
    const { getByRole, getByLabelText, queryByRole, findByRole, user } = renderUi(
      <SignIn
        onSubmit={onSubmit}
        onForm={(value) => {
          form = value;
        }}
      />,
    );
    act(() => {
      if (form) applyServerErrors(form, { message: 'Too many tries. Wait a minute.' });
    });
    expect(await findByRole('alert')).toHaveTextContent('Too many tries. Wait a minute.');
    expect(queryByRole('alert')).not.toHaveTextContent('Ref:');
    await user.type(getByRole('textbox', { name: 'Email' }), 'asha@glow.in');
    await user.type(getByLabelText('Password'), 'secret');
    await user.click(getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledOnce();
    });
    expect(queryByRole('alert')).toBeNull();
  });
});

const range = strictObject({ from: string(), to: string() }).refine(
  ({ from, to }) => from <= to,
  'The dates do not fit.',
);

function Range({ onSubmit, start }: { onSubmit: () => void; start: Record<string, string> }) {
  const form = useZodForm(range, { defaultValues: start });
  return (
    <Form form={form} onSubmit={onSubmit}>
      <ErrorSummary />
      <FormError />
      <TextFormField control={form.control} name="from" label="From" />
      <TextFormField control={form.control} name="to" label="To" />
      <SubmitButton>Save</SubmitButton>
    </Form>
  );
}

describe('a rule of the whole form', () => {
  it('is said above the fields when it stops a submit, and goes with a right one', async () => {
    const onSubmit = vi.fn();
    const { getByRole, getByLabelText, queryByRole, user } = renderUi(
      <Range onSubmit={onSubmit} start={{ from: '2', to: '1' }} />,
    );
    await user.click(getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(getByRole('alert')).toHaveTextContent('The dates do not fit.');
    await user.clear(getByLabelText('To'));
    await user.type(getByLabelText('To'), '3');
    await user.click(getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(queryByRole('alert')).toBeNull();
  });

  it('is said for a value the schema does not know too', async () => {
    const onSubmit = vi.fn();
    const { getByRole, user } = renderUi(
      <Range onSubmit={onSubmit} start={{ from: '1', to: '2', old: '3' }} />,
    );
    await user.click(getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(getByRole('alert')).toHaveTextContent('old');
  });
});

describe('a message that is out of view (DS-6.11)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute('data-motion');
  });

  /** Sends the form, which the server refuses, and gives what was scrolled to, call by call. */
  async function refused(serverError: ServerFormError) {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const ui = renderUi(<SignIn onSubmit={vi.fn()} serverError={serverError} />);
    await ui.user.type(ui.getByRole('textbox', { name: 'Email' }), 'asha@glow.in');
    await ui.user.type(ui.getByLabelText('Password'), 'secret');
    expect(scroll).not.toHaveBeenCalled();
    await ui.user.click(ui.getByRole('button', { name: 'Continue' }));
    expect(await ui.findByRole('alert')).toHaveTextContent(serverError.message);
    return { ...ui, scroll };
  }

  it("scrolls just enough to show the server's message, again on the next submit, and not while the person types", async () => {
    const { scroll, user, getByRole, getByLabelText } = await refused({
      message: 'Too many tries.',
    });
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest', behavior: 'smooth' });
    expect(scroll.mock.contexts.at(-1)).toContainElement(getByRole('alert'));

    scroll.mockClear();
    await user.type(getByLabelText('Password'), '2');
    expect(getByRole('alert')).toHaveTextContent('Too many tries.');
    expect(scroll).not.toHaveBeenCalled();

    await user.click(getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(scroll).toHaveBeenCalled();
    });
  });

  it('goes there at once for someone who asked for less motion', async () => {
    document.documentElement.dataset.motion = 'reduce';
    const { scroll } = await refused({ message: 'Too many tries.' });
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest', behavior: 'auto' });
  });

  it('stays at the wrong field that has the focus', async () => {
    const { scroll, getByLabelText } = await refused({
      message: 'Those details are wrong.',
      fieldErrors: { password: 'Wrong password' },
    });
    expect(getByLabelText('Password')).toHaveFocus();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('shows the message when the server names a field that the form does not have', async () => {
    const { scroll } = await refused({
      message: 'The name is taken.',
      fieldErrors: { name: 'Choose another.' },
    });
    expect(scroll).toHaveBeenCalled();
  });

  it('shows a rule of the whole form on each submit that it stops, and not while the person types', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { getByRole, getByLabelText, user } = renderUi(
      <Range onSubmit={vi.fn()} start={{ from: '2', to: '1' }} />,
    );
    await user.click(getByRole('button', { name: 'Save' }));
    expect(getByRole('alert')).toHaveTextContent('The dates do not fit.');
    expect(scroll).toHaveBeenCalledOnce();
    await user.type(getByLabelText('To'), '0');
    expect(scroll).toHaveBeenCalledOnce();
    await user.click(getByRole('button', { name: 'Save' }));
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});

describe('CodeFormField', () => {
  const codeSchema = object({ code: string().regex(/^\d{6}$/, 'Enter the 6-digit code') });

  function Code({ onSubmit, auto }: { onSubmit: (code: string) => void; auto: boolean }) {
    const form = useZodForm(codeSchema, { defaultValues: { code: '' } });
    return (
      <Form
        form={form}
        onSubmit={(values) => {
          onSubmit(values.code);
        }}
      >
        <CodeFormField control={form.control} name="code" label="Code" submitOnComplete={auto} />
        <SubmitButton>Verify</SubmitButton>
      </Form>
    );
  }

  it('sends the form by itself when the code is complete', async () => {
    const onSubmit = vi.fn();
    const { getByRole, user } = renderUi(<Code onSubmit={onSubmit} auto />);
    await user.click(getByRole('textbox', { name: 'Code' }));
    await user.paste('123 456');
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith('123456');
    });
  });

  it('sends a code once, though it is completed again while the first submit runs', async () => {
    let finish = () => {};
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const form = { current: null as HTMLFormElement | null };
    function Slow() {
      const control = useZodForm(codeSchema, { defaultValues: { code: '' } });
      return (
        <Form form={control} onSubmit={onSubmit}>
          <CodeFormField control={control.control} name="code" label="Code" submitOnComplete />
          <SubmitButton>Verify</SubmitButton>
        </Form>
      );
    }
    const { getByRole, user } = renderUi(<Slow />);
    const input = getByRole('textbox', { name: 'Code' });
    form.current = input.closest('form');
    await user.click(input);
    await user.paste('123456');
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledOnce();
    });
    await user.clear(input);
    await user.paste('123456');
    act(() => {
      form.current?.requestSubmit();
    });
    expect(onSubmit).toHaveBeenCalledOnce();
    act(() => {
      finish();
    });
  });

  it('waits for the button without submitOnComplete', async () => {
    const onSubmit = vi.fn();
    const { getByRole, user } = renderUi(<Code onSubmit={onSubmit} auto={false} />);
    await user.click(getByRole('textbox', { name: 'Code' }));
    await user.paste('123456');
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(getByRole('button', { name: 'Verify' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith('123456');
    });
  });
});

describe('types', () => {
  it('does not compile with a name the form does not have', () => {
    function Wrong() {
      const form = useZodForm(signIn);
      // @ts-expect-error -- `mail` is not a field of the schema.
      return <TextFormField control={form.control} name="mail" label="Email" />;
    }
    expect(Wrong).toBeTypeOf('function');
  });
});
