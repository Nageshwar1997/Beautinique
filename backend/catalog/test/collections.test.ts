import { describe, expect, it } from 'vitest';

import {
  CATALOG_SETTINGS,
  DRAFT_DAYS,
  GSTIN_CHECK,
  LATE_DAYS,
  REJECTED_DOCUMENT_DAYS,
} from '../src/settings.ts';
import { catalogCollections } from '../src/collections.ts';

describe('the catalog database (TASK 11 §4)', () => {
  it('has the applications, their documents, the sellers, the brands and their new states, what stays of the closed stores, and the platform’s own', () => {
    expect([...catalogCollections.specs.values()].map(({ name }) => name)).toEqual([
      'applications',
      'seller_documents',
      'sellers',
      'brands',
      'store_states',
      'closed_sellers',
      'sealed_records',
      'settings',
      'outbox',
      'processed_events',
      'dead_letters',
      'timers',
      'leases',
      'migrations',
    ]);
  });

  it('keeps one application an account, one seller an account and a GSTIN, one seller a brand, and each new state of a store once', () => {
    const unique = [...catalogCollections.specs.values()].flatMap(({ name, indexes }) =>
      indexes.filter((index) => index.unique === true).map((index) => `${name}.${index.name}`),
    );
    expect(unique).toEqual([
      'applications.accountId',
      'sellers.accountId',
      'sellers.gstin',
      'brands.nameKey',
      'store_states.sellerId_stateCode',
      // The platform's own: one waiting timer of a kind for a thing.
      'timers.kind_ref_pending',
    ]);
  });
});

describe('its settings (D-552 rules 8 and 9, D-553 rule 5)', () => {
  it('Master changes the days; which GSTINs count changes only with a release, and is dummy now', () => {
    expect(CATALOG_SETTINGS.map(({ key }) => key)).toEqual([
      'catalog.application.draftDays',
      'catalog.application.rejectedDocumentDays',
      'catalog.application.lateDays',
    ]);
    expect(CATALOG_SETTINGS.map(({ defaultValue }) => defaultValue)).toEqual([90, 30, 3]);
    expect(GSTIN_CHECK.defaultValue).toBe('dummy');
  });

  it.each([
    [DRAFT_DAYS, 7, 365],
    [REJECTED_DOCUMENT_DAYS, 7, 180],
    [LATE_DAYS, 1, 30],
  ])('$key is between its two ends', (setting, min, max) => {
    const takes = (value: number) => setting.schema.safeParse(value).success;
    expect([min - 1, min, max, max + 1].map(takes)).toEqual([false, true, true, false]);
    expect(setting.schema.safeParse(min - 1).error?.issues[0]?.message).toBe(
      `${setting.key} is ${String(min)} or more.`,
    );
    expect(setting.schema.safeParse(max + 1).error?.issues[0]?.message).toBe(
      `${setting.key} is ${String(max)} or less.`,
    );
    expect(setting.schema.safeParse(8.5).error?.issues[0]?.message).toBe(
      `${setting.key} is a whole number of days.`,
    );
  });
});
