import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';
import { logisticsPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { turnOffEffect } from '../src/district.tsx';
import {
  CLOSING,
  FRESH,
  MASTERS_OWN,
  MULSHI,
  OFF,
  ON,
  PERMISSIONS,
  apiError,
  district,
  fails,
  openSuperAdmin,
  pageOf,
  state,
  sub,
  warehouse,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout, and so no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const REASON = 'Pune is ready for its first orders.';
const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.');
const card = async () => within(await screen.findByRole('region', { name: 'Warehouse' }));
const row = async (name: string) => within(await screen.findByRole('row', { name }));

describe('what turning a district off does, before it is saved (D-537 rule 2)', () => {
  it('counts the live sub-districts that stop, and names the state that goes off with it', () => {
    expect(turnOffEffect(state({ on: true, districtsOn: 2 }), 0)).toEqual([]);
    expect(turnOffEffect(state({ on: true, districtsOn: 2 }), 1)).toEqual([
      'New orders stop in its 1 live sub-district.',
    ]);
    expect(turnOffEffect(state({ on: true, districtsOn: 1 }), 3)).toEqual([
      'New orders stop in its 3 live sub-districts.',
      'It is the last district on in Maharashtra, so the state goes off with it.',
    ]);
    // A state that is off has nothing to turn off.
    expect(turnOffEffect(state({ on: false, districtsOn: 1 }), 0)).toEqual([]);
  });
});

describe('the warehouse card (D-537 rule 2)', () => {
  it("shows the warehouse's record and people, and that the district is ready", async () => {
    openSuperAdmin();
    const its = await card();
    expect(screen.getByRole('heading', { level: 1, name: 'Pune' })).toBeInTheDocument();
    expect(screen.getByText('Maharashtra')).toBeInTheDocument();
    expect(its.getByText('Off')).toBeInTheDocument();
    expect(its.getByText('Everything is in place: it can be turned on.')).toBeInTheDocument();
    expect(its.getByText('Address').nextSibling).toHaveTextContent('Plot 9, Chakan, 410501');
    expect(its.getByText('Returns QC').nextSibling).toHaveTextContent('owner+qc@example.com');
  });

  it('AC-SUPER_ADMIN-3: turns on with a reason and a fresh code, on the same page', async () => {
    const app = openSuperAdmin({
      stepUpUntil: null,
      replies: {
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        districtSwitch: () => Promise.resolve(district({ switch: ON })),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Turn on' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Turn on Pune' }));
    // Only turning off has an effect to warn of.
    expect(dialog.queryByText('What it does now')).toBeNull();
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Turn on' }));
    const code = within(await screen.findByRole('dialog', { name: "Confirm it's you" }));
    await app.user.type(code.getByLabelText('Code from your authenticator app'), '123456');
    expect(await screen.findAllByText('Pune is not live now.')).not.toHaveLength(0);
    expect(app.fake.inputs('districtSwitch')).toEqual([
      { params: { districtCode: '490' }, body: { on: true, reason: REASON } },
    ]);
    expect(app.where()).toBe('/districts/490');
    await waitFor(() => {
      expect(app.fake.inputs('areaDistrict')).toHaveLength(2);
    });
  });

  it('AC-SUPER_ADMIN-1: says what is missing instead of asking for a reason', async () => {
    const app = openSuperAdmin({
      replies: {
        areaDistrict: () =>
          Promise.resolve(
            pageOf({
              district: district({
                subDistrictsOn: 0,
                gaps: ['warehouseStaffShort', 'noSubDistrictOn'],
              }),
              warehouse: warehouse({ short: [{ role: 'pickPack', has: 0, asked: 1 }] }),
            }),
          ),
      },
    });
    const its = await card();
    expect(its.getByText('Before it can be turned on:')).toBeInTheDocument();
    await app.user.click(its.getByRole('button', { name: 'Turn on' }));
    const blocked = await screen.findByRole('dialog', { name: 'Turn on Pune' });
    expect(blocked).toHaveTextContent('Not ready to turn on');
    expect(blocked).toHaveTextContent("The warehouse's staff list is short: Pick-Pack 0/1");
    expect(blocked).toHaveTextContent('No sub-district is on');
    expect(within(blocked).queryByRole('textbox')).toBeNull();
  });

  it('AC-SUPER_ADMIN-4: warns what goes off with it before it turns off, and stays live till then', async () => {
    const app = openSuperAdmin({
      replies: {
        areaDistrict: () =>
          Promise.resolve(
            pageOf({
              district: district({ switch: ON, live: true }),
              state: state({ on: true, districtsOn: 1 }),
              subDistricts: [sub({ live: true }), MULSHI],
            }),
          ),
        districtSwitch: () => Promise.resolve(district({ switch: CLOSING })),
      },
    });
    const its = await card();
    expect(its.getByText('Its sub-districts that are on take orders.')).toBeInTheDocument();
    await app.user.click(its.getByRole('button', { name: 'Turn off' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Turn off Pune' }));
    expect(dialog.getByText('What it does now')).toBeInTheDocument();
    expect(dialog.getByText('New orders stop in its 1 live sub-district.')).toBeInTheDocument();
    expect(dialog.getByText(/the state goes off with it/)).toBeInTheDocument();
    expect(dialog.getByText('No open orders or returns here.')).toBeInTheDocument();
    expect(dialog.getByText(/It closes for 30 minutes first/)).toBeInTheDocument();
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Turn off' }));
    expect(await screen.findAllByText('District is closing')).not.toHaveLength(0);
    expect(app.fake.inputs('districtSwitch')).toEqual([
      { params: { districtCode: '490' }, body: { on: false, reason: REASON } },
    ]);
  });

  it('D-541 rule 5: while it is closing says till when, and is kept open even with something missing', async () => {
    const app = openSuperAdmin({
      replies: {
        areaDistrict: () =>
          Promise.resolve(
            pageOf({
              district: district({
                switch: CLOSING,
                open: { orders: 2, returns: 1 },
                gaps: ['warehouseStaffShort'],
              }),
              warehouse: warehouse({ short: [{ role: 'pickPack', has: 0, asked: 1 }] }),
            }),
          ),
        districtSwitch: () => Promise.resolve(district({ switch: ON, live: true })),
      },
    });
    const its = await card();
    expect(its.getByText('Closing')).toBeInTheDocument();
    expect(its.getByText(/2 orders and 1 return are still open here\./)).toBeInTheDocument();
    expect(its.queryByText('Before it can be turned on:')).toBeNull();
    await app.user.click(its.getByRole('button', { name: 'Keep it open' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Keep Pune open' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Keep it open' }));
    expect(await screen.findAllByText('District kept open')).not.toHaveLength(0);
    expect(app.fake.inputs('districtSwitch')).toEqual([
      { params: { districtCode: '490' }, body: { on: true, reason: REASON } },
    ]);
  });

  it('is on and waits for its state', async () => {
    openSuperAdmin({
      replies: {
        areaDistrict: () => Promise.resolve(pageOf({ district: district({ switch: ON }) })),
      },
    });
    expect((await card()).getByText('It goes live when its state is on too.')).toBeInTheDocument();
  });

  it('sets a warehouse up with its own roles, and stops a pincode of another state', async () => {
    const issue = 'This pincode is in Karnataka, not in Maharashtra.';
    const app = openSuperAdmin({
      replies: {
        areaDistrict: () =>
          Promise.resolve(
            pageOf({
              district: district({ warehouse: false, gaps: ['noWarehouse'] }),
              warehouse: null,
            }),
          ),
        warehouseSave: fails(
          apiError(
            422,
            'LOGISTICS_SITE_PINCODE_STATE',
            'The pincode of this warehouse is in another state.',
            { issues: [{ path: 'pincode', message: issue }] },
          ),
        ),
        pincodePlaces: ({ params }: { params: { pincode: string } }) =>
          Promise.resolve({
            pincode: params.pincode,
            known: true,
            states: [{ state: { code: 29, name: 'Karnataka' }, subDistricts: [] }],
          }),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Set up the warehouse' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Set up the warehouse' }));
    // Pasted: typed, each key is a render of the whole form, too slow for a slow machine.
    const fill = async (name: RegExp, text: string) => {
      await app.user.clear(sheet.getByRole('textbox', { name }));
      await app.user.paste(text);
    };
    await fill(/^Name/, 'Pune warehouse');
    await fill(/^Address line 1/, 'Plot 9, Chakan');
    await fill(/^Phone/, '02135250000');
    await fill(/^Receiving 1: email/, 'owner+rc@example.com');
    await fill(/^Pincode/, '560001');
    expect(
      await sheet.findByText(
        '560001 is in Karnataka. The address of this warehouse is in Maharashtra.',
      ),
    ).toBeInTheDocument();
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    // Under its field, and in the form's list of what is wrong.
    expect(await sheet.findByRole('link', { name: issue })).toBeInTheDocument();
    expect(sheet.getByRole('textbox', { name: /^Pincode/ })).toHaveAccessibleDescription(issue);

    app.fake.reply('warehouseSave', () => Promise.resolve(warehouse()));
    await fill(/^Pincode/, '410501');
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await screen.findAllByText('Warehouse saved')).not.toHaveLength(0);
    expect(app.fake.inputs('warehouseSave').at(-1)).toEqual({
      params: { districtCode: '490' },
      body: {
        name: 'Pune warehouse',
        addressLines: ['Plot 9, Chakan'],
        pincode: '410501',
        phone: '02135250000',
        roster: [{ role: 'receiving', email: 'owner+rc@example.com' }],
        // It was not there when the form was opened.
        seen: null,
      },
    });
  });

  it('a warehouse that someone else changed while its form was open is loaded, never written over', async () => {
    const message = 'Someone changed this warehouse after you opened it, so nothing was saved.';
    const theirs = warehouse({ phone: '02135259999', updatedAt: '2026-12-22T07:00:00.000Z' });
    const app = openSuperAdmin({
      replies: { warehouseSave: fails(apiError(409, 'CONFLICT', message)) },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit the warehouse' }));
    app.fake.reply('areaDistrict', () => Promise.resolve(pageOf({ warehouse: theirs })));
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await sheet.findByText(message)).toBeInTheDocument();
    await app.user.click(sheet.getByRole('button', { name: 'Load the new values' }));
    expect(sheet.getByRole('textbox', { name: /^Phone/ })).toHaveValue('02135259999');
    app.fake.reply('warehouseSave', () => Promise.resolve(theirs));
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await screen.findAllByText('Warehouse saved')).not.toHaveLength(0);
    expect(
      (app.fake.inputs('warehouseSave') as { body: { seen: string } }[]).map(
        ({ body }) => body.seen,
      ),
    ).toEqual([warehouse().updatedAt, theirs.updatedAt]);
  });

  it('its forms close on the answer, however long the page takes to be read again', async () => {
    const updatedAt = '2026-12-22T07:00:00.000Z';
    const app = openSuperAdmin({
      replies: {
        warehouseSave: () => Promise.resolve(warehouse({ name: 'Chakan Two', updatedAt })),
        districtSwitch: () => Promise.resolve(district({ switch: ON, live: true })),
      },
    });
    const its = await card();
    app.fake.reply('areaDistrict', () => new Promise(() => undefined));
    app.fake.reply('deliveryDistrict', () => new Promise(() => undefined));
    const save = async () => {
      await app.user.click(its.getByRole('button', { name: 'Edit' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Edit the warehouse' }));
      await app.user.click(sheet.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    };
    await save();
    expect(its.getByText('Name').nextSibling).toHaveTextContent('Chakan Two');
    // A form opened again at once is of the record just saved.
    await save();
    expect(
      (app.fake.inputs('warehouseSave') as { body: { seen: string } }[]).map(
        ({ body }) => body.seen,
      ),
    ).toEqual([warehouse().updatedAt, updatedAt]);

    await app.user.click(its.getByRole('button', { name: 'Turn on' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Turn on Pune' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(its.getByText('Live')).toBeInTheDocument();
  });

  it('stays while the record is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const app = openSuperAdmin({ replies: { warehouseSave: held.reply } });
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const name = 'Edit the warehouse';
    await screen.findByRole('dialog', { name });
    await expectDialogHeld({ user: app.user, name, send: 'Save', held, error: asleep });
  });

  it('D-548: is archived once the district is off, after a yes, and can be set up anew', async () => {
    const app = openSuperAdmin({ replies: { warehouseArchive: () => Promise.resolve(undefined) } });
    await app.user.click((await card()).getByRole('button', { name: 'Archive' }));
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'Archive Pune warehouse?' }),
    );
    expect(dialog.getByText(/Pune can have a new warehouse after it\.$/)).toBeInTheDocument();
    expect(app.fake.inputs('warehouseArchive')).toEqual([]);
    // The page is read again behind it: the warehouse goes at once, however long that takes.
    app.fake.reply('areaDistrict', () => new Promise(() => undefined));
    await app.user.click(dialog.getByRole('button', { name: 'Archive' }));
    expect(await screen.findAllByText('Warehouse archived')).not.toHaveLength(0);
    expect(app.fake.inputs('warehouseArchive')).toEqual([
      { params: { districtCode: '490' }, body: { id: warehouse().id } },
    ]);
    const its = await card();
    expect(its.getByText('No main warehouse yet')).toBeInTheDocument();
    expect(its.queryByText('Pune warehouse')).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toHaveTextContent('No main warehouse yet');
    });
    expect(its.getByRole('button', { name: 'Set up the warehouse' })).toBeInTheDocument();
  });

  it('D-548: says why it was not archived, and is not offered while the district is on or closing', async () => {
    const why = "Turn the district's switch off before its warehouse is archived.";
    const app = openSuperAdmin({
      replies: { warehouseArchive: fails(apiError(409, 'LOGISTICS_AREA_SWITCH_ON', why)) },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Archive' }));
    const dialog = within(await screen.findByRole('alertdialog'));
    app.fake.reply('areaDistrict', () =>
      Promise.resolve(pageOf({ district: district({ switch: ON }) })),
    );
    await app.user.click(dialog.getByRole('button', { name: 'Archive' }));
    expect(await screen.findAllByText(why)).not.toHaveLength(0);
    const its = await card();
    expect(await its.findByRole('button', { name: 'Turn off' })).toBeInTheDocument();
    expect(its.queryByRole('button', { name: 'Archive' })).toBeNull();
    app.fake.reply('areaDistrict', () =>
      Promise.resolve(pageOf({ district: district({ switch: CLOSING }) })),
    );
    await app.readAgain('areaDistrict');
    expect(await its.findByRole('button', { name: 'Keep it open' })).toBeInTheDocument();
    expect(its.queryByRole('button', { name: 'Archive' })).toBeNull();
  });

  it('only shows the warehouse to a role that can neither switch nor edit it', async () => {
    openSuperAdmin({
      permissions: PERMISSIONS.filter(
        (name) =>
          name !== logisticsPermissions.districtSwitch.name &&
          name !== logisticsPermissions.warehouseManage.name,
      ),
    });
    const its = await card();
    expect(its.getByText('Pune warehouse')).toBeInTheDocument();
    expect(its.queryByRole('button')).toBeNull();
  });

  it('a retired district keeps its record, with no way to edit it', async () => {
    openSuperAdmin({
      replies: {
        areaDistrict: () => Promise.resolve(pageOf({ district: district({ gaps: ['retired'] }) })),
      },
    });
    const its = await card();
    expect(its.getByText('Not in the last location import')).toBeInTheDocument();
    expect(its.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(its.queryByRole('button', { name: 'Archive' })).toBeNull();
  });
});

describe('the sub-districts of a district (D-022, D-537 rules 2 and 4)', () => {
  it("lists each with its switch, what its hub still needs and the switch's last change", async () => {
    const app = openSuperAdmin();
    const haveli = await row('Haveli');
    expect(haveli.getByText('On')).toBeInTheDocument();
    expect(haveli.getByText('Nothing')).toBeInTheDocument();
    expect(haveli.getByText(/21 Dec 2026.*You/)).toBeInTheDocument();
    const mulshi = await row('Mulshi');
    expect(
      mulshi.getByText("Its hub's staff list is short: Delivery Partner 1/2"),
    ).toBeInTheDocument();
    expect(mulshi.getByText('25 pincodes need a look')).toBeInTheDocument();
    expect(mulshi.getByText('Never changed')).toBeInTheDocument();
    // Off, it is only what is left to do.
    expect(mulshi.queryByText('Warning:')).toBeNull();
    expect(screen.getByText('1 of 2 on.')).toBeInTheDocument();

    await app.user.click(screen.getByRole('link', { name: 'Falls short 1 sub-districts' }));
    expect(app.where()).toBe('/districts/490?show=short');
    expect(screen.queryByRole('row', { name: 'Haveli' })).toBeNull();
    expect(mulshi.getByRole('link', { name: 'Mulshi' })).toHaveAttribute(
      'href',
      '/sub-districts/4186',
    );
  });

  it('a hub that is on and falls short is a warning, in words too', async () => {
    openSuperAdmin({
      replies: {
        areaDistrict: () =>
          Promise.resolve(
            pageOf({
              subDistricts: [sub({ gaps: ['noHub'], hub: false }), sub({ code: 1, name: 'Bhor' })],
            }),
          ),
      },
    });
    expect((await row('Haveli')).getByText('Warning:')).toBeInTheDocument();
  });

  it('says so when none falls short, and when there is none', async () => {
    const app = openSuperAdmin({
      path: '/districts/490?show=short',
      replies: { areaDistrict: () => Promise.resolve(pageOf({ subDistricts: [sub()] })) },
    });
    expect(await screen.findAllByText('Every sub-district has all it needs.')).not.toHaveLength(0);
    app.fake.reply('areaDistrict', () => Promise.resolve(pageOf({ subDistricts: [] })));
    await app.user.click(screen.getByRole('link', { name: 'All' }));
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findAllByText('This district has no sub-district.')).not.toHaveLength(0);
  });
});

describe('the page itself', () => {
  it('opens the only district at once, with no way to another', async () => {
    const app = openSuperAdmin({ path: '/' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Pune' })).toBeInTheDocument();
    expect(app.where()).toBe('/districts/490');
    expect(screen.queryByRole('link', { name: 'Change the district' })).toBeNull();
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'District',
      }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('a wider role goes back to the districts of the state', async () => {
    openSuperAdmin({
      replies: { myAreas: () => Promise.resolve({ wide: true, subDistricts: [] }) },
    });
    expect(await screen.findByRole('link', { name: 'Change the district' })).toHaveAttribute(
      'href',
      '/?state=27',
    );
  });

  it('AC-SUPER_ADMIN-2: a district out of the areas and one that is no code are both not found', async () => {
    openSuperAdmin({
      replies: { areaDistrict: fails(apiError(404, 'NOT_FOUND', 'Not found.')) },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });

  it('asks nothing of the server for an address that is no code', async () => {
    const app = openSuperAdmin({ path: '/districts/pune' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
    expect(app.fake.inputs('areaDistrict')).toEqual([]);
  });

  it('D-538 rule 1: shows how the district is delivered to, read only, and refreshes it', async () => {
    // Even an account with the right has no way here: the change is in the Master app alone.
    const app = openSuperAdmin({ permissions: [...PERMISSIONS, MASTERS_OWN] });
    const its = within(await screen.findByRole('region', { name: 'Delivery' }));
    expect((await its.findByText('2 working days after its trip')).nextSibling).toHaveTextContent(
      'Set here',
    );
    expect(its.getByText('₹49, free from ₹499').nextSibling).toHaveTextContent('From India');
    expect(its.getByText(/arrives on 24 Dec 2026\.$/)).toBeInTheDocument();
    expect(its.queryByRole('button')).toBeNull();
    expect(app.fake.inputs('deliveryDistrict')).toEqual([{ params: { districtCode: '490' } }]);
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryDistrict')).toHaveLength(2);
    });
  });

  it('keeps the page and an open form when reading again fails, with a way to try again', async () => {
    const app = openSuperAdmin();
    await app.user.click((await card()).getByRole('button', { name: 'Turn on' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Turn on Pune' }));
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, REASON);
    app.fake.reply('areaDistrict', fails(asleep));
    await app.readAgain('areaDistrict');
    expect(await screen.findByText('This district did not load again')).toBeInTheDocument();
    expect(reason).toBeInTheDocument();
    expect(reason).toHaveValue(REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(
      screen.getByText('What you see is from before. Logistics is asleep.'),
    ).toBeInTheDocument();
    expect(await card()).toBeDefined();
    app.fake.reply('areaDistrict', () => Promise.resolve(pageOf()));
    await app.user.click(again);
    await waitFor(() => {
      expect(screen.queryByText('This district did not load again')).toBeNull();
    });
  });

  it('a district that left the areas while it was open is not found any more', async () => {
    const app = openSuperAdmin();
    await card();
    app.fake.reply('areaDistrict', fails(apiError(404, 'NOT_FOUND', 'Not found.')));
    await app.readAgain('areaDistrict');
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });

  it('offers a page that failed again', async () => {
    const app = openSuperAdmin({
      replies: { areaDistrict: fails(apiError(500, 'INTERNAL', 'Something went wrong.')) },
    });
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 5_000 });
    app.fake.reply('areaDistrict', () => Promise.resolve(pageOf()));
    await app.user.click(again);
    expect(await card()).toBeDefined();
  });

  it("a sub-district's page leads up to its district, its hub read only (D-537 rule 3)", async () => {
    openSuperAdmin({
      path: '/sub-districts/4185',
      replies: {
        area: () =>
          Promise.resolve({
            subDistrict: sub({ switch: OFF, hub: false, gaps: ['noHub'] }),
            district: { code: 490, name: 'Pune' },
            state: { code: 27, name: 'Maharashtra' },
            hub: null,
          }),
        areaPincodes: () => Promise.resolve({ items: [] }),
      },
    });
    expect(await screen.findByRole('link', { name: 'Pune' })).toHaveAttribute(
      'href',
      '/districts/490',
    );
    expect(screen.getByText(/Its Admin sets the hub up/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Set up the hub' })).toBeNull();
  });
});
