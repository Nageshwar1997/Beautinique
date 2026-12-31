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
    const push = NOTICE_KINDS['areaOpened@1'].push?.(DAY);
    expect(push).toMatchObject({ urgency: 'normal', payload: { tag: 'areaOpened' } });
    expect(JSON.stringify(push?.payload)).not.toMatch(/\d/);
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

describe("a seller's own news (D-553 rules 8 and 10)", () => {
  const day = '2026-12-03';
  const ANSWERS = [
    [
      'sellerApproved@1',
      { day, by: 'answer' },
      'Your application is approved',
      'Your business and your brand are on Beautinique now. Home shows your store.',
    ],
    [
      'sellerApproved@1',
      { day, by: 'appeal' },
      'Your appeal was accepted, and your application is approved',
      'Your business and your brand are on Beautinique now. Home shows your store.',
    ],
    [
      'sellerSentBack@1',
      { day, sections: 'gst' },
      'Your application needs a change',
      'To put right: GST. The app says what is wrong with each. Then send it again.',
    ],
    [
      'sellerSentBack@1',
      // In the order of the form, whatever the answer's.
      { day, sections: 'contacts,business,brand' },
      'Your application needs a change',
      'To put right: Business, Brand and Contacts for customers. The app says what is wrong with each. Then send it again.',
    ],
    [
      'sellerAppealKept@1',
      { day },
      'Your appeal was read, and the answer stays',
      'Home says why. Put the application right, then send it again.',
    ],
    [
      'storeStateAnswered@1',
      { day, state: 'Kerala', answer: 'approved' },
      'Kerala is on your store',
      'Your GSTIN of Kerala is approved.',
    ],
    [
      'storeStateAnswered@1',
      { day, state: 'Kerala', answer: 'sentBack' },
      'Your GSTIN of Kerala needs a change',
      'Home says what is wrong. Put it right, then send it again.',
    ],
  ] as const;

  test.each(ANSWERS)(
    '%s of %j: the same words in the app and by email',
    (id, params, title, body) => {
      const item = INBOX_TEMPLATES.get(id);
      expect(item?.params?.safeParse(params).success).toBe(true);
      expect(item?.render({ params })).toEqual({ title, body });

      // By email alone, with nothing asked of a browser; on the line of all the others.
      const kind = NOTICE_KINDS[id];
      expect(kind).toEqual({ app: 'seller', email: { line: 'other', template: id } });
      const queued = QUEUED_TEMPLATES.get(id);
      expect(queued?.maxAgeDays).toBe(14);
      expect(queued?.params.safeParse(params).success).toBe(true);
      const email = queued?.template.render(params as never);
      expect(email?.subject).toBe(title);
      for (const part of [email?.text, email?.html]) {
        expect(part).toContain(`${title}.`);
        expect(part).toContain(body);
        expect(part).toContain('This is the answer of 3 December 2026.');
        expect(part).toContain('Open the Beautinique Seller app to see all of it.');
      }
    },
  );

  test('a state that can be added is news in the app alone, and has no last day', () => {
    const item = INBOX_TEMPLATES.get('storeStateOpened@1');
    expect(item?.params?.safeParse({ state: 'Kerala' }).success).toBe(true);
    expect(item?.render({ params: { state: 'Kerala' } })).toEqual({
      title: 'You can sell from Kerala now',
      body: 'A warehouse opened there. To add Kerala to your store, send your GSTIN of it from Home. There is no last day for it.',
    });
    expect(Object.keys(NOTICE_KINDS)).not.toContain('storeStateOpened@1');
    expect(QUEUED_TEMPLATES.has('storeStateOpened@1')).toBe(false);
  });

  test.each([
    ['catalogManager', 'Catalog Manager'],
    ['dispatchInventory', 'Dispatch & Inventory'],
    ['sellerFinance', 'Finance'],
    ['complianceQuality', 'Compliance & Quality'],
    ['sellerGrievanceOfficer', 'Grievance Officer'],
  ])(
    'D-554 rule 8: a role %s that ends soon is news in the app alone, by its name',
    (role, name) => {
      const item = INBOX_TEMPLATES.get('storeRoleEnding@1');
      const params = { role, lastDay: '2027-01-25' };
      expect(item?.params?.safeParse(params).success).toBe(true);
      expect(item?.render({ params })).toEqual({
        title: `A role of your store ends soon: ${name}`,
        body: 'Its last day is 25 January 2027. Staff shows whose it is. To keep it, choose a later last day there.',
      });
      expect(Object.keys(NOTICE_KINDS)).not.toContain('storeRoleEnding@1');
      expect(QUEUED_TEMPLATES.has('storeRoleEnding@1')).toBe(false);
    },
  );

  test('D-554 rule 8: it names no person, and only a role of a store', () => {
    const item = INBOX_TEMPLATES.get('storeRoleEnding@1');
    for (const wrong of [
      { role: 'catalogManager' },
      { role: 'accountOwner', lastDay: '2027-01-25' },
      { role: 'catalogManager', lastDay: 'soon' },
      { role: 'catalogManager', lastDay: '2027-01-25', name: 'Asha' },
    ]) {
      expect(item?.params?.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });

  test('its values are the answer alone: no note of the reviewer, and nobody', () => {
    const wrong: [string, object][] = [
      ['sellerApproved@1', { day }],
      ['sellerApproved@1', { day, by: 'someone' }],
      ['sellerApproved@1', { day: 'today', by: 'answer' }],
      ['sellerSentBack@1', { day, sections: '' }],
      ['sellerSentBack@1', { day, sections: 'brand,person' }],
      ['sellerSentBack@1', { day, sections: 'brand', note: 'It ended in May.' }],
      ['sellerAppealKept@1', { day, note: 'It ended in May.' }],
      ['storeStateAnswered@1', { day, state: '', answer: 'approved' }],
      ['storeStateAnswered@1', { day, state: 'x'.repeat(81), answer: 'approved' }],
      ['storeStateAnswered@1', { day, state: 'Kerala', answer: 'no' }],
    ];
    for (const [id, params] of wrong) {
      expect(INBOX_TEMPLATES.get(id)?.params?.safeParse(params).success, id).toBe(false);
      expect(QUEUED_TEMPLATES.get(id)?.params.safeParse(params).success, id).toBe(false);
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
