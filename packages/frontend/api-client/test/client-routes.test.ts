import { gatewayRoutes, identityRoutes } from '@beautinique/shared-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { clientWithRoutes, createApiClient, serverClockOf } from '../src/index.ts';

// D-506: the pages that load after an app's first load bring their own routes, on the one client.

const START = { session: identityRoutes.session.current };
const PAGE = { ...START, staff: identityRoutes.staff.list, settings: gatewayRoutes.settings };

const start = () => createApiClient({ app: 'master', appVersion: '1.0.0', routes: START });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('clientWithRoutes (DS-10.9, D-506)', () => {
  it('has the page’s routes, with the queries and the keys the first client has', () => {
    const client = start();
    const page = clientWithRoutes(client, PAGE);
    expect(Object.keys(page)).toEqual(['session', 'staff', 'settings']);
    expect(Object.keys(client)).toEqual(['session']);
    expect(page.session.key()).toEqual(client.session.key());
    expect(page.staff.route).toBe(identityRoutes.staff.list);
  });

  it("runs on the first client's clock, and gives its own client to a page inside a page", () => {
    const client = start();
    const page = clientWithRoutes(client, PAGE);
    expect(serverClockOf(page)).toBe(serverClockOf(client));
    expect(serverClockOf(page)).toBeDefined();
    expect(serverClockOf(clientWithRoutes(page, START))).toBe(serverClockOf(client));
  });

  it("gives a test's client back when it has every route, and says what it lacks", () => {
    const whole = { session: vi.fn(), staff: vi.fn(), settings: vi.fn(), more: vi.fn() };
    expect(clientWithRoutes(whole, PAGE)).toBe(whole);
    expect(() => clientWithRoutes({ session: vi.fn() }, PAGE)).toThrow(
      'This client is not of createApiClient, and it has no staff, settings.',
    );
  });
});
