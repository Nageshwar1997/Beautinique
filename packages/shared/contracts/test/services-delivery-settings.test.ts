import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  areaDeliveryChangeSchema,
  AUDIT_VALUE_MAX_LENGTH,
  closedDaysSchema,
  DEFAULT_DELIVERY_TERMS,
  DEFAULT_STATE_HOLIDAYS,
  DELIVERY_BELOW_SHOWN,
  DELIVERY_DAYS_MAX,
  DELIVERY_FEE_MAX,
  DELIVERY_LEVELS,
  DELIVERY_SETTINGS,
  deliveryAreaSchema,
  deliveryFeeSchema,
  deliveryPromise,
  deliverySettingsSchema,
  deliveryTimesSchema,
  FREE_FROM_MAX,
  hasHolidayTwice,
  HOLIDAY_DAY_MAX,
  HOLIDAY_DAY_MIN,
  HOLIDAY_NAME_MAX,
  HOLIDAY_NAMES_MAX_BYTES,
  holidayNamesFit,
  HOLIDAYS_ADDED_FIELDS,
  HOLIDAYS_MAX,
  HOLIDAYS_REMOVED_FIELDS,
  holidaySchema,
  holidaysSchema,
  indiaDeliveryChangeSchema,
  LOGISTICS_ROUTES,
  logisticsAuditActions,
  logisticsPermissions,
  logisticsRoutes,
  PAY_ON_DELIVERY_MAX,
  payOnDeliverySchema,
  PROMISE_DAYS_MAX,
  publicDeliverySchema,
  WEEKDAYS,
  type DeliverySettings,
  type DeliveryTerms,
  type Holiday,
} from '../src/index.ts';

