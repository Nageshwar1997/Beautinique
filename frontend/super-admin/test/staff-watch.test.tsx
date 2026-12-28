import { identityPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  APPOINTER,
  MULSHI,
  ON,
  apiError,
  district,
  fails,
  openSuperAdmin,
  pageOf,
  stateArea,
  sub,
  type OpenOptions,
} from './utils/harness.tsx';

// Who answers for the places of a state and of a district, and the escalations (D-547 rule 3).

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout, and so no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Identity is asleep.');
const row = async (name: string) => within(await screen.findByRole('row', { name }));
const person = (placeCode: number, overrides: Record<string, unknown> = {}) => ({
  placeCode,
  name: 'Asha Patil',
  since: '2026-12-20T05:00:00.000Z',
  lastDay: '2027-12-20',
  endsSoon: false,
  ...overrides,
});
const NASHIK = district({ code: 487, name: 'Nashik', switch: ON });
const open = (options: OpenOptions) => openSuperAdmin({ permissions: APPOINTER, ...options });
const LOOKER = APPOINTER.filter((name) => name !== identityPermissions.staffAppoint.name);

describe("the Admins on a district's page", () => {
  const PATH = '/districts/490';

  it('shows each Admin with since when and a role that ends soon; nobody is said and can be invited', async () => {
    const app = open({
      path: PATH,
      replies: {
        areaDistrict: () =>
          Promise.resolve(
            pageOf({ subDistricts: [sub(), sub({ code: 4190, name: 'Bhor' }), MULSHI] }),
          ),
        districtStaff: () =>
          Promise.resolve({
            admins: [
              person(4185),
              person(4185, { name: null, lastDay: '2026-12-31', endsSoon: true }),
            ],
          }),
      },
    });
    const haveli = await row('Haveli');
    expect(await haveli.findByText('Asha Patil')).toBeInTheDocument();
    expect(haveli.getAllByText('Since 20 Dec 2026')).toHaveLength(2);
    expect(haveli.getByText('No name yet')).toBeInTheDocument();
    expect(haveli.getByText('Ends 31 Dec 2026')).toBeInTheDocument();
    const mulshi = await row('Mulshi');
    expect(mulshi.getByText('No Admin')).toBeInTheDocument();
    expect(await mulshi.findByRole('link', { name: 'Invite: Admin of Mulshi' })).toHaveAttribute(
      'href',
      '/staff?view=invites&role=admin&state=27&district=490&sub=4186',
    );
    expect(app.fake.inputs('districtStaff')).toEqual([{ params: { districtCode: '490' } }]);
  });

  it('a State Admin looks on: the Admins are the Super Admin’s to give', async () => {
    const app = open({
      path: PATH,
      replies: { givenRoles: () => Promise.resolve({ roles: ['superAdmin'], subRoles: [] }) },
    });
    expect(await (await row('Haveli')).findByText('No Admin')).toBeInTheDocument();
    await waitFor(() => {
      expect(app.fake.inputs('givenRoles')).toHaveLength(1);
    });
    expect(screen.queryByRole('link', { name: /^Invite/ })).not.toBeInTheDocument();
  });

  it('a place that the last import did not have takes nobody', async () => {
    open({
      path: PATH,
      replies: {
        areaDistrict: () =>
          Promise.resolve(pageOf({ subDistricts: [sub({ gaps: ['retired'] }), MULSHI] })),
      },
    });
    expect(
      await (await row('Mulshi')).findByRole('link', { name: 'Invite: Admin of Mulshi' }),
    ).toBeInTheDocument();
    expect((await row('Haveli')).queryByRole('link', { name: /^Invite/ })).not.toBeInTheDocument();
  });

  it('with identity asleep the rest of the page is there, and it is asked again', async () => {
    const app = open({ path: PATH, replies: { districtStaff: fails(asleep) } });
    const haveli = await row('Haveli');
    expect(await haveli.findByText('Not known')).toBeInTheDocument();
    expect(haveli.queryByText('No Admin')).not.toBeInTheDocument();
    app.fake.reply('districtStaff', () => Promise.resolve({ admins: [person(4185)] }));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await haveli.findByText('Asha Patil')).toBeInTheDocument();
  });

  it('a role that the Master made under a Super Admin’s sees none of it, and nothing is asked', async () => {
    const app = openSuperAdmin({ path: PATH });
    await row('Haveli');
    expect(screen.queryByRole('columnheader', { name: 'Admin' })).not.toBeInTheDocument();
    expect(app.fake.inputs('districtStaff')).toEqual([]);
    expect(app.fake.inputs('givenRoles')).toEqual([]);
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('link', {
        name: 'Staff',
      }),
    ).not.toBeInTheDocument();
  });
});

