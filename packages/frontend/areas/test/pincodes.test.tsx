import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';
import { logisticsPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { changeEffect } from '../src/pincodes.tsx';
import {
  ADMIN_PERMISSIONS,
  HAVELI,
  MAHARASHTRA,
  PUNE,
  WIDE,
  WIDE_PERMISSIONS,
  area,
  districtPage,
  mineOf,
  only,
  pageOf,
  pincode,
} from './fixtures.ts';
import { apiError, fails, openAreas } from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const REASON = 'The hub of Haveli is closer to it.';
const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.');
/** No answer came: the change may have been made all the same. */
const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
const row = async (code: string) =>
  within(await screen.findByRole('row', { name: new RegExp(code) }));
const codesShown = () =>
  within(screen.getByRole('grid'))
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent.slice(0, 6));

describe('what a change does, before it is saved (D-534 rule 3)', () => {
  const place = (name: string, live: boolean) => ({ code: 1, name, live });
  it.each([
    [place('Mulshi', true), place('Haveli', true), 'info', /go to the hub of Haveli from now on/],
    [place('Mulshi', false), place('Haveli', true), 'success', /becomes available/],
    [null, place('Haveli', true), 'success', /becomes available/],
    [place('Mulshi', true), place('Haveli', false), 'warning', /becomes unavailable/],
    [null, place('Haveli', false), 'info', /will be once Haveli is live/],
  ] as const)('from %o to %o', (now, next, tone, text) => {
    const effect = changeEffect(now, next);
    expect(effect.tone).toBe(tone);
    expect(effect.text).toMatch(text);
  });
});

