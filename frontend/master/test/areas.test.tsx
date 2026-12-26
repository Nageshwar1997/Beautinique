import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';
import {
  DEFAULT_DELIVERY_TERMS,
  logisticsPermissions,
  type DeliverySettings,
  type DistrictArea,
  type StateArea,
  type SubDistrictArea,
  type WaitlistSummary,
} from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { apiError, fails, openMaster, OWNER_PERMISSIONS, sessionOf } from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout, and so no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const SELF = sessionOf().accountId;
const HOUR = 3_600_000;
// A code given a moment ago: the step-up holds for the whole test.
const FRESH = new Date(Date.now() + HOUR).toISOString();
const REASON = 'Pune is ready for its first orders.';
const off = { on: false, changedAt: null, changedBy: null, closing: null };
const on = { on: true, changedAt: '2026-12-21T06:00:00.000Z', changedBy: SELF, closing: null };
const closing = {
  ...on,
  on: false,
  closing: { since: '2026-12-21T06:00:00.000Z', offFrom: '2026-12-21T06:30:00.000Z' },
};
const NONE_OPEN = { orders: 0, returns: 0 };
const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.');

const state = (overrides: Partial<StateArea> = {}): StateArea => ({
  code: 27,
  name: 'Maharashtra',
  switch: off,
  live: false,
  districts: 36,
  districtsOn: 1,
  open: NONE_OPEN,
  gaps: [],
  ...overrides,
});

const goa = state({ code: 30, name: 'Goa', districts: 2, districtsOn: 0, gaps: ['noDistrictOn'] });
const STATES = { items: [goa, state()] };

const pune: DistrictArea = {
  code: 490,
  name: 'Pune',
  stateCode: 27,
  switch: on,
  live: false,
  warehouse: true,
  subDistricts: 14,
  subDistrictsOn: 1,
  hubs: 1,
  waiting: 12,
  open: NONE_OPEN,
  gaps: [],
};
const satara: DistrictArea = {
  ...pune,
  code: 491,
  name: 'Satara',
  switch: off,
  warehouse: false,
  subDistricts: 11,
  subDistrictsOn: 0,
  hubs: 0,
  waiting: 1,
  gaps: ['noWarehouse', 'noSubDistrictOn'],
};
const DISTRICTS = { state: state(), districts: [pune, satara] };

const PLAN_PAGE = {
  plan: {
    hub: { hubManager: 1, hubOperations: 1, deliveryPartner: 2 },
    warehouse: { warehouseManager: 1, receiving: 1, pickPack: 1, returnsQc: 1 },
  },
  changedAt: null,
  changedBy: null,
  liveHubs: [
    {
      subDistrictCode: 4185,
      name: 'Haveli hub',
      has: { hubManager: 1, hubOperations: 1, deliveryPartner: 2 },
    },
  ],
  liveWarehouses: [
    {
      districtCode: 490,
      name: 'Pune warehouse',
      has: { warehouseManager: 1, receiving: 1, pickPack: 1, returnsQc: 1 },
    },
  ],
};

