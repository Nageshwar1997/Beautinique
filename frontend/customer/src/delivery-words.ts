import { addIstDays, formatDate, formatTime, istDay, istDayStart } from '@beautinique/shared-clock';
import type { PublicDelivery } from '@beautinique/shared-contracts';
import { formatMoney, paise } from '@beautinique/shared-money';

// What delivery is at a pincode, in words (D-538 rule 6, DS-4.5): the day, the fee and paying at the
// door. All of it is the server's; nothing here adds or takes away.

/** A line of the answer: the fact, then what it depends on. */
export interface DeliveryLine {
  title: string;
  detail: string;
}

/** "today, 23 Dec", "tomorrow, 24 Dec", or "Sat, 26 Dec" after that. */
export function dayWords(day: string, now: Date): string {
  const date = formatDate(istDayStart(day)).replace(/ \d{4}$/, '');
  const today = istDay(now);
  if (day === today) return `today, ${date}`;
  if (day === addIstDays(today, 1)) return `tomorrow, ${date}`;
  return `${WEEKDAY.format(istDayStart(day))}, ${date}`;
}

const WEEKDAY = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' });

const money = (amount: number) => formatMoney(paise(amount));

/** By which day an order comes, and until when it must be placed (AC-LOGISTICS-12). */
export function promiseLine(promise: PublicDelivery['promise'], now: Date): DeliveryLine {
  if (promise === null) {
    return {
      title: 'No delivery day right now',
      detail: 'No working day here is near enough to name one.',
    };
  }
  const before = new Date(promise.orderBefore);
  return {
    title: `Delivery by ${dayWords(promise.deliveryDay, now)}`,
    detail: `For an order placed before ${formatTime(before)} ${dayWords(istDay(before), now)}`,
  };
}

/** What delivery costs, and from what amount it is free: both said before a cart (AC-CUSTOMER-5). */
export function feeLine({ amount, freeFrom }: PublicDelivery['fee']): DeliveryLine {
  if (amount === 0 || freeFrom === 0) return { title: 'Free delivery', detail: 'On every order' };
  return {
    title: `${money(amount)} for delivery`,
    detail: `Free on orders of ${money(freeFrom)} or more`,
  };
}

export function paymentLine(payOnDelivery: boolean): DeliveryLine {
  return payOnDelivery
    ? { title: 'Pay on delivery', detail: 'By UPI at your door, or online when you order' }
    : { title: 'Pay online', detail: 'Paying at the door is not open here' };
}
