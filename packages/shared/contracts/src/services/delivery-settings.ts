// The delivery settings of the areas and the promise they make (docs/tasks/10-logistics/TASK.md §3.4,
// D-538): the fee and from what amount it is free, the cut-off and the trip, how many working days
// after the trip a parcel arrives, the closed days, the holidays, and paying on delivery. They are
// set for India, a state, a district or a sub-district; the nearest one set is in force, setting by
// setting, and the holidays of every level add up. Values that must agree, like the cut-off and its
// trip, are one setting, so two levels never make a pair that does not fit.
import { addIstDays, istDay, istDayStart, nextIstDay } from '@beautinique/shared-clock';
import {
  array,
  boolean,
  discriminatedUnion,
  enum as enumOf,
  int,
  iso,
  literal,
  strictObject,
  string,
  type output,
  type ZodType,
} from 'zod';

/** The levels a setting is set at, the widest first: India always has every one (D-538 rule 2). */
export const DELIVERY_LEVELS = ['india', 'state', 'district', 'subDistrict'] as const;
export type DeliveryLevel = (typeof DELIVERY_LEVELS)[number];

/** The settings, each set on its own; `holidays` is the one that adds up over the levels. */
export const DELIVERY_SETTINGS = [
  'fee',
  'times',
  'deliveryDays',
  'closedDays',
  'payOnDelivery',
  'holidays',
] as const;
export type DeliverySetting = (typeof DELIVERY_SETTINGS)[number];

/** The days of the week, in the order of `Date.getUTCDay()`. */
export const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** The most of each amount, in paise: a bigger one is a slip of the hand. */
export const DELIVERY_FEE_MAX = 100_000;
export const FREE_FROM_MAX = 10_000_000;
export const PAY_ON_DELIVERY_MAX = 10_000_000;
/** The most working days between the trip and the delivery. */
export const DELIVERY_DAYS_MAX = 10;
/** The most holidays of one level. */
export const HOLIDAYS_MAX = 50;
export const HOLIDAY_NAME_MAX = 60;
/** A holiday's first and last day: a year of two digits, 0026 for 2026, is a slip that closes nothing. */
export const HOLIDAY_DAY_MIN = '2000-01-01';
export const HOLIDAY_DAY_MAX = '2099-12-31';

/** How far ahead a promise looks: with no working day by then, there is none to make. */
export const PROMISE_DAYS_MAX = 60;

/** An amount in paise, of whole rupees: no fee or limit here is of odd paise. */
const rupees = (key: string, max: number) =>
  int(`${key} is an amount in paise.`)
    .min(0, `${key} is 0 or more.`)
    .max(max, `${key} is at most ${String(max)} paise.`)
    .multipleOf(100, `${key} is whole rupees, in paise.`);

/** What delivery costs, and from what amount of an order it is free; 0 in either is always free (D-107). */
export const deliveryFeeSchema = strictObject(
  { amount: rupees('amount', DELIVERY_FEE_MAX), freeFrom: rupees('freeFrom', FREE_FROM_MAX) },
  'The fee is { amount, freeFrom }.',
);
export type DeliveryFee = output<typeof deliveryFeeSchema>;

const clockTime = (key: string) =>
  string(`${key} is a time, like 14:00.`).regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Until when an order goes with the day's trip, and when the trip leaves, on an IST clock (D-117). */
export const deliveryTimesSchema = strictObject(
  { cutOff: clockTime('cutOff'), trip: clockTime('trip') },
  'The times are { cutOff, trip }.',
).refine(({ cutOff, trip }) => cutOff <= trip, {
  path: ['trip'],
  error: 'trip is not before cutOff.',
});
export type DeliveryTimes = output<typeof deliveryTimesSchema>;

const deliveryDaysSchema = int('deliveryDays is a whole number.')
  .min(0, 'deliveryDays is 0 or more.')
  .max(DELIVERY_DAYS_MAX, `deliveryDays is at most ${String(DELIVERY_DAYS_MAX)}.`);

/** The days of every week with no trip and no delivery; one day at least stays open. */
export const closedDaysSchema = array(
  enumOf(WEEKDAYS, 'A closed day is a day of the week.'),
  'closedDays is a list.',
)
  .max(WEEKDAYS.length - 1, 'One day of the week at least is open.')
  .refine((days) => new Set(days).size === days.length, 'closedDays has a day twice.');

