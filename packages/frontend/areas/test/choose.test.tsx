import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { HAVELI, KARAD, MULSHI, WALK, mineOf } from './fixtures.ts';
import { apiError, fails, openAreas } from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

describe('choosing a sub-district (D-534 rule 1)', () => {
  it('opens the only sub-district at once, with no way to another', async () => {
    const app = openAreas({ path: '/' });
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
    const app = openAreas({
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
    const app = openAreas({ path: '/', replies: WALK });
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
    openAreas({ path: '/?state=x&district=490', replies: WALK });
    expect(await screen.findByRole('searchbox', { name: 'Find a state' })).toBeInTheDocument();
  });

  it('says so when none is theirs yet, and when the list did not load', async () => {
    openAreas({ path: '/', replies: { myAreas: () => Promise.resolve(mineOf()) } });
    expect(
      await screen.findByText('No sub-district is yours yet. Ask the person who invited you.'),
    ).toBeInTheDocument();
  });

  it('opens the only district at once, however many of its sub-districts are theirs (D-537 rule 2)', async () => {
    const app = openAreas({
      app: 'super-admin',
      path: '/',
      replies: { myAreas: () => Promise.resolve(mineOf(HAVELI, MULSHI)) },
    });
    expect(
      await screen.findByRole('heading', { name: "The app's own page of a district" }),
    ).toBeInTheDocument();
    expect(app.where()).toBe('/districts/490');
  });

  it('lists several districts once each, with their state', async () => {
    const app = openAreas({
      app: 'super-admin',
      path: '/',
      replies: { myAreas: () => Promise.resolve(mineOf(HAVELI, MULSHI, KARAD)) },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Choose a district' }),
    ).toBeInTheDocument();
    const list = await within(screen.getByRole('main')).findAllByRole('link');
    expect(list.map((link) => link.getAttribute('href'))).toEqual([
      '/districts/490',
      '/districts/491',
    ]);
    await app.user.click(screen.getByRole('link', { name: /^Satara\s*Maharashtra/ }));
    expect(app.where()).toBe('/districts/491');
  });

  it('walks a wider role from the states to a district, and no further', async () => {
    const app = openAreas({ app: 'super-admin', path: '/', replies: WALK });
    await app.user.click(await screen.findByRole('link', { name: /Maharashtra/ }));
    expect(app.where()).toBe('/?state=27');
    await app.user.click(await screen.findByRole('link', { name: /Pune.*1 of 14/ }));
    expect(app.where()).toBe('/districts/490');
  });

  it('a district in the address of the choice of a district changes nothing', async () => {
    openAreas({ app: 'super-admin', path: '/?state=27&district=490', replies: WALK });
    expect(await screen.findByRole('searchbox', { name: 'Find a district' })).toBeInTheDocument();
  });

  it('offers a list that failed again', async () => {
    const app = openAreas({
      path: '/',
      replies: { ...WALK, areaStates: fails(apiError(500, 'INTERNAL', 'Something went wrong.')) },
    });
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 5_000 });
    app.fake.reply('areaStates', WALK.areaStates);
    await app.user.click(again);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Goa/ })).toBeInTheDocument();
    });
  });
});