/** What a schema says is wrong with a value: its messages, none when it takes it. */
function messages(schema: ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

/** A moment on the IST clock, as the instant it is. */
const ist = (text: string) => new Date(`${text}+05:30`);

const TERMS: Pick<DeliveryTerms, 'times' | 'deliveryDays' | 'closedDays' | 'holidays'> = {
  times: { cutOff: '14:00', trip: '16:00' },
  deliveryDays: 1,
  closedDays: ['sunday'],
  holidays: [],
};
const once = (date: string): Holiday => ({ name: 'A day off', date, yearly: false });
const yearly = (date: string): Holiday => ({ name: 'A day off', date, yearly: true });

// 2026-12-22 is a Tuesday, the 25th a Friday, the 26th a Saturday and the 27th a Sunday.
describe('deliveryPromise (D-538 rule 3)', () => {
  it('AC-LOGISTICS-12: before the cut-off: with the trip of today, a working day later', () => {
    expect(deliveryPromise(TERMS, ist('2026-12-22T10:00:00'))).toEqual({
      tripDay: '2026-12-22',
      deliveryDay: '2026-12-23',
      orderBefore: ist('2026-12-22T14:00:00'),
    });
  });

  it('AC-LOGISTICS-12: is today up to the last moment before the cut-off, and tomorrow from the cut-off on', () => {
    const before = deliveryPromise(TERMS, new Date(ist('2026-12-22T14:00:00').getTime() - 1));
    expect(before?.tripDay).toBe('2026-12-22');
    expect(deliveryPromise(TERMS, ist('2026-12-22T14:00:00'))).toEqual({
      tripDay: '2026-12-23',
      deliveryDay: '2026-12-24',
      orderBefore: ist('2026-12-23T14:00:00'),
    });
  });

  it("reads the cut-off's minutes too", () => {
    const terms = { ...TERMS, times: { cutOff: '09:45', trip: '10:00' } };
    expect(deliveryPromise(terms, ist('2026-12-22T09:44:59'))).toMatchObject({
      tripDay: '2026-12-22',
      orderBefore: ist('2026-12-22T09:45:00'),
    });
    expect(deliveryPromise(terms, ist('2026-12-22T09:45:00'))?.tripDay).toBe('2026-12-23');
  });

  it('counts the day in IST: 19:00 UTC is already the next day', () => {
    const promise = deliveryPromise(TERMS, new Date('2026-12-22T19:00:00.000Z'));
    expect(promise).toEqual({
      tripDay: '2026-12-23',
      deliveryDay: '2026-12-24',
      orderBefore: ist('2026-12-23T14:00:00'),
    });
  });

  it('has no trip and no delivery on a closed day of the week', () => {
    // Saturday's trip arrives on Monday; a Saturday past the cut-off, and a Sunday, go on Monday.
    expect(deliveryPromise(TERMS, ist('2026-12-26T10:00:00'))).toMatchObject({
      tripDay: '2026-12-26',
      deliveryDay: '2026-12-28',
    });
    const monday = {
      tripDay: '2026-12-28',
      deliveryDay: '2026-12-29',
      orderBefore: ist('2026-12-28T14:00:00'),
    };
    expect(deliveryPromise(TERMS, ist('2026-12-26T15:00:00'))).toEqual(monday);
    expect(deliveryPromise(TERMS, ist('2026-12-27T10:00:00'))).toEqual(monday);
  });

  it('closes each day of the week by its own name', () => {
    // From Sunday the 27th to Saturday the 2nd, in the order of WEEKDAYS.
    const days = [
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ];
    const tripOf = (day: string, closedDays: DeliveryTerms['closedDays']) =>
      deliveryPromise({ ...TERMS, closedDays }, ist(`${day}T10:00:00`))?.tripDay;
    expect(days.map((day) => tripOf(day, []) === day)).toEqual(days.map(() => true));
    expect(WEEKDAYS.map((weekday, i) => tripOf(days[i] ?? '', [weekday]) === days[i])).toEqual(
      WEEKDAYS.map(() => false),
    );
  });

  it('AC-LOGISTICS-12: skips a holiday for the trip and for the delivery', () => {
    const terms = { ...TERMS, holidays: [once('2026-12-23')] };
    expect(deliveryPromise(terms, ist('2026-12-22T10:00:00'))).toMatchObject({
      tripDay: '2026-12-22',
      deliveryDay: '2026-12-24',
    });
    expect(deliveryPromise(terms, ist('2026-12-22T15:00:00'))).toMatchObject({
      tripDay: '2026-12-24',
      deliveryDay: '2026-12-25',
    });
  });

  it('keeps a yearly holiday every year, and one of a date only on that date', () => {
    const now = ist('2026-12-22T10:00:00');
    const delivery = (holidays: Holiday[]) =>
      deliveryPromise({ ...TERMS, holidays }, now)?.deliveryDay;
    expect(delivery([yearly('2020-12-23')])).toBe('2026-12-24');
    expect(delivery([once('2020-12-23')])).toBe('2026-12-23');
    expect(delivery([yearly('2020-12-23'), once('2026-12-24')])).toBe('2026-12-25');
  });

  it('counts the working days between the trip and the delivery', () => {
    const now = ist('2026-12-24T10:00:00');
    const delivery = (deliveryDays: number) =>
      deliveryPromise({ ...TERMS, deliveryDays }, now)?.deliveryDay;
    // 0 is the day of the trip; the third one passes over the Sunday.
    expect([0, 1, 2, 3].map(delivery)).toEqual([
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-28',
    ]);
  });

  it('promises nothing when no working day is near, for the trip or for the delivery', () => {
    const days = (from: string, count: number) =>
      Array.from({ length: count }, (_, i) =>
        once(new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10)),
      );
    const now = ist('2026-12-22T10:00:00');
    const open = { ...TERMS, closedDays: [] };
    const all = days('2026-12-22', PROMISE_DAYS_MAX + 1);
    expect(deliveryPromise({ ...open, holidays: all }, now)).toBeNull();
    // The last day that counts is open: it is the trip's, and the delivery then has none.
    const butLast = all.slice(0, -1);
    expect(deliveryPromise({ ...open, holidays: butLast }, now)).toBeNull();
    expect(deliveryPromise({ ...open, deliveryDays: 0, holidays: butLast }, now)?.tripDay).toBe(
      '2027-02-20',
    );
  });

  it('is what the first settings of India promise', () => {
    expect(deliveryPromise(DEFAULT_DELIVERY_TERMS, ist('2027-01-25T10:00:00'))).toMatchObject({
      tripDay: '2027-01-25',
      deliveryDay: '2027-01-27',
    });
  });
});

