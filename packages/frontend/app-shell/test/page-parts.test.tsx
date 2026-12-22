import { UiProvider } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { Card, Choices } from '../src/index.ts';

const ui = (node: ReactNode) => renderUi(<UiProvider motion="staff">{node}</UiProvider>);

describe('Card', () => {
  it('is a region named by its heading, with what stands next to it', () => {
    ui(
      <>
        <Card title="Hub" index={0} headingLevel={2} aside={<span>Live</span>} className="extra">
          The hub.
        </Card>
        <Card id="staff" title="Staff" index={1}>
          The staff.
        </Card>
      </>,
    );
    const hub = screen.getByRole('region', { name: 'Hub' });
    expect(hub).toHaveTextContent('HubLiveThe hub.');
    expect(hub).toHaveClass('extra', 'rounded-xl');
    expect(within(hub).getByRole('heading', { level: 2, name: 'Hub' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Staff' })).toHaveAttribute('id', 'staff');
    expect(screen.getByRole('region', { name: 'Staff' })).toBeInTheDocument();
  });
});

describe('Choices', () => {
  const items = [
    { id: 'look', label: 'Needs a look', href: '/?show=look', active: false, count: 12 },
    { id: 'all', label: 'All', href: '/', active: true, count: 0 },
  ];

  it('is links, the one shown marked, with a badge for a count above 0', () => {
    const { rerender } = ui(<Choices label="Show" items={items} countLabel="pincodes" />);
    const nav = within(screen.getByRole('navigation', { name: 'Show' }));
    expect(nav.getByRole('link', { name: 'Needs a look 12 pincodes' })).toHaveAttribute(
      'href',
      '/?show=look',
    );
    expect(nav.getByRole('link', { name: 'Needs a look 12 pincodes' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(nav.getByRole('link', { name: 'All' })).toHaveAttribute('aria-current', 'page');
    // No count, no space after the label.
    expect(nav.getByRole('link', { name: 'All' }).textContent).toBe('All');
    rerender(
      <UiProvider motion="staff">
        <Choices label="Show" items={items} />
      </UiProvider>,
    );
    expect(nav.getByRole('link', { name: 'Needs a look 12 unread' })).toBeInTheDocument();
  });
});
