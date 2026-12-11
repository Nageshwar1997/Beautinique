import { fireEvent } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Checkbox, Radio, RadioGroup } from '../src/choice.tsx';
import { renderWithUi } from './render.tsx';

describe('Checkbox', () => {
  it('ticks from its label, fills with the brand and can say "some of them"', async () => {
    const onChange = vi.fn();
    const { getByRole, getByText, user, rerender } = renderWithUi(
      <Checkbox onChange={onChange} description="We send one email a month">
        Send me offers
      </Checkbox>,
    );
    const box = getByRole('checkbox', { name: 'Send me offers' });
    expect(box).toHaveAccessibleDescription('We send one email a month');
    await user.click(getByText('Send me offers'));
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(box).toBeChecked();
    expect(box.closest('label')?.querySelector('[aria-hidden="true"]')).toHaveClass('bg-brand');

    rerender(<Checkbox isIndeterminate>Select all</Checkbox>);
    expect(getByRole('checkbox', { name: 'Select all' })).toHaveProperty('indeterminate', true);
  });

  it('opens a link in its label without ticking the box', async () => {
    const onChange = vi.fn();
    const { getByRole, user } = renderWithUi(
      <Checkbox onChange={onChange}>
        I accept the{' '}
        <a
          href="#terms"
          onClick={(event) => {
            event.preventDefault();
          }}
        >
          terms
        </a>
      </Checkbox>,
    );
    await user.click(getByRole('link', { name: 'terms' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(getByRole('link', { name: 'terms' }), { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows the error under the box and marks it invalid', () => {
    const { getByRole, getByText } = renderWithUi(
      <Checkbox errorMessage="Accept the terms to go on">I accept the terms</Checkbox>,
    );
    const box = getByRole('checkbox');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAccessibleDescription('Accept the terms to go on');
    expect(getByText('Accept the terms to go on').closest('.ps-8')).not.toBeNull();
    expect(box.closest('label')?.querySelector('[aria-hidden="true"]')).toHaveClass('border-error');
  });
});

describe('RadioGroup', () => {
  function Delivery({ look }: { look?: 'list' | 'cards' }) {
    const [speed, setSpeed] = useState('standard');
    return (
      <RadioGroup
        label="Delivery"
        description="Free over ₹999"
        {...(look === undefined ? {} : { look })}
        orientation="horizontal"
        value={speed}
        onChange={setSpeed}
      >
        <Radio value="standard" description="3 to 5 days">
          Standard
        </Radio>
        <Radio value="express" description="Tomorrow">
          Express
        </Radio>
        <Radio value="pickup" isDisabled>
          Pick up
        </Radio>
      </RadioGroup>
    );
  }

  it('is one tab stop whose arrows move and choose, the hint joined to each option', async () => {
    const { getByRole, user } = renderWithUi(<Delivery />);
    expect(getByRole('radiogroup', { name: 'Delivery' })).toHaveAccessibleDescription(
      'Free over ₹999',
    );
    const standard = getByRole('radio', { name: 'Standard' });
    expect(standard).toBeChecked();
    // Its own hint first, then the group's.
    expect(standard).toHaveAccessibleDescription('3 to 5 days Free over ₹999');
    await user.tab();
    expect(standard).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(getByRole('radio', { name: 'Express' })).toBeChecked();
    expect(getByRole('radio', { name: 'Pick up' })).toBeDisabled();
  });

  it('draws the options as cards, the chosen one with the brand edge', async () => {
    const { getByRole, user } = renderWithUi(<Delivery look="cards" />);
    await user.click(getByRole('radio', { name: 'Express' }));
    const card = getByRole('radio', { name: 'Express' }).closest('label')?.parentElement;
    expect(card).toHaveClass('rounded-lg', 'border');
    expect(card).toHaveAttribute('data-selected', 'true');
    expect(card?.parentElement).toHaveClass('grid');
  });

  it('shows the error and marks the group invalid', () => {
    const { getByRole } = renderWithUi(
      <RadioGroup label="Size" errorMessage="Choose a size">
        <Radio value="s">Small</Radio>
      </RadioGroup>,
    );
    const group = getByRole('radiogroup', { name: 'Size' });
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(group).toHaveAccessibleDescription('Choose a size');
  });
});
