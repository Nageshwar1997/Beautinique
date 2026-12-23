import { describe, expect, it } from 'vitest';

import { dayWords, feeLine, paymentLine, promiseLine } from '../src/delivery-words.ts';
import { NOON } from './utils/answers.ts';

// `formatTime` puts a narrow space before am and pm.
const plain = (line: { title: string; detail: string }) => ({
  title: line.title,
  detail: line.detail.replace(/\s/g, ' '),
});

describe('the words of a delivery (D-538 rule 6)', () => {
  it('says today, tomorrow, then the weekday, by the day in India', () => {
    expect(dayWords('2026-12-23', NOON)).toBe('today, 23 Dec');
    expect(dayWords('2026-12-24', NOON)).toBe('tomorrow, 24 Dec');
    expect(dayWords('2026-12-26', NOON)).toBe('Sat, 26 Dec');
    // 19:00 UTC is already the next day in India.
    expect(dayWords('2026-12-24', new Date('2026-12-23T19:00:00.000Z'))).toBe('today, 24 Dec');
    expect(dayWords('2027-01-01', new Date('2026-12-31T06:30:00.000Z'))).toBe('tomorrow, 1 Jan');
  });

  it('AC-LOGISTICS-12: the day an order comes, and until when it must be placed', () => {
    const promise = { deliveryDay: '2026-12-26', orderBefore: '2026-12-23T08:30:00.000Z' };
    expect(plain(promiseLine(promise, NOON))).toEqual({
      title: 'Delivery by Sat, 26 Dec',
      detail: 'For an order placed before 2:00 pm today, 23 Dec',
    });
    expect(promiseLine(null, NOON).title).toBe('No delivery day right now');
  });

  it('AC-CUSTOMER-5: the fee, and from what amount delivery is free', () => {
    expect(feeLine({ amount: 4900, freeFrom: 49900 })).toEqual({
      title: '₹49 for delivery',
      detail: 'Free on orders of ₹499 or more',
    });
    expect(feeLine({ amount: 0, freeFrom: 49900 }).title).toBe('Free delivery');
    expect(feeLine({ amount: 4900, freeFrom: 0 }).title).toBe('Free delivery');
  });

  it('says if the door takes payment', () => {
    expect(paymentLine(true).title).toBe('Pay on delivery');
    expect(paymentLine(false).title).toBe('Pay online');
  });
});
