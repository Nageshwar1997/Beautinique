import { parseKeyring } from '@beautinique/backend-crypto';

/** The `field` keyring of the tests: the bytes 32 to 63, as in `.env.example`'s TEST part. */
export const TEST_FIELD_KEYS = parseKeyring(
  't1:ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8',
  'IDENTITY_FIELD_KEYS',
);

/** A ticker that waits an hour: the tests tick it themselves, with their fake clock. */
export const QUIET_TICKER = Object.freeze({
  alert: () => Promise.resolve(),
  tickMs: 3_600_000,
  bootDelayMs: 3_600_000,
});