describe("the Super Admins and the escalations on a state's page", () => {
  const PATH = '/states/27';
  const PUNE = { code: 490, name: 'Pune' };
  const NASHIK_CODE = { code: 487, name: 'Nashik' };
  const ESCALATIONS = [
    { kind: 'noSuperAdmin', role: 'superAdmin', district: NASHIK_CODE, subDistrict: null },
    { kind: 'noAdmin', role: 'admin', district: PUNE, subDistrict: { code: 4185, name: 'Haveli' } },
  ].map((one) => ({ ...one, name: null, lastDay: null }));
  const ENDING = [
    {
      kind: 'endsSoon',
      role: 'superAdmin',
      district: PUNE,
      subDistrict: null,
      name: 'Asha Patil',
      lastDay: '2026-12-31',
    },
    {
      kind: 'endsSoon',
      role: 'admin',
      district: PUNE,
      subDistrict: { code: 4186, name: 'Mulshi' },
      name: null,
      lastDay: '2027-01-05',
    },
  ];
  const replies: OpenOptions['replies'] = {
    areaState: () => Promise.resolve({ state: stateArea(), districts: [district(), NASHIK] }),
    stateStaff: () =>
      Promise.resolve({ superAdmins: [person(490)], escalations: [...ESCALATIONS, ...ENDING] }),
  };

  it('a district shows its Super Admins, or that it has none, with the invite of one', async () => {
    const app = open({ path: PATH, replies });
    expect(await (await row('Pune')).findByText('Asha Patil')).toBeInTheDocument();
    const nashik = await row('Nashik');
    expect(nashik.getByText('No Super Admin')).toBeInTheDocument();
    expect(nashik.getByRole('link', { name: 'Invite: Super Admin of Nashik' })).toHaveAttribute(
      'href',
      '/staff?view=invites&role=superAdmin&state=27&district=487',
    );
    expect(app.fake.inputs('stateStaff')).toEqual([{ params: { stateCode: '27' } }]);
  });

  it('the tab says how many there are, and each has its place, who, and where it is put right', async () => {
    const app = open({ path: PATH, replies });
    await app.user.click(await screen.findByRole('link', { name: 'Escalations 4 to put right' }));
    expect(app.where()).toBe('/states/27?view=escalations');
    const nashik = await row('Nashik');
    expect(nashik.getByText('No Super Admin')).toBeInTheDocument();
    expect(nashik.getByText('Nobody')).toBeInTheDocument();
    expect(nashik.getByRole('link', { name: 'Invite: Super Admin of Nashik' })).toHaveAttribute(
      'href',
      '/staff?view=invites&role=superAdmin&state=27&district=487',
    );
    const haveli = await row('Haveli, Pune');
    expect(haveli.getByText('No Admin')).toBeInTheDocument();
    // Its Super Admin invites an Admin, from the district's page.
    expect(haveli.getByRole('link', { name: 'Open Pune' })).toHaveAttribute(
      'href',
      '/districts/490',
    );
    const pune = await row('Pune');
    expect(pune.getByText('The role of Super Admin ends soon')).toBeInTheDocument();
    expect(pune.getByText('Asha Patil, last day 31 Dec 2026')).toBeInTheDocument();
    expect(pune.getByRole('link', { name: 'Change the last day' })).toHaveAttribute(
      'href',
      '/staff?role=superAdmin',
    );
    const mulshi = await row('Mulshi, Pune');
    expect(mulshi.getByText('The role of Admin ends soon')).toBeInTheDocument();
    expect(mulshi.getByText('No name yet, last day 5 Jan 2027')).toBeInTheDocument();
    expect(mulshi.getByRole('link', { name: 'Open Pune' })).toBeInTheDocument();
  });

  it('with nothing to put right it says so, and the tab has no count', async () => {
    open({ path: `${PATH}?view=escalations` });
    expect(await screen.findByText(/^Nothing to put right/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Escalations' })).toBeInTheDocument();
  });

  it('with identity asleep neither the tab nor the list says that all is well', async () => {
    const app = open({
      path: `${PATH}?view=escalations`,
      replies: { stateStaff: fails(asleep) },
    });
    expect(await screen.findByText('The escalations did not load')).toBeInTheDocument();
    expect(screen.queryByText(/^Nothing to put right/)).not.toBeInTheDocument();
    app.fake.reply('stateStaff', () => Promise.resolve({ superAdmins: [], escalations: [] }));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^Nothing to put right/)).toBeInTheDocument();
  });

  it('whoever only looks at the staff has no invite', async () => {
    open({ path: PATH, replies, permissions: LOOKER });
    const nashik = await row('Nashik');
    expect(await nashik.findByText('No Super Admin')).toBeInTheDocument();
    expect(nashik.queryByRole('link', { name: /^Invite/ })).not.toBeInTheDocument();
  });

  it('a role that the Master made under a State Admin’s has no such tab, not by its address either', async () => {
    const app = openSuperAdmin({ path: `${PATH}?view=escalations`, replies });
    await row('Pune');
    expect(screen.queryByRole('link', { name: /^Escalations/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Super Admins' })).not.toBeInTheDocument();
    expect(app.fake.inputs('stateStaff')).toEqual([]);
  });
});

describe('the Staff page of the app', () => {
  it('is in the nav of whoever appoints, and says whom it has', async () => {
    const app = open({ path: '/districts/490' });
    await row('Haveli');
    await app.user.click(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Staff' }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Staff' })).toBeInTheDocument();
    expect(
      screen.getByText(/^The people whose role you give, in your own area\./),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Nobody yet. Invite someone from the Invites tab.'),
    ).toBeInTheDocument();
  });
});
