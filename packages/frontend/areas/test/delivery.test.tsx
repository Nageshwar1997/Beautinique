import { createFakeClock } from '@beautinique/shared-clock';
import {
  DEFAULT_DELIVERY_TERMS,
  deliverySettingsSchema,
  logisticsRoutes,
  type DeliveryChange,
  type DeliverySettings,
} from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DELIVERY_ROUTES, DISTRICT_DELIVERY_ROUTES } from '../src/index.ts';
import {
  SETTING_TEXT,
  daysWords,
  holidayDayWords,
  listOf,
  promiseWords,
  settingWords,
} from '../src/delivery-words.ts';
import {
  FRESH,
  GOA,
  MAHARASHTRA,
  MASTER_PERMISSIONS,
  OWNER_ID,
  TUESDAY,
  WIDE_PERMISSIONS,
  afterChange,
  deliveryOf,
} from './fixtures.ts';
import { apiError, fails, openAreas, type OpenOptions } from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const REASON = 'The courier rates went up this month.';
const TAB = '/areas?view=delivery';
const PUNE = `${TAB}&state=27&district=490`;

/** Master's tab, whose changes the fake service keeps. */
function openTab(options: OpenOptions = {}) {
  return openAreas({
    app: 'master',
    path: PUNE,
    permissions: MASTER_PERMISSIONS,
    clock: createFakeClock(TUESDAY),
    ...options,
  });
}

/** Replies of one level that keep what is changed, as the service does. */
function keeping(first: DeliverySettings) {
  let now = first;
  return {
    read: () => Promise.resolve(now),
    change: ({ body }: { body: { change: DeliveryChange } }) => {
      now = afterChange(now, body.change);
      return Promise.resolve(now);
    },
  };
}

const card = async (name: string) => within(await screen.findByRole('region', { name }));

/** Opens a setting's dialog. */
async function change(app: ReturnType<typeof openAreas>, setting: keyof typeof SETTING_TEXT) {
  const { label } = SETTING_TEXT[setting];
  await app.user.click(await screen.findByRole('button', { name: `Change: ${label}` }));
  return within(await screen.findByRole('dialog', { name: new RegExp(`^${label}: `) }));
}
type Dialog = Awaited<ReturnType<typeof change>>;

const reasonIn = (dialog: Dialog) => dialog.getByRole('textbox', { name: /Reason/ });

/**
 * Pastes the reason. Typed, each of its keys is an event and a render of the whole dialog, which
 * took the one with 20 holidays past its 5 s on a slow machine. `clear` puts the focus in the field.
 */
async function writeReason(app: ReturnType<typeof openAreas>, dialog: Dialog) {
  await app.user.clear(reasonIn(dialog));
  await app.user.paste(REASON);
}

async function choose(
  app: ReturnType<typeof openAreas>,
  dialog: Dialog,
  field: RegExp,
  option: string,
) {
  await app.user.click(dialog.getByRole('button', { name: field }));
  await app.user.click(await screen.findByRole('option', { name: option }));
}

describe('the words of the delivery settings', () => {
  it('says each value, with 0 as free, off as off and no closed day as open', () => {
    const { fee, times, payOnDelivery } = DEFAULT_DELIVERY_TERMS;
    expect(settingWords('fee', fee)).toBe('₹49, free from ₹499');
    expect(settingWords('fee', { amount: 0, freeFrom: 49_900 })).toBe('Always free');
    expect(settingWords('fee', { amount: 4_900, freeFrom: 0 })).toBe('Always free');
    expect(settingWords('times', times)).toMatch(/^Order before 2:00\spm, trip at 4:00\spm$/i);
    expect(settingWords('deliveryDays', 1)).toBe('1 working day after its trip');
    expect(daysWords(0)).toBe('The same day as its trip');
    expect(daysWords(3)).toBe('3 working days after its trip');
    expect(settingWords('closedDays', ['sunday'])).toBe('Sunday');
    expect(settingWords('closedDays', ['sunday', 'friday', 'saturday'])).toBe(
      'Sunday, Friday and Saturday',
    );
    expect(settingWords('closedDays', [])).toBe('Open every day of the week');
    expect(settingWords('payOnDelivery', payOnDelivery)).toBe(
      "Up to ₹3,000; a new customer's first order up to ₹1,500",
    );
    expect(settingWords('payOnDelivery', { ...payOnDelivery, on: false })).toBe('Off');
    expect(listOf([])).toBe('');
    expect(holidayDayWords({ date: '2026-08-15', yearly: true })).toBe('15 Aug, every year');
    expect(holidayDayWords({ date: '2026-11-08', yearly: false })).toBe('8 Nov 2026');
  });

  it('AC-LOGISTICS-12: says until when an order gets which day, and that none may come', () => {
    expect(
      promiseWords({ deliveryDay: '2026-12-23', orderBefore: '2026-12-22T08:30:00.000Z' }),
    ).toMatch(/^An order placed before 2:00\spm on 22 Dec 2026 arrives on 23 Dec 2026\.$/i);
    expect(promiseWords(null)).toBe(
      'No working day comes in the next 60 days, so no order gets a day.',
    );
  });

  it('tests with answers the contract allows', () => {
    for (const level of ['india', 'state', 'district', 'subDistrict'] as const) {
      expect(deliverySettingsSchema.parse(deliveryOf(level))).toEqual(deliveryOf(level));
    }
  });
});

describe('the routes of the delivery settings', () => {
  it('gives the change of them to Master alone (D-538 rule 5)', () => {
    for (const route of Object.values(DELIVERY_ROUTES)) expect(route.apps).toContain('master');
    for (const route of Object.values(DELIVERY_ROUTES).filter(({ method }) => method !== 'GET')) {
      expect(route.apps).toEqual(['master']);
    }
    expect(DISTRICT_DELIVERY_ROUTES.deliveryDistrict).toBe(logisticsRoutes.deliveryDistrict);
    expect(DISTRICT_DELIVERY_ROUTES.deliveryDistrict.apps).not.toContain('admin');
  });
});

