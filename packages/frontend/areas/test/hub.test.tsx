import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';
import type { FakeReply } from '@beautinique/frontend-test-utils/fake-client';
import { logisticsPermissions, type AreaSwitch, type Hub } from '@beautinique/shared-contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { gapLines, lastChange, openWords, switchAct, switchedWords } from '../src/index.ts';
import { ADMIN_PERMISSIONS, FRESH, MULSHI, area, hub, pageOf, placesOf } from './fixtures.ts';
import { apiError, fails, openAreas } from './harness.tsx';

const scrollIntoView = vi.fn();

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout, and so no scrolling.
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const REASON = 'Haveli is ready for its first orders.';
const on = {
  on: true,
  changedAt: '2026-12-21T06:00:00.000Z',
  changedBy: 'b'.repeat(24),
  closing: null,
};
// Turned off at 11:30 am in India: it goes off at noon at the earliest.
const closing = {
  ...on,
  on: false,
  closing: { since: '2026-12-21T06:00:00.000Z', offFrom: '2026-12-21T06:30:00.000Z' },
};
const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.');
/** No answer came: the change may have been made all the same. */
const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
const card = async () => within(await screen.findByRole('region', { name: 'Hub' }));

describe('what a sub-district lacks, in words', () => {
  it('names the short roles, counts the pincodes, and has a line for every gap', () => {
    expect(
      gapLines(
        area({
          gaps: ['hubStaffShort', 'pincodesToLook'],
          short: [{ role: 'hubOperations', has: 0, asked: 1 }],
          pincodesToLook: 12,
        }),
      ),
    ).toEqual([
      { gap: 'hubStaffShort', text: "Its hub's staff list is short: Hub Operations 0/1" },
      { gap: 'pincodesToLook', text: '12 pincodes need a look' },
    ]);
    // Roles not at hand: the same line without them.
    expect(gapLines(area({ gaps: ['hubStaffShort'] }))).toEqual([
      { gap: 'hubStaffShort', text: "Its hub's staff list is short" },
    ]);
    expect(gapLines(area({ gaps: ['pincodesToLook'], pincodesToLook: 1 }))).toEqual([
      { gap: 'pincodesToLook', text: '1 pincode needs a look' },
    ]);
    expect(gapLines(area({ gaps: ['pincodesToLook'], pincodesToLook: 1234 }))).toEqual([
      { gap: 'pincodesToLook', text: '1,234 pincodes need a look' },
    ]);
    expect(gapLines(area({ gaps: ['retired', 'noHub'] })).map(({ text }) => text)).toEqual([
      'Not in the last location import',
      'No hub yet',
    ]);
    // A district's gaps, with its warehouse's roles.
    expect(
      gapLines({
        gaps: ['noWarehouse', 'warehouseStaffShort', 'noSubDistrictOn', 'noDistrictOn'],
        short: [
          { role: 'receiving', has: 0, asked: 1 },
          { role: 'pickPack', has: 1, asked: 2 },
        ],
      }).map(({ text }) => text),
    ).toEqual([
      'No main warehouse yet',
      "The warehouse's staff list is short: Receiving 0/1, Pick-Pack 1/2",
      'No sub-district is on',
      'No district is on',
    ]);
  });

  it("tells a switch's last change: when, and whether by you (D-537 rule 4)", () => {
    const me = 'a'.repeat(24);
    const never = { on: false, changedAt: null, changedBy: null, closing: null };
    expect(lastChange(never, me)).toBe('Never changed');
    const change = { ...on, changedBy: me };
    expect(lastChange(change, me)).toMatch(/^21 Dec 2026, 11:30\sam, You$/i);
    expect(lastChange({ ...change, changedBy: 'b'.repeat(24) }, me)).toMatch(/, an account$/);
  });
});

