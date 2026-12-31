import { describe, expect, it } from 'vitest';

import {
  accountErasedEvent,
  catalogRoutes,
  CLOSED_WHYS,
  DATA_NOTICE_VERSIONS,
  EMAIL_MAX,
  GRANT_DAYS_MAX,
  identityPermissions,
  identityRoutes,
  isStoreRole,
  LEGAL_HOLD_DAYS,
  legalHoldEnd,
  needsAuthenticator,
  RECOVERY_CODE_COUNT,
  SIGN_UP_APPS,
  STORE_ROLE_NAMES,
  STORE_ROLES,
  STORE_STAFF_KEPT_DAYS,
  storeContactsSchema,
  storeInviteSchema,
  storeMemberSchema,
  storeRoleEndingEvent,
  storeStaffSchema,
} from '../src/index.ts';

// A seller's own staff (D-554): the roles of a store, the routes of its owner, and the sign-in of an
// account that has no authenticator.

const messages = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

const ID = 'a'.repeat(24);
const AT = '2026-12-31T06:00:00.000Z';
const TICKET = 'c'.repeat(22);

describe('the roles of a store (D-554 rule 4)', () => {
  it('are five, each with its name, and the owner’s own is not one that is given', () => {
    expect(STORE_ROLE_NAMES).toEqual({
      catalogManager: 'Catalog Manager',
      dispatchInventory: 'Dispatch & Inventory',
      sellerFinance: 'Finance',
      complianceQuality: 'Compliance & Quality',
      sellerGrievanceOfficer: 'Grievance Officer',
    });
    expect(Object.keys(STORE_ROLE_NAMES)).toEqual([...STORE_ROLES]);
    expect(Object.isFrozen(STORE_ROLE_NAMES)).toBe(true);
    for (const role of STORE_ROLES) expect(isStoreRole(role), role).toBe(true);
    for (const other of ['accountOwner', 'seller', 'admin', ''])
      expect(isStoreRole(other), other).toBe(false);
  });

  it('D-184: the goods that leave and the money ask for an authenticator, the other three do not', () => {
    expect(STORE_ROLES.filter(needsAuthenticator)).toEqual(['dispatchInventory', 'sellerFinance']);
  });

  it('one that ended keeps its account for 30 days, and none is given for more than a year', () => {
    expect(STORE_STAFF_KEPT_DAYS).toBe(30);
    expect(GRANT_DAYS_MAX).toBe(365);
  });
});

