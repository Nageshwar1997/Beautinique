import { addIstDays, istDay } from '@beautinique/shared-clock';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { apiError, openMaster, sessionOf, type Reply, type RouteName } from './harness.tsx';

// The Staff page of the tests: its people, invites and roles, and the hands that work on it.

export const id = (n: number) => n.toString(16).padStart(24, '0');
const FRESH = new Date(Date.now() + 3_600_000).toISOString();
export const TODAY = istDay(new Date());
export const YEAR = addIstDays(TODAY, 365);
/** No answer came: the change may have been made all the same. */
export const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');

export const PUNE = {
  level: 'subDistrict',
  code: 4194,
  name: 'Haveli',
  within: 'Pune, Maharashtra',
};
export const grant = (n: number, overrides: Record<string, unknown> = {}) => ({
  id: id(n),
  place: PUNE,
  since: '2026-12-20T05:00:00.000Z',
  lastDay: YEAR,
  endsSoon: false,
  ...overrides,
});
export const asha = (overrides: Record<string, unknown> = {}) => ({
  accountId: id(1),
  name: 'Asha Patil',
  email: 'asha@example.com',
  role: 'admin',
  you: false,
  joinedAt: '2026-12-20T05:00:00.000Z',
  grants: [grant(11)],
  ...overrides,
});
export const owner = {
  accountId: sessionOf().accountId,
  name: null,
  email: 'owner@example.com',
  role: 'master',
  you: true,
  joinedAt: '2026-12-01T05:00:00.000Z',
  grants: [grant(12, { place: null })],
};
export const page = (...staff: unknown[]) => ({ staff, next: null });

const area = (code: number, name: string, gaps: string[] = []) => ({ code, name, gaps });
const PLACES: Partial<Record<RouteName, Reply>> = {
  myAreas: () => Promise.resolve({ wide: true, subDistricts: [] }),
  areaStates: () =>
    Promise.resolve({ items: [area(27, 'Maharashtra'), area(99, 'Old State', ['retired'])] }),
  areaState: () => Promise.resolve({ districts: [area(490, 'Pune')] }),
  areaDistrict: () =>
    Promise.resolve({ subDistricts: [area(4194, 'Haveli'), area(4195, 'Mulshi')] }),
};

export function openStaff(
  replies: Partial<Record<RouteName, Reply>> = {},
  options: { path?: string; permissions?: readonly string[] } = {},
) {
  return openMaster({
    path: '/staff',
    stepUpUntil: FRESH,
    ...options,
    replies: {
      staff: () => Promise.resolve(page(asha(), owner)),
      subRoles: () => Promise.resolve(roles()),
      givenRoles: () => Promise.resolve(given()),
      ...PLACES,
      ...replies,
    },
  });
}
export type App = ReturnType<typeof openStaff>;

export const card = async (name: string) => within(await screen.findByRole('region', { name }));

/** Types into a combo box and takes the option. */
export async function choose(
  app: App,
  scope: Pick<typeof screen, 'findByRole'>,
  name: RegExp,
  option: string,
) {
  const box = await scope.findByRole('combobox', { name });
  await waitFor(() => {
    expect(box).toBeEnabled();
  });
  await app.user.type(box, option.slice(0, 3));
  await app.user.click(await screen.findByRole('option', { name: option }));
}

/** Whoever says the words on a button finds it: its name has them as they stand (WCAG 2.5.3). */
export function expectButtonsNamedAsWritten(scope: Pick<typeof screen, 'getAllByRole'>) {
  for (const button of scope.getAllByRole('button')) {
    const label = button.getAttribute('aria-label');
    if (label !== null) expect(label).toContain(button.textContent);
  }
}

export const invite = (overrides: Record<string, unknown> = {}) => ({
  id: id(21),
  name: 'Meera Rao',
  email: 'meera@example.com',
  role: 'admin',
  place: PUNE,
  lastDay: YEAR,
  sentAt: '2026-12-26T05:00:00.000Z',
  expiresAt: '2026-12-29T05:00:00.000Z',
  expired: false,
  ...overrides,
});

/** A role that Master made (D-546), as the server says it. */
export const subRole = (overrides: Record<string, unknown> = {}) => ({
  id: `admin${id(31)}`,
  name: 'Pincode checker',
  base: 'admin',
  permissions: ['logistics.pincode.look'],
  people: 0,
  peopleBefore: 0,
  invites: 0,
  updatedAt: '2026-12-20T05:00:00.000Z',
  ...overrides,
});
export const CHOICES = {
  stateAdmin: ['logistics.warehouse.manage', 'logistics.pincode.look', 'logistics.legal.manage'],
  superAdmin: ['logistics.warehouse.manage', 'logistics.pincode.look'],
  admin: ['logistics.hub.manage', 'logistics.pincode.look'],
};
/** What Master may give: every role of an area, and those that Master made. */
export const given = (...subRoles: unknown[]) => ({
  roles: ['stateAdmin', 'superAdmin', 'admin'],
  subRoles,
});
export const roles = (...subRoles: unknown[]) => ({ subRoles, choices: CHOICES });
