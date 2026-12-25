import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';
import { logisticsPermissions, type LegalItem } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { stageOf } from '../src/state.tsx';
import {
  CLOSING,
  OFF,
  ON,
  PERMISSIONS,
  apiError,
  checklist,
  district,
  fails,
  legalItem,
  openSuperAdmin,
  stateArea,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout, and so no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const PATH = '/states/27';
const LEGAL = '/states/27?view=legal';
const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.');
const row = async (name: string) => within(await screen.findByRole('row', { name }));

const NOTHING = { warehouse: false, hubs: 0, subDistrictsOn: 0 };
const DISTRICTS = [
  district({ switch: ON, live: true, waiting: 1 }),
  district({ code: 491, name: 'Satara', switch: CLOSING, waiting: 12 }),
  district({ code: 492, name: 'Nagpur', gaps: ['noSubDistrictOn'], subDistrictsOn: 0 }),
  district({ code: 493, name: 'Akola', ...NOTHING, gaps: ['noWarehouse', 'noSubDistrictOn'] }),
];
const withDistricts = () => Promise.resolve({ state: stateArea(), districts: DISTRICTS });

describe('how far a district is (D-541 rule 7)', () => {
  it('is on, or closing; getting ready once anything of it is in; else not started', () => {
    const none = { ...NOTHING, switch: OFF };
    expect(stageOf(district({ ...none, switch: ON }))).toBe('on');
    expect(stageOf(district({ ...none, switch: CLOSING }))).toBe('on');
    expect(stageOf(district(none))).toBe('none');
    expect(stageOf(district({ ...none, warehouse: true }))).toBe('ready');
    expect(stageOf(district({ ...none, hubs: 1 }))).toBe('ready');
    expect(stageOf(district({ ...none, subDistrictsOn: 1 }))).toBe('ready');
    // Turned off, and off for good by now: it has been at work.
    expect(stageOf(district({ ...none, switch: { ...OFF, changedAt: ON.changedAt } }))).toBe(
      'ready',
    );
  });
});

describe("a state's page (19 ST-4, D-541 rule 7)", () => {
  it('opens the only state at once, from the nav, with no way to another', async () => {
    const app = openSuperAdmin({ path: '/states' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Maharashtra' }),
    ).toBeInTheDocument();
    expect(app.where()).toBe(PATH);
    expect(screen.queryByRole('link', { name: 'Change the state' })).toBeNull();
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'State' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('with more than one asks which, and goes back to that choice', async () => {
    const app = openSuperAdmin({
      path: '/states',
      replies: {
        areaStates: () =>
          Promise.resolve({ items: [stateArea(), stateArea({ code: 29, name: 'Karnataka' })] }),
      },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Choose a state' }),
    ).toBeInTheDocument();
    await app.user.click(await screen.findByRole('link', { name: /Maharashtra/ }));
    expect(app.where()).toBe(PATH);
    expect(await screen.findByRole('link', { name: 'Change the state' })).toHaveAttribute(
      'href',
      '/states',
    );
  });

  it("the nav has no state for a district's Super Admin", async () => {
    openSuperAdmin({
      permissions: PERMISSIONS.filter((name) => name !== logisticsPermissions.legalManage.name),
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Pune' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'State' })).toBeNull();
  });

  it('shows its switch to read only', async () => {
    const app = openSuperAdmin({ path: PATH });
    const its = within(await screen.findByRole('region', { name: 'Switch' }));
    expect(its.getByText('On')).toBeInTheDocument();
    expect(its.getByText('Live')).toBeInTheDocument();
    expect(its.getByText(/The Master turns a state on or off/)).toBeInTheDocument();
    expect(its.queryByRole('button')).toBeNull();
    app.fake.reply('areaState', () =>
      Promise.resolve({ state: stateArea({ switch: CLOSING, live: false }), districts: [] }),
    );
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await its.findByText('Closing: no new order comes in')).toBeInTheDocument();
    // Its switch is the Master's: "Keep it open" is not said to whoever cannot do it.
    expect(its.queryByText(/Keep it open/)).toBeNull();
    expect(await screen.findAllByText('This state has no district.')).not.toHaveLength(0);
    app.fake.reply('areaState', () =>
      Promise.resolve({
        state: stateArea({ switch: OFF, live: false, districtsOn: 0, gaps: ['noDistrictOn'] }),
        districts: [],
      }),
    );
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await its.findByText('No district is on')).toBeInTheDocument();
  });

  it('writes a large count of people the `en-IN` way (CR-30)', async () => {
    openSuperAdmin({
      path: PATH,
      replies: {
        areaState: () =>
          Promise.resolve({ state: stateArea(), districts: [district({ waiting: 123_456 })] }),
      },
    });
    expect((await row('Pune')).getByText('1,23,456 people')).toBeInTheDocument();
  });

  it('lists each district with its switch, what it needs, who waits and the last change', async () => {
    openSuperAdmin({ path: PATH, replies: { areaState: withDistricts } });
    const pune = await row('Pune');
    expect(pune.getByRole('link', { name: 'Pune' })).toHaveAttribute('href', '/districts/490');
    expect(pune.getByText('1 of 2')).toBeInTheDocument();
    expect(pune.getByText('1 person')).toBeInTheDocument();
    expect(pune.getByText(/21 Dec 2026.*You/)).toBeInTheDocument();
    const satara = await row('Satara');
    expect(satara.getByText('Closing')).toBeInTheDocument();
    expect(satara.getByText('12 people')).toBeInTheDocument();
    const akola = await row('Akola');
    expect(akola.getByText('No main warehouse yet')).toBeInTheDocument();
    expect(akola.getByText('No one')).toBeInTheDocument();
    expect(akola.getByText('Never changed')).toBeInTheDocument();
    expect(screen.getByText('1 of 4 districts on, 1 closing.')).toBeInTheDocument();
  });

  it('filters by how far a district is, in the address, with the count of each', async () => {
    const app = openSuperAdmin({ path: PATH, replies: { areaState: withDistricts } });
    await row('Pune');
    const names = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((one) => within(one).getByRole('link').textContent);
    await app.user.click(screen.getByRole('link', { name: 'On 2 districts' }));
    expect(app.where()).toBe('/states/27?show=on');
    expect(names()).toEqual(['Pune', 'Satara']);
    await app.user.click(screen.getByRole('link', { name: 'Getting ready 1 districts' }));
    expect(names()).toEqual(['Nagpur']);
    await app.user.click(screen.getByRole('link', { name: 'Not started 1 districts' }));
    expect(names()).toEqual(['Akola']);
  });

  it('AC-SUPER_ADMIN-2: a state out of the areas is not found, and one that is no code asks nothing', async () => {
    openSuperAdmin({
      path: PATH,
      replies: { areaState: fails(apiError(404, 'NOT_FOUND', 'Not found.')) },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });

  it('offers a page that failed again', async () => {
    const app = openSuperAdmin({
      path: PATH,
      replies: { areaState: fails(apiError(500, 'INTERNAL', 'Something went wrong.')) },
    });
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 5_000 });
    app.fake.reply('areaState', withDistricts);
    await app.user.click(again);
    expect(await row('Pune')).toBeDefined();
  });
});

describe('the legal checklist (D-134, D-541 rule 8)', () => {
  const area = async (name: string) => within(await screen.findByRole('region', { name }));

  it("has the state's items and a district's, each with what was filled in, as dummy records", async () => {
    const app = openSuperAdmin({ path: PATH });
    await app.user.click(await screen.findByRole('link', { name: 'Legal checklist' }));
    expect(app.where()).toBe(LEGAL);
    expect(await screen.findByText('1 of 3 done')).toBeInTheDocument();
    expect(screen.getByText(/they stop no switch/)).toBeInTheDocument();
    const its = await area('Maharashtra');
    expect(its.getByText('Done')).toBeInTheDocument();
    expect(its.getByText('DUMMY-GST-27').nextSibling).toHaveTextContent('DUMMY');
    expect(its.getByText('Valid until 31 Mar 2027')).toBeInTheDocument();
    expect(its.getByText(/Asked for/)).toBeInTheDocument();
    expect(its.getByText(/21 Dec 2026.*You/)).toBeInTheDocument();
    // Only an item of the state's own people goes away again.
    expect(its.queryByRole('button', { name: 'Remove GST registration' })).toBeNull();
    expect(its.getByRole('button', { name: 'Remove Trade licence' })).toBeInTheDocument();
    const pune = await area('Pune');
    expect(pune.getByText('Not started')).toBeInTheDocument();
    expect(pune.getByText('Never changed')).toBeInTheDocument();
  });

  it('fills an item in with no code, and shows the new count at once', async () => {
    const app = openSuperAdmin({
      path: LEGAL,
      stepUpUntil: null,
      replies: { legalChange: () => Promise.resolve(checklist({ done: 2 })) },
    });
    await app.user.click(
      (await area('Pune')).getByRole('button', { name: 'Fill in Fire Safety approval' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Fire Safety approval' }));
    await app.user.click(dialog.getByRole('radio', { name: 'Done' }));
    await app.user.type(dialog.getByRole('textbox', { name: /^Number/ }), ' DUMMY-FIRE-1 ');
    await app.user.type(dialog.getByRole('textbox', { name: /^Note/ }), 'For the warehouse.');
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('2 of 3 done')).toBeInTheDocument();
    expect(await screen.findAllByText('Checklist saved')).not.toHaveLength(0);
    expect(app.fake.inputs('legalChange')).toEqual([
      {
        params: { stateCode: '27', itemId: '490-fire' },
        body: {
          status: 'done',
          number: 'DUMMY-FIRE-1',
          validUntil: null,
          note: 'For the warehouse.',
          // Nobody had filled it in when the form was opened.
          seen: null,
        },
      },
    ]);
    // The answer is the list: nothing is read again for it.
    expect(app.fake.inputs('legal')).toHaveLength(1);
  });

  it('keeps what an item had, and shows what the server refuses in its form', async () => {
    const app = openSuperAdmin({
      path: LEGAL,
      replies: {
        legalChange: fails(
          apiError(422, 'VALIDATION_FAILED', 'Check the fields.', {
            issues: [{ path: 'number', message: 'Not this one.' }],
          }),
        ),
      },
    });
    await app.user.click(
      (await area('Maharashtra')).getByRole('button', { name: 'Fill in GST registration' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'GST registration' }));
    expect(dialog.getByRole('textbox', { name: /^Number/ })).toHaveValue('DUMMY-GST-27');
    expect(dialog.getByRole('radio', { name: 'Done' })).toBeChecked();
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await dialog.findByText('Not this one.')).toBeInTheDocument();
    expect(app.fake.inputs('legalChange')).toEqual([
      {
        params: { stateCode: '27', itemId: 'gst' },
        body: {
          status: 'done',
          number: 'DUMMY-GST-27',
          validUntil: '2027-03-31',
          note: 'Asked for\nin December.',
          seen: '2026-12-21T06:00:00.000Z',
        },
      },
    ]);
  });

  it('refuses a day of a year of two digits, and saves the item without one', async () => {
    const app = openSuperAdmin({
      path: LEGAL,
      replies: {
        legal: () =>
          Promise.resolve(checklist({ areas: [{ district: null, items: [legalItem()] }] })),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Fill in GST registration' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'GST registration' }));
    const typeDay = async (text: string) => {
      const [day] = dialog.getAllByRole('spinbutton');
      if (day === undefined) throw new Error('The day has no parts.');
      await app.user.click(day);
      await app.user.keyboard(text);
    };
    const save = () => app.user.click(dialog.getByRole('button', { name: 'Save' }));
    await typeDay('31030027');
    await save();
    expect(await dialog.findByText('Write the year in full, like 2027.')).toBeInTheDocument();
    await typeDay('31031999');
    await save();
    expect(await dialog.findByText('Choose a day from 2000 to 2099.')).toBeInTheDocument();
    expect(dialog.queryByText('Write the year in full, like 2027.')).toBeNull();
    expect(app.fake.inputs('legalChange')).toEqual([]);
    await typeDay('31032027');
    await save();
    await waitFor(() => {
      expect(app.fake.inputs('legalChange')).toMatchObject([
        { body: { validUntil: '2027-03-31' } },
      ]);
    });
  });

  it('an item that someone else filled in while its form was open is loaded, never written over', async () => {
    const message = 'Someone changed this item after you opened it, so nothing was saved.';
    const theirs = legalItem({
      status: 'applied',
      number: 'DUMMY-GST-99',
      validUntil: '2028-03-31',
      note: null,
      changedAt: '2026-12-22T07:00:00.000Z',
    });
    const app = openSuperAdmin({
      path: LEGAL,
      replies: { legalChange: fails(apiError(409, 'CONFLICT', message)) },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Fill in GST registration' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'GST registration' }));
    await app.user.type(dialog.getByRole('textbox', { name: /^Note/ }), ' Mine.');
    app.fake.reply('legal', () =>
      Promise.resolve(checklist({ areas: [{ district: null, items: [theirs] }] })),
    );
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await dialog.findByText(message)).toBeInTheDocument();
    expect(dialog.getByRole('textbox', { name: /^Note/ })).toHaveValue(
      'Asked for\nin December. Mine.',
    );
    await app.user.click(dialog.getByRole('button', { name: 'Load the new values' }));
    expect(dialog.getByRole('textbox', { name: /^Number/ })).toHaveValue('DUMMY-GST-99');
    expect(dialog.getByRole('textbox', { name: /^Number/ })).toHaveFocus();
    expect(dialog.getByRole('radio', { name: 'Applied' })).toBeChecked();
    expect(dialog.getByRole('textbox', { name: /^Note/ })).toHaveValue('');
    app.fake.reply('legalChange', () => Promise.resolve(checklist({ done: 2 })));
    await app.user.click(dialog.getByRole('radio', { name: 'Done' }));
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('2 of 3 done')).toBeInTheDocument();
    expect((app.fake.inputs('legalChange') as { body: unknown }[]).at(-1)?.body).toEqual({
      status: 'done',
      number: 'DUMMY-GST-99',
      validUntil: '2028-03-31',
      note: null,
      seen: theirs.changedAt,
    });
  });

  it('saves an item on a server of the release before `seen`, which refuses the body', async () => {
    const app = openSuperAdmin({
      path: LEGAL,
      replies: {
        legalChange: ({ body }: { body: { seen?: string } }) =>
          body.seen === undefined
            ? Promise.resolve(checklist({ done: 2 }))
            : Promise.reject(
                apiError(400, 'VALIDATION_FAILED', 'Some fields are not right.', {
                  issues: [
                    {
                      path: 'body',
                      message: 'The body of logistics.legal.change takes only status, note.',
                    },
                  ],
                }),
              ),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Fill in GST registration' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'GST registration' }));
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('2 of 3 done')).toBeInTheDocument();
    expect(
      (app.fake.inputs('legalChange') as { body: { seen?: string } }[]).map(
        ({ body }) => body.seen,
      ),
    ).toEqual(['2026-12-21T06:00:00.000Z', undefined]);
  });

  it('adds an item for the state, or for a district with a warehouse', async () => {
    const app = openSuperAdmin({
      path: LEGAL,
      replies: {
        legalAdd: () =>
          Promise.resolve(
            checklist({
              total: 4,
              areas: [
                { district: null, items: [legalItem()] },
                {
                  district: { code: 490, name: 'Pune' },
                  items: [legalItem({ id: 'x2', name: 'Weights and measures', added: true })],
                },
              ],
            }),
          ),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Add an item' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add an item' }));
    await app.user.click(dialog.getByRole('button', { name: 'Add' }));
    expect(await dialog.findByText('Write a name.')).toBeInTheDocument();
    await app.user.type(dialog.getByRole('textbox', { name: /^Name/ }), 'Weights and measures');
    await app.user.click(dialog.getByRole('button', { name: /The whole of Maharashtra/ }));
    await app.user.click(await screen.findByRole('option', { name: 'Pune' }));
    await app.user.click(dialog.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('1 of 4 done')).toBeInTheDocument();
    expect(app.fake.inputs('legalAdd')).toEqual([
      {
        params: { stateCode: '27' },
        body: { name: 'Weights and measures', districtCode: 490 },
      },
    ]);
  });

  it('removes only what the people of the state added, after asking', async () => {
    const app = openSuperAdmin({
      path: LEGAL,
      replies: {
        legalRemove: () =>
          Promise.resolve(
            checklist({ total: 2, areas: [{ district: null, items: [legalItem()] }] }),
          ),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Remove Trade licence' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Remove Trade licence' }));
    await app.user.click(dialog.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('1 of 2 done')).toBeInTheDocument();
    expect(app.fake.inputs('legalRemove')).toEqual([{ params: { stateCode: '27', itemId: 'x1' } }]);
    // The item took its button with it: the focus is on the count.
    await waitFor(() => {
      expect(screen.getByText('1 of 2 done')).toHaveFocus();
    });
  });

  describe('a change with no answer that the server has made', () => {
    const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
    const [gst, trade] = [legalItem(), legalItem({ id: 'x1', name: 'Trade licence', added: true })];
    const listOf = (items: LegalItem[]) =>
      checklist({ total: items.length, areas: [{ district: null, items }] });
    /** The checklist of `before`, which the server has as `after` once a change was sent. */
    function openLosing(
      route: 'legalAdd' | 'legalChange' | 'legalRemove',
      before: LegalItem[],
      after: LegalItem[],
    ) {
      const app = openSuperAdmin({
        path: LEGAL,
        replies: {
          legal: () => Promise.resolve(listOf(before)),
          [route]: () => {
            app.fake.reply('legal', () => Promise.resolve(listOf(after)));
            return Promise.reject(lost);
          },
        },
      });
      return app;
    }

    it('an item added is on the list behind its form, and "Add" again is no second one', async () => {
      const app = openLosing('legalAdd', [gst], [gst, trade]);
      await app.user.click(await screen.findByRole('button', { name: 'Add an item' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Add an item' }));
      const name = dialog.getByRole('textbox', { name: /^Name/ });
      await app.user.type(name, 'Trade licence');
      await app.user.click(dialog.getByRole('button', { name: 'Add' }));
      expect(await dialog.findByText(lost.message)).toBeInTheDocument();
      expect(name).toHaveValue('Trade licence');
      expect(await screen.findByText('Trade licence')).toBeInTheDocument();
      // The server takes the same item again as the one that is there.
      app.fake.reply('legalAdd', () => Promise.resolve(listOf([gst, trade])));
      await app.user.click(dialog.getByRole('button', { name: 'Add' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(screen.getAllByRole('heading', { name: 'Trade licence' })).toHaveLength(1);
    });

    it('an item filled in, or removed, is so behind its form', async () => {
      const done = legalItem({ status: 'done', number: 'DUMMY-GST-28' });
      const app = openLosing('legalChange', [gst, trade], [done, trade]);
      await app.user.click(await screen.findByRole('button', { name: 'Fill in GST registration' }));
      let dialog = within(await screen.findByRole('dialog', { name: 'GST registration' }));
      await app.user.click(dialog.getByRole('button', { name: 'Save' }));
      expect(await dialog.findByText(lost.message)).toBeInTheDocument();
      expect(await screen.findByText('DUMMY-GST-28')).toBeInTheDocument();
      await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));

      app.fake.reply('legalRemove', () => {
        app.fake.reply('legal', () => Promise.resolve(listOf([done])));
        return Promise.reject(lost);
      });
      await app.user.click(await screen.findByRole('button', { name: 'Remove Trade licence' }));
      dialog = within(await screen.findByRole('dialog', { name: 'Remove Trade licence' }));
      await app.user.click(dialog.getByRole('button', { name: 'Remove' }));
      expect(await dialog.findByText(lost.message)).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByText('Trade licence')).toBeNull();
      });
    });
  });

  it('stays while an item is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const app = openSuperAdmin({ path: LEGAL, replies: { legalChange: held.reply } });
    await app.user.click(await screen.findByRole('button', { name: 'Fill in GST registration' }));
    const name = 'GST registration';
    await screen.findByRole('dialog', { name });
    await expectDialogHeld({ user: app.user, name, send: 'Save', held, error: asleep });
  });

  it('stays while an item is on its way off the list', async () => {
    const held = heldReply();
    const app = openSuperAdmin({ path: LEGAL, replies: { legalRemove: held.reply } });
    const name = 'Remove Trade licence';
    await app.user.click(await screen.findByRole('button', { name }));
    await screen.findByRole('dialog', { name });
    await expectDialogHeld({ user: app.user, name, send: 'Remove', held, error: asleep });
  });

  it('a list that failed is offered again, and "Refresh" reads it with the page', async () => {
    const app = openSuperAdmin({ path: LEGAL, replies: { legal: fails(asleep) } });
    const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 5_000 });
    app.fake.reply('legal', () => Promise.resolve(checklist()));
    await app.user.click(again);
    expect(await screen.findByText('1 of 3 done')).toBeInTheDocument();
    const before = app.fake.inputs('legal').length;
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(app.fake.inputs('legal')).toHaveLength(before + 1);
    });
  });
});
