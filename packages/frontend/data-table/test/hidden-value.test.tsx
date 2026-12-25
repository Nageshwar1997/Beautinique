import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';
import { waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { HiddenValue, REVEAL_NOTE_MIN } from '../src/hidden-value.tsx';
import { renderWithUi } from './render.tsx';

const REASONS = ['A customer asked for help', 'An order to deliver'];

describe('HiddenValue (DS-10.5)', () => {
  it('shows the masked form, and the value only after a reason and a few words', async () => {
    const onReveal = vi.fn(() => Promise.resolve('98200 12345'));
    const { getByRole, getByText, queryByText, findByText, findByRole, user } = renderWithUi(
      <HiddenValue label="Phone" masked="98••• •••45" reasons={REASONS} onReveal={onReveal} />,
    );
    expect(getByText('98••• •••45')).toBeInTheDocument();
    await user.click(getByRole('button', { name: 'Show details: Phone' }));
    const show = getByRole('button', { name: 'Show' });

    await user.click(show);
    expect(getByText('Choose a reason.')).toBeInTheDocument();
    expect(getByText(`Write ${String(REVEAL_NOTE_MIN)} characters or more.`)).toBeInTheDocument();
    expect(onReveal).not.toHaveBeenCalled();

    await user.click(getByRole('button', { name: /Reason/ }));
    await user.click(getByRole('option', { name: 'A customer asked for help' }));
    await user.type(
      await findByRole('textbox', { name: 'In a few words' }),
      '  Ticket 4411, the courier  ',
    );
    await user.click(show);
    expect(onReveal).toHaveBeenCalledWith({
      reason: 'A customer asked for help',
      note: 'Ticket 4411, the courier',
    });
    expect(await findByText('98200 12345')).toBeInTheDocument();
    expect(queryByText('98••• •••45')).toBeNull();
    // The button that opened the dialog went with the mask (DS-8.4).
    await waitFor(() => {
      expect(getByText('98200 12345')).toHaveFocus();
    });
  });

  it('keeps the dialog open with the message when the value does not come', async () => {
    const onReveal = vi.fn(() => Promise.reject(new Error('You may not see this.')));
    const { getByRole, findByText, findByRole, user } = renderWithUi(
      <HiddenValue label="Phone" masked="98••• •••45" reasons={REASONS} onReveal={onReveal} />,
    );
    await user.click(getByRole('button', { name: 'Show details: Phone' }));
    await user.click(getByRole('button', { name: /Reason/ }));
    await user.click(getByRole('option', { name: 'An order to deliver' }));
    await user.type(await findByRole('textbox', { name: 'In a few words' }), 'Order 1234 is late');
    await user.click(getByRole('button', { name: 'Show' }));
    expect(await findByText('You may not see this.')).toBeInTheDocument();
    expect(getByRole('dialog')).toBeInTheDocument();
  });

  it('stays while the value is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const { getByRole, findByRole, user } = renderWithUi(
      <HiddenValue label="Phone" masked="98••• •••45" reasons={REASONS} onReveal={held.reply} />,
    );
    await user.click(getByRole('button', { name: 'Show details: Phone' }));
    await user.click(getByRole('button', { name: /Reason/ }));
    await user.click(getByRole('option', { name: 'An order to deliver' }));
    await user.type(await findByRole('textbox', { name: 'In a few words' }), 'Order 1234 is late');
    const error = new Error('You may not see this.');
    await expectDialogHeld({ user, name: 'Show phone', send: 'Show', held, error });
  });
});
