import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

// The filters of a list live in the address (DS-5.6): a link to the list opens it as it was, and
// Back undoes the last change of a filter.

/** Each filter's text, or `undefined` when the address has none. */
export type UrlFilters<K extends string> = Readonly<Record<K, string | undefined>>;

/** A change of some filters; `undefined` or `''` takes a filter out of the address. */
export type UrlFiltersChange<K extends string> = Partial<Record<K, string | undefined>>;

export interface UrlFiltersSetOptions {
  /** Change the address in place, with no step for Back (such as a default being filled in). */
  replace?: boolean;
}

/**
 * The given filters of the address and a function that changes some of them; the address's other
 * parts stay. Give the keys as a constant, so the filters change only with the address.
 */
export function useUrlFilters<K extends string>(
  keys: readonly K[],
): [UrlFilters<K>, (change: UrlFiltersChange<K>, options?: UrlFiltersSetOptions) => void] {
  const [search, setSearch] = useSearchParams();
  const filters = useMemo(
    () =>
      Object.fromEntries(keys.map((key) => [key, search.get(key) ?? undefined])) as UrlFilters<K>,
    [search, keys],
  );
  const change = useCallback(
    (next: UrlFiltersChange<K>, options: UrlFiltersSetOptions = {}) => {
      setSearch(
        (current) => {
          const updated = new URLSearchParams(current);
          for (const [key, value] of Object.entries<string | undefined>(next)) {
            if (value === undefined || value === '') updated.delete(key);
            else updated.set(key, value);
          }
          return updated;
        },
        { replace: options.replace === true },
      );
    },
    [setSearch],
  );
  return [filters, change];
}
