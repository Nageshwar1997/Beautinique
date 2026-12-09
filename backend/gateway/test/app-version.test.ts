import { APPS, type App } from '@beautinique/shared-contracts';
import { describe, expect, test } from 'vitest';

import { appVersionSettings, createVersionCheck, versionParts } from '../src/app-version.ts';

const minimum = (versions: Partial<Record<App, string>>) =>
  ({
    ...appVersionSettings.minimum.defaultValue,
    ...versions,
  }) as Record<App, string>;

describe("the apps' oldest versions (docs/ARCHITECTURE.md §5 rule 5, D-492)", () => {
  test('the setting lets every version of every app in until it is changed', () => {
    expect(appVersionSettings.minimum.key).toBe('gateway.appVersion.minimum');
    expect(appVersionSettings.minimum.defaultValue).toEqual(
      Object.fromEntries(APPS.map((app) => [app, '0.0.0'])),
    );
    const valid = (value: unknown) => appVersionSettings.minimum.schema.safeParse(value).success;
    expect(valid(minimum({ master: '1.4.0' }))).toBe(true);
    expect(valid(minimum({ master: '1.4' }))).toBe(false);
    // Every app is named: one that is missing would have no oldest version.
    expect(valid({ master: '1.4.0' })).toBe(false);
  });

  test('the setting says what is wrong in its own words, and what it is for', () => {
    const messages = (value: unknown) =>
      appVersionSettings.minimum.schema
        .safeParse(value)
        .error?.issues.map((issue) => issue.message);
    expect(messages(minimum({ master: '1.4' }))).toEqual([
      'A version is MAJOR.MINOR.PATCH, like 1.4.0.',
    ]);
    expect(messages({ ...minimum({}), master: 14 })).toEqual(['A version is text.']);
    expect(messages({ ...minimum({}), phone: '1.0.0' })).toEqual([
      'The oldest versions are one for each app, and no other key.',
    ]);
    expect(messages('1.0.0')).toEqual([
      'The oldest versions are one for each app, and no other key.',
    ]);
    expect(appVersionSettings.minimum.description).toBe(
      'The oldest version of each app that the API still answers; an older one is told to reload (426).',
    );
  });

  test('a version is MAJOR.MINOR.PATCH of whole numbers, with no leading 0 and no other text', () => {
    expect(versionParts('1.4.0')).toEqual([1, 4, 0]);
    expect(versionParts('10.20.300000')).toEqual([10, 20, 300_000]);
    for (const wrong of [
      undefined,
      '',
      '1.4',
      '1.4.0.1',
      'v1.4.0',
      '01.4.0',
      '1.4.0-beta',
      ' 1.4.0',
      '1.4.1000000',
      '1.-4.0',
    ]) {
      expect(versionParts(wrong), String(wrong)).toBeUndefined();
    }
  });

  test('426: older than the oldest, by numbers and not by text; the same or newer passes', () => {
    const ok = createVersionCheck(minimum({ master: '1.9.3', seller: '2.0.0' }));
    expect(ok('master', '1.9.3')).toBe(true);
    expect(ok('master', '1.10.0')).toBe(true);
    expect(ok('master', '2.0.0')).toBe(true);
    expect(ok('master', '1.9.2')).toBe(false);
    expect(ok('master', '1.8.9')).toBe(false);
    expect(ok('master', '0.99.99')).toBe(false);
    // Each app has its own oldest.
    expect(ok('seller', '1.9.3')).toBe(false);
    expect(ok('customer', '0.0.0')).toBe(true);
  });

  test('426: no version, or one not of the shape, is not answered', () => {
    const ok = createVersionCheck(appVersionSettings.minimum.defaultValue);
    expect(ok('master', undefined)).toBe(false);
    expect(ok('master', 'latest')).toBe(false);
    expect(ok('master', '0.0.0')).toBe(true);
  });

  test('a setting that is not a version stops the boot', () => {
    expect(() => createVersionCheck(minimum({ delivery: '1.0' }))).toThrow(
      new RangeError('The oldest version of delivery is not MAJOR.MINOR.PATCH.'),
    );
  });
});
