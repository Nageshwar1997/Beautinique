import { describe, expect, test } from 'vitest';

import { forgetPushSchema } from '../src/facade.ts';
import { INBOX_TEMPLATES } from '../src/inbox/templates.ts';
import { isNoticeTime, noticeTtlSeconds } from '../src/notices/hours.ts';
import { NOTICE_KINDS } from '../src/notices/notices.ts';
import {
  personPush,
  PUSH_BODY_MAX,
  PUSH_PAYLOAD_MAX_BYTES,
  PUSH_TITLE_MAX,
} from '../src/push/template.ts';
import { QUEUED_TEMPLATES } from '../src/templates/alert.ts';
import { AREA_OPENED_WHY, areaOpenedEmailTemplate } from '../src/templates/area-opened.ts';

// 11:30 IST.
const DAY = new Date('2026-12-03T06:00:00.000Z');
const ist = (time: string) => new Date(`2026-12-03T${time}+05:30`);

describe("the push of a person's own news (D-195, SR-074, AC-NOTIFY-6)", () => {
  const how = { ttlSeconds: 3_600, urgency: 'normal' } as const;
  const text = { title: 'Beautinique', body: 'Order BQ-1001 is on its way.', tag: 'order' };

  test('an order number and a status pass, and the payload is the words and the tag only', () => {
    expect(personPush(text, how)).toEqual({ payload: text, ...how });
  });

  test.each([
    ['no title', { title: '' }, /title of 1 to 60/],
    ['a long title', { title: 'x'.repeat(PUSH_TITLE_MAX + 1) }, /title of 1 to 60/],
    ['no body', { body: '' }, /body of 1 to 120/],
    ['a long body', { body: 'x'.repeat(PUSH_BODY_MAX + 1) }, /body of 1 to 120/],
    ['a line break', { body: 'One\nTwo' }, /line break/],
    ['a link', { body: 'Open https://example.com' }, /link/],
    ['a host', { title: 'www.example.com' }, /link/],
    ['an amount in rupees', { body: 'You paid ₹499' }, /amount/],
    ['an amount in Rs', { body: 'You paid Rs 499' }, /amount/],
    ['an amount with paise', { body: 'You paid 499.00' }, /amount/],
  ])('%s is refused', (_, change, message) => {
    expect(() => personPush({ ...text, ...change }, how)).toThrow(message);
  });

  test('the whole payload has its own limit: letters of many bytes count as they are sent', () => {
    expect(() => personPush({ ...text, body: '😀'.repeat(60), tag: 't'.repeat(250) }, how)).toThrow(
      `more than ${String(PUSH_PAYLOAD_MAX_BYTES)} bytes`,
    );
  });

  test('the longest title and body pass', () => {
    const longest = {
      title: 'x'.repeat(PUSH_TITLE_MAX),
      body: 'y'.repeat(PUSH_BODY_MAX),
      tag: 't',
    };
    expect(personPush(longest, how).payload).toEqual(longest);
  });
});

describe('the hours of news that can wait (D-541 rule 3)', () => {
  test.each([
    ['08:59:59', false],
    ['09:00:00', true],
    ['20:59:59', true],
    ['21:00:00', false],
    ['00:00:00', false],
  ])('%s IST: %s', (time, open) => {
    expect(isNoticeTime(ist(time))).toBe(open);
  });

  test('a push for a phone that is off waits until 9:00 pm, and an hour at the least', () => {
    expect(noticeTtlSeconds(ist('09:00:00'))).toBe(12 * 3_600);
    expect(noticeTtlSeconds(ist('20:00:00'))).toBe(3_600);
    expect(noticeTtlSeconds(ist('20:45:00'))).toBe(3_600);
  });
});

describe('the news that a waited pincode is served (D-541 rule 3)', () => {
  test('the push says so without the pincode: it is read on a locked screen', () => {
    const push = NOTICE_KINDS['areaOpened@1'].push(DAY);
    expect(push).toMatchObject({ urgency: 'normal', payload: { tag: 'areaOpened' } });
    expect(JSON.stringify(push.payload)).not.toMatch(/\d/);
  });

  test('the inbox and the email give the pincode, why it came and that it is the only one', () => {
    const item = INBOX_TEMPLATES.get('areaOpened@1');
    expect(item?.params?.safeParse({ pincode: '411001' }).success).toBe(true);
    expect(item?.render({ params: { pincode: '411001' } })).toEqual({
      title: 'We now deliver to 411001',
      body: AREA_OPENED_WHY,
    });
    const email = areaOpenedEmailTemplate.render({ pincode: '411001' });
    expect(email.subject).toBe('We now deliver to 411001');
    for (const part of [email.text, email.html]) {
      expect(part).toContain('We now deliver to 411001.');
      expect(part).toContain(AREA_OPENED_WHY);
      expect(part).toContain('Open the Beautinique app to shop.');
    }
  });

  test('the email goes on the other line, and its values are a pincode only', () => {
    const { email } = NOTICE_KINDS['areaOpened@1'];
    expect(email).toEqual({ line: 'other', template: 'areaOpened@1' });
    const queued = QUEUED_TEMPLATES.get(email.template);
    expect(queued?.params.safeParse({ pincode: '411001' }).success).toBe(true);
    for (const wrong of [
      {},
      { pincode: '41100' },
      { pincode: '011001' },
      { pincode: '411001', name: 'Asha' },
    ]) {
      expect(queued?.params.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });
});

describe("identity's call at a sign-out (SR-074)", () => {
  test('a session id and nothing else', () => {
    expect(forgetPushSchema.safeParse({ sessionId: 'a'.repeat(24) }).success).toBe(true);
    for (const wrong of [
      {},
      { sessionId: 'x' },
      { sessionId: 'a'.repeat(24), accountId: 'b'.repeat(24) },
    ]) {
      expect(forgetPushSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });
});