describe('the first settings (D-538 rule 4)', () => {
  it('of India: ₹49, free from ₹499, 14:00 and 16:00, a day, Sundays, three holidays, UPI', () => {
    expect(DEFAULT_DELIVERY_TERMS).toEqual({
      fee: { amount: 4_900, freeFrom: 49_900 },
      times: { cutOff: '14:00', trip: '16:00' },
      deliveryDays: 1,
      closedDays: ['sunday'],
      payOnDelivery: { on: true, max: 300_000, firstOrderMax: 150_000 },
      holidays: [
        { name: 'Republic Day', date: '2026-01-26', yearly: true },
        { name: 'Independence Day', date: '2026-08-15', yearly: true },
        { name: 'Gandhi Jayanti', date: '2026-10-02', yearly: true },
      ],
    });
  });

  it('of Maharashtra: its own day, and no other state has any', () => {
    expect([...DEFAULT_STATE_HOLIDAYS]).toEqual([
      [27, [{ name: 'Maharashtra Day', date: '2026-05-01', yearly: true }]],
    ]);
  });

  it('each is a value a change would take', () => {
    for (const setting of DELIVERY_SETTINGS) {
      const change = { setting, value: DEFAULT_DELIVERY_TERMS[setting] };
      expect(messages(indiaDeliveryChangeSchema, change), setting).toEqual([]);
    }
    for (const holidays of DEFAULT_STATE_HOLIDAYS.values()) {
      expect(messages(holidaysSchema, holidays)).toEqual([]);
    }
  });
});

describe('a holiday twice', () => {
  it('is the same date twice, the same day of the year twice, or one of each', () => {
    expect(hasHolidayTwice([])).toBe(false);
    expect(hasHolidayTwice([once('2026-12-23'), once('2027-12-23')])).toBe(false);
    expect(hasHolidayTwice([once('2026-12-23'), once('2026-12-23')])).toBe(true);
    expect(hasHolidayTwice([yearly('2026-12-23'), yearly('2027-12-23')])).toBe(true);
    expect(hasHolidayTwice([yearly('2026-12-23'), once('2027-12-23')])).toBe(true);
    expect(hasHolidayTwice([once('2027-12-23'), yearly('2026-12-23')])).toBe(true);
    expect(hasHolidayTwice([yearly('2026-12-23'), once('2027-12-24')])).toBe(false);
  });
});

describe('the names of a list of holidays', () => {
  it('fit together up to a number of bytes, which every list of plain letters is under', () => {
    const named = (name: string, count: number) => Array.from({ length: count }, () => ({ name }));
    expect(holidayNamesFit([])).toBe(true);
    expect(holidayNamesFit(named('x'.repeat(HOLIDAY_NAME_MAX), HOLIDAYS_MAX))).toBe(true);
    // One name as JSON has two brackets and two quotes around its letters.
    const letters = HOLIDAY_NAMES_MAX_BYTES - '[""]'.length;
    expect(holidayNamesFit(named('x'.repeat(letters), 1))).toBe(true);
    expect(holidayNamesFit(named('x'.repeat(letters + 1), 1))).toBe(false);
    // Letters of three bytes: 50 names of 22 fit, of 23 not.
    expect(holidayNamesFit(named('\u0939'.repeat(22), HOLIDAYS_MAX))).toBe(true);
    expect(holidayNamesFit(named('\u0939'.repeat(23), HOLIDAYS_MAX))).toBe(false);
  });
});

