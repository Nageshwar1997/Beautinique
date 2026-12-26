import { argon2, randomBytes, timingSafeEqual, type Argon2Parameters } from 'node:crypto';

import { serviceUnavailable } from '@beautinique/backend-server-kit';
import { PASSWORD_LENGTH } from '@beautinique/shared-contracts';

/** A password's length in characters (Unicode code points), and nothing else (SR-013). */
export const PASSWORD_MIN = PASSWORD_LENGTH.min;
export const PASSWORD_MAX = PASSWORD_LENGTH.max;

const SURROGATE_PAIR = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;

export type PasswordProblem = 'too-short' | 'too-long';

/** What the app shows for each problem, as it is. */
export const PASSWORD_PROBLEM_MESSAGES: Readonly<Record<PasswordProblem, string>> = Object.freeze({
  'too-short': `Use at least ${String(PASSWORD_MIN)} characters.`,
  'too-long': `Use at most ${String(PASSWORD_MAX)} characters.`,
});

/** Why a password is turned away, or `undefined`: no rule of capitals or digits (SR-013). */
export function passwordProblem(password: string): PasswordProblem | undefined {
  // Code points: a pair of UTF-16 surrogates is one character.
  const length = password.length - (password.match(SURROGATE_PAIR)?.length ?? 0);
  if (length < PASSWORD_MIN) return 'too-short';
  if (length > PASSWORD_MAX) return 'too-long';
  return undefined;
}

export interface Argon2Settings {
  /** KiB. */
  memory: number;
  passes: number;
  parallelism: number;
  /** Bytes. */
  tagLength: number;
}

/** argon2id as SR-013 has it: 19 MiB, 2 passes, 1 lane; a 16 byte salt and a 32 byte tag. */
export const ARGON2: Readonly<Argon2Settings> = Object.freeze({
  memory: 19_456,
  passes: 2,
  parallelism: 1,
  tagLength: 32,
});
const SALT_BYTES = 16;
// What a stored hash may ask for at most: a hash from the database never makes the process spend
// more than this (a changed record is not a way to use up the 512 MB).
const LIMITS = Object.freeze({ memory: 65_536, passes: 10, parallelism: 4 });
const PHC =
  /^\$argon2id\$v=19\$m=(\d{1,6}),t=(\d{1,2}),p=(\d)\$([A-Za-z0-9+/]{16,64})\$([A-Za-z0-9+/]{16,128})$/;

/** At most this many hashes at once in a process: each takes `ARGON2.memory` KiB (512 MB, D-049). */
export const MAX_HASHES_AT_ONCE = 2;
/**
 * At most this many more wait for their turn; one over it is a 503 at once (SR-007). On the live
 * server's small part of a CPU a longer line would hold every sign-in to its deadline.
 */
export const MAX_HASHES_WAITING = 20;
const FULL_LINE_RETRY_SECONDS = 5;

let running = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_HASHES_AT_ONCE) {
    if (waiting.length >= MAX_HASHES_WAITING) throw serviceUnavailable(FULL_LINE_RETRY_SECONDS);
    await new Promise<void>((resolve) => {
      waiting.push(resolve);
    });
  } else {
    running += 1;
  }
  try {
    return await work();
  } finally {
    // The next one takes this one's turn: `running` stays as it is.
    const next = waiting.shift();
    if (next === undefined) running -= 1;
    else next();
  }
}

function derive(password: string, salt: Buffer, params: Argon2Settings): Promise<Buffer> {
  const parameters: Argon2Parameters = { message: password, nonce: salt, ...params };
  return inTurn(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        argon2('argon2id', parameters, (error, tag) => {
          if (error === null) resolve(tag);
          else reject(error);
        });
      }),
  );
}

// PHC strings use standard base64 with no padding.
const b64 = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '');

/** The password's argon2id hash as a PHC string: `$argon2id$v=19$m=…,t=…,p=…$<salt>$<tag>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const tag = await derive(password, salt, ARGON2);
  const { memory, passes, parallelism } = ARGON2;
  return `$argon2id$v=19$m=${String(memory)},t=${String(passes)},p=${String(parallelism)}$${b64(salt)}$${b64(tag)}`;
}

interface Stored {
  params: Argon2Settings;
  salt: Buffer;
  tag: Buffer;
}

function parse(hashed: string): Stored | undefined {
  const match = PHC.exec(hashed);
  if (match === null) return undefined;
  const [, m, t, p, salt, tag] = match as unknown as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const params = {
    memory: Number(m),
    passes: Number(t),
    parallelism: Number(p),
    tagLength: Buffer.from(tag, 'base64').length,
  };
  if (
    params.memory < 8 * params.parallelism ||
    params.memory > LIMITS.memory ||
    params.passes < 1 ||
    params.passes > LIMITS.passes ||
    params.parallelism < 1 ||
    params.parallelism > LIMITS.parallelism
  ) {
    return undefined;
  }
  return { params, salt: Buffer.from(salt, 'base64'), tag: Buffer.from(tag, 'base64') };
}

/**
 * Whether the password is the one of the stored hash, compared in constant time. A hash that is not
 * an argon2id PHC string within the limits is `false`, never an error.
 */
export async function verifyPassword(password: string, hashed: string): Promise<boolean> {
  const stored = parse(hashed);
  if (stored === undefined) return false;
  const tag = await derive(password, stored.salt, stored.params);
  return timingSafeEqual(tag, stored.tag);
}

/** Whether a stored hash was made with other settings than `ARGON2`: the next sign-in hashes again. */
export function needsRehash(hashed: string): boolean {
  const stored = parse(hashed);
  if (stored === undefined) return true;
  const { params } = stored;
  return (
    params.memory !== ARGON2.memory ||
    params.passes !== ARGON2.passes ||
    params.parallelism !== ARGON2.parallelism ||
    params.tagLength !== ARGON2.tagLength
  );
}
