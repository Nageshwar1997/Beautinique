import { renderUi } from '@beautinique/frontend-test-utils';
import { describe, expect, it } from 'vitest';

import { IconCredits, ICON_SETS } from '../src/credits/index.ts';

describe('IconCredits', () => {
  it('names every set with its author, license and changes (DS-6.15)', () => {
    const { getByRole } = renderUi(<IconCredits />);
    const section = getByRole('region', { name: 'Icons' });
    expect(getByRole('heading', { level: 2, name: 'Icons' })).toBeInTheDocument();
    for (const set of ICON_SETS) {
      expect(getByRole('heading', { level: 3, name: set.name })).toBeInTheDocument();
      expect(getByRole('link', { name: set.author.name })).toHaveAttribute('href', set.author.url);
      expect(getByRole('link', { name: set.license.title })).toHaveAttribute(
        'href',
        set.license.url,
      );
      expect(section).toHaveTextContent(set.changes);
    }
  });

  it('keeps each full license notice behind "License notice" (D-436)', async () => {
    const { getAllByText, container, user } = renderUi(<IconCredits />);
    const toggles = getAllByText('License notice');
    expect(toggles).toHaveLength(ICON_SETS.length);
    const notices = Array.from(container.querySelectorAll('details pre'), (pre) => pre.textContent);
    expect(notices).toEqual(ICON_SETS.map((set) => set.notice));
    const first = container.querySelector('details');
    await user.click(toggles[0] as HTMLElement);
    expect(first).toHaveAttribute('open');
  });

  it('sits one level lower when the page asks', () => {
    const { getByRole } = renderUi(<IconCredits headingLevel={3} />);
    expect(getByRole('heading', { level: 3, name: 'Icons' })).toBeInTheDocument();
    expect(getByRole('heading', { level: 4, name: 'Solar' })).toBeInTheDocument();
  });
});