/** Paying by UPI at the door (D-109): on or off, its most, and a new customer's first order's most. */
export const payOnDeliverySchema = strictObject(
  {
    on: boolean('on is true or false.'),
    max: rupees('max', PAY_ON_DELIVERY_MAX),
    firstOrderMax: rupees('firstOrderMax', PAY_ON_DELIVERY_MAX),
  },
  'Paying on delivery is { on, max, firstOrderMax }.',
)
  .refine(({ max, firstOrderMax }) => firstOrderMax <= max, {
    path: ['firstOrderMax'],
    error: 'firstOrderMax is not more than max.',
  })
  // On up to ₹0 would tell a customer that they can pay at the door, where no order could.
  .refine(({ on, max }) => !on || max > 0, {
    path: ['max'],
    error: 'max is more than 0 while paying on delivery is on.',
  });
export type PayOnDelivery = output<typeof payOnDeliverySchema>;

const holidayFields = {
  name: string('name is text.')
    .trim()
    .min(1, 'name is not empty.')
    .max(HOLIDAY_NAME_MAX, `name is at most ${String(HOLIDAY_NAME_MAX)} characters.`),
  // `YYYY-MM-DD` texts sort as the days do.
  date: iso
    .date('date is a day, like 2026-08-15.')
    .refine(
      (day) => day >= HOLIDAY_DAY_MIN && day <= HOLIDAY_DAY_MAX,
      `date is from ${HOLIDAY_DAY_MIN} to ${HOLIDAY_DAY_MAX}.`,
    ),
  /** Closed on this day and month of every year; else only on the date. */
  yearly: boolean('yearly is true or false.'),
};

/** A day with no trip and no delivery (D-117). */
export const holidaySchema = strictObject(holidayFields, 'A holiday is { name, date, yearly }.');
export type Holiday = output<typeof holidaySchema>;

/** A day without its year: "08-15". */
const monthDay = (day: string) => day.slice(5);

/** Whether two holidays of a list are of the same day; a yearly one is of that day in every year. */
export function hasHolidayTwice(holidays: readonly Pick<Holiday, 'date' | 'yearly'>[]): boolean {
  const yearly = new Set<string>();
  const once = new Set<string>();
  for (const holiday of holidays) {
    const days = holiday.yearly ? yearly : once;
    const day = holiday.yearly ? monthDay(holiday.date) : holiday.date;
    if (days.has(day)) return true;
    days.add(day);
  }
  return [...once].some((day) => yearly.has(monthDay(day)));
}

/**
 * The most bytes the names of one list take, as JSON. A change names every holiday it adds and
 * removes in its audit entry, an event of at most `EVENT_MAX_BYTES`: two lists of this size fit.
 */
export const HOLIDAY_NAMES_MAX_BYTES = 3_500;

const encoder = new TextEncoder();

/** Whether the names of a list are short enough together; a letter of many scripts is three bytes. */
export const holidayNamesFit = (holidays: readonly Pick<Holiday, 'name'>[]): boolean =>
  encoder.encode(JSON.stringify(holidays.map(({ name }) => name))).length <=
  HOLIDAY_NAMES_MAX_BYTES;

/** A level's own holidays. */
export const holidaysSchema = array(holidaySchema, 'holidays is a list.')
  .max(HOLIDAYS_MAX, `holidays has at most ${String(HOLIDAYS_MAX)} days.`)
  .refine(holidayNamesFit, 'The names in holidays are too long together.')
  .refine((holidays) => !hasHolidayTwice(holidays), 'holidays has a day twice.');

/**
 * The audit fields that name the holidays a change added or removed, in the order they sort. A shown
 * value has 200 characters, so a long list goes over several: two of the longest fit in each.
 */
const holidayAuditFields = (key: string): readonly string[] =>
  Array.from({ length: HOLIDAYS_MAX / 2 }, (_, index) =>
    index === 0 ? key : `${key}${String(index + 1).padStart(2, '0')}`,
  );
export const HOLIDAYS_ADDED_FIELDS = holidayAuditFields('holidaysAdded');
export const HOLIDAYS_REMOVED_FIELDS = holidayAuditFields('holidaysRemoved');

/** The settings in force at a place: every one of them. */
export interface DeliveryTerms {
  fee: DeliveryFee;
  times: DeliveryTimes;
  deliveryDays: number;
  closedDays: Weekday[];
  payOnDelivery: PayOnDelivery;
  holidays: Holiday[];
}

const yearlyHoliday = (name: string, date: string): Holiday =>
  Object.freeze({ name, date, yearly: true });

