import { renderUi } from '@beautinique/frontend-test-utils';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CodeInput, PasswordField, TextField } from '../src/field.tsx';

describe('TextField', () => {
  it('joins the label to the input', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderUi(
      <TextField label="Email" type="email" onChange={onChange} />,
    );
    const input = getByRole('textbox', { name: 'Email' });
    await user.type(input, 'a@b.in');
    expect(onChange).toHaveBeenLastCalledWith('a@b.in');
  });

  it('describes the input with the hint and the error, and marks it invalid', () => {
    const { getByRole, getByText } = renderUi(
      <TextField label="Email" description="Your work email" errorMessage="Enter an email" />,
    );
    const input = getByRole('textbox', { name: 'Email' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(describedBy).toContain(getByText('Your work email').id);
    expect(describedBy).toContain(getByText('Enter an email').closest('[id]')?.id);
  });

  it('keeps an aria-describedby from outside next to its own (CR-31)', () => {
    const { getByRole, getByText } = renderUi(
      <>
        <p id="outside">Shown on the invoice</p>
        <TextField label="Name" description="As on your PAN" aria-describedby="outside" />
      </>,
    );
    const describedBy = getByRole('textbox', { name: 'Name' }).getAttribute('aria-describedby');
    expect(describedBy?.split(' ')).toEqual(
      expect.arrayContaining(['outside', getByText('As on your PAN').id]),
    );
  });

  it('merges classes on the field and the input (CR-31)', () => {
    const { getByRole } = renderUi(
      <TextField label="City" className="col-span-2" inputClassName="h-12 font-mono" />,
    );
    const input = getByRole('textbox', { name: 'City' });
    expect(input).toHaveClass('h-12', 'font-mono', 'rounded-md', 'data-focused:focus-ring');
    expect(input).not.toHaveClass('h-11');
    expect(input.closest('.col-span-2')).toHaveClass('flex', 'flex-col');
  });

  it('gives the input element to inputRef', () => {
    const ref = createRef<HTMLInputElement>();
    const { getByRole } = renderUi(<TextField label="City" inputRef={ref} placeholder="Pune" />);
    expect(ref.current).toBe(getByRole('textbox', { name: 'City' }));
    expect(ref.current).toHaveAttribute('placeholder', 'Pune');
  });
});

describe('PasswordField', () => {
  it('hides the password, and shows it with the button (DS-6.2)', async () => {
    const { getByLabelText, getByRole, user } = renderUi(<PasswordField label="Password" />);
    const input = getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    await user.click(getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    await user.click(getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('asks a password manager to save a new password', () => {
    const { getByLabelText } = renderUi(<PasswordField label="New password" purpose="new" />);
    expect(getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password');
  });

  it('lets a password be pasted', async () => {
    const onChange = vi.fn();
    const { getByLabelText, user } = renderUi(
      <PasswordField label="Password" onChange={onChange} />,
    );
    await user.click(getByLabelText('Password'));
    await user.paste('correct horse');
    expect(onChange).toHaveBeenLastCalledWith('correct horse');
  });

  it('disables the show button with the field', () => {
    const { getByRole } = renderUi(<PasswordField label="Password" isDisabled />);
    expect(getByRole('button', { name: 'Show password' })).toBeDisabled();
  });
});

describe('CodeInput', () => {
  it('asks for a one-time code with the number keyboard', () => {
    const { getByRole } = renderUi(<CodeInput label="Code" />);
    const input = getByRole('textbox', { name: 'Code' });
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAttribute('autocomplete', 'one-time-code');
  });

  it('keeps only the digits, at most six, and calls onComplete once (DS-6.2)', async () => {
    const onChange = vi.fn();
    const onComplete = vi.fn();
    const { getByRole, user } = renderUi(
      <CodeInput label="Code" onChange={onChange} onComplete={onComplete} />,
    );
    const input = getByRole('textbox', { name: 'Code' });
    await user.click(input);
    await user.paste('123-456 78');
    expect(input).toHaveValue('123456');
    expect(onChange).toHaveBeenLastCalledWith('123456');
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('123456');
    await user.type(input, '9');
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('works controlled, with another length', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderUi(
      <CodeInput label="Recovery" length={4} value="12" onChange={onChange} />,
    );
    const input = getByRole('textbox', { name: 'Recovery' });
    expect(input).toHaveValue('12');
    await user.type(input, 'a3');
    expect(onChange).toHaveBeenLastCalledWith('123');
    expect(input).toHaveValue('12');
  });
});
