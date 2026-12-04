import { describe, expect, it } from 'vitest';

import { allowlistKeysOf, entryAllows, rulesAllow } from '../src/allowlist-match.ts';

const ownerBase = { emailNorm: 'owner@gmail.com', kind: 'aliases' } as const;
const tester = { emailNorm: 'tester@outlook.com', kind: 'exact' } as const;

describe('the allowlist rule (D-133, SR-018, SR-092, D-405)', () => {
  it('an aliases entry lets in the email and its + aliases on the same domain', () => {
    expect(entryAllows(ownerBase, 'owner@gmail.com')).toBe(true);
    expect(entryAllows(ownerBase, 'owner+master@gmail.com')).toBe(true);
    expect(entryAllows(ownerBase, 'owner+a+b@gmail.com')).toBe(true);
  });

  it('AC-IDENTITY-13: an aliases entry does not let in another local part or domain', () => {
    expect(entryAllows(ownerBase, 'owners@gmail.com')).toBe(false);
    expect(entryAllows(ownerBase, 'owner-x@gmail.com')).toBe(false);
    expect(entryAllows(ownerBase, 'owner+x@gmail.com.evil.example')).toBe(false);
    expect(entryAllows(ownerBase, 'owner+x@googlemail.com')).toBe(false);
  });

  it("AC-IDENTITY-13: a tester's exact entry does not let in an alias of it", () => {
    expect(entryAllows(tester, 'tester@outlook.com')).toBe(true);
    expect(entryAllows(tester, 'tester+2@outlook.com')).toBe(false);
  });

  it('the keys to look up are the email and, for an alias, its base', () => {
    expect(allowlistKeysOf('owner+master@gmail.com')).toEqual([
      'owner+master@gmail.com',
      'owner@gmail.com',
    ]);
    expect(allowlistKeysOf('tester@outlook.com')).toEqual(['tester@outlook.com']);
  });

  it('any entry is enough, and none is no', () => {
    expect(rulesAllow([tester, ownerBase], 'owner+x@gmail.com')).toBe(true);
    expect(rulesAllow([tester], 'owner+x@gmail.com')).toBe(false);
    expect(rulesAllow([], 'owner@gmail.com')).toBe(false);
  });
});
