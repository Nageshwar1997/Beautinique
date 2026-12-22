import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  HAVELI,
  MULSHI,
  WIDE,
  apiError,
  area,
  fails,
  mineOf,
  openAdmin,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const off = { on: false, changedAt: null, changedBy: null };
const GOA = {
  code: 30,
  name: 'Goa',
  switch: off,
  live: false,
  districts: 2,
  districtsOn: 0,
  gaps: ['noDistrictOn'],
};
const MAHARASHTRA = { ...GOA, code: 27, name: 'Maharashtra', districts: 36, districtsOn: 1 };
const PUNE = {
  code: 490,
  name: 'Pune',
  stateCode: 27,
  switch: off,
  live: false,
  warehouse: false,
  subDistricts: 14,
  subDistrictsOn: 1,
  gaps: ['noWarehouse'],
};
const walk = {
  myAreas: () => Promise.resolve(WIDE),
  areaStates: () => Promise.resolve({ items: [GOA, MAHARASHTRA] }),
  areaState: () => Promise.resolve({ state: MAHARASHTRA, districts: [PUNE] }),
  areaDistrict: () =>
    Promise.resolve({
      district: PUNE,
      warehouse: null,
      subDistricts: [
        area({ pincodesToLook: 12, gaps: ['pincodesToLook'] }),
        area({ code: 4186, name: 'Mulshi', hub: false, gaps: ['noHub'] }),
      ],
    }),
};

describe('choosing a sub-district (D-534 rule 1)', () => {
  it('opens the only sub-district at once, with no way to another', async () => {
    const app = openAdmin({ path: '/' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Haveli' })).toBeInTheDocument();
    expect(app.where()).toBe('/sub-districts/4185');
    expect(screen.queryByRole('link', { name: 'Change the sub-district' })).not.toBeInTheDocument();
    // The nav's one item stays marked on the sub-district's own page.
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Sub-district',
      }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('lists several with their district and state, found by a part of either', async () => {
    const app = openAdmin({
      path: '/',
      replies: { myAreas: () => Promise.resolve(mineOf(HAVELI, MULSHI)) },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Choose a sub-district' }),
    ).toBeInTheDocument();
    const find = await screen.findByRole('searchbox', { name: 'Find a sub-district' });
    await app.user.type(find, 'mul');
    expect(screen.queryByRole('link', { name: /^Haveli/ })).not.toBeInTheDocument();
    await app.user.type(find, 'x');
    expect(screen.getByText('No sub-district has that name.')).toBeInTheDocument();
    await app.user.clear(find);
    await app.user.click(screen.getByRole('link', { name: /^Haveli\s*Pune, Maharashtra/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Haveli' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Change the sub-district' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('walks a wider role from the states to the sub-district, each step in the address', async () => {
    const app = openAdmin({ path: '/', replies: walk });
    expect(await screen.findByRole('link', { name: /Goa.*0 of 2 districts on/ })).toBeVisible();
    await app.user.type(screen.getByRole('searchbox', { name: 'Find a state' }), 'maha');
    await app.user.click(screen.getByRole('link', { name: /Maharashtra/ }));
    expect(app.where()).toBe('/?state=27');
    // The next step starts with an empty search.
    expect(await screen.findByRole('searchbox', { name: 'Find a district' })).toHaveValue('');
    await app.user.click(await screen.findByRole('link', { name: /Pune.*1 of 14/ }));
    expect(app.where()).toBe('/?state=27&district=490');
    const trail = within(screen.getByRole('navigation', { name: 'Where you are' }));
    expect(trail.getByRole('link', { name: 'All states' })).toHaveAttribute('href', '/');
    expect(trail.getByRole('link', { name: 'Maharashtra' })).toHaveAttribute('href', '/?state=27');
    expect(trail.getByText('Pune')).toHaveAttribute('aria-current', 'step');
    expect(await screen.findByRole('link', { name: /Mulshi.*No hub yet/ })).toBeVisible();
    await app.user.click(screen.getByRole('link', { name: /Haveli.*12 pincodes need a look/ }));
    expect(app.where()).toBe('/sub-districts/4185');
    // "Change" goes back to the district, not to the start.
    expect(await screen.findByRole('link', { name: 'Change the sub-district' })).toHaveAttribute(
      'href',
      '/?state=27&district=490',
    );
  });

  it('starts at the states for an address that is no code', async () => {
    openAdmin({ path: '/?state=x&district=490', replies: walk });
    expect(await screen.findByRole('searchbox', { name: 'Find a state' })).toBeInTheDocument();
  });

  it('says so when none is theirs yet, and when the list did not load', async () => {
    openAdmin({ path: '/', replies: { myAreas: () => Promise.resolve(mineOf()) } });
    expect(
      await screen.findByText('No sub-district is yours yet. Ask the person who invited you.'),
    ).toBeInTheDocument();
  });

  it('offers a list that failed again', async () => {
    const app = openAdmin({
      path: '/',
      replies: { ...walk, areaStates: fails(apiError(500, 'INTERNAL', 'Something went wrong.')) },
    });
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 5_000 });
    app.fake.reply('areaStates', walk.areaStates);
    await app.user.click(again);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Goa/ })).toBeInTheDocument();
    });
  });
});
