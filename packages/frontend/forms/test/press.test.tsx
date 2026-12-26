import { renderUi } from '@beautinique/frontend-test-utils';
import { act, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { email, strictObject } from 'zod';

import { Form, SubmitButton, TextFormField, useZodForm } from '../src/index.ts';

// A press takes the focus out of a field before its click is there. The error line that the check
// would draw in between moves the pressed button away, and the browser drops the click.

const WRONG = 'Enter an email address';
const schema = strictObject({ email: email(WRONG) });

function Newsletter({ onSubmit = vi.fn() }: { onSubmit?: () => void }) {
  const form = useZodForm(schema, { defaultValues: { email: '' } });
  return (
    <Form form={form} onSubmit={onSubmit}>
      <TextFormField control={form.control} name="email" label="Email" />
      <SubmitButton>Join</SubmitButton>
    </Form>
  );
}

/** Long enough for a check that does not wait. */
const aMoment = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

describe('a press on a button, from a field that is wrong', () => {
  it('has its click before the error is drawn, with a mouse', async () => {
    const { getByRole, queryByText, findByText, user } = renderUi(<Newsletter />);
    const input = getByRole('textbox', { name: 'Email' });
    await user.type(input, 'asha');
    await user.pointer({ keys: '[MouseLeft>]', target: getByRole('button', { name: 'Join' }) });
    await aMoment();
    expect(input).not.toHaveFocus();
    expect(queryByText(WRONG)).toBeNull();
    await user.pointer('[/MouseLeft]');
    expect(await findByText(WRONG)).toBeInTheDocument();
    expect(input).toHaveFocus();
  });

  it('has its click before the error is drawn, with a finger', async () => {
    const { getByRole, queryByText, findByText, user } = renderUi(<Newsletter />);
    const input = getByRole('textbox', { name: 'Email' });
    const button = getByRole('button', { name: 'Join' });
    await user.type(input, 'asha');
    // A phone's order: the finger is up before the mouse events that take the focus and click.
    fireEvent.pointerDown(button, { pointerType: 'touch' });
    fireEvent.pointerUp(button, { pointerType: 'touch' });
    await aMoment();
    fireEvent.mouseDown(button);
    act(() => {
      input.blur();
    });
    await act(() => Promise.resolve());
    expect(queryByText(WRONG)).toBeNull();
    fireEvent.mouseUp(button);
    fireEvent.click(button);
    expect(await findByText(WRONG)).toBeInTheDocument();
  });
});

describe('a press whose end the page never hears', () => {
  it('does not hold the check of a person who goes on with the keyboard', async () => {
    const { getByRole, findByText, user } = renderUi(<Newsletter />);
    const input = getByRole('textbox', { name: 'Email' });
    act(() => {
      input.focus();
    });
    fireEvent.pointerDown(input);
    fireEvent.mouseDown(input);
    await user.keyboard('asha');
    await user.tab();
    expect(await findByText(WRONG)).toBeInTheDocument();
  });

  it('is not begun by the right button: its menu takes the release', async () => {
    const onSubmit = vi.fn();
    const { getByRole, user } = renderUi(<Newsletter onSubmit={onSubmit} />);
    const input = getByRole('textbox', { name: 'Email' });
    act(() => {
      input.focus();
    });
    fireEvent.pointerDown(input, { button: 2 });
    fireEvent.mouseDown(input, { button: 2 });
    fireEvent.contextMenu(input);
    await user.paste('asha@glow.in');
    fireEvent.submit(getByRole('button', { name: 'Join' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledOnce();
    });
  });
});