describe('each setting', () => {
  it('says what is wrong with it', () => {
    const cases: [string, ZodType, unknown, string][] = [
      ['no fee', deliveryFeeSchema, 49, 'The fee is { amount, freeFrom }.'],
      [
        'a fee of text',
        deliveryFeeSchema,
        { amount: '49', freeFrom: 0 },
        'amount is an amount in paise.',
      ],
      ['a fee below 0', deliveryFeeSchema, { amount: -100, freeFrom: 0 }, 'amount is 0 or more.'],
      [
        'a fee of odd paise',
        deliveryFeeSchema,
        { amount: 4_950, freeFrom: 0 },
        'amount is whole rupees, in paise.',
      ],
      [
        'too big a fee',
        deliveryFeeSchema,
        { amount: DELIVERY_FEE_MAX + 100, freeFrom: 0 },
        `amount is at most ${String(DELIVERY_FEE_MAX)} paise.`,
      ],
      [
        'too big an amount to be free from',
        deliveryFeeSchema,
        { amount: 0, freeFrom: FREE_FROM_MAX + 100 },
        `freeFrom is at most ${String(FREE_FROM_MAX)} paise.`,
      ],
      ['no times', deliveryTimesSchema, '14:00', 'The times are { cutOff, trip }.'],
      [
        'a cut-off that is a number',
        deliveryTimesSchema,
        { cutOff: 14, trip: '16:00' },
        'cutOff is a time, like 14:00.',
      ],
      [
        'an hour of one digit',
        deliveryTimesSchema,
        { cutOff: '1:00', trip: '23:00' },
        'cutOff is a time, like 14:00.',
      ],
      [
        'something before the time',
        deliveryTimesSchema,
        { cutOff: '14:00', trip: 'at 16:00' },
        'trip is a time, like 14:00.',
      ],
      [
        'something after the time',
        deliveryTimesSchema,
        { cutOff: '14:000', trip: '16:00' },
        'cutOff is a time, like 14:00.',
      ],
      [
        'an hour past the day',
        deliveryTimesSchema,
        { cutOff: '14:00', trip: '24:00' },
        'trip is a time, like 14:00.',
      ],
      [
        'a minute past the hour',
        deliveryTimesSchema,
        { cutOff: '14:60', trip: '16:00' },
        'cutOff is a time, like 14:00.',
      ],
      [
        'a trip before the cut-off',
        deliveryTimesSchema,
        { cutOff: '14:00', trip: '13:59' },
        'trip is not before cutOff.',
      ],
      ['no list of closed days', closedDaysSchema, 'sunday', 'closedDays is a list.'],
      ['a day that is none', closedDaysSchema, ['holiday'], 'A closed day is a day of the week.'],
      ['a day twice', closedDaysSchema, ['sunday', 'sunday'], 'closedDays has a day twice.'],
      [
        'a week with no open day',
        closedDaysSchema,
        WEEKDAYS,
        'One day of the week at least is open.',
      ],
      ['no UPI', payOnDeliverySchema, true, 'Paying on delivery is { on, max, firstOrderMax }.'],
      [
        'UPI neither on nor off',
        payOnDeliverySchema,
        { on: 'yes', max: 0, firstOrderMax: 0 },
        'on is true or false.',
      ],
      [
        'too big a limit',
        payOnDeliverySchema,
        { on: true, max: PAY_ON_DELIVERY_MAX + 100, firstOrderMax: 0 },
        `max is at most ${String(PAY_ON_DELIVERY_MAX)} paise.`,
      ],
      [
        'a limit of odd paise',
        payOnDeliverySchema,
        { on: true, max: 300_000, firstOrderMax: 150_050 },
        'firstOrderMax is whole rupees, in paise.',
      ],
      [
        'a first order allowed more than any',
        payOnDeliverySchema,
        { on: true, max: 100_000, firstOrderMax: 100_100 },
        'firstOrderMax is not more than max.',
      ],
      [
        'UPI on, up to nothing',
        payOnDeliverySchema,
        { on: true, max: 0, firstOrderMax: 0 },
        'max is more than 0 while paying on delivery is on.',
      ],
      ['no holiday', holidaySchema, 'Holi', 'A holiday is { name, date, yearly }.'],
      [
        'a holiday of no name',
        holidaySchema,
        { ...once('2026-12-23'), name: ' ' },
        'name is not empty.',
      ],
      [
        'a name that is a number',
        holidaySchema,
        { ...once('2026-12-23'), name: 1 },
        'name is text.',
      ],
      [
        'a long name',
        holidaySchema,
        { ...once('2026-12-23'), name: 'x'.repeat(HOLIDAY_NAME_MAX + 1) },
        `name is at most ${String(HOLIDAY_NAME_MAX)} characters.`,
      ],
      ['a day that is not', holidaySchema, once('2026-02-30'), 'date is a day, like 2026-08-15.'],
      [
        'a year of two digits',
        holidaySchema,
        once('0026-12-25'),
        'date is from 2000-01-01 to 2099-12-31.',
      ],
      [
        'a day before the first',
        holidaySchema,
        once('1999-12-31'),
        'date is from 2000-01-01 to 2099-12-31.',
      ],
      [
        'a day after the last',
        holidaySchema,
        yearly('2100-01-01'),
        'date is from 2000-01-01 to 2099-12-31.',
      ],
      [
        'yearly as text',
        holidaySchema,
        { ...once('2026-12-23'), yearly: 'no' },
        'yearly is true or false.',
      ],
      ['no list of holidays', holidaysSchema, 'none', 'holidays is a list.'],
      [
        'a holiday twice',
        holidaysSchema,
        [once('2026-12-23'), once('2026-12-23')],
        'holidays has a day twice.',
      ],
      [
        'names too long together',
        holidaysSchema,
        Array.from({ length: HOLIDAYS_MAX }, (_, i) => ({
          ...once(`${String(2027 + i)}-01-01`),
          name: '\u0939'.repeat(HOLIDAY_NAME_MAX),
        })),
        'The names in holidays are too long together.',
      ],
      [
        'too many holidays',
        holidaysSchema,
        Array.from({ length: HOLIDAYS_MAX + 1 }, (_, i) => once(`${String(2027 + i)}-01-01`)),
        `holidays has at most ${String(HOLIDAYS_MAX)} days.`,
      ],
    ];
    for (const [what, schema, value, message] of cases) {
      expect(messages(schema, value), what).toEqual([message]);
    }
  });

  it('says at which of its values it is wrong, when two are compared', () => {
    const at = (schema: ZodType, value: unknown) =>
      schema.safeParse(value).error?.issues.map((issue) => issue.path);
    expect(at(deliveryTimesSchema, { cutOff: '14:00', trip: '13:59' })).toEqual([['trip']]);
    const pay = (max: number, firstOrderMax: number) => ({ on: true, max, firstOrderMax });
    expect(at(payOnDeliverySchema, pay(100, 200))).toEqual([['firstOrderMax']]);
    expect(at(payOnDeliverySchema, pay(0, 0))).toEqual([['max']]);
  });

  it('takes the ends: 0, the most, a trip at the cut-off, six closed days, a trimmed name', () => {
    expect(messages(deliveryFeeSchema, { amount: 0, freeFrom: 0 })).toEqual([]);
    expect(
      messages(deliveryFeeSchema, { amount: DELIVERY_FEE_MAX, freeFrom: FREE_FROM_MAX }),
    ).toEqual([]);
    expect(messages(deliveryTimesSchema, { cutOff: '00:00', trip: '00:00' })).toEqual([]);
    expect(messages(deliveryTimesSchema, { cutOff: '19:59', trip: '23:59' })).toEqual([]);
    expect(messages(closedDaysSchema, WEEKDAYS.slice(1))).toEqual([]);
    expect(messages(closedDaysSchema, [])).toEqual([]);
    const most = { on: false, max: PAY_ON_DELIVERY_MAX, firstOrderMax: PAY_ON_DELIVERY_MAX };
    expect(messages(payOnDeliverySchema, most)).toEqual([]);
    // Off, no amount is asked; on, the first order alone may be up to nothing.
    expect(messages(payOnDeliverySchema, { on: false, max: 0, firstOrderMax: 0 })).toEqual([]);
    expect(messages(payOnDeliverySchema, { on: true, max: 100, firstOrderMax: 0 })).toEqual([]);
    expect(messages(holidaySchema, once(HOLIDAY_DAY_MIN))).toEqual([]);
    expect(messages(holidaySchema, once(HOLIDAY_DAY_MAX))).toEqual([]);
    expect(holidaySchema.parse({ ...once('2026-12-23'), name: ' Holi ' }).name).toBe('Holi');
    const full = Array.from({ length: HOLIDAYS_MAX }, (_, i) => once(`${String(2027 + i)}-01-01`));
    expect(messages(holidaysSchema, full)).toEqual([]);
  });
});

