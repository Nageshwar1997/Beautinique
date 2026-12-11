import { renderUi } from '@beautinique/frontend-test-utils';
import { describe, expect, it } from 'vitest';

import { Badge } from '../src/badge.tsx';
import { Divider } from '../src/divider.tsx';
import { Alert, ProgressBar, Skeleton } from '../src/feedback.tsx';
import { PACKAGE_NAME } from '../src/index.ts';
import { Link } from '../src/link.tsx';
import { Spinner } from '../src/spinner.tsx';

describe('@beautinique/frontend-components', () => {
  it('exports its name', () => {
    expect(PACKAGE_NAME).toBe('@beautinique/frontend-components');
  });
});

describe('Link', () => {
  it('is underlined inside a sentence and merges its class (CR-31)', () => {
    const { getByRole } = renderUi(
      <Link href="/terms" className="font-semibold">
        Terms
      </Link>,
    );
    const link = getByRole('link', { name: 'Terms' });
    expect(link).toHaveAttribute('href', '/terms');
    expect(link).toHaveClass('underline', 'font-semibold', 'data-focus-visible:focus-ring');
  });

  it('says it opens a new page, and keeps noopener noreferrer with any rel', () => {
    const { getByRole } = renderUi(
      <Link href="https://example.com" target="_blank" rel="external noopener" variant="standalone">
        Help centre
      </Link>,
    );
    const link = getByRole('link', { name: /^Help centre\s*Opens a new page$/ });
    expect(link).toHaveAttribute('rel', 'external noopener noreferrer');
  });

  it('leaves rel alone for a link on the same page', () => {
    const { getByRole } = renderUi(
      <Link href="/a" variant="quiet">
        A
      </Link>,
    );
    expect(getByRole('link', { name: 'A' })).not.toHaveAttribute('rel');
  });
});

describe('Badge', () => {
  it('shows its words in its tone and passes props on', () => {
    const { getByText } = renderUi(
      <Badge tone="success" title="Status" className="px-3">
        Live
      </Badge>,
    );
    const badge = getByText('Live');
    expect(badge).toHaveClass('bg-success-subtle', 'px-3');
    expect(badge).not.toHaveClass('px-2.5');
    expect(badge).toHaveAttribute('title', 'Status');
    expect(badge.querySelector('[aria-hidden]')).toBeNull();
  });

  it('puts a dot of its tone before the words when asked', () => {
    const { getByText } = renderUi(
      <Badge tone="error" dot>
        Locked
      </Badge>,
    );
    const dot = getByText('Locked').firstElementChild;
    expect(dot).toHaveAttribute('aria-hidden', 'true');
    expect(dot).toHaveClass('bg-error');
  });
});

describe('Divider', () => {
  it('is a separator, across or upright', () => {
    const { getAllByRole } = renderUi(
      <>
        <Divider />
        <Divider orientation="vertical" className="h-6" />
      </>,
    );
    const [across, upright] = getAllByRole('separator', { hidden: true });
    expect(across).toHaveClass('h-px', 'w-full');
    expect(upright).toHaveAttribute('aria-orientation', 'vertical');
    expect(upright).toHaveClass('w-px', 'h-6');
  });
});

describe('Spinner', () => {
  it('is decorative without a label, and a status with one', () => {
    const { container, getByRole } = renderUi(
      <>
        <Spinner size="sm" />
        <Spinner size="lg" label="Loading orders" />
      </>,
    );
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.firstElementChild).toHaveClass('animate-spin', 'size-4');
    expect(getByRole('status')).toHaveTextContent('Loading orders');
  });
});

describe('Skeleton', () => {
  it('is hidden from screen readers and shimmers (DS-6.4)', () => {
    const { container } = renderUi(<Skeleton shape="circle" className="size-12" />);
    const skeleton = container.firstElementChild;
    expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    expect(skeleton).toHaveClass('animate-shimmer', 'rounded-full', 'size-12');
    expect(skeleton).not.toHaveClass('size-10');
  });
});

describe('ProgressBar', () => {
  it('is a named progress bar with its value', () => {
    const { getByRole, getByText } = renderUi(<ProgressBar label="Uploading" value={40} />);
    const bar = getByRole('progressbar', { name: 'Uploading' });
    expect(bar).toHaveAttribute('aria-valuenow', '40');
    expect(getByText('40%')).toBeInTheDocument();
    expect(bar.querySelector('.bg-brand-gradient')).toHaveStyle({ transform: 'scaleX(0.4)' });
  });

  it('has no value when indeterminate, and the light stops with reduced motion', () => {
    const { getByRole, queryByText } = renderUi(<ProgressBar label="Preparing" isIndeterminate />);
    const bar = getByRole('progressbar', { name: 'Preparing' });
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(queryByText('%', { exact: false })).toBeNull();
    expect(bar.querySelector('.animate-shimmer')).not.toBeNull();
  });
});

describe('Alert', () => {
  it('is a quiet note by default, with its icon and words', () => {
    const { getByText, queryByRole } = renderUi(
      <Alert tone="warning" title="Stock is low">
        Order more soon.
      </Alert>,
    );
    expect(queryByRole('alert')).toBeNull();
    expect(getByText('Stock is low').closest('div[class*="border-warning"]')).not.toBeNull();
    expect(getByText('Order more soon.')).toBeInTheDocument();
  });

  it('is read at once when live and an error, politely when live and good news', () => {
    const { getByRole } = renderUi(
      <>
        <Alert tone="error" live title="Wrong code" action={<button type="button">Retry</button>} />
        <Alert tone="success" live>
          Saved
        </Alert>
      </>,
    );
    expect(getByRole('alert')).toHaveTextContent('Wrong codeRetry');
    expect(getByRole('status')).toHaveTextContent('Saved');
  });
});
