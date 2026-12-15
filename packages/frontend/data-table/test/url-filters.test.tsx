import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { useUrlFilters } from '../src/url-filters.ts';

const KEYS = ['view', 'kind'] as const;

function setup(start: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[start]}>{children}</MemoryRouter>
  );
  return renderHook(
    () => {
      const [filters, change] = useUrlFilters(KEYS);
      return { filters, change, location: useLocation() };
    },
    { wrapper },
  );
}

describe('useUrlFilters (DS-5.6)', () => {
  it('reads the given filters from the address', () => {
    const { result } = setup('/audit?view=security&other=1');
    expect(result.current.filters).toEqual({ view: 'security', kind: undefined });
  });

  it('sets and takes out filters, and keeps the rest of the address', () => {
    const { result } = setup('/audit?view=security&other=1');
    act(() => {
      result.current.change({ kind: 'identity.signIn.locked', view: '' });
    });
    expect(result.current.filters).toEqual({ view: undefined, kind: 'identity.signIn.locked' });
    expect(result.current.location.search).toBe('?other=1&kind=identity.signIn.locked');
    act(() => {
      result.current.change({ kind: undefined }, { replace: true });
    });
    expect(result.current.location.search).toBe('?other=1');
  });

  it('keeps the same filters while the address does not change', () => {
    const { result, rerender } = setup('/audit?view=entries');
    const first = result.current.filters;
    rerender();
    expect(result.current.filters).toBe(first);
  });
});