describe('a change of a setting (D-538 rules 2 and 5)', () => {
  const VALUES = {
    fee: { amount: 0, freeFrom: 0 },
    times: { cutOff: '12:00', trip: '13:00' },
    deliveryDays: 2,
    closedDays: [],
    payOnDelivery: { on: false, max: 0, firstOrderMax: 0 },
    holidays: [],
  };

  it('is of one setting, with its own value', () => {
    for (const setting of DELIVERY_SETTINGS) {
      const change = { setting, value: VALUES[setting] };
      expect(areaDeliveryChangeSchema.parse(change), setting).toEqual(change);
      expect(indiaDeliveryChangeSchema.parse(change), setting).toEqual(change);
      const wrong = { setting, value: 'x' };
      expect(areaDeliveryChangeSchema.safeParse(wrong).success, setting).toBe(false);
      expect(indiaDeliveryChangeSchema.safeParse(wrong).success, setting).toBe(false);
    }
  });

  it("takes an area's own value away with null, never India's and never a list of holidays", () => {
    for (const setting of DELIVERY_SETTINGS) {
      const change = { setting, value: null };
      expect(areaDeliveryChangeSchema.safeParse(change).success, setting).toBe(
        setting !== 'holidays',
      );
      expect(indiaDeliveryChangeSchema.safeParse(change).success, setting).toBe(false);
    }
  });

  it('is nothing else', () => {
    const none = 'A change is { setting, value }, setting one of the delivery settings.';
    for (const schema of [areaDeliveryChangeSchema, indiaDeliveryChangeSchema]) {
      expect(messages(schema, { setting: 'weather', value: 1 })).toEqual([none]);
      for (const setting of DELIVERY_SETTINGS) {
        const extra = { setting, value: VALUES[setting], also: 1 };
        expect(schema.safeParse(extra).success, setting).toBe(false);
      }
    }
  });

  it('says how many days between the trip and the delivery', () => {
    const says = (value: unknown) =>
      messages(indiaDeliveryChangeSchema, { setting: 'deliveryDays', value });
    expect(says(DELIVERY_DAYS_MAX)).toEqual([]);
    expect(says(0)).toEqual([]);
    expect(says(1.5)).toEqual(['deliveryDays is a whole number.']);
    expect(says(-1)).toEqual(['deliveryDays is 0 or more.']);
    expect(says(DELIVERY_DAYS_MAX + 1)).toEqual([
      `deliveryDays is at most ${String(DELIVERY_DAYS_MAX)}.`,
    ]);
  });
});

