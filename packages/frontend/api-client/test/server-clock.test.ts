import { createFakeClock } from '@beautinique/shared-clock';
import { afterEach, describe, expect, it } from 'vitest';

import {
  OFFSET_TOLERANCE_MS,
  createApiClient,
  createServerClock,
  serverClockOf,
} from '../src/index.ts';
import { ROUTES } from './utils/routes.ts';
import { startServer, type TestServer } from './utils/server.ts';

// D-507: the server's "now" on a device whose own clock is ahead or behind, from the `Date` header.

const MINUTE = 60_000;
const SERVER_NOW = new Date('2026-12-13T10:00:00.000Z');
/** The server's `Date` header at `SERVER_NOW`. */
const SERVER_DATE = 'Sun, 13 Dec 2026 10:00:00 GMT';
const ORDER = { orderId: 'o1', status: 'placed' };

let server: TestServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('createServerClock', () => {
  it('runs on the device clock until an answer says otherwise', () => {
    const device = createFakeClock(SERVER_NOW);
    const clock = createServerClock(device);
    expect(clock.offsetMs()).toBe(0);
    expect(clock.now()).toEqual(SERVER_NOW);
    device.advance(MINUTE);
    expect(clock.now()).toEqual(new Date(SERVER_NOW.getTime() + MINUTE));
  });

  it.each([
    ['ahead', 40 * MINUTE],
    ['behind', -40 * MINUTE],
  ])('a device 40 minutes %s: the server time, within the half second of the header', (_, skew) => {
    const device = createFakeClock(new Date(SERVER_NOW.getTime() + skew));
    const clock = createServerClock(device);
    clock.observe(SERVER_DATE);
    // The header has whole seconds, so the middle of that second.
    expect(clock.offsetMs()).toBe(500 - skew);
    expect(clock.now()).toEqual(new Date(SERVER_NOW.getTime() + 500));
    device.advance(30 * MINUTE);
    expect(clock.now()).toEqual(new Date(SERVER_NOW.getTime() + 30 * MINUTE + 500));
  });

  it('a missing, broken or loose header changes nothing', () => {
    const device = createFakeClock(new Date(SERVER_NOW.getTime() + 40 * MINUTE));
    const clock = createServerClock(device);
    for (const header of [
      undefined,
      null,
      42,
      ['Sun, 13 Dec 2026 10:00:00 GMT'],
      '',
      'yesterday',
      '2026-12-13T10:00:00Z',
      'Sun, 13 Dec 2026 10:00:00 IST',
      'Sun, 99 Dec 2026 10:00:00 GMT',
    ]) {
      clock.observe(header);
    }
    expect(clock.offsetMs()).toBe(0);
  });

  it('a gap that moves by less than a second is the rounding: the clock keeps it', () => {
    const device = createFakeClock(new Date(SERVER_NOW.getTime() + 40 * MINUTE));
    const clock = createServerClock(device);
    clock.observe(SERVER_DATE);
    const first = clock.offsetMs();
    // The next answer 900 ms later, still in the same second of the server: a gap 900 ms smaller.
    device.advance(900);
    expect(900).toBeLessThan(OFFSET_TOLERANCE_MS);
    clock.observe(SERVER_DATE);
    expect(clock.offsetMs()).toBe(first);
    // A gap a full second off is the clock, not the rounding.
    device.advance(100);
    clock.observe(SERVER_DATE);
    expect(clock.offsetMs()).toBe(first - 1000);
    // The device's clock jumps 5 minutes back (its own sync): the next answer moves the gap.
    device.set(new Date(SERVER_NOW.getTime() + 35 * MINUTE + 1000));
    clock.observe('Sun, 13 Dec 2026 10:00:01 GMT');
    expect(clock.offsetMs()).toBe(500 - 35 * MINUTE);
  });
});

describe('the API client on the server clock', () => {
  it("every answer's Date moves it, and serverClockOf gives it to the app", async () => {
    server = await startServer(() => ({ json: ORDER, headers: { date: SERVER_DATE } }));
    const device = createFakeClock(new Date(SERVER_NOW.getTime() + 40 * MINUTE));
    const api = createApiClient({
      app: 'customer',
      appVersion: '1.4.0',
      routes: ROUTES,
      baseUrl: server.url,
      clock: device,
    });
    const clock = serverClockOf(api);
    expect(clock?.now()).toEqual(device.now());

    await api.getOrder({ params: { orderId: 'o1' } });
    expect(clock?.now()).toEqual(new Date(SERVER_NOW.getTime() + 500));
  });

  it('only a client from createApiClient has one', () => {
    expect(serverClockOf({})).toBeUndefined();
  });
});
