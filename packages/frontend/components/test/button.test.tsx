import { CloseIcon } from '@beautinique/frontend-icons';
import { renderUi } from '@beautinique/frontend-test-utils';
import { describe, expect, it, vi } from 'vitest';

import { Button, IconButton, TOUCH_TARGET, buttonStyles } from '../src/button.tsx';

describe('Button', () => {
  it('is a button that calls onPress', async () => {
    const onPress = vi.fn();
    const { getByRole, user } = renderUi(<Button onPress={onPress}>Save</Button>);
    await user.click(getByRole('button', { name: 'Save' }));
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('has six looks and three heights (DS-6.2, D-498)', () => {
    for (const variant of [
      'gradient',
      'primary',
      'secondary',
      'outline',
      'ghost',
      'destructive',
    ] as const) {
      expect(buttonStyles({ variant })).toMatch(/\S/);
    }
    expect(buttonStyles({ size: 'sm' })).toContain('h-9');
    expect(buttonStyles({ size: 'md' })).toContain('h-11');
    expect(buttonStyles({ size: 'lg' })).toContain('h-12');
    expect(buttonStyles({ variant: 'destructive' })).toContain('bg-error');
  });

  it('gives the gradient look its glow, its light edge and the sheen (DS-2.11)', () => {
    const classes = buttonStyles({ variant: 'gradient' });
    expect(classes).toContain('bg-brand-gradient');
    expect(classes).toContain('shadow-brand/40');
    expect(classes).toContain('inset-shadow-highlight');
    // The sheen has a box of its own, so nothing cuts a small button's press area (QA S3-03).
    expect(classes).not.toContain('overflow-hidden');
    const { container } = renderUi(
      <>
        <Button variant="gradient">Shop now</Button>
        <Button>Save</Button>
      </>,
    );
    const sheens = container.querySelectorAll('[data-sheen]');
    expect(sheens).toHaveLength(1);
    expect(sheens[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(sheens[0]?.className).toContain('overflow-hidden');
    expect(sheens[0]?.firstElementChild?.className).toContain('bg-sheen');
  });

  it('presses a small button over 44 × 44 px, though it is drawn 36 px high (DS-8.5, QA S3-03)', () => {
    expect(buttonStyles({ size: 'sm' })).toContain(TOUCH_TARGET);
    expect(buttonStyles({ size: 'sm', variant: 'gradient' })).toContain(TOUCH_TARGET);
    expect(buttonStyles({ size: 'md' })).not.toContain(TOUCH_TARGET);
  });

  it('puts its icons around the label, out of its name', () => {
    const { getByRole } = renderUi(
      <Button
        variant="gradient"
        startIcon={<CloseIcon size={20} />}
        endIcon={<CloseIcon size={20} />}
      >
        Next
      </Button>,
    );
    const button = getByRole('button', { name: 'Next' });
    const icons = button.querySelectorAll('svg[aria-hidden="true"]');
    expect(icons).toHaveLength(2);
    expect(icons[1]?.parentElement).toHaveClass('group-data-hovered/button:translate-x-0.5');
  });

  it('merges an outside class: the outside one wins a conflict, the rest stay (CR-31)', () => {
    const { getByRole } = renderUi(<Button className="h-14 mt-4">Go</Button>);
    const button = getByRole('button', { name: 'Go' });
    expect(button).toHaveClass('h-14', 'mt-4', 'bg-brand', 'rounded-md');
    expect(button).not.toHaveClass('h-11');
  });

  it('takes a class function too, with the render state', () => {
    const { getByRole } = renderUi(
      <Button isDisabled className={({ isDisabled }) => (isDisabled ? 'opacity-40' : '')}>
        Go
      </Button>,
    );
    expect(getByRole('button', { name: 'Go' })).toHaveClass('opacity-40');
  });

  it('shows the focus ring for the keyboard only, never without its own style (CR-32)', async () => {
    const { getByRole, user } = renderUi(<Button>Go</Button>);
    const button = getByRole('button', { name: 'Go' });
    expect(button).toHaveClass('outline-none', 'data-focus-visible:focus-ring');
    await user.tab();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('data-focus-visible', 'true');
  });

  it('keeps its label and width while pending, and takes no second press (DS-6.2)', async () => {
    const onPress = vi.fn();
    const { getByRole, user } = renderUi(
      <Button isPending onPress={onPress}>
        Sign in
      </Button>,
    );
    const button = getByRole('button', { name: 'Sign in' });
    expect(button).toHaveAttribute('data-pending', 'true');
    expect(button).toHaveTextContent('Sign in');
    expect(button.querySelector('.animate-spin')).not.toBeNull();
    await user.click(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('passes the other props on, such as type and aria attributes', () => {
    const { getByRole } = renderUi(
      <Button type="submit" aria-describedby="hint" id="save">
        Save
      </Button>,
    );
    const button = getByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toHaveAttribute('id', 'save');
    expect(button).toHaveAttribute('aria-describedby', 'hint');
  });
});

describe('IconButton', () => {
  it('is named by its label (AC-FRONTEND-KIT-5)', async () => {
    const onPress = vi.fn();
    const { getByRole, user } = renderUi(
      <IconButton label="Close" icon={<CloseIcon />} onPress={onPress} />,
    );
    const button = getByRole('button', { name: 'Close' });
    expect(button).toHaveClass('size-11', 'rounded-full');
    await user.click(button);
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('does not compile without a label (AC-FRONTEND-KIT-5)', () => {
    // @ts-expect-error -- an icon alone says nothing; the label is required.
    const element = <IconButton icon={<CloseIcon />} />;
    // @ts-expect-error -- aria-label is not the way in; `label` is.
    const other = <IconButton aria-label="Close" icon={<CloseIcon />} />;
    expect(element.props).toBeDefined();
    expect(other.props).toBeDefined();
  });

  it('shows a spinner while pending and keeps its name', () => {
    const { getByRole } = renderUi(<IconButton label="Refresh" icon={<CloseIcon />} isPending />);
    const button = getByRole('button', { name: 'Refresh' });
    expect(button.querySelector('.animate-spin')).not.toBeNull();
    expect(button.querySelector('svg')).toBeNull();
  });

  it('comes in three square sizes', () => {
    const { getByRole } = renderUi(
      <>
        <IconButton label="Small" icon={<CloseIcon />} size="sm" />
        <IconButton label="Large" icon={<CloseIcon />} size="lg" variant="primary" />
      </>,
    );
    expect(getByRole('button', { name: 'Small' })).toHaveClass('size-9');
    expect(getByRole('button', { name: 'Large' })).toHaveClass('size-12', 'bg-brand');
  });
});