const INDIA = { level: 'india', code: null, name: 'India' } as const;
const PUNE = { level: 'district', code: 490, name: 'Pune' } as const;
const SETTINGS: DeliverySettings = {
  area: PUNE,
  above: [INDIA, { level: 'state', code: 27, name: 'Maharashtra' }],
  fee: {
    value: { amount: 0, freeFrom: 0 },
    from: PUNE,
    above: { value: { amount: 4_900, freeFrom: 49_900 }, from: INDIA },
  },
  times: {
    value: { cutOff: '14:00', trip: '16:00' },
    from: INDIA,
    above: { value: { cutOff: '14:00', trip: '16:00' }, from: INDIA },
  },
  deliveryDays: { value: 1, from: INDIA, above: { value: 1, from: INDIA } },
  closedDays: { value: ['sunday'], from: INDIA, above: { value: ['sunday'], from: INDIA } },
  payOnDelivery: {
    value: { on: true, max: 300_000, firstOrderMax: 150_000 },
    from: INDIA,
    above: null,
  },
  holidays: [{ ...yearly('2026-01-26'), from: INDIA }],
  promise: { deliveryDay: '2026-12-23', orderBefore: '2026-12-22T08:30:00.000Z' },
  version: 3,
  changedAt: '2026-12-22T06:00:00.000Z',
  changedBy: 'a'.repeat(24),
  below: {
    total: 1,
    items: [
      {
        area: { level: 'subDistrict', code: 4185, name: 'Haveli' },
        settings: ['times', 'holidays'],
      },
    ],
  },
};