describe('a switch that closes before it is off (D-541 rule 5)', () => {
  const off = { ...on, on: false };
  const after = (its: typeof closing | typeof on | typeof off, live = false) => ({
    name: 'Haveli',
    live,
    switch: its,
  });

  it('can go on, go off, or be kept open while it is closing', () => {
    expect([off, on, closing].map(switchAct)).toEqual(['on', 'off', 'keep']);
  });

  it('counts what is open, each in its own words', () => {
    expect(openWords({ orders: 0, returns: 0 })).toBe('No open orders or returns here.');
    expect(openWords({ orders: 1, returns: 0 })).toBe('1 order is still open here.');
    expect(openWords({ orders: 0, returns: 2 })).toBe('2 returns are still open here.');
    expect(openWords({ orders: 3, returns: 1 })).toBe('3 orders and 1 return are still open here.');
    expect(openWords({ orders: 1234, returns: 0 })).toBe('1,234 orders are still open here.');
  });

  it('says what was done: closing with its time, off, on, or kept open', () => {
    const closed = switchedWords('Sub-district', on, after(closing));
    expect(closed.title).toBe('Sub-district is closing');
    expect(closed.description).toMatch(
      /^No new order comes from Haveli now\. It goes off at 12:00\spm at the earliest\.$/i,
    );
    expect(switchedWords('Sub-district', on, after(off)).title).toBe('Sub-district turned off');
    expect(switchedWords('Sub-district', off, after(on, true))).toEqual({
      title: 'Sub-district turned on',
      description: 'Haveli is live now.',
    });
    expect(switchedWords('Sub-district', closing, after(on)).title).toBe('Sub-district kept open');
  });
});

