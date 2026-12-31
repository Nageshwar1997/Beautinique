import { APPS } from '@beautinique/shared-contracts';
import { describe, expect, test } from 'vitest';

import { ALERT_KIND_NAMES, ALERT_KINDS } from '../src/alerts/kinds.ts';
import { CODE_PURPOSES } from '../src/purposes.ts';
import { accountClosedEmailTemplate } from '../src/templates/account-closed.ts';
import { alertEmailTemplate, QUEUED_TEMPLATES } from '../src/templates/alert.ts';
import { codeTemplate, istTimeOf } from '../src/templates/code.ts';
import { INBOX_TEMPLATES } from '../src/inbox/templates.ts';
import { escapeHtml, html } from '../src/templates/html.ts';
import { securityEmailTemplate } from '../src/templates/security.ts';
import { staffShortEmailTemplate, staffShortParamsOf } from '../src/templates/staff-short.ts';
import { APP_NAMES, defineTemplate, layout } from '../src/templates/template.ts';
import { codeEmailOf } from './utils/fakes.ts';

// Text a mail app could turn into a link: a scheme, `www.`, an anchor, or a dotted host name.
const LINKISH = /:\/\/|www\.|<a[\s>]|href\s*=|\b[a-z0-9-]+\.(?:com|in|net|org|app|io|co)\b/i;

const every = APPS.flatMap((app) => CODE_PURPOSES.map((purpose) => ({ app, purpose })));

describe('the code email (SR-015, SR-012, D-419; AC-NOTIFY-5)', () => {
  test.each(every)(
    '$app, $purpose: the app name in the subject and the body, and no link',
    ({ app, purpose }) => {
      const code = purpose === 'invite' ? 'Qk3_xZ8-pL2mN7vR' : '482913';
      const email = codeTemplate.render(codeEmailOf({ app, purpose, code }));

      for (const part of [email.subject, email.text, email.html]) {
        expect(part).toContain(APP_NAMES[app]);
        expect(part).not.toMatch(LINKISH);
      }
      expect(email.text).toContain(code);
      expect(email.html).toContain(code);
      expect(email.subject).not.toContain(code);
      expect(email.subject).not.toMatch(/[\r\n]/);
    },
  );

  test('it says when and from which browser it was asked for, how long it works, and not to share it', () => {
    const email = codeTemplate.render(codeEmailOf({ validMinutes: 10 }));
    expect(istTimeOf(new Date('2026-12-02T16:45:00.000Z'))).toMatch(
      /^2 Dec 2026, 10:15\s?pm IST$/i,
    );
    expect(email.text).toContain('Asked for on 2 Dec 2026');
    expect(email.text).toContain('from Chrome on Windows');
    expect(email.text).toContain('It works once, for 10 minutes.');
    expect(email.text).toContain('Do not share this code with anyone.');
    expect(email.text).toContain('open the app');
    expect(codeTemplate.render(codeEmailOf({ validMinutes: 1 })).text).toContain('for 1 minute.');
  });

  test('D-554 rule 7: a sign-in code nobody asked for means the password is known, and says what to do', () => {
    const { text, html: page } = codeTemplate.render(
      codeEmailOf({ app: 'seller', purpose: 'signIn' }),
    );
    for (const part of [text, page]) {
      expect(part).toContain('someone has your password');
      expect(part).toContain('“Forgot password?”');
      expect(part).not.toContain('nothing changes');
    }
    // Any other code was asked for without a password: there is nothing to do.
    const reset = codeTemplate.render(codeEmailOf({ app: 'seller', purpose: 'passwordReset' }));
    expect(reset.text).toContain('you can leave this email; nothing changes.');
  });

  test('SR-025: an invite says where its code is typed, for how long, and names no browser', () => {
    const invited = codeEmailOf({
      app: 'admin',
      purpose: 'invite',
      code: 'Qk3_xZ8-pL2mN7vR',
      validMinutes: 72 * 60,
    });
    delete invited.browser;
    const email = codeTemplate.render(invited);
    expect(email.subject).toBe(`Your invite code for ${APP_NAMES.admin}`);
    for (const part of [email.text, email.html]) {
      expect(part).toContain('It works once, for 72 hours.');
      expect(part).toContain('You were invited on 2 Dec 2026');
      expect(part).toContain('choose “Set up your account” and paste the code');
      expect(part).toContain('If you did not expect an invite');
      expect(part).not.toContain('Asked for');
      expect(part).not.toContain('browser');
      expect(part).not.toMatch(LINKISH);
    }
    // A long code wraps on a phone; a 6 digit one is large.
    expect(email.html).toContain('font-size:15px;word-break:break-all;');
    expect(codeTemplate.render(codeEmailOf()).html).toContain('font-size:28px');
  });

  test('a life of whole hours is said in hours, and an hour or less in minutes', () => {
    const lasts = (validMinutes: number) => codeTemplate.render(codeEmailOf({ validMinutes })).text;
    expect(lasts(120)).toContain('for 2 hours.');
    expect(lasts(90)).toContain('for 90 minutes.');
    expect(lasts(60)).toContain('for 60 minutes.');
  });

  test('its id names the template and its version, for the email record', () => {
    expect(codeTemplate.id).toBe('code@1');
  });
});