describe('what an area answers', () => {
  it('has each setting in force with where it is from, the promise and the areas below', () => {
    expect(deliverySettingsSchema.parse(SETTINGS)).toEqual(SETTINGS);
    const none = { ...SETTINGS, promise: null, version: 0, changedAt: null, changedBy: null };
    expect(deliverySettingsSchema.parse(none)).toEqual(none);
  });

  it('says what is wrong with each part', () => {
    const settings = (changes: object) => ({ ...SETTINGS, ...changes });
    const below = (changes: object) => settings({ below: { ...SETTINGS.below, ...changes } });
    const item = SETTINGS.below.items[0];
    const cases: [ZodType, unknown, string][] = [
      [
        deliverySettingsSchema,
        'none',
        'The delivery settings are the area, each setting in force, the promise and the areas below.',
      ],
      [deliveryAreaSchema, 'Pune', 'An area is { level, code, name }.'],
      [
        deliveryAreaSchema,
        { ...PUNE, level: 'hub' },
        'level is india, state, district or subDistrict.',
      ],
      [deliveryAreaSchema, { ...PUNE, code: 'x' }, 'code is an LGD code, a whole number.'],
      [deliveryAreaSchema, { ...PUNE, code: 0 }, 'code is an LGD code of 1 or more.'],
      [deliveryAreaSchema, { ...PUNE, name: 1 }, 'name is text.'],
      [deliverySettingsSchema, settings({ above: 'x' }), 'above is a list.'],
      [deliverySettingsSchema, settings({ fee: 1 }), 'A setting is { value, from, above }.'],
      [
        deliverySettingsSchema,
        settings({ fee: { ...SETTINGS.fee, above: 1 } }),
        'above is { value, from }.',
      ],
      [deliverySettingsSchema, settings({ holidays: 'x' }), 'holidays is a list.'],
      [
        deliverySettingsSchema,
        settings({ holidays: ['x'] }),
        'A holiday in force is { name, date, yearly, from }.',
      ],
      [
        deliverySettingsSchema,
        settings({ promise: 'soon' }),
        'A promise is { deliveryDay, orderBefore }.',
      ],
      [
        deliverySettingsSchema,
        settings({ promise: { ...SETTINGS.promise, deliveryDay: 'soon' } }),
        'deliveryDay is a day.',
      ],
      [
        deliverySettingsSchema,
        settings({ promise: { ...SETTINGS.promise, orderBefore: 'soon' } }),
        'orderBefore is an ISO date and time in UTC.',
      ],
      [deliverySettingsSchema, settings({ version: '3' }), 'version is a whole number.'],
      [deliverySettingsSchema, settings({ version: -1 }), 'version is 0 or more.'],
      [
        deliverySettingsSchema,
        settings({ changedAt: 'now' }),
        'changedAt is an ISO date and time in UTC.',
      ],
      [deliverySettingsSchema, settings({ changedBy: 1 }), 'changedBy is an account id.'],
      [deliverySettingsSchema, settings({ below: 1 }), 'below is { total, items }.'],
      [deliverySettingsSchema, below({ total: 'x' }), 'total is a whole number.'],
      [deliverySettingsSchema, below({ total: -1 }), 'total is 0 or more.'],
      [deliverySettingsSchema, below({ items: 'x' }), 'items is a list.'],
      [deliverySettingsSchema, below({ items: ['x'] }), 'An area below is { area, settings }.'],
      [
        deliverySettingsSchema,
        below({ items: [{ ...item, settings: 'x' }] }),
        'settings is a list.',
      ],
      [
        deliverySettingsSchema,
        below({ items: [{ ...item, settings: ['x'] }] }),
        'settings[] is a delivery setting.',
      ],
      [
        deliverySettingsSchema,
        below({ items: Array.from({ length: DELIVERY_BELOW_SHOWN + 1 }, () => item) }),
        `items has at most ${String(DELIVERY_BELOW_SHOWN)} areas.`,
      ],
    ];
    for (const [schema, value, message] of cases) {
      expect(messages(schema, value), message).toEqual([message]);
    }
  });

  it('tells the public the promise, the fee and whether one pays on delivery, never up to what', () => {
    const told = {
      promise: { deliveryDay: '2026-12-23', orderBefore: '2026-12-22T08:30:00.000Z' },
      fee: { amount: 4_900, freeFrom: 49_900 },
      payOnDelivery: true,
    };
    expect(publicDeliverySchema.parse(told)).toEqual(told);
    expect(publicDeliverySchema.parse({ ...told, promise: null }).promise).toBeNull();
    const whole = 'Delivery is { promise, fee, payOnDelivery }.';
    expect(messages(publicDeliverySchema, { ...told, max: 300_000 })).toEqual([whole]);
    expect(messages(publicDeliverySchema, { ...told, payOnDelivery: 'yes' })).toEqual([
      'payOnDelivery is true or false.',
    ]);
  });

  it('knows its levels, the widest first', () => {
    expect(DELIVERY_LEVELS).toEqual(['india', 'state', 'district', 'subDistrict']);
  });
});