describe('the delivery card of a place (D-538 rule 1)', () => {
  it('shows each value with the area it comes from, and changes nothing', async () => {
    const app = openAreas();
    const its = await card('Delivery');
    expect(
      await its.findByText(/^An order placed before 2:00\spm on 22 Dec 2026 arrives on 23 Dec/i),
    ).toBeInTheDocument();
    expect(its.getByText('₹39, free from ₹299').nextSibling).toHaveTextContent('From Pune');
    expect(its.getByText('Sunday').nextSibling).toHaveTextContent('From India');
    expect(its.getByText(/Maharashtra Day, 1 May, every year/).nextSibling).toHaveTextContent(
      'From Maharashtra',
    );
    expect(its.getByText('The Master sets these, in the Master app.')).toBeInTheDocument();
    expect(its.queryByRole('button')).toBeNull();
    expect(app.fake.inputs('deliverySubDistrict')).toEqual([
      { params: { subDistrictCode: '4185' } },
    ]);
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliverySubDistrict')).toHaveLength(2);
    });
  });

  it('says what is set here, that there is no holiday, and offers to load again', async () => {
    let failed = false;
    const app = openAreas({
      replies: {
        deliverySubDistrict: () => {
          if (!failed) {
            failed = true;
            return Promise.reject(apiError(500, 'INTERNAL', 'Something went wrong.'));
          }
          const settings = deliveryOf('subDistrict');
          return Promise.resolve({
            ...afterChange(settings, { setting: 'deliveryDays', value: 2 }),
            holidays: [],
          });
        },
      },
    });
    const its = await card('Delivery');
    expect(await its.findByText('The delivery settings did not load')).toBeInTheDocument();
    // The rest of the page is there all the same.
    expect(screen.getByRole('region', { name: 'Hub' })).toBeInTheDocument();
    await app.user.click(its.getByRole('button', { name: 'Try again' }));
    expect((await its.findByText('2 working days after its trip')).nextSibling).toHaveTextContent(
      'Set here',
    );
    expect(its.getByText('None')).toBeInTheDocument();
  });
});

describe("Master's delivery tab: choosing the place (D-538 rules 1 and 2)", () => {
  it('takes an address that is no code for India, and asks for no such place', async () => {
    const app = openTab({ path: `${TAB}&state=1234567&district=0490` });
    expect(await screen.findByRole('heading', { level: 3, name: 'India' })).toBeInTheDocument();
    expect(app.fake.inputs('deliveryState')).toEqual([]);
    expect(app.fake.inputs('deliveryDistrict')).toEqual([]);
  });

  it('opens on India, whose settings have nothing above them', async () => {
    const app = openTab({ path: TAB });
    expect(await screen.findByRole('heading', { level: 3, name: 'India' })).toBeInTheDocument();
    expect(screen.getByText('The first settings: never changed.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Areas above' })).toBeNull();
    const fee = await card('Delivery fee');
    expect(fee.getByText('₹49, free from ₹499')).toBeInTheDocument();
    expect(fee.getByText('Set here')).toBeInTheDocument();
    expect(fee.queryByText(/Without its own/)).toBeNull();
    expect(screen.getByRole('combobox', { name: 'District' })).toBeDisabled();
    // The way to an area with its own is a link, and the tab stays in the address.
    const below = await card('Areas with their own');
    expect(below.getByText('Delivery fee')).toBeInTheDocument();
    await app.user.click(below.getByRole('link', { name: 'Pune' }));
    expect(app.where()).toBe('/areas?view=delivery&district=490');
    expect(await screen.findByRole('heading', { level: 3, name: 'Pune' })).toBeInTheDocument();
    // The address has Pune alone; the state above it comes from the answer.
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'State' })).toHaveValue('Maharashtra');
    });
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'District' })).toHaveValue('Pune');
    });
  });

  it('walks down with the three boxes and up with the trail', async () => {
    const app = openTab({ path: TAB });
    await screen.findByRole('heading', { level: 3, name: 'India' });
    await app.user.type(screen.getByRole('combobox', { name: 'State' }), 'mah');
    await app.user.click(await screen.findByRole('option', { name: 'Maharashtra' }));
    expect(app.where()).toBe('/areas?view=delivery&state=27');
    await screen.findByRole('heading', { level: 3, name: 'Maharashtra' });
    await app.user.type(screen.getByRole('combobox', { name: 'District' }), 'pu');
    await app.user.click(await screen.findByRole('option', { name: 'Pune' }));
    expect(app.where()).toBe('/areas?view=delivery&state=27&district=490');
    await screen.findByRole('heading', { level: 3, name: 'Pune' });
    await app.user.type(screen.getByRole('combobox', { name: 'Sub-district' }), 'hav');
    await app.user.click(await screen.findByRole('option', { name: 'Haveli' }));
    expect(app.where()).toBe('/areas?view=delivery&state=27&district=490&sub=4185');
    await screen.findByRole('heading', { level: 3, name: 'Haveli' });
    // Nothing is inside a sub-district.
    expect(screen.queryByRole('region', { name: 'Areas with their own' })).toBeNull();
    const trail = within(screen.getByRole('navigation', { name: 'Areas above' }));
    expect(trail.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'India',
      'Maharashtra',
      'Pune',
    ]);
    await app.user.click(trail.getByRole('link', { name: 'India' }));
    expect(app.where()).toBe('/areas?view=delivery');
    expect(await screen.findByRole('heading', { level: 3, name: 'India' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'State' })).toHaveValue('');
    });
  });

  it('goes back up when a box is emptied, and leaves out a place that is gone', async () => {
    const app = openTab({
      replies: {
        areaStates: () => Promise.resolve({ items: [MAHARASHTRA, { ...GOA, gaps: ['retired'] }] }),
      },
    });
    await screen.findByRole('heading', { level: 3, name: 'Pune' });
    const district = screen.getByRole('combobox', { name: 'District' });
    await waitFor(() => {
      expect(district).toHaveValue('Pune');
    });
    await app.user.clear(district);
    await waitFor(() => {
      expect(app.where()).toBe('/areas?view=delivery&state=27');
    });
    // Its list is open for another one; the page behind it is the state's already.
    await app.user.keyboard('{Escape}');
    await screen.findByRole('heading', { level: 3, name: 'Maharashtra' });
    await app.user.clear(screen.getByRole('combobox', { name: 'State' }));
    await waitFor(() => {
      expect(app.where()).toBe('/areas?view=delivery');
    });
    await app.user.keyboard('{Escape}{ArrowDown}');
    expect((await screen.findAllByRole('option')).map((one) => one.textContent)).toEqual([
      'Maharashtra',
    ]);
  });

  it('says what did not load: the places, or the settings with a way to try again', async () => {
    let failed = false;
    let areFailed = false;
    const app = openTab({
      path: `${TAB}&state=27`,
      replies: {
        areaStates: () => {
          if (areFailed) return Promise.resolve({ items: [GOA, MAHARASHTRA] });
          areFailed = true;
          return Promise.reject(apiError(500, 'INTERNAL', 'The list is not there now.'));
        },
        deliveryState: () => {
          if (failed) return Promise.resolve(deliveryOf('state'));
          failed = true;
          return Promise.reject(apiError(404, 'LOGISTICS_STATE_NOT_FOUND', 'No such state.'));
        },
      },
    });
    expect(await screen.findByText('The places did not load')).toBeInTheDocument();
    expect(await screen.findByText('The delivery settings did not load')).toBeInTheDocument();
    const [places, settings] = screen.getAllByRole('button', { name: 'Try again' });
    if (places === undefined || settings === undefined) throw new Error('No way to try again.');
    await app.user.click(settings);
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Maharashtra' }),
    ).toBeInTheDocument();
    expect(screen.getByText('The places did not load')).toBeInTheDocument();
    await app.user.click(places);
    await waitFor(() => {
      expect(screen.queryByText('The places did not load')).toBeNull();
    });
    // The list of districts loaded the first time: it is not read again.
    expect(app.fake.inputs('areaState')).toHaveLength(1);
  });

  it('counts the areas it does not name', async () => {
    const [named] = deliveryOf('india').below.items;
    openTab({
      path: TAB,
      replies: {
        deliveryIndia: () =>
          Promise.resolve(
            deliveryOf('india', {
              below: { total: 61, items: named === undefined ? [] : [named] },
            }),
          ),
      },
    });
    expect((await card('Areas with their own')).getByText('And 60 more.')).toBeInTheDocument();
  });
});