describe('the pincodes of a sub-district (D-531)', () => {
  it('lists each with its places in the data, its sub-district and who chose it', async () => {
    const app = openAreas({
      replies: {
        areaPincodes: () =>
          Promise.resolve({
            items: [only, pincode({ otherStates: [{ code: 30, name: 'Goa' }] })],
          }),
      },
    });
    const first = await row('411001');
    expect(first.getByText('Haveli', { selector: 'li' })).toHaveTextContent('Haveli 12 villages');
    expect(first.getByText('From the data')).toBeInTheDocument();
    expect(first.queryByText('Needs a look')).toBeNull();
    // Its only place in the data is its sub-district: there is nowhere to move it.
    expect(first.queryByRole('button')).toBeNull();
    const second = await row('412108');
    expect(second.getByText('Needs a look')).toBeInTheDocument();
    expect(second.getByText('Also in Goa')).toBeInTheDocument();
    expect(second.getByText('Haveli', { selector: 'li' })).toHaveTextContent('Haveli 1 village');
    expect(await screen.findByText('2 pincodes. 1 pincode needs a look.')).toBeInTheDocument();

    await app.user.click(screen.getByRole('link', { name: 'Needs a look 1 pincodes' }));
    expect(app.where()).toBe('/sub-districts/4185?show=look');
    expect(codesShown()).toEqual(['412108']);
    await app.user.type(screen.getByRole('searchbox', { name: 'Find a pincode' }), '4110');
    expect(await screen.findAllByText('No pincode here has these digits.')).not.toHaveLength(0);
    await app.user.click(screen.getByRole('link', { name: 'All' }));
    expect(codesShown()).toEqual(['411001']);
  });

  it('"Looks right" takes one tap and no code, then reads the lists and the hub again', async () => {
    const app = openAreas({
      path: '/sub-districts/4185?show=look',
      stepUpUntil: null,
      replies: { pincodeLook: () => Promise.resolve(undefined) },
    });
    const button = (await row('412108')).getByRole('button', { name: '412108 looks right' });
    app.fake.reply('areaPincodes', () =>
      Promise.resolve({ items: [only, pincode({ review: false })] }),
    );
    await app.user.click(button);
    expect(await screen.findAllByText('Every pincode here has been looked at.')).not.toHaveLength(
      0,
    );
    expect(app.fake.inputs('pincodeLook')).toEqual([
      { params: { pincode: '412108' }, body: { stateCode: 27 } },
    ]);
    expect(app.fake.inputs('area')).toHaveLength(2);
    // Its button is gone with it: the focus stays in the list, on the count.
    await waitFor(() => {
      expect(screen.getByText('2 pincodes. None needs a look.')).toHaveFocus();
    });
  });

  it('says why a look was not saved', async () => {
    const app = openAreas({
      replies: { pincodeLook: fails(apiError(409, 'CONFLICT', 'It changed meanwhile.')) },
    });
    await app.user.click((await row('412108')).getByRole('button', { name: '412108 looks right' }));
    expect(await screen.findAllByText('412108 not saved')).not.toHaveLength(0);
    expect(screen.getAllByText('It changed meanwhile.')).not.toHaveLength(0);
  });

  it('"Look again" takes a look back with one tap and no code, then "Looks right" is there again (D-536)', async () => {
    const app = openAreas({
      stepUpUntil: null,
      replies: {
        areaPincodes: () => Promise.resolve({ items: [only, pincode({ review: false })] }),
        pincodeLookAgain: () => Promise.resolve(undefined),
      },
    });
    const its = await row('412108');
    expect(its.queryByRole('button', { name: '412108 looks right' })).toBeNull();
    // One place in the data: there is nothing to look at again.
    expect(
      (await row('411001')).queryByRole('button', { name: 'Look again at 411001' }),
    ).toBeNull();
    app.fake.reply('areaPincodes', () => Promise.resolve({ items: [only, pincode()] }));
    await app.user.click(its.getByRole('button', { name: 'Look again at 412108' }));
    expect(
      await (await row('412108')).findByRole('button', { name: '412108 looks right' }),
    ).toBeInTheDocument();
    const now = await row('412108');
    expect(now.getByText('Needs a look')).toBeInTheDocument();
    expect(now.queryByRole('button', { name: 'Look again at 412108' })).toBeNull();
    expect(app.fake.inputs('pincodeLookAgain')).toEqual([
      { params: { pincode: '412108' }, body: { stateCode: 27 } },
    ]);
    expect(app.fake.inputs('area')).toHaveLength(2);
    await waitFor(() => {
      expect(screen.getByText('2 pincodes. 1 pincode needs a look.')).toHaveFocus();
    });
  });

  it('says why a "Look again" was not saved, and leaves the row as it is', async () => {
    const app = openAreas({
      replies: {
        areaPincodes: () => Promise.resolve({ items: [pincode({ review: false })] }),
        pincodeLookAgain: fails(apiError(409, 'CONFLICT', 'It changed meanwhile.')),
      },
    });
    const its = await row('412108');
    await app.user.click(its.getByRole('button', { name: 'Look again at 412108' }));
    expect(await screen.findAllByText('412108 not saved')).not.toHaveLength(0);
    expect(screen.getAllByText('It changed meanwhile.')).not.toHaveLength(0);
    expect(its.getByRole('button', { name: 'Look again at 412108' })).toBeInTheDocument();
  });

  it('a look with no answer that was saved is shown by its row, with no word against it', async () => {
    let review = true;
    const app = openAreas({
      replies: {
        areaPincodes: () => Promise.resolve({ items: [only, pincode({ review })] }),
        pincodeLook: () => {
          review = false;
          return Promise.reject(lost);
        },
      },
    });
    await app.user.click((await row('412108')).getByRole('button', { name: '412108 looks right' }));
    await waitFor(async () => {
      expect((await row('412108')).queryByText('Needs a look')).toBeNull();
    });
    // The hub counts what needs a look, so it is read again too.
    expect(app.fake.inputs('area')).toHaveLength(2);
    expect(screen.queryByText(/not saved|Not known/)).toBeNull();
    await waitFor(() => {
      expect(screen.getByText('2 pincodes. None needs a look.')).toHaveFocus();
    });
  });

  it('a look with no answer that was not saved says so, and is not known when nobody can say', async () => {
    const app = openAreas({ replies: { pincodeLook: fails(lost) } });
    const press = async () => {
      await app.user.click(
        (await row('412108')).getByRole('button', { name: '412108 looks right' }),
      );
    };
    await press();
    expect(await screen.findAllByText('412108 not saved')).not.toHaveLength(0);
    app.fake.reply('areaPincodes', fails(asleep));
    await press();
    expect(await screen.findAllByText('Not known whether 412108 was saved')).not.toHaveLength(0);
  });

  it('a move with no answer: the row behind the form says what the server has', async () => {
    let its = pincode();
    const app = openAreas({
      replies: {
        areaPincodes: () => Promise.resolve({ items: [only, its] }),
        pincodePrimary: () => {
          its = pincode({ primary: only.primary, primaryBy: 'admin', review: false });
          return Promise.reject(lost);
        },
      },
    });
    await app.user.click((await row('412108')).getByRole('button', { name: 'Change 412108' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change 412108' }));
    await app.user.click(dialog.getByRole('radio', { name: 'Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText(lost.message)).toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(await (await row('412108')).findByText('Chosen by an Admin')).toBeInTheDocument();
  });

  it('moves a pincode within its data: what it does first, then the reason', async () => {
    const app = openAreas({
      replies: {
        pincodePrimary: () => Promise.resolve(undefined),
      },
    });
    await app.user.click((await row('412108')).getByRole('button', { name: 'Change 412108' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change 412108' }));
    expect(dialog.getByRole('radio', { name: 'Mulshi' })).toBeDisabled();
    // The move outside the data is a wider role's.
    expect(dialog.queryByRole('radio', { name: 'Another sub-district' })).toBeNull();
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText('Choose a sub-district.')).toBeInTheDocument();
    await app.user.click(dialog.getByRole('radio', { name: 'Haveli' }));
    expect(
      await dialog.findByText('It is not available now; it will be once Haveli is live.'),
    ).toBeInTheDocument();
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Its sub-district is Haveli now.')).not.toHaveLength(0);
    expect(app.fake.inputs('pincodePrimary')).toEqual([
      {
        params: { pincode: '412108' },
        body: { stateCode: 27, subDistrictCode: 4185, reason: REASON },
      },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('a change that takes its row off the list leaves the focus on the count; Cancel on its button', async () => {
    const app = openAreas({
      path: '/sub-districts/4185?show=look',
      replies: { pincodePrimary: () => Promise.resolve(undefined) },
    });
    const name = 'Change 412108';
    await app.user.click((await row('412108')).getByRole('button', { name }));
    await app.user.click(
      within(await screen.findByRole('dialog', { name })).getByRole('button', { name: 'Cancel' }),
    );
    const button = (await row('412108')).getByRole('button', { name });
    await waitFor(() => {
      expect(button).toHaveFocus();
    });

    await app.user.click(button);
    const dialog = within(await screen.findByRole('dialog', { name }));
    await app.user.click(dialog.getByRole('radio', { name: 'Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    app.fake.reply('areaPincodes', () => Promise.resolve({ items: [only] }));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(screen.getByText('1 pincode. None needs a look.')).toHaveFocus();
    });
  });

  it('a change waits for its own list only: the dialog closes on it, with the focus on the count', async () => {
    const app = openAreas({
      path: '/sub-districts/4185?show=look',
      replies: { pincodePrimary: () => Promise.resolve(undefined) },
    });
    const name = 'Change 412108';
    await app.user.click((await row('412108')).getByRole('button', { name }));
    const dialog = within(await screen.findByRole('dialog', { name }));
    await app.user.click(dialog.getByRole('radio', { name: 'Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    // The rest of the page does not answer, and the list answers late.
    app.fake.reply('area', () => new Promise(() => undefined));
    const list = Promise.withResolvers<unknown>();
    app.fake.reply('areaPincodes', () => list.promise);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('412108 moved')).not.toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole('dialog', { name })).toBeInTheDocument();
    list.resolve({ items: [only] });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByText('1 pincode. None needs a look.')).toHaveFocus();
    });
  });

  it('stays while the move is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const app = openAreas({ replies: { pincodePrimary: held.reply } });
    const name = 'Change 412108';
    await app.user.click((await row('412108')).getByRole('button', { name }));
    const dialog = within(await screen.findByRole('dialog', { name }));
    await app.user.click(dialog.getByRole('radio', { name: 'Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await expectDialogHeld({ user: app.user, name, send: 'Change', held, error: asleep });
  });

  it('a pincode another live sub-district serves is its to move', async () => {
    openAreas({
      replies: {
        areaPincodes: () =>
          Promise.resolve({
            items: [
              pincode({
                movable: false,
                review: false,
                primary: { code: 4186, name: 'Mulshi', district: HAVELI.district, live: true },
              }),
            ],
          }),
      },
    });
    const its = await row('412108');
    expect(its.getByText('Mulshi serves it now: its Admin can move it.')).toBeInTheDocument();
    // A look moves nothing, so it is still this Admin's too.
    expect(its.getAllByRole('button').map((one) => one.textContent)).toEqual(['Look again']);
  });

  it('a wider role moves one outside the data: the district, then its sub-district', async () => {
    const app = openAreas({
      permissions: WIDE_PERMISSIONS,
      replies: {
        myAreas: () => Promise.resolve(WIDE),
        areaState: () => Promise.resolve({ state: MAHARASHTRA, districts: [PUNE] }),
        areaDistrict: () =>
          Promise.resolve(
            districtPage(
              area(),
              area({ code: 4186, name: 'Mulshi' }),
              area({ code: 4187, name: 'Maval', live: true }),
              area({ code: 4188, name: 'Mulshi old', gaps: ['retired'] }),
            ),
          ),
        pincodeOverride: () => Promise.resolve(undefined),
      },
    });
    // Even a pincode with one place in the data can go elsewhere with this right.
    expect((await row('411001')).getByRole('button', { name: 'Change 411001' })).toBeVisible();
    await app.user.click((await row('412108')).getByRole('button', { name: 'Change 412108' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change 412108' }));
    await app.user.click(dialog.getByRole('radio', { name: 'Another sub-district' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(
      await dialog.findByText('Choose the district, then its sub-district.'),
    ).toBeInTheDocument();
    await app.user.type(await dialog.findByRole('combobox', { name: /^District/ }), 'pu');
    await app.user.click(await screen.findByRole('option', { name: 'Pune' }));
    await app.user.type(dialog.getByRole('combobox', { name: /^Sub-district/ }), 'm');
    // Those of the data are options above, its sub-district now too; a retired one is no place.
    expect((await screen.findAllByRole('option')).map((one) => one.textContent)).toEqual(['Maval']);
    await app.user.click(screen.getByRole('option', { name: 'Maval' }));
    expect(await dialog.findByText(/the hub of Maval serves it/)).toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('pincodeOverride')).toEqual([
        {
          params: { pincode: '412108' },
          body: { stateCode: 27, subDistrictCode: 4187, reason: REASON },
        },
      ]);
    });
    expect(app.fake.inputs('pincodePrimary')).toEqual([]);
  });

  it('"Another sub-district" with no place: the next one to choose has the message and the focus', async () => {
    const app = openAreas({
      permissions: WIDE_PERMISSIONS,
      replies: {
        myAreas: () => Promise.resolve(WIDE),
        areaState: () => Promise.resolve({ state: MAHARASHTRA, districts: [PUNE] }),
        areaDistrict: () =>
          Promise.resolve(districtPage(area(), area({ code: 4187, name: 'Maval', live: true }))),
      },
    });
    await app.user.click((await row('412108')).getByRole('button', { name: 'Change 412108' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change 412108' }));
    await app.user.click(dialog.getByRole('radio', { name: 'Another sub-district' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    const change = dialog.getByRole('button', { name: 'Change' });
    const box = (name: RegExp) => dialog.getByRole('combobox', { name });
    const isAsked = async (name: RegExp) => {
      await waitFor(() => {
        expect(box(name)).toHaveFocus();
      });
      expect(box(name)).toBeInvalid();
      expect(box(name)).toHaveAccessibleDescription(/Choose the district, then its sub-district/);
    };
    await app.user.click(change);
    await isAsked(/^District/);
    expect(box(/^Sub-district/)).toBeValid();
    await app.user.type(box(/^District/), 'pu');
    await app.user.click(await screen.findByRole('option', { name: 'Pune' }));
    await app.user.click(change);
    await isAsked(/^Sub-district/);
    expect(box(/^District/)).toBeValid();
  });

  it('"Another sub-district" chosen again shows the place it sends', async () => {
    const app = openAreas({
      permissions: WIDE_PERMISSIONS,
      replies: {
        myAreas: () => Promise.resolve(WIDE),
        areaState: () => Promise.resolve({ state: MAHARASHTRA, districts: [PUNE] }),
        areaDistrict: () =>
          Promise.resolve(districtPage(area(), area({ code: 4187, name: 'Maval', live: true }))),
        pincodeOverride: () => Promise.resolve(undefined),
      },
    });
    await app.user.click((await row('412108')).getByRole('button', { name: 'Change 412108' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change 412108' }));
    await app.user.click(dialog.getByRole('radio', { name: 'Another sub-district' }));
    await app.user.type(await dialog.findByRole('combobox', { name: /^District/ }), 'pu');
    await app.user.click(await screen.findByRole('option', { name: 'Pune' }));
    await app.user.type(dialog.getByRole('combobox', { name: /^Sub-district/ }), 'm');
    await app.user.click(await screen.findByRole('option', { name: 'Maval' }));
    await app.user.click(dialog.getByRole('radio', { name: 'Haveli' }));
    await app.user.click(dialog.getByRole('radio', { name: 'Another sub-district' }));
    expect(await dialog.findByRole('combobox', { name: /^District/ })).toHaveValue('Pune');
    expect(dialog.getByRole('combobox', { name: /^Sub-district/ })).toHaveValue('Maval');

    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('pincodeOverride')).toMatchObject([
        { body: { subDistrictCode: 4187 } },
      ]);
    });
  });

  it('only shows the pincodes to a role with no right to change them', async () => {
    openAreas({
      replies: {
        areaPincodes: () =>
          Promise.resolve({ items: [pincode(), pincode({ pincode: '412109', review: false })] }),
      },
      permissions: ADMIN_PERMISSIONS.filter(
        (name) =>
          name !== logisticsPermissions.pincodeLook.name &&
          name !== logisticsPermissions.pincodePrimary.name,
      ),
    });
    expect((await row('412108')).queryByRole('button')).toBeNull();
    expect((await row('412109')).queryByRole('button')).toBeNull();
  });

  it('a list that did not load says why, and "Try again" asks again', async () => {
    const app = openAreas({
      replies: {
        areaPincodes: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.')),
      },
    });
    expect(await screen.findByText('The pincodes did not load')).toBeInTheDocument();
    app.fake.reply('areaPincodes', () => Promise.resolve({ items: [only] }));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await row('411001')).toBeDefined();
  });

  it('keeps the pincodes, their count and an open change when reading again fails', async () => {
    const app = openAreas();
    await app.user.click((await row('412108')).getByRole('button', { name: 'Change 412108' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Change 412108' }));
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, REASON);
    app.fake.reply('areaPincodes', fails(asleep));
    await app.readAgain('areaPincodes');
    // It is on the page behind the dialog, hidden from a screen reader till the dialog closes.
    expect(await screen.findByText('The pincodes did not load again')).toBeInTheDocument();
    expect(reason).toHaveValue(REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(codesShown()).toEqual(['411001', '412108']);
    expect(screen.getByText('2 pincodes. 1 pincode needs a look.')).toBeInTheDocument();
    app.fake.reply('areaPincodes', () => Promise.resolve({ items: [only] }));
    await app.user.click(again);
    await waitFor(() => {
      expect(screen.queryByText('The pincodes did not load again')).toBeNull();
    });
    expect(codesShown()).toEqual(['411001']);
  });
});

describe('the pincodes with no mapping (D-531 rule 8)', () => {
  const path = '/sub-districts/4185?view=no-mapping';
  const lonely = {
    pincode: '411099',
    state: HAVELI.state,
    otherStates: [{ code: 30, name: 'Goa' }],
  };

  it("maps one of the state's here, with the reason", async () => {
    const app = openAreas({
      path,
      replies: {
        area: () => Promise.resolve(pageOf(area({ live: true }))),
        areaUnmapped: () =>
          Promise.resolve({ items: [lonely, { ...lonely, pincode: '416001', otherStates: [] }] }),
        pincodePrimary: () => Promise.resolve(undefined),
      },
    });
    expect(
      await screen.findByText('2 pincodes with no mapping in Maharashtra.'),
    ).toBeInTheDocument();
    expect((await row('411099')).getByText('Also in Goa')).toBeInTheDocument();
    await app.user.click((await row('411099')).getByRole('button', { name: 'Map here: 411099' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Map 411099 to Haveli' }));
    expect(
      dialog.getByText('It becomes available: the hub of Haveli serves it.'),
    ).toBeInTheDocument();
    // It opens on its one field (DS-6.11), and what the change does is said with it.
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription(/ It becomes available: the hub of Haveli/);
    await app.user.type(reason, REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Map here' }));
    expect(await screen.findAllByText('411099 mapped')).not.toHaveLength(0);
    expect(app.fake.inputs('pincodePrimary')).toEqual([
      {
        params: { pincode: '411099' },
        body: { stateCode: 27, subDistrictCode: 4185, reason: REASON },
      },
    ]);
    await waitFor(() => {
      expect(app.fake.inputs('areaUnmapped')).toHaveLength(2);
    });
  });

  it('the last one mapped takes its button with it: the focus is on the first line of the tab', async () => {
    const app = openAreas({
      path,
      replies: {
        areaUnmapped: () => Promise.resolve({ items: [lonely] }),
        pincodePrimary: () => Promise.resolve(undefined),
      },
    });
    await app.user.click((await row('411099')).getByRole('button', { name: 'Map here: 411099' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Map 411099 to Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    app.fake.reply('areaUnmapped', () => Promise.resolve({ items: [] }));
    await app.user.click(dialog.getByRole('button', { name: 'Map here' }));
    await waitFor(() => {
      expect(screen.getByText(/^The data has no sub-district for these pincodes/)).toHaveFocus();
    });
  });

  it('a mapping with no answer: the list behind the form says what the server has', async () => {
    let items = [lonely];
    const app = openAreas({
      path,
      replies: {
        areaUnmapped: () => Promise.resolve({ items }),
        pincodePrimary: () => {
          items = [];
          return Promise.reject(lost);
        },
      },
    });
    await app.user.click((await row('411099')).getByRole('button', { name: 'Map here: 411099' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Map 411099 to Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Map here' }));
    expect(await dialog.findByText(lost.message)).toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findAllByText('Every pincode of Maharashtra has a sub-district.'),
    ).not.toHaveLength(0);
  });

  it('a mapping waits for its own list only, with the focus on the first line after it', async () => {
    const app = openAreas({
      path,
      replies: {
        areaUnmapped: () => Promise.resolve({ items: [lonely] }),
        pincodePrimary: () => Promise.resolve(undefined),
      },
    });
    await app.user.click((await row('411099')).getByRole('button', { name: 'Map here: 411099' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Map 411099 to Haveli' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    app.fake.reply('area', () => new Promise(() => undefined));
    const list = Promise.withResolvers<unknown>();
    app.fake.reply('areaUnmapped', () => list.promise);
    await app.user.click(dialog.getByRole('button', { name: 'Map here' }));
    expect(await screen.findAllByText('411099 mapped')).not.toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole('dialog', { name: 'Map 411099 to Haveli' })).toBeInTheDocument();
    list.resolve({ items: [] });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByText(/^The data has no sub-district for these pincodes/)).toHaveFocus();
    });
  });

  it('stays while the mapping is on its way, so a refusal finds its form', async () => {
    const held = heldReply();
    const app = openAreas({
      path,
      replies: {
        areaUnmapped: () => Promise.resolve({ items: [lonely] }),
        pincodePrimary: held.reply,
      },
    });
    await app.user.click((await row('411099')).getByRole('button', { name: 'Map here: 411099' }));
    const name = 'Map 411099 to Haveli';
    const dialog = within(await screen.findByRole('dialog', { name }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await expectDialogHeld({ user: app.user, name, send: 'Map here', held, error: asleep });
  });

  it('keeps the pincodes, their count and an open mapping when reading again fails', async () => {
    const app = openAreas({
      path,
      replies: { areaUnmapped: () => Promise.resolve({ items: [lonely] }) },
    });
    await app.user.click((await row('411099')).getByRole('button', { name: 'Map here: 411099' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Map 411099 to Haveli' }));
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, REASON);
    app.fake.reply('areaUnmapped', fails(asleep));
    await app.readAgain('areaUnmapped');
    expect(await screen.findByText('The pincodes did not load again')).toBeInTheDocument();
    expect(reason).toHaveValue(REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(codesShown()).toEqual(['411099']);
    expect(screen.getByText('1 pincode with no mapping in Maharashtra.')).toBeInTheDocument();
    app.fake.reply('areaUnmapped', () => Promise.resolve({ items: [] }));
    await app.user.click(again);
    expect(
      await screen.findAllByText('Every pincode of Maharashtra has a sub-district.'),
    ).not.toHaveLength(0);
    expect(screen.queryByText('The pincodes did not load again')).toBeNull();
  });

  it('says when every pincode of the state has a sub-district', async () => {
    const app = openAreas({ path, replies: { myAreas: () => Promise.resolve(mineOf(HAVELI)) } });
    expect(
      await screen.findAllByText('Every pincode of Maharashtra has a sub-district.'),
    ).not.toHaveLength(0);
    // The other tab is a link beside it.
    await app.user.click(
      within(screen.getByRole('navigation', { name: 'Lists' })).getByRole('link', {
        name: 'Pincodes',
      }),
    );
    expect(app.where()).toBe('/sub-districts/4185');
  });
});
