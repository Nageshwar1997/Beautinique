import { APPS, defineSetting, type App } from '@beautinique/shared-contracts';
import { enum as enumOf, record, string } from 'zod';

/** `MAJOR.MINOR.PATCH`, each a whole number without a leading 0 and at most 6 digits. */
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

const version = string('A version is text.').regex(
  VERSION,
  'A version is MAJOR.MINOR.PATCH, like 1.4.0.',
);

/**
 * The oldest version of each app that the API still answers (docs/ARCHITECTURE.md §5 rule 5,
 * docs/OPERATIONS.md §3 rule 11): a setting that changes only with a release (D-522), like the rate
 * limits. `0.0.0` lets every version in.
 */
export const appVersionSettings = Object.freeze({
  minimum: defineSetting({
    key: 'gateway.appVersion.minimum',
    title: 'Oldest app versions answered',
    group: 'App versions',
    unit: 'other',
    schema: record(
      enumOf(APPS),
      version,
      'The oldest versions are one for each app, and no other key.',
    ),
    defaultValue: Object.fromEntries(APPS.map((app) => [app, '0.0.0'])) as Record<App, string>,
    description:
      'The oldest version of each app that the API still answers; an older one is told to reload (426).',
  }),
});

type Parts = readonly [number, number, number];

/** The parts of a version, or `undefined` when it is not `MAJOR.MINOR.PATCH`. */
export function versionParts(text: string | undefined): Parts | undefined {
  const found = VERSION.exec(String(text));
  if (found === null) return undefined;
  return [Number(found[1]), Number(found[2]), Number(found[3])];
}

// The first part that differs decides; the same version is not older.
const older = (given: Parts, oldest: Parts): boolean =>
  (given[0] - oldest[0] || given[1] - oldest[1] || given[2] - oldest[2]) < 0;

/** Says whether an app's `X-App-Version` is still answered: no header, or one not of the shape, is not. */
export type VersionCheck = (app: App, header: string | undefined) => boolean;

/** The check of `X-App-Version` (426), with each app's oldest version read once, at the boot (CR-40). */
export function createVersionCheck(minimum: Readonly<Record<App, string>>): VersionCheck {
  const oldest = new Map<App, Parts>();
  for (const app of APPS) {
    const parts = versionParts(minimum[app]);
    if (parts === undefined) {
      throw new RangeError(`The oldest version of ${app} is not MAJOR.MINOR.PATCH.`);
    }
    oldest.set(app, parts);
  }
  return (app, header) => {
    const given = versionParts(header);
    return given !== undefined && !older(given, oldest.get(app) as Parts);
  };
}