describe("Master's delivery tab: changing a setting (D-538 rules 2 and 5)", () => {
  it('sets a value with its reason and a fresh code, then reads the page again', async () => {
    const pune = keeping(deliveryOf('district'));
    const app = openTab({
      stepUpUntil: null,
      replies: {
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        deliveryDistrict: pune.read,
        deliveryDistrictChange: pune.change,
      },
    });
    const dialog = await change(app, 'fee');
    // Pune has its own fee: what it is now, and what it would be without.
    expect(screen.getByRole('dialog')).toHaveTextContent('Now: ₹39, free from ₹299. Set for Pune.');
    const fee = dialog.getByRole('textbox', { name: /^Fee in/ });
    const free = dialog.getByRole('textbox', { name: /^Free from/ });
    expect(fee).toHaveValue('39');
    expect(free).toHaveValue('299');
    await app.user.clear(fee);
    await app.user.type(fee, '59.50');
    await app.user.clear(free);
    await app.user.type(free, '1,000');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findAllByText('Write whole rupees, digits only, like 499.')).toHaveLength(
      2,
    );
    expect(dialog.getByText('Write the reason in 10 characters or more.')).toBeInTheDocument();
    await app.user.clear(fee);
    await app.user.type(fee, '1001');
    expect(await dialog.findByText('Write ₹1,000 or less.')).toBeInTheDocument();
    await app.user.clear(fee);
    await app.user.type(fee, '59');
    await app.user.clear(free);
    await app.user.type(free, '599');
    await writeReason(app, dialog);
    expect(app.fake.inputs('deliveryDistrictChange')).toEqual([]);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(code).toHaveTextContent('Change “Delivery fee” of Pune');
    await app.user.type(within(code).getByLabelText('Code from your authenticator app'), '123456');
    expect(
      await screen.findAllByText('Delivery fee in Pune: ₹59, free from ₹599.'),
    ).not.toHaveLength(0);
    expect(app.fake.inputs('deliveryDistrictChange')).toEqual([
      {
        params: { districtCode: '490' },
        body: {
          change: { setting: 'fee', value: { amount: 5_900, freeFrom: 59_900 } },
          version: 1,
          reason: REASON,
        },
      },
    ]);
    const its = await card('Delivery fee');
    expect(await its.findByText('₹59, free from ₹599')).toBeInTheDocument();
    expect(its.getByText('Without its own: ₹49, free from ₹499, from India.')).toBeInTheDocument();
    expect(screen.getByText(/^Last change: 22 Dec 2026, .*, You\.$/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('goes back to the value above, with its reason too', async () => {
    const pune = keeping(deliveryOf('district'));
    const app = openTab({
      replies: { deliveryDistrict: pune.read, deliveryDistrictChange: pune.change },
    });
    const dialog = await change(app, 'fee');
    const back = dialog.getByRole('button', { name: 'Use the value of India' });
    await app.user.click(back);
    expect(
      await dialog.findByText('Write the reason in 10 characters or more.'),
    ).toBeInTheDocument();
    expect(reasonIn(dialog)).toHaveFocus();
    expect(app.fake.inputs('deliveryDistrictChange')).toEqual([]);
    await writeReason(app, dialog);
    await app.user.click(back);
    const its = await card('Delivery fee');
    expect(await its.findByText('From India')).toBeInTheDocument();
    expect(app.fake.inputs('deliveryDistrictChange')).toEqual([
      {
        params: { districtCode: '490' },
        body: { change: { setting: 'fee', value: null }, version: 1, reason: REASON },
      },
    ]);
    // With India's value in force there is nothing to go back to.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    const again = await change(app, 'fee');
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Now: ₹49, free from ₹499, from India. A change here is for Pune alone.',
    );
    expect(again.queryByRole('button', { name: /^Use the value/ })).toBeNull();
  });

  it("changes India's own, for every area with none, and names the ones that keep theirs", async () => {
    const india = keeping(deliveryOf('india'));
    const app = openTab({
      path: TAB,
      replies: { deliveryIndia: india.read, deliveryIndiaChange: india.change },
    });
    const dialog = await change(app, 'fee');
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'In force wherever an area has no value of its own.',
    );
    expect(dialog.getByText('Pune has its own value, which stays as it is.')).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /^Use the value/ })).toBeNull();
    const fee = dialog.getByRole('textbox', { name: /^Fee in/ });
    await app.user.clear(fee);
    await app.user.type(fee, '0');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Delivery fee in India: Always free.')).not.toHaveLength(0);
    expect(app.fake.inputs('deliveryIndiaChange')).toEqual([
      {
        body: {
          change: { setting: 'fee', value: { amount: 0, freeFrom: 49_900 } },
          version: 0,
          reason: REASON,
        },
      },
    ]);
  });

  it('counts the areas that keep their own when they are many', async () => {
    const items = ['Pune', 'Satara', 'Nashik', 'Nagpur'].map((name, index) => ({
      area: { level: 'district' as const, code: 490 + index, name },
      settings: ['fee' as const],
    }));
    const app = openTab({
      path: TAB,
      replies: {
        deliveryIndia: () => Promise.resolve(deliveryOf('india', { below: { total: 4, items } })),
      },
    });
    const fee = await change(app, 'fee');
    expect(
      fee.getByText('4 areas inside it have their own value, which stays as it is.'),
    ).toBeInTheDocument();
    await app.user.click(fee.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // None of them has times of its own.
    expect((await change(app, 'times')).queryByText(/own value/)).toBeNull();
  });

  it('says "at least" when the answer does not name every area below', async () => {
    const items = ['Pune', 'Satara', 'Nashik', 'Nagpur'].map((name, index) => ({
      area: { level: 'district' as const, code: 490 + index, name },
      settings: ['fee' as const],
    }));
    const app = openTab({
      path: TAB,
      replies: {
        deliveryIndia: () => Promise.resolve(deliveryOf('india', { below: { total: 61, items } })),
      },
    });
    const fee = await change(app, 'fee');
    expect(fee.getByText(/^At least 4 areas inside it have their own value/)).toBeInTheDocument();
    await app.user.click(fee.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // None of the named has times of its own; the 57 others may.
    const times = await change(app, 'times');
    expect(
      times.getByText('Some areas inside it may have their own value, which stays as it is.'),
    ).toBeInTheDocument();
  });

  it('says "at least 1 area" when one of the named has its own and others are not named', async () => {
    const app = openTab({
      path: TAB,
      replies: {
        deliveryIndia: () =>
          Promise.resolve(
            deliveryOf('india', {
              below: {
                total: 61,
                items: [
                  { area: { level: 'district', code: 490, name: 'Pune' }, settings: ['fee'] },
                ],
              },
            }),
          ),
      },
    });
    const fee = await change(app, 'fee');
    expect(
      fee.getByText('At least 1 area inside it has its own value, which stays as it is.'),
    ).toBeInTheDocument();
  });

  /** Haveli's settings, whose changes the fake service keeps. */
  const openHaveli = () => {
    const haveli = keeping(deliveryOf('subDistrict'));
    return openTab({
      path: `${PUNE}&sub=4185`,
      replies: { deliverySubDistrict: haveli.read, deliverySubDistrictChange: haveli.change },
    });
  };

  it('AC-LOGISTICS-12: shows the new promise as the times are chosen', async () => {
    const app = openHaveli();
    const times = await change(app, 'times');
    expect(times.getByRole('status')).toHaveTextContent(
      'With this, an order placed now arrives on 23 Dec 2026.',
    );
    // At 11:30 am the day's cut-off of 11:00 has gone: it goes with tomorrow's trip.
    await choose(app, times, /Cut-off/, '11:00 am');
    expect(times.getByRole('status')).toHaveTextContent('arrives on 24 Dec 2026.');
    await writeReason(app, times);
    await app.user.click(times.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliverySubDistrictChange')).toEqual([
        {
          params: { subDistrictCode: '4185' },
          body: {
            change: { setting: 'times', value: { cutOff: '11:00', trip: '16:00' } },
            version: 0,
            reason: REASON,
          },
        },
      ]);
    });
  });

  it('refuses a trip before the cut-off, until either of the two is right', async () => {
    const app = openHaveli();
    const times = await change(app, 'times');
    const wrong = 'The trip leaves at the cut-off or after it.';
    await choose(app, times, /Trip leaves at/, '10:30 am');
    await writeReason(app, times);
    await app.user.click(times.getByRole('button', { name: 'Change' }));
    expect(await times.findByText(wrong)).toBeInTheDocument();
    // An earlier cut-off makes that trip right, with no touch of the trip itself.
    await choose(app, times, /Cut-off/, '10:00 am');
    await waitFor(() => {
      expect(times.queryByText(wrong)).toBeNull();
    });
    expect(app.fake.inputs('deliverySubDistrictChange')).toEqual([]);
  });

  it('AC-LOGISTICS-12: shows the new promise as the days to deliver are chosen', async () => {
    const app = openHaveli();
    const days = await change(app, 'deliveryDays');
    await choose(app, days, /An order arrives/, '2 working days after its trip');
    // Today's trip, then two working days.
    expect(days.getByRole('status')).toHaveTextContent('arrives on 24 Dec 2026.');
    await writeReason(app, days);
    await app.user.click(days.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliverySubDistrictChange')).toEqual([
        {
          params: { subDistrictCode: '4185' },
          body: { change: { setting: 'deliveryDays', value: 2 }, version: 0, reason: REASON },
        },
      ]);
    });
  });

  it('keeps a time that is not on the half hour as a choice', async () => {
    const app = openTab({
      replies: {
        deliveryDistrict: () =>
          Promise.resolve(
            afterChange(deliveryOf('district'), {
              setting: 'times',
              value: { cutOff: '13:45', trip: '16:10' },
            }),
          ),
      },
    });
    const times = await change(app, 'times');
    expect(times.getByRole('button', { name: /Cut-off/ })).toHaveTextContent(/1:45\spm/i);
    expect(times.getByRole('button', { name: /Trip leaves at/ })).toHaveTextContent(/4:10\spm/i);
  });

  it('closes days of the week, in its order, and leaves at least one open', async () => {
    const state = keeping(deliveryOf('state'));
    const app = openTab({
      path: `${TAB}&state=27`,
      replies: { deliveryState: state.read, deliveryStateChange: state.change },
    });
    const dialog = await change(app, 'closedDays');
    await app.user.click(dialog.getByRole('button', { name: /Closed every/ }));
    for (const day of ['Wednesday', 'Monday', 'Tuesday', 'Thursday', 'Friday', 'Saturday']) {
      await app.user.click(await screen.findByRole('option', { name: day }));
    }
    await app.user.keyboard('{Escape}');
    expect(await dialog.findByText('Leave at least one day of the week open.')).toBeInTheDocument();
    expect(
      dialog.getByText('With this, no working day comes soon enough: no order would get a day.'),
    ).toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: /Closed every/ }));
    for (const day of ['Tuesday', 'Thursday', 'Friday', 'Saturday']) {
      await app.user.click(await screen.findByRole('option', { name: day }));
    }
    await app.user.keyboard('{Escape}');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryStateChange')).toEqual([
        {
          params: { stateCode: '27' },
          body: {
            change: { setting: 'closedDays', value: ['sunday', 'monday', 'wednesday'] },
            version: 0,
            reason: REASON,
          },
        },
      ]);
    });
  });

  it('turns paying on delivery off, or changes how much of it is allowed', async () => {
    const pune = keeping(deliveryOf('district'));
    const app = openTab({
      replies: { deliveryDistrict: pune.read, deliveryDistrictChange: pune.change },
    });
    const dialog = await change(app, 'payOnDelivery');
    const on = dialog.getByRole('checkbox', { name: 'Customers can pay by UPI at the door' });
    expect(on).toBeChecked();
    const max = dialog.getByRole('textbox', { name: /^An order of up to/ });
    await app.user.clear(max);
    await app.user.type(max, '1000');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(
      await dialog.findByText('A first order is not allowed more than the others.'),
    ).toBeInTheDocument();
    // An amount that is not a number, or none, is wrong itself; the first order's is not compared
    // with it.
    const comparedWithNothing = async () => {
      expect(
        await dialog.findByText('Write whole rupees, digits only, like 499.'),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(dialog.queryByText('A first order is not allowed more than the others.')).toBeNull();
      });
    };
    await app.user.clear(max);
    await app.user.type(max, '3,000');
    await comparedWithNothing();
    await app.user.clear(max);
    await comparedWithNothing();
    await app.user.type(max, '1000');
    const first = dialog.getByRole('textbox', { name: /^A new customer/ });
    await app.user.clear(first);
    await app.user.type(first, '1000');
    await app.user.click(on);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Pay on delivery in Pune: Off.')).not.toHaveLength(0);
    expect(app.fake.inputs('deliveryDistrictChange')).toEqual([
      {
        params: { districtCode: '490' },
        body: {
          change: {
            setting: 'payOnDelivery',
            value: { on: false, max: 100_000, firstOrderMax: 100_000 },
          },
          version: 1,
          reason: REASON,
        },
      },
    ]);
  });

  it('does not turn paying on delivery on up to nothing', async () => {
    const app = openTab();
    const dialog = await change(app, 'payOnDelivery');
    for (const name of [/^A new customer/, /^An order of up to/]) {
      const field = dialog.getByRole('textbox', { name });
      await app.user.clear(field);
      await app.user.type(field, '0');
    }
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const wrong = 'Write more than 0, or take the tick away.';
    expect(await dialog.findByText(wrong)).toBeInTheDocument();
    expect(app.fake.inputs('deliveryDistrictChange')).toEqual([]);
    // With the tick away, no amount is asked.
    await app.user.click(
      dialog.getByRole('checkbox', { name: 'Customers can pay by UPI at the door' }),
    );
    await waitFor(() => {
      expect(dialog.queryByText(wrong)).toBeNull();
    });
  });

  /** Maharashtra's holidays open for a change, which the fake service keeps. */
  const openHolidays = async (first = deliveryOf('state')) => {
    const state = keeping(first);
    const app = openTab({
      path: `${TAB}&state=27`,
      replies: { deliveryState: state.read, deliveryStateChange: state.change },
    });
    return { app, dialog: await change(app, 'holidays') };
  };
  /** Types a day in a row, as its three parts. */
  const typeDay = async (app: ReturnType<typeof openAreas>, row: Dialog, text: string) => {
    const [day] = row.getAllByRole('spinbutton');
    if (day === undefined) throw new Error('The day has no parts.');
    await app.user.click(day);
    await app.user.keyboard(text);
  };

  it("adds a state's own holiday, never one of India's", async () => {
    const { app, dialog } = await openHolidays();
    expect(
      dialog.getByText(/^Closed here too: Republic Day \(26 Jan, every year, from India\), /),
    ).toBeInTheDocument();
    expect(dialog.getAllByRole('group', { name: /^Holiday \d+$/ })).toHaveLength(1);
    await app.user.click(dialog.getByRole('button', { name: 'Add a holiday' }));
    const second = within(dialog.getByRole('group', { name: 'Holiday 2' }));
    expect(dialog.getByText(/arrives on 23 Dec 2026/)).toBeInTheDocument();
    await app.user.type(second.getByRole('textbox', { name: /^Name/ }), ' Gudi Padwa ');
    // Tomorrow: an order placed now would come a day later.
    await typeDay(app, second, '23122026');
    expect(await dialog.findByText(/arrives on 24 Dec 2026/)).toBeInTheDocument();
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('The holidays of Maharashtra are saved.')).not.toHaveLength(
      0,
    );
    expect(app.fake.inputs('deliveryStateChange')).toEqual([
      {
        params: { stateCode: '27' },
        body: {
          change: {
            setting: 'holidays',
            value: [
              { name: 'Maharashtra Day', date: '2026-05-01', yearly: true },
              { name: 'Gudi Padwa', date: '2026-12-23', yearly: false },
            ],
          },
          version: 0,
          reason: REASON,
        },
      },
    ]);
  });

  it('refuses a holiday with no name or day, and links to each field', async () => {
    const { app, dialog } = await openHolidays();
    await app.user.click(dialog.getByRole('button', { name: 'Add a holiday' }));
    const second = within(dialog.getByRole('group', { name: 'Holiday 2' }));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await second.findByText('Write its name.')).toBeInTheDocument();
    expect(second.getByText('Choose the day.')).toBeInTheDocument();
    // A long form lists what is wrong at its top, each a link to its field (DS-6.11).
    expect(dialog.getByText('Fix 3 problems to continue')).toBeInTheDocument();
    await app.user.click(dialog.getByRole('link', { name: 'Choose the day.' }));
    expect(second.getAllByRole('spinbutton')[0]).toHaveFocus();
    await app.user.click(dialog.getByRole('link', { name: 'Write its name.' }));
    expect(second.getByRole('textbox', { name: /^Name/ })).toHaveFocus();
    expect(app.fake.inputs('deliveryStateChange')).toEqual([]);
  });

  it('refuses a holiday of a year of two digits, of long ago, or in the list already', async () => {
    const { app, dialog } = await openHolidays();
    await app.user.click(dialog.getByRole('button', { name: 'Add a holiday' }));
    const second = within(dialog.getByRole('group', { name: 'Holiday 2' }));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await second.findByText('Choose the day.')).toBeInTheDocument();
    // A year of two digits is not this century's. While the year is typed, nothing is wrong yet:
    // the day is checked when the field is left.
    await typeDay(app, second, '25120026');
    expect(await second.findByText('Write the year in full, like 2026.')).toBeInTheDocument();
    // A year in full, too long ago: every year starts from a day of this century too.
    await typeDay(app, second, '15081947');
    expect(await second.findByText('Choose a day from 2000 to 2099.')).toBeInTheDocument();
    expect(second.queryByText('Write the year in full, like 2026.')).toBeNull();
    // The day of Maharashtra Day, which the state has every year.
    await typeDay(app, second, '01052027');
    expect(await second.findByText('This day is in the list already.')).toBeInTheDocument();
    expect(app.fake.inputs('deliveryStateChange')).toEqual([]);
  });

  it('removes holidays, the focus staying in the dialog, down to none of its own', async () => {
    const first = deliveryOf('state');
    const { app, dialog } = await openHolidays(
      afterChange(first, {
        setting: 'holidays',
        value: [
          { name: 'Maharashtra Day', date: '2026-05-01', yearly: true },
          { name: 'Gudi Padwa', date: '2027-04-07', yearly: false },
          { name: 'Diwali', date: '2027-10-29', yearly: false },
        ],
      }),
    );
    // The focus goes to the row that takes its place, else to the one before, else to "Add".
    await app.user.click(dialog.getByRole('button', { name: 'Remove holiday 2' }));
    expect(dialog.getByRole('button', { name: 'Remove holiday 2' })).toHaveFocus();
    await app.user.click(dialog.getByRole('button', { name: 'Remove holiday 2' }));
    expect(dialog.getByRole('button', { name: 'Remove holiday 1' })).toHaveFocus();
    await app.user.click(dialog.getByRole('button', { name: 'Remove holiday 1' }));
    expect(dialog.getByRole('button', { name: 'Add a holiday' })).toHaveFocus();
    expect(dialog.getByText('Maharashtra has no holiday of its own.')).toBeInTheDocument();
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryStateChange')).toMatchObject([
        { body: { change: { setting: 'holidays', value: [] }, version: 1 } },
      ]);
    });
  });

  it('two holidays on one day are refused at the later row, whichever comes every year', async () => {
    const app = openTab({
      path: TAB,
      replies: {
        deliveryIndia: () =>
          Promise.resolve(
            deliveryOf('india', {
              holidays: [
                { name: 'Diwali', date: '2026-11-08', yearly: false },
                { name: 'Diwali again', date: '2026-11-08', yearly: false },
                { name: 'Every 8 November', date: '2027-11-08', yearly: true },
              ].map((one) => ({ ...one, from: deliveryOf('india').area })),
            }),
          ),
      },
    });
    const dialog = await change(app, 'holidays');
    expect(screen.getByRole('dialog')).toHaveTextContent('all over India');
    expect(dialog.queryByText(/Closed here too/)).toBeNull();
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const wrong = 'This day is in the list already.';
    // Which holidays have the error: once under its day, and once more in the form's list.
    const wrongRows = () =>
      dialog
        .getAllByRole('group', { name: /^Holiday \d+$/ })
        .flatMap((row, index) => (within(row).queryByText(wrong) === null ? [] : [index + 1]));
    expect(await dialog.findAllByRole('link', { name: wrong })).toHaveLength(2);
    expect(wrongRows()).toEqual([2, 3]);
    // Without the first, the second is once; the third, every year, still falls on it.
    await app.user.click(dialog.getByRole('button', { name: 'Remove holiday 1' }));
    await waitFor(() => {
      expect(wrongRows()).toEqual([2]);
    });
    await app.user.click(dialog.getByRole('button', { name: 'Remove holiday 1' }));
    await waitFor(() => {
      expect(dialog.queryByText(wrong)).toBeNull();
    });
  });

  it('an error of a holiday goes when the other holiday it is about changes', async () => {
    const { app, dialog } = await openHolidays(
      deliveryOf('state', {
        holidays: ['Diwali', 'Diwali again'].map((name) => ({
          ...{ name, date: '2026-11-08', yearly: false },
          from: deliveryOf('state').area,
        })),
      }),
    );
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const wrong = 'This day is in the list already.';
    const second = within(dialog.getByRole('group', { name: 'Holiday 2' }));
    expect(await second.findByText(wrong)).toBeInTheDocument();
    const first = within(dialog.getByRole('group', { name: 'Holiday 1' }));
    await typeDay(app, first, '09112026');
    await waitFor(() => {
      expect(dialog.queryByText(wrong)).toBeNull();
    });
  });

  it('says when the names are too long together, until one is shorter', async () => {
    // Six bytes a character, the most one takes as JSON: ten rows are too long together, one less is
    // not. Each row costs time: with 20 of them this test went past its 5 s on a slow machine.
    const { app, dialog } = await openHolidays(
      deliveryOf('state', {
        holidays: Array.from({ length: 10 }, (_, i) => ({
          name: '\u0001'.repeat(60),
          date: `${String(2030 + i)}-01-01`,
          yearly: false,
          from: deliveryOf('state').area,
        })),
      }),
    );
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const last = within(dialog.getByRole('group', { name: 'Holiday 10' }));
    const wrong = 'The names are too long together. Make some of them shorter.';
    expect(await last.findByText(wrong)).toBeInTheDocument();
    expect(app.fake.inputs('deliveryStateChange')).toEqual([]);
    const first = within(dialog.getByRole('group', { name: 'Holiday 1' }));
    await app.user.clear(first.getByRole('textbox', { name: /^Name/ }));
    await app.user.paste('Fair');
    await waitFor(() => {
      expect(dialog.queryByText(wrong)).toBeNull();
    });
  });

  it('closes once the change is saved, however long the page takes to read it again', async () => {
    let reads = 0;
    const pune = keeping(deliveryOf('district'));
    const app = openTab({
      replies: {
        deliveryDistrict: () => {
          reads += 1;
          return reads === 1 ? pune.read() : new Promise(() => undefined);
        },
        deliveryDistrictChange: pune.change,
      },
    });
    const dialog = await change(app, 'fee');
    await app.user.clear(dialog.getByRole('textbox', { name: /^Fee in/ }));
    await app.user.type(dialog.getByRole('textbox', { name: /^Fee in/ }), '29');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(reads).toBe(2);
    // The answer of the change is on the page already, and its version goes with the next one.
    expect((await card('Delivery fee')).getByText('₹29, free from ₹299')).toBeInTheDocument();
    const again = await change(app, 'fee');
    await writeReason(app, again);
    await app.user.click(again.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryDistrictChange')).toMatchObject([
        { body: { version: 1 } },
        { body: { version: 2 } },
      ]);
    });
  });

  it('after a refusal, cannot be closed before the newer settings are read', async () => {
    let answer: (settings: DeliverySettings) => void = () => undefined;
    let reads = 0;
    const app = openTab({
      replies: {
        deliveryDistrict: () => {
          reads += 1;
          if (reads === 1) return Promise.resolve(deliveryOf('district'));
          return new Promise((resolve) => {
            answer = resolve;
          });
        },
        deliveryDistrictChange: fails(
          apiError(409, 'LOGISTICS_DELIVERY_CHANGED', 'The delivery settings of Pune changed.'),
        ),
      },
    });
    const dialog = await change(app, 'fee');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(reads).toBe(2);
    });
    await app.user.keyboard('{Escape}');
    expect(reasonIn(dialog)).toHaveValue(REASON);
    expect(dialog.queryByText('The delivery settings of Pune changed.')).toBeNull();
    answer(
      afterChange(deliveryOf('district'), {
        setting: 'fee',
        value: { amount: 1_900, freeFrom: 9_900 },
      }),
    );
    expect(await dialog.findByText('The delivery settings of Pune changed.')).toBeInTheDocument();
    await app.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    const again = await change(app, 'fee');
    expect(again.getByRole('textbox', { name: /^Fee in/ })).toHaveValue('19');
  });

  it('refuses a change made from older settings, then shows the newer ones', async () => {
    let now = deliveryOf('district');
    const app = openTab({
      replies: {
        deliveryDistrict: () => Promise.resolve(now),
        deliveryDistrictChange: ({ body }: { body: { version: number } }) => {
          if (body.version === now.version) return Promise.resolve(now);
          return Promise.reject(
            apiError(409, 'LOGISTICS_DELIVERY_CHANGED', 'The delivery settings of Pune changed.'),
          );
        },
      },
    });
    const dialog = await change(app, 'fee');
    // Another person changes the fee while this one writes the reason.
    now = afterChange(now, { setting: 'fee', value: { amount: 1_900, freeFrom: 9_900 } });
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText('The delivery settings of Pune changed.')).toBeInTheDocument();
    // The page behind has read them again; this form still has what was typed, and its own version.
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toHaveTextContent('Now: ₹19, free from ₹99.');
    });
    expect(dialog.getByRole('textbox', { name: /^Fee in/ })).toHaveValue('39');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryDistrictChange')).toMatchObject([
        { body: { version: 1 } },
        { body: { version: 1 } },
      ]);
    });
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    const again = await change(app, 'fee');
    expect(again.getByRole('textbox', { name: /^Fee in/ })).toHaveValue('19');
    await writeReason(app, again);
    await app.user.click(again.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryDistrictChange')).toHaveLength(3);
    });
    expect(app.fake.inputs('deliveryDistrictChange')[2]).toMatchObject({ body: { version: 2 } });
  });

  it('keeps the page and the typed values when reading again fails, with a way to try again', async () => {
    let reads = 0;
    const app = openTab({
      replies: {
        deliveryDistrict: () => {
          reads += 1;
          return reads === 2
            ? Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.'))
            : Promise.resolve(deliveryOf('district'));
        },
        deliveryDistrictChange: fails(
          apiError(409, 'LOGISTICS_DELIVERY_CHANGED', 'The delivery settings of Pune changed.'),
        ),
      },
    });
    const dialog = await change(app, 'fee');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText('The delivery settings of Pune changed.')).toBeInTheDocument();
    await waitFor(() => {
      expect(reads).toBe(2);
    });
    expect(reasonIn(dialog)).toHaveValue(REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('The delivery settings did not load again')).toBeInTheDocument();
    expect(screen.getByText(/^What you see is from before\. /)).toBeInTheDocument();
    expect((await card('Delivery fee')).getByText('₹39, free from ₹299')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText('The delivery settings did not load again')).toBeNull();
    });
  });

  it('stays open while a change is on its way, so a refusal finds its form', async () => {
    let refuse: (error: Error) => void = () => undefined;
    const app = openTab({
      replies: {
        deliveryDistrictChange: () =>
          new Promise((_, reject) => {
            refuse = reject;
          }),
      },
    });
    const dialog = await change(app, 'fee');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('deliveryDistrictChange')).toHaveLength(1);
    });
    await app.user.keyboard('{Escape}');
    expect(reasonIn(dialog)).toHaveValue(REASON);
    refuse(apiError(503, 'SERVICE_UNAVAILABLE', 'Logistics is asleep.'));
    expect(await dialog.findByRole('alert')).toBeInTheDocument();
    // Its answer is here: now it can be closed.
    await app.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('a change with no answer: the settings behind the form are the ones the server has', async () => {
    const pune = keeping(deliveryOf('district'));
    const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
    const app = openTab({
      replies: {
        deliveryDistrict: pune.read,
        deliveryDistrictChange: async (input: Parameters<typeof pune.change>[0]) => {
          await pune.change(input);
          throw lost;
        },
      },
    });
    const dialog = await change(app, 'fee');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Use the value of India' }));
    expect(await dialog.findByText(lost.message)).toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(await (await card('Delivery fee')).findByText('From India')).toBeInTheDocument();
  });

  it("keeps the form when no code is given, and shows the server's refusal", async () => {
    const app = openTab({
      stepUpUntil: null,
      replies: {
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        deliveryDistrictChange: fails(
          apiError(409, 'LOGISTICS_PLACE_RETIRED', 'This place is not in the last import.'),
        ),
      },
    });
    const dialog = await change(app, 'deliveryDays');
    await writeReason(app, dialog);
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(code).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: "Confirm it's you" })).toBeNull();
    });
    expect(reasonIn(dialog)).toHaveValue(REASON);
    expect(dialog.queryByRole('alert')).toBeNull();
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    const again = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.type(within(again).getByLabelText('Code from your authenticator app'), '123456');
    expect(await dialog.findByText('This place is not in the last import.')).toBeInTheDocument();
    expect(app.fake.inputs('deliveryDistrictChange')).toHaveLength(1);
  });

  it('shows no way to change without the permission', async () => {
    openTab({ permissions: WIDE_PERMISSIONS });
    await screen.findByRole('heading', { level: 3, name: 'Pune' });
    expect(await card('Delivery fee')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Change/ })).toBeNull();
  });

  it('names another account as the last to change', async () => {
    openTab({
      replies: {
        deliveryDistrict: () =>
          Promise.resolve(
            deliveryOf('district', {
              changedAt: '2026-12-21T06:00:00.000Z',
              changedBy: `f${OWNER_ID.slice(1)}`,
            }),
          ),
      },
    });
    expect(
      await screen.findByText(/^Last change: 21 Dec 2026, .*, an account\.$/),
    ).toBeInTheDocument();
  });
});
