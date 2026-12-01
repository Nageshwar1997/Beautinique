import { systemClock, type Clock } from '@beautinique/shared-clock';

/** Fills the bytes with cryptographically secure random values and gives them back. */
export type RandomBytes = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;

const secureRandom: RandomBytes = (bytes) => crypto.getRandomValues(bytes);

// 2^48 milliseconds: the time field of a UUIDv7 ends in the year 10889.
const LAST_MS = 2 ** 48;

/**
 * A new UUIDv7 (RFC 9562): 48 bits of the time in milliseconds, then random bits, with the version
 * and the variant. The client makes one for an idempotency key or an offline act
 * (docs/ARCHITECTURE.md §10.1 rule 4); a key of a later millisecond sorts after one of an earlier
 * millisecond.
 */
export function newIdempotencyKey(
  clock: Clock = systemClock,
  random: RandomBytes = secureRandom,
): string {
  const ms = clock.now().getTime();
  if (!Number.isInteger(ms) || ms < 0 || ms >= LAST_MS) {
    throw new RangeError('A UUIDv7 needs a time from 1970 on, and the clock gave another one.');
  }
  const bytes = random(new Uint8Array(16));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // A number holds 53 bits, so the 48 bits of time go in as 16 high bits and 32 low bits.
  view.setUint16(0, Math.floor(ms / 2 ** 32));
  view.setUint32(2, ms % 2 ** 32);
  view.setUint8(6, (view.getUint8(6) & 0x0f) | 0x70);
  view.setUint8(8, (view.getUint8(8) & 0x3f) | 0x80);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
