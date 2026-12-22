import { logisticsPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { gapLines } from '../src/area-parts.tsx';
import {
  ADMIN_PERMISSIONS,
  FRESH,
  apiError,
  area,
  fails,
  hub,
  openAdmin,
  pageOf,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const REASON = 'Haveli is ready for its first orders.';
const on = { on: true, changedAt: '2026-12-21T06:00:00.000Z', changedBy: 'b'.repeat(24) };
const card = async () => within(await screen.findByRole('region', { name: 'Hub' }));

describe('what a sub-district lacks, in words', () => {
  it('names the short roles, counts the pincodes, and has a line for every gap', () => {
    const short = hub({ short: [{ role: 'hubOperations', has: 0, asked: 1 }] });
    expect(
      gapLines(area({ gaps: ['hubStaffShort', 'pincodesToLook'], pincodesToLook: 12 }), short),
    ).toEqual([
      { gap: 'hubStaffShort', text: "Its hub's staff list is short: Hub Operations 0/1" },
      { gap: 'pincodesToLook', text: '12 pincodes need a look' },
    ]);
    // With no hub at hand (the list of a district), the same line without its roles.
    expect(gapLines(area({ gaps: ['hubStaffShort'] }))).toEqual([
      { gap: 'hubStaffShort', text: "Its hub's staff list is short" },
    ]);
    expect(gapLines(area({ gaps: ['pincodesToLook'], pincodesToLook: 1 }))).toEqual([
      { gap: 'pincodesToLook', text: '1 pincode needs a look' },
    ]);
    expect(gapLines(area({ gaps: ['retired', 'noHub'] })).map(({ text }) => text)).toEqual([
      'Not in the last location import',
      'No hub yet',
    ]);
  });
});

describe('the hub card (D-534 rule 2)', () => {
  it("shows the hub's record, its people by role, and that it is ready", async () => {
    openAdmin();
    const its = await card();
    expect(its.getByText('Off')).toBeInTheDocument();
    expect(its.getByText('Not live')).toBeInTheDocument();
    expect(its.getByText('Everything is in place: it can be turned on.')).toBeInTheDocument();
    expect(its.getByText('Address').nextSibling).toHaveTextContent(
      'Plot 4, Market Yard, Gultekdi, 411037',
    );
    expect(its.getByText('Delivery Partner').nextSibling).toHaveTextContent(
      'owner+dp1@example.com, owner+dp2@example.com',
    );
    // A sub-district's page has one h1, and the hub right under it.
    expect(screen.getByRole('heading', { level: 1, name: 'Haveli' })).toBeInTheDocument();
    expect(its.getByRole('heading', { level: 2, name: 'Hub' })).toBeInTheDocument();
    expect(screen.getByText('Pune, Maharashtra')).toBeInTheDocument();
  });

  it('turns on with a reason and a fresh code, then reads the page again', async () => {
    const app = openAdmin({
      stepUpUntil: null,
      replies: {
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        areaSwitch: () => Promise.resolve(area({ switch: on, live: true })),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Turn on' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn on Haveli' });
    const reason = within(dialog).getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, 'too short');
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    expect(
      await within(dialog).findByText('Write the reason in 10 characters or more.'),
    ).toBeInTheDocument();
    expect(app.fake.inputs('areaSwitch')).toEqual([]);
    await app.user.clear(reason);
    await app.user.type(reason, REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(code).toHaveTextContent('Turn on Haveli');
    await app.user.type(within(code).getByLabelText('Code from your authenticator app'), '123456');
    expect(await screen.findAllByText('Haveli is live now.')).not.toHaveLength(0);
    expect(app.fake.inputs('areaSwitch')).toEqual([
      { params: { subDistrictCode: '4185' }, body: { on: true, reason: REASON } },
    ]);
    await waitFor(() => {
      expect(app.fake.inputs('area')).toHaveLength(2);
    });
  });

  it('says what it lacks instead of asking for a reason, with the way to the pincodes', async () => {
    const app = openAdmin({
      replies: {
        area: () =>
          Promise.resolve(
            pageOf(
              area({ gaps: ['hubStaffShort', 'pincodesToLook'], pincodesToLook: 2 }),
              hub({ short: [{ role: 'hubManager', has: 0, asked: 1 }] }),
            ),
          ),
      },
    });
    const its = await card();
    expect(its.getByText('Before it can be turned on:')).toBeInTheDocument();
    await app.user.click(its.getByRole('button', { name: 'Turn on' }));
    const blocked = await screen.findByRole('dialog', { name: 'Turn on Haveli' });
    expect(blocked).toHaveTextContent('Not ready to turn on');
    expect(blocked).toHaveTextContent("Its hub's staff list is short: Hub Manager 0/1");
    expect(within(blocked).queryByRole('textbox')).toBeNull();
    await app.user.click(within(blocked).getByRole('button', { name: 'Got it' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await app.user.click(its.getByRole('link', { name: '2 pincodes need a look' }));
    expect(app.where()).toBe('/sub-districts/4185?show=look');
  });

  it('stays on with a warning when it falls short, and turns off as a danger', async () => {
    const app = openAdmin({
      replies: {
        area: () =>
          Promise.resolve(
            pageOf(
              area({ switch: on, live: true, gaps: ['hubStaffShort'] }),
              hub({ short: [{ role: 'deliveryPartner', has: 1, asked: 2 }] }),
            ),
          ),
        areaSwitch: () => Promise.resolve(area()),
      },
    });
    const its = await card();
    expect(its.getByText('It stays on, but it falls short:')).toBeInTheDocument();
    expect(
      its.getByText("Its hub's staff list is short: Delivery Partner 1/2"),
    ).toBeInTheDocument();
    await app.user.click(its.getByRole('button', { name: 'Turn off' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn off Haveli' });
    expect(dialog).toHaveTextContent('No new order comes from the pincodes it serves');
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findAllByText('Sub-district turned off')).not.toHaveLength(0);
    expect(app.fake.inputs('areaSwitch')).toEqual([
      { params: { subDistrictCode: '4185' }, body: { on: false, reason: REASON } },
    ]);
  });

  it("keeps the form as it was when no code is given, and shows the server's refusal", async () => {
    const app = openAdmin({
      stepUpUntil: null,
      replies: {
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        areaSwitch: fails(
          apiError(409, 'LOGISTICS_AREA_NOT_READY', 'This sub-district cannot be turned on yet.'),
        ),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Turn on' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn on Haveli' });
    const reason = within(dialog).getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(code).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: "Confirm it's you" })).toBeNull();
    });
    expect(reason).toHaveValue(REASON);
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    const again = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.type(within(again).getByLabelText('Code from your authenticator app'), '123456');
    expect(
      await within(dialog).findByText('This sub-district cannot be turned on yet.'),
    ).toBeInTheDocument();
  });

  it('sets a hub up with its people: a bad line stops it, an empty one is no one', async () => {
    const app = openAdmin({
      replies: {
        area: () => Promise.resolve(pageOf(area({ hub: false, gaps: ['noHub'] }), null)),
        hubSave: () => Promise.resolve(hub({ short: [{ role: 'hubManager', has: 0, asked: 1 }] })),
      },
    });
    const its = await card();
    expect(its.getByText('No hub yet')).toBeInTheDocument();
    await app.user.click(its.getByRole('button', { name: 'Set up the hub' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Set up the hub' }));
    const type = async (name: RegExp, text: string) => {
      await app.user.type(sheet.getByRole('textbox', { name }), text);
    };
    await type(/^Name/, ' Haveli hub ');
    await type(/^Address line 1/, 'Plot 4, Market Yard');
    await type(/^Address line 3/, 'Pune');
    await type(/^Pincode/, '41103');
    await type(/^Phone/, '020 2426');
    await type(/^Hub Operations 1: email/, 'Owner+Ops@example.com');
    await app.user.click(sheet.getByRole('button', { name: 'Add Hub Operations' }));
    await type(/^Hub Operations 2: email/, 'owner+ops@example.com');
    await type(/^Delivery Partner 1: email/, 'not an email');
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await sheet.findByText('Write the six digits of the pincode.')).toBeInTheDocument();
    expect(sheet.getByText('Write the 10 or 11 digits, with no spaces.')).toBeInTheDocument();
    expect(sheet.getByText('This person is in this role already.')).toBeInTheDocument();
    expect(sheet.getByText('Write a whole email address.')).toBeInTheDocument();
    expect(app.fake.inputs('hubSave')).toEqual([]);

    await type(/^Pincode/, '7');
    await app.user.clear(sheet.getByRole('textbox', { name: /^Phone/ }));
    await type(/^Phone/, '02024260000');
    await app.user.click(sheet.getByRole('button', { name: 'Remove Hub Operations 2' }));
    await app.user.clear(sheet.getByRole('textbox', { name: /^Delivery Partner 1: email/ }));
    await type(/^Delivery Partner 1: email/, 'owner+dp1@example.com');
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await screen.findAllByText('Its staff list is still short.')).not.toHaveLength(0);
    expect(app.fake.inputs('hubSave')).toEqual([
      {
        params: { subDistrictCode: '4185' },
        body: {
          name: 'Haveli hub',
          addressLines: ['Plot 4, Market Yard', 'Pune'],
          pincode: '411037',
          phone: '02024260000',
          roster: [
            { role: 'hubOperations', email: 'owner+ops@example.com' },
            { role: 'deliveryPartner', email: 'owner+dp1@example.com' },
          ],
        },
      },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('opens the saved record to edit it', async () => {
    const app = openAdmin({ replies: { hubSave: () => Promise.resolve(hub()) } });
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
    expect(sheet.getByRole('textbox', { name: /^Address line 2/ })).toHaveValue('Gultekdi');
    expect(sheet.getByRole('textbox', { name: /^Delivery Partner 2: email/ })).toHaveValue(
      'owner+dp2@example.com',
    );
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await screen.findAllByText('Hub saved')).not.toHaveLength(0);
    const { roster, addressLines } = hub();
    expect(app.fake.inputs('hubSave')).toEqual([
      expect.objectContaining({
        body: expect.objectContaining({ roster, addressLines }) as unknown,
      }),
    ]);
  });

  it('only shows the hub to a role that can neither switch nor edit it', async () => {
    openAdmin({
      permissions: ADMIN_PERMISSIONS.filter(
        (name) =>
          name !== logisticsPermissions.subDistrictSwitch.name &&
          name !== logisticsPermissions.hubManage.name,
      ),
    });
    const its = await card();
    expect(its.getByText('Haveli hub')).toBeInTheDocument();
    expect(its.queryByRole('button')).toBeNull();
  });

  it('a retired sub-district keeps its record, with no way to edit it', async () => {
    openAdmin({
      replies: { area: () => Promise.resolve(pageOf(area({ gaps: ['retired'] }))) },
    });
    const its = await card();
    expect(its.getByText('Not in the last location import')).toBeInTheDocument();
    expect(its.queryByRole('button', { name: 'Edit' })).toBeNull();
  });
});

describe('the page itself', () => {
  it('a place out of the areas, and an address that is no code, look the same: not found', async () => {
    openAdmin({ replies: { area: fails(apiError(404, 'NOT_FOUND', 'Not found.')) } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });

  it('asks nothing of the server for an address that is no code', async () => {
    const app = openAdmin({ path: '/sub-districts/haveli' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
    expect(app.fake.inputs('area')).toEqual([]);
  });

  it('offers a page that failed again, and "Refresh" reads the page and its list', async () => {
    const app = openAdmin({
      replies: { area: fails(apiError(500, 'INTERNAL', 'Something went wrong.')) },
    });
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 5_000 });
    app.fake.reply('area', () => Promise.resolve(pageOf()));
    await app.user.click(again);
    await card();
    const before = app.fake.inputs('area').length;
    await screen.findByRole('grid', { name: 'Pincodes' });
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(app.fake.inputs('area')).toHaveLength(before + 1);
    });
    expect(app.fake.inputs('areaPincodes')).toHaveLength(2);
  });
});