describe('the hub card (D-534 rule 2)', () => {
  it("shows the hub's record, its people by role, and that it is ready", async () => {
    openAreas();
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
    const app = openAreas({
      stepUpUntil: null,
      replies: {
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        areaSwitch: () => Promise.resolve(area({ switch: on, live: true })),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Turn on' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn on Haveli' });
    const reason = within(dialog).getByRole('textbox', { name: /Reason/ });
    // A dialog that asks for one field opens on it (DS-6.11).
    expect(reason).toHaveFocus();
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

  it('its forms close on the answer, however long the page takes to be read again', async () => {
    const never = () => new Promise(() => undefined);
    const updatedAt = '2026-12-21T07:00:00.000Z';
    const app = openAreas({
      replies: {
        hubSave: () => Promise.resolve(hub({ name: 'Haveli New Hub', updatedAt })),
        areaSwitch: () => Promise.resolve(area({ switch: on, live: true })),
      },
    });
    const its = await card();
    for (const route of ['area', 'deliverySubDistrict', 'areaPincodes'] as const) {
      app.fake.reply(route, never);
    }
    const save = async () => {
      await app.user.click(its.getByRole('button', { name: 'Edit' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
      await app.user.click(sheet.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    };
    await save();
    expect(its.getByText('Name').nextSibling).toHaveTextContent('Haveli New Hub');
    // A form opened again at once is of the record just saved: its person's own save is no conflict.
    await save();
    expect(
      (app.fake.inputs('hubSave') as { body: { seen: string } }[]).map(({ body }) => body.seen),
    ).toEqual([hub().updatedAt, updatedAt]);

    await app.user.click(its.getByRole('button', { name: 'Turn on' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Turn on Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(its.getByText('Live')).toBeInTheDocument();
    expect(its.getByRole('button', { name: 'Turn off' })).toHaveFocus();
  });

  it('says what it lacks instead of asking for a reason, with the way to the pincodes', async () => {
    const app = openAreas({
      replies: {
        area: () =>
          Promise.resolve(
            pageOf(
              area({
                gaps: ['hubStaffShort', 'pincodesToLook'],
                short: [{ role: 'hubManager', has: 0, asked: 1 }],
                pincodesToLook: 2,
              }),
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

  it('D-541: while it closes, says what it waits for, and is kept open with a reason', async () => {
    const app = openAreas({
      replies: {
        area: () =>
          Promise.resolve(
            pageOf(
              area({ switch: closing, open: { orders: 2, returns: 1 }, gaps: ['hubStaffShort'] }),
            ),
          ),
        areaSwitch: () => Promise.resolve(area({ switch: on, live: true })),
      },
    });
    const its = await card();
    expect(its.getByText('Closing')).toBeInTheDocument();
    const note = its.getByText('Closing: no new order comes in').closest('div');
    expect(note).not.toBeNull();
    expect(its.getByText(/2 orders and 1 return are still open here\./)).toHaveTextContent(
      /Turned off on 21 Dec 2026, 11:30\sam\./i,
    );
    expect(its.getByText(/It goes off on 21 Dec 2026/)).toHaveTextContent(
      /12:00\spm at the earliest, once that is done\./i,
    );
    // What it lacks does not stop it: it goes on as it was.
    expect(its.queryByText('Before it can be turned on:')).toBeNull();
    await app.user.click(its.getByRole('button', { name: 'Keep it open' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Keep Haveli open' }));
    expect(dialog.getByRole('textbox', { name: /Reason/ })).toHaveFocus();
    expect(dialog.queryByText('Not ready to turn on')).toBeNull();
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Keep it open' }));
    expect(await screen.findAllByText('Sub-district kept open')).not.toHaveLength(0);
    expect(app.fake.inputs('areaSwitch')).toEqual([
      { params: { subDistrictCode: '4185' }, body: { on: true, reason: REASON } },
    ]);
  });

  it('D-541: turning off with orders open says they go on to their end', async () => {
    const app = openAreas({
      replies: {
        area: () =>
          Promise.resolve(
            pageOf(area({ switch: on, live: true, open: { orders: 1, returns: 0 } })),
          ),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Turn off' }));
    const dialog = await screen.findByRole('dialog', { name: 'Turn off Haveli' });
    expect(dialog).toHaveTextContent('1 order is still open here. What is open goes on as usual.');
    expect(dialog).toHaveTextContent('It goes off once that is done.');
    // It opens on its one field, and what it does now is said with the field.
    const reason = within(dialog).getByRole('textbox', { name: /Reason/ });
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(
      /^Why you turn it on or off\..* What it does now .*1 order is still open here\./,
    );
  });

  it('stays on with a warning when it falls short, and turns off as a danger', async () => {
    const app = openAreas({
      replies: {
        area: () =>
          Promise.resolve(
            pageOf(
              area({
                switch: on,
                live: true,
                gaps: ['hubStaffShort'],
                short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
              }),
            ),
          ),
        areaSwitch: () => Promise.resolve(area({ switch: closing })),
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
    expect(dialog).toHaveTextContent('No open orders or returns here.');
    expect(dialog).toHaveTextContent('It closes for 30 minutes first');
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findAllByText('Sub-district is closing')).not.toHaveLength(0);
    expect(app.fake.inputs('areaSwitch')).toEqual([
      { params: { subDistrictCode: '4185' }, body: { on: false, reason: REASON } },
    ]);
  });

  it('turned off with no answer: the page behind the form says what the server has', async () => {
    let its: AreaSwitch = on;
    const app = openAreas({
      replies: {
        area: () => Promise.resolve(pageOf(area({ switch: its }))),
        areaSwitch: () => {
          its = closing;
          return Promise.reject(lost);
        },
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Turn off' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Turn off Haveli' }));
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Turn off' }));
    expect(await dialog.findByText(lost.message)).toBeInTheDocument();
    // The form is the one that was sent, to send again as it is.
    expect(reason).toHaveValue(REASON);
    expect(dialog.getByRole('button', { name: 'Turn off' })).toBeEnabled();
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(await (await card()).findByRole('button', { name: 'Keep it open' })).toBeInTheDocument();
  });

  it('a refusal is an answer: nothing is read again for it', async () => {
    const app = openAreas({
      replies: {
        areaSwitch: fails(apiError(409, 'LOGISTICS_AREA_NOT_READY', 'It cannot be turned on.')),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Turn on' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Turn on Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Turn on' }));
    expect(await dialog.findByText('It cannot be turned on.')).toBeInTheDocument();
    expect(app.fake.inputs('area')).toHaveLength(1);
  });

  it("keeps the form as it was when no code is given, and shows the server's refusal", async () => {
    const app = openAreas({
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
    const app = openAreas({
      replies: {
        area: () => Promise.resolve(pageOf(area({ hub: false, gaps: ['noHub'] }), null)),
        hubSave: () => Promise.resolve(hub({ short: [{ role: 'hubManager', has: 0, asked: 1 }] })),
      },
    });
    const its = await card();
    expect(its.getByText('No hub yet')).toBeInTheDocument();
    await app.user.click(its.getByRole('button', { name: 'Set up the hub' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Set up the hub' }));
    // Pasted, not typed: a key is an event and a render of its own, and the 190 keys of this form
    // took the test past its 5 s on a slow machine. `clear` puts the focus in the field.
    const fill = async (name: RegExp, text: string) => {
      await app.user.clear(sheet.getByRole('textbox', { name }));
      await app.user.paste(text);
    };
    await fill(/^Name/, ' Haveli hub ');
    await fill(/^Address line 1/, 'Plot 4, Market Yard');
    await fill(/^Address line 3/, 'Pune');
    await fill(/^Pincode/, '41103');
    await fill(/^Phone/, '020 2426');
    await fill(/^Hub Operations 1: email/, 'Owner+Ops@example.com');
    await app.user.click(sheet.getByRole('button', { name: 'Add Hub Operations' }));
    await fill(/^Hub Operations 2: email/, 'owner+ops@example.com');
    await fill(/^Delivery Partner 1: email/, 'not an email');
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    // A long form lists what is wrong at its top, each a link to its field (DS-6.11).
    expect(await sheet.findByText('Fix 4 problems to continue')).toBeInTheDocument();
    const wrong: [RegExp, string][] = [
      [/^Pincode/, 'Write the six digits of the pincode.'],
      [/^Phone/, 'Write the 10 or 11 digits, with no spaces.'],
      [/^Hub Operations 2/, 'This person is in this role already.'],
      [/^Delivery Partner 1/, 'Write a whole email address.'],
    ];
    for (const [name, message] of wrong) {
      const field = sheet.getByRole('textbox', { name });
      expect(field).toHaveAccessibleDescription(message);
      await app.user.click(sheet.getByRole('link', { name: message }));
      expect(field).toHaveFocus();
    }
    expect(app.fake.inputs('hubSave')).toEqual([]);

    await app.user.type(sheet.getByRole('textbox', { name: /^Pincode/ }), '7');
    await fill(/^Phone/, '02024260000');
    await app.user.click(sheet.getByRole('button', { name: 'Remove Hub Operations 2' }));
    await fill(/^Delivery Partner 1: email/, 'owner+dp1@example.com');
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
          // It was not there when the form was opened.
          seen: null,
        },
      },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('a person removed with the keyboard leaves the focus on "Add", never on "Close"', async () => {
    const app = openAreas({
      replies: {
        area: () => Promise.resolve(pageOf(area({ hub: false, gaps: ['noHub'] }), null)),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Set up the hub' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Set up the hub' }));
    const add = sheet.getByRole('button', { name: 'Add Hub Operations' });
    await app.user.click(add);
    act(() => {
      sheet.getByRole('button', { name: 'Remove Hub Operations 2' }).focus();
    });
    await app.user.keyboard('{Enter}');
    await waitFor(() => {
      expect(add).toHaveFocus();
    });
    expect(sheet.queryByRole('textbox', { name: /^Hub Operations 2/ })).toBeNull();
    // Enter once more adds an empty line, which is no one; the sheet and its text stay.
    await app.user.keyboard('{Enter}');
    expect(sheet.getByRole('textbox', { name: /^Hub Operations 2/ })).toBeInTheDocument();
  });

  it('stays while the switch is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const app = openAreas({ replies: { areaSwitch: held.reply } });
    await app.user.click((await card()).getByRole('button', { name: 'Turn on' }));
    const name = 'Turn on Haveli';
    const dialog = within(await screen.findByRole('dialog', { name }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await expectDialogHeld({ user: app.user, name, send: 'Turn on', held, error: asleep });
  });

  it('stays while the record is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const app = openAreas({ replies: { hubSave: held.reply } });
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const name = 'Edit the hub';
    await screen.findByRole('dialog', { name });
    await expectDialogHeld({ user: app.user, name, send: 'Save', held, error: asleep });
  });

  it('a record saved with no answer is on the page behind its form', async () => {
    let its = hub();
    const app = openAreas({
      replies: {
        area: () => Promise.resolve(pageOf(area(), its)),
        hubSave: () => {
          its = hub({ name: 'Haveli new hub', updatedAt: '2026-12-25T06:00:00.000Z' });
          return Promise.reject(lost);
        },
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await sheet.findByText(lost.message)).toBeInTheDocument();
    await app.user.click(sheet.getByRole('button', { name: 'Cancel' }));
    expect(await (await card()).findByText('Haveli new hub')).toBeInTheDocument();
  });

  it('opens the saved record to edit it', async () => {
    const app = openAreas({ replies: { hubSave: () => Promise.resolve(hub()) } });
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

  describe('a save that is refused with a 400', () => {
    const wrong = (issue: { path: string; message: string }) =>
      apiError(400, 'VALIDATION_FAILED', 'Some fields are not right.', { issues: [issue] });
    const sent = (app: ReturnType<typeof openAreas>) =>
      (app.fake.inputs('hubSave') as { body: { seen?: string } }[]).map(({ body }) => body);
    async function save(reply: FakeReply) {
      const app = openAreas({ replies: { hubSave: reply } });
      await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
      await app.user.click(sheet.getByRole('button', { name: 'Save' }));
      return { app, sheet };
    }

    it('goes once when a field of it is refused', async () => {
      const { app, sheet } = await save(
        fails(wrong({ path: 'body.phone', message: 'phone is 10 or 11 digits.' })),
      );
      const phone = sheet.getByRole('textbox', { name: /^Phone/ });
      await waitFor(() => {
        expect(phone).toHaveAccessibleDescription('phone is 10 or 11 digits.');
      });
      expect(sent(app).map(({ seen }) => seen)).toEqual([hub().updatedAt]);
    });
  });

  describe('a hub that someone else changed while its form was open (ARCHITECTURE §10.2 rule 5)', () => {
    const message = 'Someone changed this hub after you opened it, so nothing was saved.';
    const behind = apiError(409, 'CONFLICT', message);
    const theirs = hub({
      phone: '02024269999',
      roster: [...hub().roster, { role: 'deliveryPartner', email: 'owner+dp3@example.com' }],
      updatedAt: '2026-12-21T07:00:00.000Z',
    });
    const bodies = (app: ReturnType<typeof openAreas>) =>
      (app.fake.inputs('hubSave') as { body: Hub & { seen: string | null } }[]).map(
        ({ body }) => body,
      );
    async function openRefused(area: FakeReply) {
      const app = openAreas({ replies: { hubSave: fails(behind) } });
      await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
      const name = sheet.getByRole('textbox', { name: /^Name/ });
      await app.user.clear(name);
      await app.user.type(name, 'Mine');
      app.fake.reply('area', area);
      await app.user.click(sheet.getByRole('button', { name: 'Save' }));
      expect(await sheet.findByText(message)).toBeInTheDocument();
      return { app, sheet };
    }

    it('keeps what was typed, and stays refused, until the new values are loaded', async () => {
      const { app, sheet } = await openRefused(() => Promise.resolve(pageOf(area(), theirs)));
      const load = () => sheet.queryByRole('button', { name: 'Load the new values' });
      expect(load()).toBeInTheDocument();
      // "Save" is at the end of the sheet, and this at its top: it is brought into view, after the
      // form's error.
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'center' });
      expect(sheet.getByRole('textbox', { name: /^Name/ })).toHaveValue('Mine');
      expect(sheet.queryByDisplayValue('owner+dp3@example.com')).toBeNull();
      // The page behind has the new record already: a second Save is still of the old form.
      await app.user.click(sheet.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(bodies(app).map(({ seen }) => seen)).toEqual([hub().updatedAt, hub().updatedAt]);
      });
      expect(await sheet.findByText(message)).toBeInTheDocument();

      await app.user.click(await sheet.findByRole('button', { name: 'Load the new values' }));
      expect(sheet.getByRole('textbox', { name: /^Name/ })).toHaveValue(theirs.name);
      expect(sheet.getByRole('textbox', { name: /^Name/ })).toHaveFocus();
      expect(sheet.getByRole('textbox', { name: /^Phone/ })).toHaveValue('02024269999');
      expect(sheet.getByDisplayValue('owner+dp3@example.com')).toBeInTheDocument();
      expect(sheet.queryByText(message)).toBeNull();
      expect(load()).toBeNull();

      app.fake.reply('hubSave', () => Promise.resolve(theirs));
      await app.user.type(sheet.getByRole('textbox', { name: /^Name/ }), ' two');
      await app.user.click(sheet.getByRole('button', { name: 'Save' }));
      expect(await screen.findAllByText('Hub saved')).not.toHaveLength(0);
      expect(bodies(app).at(-1)).toMatchObject({
        name: `${theirs.name} two`,
        phone: theirs.phone,
        roster: theirs.roster,
        seen: theirs.updatedAt,
      });
    });

    it('is empty again when the hub was archived', async () => {
      const { app, sheet } = await openRefused(() =>
        Promise.resolve(pageOf(area({ hub: false, gaps: ['noHub'] }), null)),
      );
      await app.user.click(sheet.getByRole('button', { name: 'Load the new values' }));
      expect(sheet.getByRole('textbox', { name: /^Name/ })).toHaveValue('');
      expect(sheet.queryByDisplayValue('owner+dp1@example.com')).toBeNull();
    });

    it('offers nothing to load when the page could not be read again', async () => {
      const { sheet } = await openRefused(fails(asleep));
      expect(sheet.queryByRole('button', { name: 'Load the new values' })).toBeNull();
      expect(sheet.getByRole('textbox', { name: /^Name/ })).toHaveValue('Mine');
    });

    it('says nothing of it for another refusal, though the page has a newer hub', async () => {
      const app = openAreas({ replies: { hubSave: fails(asleep) } });
      await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
      const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
      app.fake.reply('area', () => Promise.resolve(pageOf(area(), theirs)));
      await app.readAgain('area');
      await app.user.click(sheet.getByRole('button', { name: 'Save' }));
      expect(await sheet.findByText('Logistics is asleep.')).toBeInTheDocument();
      expect(sheet.queryByRole('button', { name: 'Load the new values' })).toBeNull();
      expect(bodies(app)[0]?.seen).toBe(hub().updatedAt);
    });
  });

  it("says where the address's pincode is, and saves one it only doubts (D-537 rule 5)", async () => {
    const app = openAreas({
      replies: {
        hubSave: () => Promise.resolve(hub()),
        pincodePlaces: ({ params }: { params: { pincode: string } }) =>
          Promise.resolve(placesOf(params.pincode, MULSHI)),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
    expect(
      await sheet.findByText(
        'The data has 411037 in Mulshi, not in Haveli. Save it only if the address is right.',
      ),
    ).toBeInTheDocument();
    // Half a pincode is asked of no one.
    await app.user.type(sheet.getByRole('textbox', { name: /^Pincode/ }), '{Backspace}');
    expect(sheet.queryByText(/The data has/)).toBeNull();
    expect(app.fake.inputs('pincodePlaces')).toEqual([{ params: { pincode: '411037' } }]);
    await app.user.type(sheet.getByRole('textbox', { name: /^Pincode/ }), '7');
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    expect(await screen.findAllByText('Hub saved')).not.toHaveLength(0);
  });

  it("puts the service's refusal of another state's pincode under its field (D-537 rule 5)", async () => {
    const issue = 'This pincode is in Karnataka, not in Maharashtra.';
    const app = openAreas({
      replies: {
        hubSave: fails(
          apiError(
            422,
            'LOGISTICS_SITE_PINCODE_STATE',
            'The pincode of this hub is in another state.',
            { issues: [{ path: 'pincode', message: issue }] },
          ),
        ),
        pincodePlaces: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.')),
      },
    });
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
    await app.user.click(sheet.getByRole('button', { name: 'Save' }));
    const pincode = sheet.getByRole('textbox', { name: /^Pincode/ });
    await waitFor(() => {
      expect(pincode).toHaveAccessibleDescription(issue);
    });
    expect(pincode).toHaveFocus();
    expect(sheet.getByText('The pincode of this hub is in another state.')).toBeInTheDocument();
  });

  describe('archived for good (D-548)', () => {
    const gone = () => Promise.resolve(pageOf(area({ hub: false, gaps: ['noHub'] }), null));
    const ask = async (app: ReturnType<typeof openAreas>) => {
      await app.user.click((await card()).getByRole('button', { name: 'Archive' }));
      return within(await screen.findByRole('alertdialog', { name: 'Archive Haveli hub?' }));
    };

    it('asks first, then takes it off the page, which can have a new one', async () => {
      const app = openAreas({ replies: { hubArchive: () => Promise.resolve(undefined) } });
      let dialog = await ask(app);
      expect(
        dialog.getByText('It closes for good: it cannot be opened again.'),
      ).toBeInTheDocument();
      expect(
        dialog.getByText(
          'Its record is not deleted, since an old order may name it. Haveli can have a new hub after it.',
        ),
      ).toBeInTheDocument();
      await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
      expect(app.fake.inputs('hubArchive')).toEqual([]);
      dialog = await ask(app);
      // The page is read again behind it: the hub goes at once, however long that takes.
      app.fake.reply('area', () => new Promise(() => undefined));
      await app.user.click(dialog.getByRole('button', { name: 'Archive' }));
      expect(await screen.findAllByText('Hub archived')).not.toHaveLength(0);
      expect(app.fake.inputs('hubArchive')).toEqual([
        { params: { subDistrictCode: '4185' }, body: { id: hub().id } },
      ]);
      const its = await card();
      expect(its.getByText('No hub yet')).toBeInTheDocument();
      expect(its.queryByText('Haveli hub')).toBeNull();
      expect(its.queryByRole('button', { name: 'Archive' })).toBeNull();
      // Its button went with it: the focus stands on what the sub-district lacks now (DS-8.4).
      await waitFor(() => {
        expect(document.activeElement).toHaveTextContent('No hub yet');
      });
      expect(its.getByRole('button', { name: 'Set up the hub' })).toBeInTheDocument();
      expect(app.fake.inputs('area')).toHaveLength(2);
    });

    it('is offered only while the switch is off, to whoever keeps the hub', async () => {
      const shown = async (options: Parameters<typeof openAreas>[0]) => {
        const app = openAreas(options);
        const its = await card();
        const button = its.queryByRole('button', { name: 'Archive' });
        app.unmount();
        return button !== null;
      };
      const withArea = (overrides: Parameters<typeof area>[0]) => ({
        replies: { area: () => Promise.resolve(pageOf(area(overrides))) },
      });
      expect(await shown({})).toBe(true);
      expect(await shown(withArea({ switch: on }))).toBe(false);
      expect(await shown(withArea({ switch: closing }))).toBe(false);
      expect(await shown(withArea({ gaps: ['retired'] }))).toBe(false);
      expect(await shown({ replies: { area: gone } })).toBe(false);
      expect(await shown({ app: 'super-admin' })).toBe(false);
      const permissions = ADMIN_PERMISSIONS.filter(
        (name) => name !== logisticsPermissions.hubManage.name,
      );
      expect(await shown({ permissions })).toBe(false);
    });

    it('refused, says why, and shows the sub-district as it is now', async () => {
      const why = "Turn the sub-district's switch off before its hub is archived.";
      const app = openAreas({
        replies: { hubArchive: fails(apiError(409, 'LOGISTICS_AREA_SWITCH_ON', why)) },
      });
      const dialog = await ask(app);
      app.fake.reply('area', () => Promise.resolve(pageOf(area({ switch: on, live: true }))));
      await app.user.click(dialog.getByRole('button', { name: 'Archive' }));
      expect(await screen.findAllByText('Not archived')).not.toHaveLength(0);
      expect(screen.getAllByText(why)).not.toHaveLength(0);
      const its = await card();
      expect(await its.findByRole('button', { name: 'Turn off' })).toBeInTheDocument();
      expect(its.getByText('Haveli hub')).toBeInTheDocument();
      expect(its.queryByRole('button', { name: 'Archive' })).toBeNull();
    });

    it('refused, the focus stays on the page once its button goes, however late that is', async () => {
      const app = openAreas({
        replies: { hubArchive: fails(apiError(409, 'LOGISTICS_AREA_SWITCH_ON', 'It is on.')) },
      });
      const dialog = await ask(app);
      let answer: (page: unknown) => void = () => undefined;
      app.fake.reply(
        'area',
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      );
      await app.user.click(dialog.getByRole('button', { name: 'Archive' }));
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).toBeNull();
      });
      await waitFor(async () => {
        expect((await card()).getByRole('button', { name: 'Archive' })).toHaveFocus();
      });
      await act(async () => {
        answer(pageOf(area({ switch: on, live: true })));
        await Promise.resolve();
      });
      await waitFor(async () => {
        expect((await card()).queryByRole('button', { name: 'Archive' })).toBeNull();
      });
      await waitFor(() => {
        expect(document.activeElement).toHaveTextContent(
          /^Orders come in from the pincodes it serves\.$/,
        );
      });
    });

    it('archived by somebody else first, it says so and shows what is there now', async () => {
      const app = openAreas({
        replies: { hubArchive: fails(apiError(404, 'NOT_FOUND', 'There is no such hub.')) },
      });
      const dialog = await ask(app);
      const theirs = hub({ id: 'c'.repeat(24), name: 'Haveli hub two' });
      app.fake.reply('area', () => Promise.resolve(pageOf(area(), theirs)));
      await app.user.click(dialog.getByRole('button', { name: 'Archive' }));
      expect(await screen.findAllByText('It was archived already')).not.toHaveLength(0);
      expect(screen.queryByText('Hub archived')).toBeNull();
      expect(await (await card()).findByText('Haveli hub two')).toBeInTheDocument();
    });

    it('with no word of the server, what is there now says how it went', async () => {
      const said = async (now: FakeReply) => {
        const app = openAreas({ replies: { hubArchive: fails(lost) } });
        const dialog = await ask(app);
        app.fake.reply('area', now);
        await app.user.click(dialog.getByRole('button', { name: 'Archive' }));
        await waitFor(() => {
          expect(screen.queryByRole('alertdialog')).toBeNull();
        });
        const [title] = await screen.findAllByText(/^(Hub archived|Not archived|Not known .*)$/);
        app.unmount();
        return title?.textContent;
      };
      expect(await said(gone)).toBe('Hub archived');
      // Another person set a new one up right after it.
      expect(await said(() => Promise.resolve(pageOf(area(), hub({ id: 'c'.repeat(24) }))))).toBe(
        'Hub archived',
      );
      expect(await said(() => Promise.resolve(pageOf()))).toBe('Not archived');
      expect(await said(fails(asleep))).toBe('Not known whether it was archived');
    });
  });

  it("a Super Admin's app reads the hub and switches it, and never edits it (D-537 rule 3)", async () => {
    openAreas({ app: 'super-admin' });
    const its = await card();
    expect(its.getByText('Haveli hub')).toBeInTheDocument();
    expect(its.getByRole('button', { name: 'Turn on' })).toBeInTheDocument();
    expect(its.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(its.getByText(/Its Admin sets the hub up/)).toBeInTheDocument();
    // The page leads up to the district; there is no other sub-district to choose.
    expect(screen.getByRole('link', { name: 'Pune' })).toHaveAttribute('href', '/districts/490');
    expect(screen.queryByRole('link', { name: 'Change the sub-district' })).toBeNull();
  });

  it('only shows the hub to a role that can neither switch nor edit it', async () => {
    openAreas({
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
    openAreas({
      replies: { area: () => Promise.resolve(pageOf(area({ gaps: ['retired'] }))) },
    });
    const its = await card();
    expect(its.getByText('Not in the last location import')).toBeInTheDocument();
    expect(its.queryByRole('button', { name: 'Edit' })).toBeNull();
  });
});

describe('the page itself', () => {
  it('a place out of the areas, and an address that is no code, look the same: not found', async () => {
    openAreas({ replies: { area: fails(apiError(404, 'NOT_FOUND', 'Not found.')) } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });

  it('keeps the page and an open form when reading again fails, with a way to try again', async () => {
    const app = openAreas();
    await app.user.click((await card()).getByRole('button', { name: 'Edit' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit the hub' }));
    const line = sheet.getByRole('textbox', { name: /^Address line 3/ });
    await app.user.type(line, 'Behind the bus stand');
    app.fake.reply('area', fails(asleep));
    await app.readAgain('area');
    // It is on the page behind the sheet, hidden from a screen reader till the sheet closes.
    expect(await screen.findByText('This sub-district did not load again')).toBeInTheDocument();
    expect(line).toBeInTheDocument();
    expect(line).toHaveValue('Behind the bus stand');
    await app.user.click(sheet.getByRole('button', { name: 'Cancel' }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(
      screen.getByText('What you see is from before. Logistics is asleep.'),
    ).toBeInTheDocument();
    expect(await card()).toBeDefined();
    app.fake.reply('area', () => Promise.resolve(pageOf()));
    await app.user.click(again);
    await waitFor(() => {
      expect(screen.queryByText('This sub-district did not load again')).toBeNull();
    });
  });

  it('a place that left the areas while it was open is not found any more', async () => {
    const app = openAreas();
    await card();
    app.fake.reply('area', fails(apiError(404, 'NOT_FOUND', 'Not found.')));
    await app.readAgain('area');
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });

  // A code has six digits at most, the first not 0: the server refuses any other as a mistake.
  it.each(['haveli', '0', '04185', '1234567', '99999999'])(
    'asks nothing of the server for an address that is no code: %s',
    async (code) => {
      const app = openAreas({ path: `/sub-districts/${code}` });
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Not found' }),
      ).toBeInTheDocument();
      expect(app.fake.inputs('area')).toEqual([]);
    },
  );

  it('offers a page that failed again, and "Refresh" reads the page and its list', async () => {
    const app = openAreas({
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