describe('the HTML of every email is escaped (SR-073)', () => {
  test('a value with <script> comes out as text, and the template’s own markup stays', () => {
    const name = '<script>alert("x")</script> & \'co\'';
    const piece = html`<p>${name}</p>`;
    expect(piece.text).toBe(
      '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;co&#39;</p>',
    );
    expect(html`<div>${piece}${[piece, piece]}${7}</div>`.text).toBe(
      `<div>${piece.text}${piece.text}${piece.text}7</div>`,
    );
    expect(escapeHtml('a&b')).toBe('a&amp;b');
  });

  test('the frame carries the app name and says to open the app', () => {
    const page = layout('finance', html`<p>Body</p>`);
    expect(page).toContain('Beautinique Finance');
    expect(page).toContain('open the app');
    expect(page).toContain('<p>Body</p>');
  });
});

describe('a template that breaks a rule fails when it is made', () => {
  const broken = (subject: string, text = 'Body') =>
    defineTemplate<undefined>({
      name: 'broken',
      version: 1,
      render: () => ({ subject, text, html: '<p>Body</p>' }),
    });

  test('SR-073: a line break in the subject (a header joined by CRLF) throws', () => {
    expect(() => broken('Hi\r\nBcc: someone@example.com').render(undefined)).toThrow(/line break/);
    expect(() => broken('Hi\nthere').render(undefined)).toThrow(/line break/);
  });

  test('D-419: a link in any part throws', () => {
    expect(() => broken('Hi', 'Open https://example.com').render(undefined)).toThrow(/link/);
    expect(() => broken('Go to www.example.com').render(undefined)).toThrow(/link/);
    expect(() =>
      defineTemplate<undefined>({
        name: 'anchor',
        version: 2,
        render: () => ({ subject: 'Hi', text: 'Hi', html: '<a href="/x">x</a>' }),
      }).render(undefined),
    ).toThrow(/anchor@2 has a link/);
  });
});

describe("the owner's grave alert email (SR-078, D-483)", () => {
  test.each(ALERT_KIND_NAMES)(
    '%s: the severity, the fixed title, the IST time and "open the app"; no link and no detail',
    (kind) => {
      const email = alertEmailTemplate.render({
        kind,
        severity: 1,
        raisedAt: '2026-12-03T16:45:00.000Z',
      });
      expect(email.subject).toBe('Severity 1 alert in Beautinique Master');
      for (const part of [email.subject, email.text, email.html]) {
        expect(part).not.toMatch(LINKISH);
      }
      expect(email.text).toContain(ALERT_KINDS[kind].title);
      expect(email.html).toContain(escapeHtml(ALERT_KINDS[kind].title));
      for (const part of [email.text, email.html]) {
        expect(part).toContain('Open the Beautinique Master app');
      }
      expect(email.text).toContain(istTimeOf(new Date('2026-12-03T16:45:00.000Z')));
    },
  );

  test('its values are the kind, severity 1 and a time only: anything else is refused', () => {
    const queued = QUEUED_TEMPLATES.get('alert@1');
    expect(queued).toBeDefined();
    const params = {
      kind: 'notify.alertPush.lost',
      severity: 1,
      raisedAt: '2026-12-03T16:45:00.000Z',
    };
    expect(queued?.params.safeParse(params).success).toBe(true);
    expect(queued?.params.safeParse({ ...params, severity: 2 }).success).toBe(false);
    expect(queued?.params.safeParse({ ...params, ip: '10.0.0.1' }).success).toBe(false);
  });
});