describe('the owner’s routes (SR-024, SR-034, D-554)', () => {
  const { list, change, remove, giveAgain, invite, sendAgain, cancel } = identityRoutes.storeStaff;
  const role = 'catalogManager';
  const lastDay = '2027-06-30';

  it('are of the Seller app and of one’s own store: only the list needs no fresh code', () => {
    expect(list.permission).toBe(identityPermissions.storeStaffRead);
    for (const route of [change, remove, giveAgain, invite, sendAgain, cancel]) {
      expect(route.permission, route.id).toBe(identityPermissions.storeStaffManage);
      expect(route.stepUp, route.id).toBe(true);
    }
    for (const route of Object.values(identityRoutes.storeStaff)) {
      expect(route.apps, route.id).toEqual(['seller']);
      // No call says which store: the grant does.
      expect(route.path, route.id).not.toMatch(/:(?!accountId|inviteId)/u);
    }
    expect(messages(invite.body, { ...INVITED, sellerId: ID })).toBeDefined();
  });

  const INVITED = { name: 'Meena Iyer', email: 'meena@example.com', role, lastDay };

  it('an invite is a name, an email, a role of a store and its last day', () => {
    expect(messages(invite.body, INVITED)).toBeUndefined();
    expect(messages(invite.body, { ...INVITED, role: 'accountOwner' })).toEqual([
      'role is a role of a store.',
    ]);
    expect(messages(invite.body, { ...INVITED, lastDay: 'June' })).toHaveLength(1);
    expect(messages(invite.body, { ...INVITED, email: 'x' })).toBeDefined();
    expect(
      messages(invite.body, { ...INVITED, email: `${'x'.repeat(EMAIL_MAX)}@example.com` }),
    ).toBeDefined();
    expect(messages(invite.body, { ...INVITED, name: '' })).toBeDefined();
    expect(invite.errors).toEqual({
      IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
      IDENTITY_EMAIL_NOT_INVITABLE: 409,
      IDENTITY_INVITE_EXISTS: 409,
      IDENTITY_STORE_FULL: 409,
      IDENTITY_STORE_INVITES_USED_UP: 409,
      IDENTITY_SIGN_UPS_PAUSED: 503,
    });
    expect(sendAgain.errors).toEqual({
      IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
      IDENTITY_STORE_INVITES_USED_UP: 409,
      IDENTITY_SIGN_UPS_PAUSED: 503,
    });
  });

  it('a change names the last one that its form had; giving one again does not', () => {
    const body = { role, lastDay, seen: AT };
    expect(messages(change.body, body)).toBeUndefined();
    expect(messages(change.body, { role, lastDay })).toEqual([
      'seen is an ISO date and time in UTC.',
    ]);
    expect(messages(giveAgain.body, { role, lastDay })).toBeUndefined();
    expect(giveAgain.errors).toEqual({ IDENTITY_STORE_FULL: 409 });
    for (const route of [change, remove, giveAgain]) {
      expect(messages(route.params, { accountId: ID }), route.id).toBeUndefined();
      expect(messages(route.params, { accountId: 'x' }), route.id).toHaveLength(1);
    }
    for (const route of [sendAgain, cancel])
      expect(messages(route.params, { inviteId: 'x' }), route.id).toHaveLength(1);
    expect([remove.status, cancel.status, giveAgain.status, invite.status]).toEqual([
      204, 204, 201, 201,
    ]);
  });

  it('the list has the people with one role each, the invites without their code, and the limits', () => {
    const member = {
      accountId: ID,
      name: 'Meena Iyer',
      email: 'meena@example.com',
      role,
      since: AT,
      lastDay,
      endsSoon: false,
      authenticator: false,
      keptUntil: null,
      updatedAt: AT,
    };
    const waiting = {
      id: ID,
      name: 'Meena Iyer',
      email: 'meena@example.com',
      role,
      lastDay,
      sentAt: null,
      expiresAt: AT,
      expired: false,
    };
    const limits = { people: 10, invitesLeft: 0 };
    expect(list.response).toBe(storeStaffSchema);
    expect(messages(storeStaffSchema, { people: [member], invites: [waiting], limits })).toBe(
      undefined,
    );
    expect(messages(storeMemberSchema, { ...member, keptUntil: '2027-07-30' })).toBeUndefined();
    expect(messages(storeInviteSchema, { ...waiting, sentAt: AT })).toBeUndefined();
    for (const wrong of [
      { ...member, role: 'accountOwner' },
      { ...member, sellerId: ID },
      { ...member, accountId: 'x' },
      { ...member, lastDay: AT },
    ])
      expect(storeMemberSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    // SR-011: the code goes to the email alone.
    for (const wrong of [
      { ...waiting, code: 'x' },
      { ...waiting, token: 'x' },
      { ...waiting, id: 'x' },
    ])
      expect(storeInviteSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    for (const wrong of [
      { people: 0, invitesLeft: 0 },
      { people: 10, invitesLeft: -1 },
      { people: 1.5, invitesLeft: 0 },
    ])
      expect(
        storeStaffSchema.safeParse({ people: [], invites: [], limits: wrong }).success,
        JSON.stringify(wrong),
      ).toBe(false);
  });
});

describe('the invite of a store is accepted (D-554 rule 6)', () => {
  const { authenticator, finish } = identityRoutes.setup;
  const done = { token: 't'.repeat(43), password: 'p', app: 'seller' };
  const noticeVersion = DATA_NOTICE_VERSIONS.seller;

  it('the first step says that it is a store’s, and has no secret for a role that needs none', () => {
    const start = { email: 'a@b', secret: null, otpauthUri: null, store: { role: STORE_ROLES[0] } };
    expect(messages(authenticator.response, start)).toBeUndefined();
    expect(messages(authenticator.response, { ...start, store: null })).toBeUndefined();
    expect(authenticator.response.safeParse({ ...start, store: { role: 'x' } }).success).toBe(
      false,
    );
  });

  it('the last step takes the two consents, each only as a yes', () => {
    expect(noticeVersion).toBe('v1.0.2');
    expect(messages(finish.body, { ...done, adult: true, noticeVersion })).toBeUndefined();
    expect(messages(finish.body, { ...done, adult: false, noticeVersion })).toEqual([
      'adult is true: an account is for a person of 18 or older.',
    ]);
    expect(messages(finish.body, { ...done, adult: true, noticeVersion: 'v'.repeat(21) })).toEqual([
      'noticeVersion is 20 characters or less.',
    ]);
    // An account with no authenticator has no recovery codes.
    expect(messages(finish.response, { recoveryCodes: [] })).toBeUndefined();
  });
});

describe('the sign-in of an account with no authenticator (D-554 rules 2 and 7)', () => {
  const { email, sendCode, enroll } = identityRoutes.signIn;

  it('is public, in the app with a sign-up only', () => {
    for (const route of [email, sendCode, enroll]) {
      expect(route.permission, route.id).toBe('public');
      expect(route.apps, route.id).toEqual(SIGN_UP_APPS);
    }
    const ticket = { challengeId: TICKET, app: 'seller' };
    expect(messages(email.body, { ...ticket, emailCode: '012345' })).toBeUndefined();
    expect(messages(email.body, { ...ticket, emailCode: '01234' })).toHaveLength(1);
    expect(messages(email.body, { ...ticket, app: 'admin', emailCode: '012345' })).toHaveLength(1);
    expect(messages(sendCode.body, ticket)).toBeUndefined();
    expect(messages(enroll.body, { ...ticket, code: '012345' })).toBeUndefined();
    expect(messages(enroll.body, ticket)).toEqual(['code is required.']);
  });

  it('the code opens the session, or gives a new authenticator to set up first', () => {
    const made = { email: 'a@b', secret: 'S', otpauthUri: 'otpauth://x' };
    expect(messages(email.response, { authenticator: null })).toBeUndefined();
    expect(messages(email.response, { authenticator: made })).toBeUndefined();
    expect(email.response.safeParse({}).success).toBe(false);
    expect(messages(enroll.response, { recoveryCodes: ['ABCDE-FGHIJ'] })).toBeUndefined();
    const failed = {
      IDENTITY_SIGN_IN_FAILED: 401,
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_CHALLENGE_EXPIRED: 400,
      IDENTITY_NO_ROLE_HERE: 403,
    };
    expect(email.errors).toEqual(failed);
    expect(enroll.errors).toEqual(failed);
    expect(sendCode.errors).toEqual({ IDENTITY_CHALLENGE_EXPIRED: 400 });
  });

  it('an authenticator by choice asks for the password, then its first code', () => {
    const { start, add } = identityRoutes.authenticator;
    for (const route of [start, add]) {
      expect(route.permission, route.id).toBe(identityPermissions.authenticatorAdd);
      expect(route.apps, route.id).toEqual(['seller']);
    }
    expect(messages(start.body, { password: 'p' })).toBeUndefined();
    expect(messages(start.body, {})).toEqual(['password is required.']);
    const made = { challengeId: TICKET, email: 'a@b', secret: 'S', otpauthUri: 'otpauth://x' };
    expect(messages(start.response, made)).toBeUndefined();
    expect(messages(add.body, { challengeId: TICKET, code: '012345' })).toBeUndefined();
    expect(messages(add.body, { challengeId: TICKET })).toEqual(['code is required.']);
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => 'ABCDE-FGHIJ');
    expect(messages(add.response, { recoveryCodes: codes })).toBeUndefined();
    expect(start.errors).toEqual({ IDENTITY_AUTHENTICATOR_EXISTS: 409 });
    expect(add.errors).toEqual({
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_CHALLENGE_EXPIRED: 400,
      IDENTITY_AUTHENTICATOR_EXISTS: 409,
    });
  });
});

describe('the news that a role ends soon (D-554 rule 8)', () => {
  const data = { sellerId: ID, ownerId: ID, role: 'sellerFinance', lastDay: '2027-01-30' };
  const event = (of: unknown) => ({
    eventId: ID,
    type: 'identity.storeRole.ending',
    version: 1,
    occurredAt: AT,
    producer: 'identity',
    aggregate: { type: 'store_grant', id: ID, version: 1 },
    actor: { type: 'system', id: 'identity' },
    correlationId: 'r',
    causationId: 'r',
    data: of,
  });
  const { schema } = storeRoleEndingEvent;

  it('has the role and its last day, and never whose it is', () => {
    expect(storeRoleEndingEvent.type).toBe('identity.storeRole.ending');
    expect(messages(schema, event(data))).toBeUndefined();
    expect(messages(schema, event({ ...data, name: 'Meena' }))).toBeDefined();
    expect(
      messages(schema, event({ sellerId: 'x', ownerId: 'x', role: 'x', lastDay: 'x' })),
    ).toEqual([
      'sellerId is an id.',
      'ownerId is an id.',
      'role is a role of a store.',
      'lastDay is a day, YYYY-MM-DD.',
    ]);
    expect(messages(schema, event({ ...data, sellerId: 1, ownerId: null }))).toEqual([
      'sellerId is text.',
      'ownerId is text.',
    ]);
    expect(storeRoleEndingEvent.description).toBe(
      'A role that an Account Owner gave in their store ends within 30 days.',
    );
  });
});

describe('an account that is gone for good (D-554 rule 12)', () => {
  const event = (of: unknown) => ({
    eventId: ID,
    type: 'identity.account.erased',
    version: 1,
    occurredAt: AT,
    producer: 'identity',
    aggregate: { type: 'account', id: ID, version: 0 },
    actor: { type: 'system', id: 'laptop' },
    correlationId: 'r',
    causationId: 'r',
    data: of,
  });
  const { schema } = accountErasedEvent;
  const data = { accountId: ID, app: 'seller', why: 'asked' };

  it('has its id, its app and why, and never the email or the name', () => {
    expect(accountErasedEvent.type).toBe('identity.account.erased');
    for (const why of CLOSED_WHYS) {
      expect(messages(schema, event({ ...data, why })), why).toBeUndefined();
    }
    expect(CLOSED_WHYS).toEqual(['asked', 'storeClosed', 'roleEnded']);
    expect(messages(schema, event({ ...data, email: 'meena@example.com' }))).toBeDefined();
    expect(messages(schema, event({ accountId: 'x', app: 'x', why: 'x' }))).toEqual([
      'accountId is an id.',
      'app is one of the apps.',
      'why is one of the reasons.',
    ]);
    expect(messages(schema, event({ ...data, accountId: 1 }))).toEqual(['accountId is text.']);
    expect(accountErasedEvent.description).toBe(
      'An account was closed and its data is to go from every service.',
    );
  });

  it('D-250: a sealed copy of what goes stays for 180 days', () => {
    expect(LEGAL_HOLD_DAYS).toBe(180);
    expect(legalHoldEnd(new Date('2026-12-31T06:00:00.000Z'))).toEqual(
      new Date('2027-06-29T06:00:00.000Z'),
    );
  });
});

describe('who customers reach at an approved store (D-554 rule 1)', () => {
  it('is what an application has, with the version that a save names', () => {
    const value = {
      customerCare: { email: 'care@example.com', phone: '02024260000' },
      grievanceOfficer: { name: 'Asha Rao', email: 'asha@example.com', phone: '9800000001' },
    };
    expect(messages(storeContactsSchema, { version: 1, value })).toBeUndefined();
    expect(messages(storeContactsSchema, { value })).toEqual(['version is a whole number.']);
    expect(messages(storeContactsSchema, { version: 1, value: null })).toHaveLength(1);
    const { body } = catalogRoutes.storeContactsChange;
    expect(messages(body, { version: 1, value })).toBeUndefined();
    expect(messages(body, { value })).toEqual(['version is a whole number.']);
    expect(messages(body, { version: 1, value: { ...value, customerCare: null } })).toHaveLength(1);
  });
});