/** India's settings until Master changes them (D-538 rule 4). */
export const DEFAULT_DELIVERY_TERMS: Readonly<DeliveryTerms> = Object.freeze({
  fee: Object.freeze({ amount: 4_900, freeFrom: 49_900 }),
  times: Object.freeze({ cutOff: '14:00', trip: '16:00' }),
  deliveryDays: 1,
  closedDays: ['sunday'] as Weekday[],
  payOnDelivery: Object.freeze({ on: true, max: 300_000, firstOrderMax: 150_000 }),
  holidays: [
    yearlyHoliday('Republic Day', '2026-01-26'),
    yearlyHoliday('Independence Day', '2026-08-15'),
    yearlyHoliday('Gandhi Jayanti', '2026-10-02'),
  ],
});

/** A state's own holidays until Master changes them, by its LGD code: Maharashtra's (D-538 rule 4). */
export const DEFAULT_STATE_HOLIDAYS: ReadonlyMap<number, readonly Holiday[]> = new Map([
  [27, [yearlyHoliday('Maharashtra Day', '2026-05-01')]],
]);

/** When an order placed now arrives. */
export interface DeliveryPromise {
  /** The day of its trip from the warehouse, `YYYY-MM-DD` in IST. */
  tripDay: string;
  /** The day it arrives: the promise. */
  deliveryDay: string;
  /** Until when an order gets this promise: the cut-off of the trip's day. */
  orderBefore: Date;
}

/**
 * The promise of an order placed at `now` (D-538 rule 3), counted in working days, in IST: before
 * the cut-off of a working day it goes with that day's trip, else with the next working day's; it
 * arrives `deliveryDays` working days after the trip. On a closed day there is no trip and no
 * delivery. `null` when no working day comes within `PROMISE_DAYS_MAX` days.
 */
export function deliveryPromise(
  terms: Pick<DeliveryTerms, 'times' | 'deliveryDays' | 'closedDays' | 'holidays'>,
  now: Date,
): DeliveryPromise | null {
  const closed = new Set<Weekday | undefined>(terms.closedDays);
  const yearly = new Set<string>();
  const once = new Set<string>();
  for (const { date, yearly: everyYear } of terms.holidays) {
    if (everyYear) yearly.add(monthDay(date));
    else once.add(date);
  }
  // A day alone is read as UTC, so its weekday is the calendar's, whatever the machine's zone.
  const isOpen = (day: string) =>
    !closed.has(WEEKDAYS[new Date(day).getUTCDay()]) &&
    !yearly.has(monthDay(day)) &&
    !once.has(day);
  const today = istDay(now);
  const last = addIstDays(today, PROMISE_DAYS_MAX);
  const openFrom = (from: string): string | null => {
    for (let day = from; day <= last; day = nextIstDay(day)) if (isOpen(day)) return day;
    return null;
  };
  const [hours, minutes] = terms.times.cutOff.split(':').map(Number) as [number, number];
  const cutOffOf = (day: string) =>
    new Date(istDayStart(day).getTime() + (hours * 60 + minutes) * 60_000);

  const tripDay = openFrom(now < cutOffOf(today) ? today : nextIstDay(today));
  if (tripDay === null) return null;
  let deliveryDay = tripDay;
  for (let left = terms.deliveryDays; left > 0; left -= 1) {
    const next = openFrom(nextIstDay(deliveryDay));
    if (next === null) return null;
    deliveryDay = next;
  }
  return { tripDay, deliveryDay, orderBefore: cutOffOf(tripDay) };
}

// --- What the routes take and answer ---------------------------------------------------------------

/** A change of one setting of an area; `null` takes its own value away, so the one above is in force. */
export const areaDeliveryChangeSchema = discriminatedUnion(
  'setting',
  [
    strictObject({ setting: literal('fee'), value: deliveryFeeSchema.nullable() }),
    strictObject({ setting: literal('times'), value: deliveryTimesSchema.nullable() }),
    strictObject({ setting: literal('deliveryDays'), value: deliveryDaysSchema.nullable() }),
    strictObject({ setting: literal('closedDays'), value: closedDaysSchema.nullable() }),
    strictObject({ setting: literal('payOnDelivery'), value: payOnDeliverySchema.nullable() }),
    strictObject({ setting: literal('holidays'), value: holidaysSchema }),
  ],
  'A change is { setting, value }, setting one of the delivery settings.',
);
export type DeliveryChange = output<typeof areaDeliveryChangeSchema>;

