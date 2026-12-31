import { renderUi } from '@beautinique/frontend-test-utils';
import { describe, expect, it } from 'vitest';

import { BrandMark } from '../src/index.ts';

describe('the mark of the logo (DS-7.3)', () => {
  it('is decorative: hidden from screen readers and never focused', () => {
    const { container } = renderUi(<BrandMark />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
  });

  it("draws the letter in the theme's text color and the hair in the brand's", () => {
    const { container } = renderUi(<BrandMark className="rotate-6" />);
    const [ink, rose] = Array.from(container.querySelectorAll('path'));
    expect(container.firstElementChild).toHaveClass('text-foreground', 'rotate-6');
    expect(ink).toHaveAttribute('fill', 'currentColor');
    expect(rose).toHaveClass('fill-brand-text');
  });
});
