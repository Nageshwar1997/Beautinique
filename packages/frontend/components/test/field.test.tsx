import { renderUi } from '@beautinique/frontend-test-utils';
import { fireEvent } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CodeInput, Field, PasswordField, TextArea, TextField } from '../src/field.tsx';
import { renderWithUi } from './render.tsx';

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
      <TextField label="City" className="col-span-2" inputClassName="h-10 font-mono" />,
    );
    const input = getByRole('textbox', { name: 'City' });
    expect(input).toHaveClass('h-10', 'font-mono', 'bg-transparent', 'outline-none');
    expect(input).not.toHaveClass('h-full');
    expect(input.closest('.col-span-2')).toHaveClass('flex', 'flex-col');
  });

  it('gives the input element to inputRef', () => {
    const ref = createRef<HTMLInputElement>();
    const { getByRole } = renderUi(<TextField label="City" inputRef={ref} placeholder="Pune" />);
    expect(ref.current).toBe(getByRole('textbox', { name: 'City' }));
    expect(ref.current).toHaveAttribute('placeholder', 'Pune');
  });
});

describe('TextArea', () => {
  it('takes a few lines, counts the characters used and stops at the most (DS-6.2)', async () => {
    const onChange = vi.fn();
    const ref = createRef<HTMLTextAreaElement>();
    const { getByRole, getByText, user } = renderUi(
      <TextArea
        label="Why you are reading"
        maxLength={12}
        rows={4}
        onChange={onChange}
        textAreaRef={ref}
      />,
    );
    const box = getByRole('textbox', { name: 'Why you are reading' });
    expect(box.tagName).toBe('TEXTAREA');
    expect(ref.current).toBe(box);
    expect(box).toHaveAttribute('rows', '4');
    expect(box).toHaveAttribute('maxlength', '12');
    expect(getByText('0 / 12')).toBeInTheDocument();
    await user.type(box, 'An alert at 3 am');
    expect(onChange).toHaveBeenLastCalledWith('An alert at ');
    expect(getByText('12 / 12')).toBeInTheDocument();
  });

  it('counts a controlled value and shows the error', () => {
    const { getByRole, getByText } = renderUi(
      <TextArea
        label="Reason"
        maxLength={500}
        value="Too short"
        errorMessage="Write 10 characters or more."
      />,
    );
    expect(getByText('9 / 500')).toBeInTheDocument();
    expect(getByRole('textbox', { name: 'Reason' })).toHaveAttribute('aria-invalid', 'true');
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

  it('draws a box for each digit in two halves, the next one under the caret', async () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const { getByRole, container, user } = renderUi(
      <CodeInput label="Code" defaultValue="1a2" onFocus={onFocus} onBlur={onBlur} />,
    );
    const boxes = [...container.querySelectorAll('[data-code-box]')];
    expect(boxes).toHaveLength(6);
    expect(boxes.map((item) => item.textContent)).toEqual(['1', '2', '', '', '', '']);
    expect(container.querySelectorAll('[data-code-split]')).toHaveLength(1);
    expect(container.querySelector('[data-active]')).toBeNull();

    const input = getByRole('textbox', { name: 'Code' });
    await user.click(input);
    expect(onFocus).toHaveBeenCalledOnce();
    expect(boxes[2]).toHaveAttribute('data-active');
    await user.keyboard('3');
    expect(boxes[2]).toHaveTextContent('3');
    expect(boxes[3]).toHaveAttribute('data-active');

    (input as HTMLInputElement).setSelectionRange(0, 2);
    fireEvent.select(input);
    expect(boxes.filter((item) => item.hasAttribute('data-selected'))).toEqual(boxes.slice(0, 2));
    expect(container.querySelector('[data-active]')).toBeNull();

    await user.tab();
    expect(onBlur).toHaveBeenCalledOnce();
    expect(container.querySelector('[data-active]')).toBeNull();
  });

  it('keeps the caret with the digits when a letter is typed', async () => {
    const { getByRole, container, user } = renderUi(<CodeInput label="Code" />);
    const input = getByRole('textbox', { name: 'Code' }) as HTMLInputElement;
    const boxes = [...container.querySelectorAll('[data-code-box]')];
    const active = () => boxes.findIndex((item) => item.hasAttribute('data-active'));
    await user.click(input);
    for (const letter of 'abc') {
      await user.keyboard(letter);
      expect(active()).toBe(0);
    }
    await user.keyboard('1');
    expect(boxes[0]).toHaveTextContent('1');
    expect(active()).toBe(1);

    // Between two digits too: a dropped letter moves neither the drawn caret nor the real one.
    await user.keyboard('23');
    input.setSelectionRange(1, 1);
    fireEvent.select(input);
    await user.keyboard('x');
    expect(input).toHaveValue('123');
    expect(input.selectionStart).toBe(1);
    expect(active()).toBe(1);
    await user.keyboard('9');
    expect(input).toHaveValue('1923');
    expect(active()).toBe(2);
  });

  it('keeps four digits in one row, and marks every box of a wrong code', () => {
    const { container } = renderUi(<CodeInput label="Code" length={4} errorMessage="Wrong code" />);
    expect(container.querySelectorAll('[data-code-box]')).toHaveLength(4);
    expect(container.querySelector('[data-code-split]')).toBeNull();
    for (const item of container.querySelectorAll('[data-code-box]')) {
      expect(item).toHaveClass('border-error');
    }
  });
});

describe('Field', () => {
  it('labels a control of its own and describes it with the hint and the error', async () => {
    const { getByRole, getByText, user } = renderWithUi(
      <Field
        label="Shade strength"
        description="1 is the lightest."
        errorMessage="Pick a strength."
        isRequired
      >
        {(control) => <input type="range" min={1} max={5} {...control} />}
      </Field>,
    );
    const slider = getByRole('slider', { name: 'Shade strength' });
    expect(slider).toHaveAccessibleDescription('1 is the lightest. Pick a strength.');
    expect(slider).toBeInvalid();
    expect(slider).toBeRequired();
    // The label is a real one: a press on it reaches the control.
    await user.click(getByText('Shade strength'));
    expect(slider).toHaveFocus();
  });

  it('keeps the control plain without a hint or an error, and takes a given id', () => {
    const { getByRole } = renderWithUi(
      <Field label="Rating" id="rating">
        {(control) => <div role="slider" aria-valuenow={3} tabIndex={0} {...control} />}
      </Field>,
    );
    const slider = getByRole('slider', { name: 'Rating' });
    expect(slider).toHaveAttribute('id', 'rating');
    expect(slider).not.toHaveAttribute('aria-describedby');
    expect(slider).not.toHaveAttribute('aria-invalid');
    expect(slider).not.toHaveAttribute('aria-required');
  });
});
