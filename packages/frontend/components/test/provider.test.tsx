import { renderUi } from '@beautinique/frontend-test-utils';
import { MOTION_PRESETS, REDUCED_MOTION } from '@beautinique/frontend-styles';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Link } from '../src/link.tsx';
import { UiProvider, useMotionPreset, useReducedMotionWish } from '../src/provider.tsx';

function PresetName() {
  const preset = useMotionPreset();
  const reduced = useReducedMotionWish();
  const name =
    preset === REDUCED_MOTION
      ? 'reduced'
      : Object.entries(MOTION_PRESETS).find(([, value]) => value === preset)?.[0];
  return <p>{`${String(name)} ${String(reduced)}`}</p>;
}

afterEach(() => {
  delete document.documentElement.dataset.motion;
  vi.unstubAllGlobals();
});

describe('UiProvider', () => {
  it("gives the components the app family's motion preset (DS-4.11, D-473)", () => {
    for (const family of ['customer', 'partner', 'staff'] as const) {
      const { getByText, unmount } = renderUi(
        <UiProvider motion={family}>
          <PresetName />
        </UiProvider>,
      );
      expect(getByText(`${family} false`)).toBeInTheDocument();
      unmount();
    }
  });

  it('turns to the still preset with <html data-motion="reduce">, and back (DS-4.12)', async () => {
    const { findByText } = renderUi(
      <UiProvider motion="customer">
        <PresetName />
      </UiProvider>,
    );
    expect(await findByText('customer false')).toBeInTheDocument();
    act(() => {
      document.documentElement.dataset.motion = 'reduce';
    });
    expect(await findByText('reduced true')).toBeInTheDocument();
    act(() => {
      delete document.documentElement.dataset.motion;
    });
    expect(await findByText('customer false')).toBeInTheDocument();
  });

  it("follows the system's reduced motion", () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    const { getByText, unmount } = renderUi(
      <UiProvider motion="partner">
        <PresetName />
      </UiProvider>,
    );
    expect(getByText('reduced true')).toBeInTheDocument();
    expect(listeners.size).toBeGreaterThan(0);
    unmount();
    expect(listeners.size).toBe(0);
  });

  it("moves links through the app's router when given navigate", async () => {
    const navigate = vi.fn();
    const { getByRole, user } = renderUi(
      <UiProvider motion="staff" navigate={navigate} useHref={(href) => `/app${href}`}>
        <Link href="/orders">Orders</Link>
      </UiProvider>,
    );
    const link = getByRole('link', { name: 'Orders' });
    expect(link).toHaveAttribute('href', '/app/orders');
    await user.click(link);
    expect(navigate).toHaveBeenCalledWith('/orders', undefined);
  });

  it('uses the staff preset outside a provider', () => {
    const { getByText } = renderUi(<PresetName />);
    expect(getByText('staff false')).toBeInTheDocument();
  });
});
