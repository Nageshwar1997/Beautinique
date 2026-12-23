import { ApiError, CLIENT_ERRORS } from '@beautinique/frontend-api-client';
import { createShellEvents } from '@beautinique/frontend-app-shell';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CUSTOMER_ROUTES,
  createCustomerClient,
  createData,
  goodForMs,
  type CustomerClient,
} from '../src/data.ts';
import { onceLoaded, pincodeAsker } from '../src/load-data.ts';
import { GOA, NOON, PUNE, answer, known } from './utils/answers.ts';

const HOUR_MS = 60 * 60_000;

afterEach(() => {
  vi.useRealTimers();
});

describe("the app's API", () => {
  it('calls two routes, both open to Customer with no sign-in', () => {
    expect(Object.keys(CUSTOMER_ROUTES).sort()).toEqual(['clientErrors', 'pincodeCheck']);
    for (const route of Object.values(CUSTOMER_ROUTES)) {
      expect(route.apps, route.id).toContain('customer');
      expect(route.permission, route.id).toBe('public');
    }
  });

  it('makes a client on the own origin, or on another address', () => {
    const options = { appVersion: '1.0.0', shellEvents: createShellEvents() };
    expect(typeof createCustomerClient(options).pincodeCheck).toBe('function');
    const elsewhere = createCustomerClient({ ...options, baseUrl: 'https://bq.example' });
    expect(typeof elsewhere.clientErrors).toBe('function');
  });

  it('gives an answer with its time, and a failure as an answer too', async () => {
    vi.useFakeTimers({ now: NOON });
    const check = known('411001', PUNE);
    const api = fakeApiClient(CUSTOMER_ROUTES, {
      pincodeCheck: () => check,
      clientErrors: () => null,
    });
    const data = createData(api.client as CustomerClient);

    expect(await data.checkPincode('411001')).toEqual(answer(check, 2 * HOUR_MS));
    expect(api.inputs('pincodeCheck')).toEqual([{ params: { pincode: '411001' } }]);

    api.reply('pincodeCheck', () =>
      Promise.reject(new ApiError(0, CLIENT_ERRORS.NETWORK_ERROR, 'No network.', null)),
    );
    const failed = await data.checkPincode('411001');
    expect(failed).toMatchObject({ ok: false, error: { kind: 'offline', canRetry: true } });

    const report = { message: 'Broken' } as unknown as Parameters<typeof data.sendError>[0];
    await data.sendError(report);
    expect(api.inputs('clientErrors')).toEqual([{ body: report }]);
  });
});

describe('how long an answer stays true', () => {
  it('till its cut-off, or midnight in India, whichever is first', () => {
    expect(goodForMs(known('411001', PUNE), NOON)).toBe(2 * HOUR_MS);
    const tomorrow: typeof PUNE = {
      ...PUNE,
      delivery: {
        promise: { deliveryDay: '2026-12-28', orderBefore: '2026-12-24T08:30:00.000Z' },
        fee: { amount: 4900, freeFrom: 49900 },
        payOnDelivery: true,
      },
    };
    expect(goodForMs(known('411001', tomorrow), NOON)).toBe(12 * HOUR_MS);
    // The first cut-off of two states counts, and one already gone is not a negative wait.
    expect(goodForMs(known('411001', tomorrow, PUNE), NOON)).toBe(2 * HOUR_MS);
    expect(goodForMs(known('411001', PUNE), new Date('2026-12-23T09:00:00.000Z'))).toBe(0);
  });

  it('for good, when it names no day', () => {
    expect(goodForMs({ status: 'unknown', pincode: '999999' }, NOON)).toBeNull();
    expect(goodForMs(known('403512', GOA), NOON)).toBeNull();
  });
});

describe('the data chunk (D-542 rule 1)', () => {
  it('is loaded once for everyone, and again only after it failed', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('No network'))
      .mockResolvedValue('here');
    const data = onceLoaded(load);
    const first = data();
    expect(data()).toBe(first);
    await expect(first).rejects.toThrow('No network');
    expect(await Promise.all([data(), data()])).toEqual(['here', 'here']);
    expect(await data()).toBe('here');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a check waits for it; one that does not come is a failure to try again', async () => {
    const found = answer(known('411001', PUNE));
    const checkPincode = vi.fn(() => Promise.resolve(found));
    const held = Promise.withResolvers<{ checkPincode: typeof checkPincode }>();
    const asked = pincodeAsker(() => held.promise)('411001');
    expect(checkPincode).not.toHaveBeenCalled();
    held.resolve({ checkPincode });
    expect(await asked).toBe(found);
    expect(checkPincode).toHaveBeenCalledExactlyOnceWith('411001');

    const away = pincodeAsker(() => Promise.reject(new Error('No network')));
    expect(await away('411001')).toMatchObject({
      ok: false,
      error: { kind: 'offline', canRetry: true },
    });
  });
});