/** A change of one of India's settings: nothing is above India, so each always has a value. */
export const indiaDeliveryChangeSchema = discriminatedUnion(
  'setting',
  [
    strictObject({ setting: literal('fee'), value: deliveryFeeSchema }),
    strictObject({ setting: literal('times'), value: deliveryTimesSchema }),
    strictObject({ setting: literal('deliveryDays'), value: deliveryDaysSchema }),
    strictObject({ setting: literal('closedDays'), value: closedDaysSchema }),
    strictObject({ setting: literal('payOnDelivery'), value: payOnDeliverySchema }),
    strictObject({ setting: literal('holidays'), value: holidaysSchema }),
  ],
  'A change is { setting, value }, setting one of the delivery settings.',
);

/** A place that has settings: India, with no code, or a state, a district or a sub-district. */
export const deliveryAreaSchema = strictObject(
  {
    level: enumOf(DELIVERY_LEVELS, 'level is india, state, district or subDistrict.'),
    code: int('code is an LGD code, a whole number.')
      .min(1, 'code is an LGD code of 1 or more.')
      .nullable(),
    name: string('name is text.'),
  },
  'An area is { level, code, name }.',
);
export type DeliveryArea = output<typeof deliveryAreaSchema>;

/** A setting in force: its value, the area it is set at, and what would be in force without the asked area's own. */
const inForce = <V extends ZodType>(value: V) =>
  strictObject(
    {
      value,
      from: deliveryAreaSchema,
      /** The value above, which "Use the value above" goes back to; `null` for India alone. */
      above: strictObject(
        { value, from: deliveryAreaSchema },
        'above is { value, from }.',
      ).nullable(),
    },
    'A setting is { value, from, above }.',
  );

/** How often an area's own settings changed: a change says which of them it was made from. */
export const deliveryVersionSchema = int('version is a whole number.').min(
  0,
  'version is 0 or more.',
);

const isoTime = (key: string) => iso.datetime(`${key} is an ISO date and time in UTC.`);

/** The promise as an answer gives it: the day, and until when an order gets it. */
const promiseSchema = strictObject(
  { deliveryDay: iso.date('deliveryDay is a day.'), orderBefore: isoTime('orderBefore') },
  'A promise is { deliveryDay, orderBefore }.',
);

/** The most areas below that the page names; the rest are only counted. */
export const DELIVERY_BELOW_SHOWN = 50;

/** An area's delivery settings, each with where it is from (D-538 rule 2). */
export const deliverySettingsSchema = strictObject(
  {
    area: deliveryAreaSchema,
    /** The areas above it, India first; none for India. */
    above: array(deliveryAreaSchema, 'above is a list.'),
    fee: inForce(deliveryFeeSchema),
    times: inForce(deliveryTimesSchema),
    deliveryDays: inForce(deliveryDaysSchema),
    closedDays: inForce(closedDaysSchema),
    payOnDelivery: inForce(payOnDeliverySchema),
    /** Every holiday in force, its own and those above, by date; `from` says whose. */
    holidays: array(
      strictObject(
        { ...holidayFields, from: deliveryAreaSchema },
        'A holiday in force is { name, date, yearly, from }.',
      ),
      'holidays is a list.',
    ),
    /** What an order placed now is promised here; `null` with no working day in sight. */
    promise: promiseSchema.nullable(),
    /** 0 with no change yet; a change of an older version than the area's is refused. */
    version: deliveryVersionSchema,
    /** The last change of the area's own settings; `null` with none yet. */
    changedAt: isoTime('changedAt').nullable(),
    changedBy: string('changedBy is an account id.').nullable(),
    /** The areas inside it that have settings of their own: a change here does not reach those. */
    below: strictObject(
      {
        total: int('total is a whole number.').min(0, 'total is 0 or more.'),
        items: array(
          strictObject(
            {
              area: deliveryAreaSchema,
              settings: array(
                enumOf(DELIVERY_SETTINGS, 'settings[] is a delivery setting.'),
                'settings is a list.',
              ),
            },
            'An area below is { area, settings }.',
          ),
          'items is a list.',
        ).max(DELIVERY_BELOW_SHOWN, `items has at most ${String(DELIVERY_BELOW_SHOWN)} areas.`),
      },
      'below is { total, items }.',
    ),
  },
  'The delivery settings are the area, each setting in force, the promise and the areas below.',
);
export type DeliverySettings = output<typeof deliverySettingsSchema>;

/**
 * What the public check tells of delivery where a pincode is served (D-538 rule 6): the promise,
 * the fee, and whether one can pay on delivery; never up to what amount.
 */
export const publicDeliverySchema = strictObject(
  {
    promise: promiseSchema.nullable(),
    fee: deliveryFeeSchema,
    payOnDelivery: boolean('payOnDelivery is true or false.'),
  },
  'Delivery is { promise, fee, payOnDelivery }.',
);
export type PublicDelivery = output<typeof publicDeliverySchema>;