describe('the Areas page (D-529)', () => {
  it('lists the states with their switch, whether live, the districts on and what they lack', async () => {
    const app = openMaster({
      path: '/areas',
      replies: { areaStates: () => Promise.resolve(STATES) },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Areas' })).toBeInTheDocument();
    const table = await screen.findByRole('grid', { name: 'States' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('GoaNo district is onOffNot live0 of 2Never changed'),
      expect.stringContaining('MaharashtraOffNot live1 of 36Never changed'),
    ]);
    expect(await screen.findByText('0 of 2 states live.')).toBeInTheDocument();
    // A name typed finds the state; one that is no state says so.
    await app.user.type(screen.getByRole('searchbox', { name: 'Find a state' }), 'maha');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    await app.user.type(screen.getByRole('searchbox', { name: 'Find a state' }), 'x');
    expect(await screen.findAllByText('No state has that name.')).not.toHaveLength(0);
  });

  it('turns a state on with a reason and a fresh code, then reads the states again', async () => {
    const app = openMaster({
      path: '/areas',
      replies: {
        areaStates: () => Promise.resolve(STATES),
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        areaStateSwitch: () => Promise.resolve(state({ switch: on, live: true })),
      },
    });
    await app.user.click(
      within(await screen.findByRole('grid', { name: 'States' })).getByRole('button', {
        name: 'Turn on Maharashtra',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Turn on Maharashtra' });
    const reason = within(dialog).getByRole('textbox', { name: /Reason/ });
    expect(reason).toBeRequired();
    await app.user.type(reason, 'too short');
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    expect(
      await within(dialog).findByText('Write the reason in 10 characters or more.'),
    ).toBeInTheDocument();
    expect(app.fake.inputs('areaStateSwitch')).toEqual([]);
    await app.user.clear(reason);
    await app.user.type(reason, REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(code).toHaveTextContent('Turn on Maharashtra');
    await app.user.type(within(code).getByLabelText('Code from your authenticator app'), '123456');
    expect(await screen.findAllByText('Maharashtra is live now.')).not.toHaveLength(0);
    expect(app.fake.inputs('areaStateSwitch')).toEqual([
      { params: { stateCode: '27' }, body: { on: true, reason: REASON } },
    ]);
    await waitFor(() => {
      expect(app.fake.inputs('areaStates')).toHaveLength(2);
    });
  });

  it('a state and the staff list change on the answer, however long the reads take', async () => {
    const never = () => new Promise(() => undefined);
    const app = openMaster({
      path: '/areas',
      stepUpUntil: FRESH,
      replies: {
        areaStates: () => Promise.resolve(STATES),
        areaStateSwitch: () => Promise.resolve(state({ switch: on, live: true })),
        staffPlan: () => Promise.resolve(PLAN_PAGE),
        staffPlanChange: () =>
          Promise.resolve({
            ...PLAN_PAGE,
            plan: { ...PLAN_PAGE.plan, hub: { ...PLAN_PAGE.plan.hub, deliveryPartner: 3 } },
            changedAt: '2026-12-21T06:00:00.000Z',
            changedBy: SELF,
          }),
      },
    });
    const send = async (name: string, button: string) => {
      const dialog = within(await screen.findByRole('dialog', { name }));
      await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
      await app.user.click(dialog.getByRole('button', { name: button }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    };
    const states = within(await screen.findByRole('grid', { name: 'States' }));
    app.fake.reply('areaStates', never);
    await app.user.click(states.getByRole('button', { name: 'Turn on Maharashtra' }));
    await send('Turn on Maharashtra', 'Turn on');
    expect(states.getByRole('button', { name: 'Turn off Maharashtra' })).toBeInTheDocument();

    await app.user.click(screen.getByRole('link', { name: 'Staff list' }));
    const hub = within(await screen.findByRole('region', { name: 'Each hub' }));
    app.fake.reply('staffPlan', never);
    await app.user.click(screen.getByRole('button', { name: 'Change' }));
    await send('Change the staff list', 'Change');
    expect(hub.getByText('Delivery Partner').nextSibling).toHaveTextContent('3');
  });

  it('says what a state lacks before asking for a code, and turns one off as a danger', async () => {
    const app = openMaster({
      path: '/areas',
      stepUpUntil: FRESH,
      replies: {
        areaStates: () =>
          Promise.resolve({
            items: [goa, state({ switch: on, live: true })],
          }),
        areaStateSwitch: () => Promise.resolve(state({ switch: closing })),
      },
    });
    await app.user.click(
      within(await screen.findByRole('grid', { name: 'States' })).getByRole('button', {
        name: 'Turn on Goa',
      }),
    );
    const blocked = await screen.findByRole('dialog', { name: 'Turn on Goa' });
    expect(blocked).toHaveTextContent('Not ready to turn on');
    expect(blocked).toHaveTextContent('No district is on');
    expect(blocked).toHaveTextContent('A Super Admin turns a district on');
    expect(within(blocked).queryByRole('textbox')).toBeNull();
    await app.user.click(within(blocked).getByRole('button', { name: 'Got it' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await app.user.click(
      within(screen.getByRole('grid', { name: 'States' })).getByRole('button', {
        name: 'Turn off Maharashtra',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Turn off Maharashtra' });
    expect(dialog).toHaveTextContent('No new order comes from any of its places.');
    expect(dialog).toHaveTextContent('No open orders or returns here.');
    expect(dialog).toHaveTextContent('It closes for 30 minutes first');
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findAllByText('State is closing')).not.toHaveLength(0);
    expect(app.fake.inputs('areaStateSwitch')).toEqual([
      { params: { stateCode: '27' }, body: { on: false, reason: REASON } },
    ]);
  });

  it('D-541 rule 5: a state that is closing says when it goes off, and is kept open', async () => {
    const app = openMaster({
      path: '/areas',
      stepUpUntil: FRESH,
      replies: {
        areaStates: () =>
          Promise.resolve({
            items: [
              state({ switch: closing, gaps: ['noDistrictOn'], open: { orders: 1, returns: 0 } }),
            ],
          }),
        areaStateSwitch: () => Promise.resolve(state({ switch: on, live: true })),
      },
    });
    const row = within(await screen.findByRole('row', { name: /Maharashtra/ }));
    expect(row.getByText('Closing')).toBeInTheDocument();
    expect(
      row.getByText(
        /^No new order comes in\. 1 order is still open here\. It goes off at 12:00 pm at the earliest, once that is done\.$/i,
      ),
    ).toBeInTheDocument();
    await app.user.click(row.getByRole('button', { name: 'Keep Maharashtra open' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Keep Maharashtra open' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Keep it open' }));
    expect(await screen.findAllByText('State kept open')).not.toHaveLength(0);
    expect(app.fake.inputs('areaStateSwitch')).toEqual([
      { params: { stateCode: '27' }, body: { on: true, reason: REASON } },
    ]);
  });

  it("shows the server's refusal in its words, and a code not given changes nothing", async () => {
    const app = openMaster({
      path: '/areas',
      replies: {
        areaStates: () => Promise.resolve(STATES),
        areaStateSwitch: fails(
          apiError(
            409,
            'LOGISTICS_AREA_NOT_READY',
            'This state cannot be turned on yet. None of its districts is on yet.',
          ),
        ),
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
      },
    });
    await app.user.click(
      within(await screen.findByRole('grid', { name: 'States' })).getByRole('button', {
        name: 'Turn on Maharashtra',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Turn on Maharashtra' });
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(code).getByRole('button', { name: 'Cancel' }));
    // Closed on purpose: nothing sent, the form as it was, and no message (D-521).
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: "Confirm it's you" })).toBeNull();
    });
    expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toHaveValue(REASON);
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/needed first/)).toBeNull();
    expect(app.fake.inputs('areaStateSwitch')).toEqual([]);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn on' }));
    const again = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.type(within(again).getByLabelText('Code from your authenticator app'), '123456');
    expect(
      await within(dialog).findByText(
        'This state cannot be turned on yet. None of its districts is on yet.',
      ),
    ).toBeInTheDocument();
  });

  it('stays while the switch is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const app = openMaster({
      path: '/areas',
      stepUpUntil: FRESH,
      replies: { areaStates: () => Promise.resolve(STATES), areaStateSwitch: held.reply },
    });
    const name = 'Turn on Maharashtra';
    const table = within(await screen.findByRole('grid', { name: 'States' }));
    await app.user.click(table.getByRole('button', { name }));
    const dialog = within(await screen.findByRole('dialog', { name }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await expectDialogHeld({ user: app.user, name, send: 'Turn on', held, error: asleep });
  });

  it("opens a state's districts in a side sheet, read only", async () => {
    const app = openMaster({
      path: '/areas',
      replies: {
        areaStates: () => Promise.resolve(STATES),
        areaState: () => Promise.resolve(DISTRICTS),
      },
    });
    await app.user.click(
      within(await screen.findByRole('grid', { name: 'States' })).getByRole('button', {
        name: 'Districts of Maharashtra',
      }),
    );
    const sheet = await screen.findByRole('dialog', { name: 'Districts of Maharashtra' });
    expect(await within(sheet).findByText('1 of 2 districts on.')).toBeInTheDocument();
    const items = within(sheet).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'PuneOnNot liveMain warehouse in · 1 of 14 sub-districts on',
      'SataraOffNot liveNo main warehouse · 0 of 11 sub-districts onNo main warehouse yet. No sub-district is on',
    ]);
    expect(within(sheet).queryByRole('button', { name: /Turn/ })).toBeNull();
    expect(app.fake.inputs('areaState')).toEqual([{ params: { stateCode: '27' } }]);
  });

  it('keeps the states and the open districts when reading again fails', async () => {
    const app = openMaster({
      path: '/areas',
      replies: {
        areaStates: () => Promise.resolve(STATES),
        areaState: () => Promise.resolve(DISTRICTS),
      },
    });
    const states = within(await screen.findByRole('grid', { name: 'States' }));
    await app.user.click(states.getByRole('button', { name: 'Districts of Maharashtra' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Districts of Maharashtra' }));
    expect(await sheet.findByText('1 of 2 districts on.')).toBeInTheDocument();
    app.fake.reply('areaState', fails(asleep));
    app.fake.reply('areaStates', fails(asleep));
    await app.readAgain('areaState');
    await app.readAgain('areaStates');
    expect(await sheet.findByText('The districts did not load again')).toBeInTheDocument();
    expect(sheet.getAllByRole('listitem')).toHaveLength(2);
    await app.user.click(sheet.getByRole('button', { name: 'Close' }));
    const table = within(await screen.findByRole('grid', { name: 'States' }));
    expect(table.getByRole('rowheader', { name: /Goa/ })).toBeInTheDocument();
    expect(screen.getByText('0 of 2 states live.')).toBeInTheDocument();
    expect(screen.getByText('The states did not load again')).toBeInTheDocument();
    app.fake.reply('areaStates', () => Promise.resolve(STATES));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText('The states did not load again')).toBeNull();
    });
  });

  it('without the switch permission the states are only shown', async () => {
    openMaster({
      path: '/areas',
      permissions: OWNER_PERMISSIONS.filter(
        (name) => name !== logisticsPermissions.stateSwitch.name,
      ),
      replies: { areaStates: () => Promise.resolve(STATES) },
    });
    const table = await screen.findByRole('grid', { name: 'States' });
    expect(within(table).getByRole('button', { name: 'Districts of Goa' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Turn/ })).toBeNull();
  });

  it('a list that did not load says why, and "Try again" asks again', async () => {
    const app = openMaster({
      path: '/areas',
      replies: { areaStates: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.')) },
    });
    expect(await screen.findByText('The states did not load')).toBeInTheDocument();
    app.fake.reply('areaStates', () => Promise.resolve(STATES));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('grid', { name: 'States' })).toBeInTheDocument();
  });

  it('shows the staff list, and a change says which live places it leaves short before it is saved', async () => {
    const app = openMaster({
      path: '/areas?view=staff',
      stepUpUntil: FRESH,
      replies: {
        staffPlan: () => Promise.resolve(PLAN_PAGE),
        staffPlanChange: () =>
          Promise.resolve({
            ...PLAN_PAGE,
            plan: { ...PLAN_PAGE.plan, hub: { ...PLAN_PAGE.plan.hub, deliveryPartner: 3 } },
            changedAt: '2026-12-21T06:00:00.000Z',
            changedBy: SELF,
          }),
      },
    });
    const hub = await screen.findByRole('region', { name: 'Each hub' });
    expect(within(hub).getByText('Delivery Partner').nextSibling).toHaveTextContent('2');
    expect(
      screen.getByText('1 live hubs and 1 live warehouses.', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText('The starting list: never changed.')).toBeInTheDocument();

    await app.user.click(screen.getByRole('button', { name: 'Change' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change the staff list' });
    expect(dialog).toHaveTextContent('Every live place has this staff');
    const partners = within(dialog).getByRole('textbox', { name: /Delivery Partner/ });
    await app.user.clear(partners);
    await app.user.type(partners, '3');
    expect(
      await within(dialog).findByText('1 of 2 live places would be short'),
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Haveli hub: Delivery Partner 2/3');
    await app.user.clear(partners);
    await app.user.type(partners, '21');
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'More partners.');
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await within(dialog).findByText('Write a number from 0 to 20.')).toBeInTheDocument();
    expect(app.fake.inputs('staffPlanChange')).toEqual([]);
    await app.user.clear(partners);
    await app.user.type(partners, '3');
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Staff list changed')).not.toHaveLength(0);
    expect(app.fake.inputs('staffPlanChange')).toEqual([
      {
        body: {
          plan: { ...PLAN_PAGE.plan, hub: { ...PLAN_PAGE.plan.hub, deliveryPartner: 3 } },
          reason: 'More partners.',
          // The starting list: never changed when the form was opened.
          seen: null,
        },
      },
    ]);
  });

  it('does not write over a staff list changed while its form was open (ARCHITECTURE §10.2 rule 5)', async () => {
    const message = 'Someone changed this staff list after you opened it, so nothing was saved.';
    const theirs = {
      ...PLAN_PAGE,
      plan: { ...PLAN_PAGE.plan, warehouse: { ...PLAN_PAGE.plan.warehouse, pickPack: 5 } },
      changedAt: '2026-12-21T06:00:00.000Z',
      changedBy: SELF,
    };
    const app = openMaster({
      path: '/areas?view=staff',
      stepUpUntil: FRESH,
      replies: {
        staffPlan: () => Promise.resolve(PLAN_PAGE),
        staffPlanChange: fails(apiError(409, 'CONFLICT', message)),
      },
    });
    const bodies = () =>
      (
        app.fake.inputs('staffPlanChange') as { body: { plan: unknown; seen?: string | null } }[]
      ).map(({ body }) => body);
    await app.user.click(await screen.findByRole('button', { name: 'Change' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change the staff list' }));
    const partners = dialog.getByRole('textbox', { name: /Delivery Partner/ });
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    await app.user.clear(partners);
    await app.user.type(partners, '4');
    await app.user.type(reason, 'More partners.');
    app.fake.reply('staffPlan', () => Promise.resolve(theirs));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText(message)).toBeInTheDocument();
    expect(partners).toHaveValue('4');
    expect(bodies().map(({ seen }) => seen)).toEqual([null]);

    await app.user.click(await dialog.findByRole('button', { name: 'Load the new values' }));
    expect(dialog.getByRole('textbox', { name: /Pick-Pack/ })).toHaveValue('5');
    expect(dialog.getByRole('textbox', { name: /Hub Manager/ })).toHaveFocus();
    expect(partners).toHaveValue('2');
    // Why it is changed is no value of the list: what was written of it stays.
    expect(reason).toHaveValue('More partners.');
    expect(dialog.queryByText(message)).toBeNull();

    app.fake.reply('staffPlanChange', () => Promise.resolve(theirs));
    await app.user.clear(partners);
    await app.user.type(partners, '4');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Staff list changed')).not.toHaveLength(0);
    expect(bodies().at(-1)).toEqual({
      plan: { ...theirs.plan, hub: { ...theirs.plan.hub, deliveryPartner: 4 } },
      reason: 'More partners.',
      seen: theirs.changedAt,
    });
  });

  it('a staff list changed with no answer is on the page behind its form', async () => {
    const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
    const app = openMaster({
      path: '/areas?view=staff',
      stepUpUntil: FRESH,
      replies: {
        staffPlan: () => Promise.resolve(PLAN_PAGE),
        staffPlanChange: ({ body }: { body: { plan: typeof PLAN_PAGE.plan } }) => {
          const now = {
            ...PLAN_PAGE,
            plan: body.plan,
            changedAt: '2026-12-21T06:00:00.000Z',
            changedBy: SELF,
          };
          app.fake.reply('staffPlan', () => Promise.resolve(now));
          return Promise.reject(lost);
        },
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Change' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change the staff list' }));
    const partners = dialog.getByRole('textbox', { name: /Delivery Partner/ });
    await app.user.clear(partners);
    await app.user.type(partners, '3');
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), 'More partners.');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText(lost.message)).toBeInTheDocument();
    expect(partners).toHaveValue('3');
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    const hub = within(await screen.findByRole('region', { name: 'Each hub' }));
    await waitFor(() => {
      expect(hub.getByText('Delivery Partner').nextSibling).toHaveTextContent('3');
    });
  });

  it('changes the staff list on a server of the release before `seen`, which refuses the body', async () => {
    const app = openMaster({
      path: '/areas?view=staff',
      stepUpUntil: FRESH,
      replies: {
        staffPlan: () => Promise.resolve(PLAN_PAGE),
        staffPlanChange: ({ body }: { body: { seen?: string | null } }) =>
          body.seen === undefined
            ? Promise.resolve(PLAN_PAGE)
            : Promise.reject(
                apiError(400, 'VALIDATION_FAILED', 'Some fields are not right.', {
                  issues: [
                    {
                      path: 'body',
                      message: 'The body of logistics.staff_plan.change takes only plan, reason.',
                    },
                  ],
                }),
              ),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Change' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change the staff list' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), 'More partners.');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Staff list changed')).not.toHaveLength(0);
    expect(
      (app.fake.inputs('staffPlanChange') as { body: { seen?: string | null } }[]).map(
        ({ body }) => body.seen,
      ),
    ).toEqual([null, undefined]);
  });

  it('keeps the staff list and its open form when reading again fails, and while it is sent', async () => {
    const held = heldReply();
    const app = openMaster({
      path: '/areas?view=staff',
      stepUpUntil: FRESH,
      replies: { staffPlan: () => Promise.resolve(PLAN_PAGE), staffPlanChange: held.reply },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Change' }));
    const name = 'Change the staff list';
    const dialog = within(await screen.findByRole('dialog', { name }));
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, 'More partners.');
    app.fake.reply('staffPlan', fails(asleep));
    await app.readAgain('staffPlan');
    expect(await screen.findByText('The staff list did not load again')).toBeInTheDocument();
    expect(reason).toBeInTheDocument();
    expect(reason).toHaveValue('More partners.');
    const refused = apiError(409, 'CONFLICT', 'The staff list changed.');
    await expectDialogHeld({ user: app.user, name, send: 'Change', held, error: refused });
    expect(screen.getByRole('region', { name: 'Each hub' })).toBeInTheDocument();
  });

  it('D-538: has the delivery settings in a tab of its own: a change, then all of it read again', async () => {
    const india = { level: 'india', code: null, name: 'India' } as const;
    const { fee, times, deliveryDays, closedDays, payOnDelivery } = DEFAULT_DELIVERY_TERMS;
    const own = <V,>(value: V) => ({ value, from: india, above: null });
    let settings: DeliverySettings = {
      area: india,
      above: [],
      fee: own(fee),
      times: own(times),
      deliveryDays: own(deliveryDays),
      closedDays: own(closedDays),
      payOnDelivery: own(payOnDelivery),
      holidays: [],
      promise: { deliveryDay: '2026-12-15', orderBefore: '2026-12-14T08:30:00.000Z' },
      version: 4,
      changedAt: null,
      changedBy: null,
      below: { total: 0, items: [] },
    };
    const app = openMaster({
      path: '/areas?view=delivery',
      stepUpUntil: FRESH,
      replies: {
        areaStates: () => Promise.resolve(STATES),
        deliveryIndia: () => Promise.resolve(settings),
        deliveryIndiaChange: () => {
          settings = { ...settings, deliveryDays: own(2) };
          return Promise.resolve(settings);
        },
      },
    });
    expect(await screen.findByRole('heading', { level: 3, name: 'India' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Delivery' })).toHaveAttribute('aria-current', 'page');
    await app.user.click(screen.getByRole('button', { name: 'Change: Days to deliver' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Days to deliver: India' }));
    await app.user.click(dialog.getByRole('button', { name: /An order arrives/ }));
    await app.user.click(
      await screen.findByRole('option', { name: '2 working days after its trip' }),
    );
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), 'One more day for hubs.');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const card = within(await screen.findByRole('region', { name: 'Days to deliver' }));
    expect(await card.findByText('2 working days after its trip')).toBeInTheDocument();
    expect(app.fake.inputs('deliveryIndiaChange')).toEqual([
      {
        body: {
          change: { setting: 'deliveryDays', value: 2 },
          version: 4,
          reason: 'One more day for hubs.',
        },
      },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // "Refresh" on this tab reads the delivery settings again too.
    const before = app.fake.inputs('deliveryIndia').length;
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryIndia')).toHaveLength(before + 1);
    });
  });

  it('"Refresh" on the delivery tab reads the places to choose from again too', async () => {
    const app = openMaster({
      path: '/areas?view=delivery&state=27',
      replies: {
        areaStates: () => Promise.resolve(STATES),
        areaState: () => Promise.resolve(DISTRICTS),
        deliveryState: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.')),
      },
    });
    expect(await screen.findByText('The delivery settings did not load')).toBeInTheDocument();
    await waitFor(() => {
      expect(app.fake.inputs('areaState')).toHaveLength(1);
    });
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(app.fake.inputs('areaStates')).toHaveLength(2);
      expect(app.fake.inputs('areaState')).toHaveLength(2);
      expect(app.fake.inputs('deliveryState')).toHaveLength(2);
    });
  });

  describe('the waitlist (D-541 rule 4)', () => {
    const maharashtra = { code: 27, name: 'Maharashtra' };
    const SUMMARY: WaitlistSummary = {
      people: 14,
      pincodes: 4,
      districts: [
        { state: maharashtra, district: pune, recent: 5, pincodes: 2 },
        { state: maharashtra, district: satara, recent: 0, pincodes: 1 },
      ],
      unmapped: [
        {
          state: maharashtra,
          people: 1,
          recent: 1,
          pincodes: [{ pincode: '412108', people: 1, recent: 1 }],
        },
      ],
    };
    const mulshi: SubDistrictArea = {
      code: 4186,
      name: 'Mulshi',
      districtCode: 490,
      switch: off,
      live: false,
      hub: false,
      short: [],
      pincodesToLook: 0,
      open: NONE_OPEN,
      gaps: ['noHub'],
    };
    const PUNE_WAITS = {
      state: maharashtra,
      district: pune,
      recent: 5,
      subDistricts: [
        {
          subDistrict: mulshi,
          people: 12,
          recent: 5,
          pincodes: [
            { pincode: '411042', people: 11, recent: 5 },
            { pincode: '412115', people: 1, recent: 0 },
          ],
        },
      ],
    };

    it('has the districts people wait for, in counts only, with what each still needs', async () => {
      openMaster({
        path: '/areas?view=waitlist',
        replies: { waitlist: () => Promise.resolve(SUMMARY) },
      });
      expect(await screen.findByText('14 people wait for 4 pincodes.')).toBeInTheDocument();
      const table = await screen.findByRole('grid', { name: 'Districts people wait for' });
      expect(
        within(table)
          .getAllByRole('row')
          .slice(1)
          .map((row) => row.textContent),
      ).toEqual([
        'PuneMaharashtra1252OnPincodes',
        'SataraMaharashtra101OffNo main warehouse yet. No sub-district is onPincodes',
      ]);
      const unmapped = within(screen.getByRole('region', { name: 'No mapping' }));
      expect(unmapped.getByText('1 person, 1 new in the last 30 days')).toBeInTheDocument();
      expect(unmapped.getByText('412108')).toBeInTheDocument();
    });

    it('writes a large count the `en-IN` way (CR-30)', async () => {
      openMaster({
        path: '/areas?view=waitlist',
        replies: {
          waitlist: () =>
            Promise.resolve({
              people: 123_456,
              pincodes: 1234,
              districts: [
                {
                  state: maharashtra,
                  district: { ...pune, waiting: 123_456 },
                  recent: 2345,
                  pincodes: 1234,
                },
              ],
              unmapped: [],
            } satisfies WaitlistSummary),
        },
      });
      expect(
        await screen.findByText('1,23,456 people wait for 1,234 pincodes.'),
      ).toBeInTheDocument();
      const table = within(await screen.findByRole('grid', { name: 'Districts people wait for' }));
      for (const count of ['1,23,456', '2,345', '1,234']) {
        expect(table.getByRole('gridcell', { name: count })).toBeInTheDocument();
      }
    });

    it("opens a district's sub-districts and pincodes in a side sheet", async () => {
      const app = openMaster({
        path: '/areas?view=waitlist',
        replies: {
          waitlist: () => Promise.resolve(SUMMARY),
          waitlistDistrict: () => Promise.resolve(PUNE_WAITS),
        },
      });
      await app.user.click(
        within(await screen.findByRole('grid', { name: 'Districts people wait for' })).getByRole(
          'button',
          { name: 'Pincodes waited for in Pune' },
        ),
      );
      const sheet = within(await screen.findByRole('dialog', { name: 'Waitlist of Pune' }));
      expect(await sheet.findByText('12 people, 5 new in the last 30 days.')).toBeInTheDocument();
      expect(sheet.getByText('No hub yet')).toBeInTheDocument();
      const list = within(sheet.getByRole('list', { name: 'Pincodes of Mulshi' }));
      expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        '411042 11 people',
        '412115 1 person',
      ]);
      expect(app.fake.inputs('waitlistDistrict')).toEqual([{ params: { districtCode: '490' } }]);
      app.fake.reply('waitlistDistrict', () =>
        Promise.resolve({ ...PUNE_WAITS, subDistricts: [] }),
      );
      await app.readAgain('waitlistDistrict');
      expect(await sheet.findByText('No one waits here any more.')).toBeInTheDocument();
    });

    it('says so when no one waits, and reads it again with "Refresh"', async () => {
      const app = openMaster({
        path: '/areas?view=waitlist',
        replies: {
          waitlist: () => Promise.resolve({ people: 0, pincodes: 0, districts: [], unmapped: [] }),
        },
      });
      expect(await screen.findByText('No one waits now.')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'No mapping' })).toBeNull();
      await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
      await waitFor(() => {
        expect(app.fake.inputs('waitlist')).toHaveLength(2);
      });
    });

    it('a list and a sheet that did not load are asked again', async () => {
      const app = openMaster({
        path: '/areas?view=waitlist',
        replies: { waitlist: fails(asleep), waitlistDistrict: fails(asleep) },
      });
      expect(await screen.findByText('The waitlist did not load')).toBeInTheDocument();
      app.fake.reply('waitlist', () => Promise.resolve(SUMMARY));
      await app.user.click(screen.getByRole('button', { name: 'Try again' }));
      await app.user.click(
        within(await screen.findByRole('grid', { name: 'Districts people wait for' })).getByRole(
          'button',
          { name: 'Pincodes waited for in Pune' },
        ),
      );
      const sheet = within(await screen.findByRole('dialog', { name: 'Waitlist of Pune' }));
      expect(await sheet.findByText('This waitlist did not load')).toBeInTheDocument();
    });

    it('is no tab without its permission', async () => {
      openMaster({
        path: '/areas?view=waitlist',
        permissions: OWNER_PERMISSIONS.filter(
          (name) => name !== logisticsPermissions.waitlistRead.name,
        ),
        replies: { areaStates: () => Promise.resolve(STATES) },
      });
      expect(await screen.findByRole('grid', { name: 'States' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Waitlist' })).toBeNull();
    });
  });

  it('is in the nav only with its read permission', async () => {
    openMaster({
      path: '/settings',
      permissions: OWNER_PERMISSIONS.filter((name) => name !== logisticsPermissions.areaRead.name),
      replies: {
        settings: () =>
          Promise.resolve({ at: '2026-12-21T06:00:00.000Z', services: [], release: [] }),
      },
    });
    const nav = await screen.findByRole('navigation', { name: /Main|Pages|Master/ });
    expect(within(nav).queryByRole('link', { name: 'Areas' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Locations' })).toBeInTheDocument();
  });
});
