import { createHash } from 'node:crypto';

import { POLICIES, policySchema } from '@beautinique/shared-contracts';
import { describe, expect, test } from 'vitest';

import { POLICY_TEXTS } from '../src/policies.ts';

// The versions of the policies as the code has them (D-150, D-552 rule 6).

/**
 * What each version says, by its hash. One that was on live is never edited, for people agreed to
 * it: a changed text is a new version, with a line of its own here.
 */
const TEXT_OF: Record<string, string> = {
  'sellerAgreement@v1.0.0': '484023983f9ba150c41a7e6d57dfc7a5b1e3b3615480bceecddd7d1aa68314da',
};

const all = POLICIES.flatMap((policy) =>
  POLICY_TEXTS[policy].map((text) => ({ policy, text, id: `${policy}@${text.version}` })),
);

describe('the policies in their versions', () => {
  test('a version’s text never changes', () => {
    const hashes = all.map(({ id, text }) => [
      id,
      createHash('sha256').update(JSON.stringify(text)).digest('hex'),
    ]);
    expect(Object.fromEntries(hashes)).toEqual(TEXT_OF);
  });

  test('each policy has a version, each version is there once, and the page can show it', () => {
    expect(new Set(all.map(({ policy }) => policy))).toEqual(new Set(POLICIES));
    expect(new Set(all.map(({ id }) => id)).size).toBe(all.length);
    for (const { policy, text, id } of all) {
      const shown = { ...text, policy, publishedAt: '2026-12-30T06:00:00.000Z' };
      expect(policySchema.parse(shown), id).toEqual(shown);
      for (const { title, paragraphs } of text.sections) {
        expect(title, id).toMatch(/\S/);
        expect(paragraphs.length, `${id}: ${title}`).toBeGreaterThan(0);
      }
    }
  });

  test('the seller agreement has the 26 clauses of COMPLIANCE §14.3, a DUMMY mark, and the undertaking (D-240)', () => {
    const [first] = POLICY_TEXTS.sellerAgreement;
    expect(first?.sections.map(({ title }) => Number(/^(\d+)\. /.exec(title)?.[1]))).toEqual(
      Array.from({ length: 26 }, (_, at) => at + 1),
    );
    expect(first?.dummy).toBe(true);
    expect(first?.undertaking).toHaveLength(3);
    // The rates and the days are settings, not text: the only ones in it are the law's or a rule's.
    const text = JSON.stringify(first);
    expect(text).not.toMatch(/₹|%/);
  });
});