describe('the account’s security email (SR-028, D-489 rule 6)', () => {
  const at = '2026-12-04T05:15:00.000Z';

  test.each(APPS)('%s: what happened, where, when and what to do; no link, no IP', (app) => {
    const email = securityEmailTemplate.render({
      kind: 'sessionReused',
      app,
      at,
      browser: 'Chrome on Windows',
    });
    expect(email.subject).toBe('We signed you out to keep your account safe');
    for (const part of [email.subject, email.text, email.html]) expect(part).not.toMatch(LINKISH);
    for (const part of [email.text, email.html]) {
      expect(part).toContain(APP_NAMES[app]);
      expect(part).toContain('Chrome on Windows');
      expect(part).toContain(istTimeOf(new Date(at)));
      expect(part).toContain('reset your password');
    }
  });

  test.each([
    ['authenticatorAdded', 'An authenticator app was set up for your account', 'tell the owner'],
    [
      'authenticatorReset',
      'The authenticator of your account was reset',
      'setup code the owner gives you',
    ],
    ['recoveryCodesRenewed', 'Your account has new recovery codes', 'tell the owner'],
    ['recoveryCodeUsed', 'A recovery code of your account was used', 'tell the owner'],
    ['passwordReset', 'The password of your account was changed', 'tell the owner'],
  ] as const)('%s: its own subject and what to do (D-491)', (kind, subject, act) => {
    const email = securityEmailTemplate.render({
      kind,
      app: 'master',
      at,
      browser: 'Chrome on Windows',
    });
    expect(email.subject).toBe(subject);
    for (const part of [email.subject, email.text, email.html]) expect(part).not.toMatch(LINKISH);
    for (const part of [email.text, email.html]) {
      expect(part).toContain(act);
      expect(part).not.toContain('reset your password');
    }
  });

  test.each([
    ['authenticatorAdded', 'If this was not you, tell Beautinique at once.'],
    ['authenticatorReset', 'Set up a new one with the setup token Beautinique gives you.'],
    ['passwordReset', 'If this was not you, tell Beautinique at once.'],
  ] as const)('%s in Seller: Beautinique helps, no owner (D-551)', (kind, act) => {
    const email = securityEmailTemplate.render({
      kind,
      app: 'seller',
      at,
      browser: 'Chrome on Android',
    });
    for (const part of [email.text, email.html]) {
      expect(part).toContain(act);
      expect(part).not.toMatch(/owner/i);
      expect(part).not.toMatch(LINKISH);
    }
  });

  test('accountExists: a sign-up with an email that has an account says so, and what to do (D-551 rule 2)', () => {
    const email = securityEmailTemplate.render({
      kind: 'accountExists',
      app: 'seller',
      at,
      browser: 'Chrome on Android',
    });
    expect(email.subject).toBe('You already have a Seller account');
    for (const part of [email.subject, email.text, email.html]) expect(part).not.toMatch(LINKISH);
    for (const part of [email.text, email.html]) {
      expect(part).toContain('nothing was made or changed');
      expect(part).toContain('sign in with your password');
      expect(part).toContain('If it was not you, there is nothing to do.');
      expect(part).toContain('Chrome on Android');
      expect(part).not.toMatch(/\b\d{6}\b/);
    }
  });

  test('it is queued on its own template; its values are the kind, app, time and browser only', () => {
    const queued = QUEUED_TEMPLATES.get('security@1');
    expect(queued?.template).toBe(securityEmailTemplate);
    const params = { kind: 'sessionReused', app: 'master', at, browser: 'Safari on iOS' };
    expect(queued?.params.safeParse(params).success).toBe(true);
    for (const wrong of [
      { ...params, kind: 'other' },
      { ...params, app: 'partner' },
      { ...params, at: '4 Dec 2026' },
      { ...params, browser: 'evil.example.com' },
      { ...params, ip: '10.0.0.1' },
      { ...params, place: 'Haveli' },
      { ...params, browser: undefined },
      { ...params, kind: 'roleEnding' },
    ])
      expect(queued?.params.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    expect(
      queued?.params.safeParse({ kind: 'roleEnding', app: 'admin', at, place: 'Haveli' }).success,
    ).toBe(true);
  });

  test('D-545 rule 4: a role that ends says its place and its last day in IST, and no browser', () => {
    // The role ends at the midnight after its last day: 25 Jan 2027, in IST.
    const end = '2027-01-25T18:30:00.000Z';
    const email = securityEmailTemplate.render({
      kind: 'roleEnding',
      app: 'admin',
      at: end,
      place: 'Haveli, Pune, Maharashtra',
    });
    expect(email.subject).toBe('Your role ends soon');
    for (const part of [email.text, email.html]) {
      expect(part).toContain('for Haveli, Pune, Maharashtra: its last day is 25 Jan 2027.');
      expect(part).toContain('give it for longer');
      expect(part).not.toContain('browser');
      expect(part).not.toMatch(LINKISH);
    }
    const unnamed = securityEmailTemplate.render({ kind: 'roleEnding', app: 'admin', at: end });
    expect(unnamed.text).toContain('app: its last day is 25 Jan 2027.');
  });
});

describe('a closed account (D-554 rules 9, 12 and 13)', () => {
  const at = '2026-12-31T06:00:00.000Z';
  const queued = QUEUED_TEMPLATES.get('accountClosed@1');

  test.each([
    ['asked', 'closed, as we were asked to do', 'If you did not ask for this, tell Beautinique'],
    ['storeClosed', 'The store you worked for was closed', 'you can make a new account'],
    ['roleEnded', 'ended 30 days ago', 'you can make a new account'],
  ] as const)('%s: why, what became of its data, and what to do', (why, line, act) => {
    const email = accountClosedEmailTemplate.render({ app: 'seller', why, at });
    expect(email.subject).toBe('Your Beautinique Seller account is closed');
    for (const part of [email.text, email.html]) {
      expect(part).toContain(line);
      expect(part).toContain('In Beautinique Seller, on 31 Dec 2026, 11:30 am');
      expect(part).toContain('You can no longer sign in');
      expect(part).toContain('The law asks us to keep some records for a time');
      expect(part).toContain(act);
      // There is no account to open the app with.
      expect(part).not.toContain('open the app');
      expect(part).not.toMatch(LINKISH);
    }
  });

  test('its queued values are the app, why and when only, and it goes while identity knows the address', () => {
    const params = { app: 'seller', why: 'asked', at };
    expect(queued?.template).toBe(accountClosedEmailTemplate);
    expect(queued?.params.safeParse(params).success).toBe(true);
    for (const wrong of [
      { ...params, app: 'partner' },
      { ...params, why: 'other' },
      { ...params, at: '31 Dec 2026' },
      { ...params, email: 'a@example.com' },
    ])
      expect(queued?.params.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    expect(queued?.maxAgeDays).toBe(6);
  });
});

describe('places short of staff (D-022, D-549, D-419)', () => {
  const render = (app: 'admin' | 'super-admin', names: string[]) =>
    staffShortEmailTemplate.render(staffShortParamsOf(app, names));

  test('one place is in the subject; several are a count, each named in the email', () => {
    const one = render('admin', ['Haveli hub']);
    expect(one.subject).toBe('Haveli hub is short of staff');
    expect(one.text).toContain('It stays on. Add the staff, or turn it off.');
    const two = render('super-admin', ['Haveli hub', 'Mulshi hub']);
    expect(two.subject).toBe('2 places are short of staff');
    for (const part of [two.text, two.html]) {
      expect(part).toContain('Haveli hub');
      expect(part).toContain('Mulshi hub');
      expect(part).toContain(APP_NAMES['super-admin']);
      expect(part).not.toMatch(LINKISH);
      expect(part).not.toContain('more.');
    }
  });

  test('it names 20 places at the most, and counts the rest', () => {
    const names = Array.from({ length: 23 }, (_, at) => `Hub ${String(at + 1)}`);
    const email = render('super-admin', names);
    expect(email.subject).toBe('23 places are short of staff');
    for (const part of [email.text, email.html]) {
      expect(part).toContain('Hub 20');
      expect(part).not.toContain('Hub 21');
      expect(part).toContain('And 3 more.');
    }
  });

  test('SR-073, D-419: a name with a line break, markup or a link in it breaks no email', () => {
    const email = render('admin', ['Haveli\r\nBcc: x <a href="https://www.example">hub</a>']);
    expect(email.subject).not.toMatch(/[\r\n]/);
    for (const part of [email.subject, email.text, email.html]) expect(part).not.toMatch(LINKISH);
    expect(render('admin', ['www.']).subject).toBe('A place is short of staff');
  });

  test('its queued values are the app, the names and a count only', () => {
    const params = QUEUED_TEMPLATES.get('staffShort@1')?.params;
    const given = staffShortParamsOf('admin', ['Haveli hub']);
    expect(params?.safeParse(given).success).toBe(true);
    expect(params?.safeParse({ ...given, app: 'master' }).success).toBe(false);
    expect(params?.safeParse({ ...given, email: 'a@example.com' }).success).toBe(false);
  });

  test('its row in the inbox says each role with how many it has of how many, in the order of the list', () => {
    const template = INBOX_TEMPLATES.get('staffShort@1');
    const params = {
      deliveryPartner: '1/2',
      hubManager: '0/1',
      site: 'hub',
      name: 'Haveli hub',
    };
    expect(template?.params?.safeParse(params).success).toBe(true);
    expect(template?.params?.safeParse({ ...params, admin: '0/1' }).success).toBe(false);
    expect(template?.params?.safeParse({ ...params, hubManager: 'none' }).success).toBe(false);
    expect(template?.render({ params }).body).toMatch(
      /^Hub Manager 0\/1, Delivery Partner 1\/2\. /,
    );
  });
});
