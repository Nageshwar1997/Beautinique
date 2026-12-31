import { parseKeyring, parseSealingKey } from '@beautinique/backend-crypto';
import { generateSealingKeyPair, parseOpeningKey } from '@beautinique/backend-crypto/break-glass';

import { IDENTITY_SUBSCRIPTIONS } from '../../src/service.ts';

/** The `field` keyring of the tests: the bytes 32 to 63, as in `.env.example`'s TEST part. */
export const TEST_FIELD_KEYS = parseKeyring(
  't1:ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8',
  'IDENTITY_FIELD_KEYS',
);

/** A key pair of the legal hold for one run: the service has the public half, a test opens with the other. */
const holdPair = generateSealingKeyPair('t1');
export const TEST_HOLD_KEY = parseSealingKey(holdPair.publicKey, 'IDENTITY_HOLD_PUBLIC_KEY');
export const TEST_OPENING_KEY = parseOpeningKey(holdPair.privateKey);

/** Who takes identity's events: a transport of a test says it reaches them all. */
export const TEST_SUBSCRIBERS: ReadonlySet<string> = new Set(
  Object.values(IDENTITY_SUBSCRIPTIONS).flat(),
);

/** A ticker that waits an hour: the tests tick it themselves, with their fake clock. */
export const QUIET_TICKER = Object.freeze({
  alert: () => Promise.resolve(),
  tickMs: 3_600_000,
  bootDelayMs: 3_600_000,
});
