import { describe, expect, it } from 'vitest';

import {
  ARGON2,
  hashPassword,
  MAX_HASHES_AT_ONCE,
  needsRehash,
  passwordProblem,
  verifyPassword,
} from '../src/password.ts';

describe('passwordProblem (SR-013, AC-IDENTITY-5)', () => {
  it('11 characters and 129 are refused; 12 and 128 are fine, with no other rule', () => {
    expect(passwordProblem('a'.repeat(11))).toBe('too-short');
    expect(passwordProblem('a'.repeat(12))).toBeUndefined();
    expect(passwordProblem('a'.repeat(128))).toBeUndefined();
    expect(passwordProblem('a'.repeat(129))).toBe('too-long');
  });

  it('counts characters, not UTF-16 units: 12 emoji are 12', () => {
    expect(passwordProblem('🙂'.repeat(12))).toBeUndefined();
    expect(passwordProblem('🙂'.repeat(11))).toBe('too-short');
  });
});

describe('argon2id (SR-013)', () => {
  it('hashes as a PHC string with the settings of SR-013, and checks it', async () => {
    const hashed = await hashPassword('correct horse battery');
    expect(hashed).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(await verifyPassword('correct horse battery', hashed)).toBe(true);
    expect(await verifyPassword('correct horse batterY', hashed)).toBe(false);
    expect(needsRehash(hashed)).toBe(false);
  });

  it('two hashes of one password differ (a new salt each time)', async () => {
    const [a, b] = await Promise.all([
      hashPassword('same password!'),
      hashPassword('same password!'),
    ]);
    expect(a).not.toBe(b);
  });

  it('a stored hash that is not argon2id within the limits is false, never an error', async () => {
    const hashed = await hashPassword('correct horse battery');
    const tooBig = hashed.replace('m=19456', 'm=999999');
    const twoTimes = hashed.replace('t=2', 't=11');
    for (const bad of ['', 'plain', tooBig, twoTimes, hashed.replace('argon2id', 'argon2i')]) {
      expect(await verifyPassword('correct horse battery', bad)).toBe(false);
      expect(needsRehash(bad)).toBe(true);
    }
  });

  it('a hash with other settings is checked, and asks to be hashed again', async () => {
    const hashed = await hashPassword('correct horse battery');
    const [, , , , salt, tag] = hashed.split('$') as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    expect(needsRehash(`$argon2id$v=19$m=${String(ARGON2.memory)},t=3,p=1$${salt}$${tag}`)).toBe(
      true,
    );
    expect(needsRehash(`$argon2id$v=19$m=8192,t=2,p=1$${salt}$${tag}`)).toBe(true);
    expect(needsRehash(`$argon2id$v=19$m=19456,t=2,p=2$${salt}$${tag}`)).toBe(true);
    expect(needsRehash(`$argon2id$v=19$m=19456,t=2,p=1$${salt}$${tag.slice(0, 22)}`)).toBe(true);
  });

  it(`runs more than ${String(MAX_HASHES_AT_ONCE)} hashes at once in turn, and all finish`, async () => {
    const hashes = await Promise.all(
      Array.from({ length: MAX_HASHES_AT_ONCE * 2 + 1 }, (_, i) =>
        hashPassword(`password-${String(i)}!`),
      ),
    );
    expect(new Set(hashes).size).toBe(MAX_HASHES_AT_ONCE * 2 + 1);
    expect(await verifyPassword('password-4!', hashes[4] as string)).toBe(true);
  });
});
