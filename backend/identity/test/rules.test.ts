import { describe, expect, it } from 'vitest';

import { ACCOUNT_FAMILIES, familyOf } from '../src/accounts.ts';
import { browserOf } from '../src/browser.ts';
import { lockDecision } from '../src/lockout.ts';
import { paced, UNIFORM_MIN_MS } from '../src/pace.ts';
import { SESSION_LIFETIMES } from '../src/sessions.ts';
import { DEFAULT_CODE_LIMITS, DEFAULT_LOCK_RULES } from '../src/settings.ts';

describe('the lock of D-182 (SR-014, AC-IDENTITY-6)', () => {
  const counts = { onNetwork: 0, onAccount: 0, accountsFromNetwork: 1 };

  it('10 wrong passwords from one network lock that network; 9 do not', () => {
    expect(lockDecision({ ...counts, onNetwork: 9, onAccount: 9 }, DEFAULT_LOCK_RULES)).toEqual({
      network: false,
      account: false,
      spray: false,
    });
    expect(
      lockDecision({ ...counts, onNetwork: 10, onAccount: 10 }, DEFAULT_LOCK_RULES).network,
    ).toBe(true);
  });

  it('50 from every network lock the whole account', () => {
    const decision = lockDecision({ ...counts, onNetwork: 2, onAccount: 50 }, DEFAULT_LOCK_RULES);
    expect(decision).toEqual({ network: false, account: true, spray: false });
    expect(lockDecision({ ...counts, onAccount: 49 }, DEFAULT_LOCK_RULES).account).toBe(false);
  });

  it('one network on many accounts is a spray', () => {
    expect(lockDecision({ ...counts, accountsFromNetwork: 10 }, DEFAULT_LOCK_RULES).spray).toBe(
      true,
    );
    expect(lockDecision({ ...counts, accountsFromNetwork: 9 }, DEFAULT_LOCK_RULES).spray).toBe(
      false,
    );
  });

  it('the numbers are the settings of D-182 and D-187', () => {
    expect(DEFAULT_LOCK_RULES).toEqual({
      networkFailures: 10,
      networkLockMinutes: 60,
      accountFailures: 50,
      accountLockMinutes: 15,
      windowMinutes: 15,
      sprayAccounts: 10,
    });
    expect(DEFAULT_CODE_LIMITS).toEqual({
      perEmail: 5,
      perEmailNetwork: 3,
      perMailbox: 5,
      all: 30,
    });
  });
});

describe('the uniform answer (SR-019)', () => {
  const clockAt = (times: number[]) => {
    let index = 0;
    return { now: () => new Date(times[Math.min(index++, times.length - 1)] ?? 0) };
  };

  it('waits what is left of 400 ms after a quick answer, and after an error', async () => {
    const waits: number[] = [];
    const sleep = (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    };
    expect(await paced({ clock: clockAt([1_000, 1_050]), sleep }, () => Promise.resolve('a'))).toBe(
      'a',
    );
    await expect(
      paced({ clock: clockAt([1_000, 1_100]), sleep }, () => Promise.reject(new Error('down'))),
    ).rejects.toThrow('down');
    expect(waits).toEqual([UNIFORM_MIN_MS - 50, UNIFORM_MIN_MS - 100]);
  });

  it('does not wait after a slow answer', async () => {
    const waits: number[] = [];
    await paced(
      {
        clock: clockAt([1_000, 1_000 + UNIFORM_MIN_MS]),
        sleep: (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      },
      () => Promise.resolve(null),
    );
    expect(waits).toEqual([]);
  });
});

describe('the browser of a code email (D-419)', () => {
  it.each([
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'Chrome on Windows',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
      'Edge on Windows',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      'Safari on iOS',
    ],
    [
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36',
      'Samsung Internet on Android',
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'Firefox on Linux'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) curl-like', 'A browser on Mac'],
    ['', 'A browser'],
  ])('%s is %s', (userAgent, name) => {
    expect(browserOf(userAgent)).toBe(name);
  });

  it('no User-Agent is a browser', () => {
    expect(browserOf(null)).toBe('A browser');
  });
});

describe('the family of an app (D-304)', () => {
  it('the staff apps share one; delivery is the partner', () => {
    expect(familyOf('master')).toBe('staff');
    expect(familyOf('support-desk')).toBe('staff');
    expect(familyOf('delivery')).toBe('partner');
    expect(familyOf('customer')).toBe('customer');
    expect(familyOf('seller')).toBe('seller');
    expect(familyOf('creator')).toBe('creator');
  });
});

describe('the lives of the sessions (D-180, D-181, D-183; D-489 rule 4)', () => {
  const DAY = 24 * 60 * 60_000;

  it('each family has its idle end and its last moment, and no idle end past the last', () => {
    expect(SESSION_LIFETIMES).toEqual({
      customer: { idleMs: 30 * DAY, maxMs: 90 * DAY },
      seller: { idleMs: 7 * DAY, maxMs: 30 * DAY },
      partner: { idleMs: 14 * DAY, maxMs: 14 * DAY },
      creator: { idleMs: 30 * DAY, maxMs: 90 * DAY },
      staff: { idleMs: 30 * 60_000, maxMs: 12 * 60 * 60_000 },
    });
    expect(Object.keys(SESSION_LIFETIMES).sort()).toEqual([...ACCOUNT_FAMILIES].sort());
    expect(Object.isFrozen(SESSION_LIFETIMES)).toBe(true);
  });
});