describe('the routes of the delivery settings', () => {
  it('each at its method, path, apps, rate limit and code', () => {
    const areas = '/api/v1/logistics/areas';
    const routes = LOGISTICS_ROUTES.filter((route) => route.path.endsWith('/delivery'));
    expect(
      routes.map((r) => [r.id, r.method, r.path, r.apps, r.rateLimit, r.stepUp, r.status]),
    ).toEqual([
      [
        'logistics.india_delivery.get',
        'GET',
        `${areas}/india/delivery`,
        ['master'],
        'read',
        false,
        200,
      ],
      [
        'logistics.india_delivery.change',
        'PUT',
        `${areas}/india/delivery`,
        ['master'],
        'write',
        true,
        200,
      ],
      [
        'logistics.state_delivery.get',
        'GET',
        `${areas}/states/:stateCode/delivery`,
        ['master'],
        'read',
        false,
        200,
      ],
      [
        'logistics.state_delivery.change',
        'PUT',
        `${areas}/states/:stateCode/delivery`,
        ['master'],
        'write',
        true,
        200,
      ],
      [
        'logistics.district_delivery.get',
        'GET',
        `${areas}/districts/:districtCode/delivery`,
        ['super-admin', 'master'],
        'read',
        false,
        200,
      ],
      [
        'logistics.district_delivery.change',
        'PUT',
        `${areas}/districts/:districtCode/delivery`,
        ['master'],
        'write',
        true,
        200,
      ],
      [
        'logistics.sub_district_delivery.get',
        'GET',
        `${areas}/sub-districts/:subDistrictCode/delivery`,
        ['admin', 'super-admin', 'master'],
        'read',
        false,
        200,
      ],
      [
        'logistics.sub_district_delivery.change',
        'PUT',
        `${areas}/sub-districts/:subDistrictCode/delivery`,
        ['master'],
        'write',
        true,
        200,
      ],
    ]);
  });

  it('asks the reads of an area for a read, and a change for its own permission', () => {
    const { areaRead, deliverySettingsChange } = logisticsPermissions;
    expect(deliverySettingsChange).toMatchObject({
      name: 'logistics.delivery_settings.change',
      scope: 'subDistrict',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });
    for (const route of LOGISTICS_ROUTES.filter(({ path }) => path.endsWith('/delivery'))) {
      const expected = route.method === 'GET' ? areaRead : deliverySettingsChange;
      expect(route.permission, route.id).toBe(expected);
    }
  });

  it("takes a change with its version and a reason, and refuses a retired place's or a late one", () => {
    const reason = 'The delivery is free for the launch.';
    const none = { change: { setting: 'fee', value: null }, version: 0, reason };
    const { deliveryIndiaChange, deliveryStateChange } = logisticsRoutes;
    const { deliveryDistrictChange, deliverySubDistrictChange } = logisticsRoutes;
    for (const route of [deliveryStateChange, deliveryDistrictChange, deliverySubDistrictChange]) {
      expect(route.body.parse(none), route.id).toEqual(none);
      expect(route.body.safeParse({ ...none, reason: 'short' }).success, route.id).toBe(false);
      expect(route.body.safeParse({ ...none, version: undefined }).success, route.id).toBe(false);
      expect(route.errors, route.id).toEqual({
        LOGISTICS_DELIVERY_CHANGED: 409,
        LOGISTICS_PLACE_RETIRED: 409,
      });
    }
    expect(deliveryIndiaChange.body.safeParse(none).success).toBe(false);
    const free = {
      change: { setting: 'fee', value: { amount: 0, freeFrom: 0 } },
      version: 2,
      reason,
    };
    expect(deliveryIndiaChange.body.parse(free)).toEqual(free);
    expect(deliveryIndiaChange.body.safeParse({ ...free, reason: 'short' }).success).toBe(false);
    expect(deliveryIndiaChange.body.safeParse({ ...free, version: undefined }).success).toBe(false);
    expect(deliveryIndiaChange.errors).toEqual({ LOGISTICS_DELIVERY_CHANGED: 409 });
  });

  it('shows each setting in the audit, in plain values', () => {
    const action = logisticsAuditActions.actions.get('logistics.deliverySettings.changed');
    expect([...(action?.shown ?? [])]).toEqual([
      'fee',
      'freeFrom',
      'cutOff',
      'trip',
      'deliveryDays',
      'closedDays',
      'payOnDelivery',
      'payOnDeliveryMax',
      'firstOrderMax',
      'holidays',
      ...HOLIDAYS_ADDED_FIELDS,
      ...HOLIDAYS_REMOVED_FIELDS,
    ]);
    expect(action?.description).toBe(
      "A delivery setting of India or of an area was changed, or its own value was taken away, with the reason. Amounts are in rupees; no value means the area above's is in force.",
    );
  });

  it('has room in the audit for the names of every holiday, in fields that sort in their order', () => {
    // Two of the longest texts of a holiday, "name (every 08-15)", fit in one field's 200 characters.
    const longest = HOLIDAY_NAME_MAX + ' (every 08-15)'.length;
    expect(2 * longest + ', '.length).toBeLessThanOrEqual(AUDIT_VALUE_MAX_LENGTH);
    for (const [fields, first] of [
      [HOLIDAYS_ADDED_FIELDS, 'holidaysAdded'],
      [HOLIDAYS_REMOVED_FIELDS, 'holidaysRemoved'],
    ] as const) {
      expect(fields).toHaveLength(HOLIDAYS_MAX / 2);
      expect(fields.slice(0, 2)).toEqual([first, `${first}02`]);
      expect(fields.at(-1)).toBe(`${first}25`);
      expect([...fields].sort()).toEqual(fields);
    }
  });
});
