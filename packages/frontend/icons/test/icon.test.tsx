import { renderUi } from '@beautinique/frontend-test-utils';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ICON_LIST } from '../src/copy/icon-list.ts';
import { componentName } from '../src/copy/generate.ts';
import { createIcon } from '../src/icon.tsx';
import * as icons from '../src/index.ts';

const { CloseIcon, ICON_SIZES } = icons;

function svgOf(container: HTMLElement): SVGSVGElement {
  const svg = container.querySelector('svg');
  if (svg === null) throw new Error('No svg rendered.');
  return svg;
}

describe('an icon', () => {
  it('is decorative by default: hidden from screen readers and never focused (DS-7.2)', () => {
    const { container } = renderUi(<CloseIcon />);
    const svg = svgOf(container);
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).not.toHaveAttribute('role');
    expect(svg).not.toHaveAttribute('aria-label');
  });

  it('with a label is an image with that name (DS-7.2)', () => {
    const { getByRole } = renderUi(<CloseIcon label="Close" />);
    const svg = getByRole('img', { name: 'Close' });
    expect(svg).not.toHaveAttribute('aria-hidden');
  });

  it('treats a blank label as no label, so no empty name reaches a screen reader', () => {
    const { container } = renderUi(<CloseIcon label="  " />);
    expect(svgOf(container)).toHaveAttribute('aria-hidden', 'true');
  });

  it('is 24 px on the 24 px grid by default, and takes the four sizes (DS-7.1)', () => {
    expect(ICON_SIZES).toEqual([16, 20, 24, 32]);
    const { container, rerender } = renderUi(<CloseIcon />);
    expect(svgOf(container)).toHaveAttribute('width', '24');
    expect(svgOf(container)).toHaveAttribute('viewBox', '0 0 24 24');
    for (const size of ICON_SIZES) {
      rerender(<CloseIcon size={size} />);
      expect(svgOf(container)).toHaveAttribute('width', String(size));
      expect(svgOf(container)).toHaveAttribute('height', String(size));
    }
  });

  it("passes the caller's own props, class, handlers and ref through (CR-31)", async () => {
    const ref = createRef<SVGSVGElement>();
    const onClick = vi.fn();
    const { container, user } = renderUi(
      <CloseIcon ref={ref} id="close" className="text-brand" data-state="open" onClick={onClick} />,
    );
    const svg = svgOf(container);
    expect(svg).toHaveAttribute('id', 'close');
    expect(svg).toHaveClass('text-brand');
    expect(svg).toHaveAttribute('data-state', 'open');
    expect(ref.current).toBe(svg);
    await user.click(svg);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('keeps its meaning even when a plain JavaScript caller passes aria props', () => {
    const props = { 'aria-hidden': false, role: 'button' } as unknown as object;
    const { getByRole } = renderUi(<CloseIcon label="Close" {...props} />);
    expect(getByRole('img', { name: 'Close' })).toBeInTheDocument();
  });

  it('carries its name for React DevTools', () => {
    const Drawn = createIcon('DrawnIcon', <path d="M0 0" />);
    expect(Drawn.displayName).toBe('DrawnIcon');
    expect(CloseIcon.displayName).toBe('CloseIcon');
  });
});

describe('the icons', () => {
  const exported = Object.entries(icons).filter(([name]) => name.endsWith('Icon'));

  it('are exactly the ones in the list, one export each (D-350)', () => {
    expect(exported.map(([name]) => name).sort()).toEqual(
      ICON_LIST.map((entry) => componentName(entry.name)).sort(),
    );
  });

  it.each(exported)('%s draws only in currentColor with the 1.5 px stroke (DS-7.1)', (_, Icon) => {
    const Component = Icon as typeof CloseIcon;
    const { container } = renderUi(<Component />);
    const svg = svgOf(container);
    const painted = Array.from(svg.querySelectorAll('[fill], [stroke]'));
    expect(painted.length).toBeGreaterThan(0);
    for (const element of painted) {
      for (const paint of ['fill', 'stroke']) {
        const value = element.getAttribute(paint);
        if (value !== null) expect(['none', 'currentColor']).toContain(value);
      }
    }
    for (const element of Array.from(svg.querySelectorAll('[stroke-width]'))) {
      expect(element.getAttribute('stroke-width')).toBe('1.5');
    }
  });
});
