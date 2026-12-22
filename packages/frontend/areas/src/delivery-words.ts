import { formatDate, formatTime, istDayStart } from '@beautinique/shared-clock';
import {
  PROMISE_DAYS_MAX,
  type DeliveryArea,
  type DeliveryFee,
  type DeliverySetting,
  type DeliverySettings,
  type DeliveryTimes,
  type Holiday,
  type PayOnDelivery,
  type Weekday,
} from '@beautinique/shared-contracts';
import { formatMoney, paise } from '@beautinique/shared-money';

// The delivery settings of an area in words (D-538): the same words on the card that shows them, in
// the dialog that changes them and in the note after a change.

/** The settings with one value in force; the holidays of every level add up instead. */
export type SingleSetting = Exclude<DeliverySetting, 'holidays'>;
export type SettingValue<S extends SingleSetting> = DeliverySettings[S]['value'];

export const SINGLE_SETTINGS = [
  'fee',
  'times',
  'deliveryDays',
  'closedDays',
  'payOnDelivery',
] as const satisfies readonly SingleSetting[];

/** Each setting's name and what it does. */
export const SETTING_TEXT: Readonly<Record<DeliverySetting, { label: string; about: string }>> =
  Object.freeze({
    fee: {
      label: 'Delivery fee',
      about: 'What an order pays for its delivery, and from what amount it is free.',
    },
    times: {
      label: 'Cut-off and trip',
      about: "An order before the cut-off goes with that day's trip from the warehouse to the hub.",
    },
    deliveryDays: {
      label: 'Days to deliver',
      about: 'How many working days after its trip an order arrives.',
    },
    closedDays: {
      label: 'Closed days',
      about: 'The days of every week with no trip and no delivery.',
    },
    payOnDelivery: {
      label: 'Pay on delivery',
      about: 'Paying by UPI at the door, and up to what amount.',
    },
    holidays: {
      label: 'Holidays',
      about: 'The days with no trip and no delivery. Those of every level above count here too.',
    },
  });

export const LEVEL_LABELS = Object.freeze({
  india: 'Country',
  state: 'State',
  district: 'District',
  subDistrict: 'Sub-district',
} as const satisfies Record<DeliveryArea['level'], string>);

/** "₹499". */
export const moneyWords = (amount: number) => formatMoney(paise(amount));

/** A time of the day for people: "14:00" is "2:00 pm". */
export const clockWords = (time: string) => formatTime(new Date(`2026-01-01T${time}:00.000+05:30`));

/** A day for people: "2026-12-23" is "23 Dec 2026". */
export const dayWords = (day: string) => formatDate(istDayStart(day));

/** A holiday's day: "15 Aug, every year", or with its year for one that comes once. */
export const holidayDayWords = ({ date, yearly }: Pick<Holiday, 'date' | 'yearly'>) =>
  yearly ? `${dayWords(date).replace(/ \d{4}$/, '')}, every year` : dayWords(date);

/** "a", "a and b", "a, b and c". */
export const listOf = (words: readonly string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${String(words.at(-1))}`;

export const weekdayWords = (day: Weekday) => `${day.charAt(0).toUpperCase()}${day.slice(1)}`;

/** "The same day as its trip", "1 working day after its trip". */
export const daysWords = (days: number) =>
  days === 0
    ? 'The same day as its trip'
    : `${String(days)} working ${days === 1 ? 'day' : 'days'} after its trip`;

const WORDS: { readonly [S in SingleSetting]: (value: SettingValue<S>) => string } = {
  fee: ({ amount, freeFrom }: DeliveryFee) =>
    amount === 0 || freeFrom === 0
      ? 'Always free'
      : `${moneyWords(amount)}, free from ${moneyWords(freeFrom)}`,
  times: ({ cutOff, trip }: DeliveryTimes) =>
    `Order before ${clockWords(cutOff)}, trip at ${clockWords(trip)}`,
  deliveryDays: daysWords,
  closedDays: (days: readonly Weekday[]) =>
    days.length === 0 ? 'Open every day of the week' : listOf(days.map(weekdayWords)),
  payOnDelivery: ({ on, max, firstOrderMax }: PayOnDelivery) =>
    on
      ? `Up to ${moneyWords(max)}; a new customer's first order up to ${moneyWords(firstOrderMax)}`
      : 'Off',
};

/** A setting's value in words: "₹49, free from ₹499". */
export const settingWords = <S extends SingleSetting>(setting: S, value: SettingValue<S>): string =>
  WORDS[setting](value);

/** What is in force of a setting in words, or what would be without the area's own value. */
export function wordsNow<S extends SingleSetting>(
  settings: Pick<DeliverySettings, S>,
  setting: S,
): string {
  return settingWords(setting, settings[setting].value);
}
export function wordsAbove<S extends SingleSetting>(
  settings: Pick<DeliverySettings, S>,
  setting: S,
): string | null {
  const { above } = settings[setting];
  return above === null ? null : settingWords(setting, above.value as SettingValue<S>);
}

/** Whether two areas are the same place. */
export const isSameArea = (
  one: Pick<DeliveryArea, 'level' | 'code'>,
  two: Pick<DeliveryArea, 'level' | 'code'>,
) => one.level === two.level && one.code === two.code;

/** Until when an order gets which day: the promise of now, in a sentence (AC-LOGISTICS-12). */
export function promiseWords(promise: DeliverySettings['promise']): string {
  if (promise === null) {
    return `No working day comes in the next ${String(PROMISE_DAYS_MAX)} days, so no order gets a day.`;
  }
  const before = new Date(promise.orderBefore);
  return `An order placed before ${formatTime(before)} on ${formatDate(before)} arrives on ${dayWords(promise.deliveryDay)}.`;
}
