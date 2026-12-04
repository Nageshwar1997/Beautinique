import { createHash } from 'node:crypto';

/**
 * How a new password is checked against leaked ones (SR-013): HIBP Pwned Passwords' free range API
 * live (k-anonymity: only the first 5 hex of the SHA-1 leave), a small fixed list on the laptop and
 * in tests (D-488).
 */
export const LEAK_CHECKS = ['hibp', 'fake'] as const;
export type LeakCheckName = (typeof LEAK_CHECKS)[number];

/** `unknown`: the API could not be asked; the password is taken, marked, and checked again (SR-013). */
export type LeakResult = 'leaked' | 'clean' | 'unknown';

export interface LeakCheck {
  readonly name: LeakCheckName;
  check(password: string): Promise<LeakResult>;
}

export const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
/** How long the API may take before the answer is `unknown`. */
export const LEAK_CHECK_TIMEOUT_MS = 3_000;
const PREFIX = 5;
// A line of the range's answer: the rest of the SHA-1 and how often it was seen.
const LINE = /^([0-9A-F]{35}):(\d+)$/;

export interface HibpDeps {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** The range API (SR-013), with padding, so the size of the answer says nothing either. */
export function hibpLeakCheck(deps: HibpDeps = {}): LeakCheck {
  const get = deps.fetch ?? fetch;
  const timeoutMs = deps.timeoutMs ?? LEAK_CHECK_TIMEOUT_MS;
  return Object.freeze({
    name: 'hibp',
    async check(password: string): Promise<LeakResult> {
      const sha1 = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
      const suffix = sha1.slice(PREFIX);
      try {
        const response = await get(`${HIBP_RANGE_URL}${sha1.slice(0, PREFIX)}`, {
          headers: { 'Add-Padding': 'true' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) return 'unknown';
        const body = await response.text();
        for (const line of body.split('\n')) {
          const match = LINE.exec(line.trim());
          // A padding line has a count of 0: it was never seen.
          if (match?.[1] === suffix) return Number(match[2]) > 0 ? 'leaked' : 'clean';
        }
        return 'clean';
      } catch {
        return 'unknown';
      }
    },
  });
}

/** The passwords that the fake calls leaked: on the laptop and in tests, nothing leaves. */
export const FAKE_LEAKED_PASSWORDS: readonly string[] = Object.freeze([
  'letmein12345',
  'qwerty123456',
  'iloveyou1234',
  'beautinique123',
]);

/** The laptop's and the tests' check: the fixed list, and never `unknown`. */
export function fakeLeakCheck(): LeakCheck {
  const leaked = new Set(FAKE_LEAKED_PASSWORDS);
  return Object.freeze({
    name: 'fake',
    check: (password: string): Promise<LeakResult> =>
      Promise.resolve(leaked.has(password) ? 'leaked' : 'clean'),
  });
}
