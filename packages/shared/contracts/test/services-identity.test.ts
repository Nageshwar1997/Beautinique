import { describe, expect, it } from 'vitest';

import {
  ALLOWLIST_KINDS,
  ALLOWLIST_NOTE_MAX,
  allowlistEntrySchema,
  allowlistSchema,
  APPS,
  AREA_LEVELS,
  AREA_ROLE_LEVELS,
  AREA_ROLES,
  AUDIT_PRODUCERS,
  AUDIT_VALUE_MAX_LENGTH,
  APPOINTED_ROLES,
  baseRoleOf,
  buildOpenApi,
  buildRouteManifest,
  currentSessionSchema,
  DATA_NOTICE_VERSIONS,
  deviceSessionSchema,
  deviceSessionsSchema,
  districtStaffSchema,
  EMAIL_MAX,
  givenRolesSchema,
  GRANT_DAYS_MAX,
  GRANT_ENDING_DAYS,
  IDENTITY_ROUTES,
  EMAIL_CODE_VALID_MINUTES,
  identityAuditActions,
  identityErrors,
  identityKillSwitches,
  identityPermissions,
  identityRoutes,
  INVITE_HOURS,
  isNationalRole,
  isSubRoleId,
  PASSWORD_APPS,
  PASSWORD_INPUT_MAX,
  PASSWORD_LENGTH,
  NATIONAL_ROLES,
  PERSON_NAME,
  placeStaffSchema,
  POLICIES,
  policySchema,
  RECOVERY_CODE_COUNT,
  SELLER_NOTICE_VERSION,
  sellerAccountSchema,
  sellerAccountsSchema,
  SESSION_COOKIE_PATH,
  SESSION_COOKIES,
  SETUP_TOKEN_HOURS,
  SIGN_UP_APPS,
  SIGN_UP_FINISH_MINUTES,
  SIGN_IN_STEPS,
  signInTicketSchema,
  STAFF_ACCOUNT_ROLES,
  STAFF_APPS,
  STAFF_ESCALATIONS,
  STAFF_FIND_MAX,
  STAFF_ROLE_APPS,
  staffEscalationSchema,
  staffGrantSchema,
  staffInviteSchema,
  staffInvitesSchema,
  staffMemberSchema,
  staffPageSchema,
  stateStaffSchema,
  STORE_ROLES,
  SUB_ROLE_NAME,
  subRoleSchema,
  subRolesSchema,
} from '../src/index.ts';

const messages = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

const ID = 'a'.repeat(24);
const entry = {
  id: ID,
  email: 'owner@example.com',
  kind: 'exact',
  note: null,
  addedAt: '2026-12-04T03:30:00.000Z',
  keepsYouIn: false,
};

describe("identity's routes (D-488)", () => {
  it('make one manifest and one OpenAPI document: no two at one place', () => {
    expect(IDENTITY_ROUTES).toHaveLength(54);
    expect(buildRouteManifest(IDENTITY_ROUTES)).toHaveLength(54);
    expect(IDENTITY_ROUTES.map((route) => route.id)).toEqual([
      'identity.allowlist.list',
      'identity.allowlist.add',
      'identity.allowlist.remove',
      'identity.password_reset.code',
      'identity.password_reset.finish',
      'identity.sign_in.password',
      'identity.sign_in.authenticator',
      'identity.sign_in.email',
      'identity.sign_in.send_code',
      'identity.sign_in.enroll',
      'identity.sign_up.state',
      'identity.sign_up.code',
      'identity.sign_up.email',
      'identity.sign_up.finish',
      'identity.setup.authenticator',
      'identity.setup.finish',
      'identity.authenticator.step_up',
      'identity.authenticator.recovery_codes',
      'identity.authenticator.start',
      'identity.authenticator.add',
      'identity.authenticator.reset',
      'identity.session.refresh',
      'identity.session.current',
      'identity.session.sign_out',
      'identity.sessions.list',
      'identity.sessions.end',
      'identity.sessions.end_others',
      'identity.sessions.end_all',
      'identity.staff.list',
      'identity.staff.roles',
      'identity.staff.of_state',
      'identity.staff.of_district',
      'identity.staff.give_role',
      'identity.staff.change_role',
      'identity.staff.remove_role',
      'identity.invites.list',
      'identity.invites.create',
      'identity.invites.send_again',
      'identity.invites.cancel',
      'identity.sub_roles.list',
      'identity.sub_roles.create',
      'identity.sub_roles.change',
      'identity.sub_roles.remove',
      'identity.sellers.list',
      'identity.store_staff.list',
      'identity.store_staff.change',
      'identity.store_staff.remove',
      'identity.store_staff.give_again',
      'identity.store_staff.invite',
      'identity.store_staff.send_again',
      'identity.store_staff.cancel',
      'identity.policy.get',
      'identity.policy.agree',
      'identity.seller_notice.agree',
    ]);
    expect(Object.keys(buildOpenApi(IDENTITY_ROUTES, { title: 't', version: '1' }).paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/identity/allowlist',
        '/api/v1/identity/allowlist/{entryId}',
        '/api/v1/identity/password-reset/code',
        '/api/v1/identity/password-reset',
        '/api/v1/identity/sign-in',
        '/api/v1/identity/sign-in/authenticator',
        '/api/v1/identity/sign-in/email',
        '/api/v1/identity/sign-in/email/send',
        '/api/v1/identity/sign-in/new-authenticator',
        '/api/v1/identity/sign-up',
        '/api/v1/identity/sign-up/code',
        '/api/v1/identity/sign-up/email',
        '/api/v1/identity/sign-up/finish',
        '/api/v1/identity/setup/authenticator',
        '/api/v1/identity/setup/finish',
        '/api/v1/identity/step-up',
        '/api/v1/identity/authenticator/recovery-codes',
        '/api/v1/identity/accounts/{accountId}/authenticator/reset',
        '/api/v1/identity/session/refresh',
        '/api/v1/identity/me',
        '/api/v1/identity/session/sign-out',
        '/api/v1/identity/sessions',
        '/api/v1/identity/sessions/{sessionId}',
        '/api/v1/identity/sessions/end-others',
        '/api/v1/identity/sessions/end-all',
        '/api/v1/identity/staff',
        '/api/v1/identity/staff/roles',
        '/api/v1/identity/staff/states/{stateCode}',
        '/api/v1/identity/staff/districts/{districtCode}',
        '/api/v1/identity/staff/{accountId}/grants',
        '/api/v1/identity/staff/{accountId}/grants/{grantId}',
        '/api/v1/identity/invites',
        '/api/v1/identity/invites/{inviteId}',
        '/api/v1/identity/invites/{inviteId}/send',
        '/api/v1/identity/sub-roles',
        '/api/v1/identity/sub-roles/{subRoleId}',
        '/api/v1/identity/sellers',
        '/api/v1/identity/store/staff',
        '/api/v1/identity/store/staff/{accountId}',
        '/api/v1/identity/store/staff/{accountId}/role',
        '/api/v1/identity/store/invites',
        '/api/v1/identity/store/invites/{inviteId}',
        '/api/v1/identity/store/invites/{inviteId}/send',
      ]),
    );
  });

  it('each route has its method, its path, a sentence for a summary, its rate limit and status', () => {
    expect(
      IDENTITY_ROUTES.map(
        (route) => `${route.method} ${route.path} ${route.rateLimit} ${String(route.status)}`,
      ),
    ).toEqual([
      'GET /api/v1/identity/allowlist read 200',
      'POST /api/v1/identity/allowlist write 201',
      'DELETE /api/v1/identity/allowlist/:entryId write 204',
      'POST /api/v1/identity/password-reset/code code 200',
      'POST /api/v1/identity/password-reset sign-in 204',
      'POST /api/v1/identity/sign-in sign-in 200',
      'POST /api/v1/identity/sign-in/authenticator sign-in 200',
      'POST /api/v1/identity/sign-in/email sign-in 200',
      'POST /api/v1/identity/sign-in/email/send code 204',
      'POST /api/v1/identity/sign-in/new-authenticator sign-in 200',
      'GET /api/v1/identity/sign-up read 200',
      'POST /api/v1/identity/sign-up/code code 200',
      'POST /api/v1/identity/sign-up/email sign-in 200',
      'POST /api/v1/identity/sign-up/finish sign-in 200',
      'POST /api/v1/identity/setup/authenticator sign-in 200',
      'POST /api/v1/identity/setup/finish sign-in 200',
      'POST /api/v1/identity/step-up sign-in 200',
      'POST /api/v1/identity/authenticator/recovery-codes sign-in 200',
      'POST /api/v1/identity/authenticator/new sign-in 200',
      'POST /api/v1/identity/authenticator sign-in 200',
      'POST /api/v1/identity/accounts/:accountId/authenticator/reset write 200',
      'POST /api/v1/identity/session/refresh write 204',
      'GET /api/v1/identity/me read 200',
      'POST /api/v1/identity/session/sign-out write 204',
      'GET /api/v1/identity/sessions read 200',
      'DELETE /api/v1/identity/sessions/:sessionId write 204',
      'POST /api/v1/identity/sessions/end-others write 200',
      'POST /api/v1/identity/sessions/end-all write 200',
      'GET /api/v1/identity/staff read 200',
      'GET /api/v1/identity/staff/roles read 200',
      'GET /api/v1/identity/staff/states/:stateCode read 200',
      'GET /api/v1/identity/staff/districts/:districtCode read 200',
      'POST /api/v1/identity/staff/:accountId/grants write 201',
      'PUT /api/v1/identity/staff/:accountId/grants/:grantId write 200',
      'DELETE /api/v1/identity/staff/:accountId/grants/:grantId write 204',
      'GET /api/v1/identity/invites read 200',
      'POST /api/v1/identity/invites write 201',
      'POST /api/v1/identity/invites/:inviteId/send write 200',
      'DELETE /api/v1/identity/invites/:inviteId write 204',
      'GET /api/v1/identity/sub-roles read 200',
      'POST /api/v1/identity/sub-roles write 201',
      'PUT /api/v1/identity/sub-roles/:subRoleId write 200',
      'DELETE /api/v1/identity/sub-roles/:subRoleId write 204',
      'GET /api/v1/identity/sellers read 200',
      'GET /api/v1/identity/store/staff read 200',
      'PUT /api/v1/identity/store/staff/:accountId write 200',
      'DELETE /api/v1/identity/store/staff/:accountId write 204',
      'POST /api/v1/identity/store/staff/:accountId/role write 201',
      'POST /api/v1/identity/store/invites write 201',
      'POST /api/v1/identity/store/invites/:inviteId/send write 200',
      'DELETE /api/v1/identity/store/invites/:inviteId write 204',
      'GET /api/v1/identity/policies/:policy read 200',
      'POST /api/v1/identity/policies/:policy/agree write 204',
      'POST /api/v1/identity/seller-notice/agree write 204',
    ]);
    for (const route of IDENTITY_ROUTES) expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
  });

  it('the allowlist is the owner’s, in Master, with the authenticator and a fresh step-up', () => {
    const owner = { scope: 'global', authenticator: true, stepUp: true, subRoleAllowed: false };
    expect(identityPermissions).toEqual({
      consentGive: {
        name: 'identity.consent.give',
        scope: 'self',
        authenticator: true,
        stepUp: false,
        subRoleAllowed: false,
      },
      allowlistRead: { name: 'identity.allowlist.read', ...owner },
      allowlistChange: { name: 'identity.allowlist.change', ...owner },
      authenticatorUse: {
        name: 'identity.authenticator.use',
        scope: 'self',
        authenticator: true,
        stepUp: false,
        subRoleAllowed: true,
      },
      // By choice, by an account that has none: nothing to ask it for (D-554 rule 7).
      authenticatorAdd: {
        name: 'identity.authenticator.add',
        scope: 'self',
        authenticator: false,
        stepUp: false,
        subRoleAllowed: false,
      },
      authenticatorReset: { name: 'identity.authenticator.reset', ...owner },
      sessionRead: {
        name: 'identity.session.read',
        scope: 'self',
        authenticator: false,
        stepUp: false,
        subRoleAllowed: true,
      },
      sessionManage: {
        name: 'identity.session.manage',
        scope: 'self',
        authenticator: false,
        stepUp: false,
        subRoleAllowed: true,
      },
      sessionsEndAll: { name: 'identity.sessions.end_all', ...owner },
      settingsChange: { name: 'identity.settings.change', ...owner },
      staffRead: {
        name: 'identity.staff.read',
        ...owner,
        scope: 'subDistrict',
        stepUp: false,
      },
      staffAppoint: { name: 'identity.staff.appoint', ...owner, scope: 'subDistrict' },
      subRoleManage: { name: 'identity.sub_role.manage', ...owner },
      sellerRead: { name: 'identity.seller.read', ...owner, stepUp: false },
      // Of one's own store alone (SR-034, D-554).
      storeStaffRead: {
        name: 'identity.store_staff.read',
        ...owner,
        scope: 'seller',
        stepUp: false,
      },
      storeStaffManage: { name: 'identity.store_staff.manage', ...owner, scope: 'seller' },
    });
    for (const route of Object.values(identityRoutes.allowlist))
      expect(route.apps, route.id).toEqual(['master']);
    expect(identityRoutes.allowlist.list.permission).toBe(identityPermissions.allowlistRead);
    expect(identityRoutes.allowlist.add.permission).toBe(identityPermissions.allowlistChange);
    expect(identityRoutes.allowlist.remove.permission).toBe(identityPermissions.allowlistChange);
  });

  it('the reset code is public, in the staff apps and the Seller app, and answers the demo store’s 403', () => {
    const code = identityRoutes.passwordReset.code;
    expect(code.permission).toBe('public');
    expect(code.apps).toEqual(PASSWORD_APPS);
    expect(SIGN_UP_APPS).toEqual(['seller']);
    expect(PASSWORD_APPS).toEqual([...STAFF_APPS, ...SIGN_UP_APPS]);
    expect(STAFF_APPS).toEqual([
      'admin',
      'finance',
      'growth-studio',
      'logistics-ops',
      'master',
      'super-admin',
      'support-desk',
    ]);
    expect(code.errors).toEqual({ IDENTITY_NOT_ALLOWLISTED: 403 });
    expect(identityErrors).toEqual({
      IDENTITY_NOT_ALLOWLISTED: 403,
      IDENTITY_SIGN_IN_FAILED: 401,
      IDENTITY_PASSWORD_RESET_REQUIRED: 403,
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_CHALLENGE_EXPIRED: 400,
      IDENTITY_SETUP_INVALID: 400,
      IDENTITY_ALLOWLIST_SELF: 409,
      IDENTITY_ALREADY_ALLOWLISTED: 409,
      IDENTITY_SIGNED_OUT_ELSEWHERE: 401,
      IDENTITY_NO_ROLE_HERE: 403,
      IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
      IDENTITY_STAFF_EXISTS: 409,
      IDENTITY_INVITE_EXISTS: 409,
      IDENTITY_INVITE_OTHER_APP: 400,
      IDENTITY_PLACE_NOT_FOUND: 422,
      IDENTITY_GRANT_EXISTS: 409,
      IDENTITY_SUB_ROLE_EXISTS: 409,
      IDENTITY_SUB_ROLE_IN_USE: 409,
      IDENTITY_SUB_ROLE_NOT_FOUND: 422,
      IDENTITY_SIGN_UPS_PAUSED: 503,
      IDENTITY_POLICY_CHANGED: 409,
      IDENTITY_EMAIL_NOT_INVITABLE: 409,
      IDENTITY_STORE_FULL: 409,
      IDENTITY_STORE_INVITES_USED_UP: 409,
      IDENTITY_AUTHENTICATOR_EXISTS: 409,
    });
  });

  it('the reset body is an email and an app with a password; the answer only a challenge id', () => {
    const { body, response } = identityRoutes.passwordReset.code;
    expect(messages(body, { email: 'owner@example.com', app: 'master' })).toBeUndefined();
    expect(messages(body, { email: 'owner@example.com', app: 'seller' })).toBeUndefined();
    expect(messages(body, { email: 'owner@example.com', app: 'customer' })).toEqual([
      'app is one of the apps with a password.',
    ]);
    expect(messages(body, { app: 'master' })).toEqual(['email is required.']);
    expect(messages(response, { challengeId: 'c'.repeat(22) })).toBeUndefined();
    expect(response.safeParse({}).success).toBe(false);
  });

  it('an email to add is 3 to 254 characters, and a note 1 to 120 after trimming', () => {
    const body = identityRoutes.allowlist.add.body;
    expect(messages(body, { email: 'a@b' })).toBeUndefined();
    expect(messages(body, { email: 'x'.repeat(EMAIL_MAX) })).toBeUndefined();
    expect(messages(body, { email: 'a@' })).toEqual(['email is too short.']);
    expect(messages(body, { email: 'x'.repeat(EMAIL_MAX + 1) })).toEqual([
      'email is 254 characters or less.',
    ]);
    expect(messages(body, {})).toEqual(['email is required.']);
    expect(messages(body, { email: 'a@b', note: 'Tester' })).toBeUndefined();
    expect(messages(body, { email: 'a@b', note: 'n'.repeat(ALLOWLIST_NOTE_MAX) })).toBeUndefined();
    expect(messages(body, { email: 'a@b', note: '   ' })).toEqual(['note must not be empty.']);
    expect(messages(body, { email: 'a@b', note: 'n'.repeat(ALLOWLIST_NOTE_MAX + 1) })).toEqual([
      'note is 120 characters or less.',
    ]);
    expect(messages(body, { email: 'a@b', note: 5 })).toEqual(['note is text.']);
    expect(identityRoutes.allowlist.add.errors).toEqual({ IDENTITY_ALREADY_ALLOWLISTED: 409 });
  });

  it('an entry id is 24 hex digits, and says so', () => {
    const params = identityRoutes.allowlist.remove.params;
    expect(messages(params, { entryId: ID })).toBeUndefined();
    for (const entryId of ['x', `${ID}0`, `z${ID}`, `${ID}z`, 'A'.repeat(24)])
      expect(messages(params, { entryId }), entryId).toEqual(['entryId is an entry’s id.']);
    expect(messages(params, {})).toEqual(['entryId is required.']);
  });

  it('a remove answer has no body, and the only entry that lets the caller in is a 409', () => {
    const { response, errors } = identityRoutes.allowlist.remove;
    expect(messages(response, undefined)).toBeUndefined();
    expect(messages(response, {})).toEqual(['The answer has no body.']);
    expect(errors).toEqual({ IDENTITY_ALLOWLIST_SELF: 409 });
  });

  it('an entry and the list have their fields and no more', () => {
    expect(ALLOWLIST_KINDS).toEqual(['exact', 'aliases']);
    expect(messages(allowlistEntrySchema, entry)).toBeUndefined();
    expect(
      messages(allowlistEntrySchema, { ...entry, kind: 'aliases', note: 'Me' }),
    ).toBeUndefined();
    for (const id of [`z${ID}`, `${ID}z`, 'a'])
      expect(allowlistEntrySchema.safeParse({ ...entry, id }).success, id).toBe(false);
    expect(allowlistEntrySchema.safeParse({ ...entry, extra: 1 }).success).toBe(false);
    expect(allowlistEntrySchema.safeParse({ ...entry, kind: 'domain' }).success).toBe(false);
    expect(messages(allowlistEntrySchema, { ...entry, keepsYouIn: true })).toBeUndefined();
    const withoutKeeps: Partial<typeof entry> = { ...entry };
    delete withoutKeeps.keepsYouIn;
    expect(allowlistEntrySchema.safeParse(withoutKeeps).success).toBe(false);
    expect(messages(allowlistSchema, { entries: [entry] })).toBeUndefined();
    expect(allowlistSchema.safeParse({}).success).toBe(false);
    expect(identityRoutes.allowlist.list.response).toBe(allowlistSchema);
    expect(identityRoutes.allowlist.add.response).toBe(allowlistEntrySchema);
  });
});

describe("identity's sign-in and session routes (D-489)", () => {
  it('Q-413: the sign-in is public, in the apps with a password only, and answers a ticket and what it asks for next', () => {
    const route = identityRoutes.signIn.password;
    expect(route.permission).toBe('public');
    expect(route.apps).toEqual(PASSWORD_APPS);
    expect(route.response).toBe(signInTicketSchema);
    expect(route.errors).toEqual({
      IDENTITY_NOT_ALLOWLISTED: 403,
      IDENTITY_SIGN_IN_FAILED: 401,
      IDENTITY_PASSWORD_RESET_REQUIRED: 403,
      // A known browser of an account with no authenticator opens the session here (D-554 rule 7).
      IDENTITY_NO_ROLE_HERE: 403,
    });
    expect(SIGN_IN_STEPS).toEqual(['authenticator', 'emailCode', 'done']);
    for (const next of SIGN_IN_STEPS)
      expect(messages(signInTicketSchema, { challengeId: 'c', next }), next).toBeUndefined();
    expect(signInTicketSchema.safeParse({ challengeId: 'c', next: 'session' }).success).toBe(false);
    // A server of before the stores' staff says nothing of the next step.
    expect(signInTicketSchema.safeParse({ challengeId: 'c' }).success).toBe(true);
    expect(
      signInTicketSchema.safeParse({ challengeId: 'c', next: 'authenticator', extra: 1 }).success,
    ).toBe(false);
  });

  it('the sign-in body is an email, a password of up to 512 characters and an app with a password', () => {
    const { body } = identityRoutes.signIn.password;
    const good = { email: 'owner@example.com', password: 'p', app: 'master' };
    expect(messages(body, good)).toBeUndefined();
    expect(messages(body, { ...good, password: 'p'.repeat(PASSWORD_INPUT_MAX) })).toBeUndefined();
    expect(messages(body, { ...good, password: 'p'.repeat(PASSWORD_INPUT_MAX + 1) })).toEqual([
      'password is 512 characters or less.',
    ]);
    expect(messages(body, { email: good.email, app: good.app })).toEqual(['password is required.']);
    expect(messages(body, { ...good, app: 'customer' })).toEqual([
      'app is one of the apps with a password.',
    ]);
  });

  it('D-477: refresh and sign-out are public, in every app, with no input and no body', () => {
    for (const route of [identityRoutes.session.refresh, identityRoutes.session.signOut]) {
      expect(route.permission, route.id).toBe('public');
      expect(route.apps, route.id).toEqual(APPS);
      expect(route.body, route.id).toBeUndefined();
      expect(route.query, route.id).toBeUndefined();
      expect(messages(route.response, undefined), route.id).toBeUndefined();
      expect(messages(route.response, {}), route.id).toEqual(['The answer has no body.']);
      expect(route.path.startsWith(`${SESSION_COOKIE_PATH}/`), route.id).toBe(true);
    }
  });

  it('D-535: only a refresh says that its session was signed out from another device', () => {
    expect(identityRoutes.session.refresh.errors).toEqual({ IDENTITY_SIGNED_OUT_ELSEWHERE: 401 });
    expect(identityRoutes.session.signOut.errors).toEqual({});
  });

  it('SR-027: the session cookies are prefixed, and the refresh cookie goes to the session routes only', () => {
    expect(SESSION_COOKIES).toEqual({
      access: '__Host-bq_access',
      refresh: '__Secure-bq_refresh',
      device: '__Host-bq_device',
    });
    expect(Object.isFrozen(SESSION_COOKIES)).toBe(true);
    expect(SESSION_COOKIE_PATH).toBe('/api/v1/identity/session');
  });
});

describe("the signed-in account's session (D-498)", () => {
  const current = identityRoutes.session.current;
  const session = {
    accountId: ID,
    email: 'owner@example.com',
    app: 'master',
    permissions: ['identity.allowlist.read', 'logs.request_logs.read'],
    stepUpUntil: null,
    idleExpiresAt: '2026-12-12T10:30:00.000Z',
    endsAt: '2026-12-12T20:00:00.000Z',
  };

  it('is a GET in every app, by its own permission of the self scope, with no authenticator', () => {
    expect([current.method, current.path, current.rateLimit, current.status]).toEqual([
      'GET',
      '/api/v1/identity/me',
      'read',
      200,
    ]);
    expect(current.apps).toEqual(APPS);
    expect(current.permission).toBe(identityPermissions.sessionRead);
    expect(current.stepUp).toBe(false);
    expect([current.params, current.query, current.body]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('SR-027: is not under the session path, so the refresh cookie never goes with it', () => {
    expect(current.path.startsWith(SESSION_COOKIE_PATH)).toBe(false);
  });

  it('answers the account, its permissions in the app, the step-up and both ends of the session', () => {
    expect(currentSessionSchema.parse(session)).toEqual(session);
    const stepped = { ...session, stepUpUntil: '2026-12-12T10:05:00.000Z' };
    expect(current.response.parse(stepped)).toEqual(stepped);
  });

  it("D-554: has the role and its last day of one of a store's own staff, and nothing more of it", () => {
    const storeRole = { role: 'catalogManager', lastDay: '2027-06-30' };
    expect(currentSessionSchema.parse({ ...session, storeRole })).toEqual({
      ...session,
      storeRole,
    });
    for (const wrong of [
      { role: 'accountOwner', lastDay: '2027-06-30' },
      { role: 'catalogManager', lastDay: 'soon' },
      { role: 'catalogManager' },
      { ...storeRole, sellerId: 'a'.repeat(24) },
    ]) {
      const { success } = currentSessionSchema.safeParse({ ...session, storeRole: wrong });
      expect(success, JSON.stringify(wrong)).toBe(false);
    }
  });

  it('refuses another field, an id that is not one, an app that is not one and a name not of the shape', () => {
    for (const wrong of [
      { ...session, extra: 1 },
      { ...session, accountId: 'x' },
      { ...session, app: 'shop' },
      { ...session, permissions: ['shop.thing.read'] },
      { ...session, permissions: ['identity'] },
      // A name is <service>.<resource>.<action>: both dots are needed.
      { ...session, permissions: ['identitysession.read'] },
      { ...session, permissions: ['identity.sessionread'] },
      { ...session, stepUpUntil: undefined },
      { ...session, idleExpiresAt: 'soon' },
      { ...session, endsAt: null },
    ])
      expect(currentSessionSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
  });
});

describe("identity's audited actions (D-486 rule 4, D-488)", () => {
  it('show only the kind of an entry: the email and the note stay hidden', () => {
    expect(identityAuditActions.service).toBe('identity');
    expect(identityAuditActions.event.type).toBe('identity.audit.recorded');
    expect(
      [...identityAuditActions.actions.values()].map((action) => [action.id, [...action.shown]]),
    ).toEqual([
      ['identity.allowlist.added', ['kind']],
      ['identity.allowlist.removed', ['kind']],
      ['identity.authenticator.enrolled', ['purpose']],
      ['identity.authenticator.reset', []],
      ['identity.recoveryCodes.renewed', []],
      ['identity.password.reset', ['proof']],
      ['identity.master.setUp', ['validUntil']],
      ['identity.master.renewed', ['validUntil']],
      ['identity.master.reset', []],
      ['identity.session.ended', ['app', 'browser']],
      ['identity.sessions.endedOthers', ['count']],
      ['identity.sessions.endedAll', ['count']],
      ['identity.setting.changed', ['value', 'usesDefault']],
      ['identity.killSwitch.changed', ['on']],
      ['identity.signUp.finished', ['app', 'notice']],
      ['identity.invite.created', ['role', 'place', 'lastDay']],
      ['identity.invite.sentAgain', ['role', 'place']],
      ['identity.invite.cancelled', ['role', 'place']],
      ['identity.invite.accepted', ['role', 'place', 'lastDay']],
      ['identity.grant.given', ['role', 'place', 'lastDay']],
      ['identity.grant.changed', ['role', 'place', 'lastDay']],
      ['identity.grant.removed', ['role', 'place', 'lastDay']],
      ['identity.account.closed', ['why']],
      ['identity.subRole.created', ['name', 'base', 'permissions']],
      ['identity.subRole.changed', ['name', 'permissions']],
      ['identity.subRole.deleted', ['name', 'base', 'permissions']],
    ]);
  });

  it('identity is a producer of the audit', () => {
    expect(AUDIT_PRODUCERS).toContain(identityAuditActions);
  });
});

describe("identity's authenticator routes (D-491)", () => {
  const ticket = 'c'.repeat(22);
  const good = { challengeId: ticket, app: 'master', code: '012345' };

  it('the second sign-in step is public, in the apps with a password, and takes a code or a recovery code', () => {
    const route = identityRoutes.signIn.authenticator;
    expect(route.permission).toBe('public');
    expect(route.apps).toEqual(PASSWORD_APPS);
    expect(route.errors).toEqual({
      IDENTITY_SIGN_IN_FAILED: 401,
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_CHALLENGE_EXPIRED: 400,
      IDENTITY_NO_ROLE_HERE: 403,
    });
    expect(messages(route.body, good)).toBeUndefined();
    expect(
      messages(route.body, { challengeId: ticket, app: 'master', recoveryCode: 'ABCDE-FGHIJ' }),
    ).toBeUndefined();
    expect(messages(route.body, { ...good, code: '12345' })).toEqual([
      'code is the 6 digits of the authenticator app.',
    ]);
    // Six digits and nothing else: not more, and nothing before or after them.
    for (const code of ['12345a', '1234567', 'a123456', '123456 ']) {
      expect(messages(route.body, { ...good, code }), code).toEqual([
        'code is the 6 digits of the authenticator app.',
      ]);
    }
    expect(messages(route.body, { ...good, recoveryCode: 'r'.repeat(33) })).toEqual([
      'recoveryCode is 32 characters or less.',
    ]);
    expect(messages(route.body, { ...good, recoveryCode: 5 })).toEqual(['recoveryCode is text.']);
    expect(messages(route.body, { ...good, challengeId: 'c'.repeat(65) })).toEqual([
      'challengeId is 64 characters or less.',
    ]);
    expect(messages(route.body, { app: 'master' })).toEqual(['challengeId is required.']);
    expect(messages(route.response, { recoveryCodesLeft: 0 })).toBeUndefined();
    expect(messages(route.response, { recoveryCodesLeft: RECOVERY_CODE_COUNT })).toBeUndefined();
    expect(route.response.safeParse({ recoveryCodesLeft: 11 }).success).toBe(false);
    expect(route.response.safeParse({ recoveryCodesLeft: -1 }).success).toBe(false);
    expect(route.response.safeParse({ recoveryCodesLeft: 1.5 }).success).toBe(false);
  });

  it('a setup is public, in the apps with a password: a token for the secret, then the password and a first code', () => {
    const { authenticator, finish } = identityRoutes.setup;
    for (const route of [authenticator, finish]) {
      expect(route.permission, route.id).toBe('public');
      expect(route.apps, route.id).toEqual(PASSWORD_APPS);
    }
    const token = 't'.repeat(43);
    const app = 'admin';
    expect(messages(authenticator.body, { token, app })).toBeUndefined();
    expect(messages(authenticator.body, { token: 't'.repeat(65), app })).toEqual([
      'token is 64 characters or less.',
    ]);
    expect(messages(authenticator.body, { app })).toEqual(['token is required.']);
    expect(
      messages(authenticator.response, { email: 'a@b', secret: 'S', otpauthUri: 'otpauth://x' }),
    ).toBeUndefined();
    expect(authenticator.errors).toEqual({
      IDENTITY_SETUP_INVALID: 400,
      IDENTITY_INVITE_OTHER_APP: 400,
      IDENTITY_NOT_ALLOWLISTED: 403,
      IDENTITY_SIGN_UPS_PAUSED: 503,
    });
    // The apps send it since the release before this one, so now it is asked for (D-544 rule 11).
    for (const wrong of [undefined, 'customer']) {
      expect(messages(authenticator.body, { token, app: wrong }), String(wrong)).toEqual([
        'app is one of the apps with a password.',
      ]);
    }
    const done = { token, password: 'p', code: '000000', app: 'master' };
    expect(messages(finish.body, done)).toBeUndefined();
    // An invite to a role with no authenticator has no code (D-554): the service asks for one where
    // the first step gave a secret.
    expect(messages(finish.body, { ...done, code: undefined })).toBeUndefined();
    expect(messages(finish.body, { ...done, code: '12345' })).toEqual([
      'code is the 6 digits of the authenticator app.',
    ]);
    expect(messages(finish.body, { ...done, password: undefined })).toEqual([
      'password is required.',
    ]);
    // The app of the setup: its security email says where (no session gives it, D-491).
    expect(messages(finish.body, { ...done, app: 'customer' })).toEqual([
      'app is one of the apps with a password.',
    ]);
    expect(messages(finish.response, { recoveryCodes: ['ABCDE-FGHIJ'] })).toBeUndefined();
    expect(finish.errors).toEqual({
      IDENTITY_SETUP_INVALID: 400,
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_INVITE_OTHER_APP: 400,
      IDENTITY_NOT_ALLOWLISTED: 403,
      IDENTITY_SIGN_UPS_PAUSED: 503,
    });
    expect(SETUP_TOKEN_HOURS).toBe(72);
    expect(RECOVERY_CODE_COUNT).toBe(10);
    expect(EMAIL_CODE_VALID_MINUTES).toBe(10);
    expect(PASSWORD_LENGTH).toEqual({ min: 12, max: 128 });
    expect(Object.isFrozen(PASSWORD_LENGTH)).toBe(true);
  });

  it('SR-027: the step-up is outside the session path, so the refresh cookie never goes to it', () => {
    const { stepUp, recoveryCodes } = identityRoutes.authenticator;
    for (const route of [stepUp, recoveryCodes]) {
      expect(route.permission, route.id).toBe(identityPermissions.authenticatorUse);
      expect(route.apps, route.id).toEqual(PASSWORD_APPS);
      expect(route.stepUp, route.id).toBe(false);
      expect(route.path.startsWith(SESSION_COOKIE_PATH), route.id).toBe(false);
    }
    for (const route of [stepUp, recoveryCodes]) {
      expect(route.errors, route.id).toEqual({ IDENTITY_CODE_WRONG: 400 });
    }
    expect(messages(stepUp.body, { code: '000000' })).toBeUndefined();
    expect(messages(stepUp.body, { recoveryCode: 'ABCDEFGHIJ' })).toBeUndefined();
    expect(
      messages(stepUp.response, { stepUpUntil: '2026-12-09T10:05:00.000Z', recoveryCodesLeft: 9 }),
    ).toBeUndefined();
    // D-185: new recovery codes ask a code of their own, never only the step-up's window.
    expect(messages(recoveryCodes.body, {})).toEqual(['code is required.']);
    expect(messages(recoveryCodes.body, { recoveryCode: 'ABCDEFGHIJ' })).toEqual([
      'code is required.',
      'The body of identity.authenticator.recovery_codes takes only code.',
    ]);
  });

  it('D-200: Master resets another account’s authenticator, with a fresh step-up; the token once', () => {
    const { reset } = identityRoutes.authenticator;
    expect(reset.apps).toEqual(['master']);
    expect(reset.permission).toBe(identityPermissions.authenticatorReset);
    expect(reset.stepUp).toBe(true);
    expect(reset.idempotency).toBe('none');
    expect(messages(reset.params, { accountId: ID })).toBeUndefined();
    expect(messages(reset.params, { accountId: 'x' })).toEqual(['accountId is an account’s id.']);
    expect(messages(reset.params, {})).toEqual(['accountId is required.']);
    expect(
      messages(reset.response, { setupToken: 't', expiresAt: '2026-12-12T10:00:00.000Z' }),
    ).toBeUndefined();
    expect(reset.response.safeParse({ setupToken: 't' }).success).toBe(false);
  });

  it('D-488: the reset ends with the email’s code, the password and the authenticator, and no body', () => {
    const { finish } = identityRoutes.passwordReset;
    const body = {
      challengeId: ticket,
      emailCode: '123456',
      password: 'p',
      app: 'admin',
      code: '654321',
    };
    expect(finish.permission).toBe('public');
    expect(finish.apps).toEqual(PASSWORD_APPS);
    expect(messages(finish.body, body)).toBeUndefined();
    expect(messages(finish.body, { ...body, app: 'seller' })).toBeUndefined();
    for (const emailCode of ['12345', '1234567', 'a123456', '123456a']) {
      expect(messages(finish.body, { ...body, emailCode }), emailCode).toEqual([
        'emailCode is the 6 digits of the email.',
      ]);
    }
    expect(messages(finish.body, { ...body, emailCode: undefined })).toEqual([
      'emailCode is required.',
    ]);
    expect(messages(finish.body, { ...body, app: 'customer' })).toEqual([
      'app is one of the apps with a password.',
    ]);
    expect(messages(finish.response, undefined)).toBeUndefined();
    expect(finish.errors).toEqual({ IDENTITY_CODE_WRONG: 400, IDENTITY_CHALLENGE_EXPIRED: 400 });
  });
});

describe('the sign-up of a seller (D-551)', () => {
  const { state, code, email, finish } = identityRoutes.signUp;
  const asked = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    app: 'seller',
    adult: true,
    noticeVersion: DATA_NOTICE_VERSIONS.seller,
  };
  const ticket = 'c'.repeat(22);

  it('its four routes are public, in the apps with a sign-up only', () => {
    for (const route of [state, code, email, finish]) {
      expect(route.permission, route.id).toBe('public');
      expect(route.apps, route.id).toEqual(SIGN_UP_APPS);
    }
  });

  it('SR-009: every step but the page’s own question answers the kill switch’s 503', () => {
    for (const route of [code, email, finish]) {
      expect(route.errors, route.id).toMatchObject({ IDENTITY_SIGN_UPS_PAUSED: 503 });
    }
    expect(state.errors).toEqual({});
    expect(messages(state.response, { paused: null })).toBeUndefined();
    expect(messages(state.response, { paused: identityKillSwitches.signUps.message })).toBe(
      undefined,
    );
    expect(state.response.safeParse({}).success).toBe(false);
    expect(identityKillSwitches.signUps).toEqual({
      key: 'identity.signUps',
      service: 'identity',
      title: 'Sign-ups',
      message: 'New sign-ups are paused.',
      description:
        'Nobody makes a new account at a sign-up page, and no store invites its staff. Sign-ins, password resets and our own staff’s invites go on.',
      code: 'IDENTITY_SIGN_UPS_PAUSED',
    });
  });

  it('asks the name, the email, the 18 or older and the version of the Data notice', () => {
    expect(messages(code.body, asked)).toBeUndefined();
    expect(messages(code.body, { ...asked, name: 'A' })).toEqual([
      `name is ${String(PERSON_NAME.min)} characters or more.`,
    ]);
    expect(messages(code.body, { ...asked, email: 'a@' })).toEqual(['email is too short.']);
    for (const adult of [false, undefined, 'true']) {
      expect(messages(code.body, { ...asked, adult }), String(adult)).toEqual([
        'adult is true: an account is for a person of 18 or older.',
      ]);
    }
    expect(messages(code.body, { ...asked, noticeVersion: undefined })).toEqual([
      'noticeVersion is required.',
    ]);
    expect(messages(code.body, { ...asked, noticeVersion: 'v'.repeat(21) })).toEqual([
      'noticeVersion is 20 characters or less.',
    ]);
    expect(messages(code.body, { ...asked, app: 'master' })).toEqual([
      'app is one of the apps with a sign-up.',
    ]);
  });

  it('SR-019: the first step answers only a challenge id, and never that an email has an account', () => {
    expect(messages(code.response, { challengeId: ticket })).toBeUndefined();
    expect(code.response.safeParse({ challengeId: ticket, exists: true }).success).toBe(false);
    expect(code.errors).toEqual({ IDENTITY_NOT_ALLOWLISTED: 403, IDENTITY_SIGN_UPS_PAUSED: 503 });
  });

  it('the email’s code gives a new authenticator; the last step takes the password and its first code', () => {
    expect(
      messages(email.body, { challengeId: ticket, emailCode: '012345', app: 'seller' }),
    ).toBeUndefined();
    expect(messages(email.body, { challengeId: ticket, emailCode: '1', app: 'seller' })).toEqual([
      'emailCode is the 6 digits of the email.',
    ]);
    expect(
      messages(email.response, { email: 'a@b', secret: 'S', otpauthUri: 'otpauth://x' }),
    ).toBeUndefined();
    expect(email.errors).toEqual({
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_CHALLENGE_EXPIRED: 400,
      IDENTITY_SIGN_UPS_PAUSED: 503,
    });
    const last = { challengeId: ticket, password: 'p', code: '000000', app: 'seller' };
    expect(messages(finish.body, last)).toBeUndefined();
    expect(messages(finish.body, { ...last, code: '1' })).toEqual([
      'code is the 6 digits of the authenticator app.',
    ]);
    expect(messages(finish.response, { recoveryCodes: ['ABCDE-FGHIJ'] })).toBeUndefined();
    expect(finish.errors).toEqual({
      IDENTITY_NOT_ALLOWLISTED: 403,
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_CHALLENGE_EXPIRED: 400,
      IDENTITY_SIGN_UPS_PAUSED: 503,
    });
    expect(SIGN_UP_FINISH_MINUTES).toBe(30);
  });

  it('each app with a sign-up has the version of its Data notice, and no app may change it', () => {
    expect(Object.keys(DATA_NOTICE_VERSIONS)).toEqual([...SIGN_UP_APPS]);
    for (const version of Object.values(DATA_NOTICE_VERSIONS)) {
      expect(version).toMatch(/^v\d+\.\d+\.\d+$/);
    }
    expect(Object.isFrozen(DATA_NOTICE_VERSIONS)).toBe(true);
  });
});

describe('the sellers’ accounts on Master’s Staff page (D-551 rule 5)', () => {
  const { list } = identityRoutes.sellers;
  const seller = {
    accountId: ID,
    name: 'Asha Rao',
    email: 'asha@example.com',
    joinedAt: '2026-12-29T10:00:00.000Z',
  };

  it('is Master’s alone, found by a part of the name or the email, a page at a time', () => {
    expect(list.apps).toEqual(['master']);
    expect(list.permission).toBe(identityPermissions.sellerRead);
    expect(list.stepUp).toBe(false);
    expect(messages(list.query, {})).toBeUndefined();
    expect(messages(list.query, { find: 'asha', cursor: ID })).toBeUndefined();
    expect(messages(list.query, { find: ' ' })).toEqual(['find must not be empty.']);
    expect(messages(list.query, { find: 'x'.repeat(STAFF_FIND_MAX + 1) })).toEqual([
      'find is 80 characters or less.',
    ]);
    expect(messages(list.query, { cursor: 'x' })).toEqual([
      'cursor is the next of the page before.',
    ]);
  });

  it('a seller has a name, an email, the day the account was made and its role in a store, and no more', () => {
    expect(list.response).toBe(sellerAccountsSchema);
    expect(messages(sellerAccountsSchema, { sellers: [seller], next: ID })).toBeUndefined();
    expect(messages(sellerAccountsSchema, { sellers: [], next: null })).toBeUndefined();
    expect(messages(sellerAccountSchema, { ...seller, name: null })).toBeUndefined();
    // D-554: an owner's own account, and one of a store's staff.
    for (const storeRole of [null, ...STORE_ROLES]) {
      const one = { ...seller, storeRole, authenticator: storeRole === null };
      expect(messages(sellerAccountSchema, one), String(storeRole)).toBeUndefined();
    }
    for (const wrong of [
      { ...seller, storeRole: 'accountOwner' },
      { ...seller, accountId: 'x' },
      { ...seller, phone: '1' },
      { ...seller, joinedAt: 'today' },
      { ...seller, email: undefined },
    ])
      expect(sellerAccountSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
  });
});

describe('"My devices": the account\'s own live sessions (SR-028, D-533, D-535)', () => {
  const { list, end, endOthers } = identityRoutes.sessions;
  const device = {
    id: ID,
    app: 'master',
    browser: 'Chrome on Windows',
    current: true,
    signedInAt: '2026-12-22T03:30:00.000Z',
    lastActiveAt: '2026-12-22T04:10:00.000Z',
    endsAt: '2026-12-22T15:30:00.000Z',
  };

  it('is in every app, of the self scope, with no code asked again, outside the refresh cookie’s path', () => {
    for (const route of [list, end, endOthers]) {
      expect(route.apps, route.id).toEqual(APPS);
      expect(route.stepUp, route.id).toBe(false);
      expect(route.path.startsWith(`${SESSION_COOKIE_PATH}/`), route.id).toBe(false);
    }
    expect(list.permission).toBe(identityPermissions.sessionRead);
    expect(end.permission).toBe(identityPermissions.sessionManage);
    expect(endOthers.permission).toBe(identityPermissions.sessionManage);
  });

  it('a session has its app, its browser in a few words and its times, and never an IP or a place', () => {
    expect(list.response).toBe(deviceSessionsSchema);
    expect(messages(deviceSessionsSchema, { sessions: [device] })).toBeUndefined();
    expect(messages(deviceSessionsSchema, { sessions: [] })).toBeUndefined();
    expect(deviceSessionsSchema.safeParse({}).success).toBe(false);
    for (const wrong of [
      { ...device, ip: '203.0.113.20' },
      { ...device, id: 'x' },
      { ...device, id: `${ID}0` },
      { ...device, app: 'shop' },
      { ...device, browser: null },
      { ...device, current: 'yes' },
      { ...device, signedInAt: 'today' },
      { ...device, lastActiveAt: null },
      { ...device, endsAt: undefined },
    ])
      expect(deviceSessionSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
  });

  it('one is ended by its id, which says what is wrong; the others all at once, with their count', () => {
    expect(messages(end.params, { sessionId: ID })).toBeUndefined();
    for (const sessionId of ['x', `${ID}0`, `z${ID}`, 'end-others'])
      expect(messages(end.params, { sessionId }), sessionId).toEqual([
        'sessionId is a session’s id.',
      ]);
    expect(messages(end.params, {})).toEqual(['sessionId is required.']);
    expect(messages(end.response, undefined)).toBeUndefined();
    expect(endOthers.body).toBeUndefined();
    expect(messages(endOthers.response, { ended: 0 })).toBeUndefined();
    expect(endOthers.response.safeParse({ ended: -1 }).success).toBe(false);
    expect(endOthers.response.safeParse({ ended: 1.5 }).success).toBe(false);
    expect(endOthers.response.safeParse({}).success).toBe(false);
  });
});

describe("identity's end of every session (SR-009, D-521)", () => {
  it('is Master’s, with a fresh step-up, and answers how many sessions ended', () => {
    const route = identityRoutes.sessions.endAll;
    expect(route.apps).toEqual(['master']);
    expect(route.permission).toBe(identityPermissions.sessionsEndAll);
    expect(route.permission).toMatchObject({ stepUp: true, subRoleAllowed: false });
    expect(messages(route.response, { ended: 0 })).toBeUndefined();
    expect(messages(route.response, { ended: 12 })).toBeUndefined();
    expect(route.response.safeParse({ ended: -1 }).success).toBe(false);
    expect(route.response.safeParse({ ended: 1.5 }).success).toBe(false);
    expect(route.response.safeParse({}).success).toBe(false);
    expect(Object.isFrozen(identityRoutes.sessions)).toBe(true);
  });
});

describe('the staff and their invites (D-545)', () => {
  const { staff, invites } = identityRoutes;
  const place = { level: 'subDistrict', code: 4185, name: 'Haveli', within: 'Pune, Maharashtra' };
  const grant = {
    id: ID,
    place,
    since: '2026-12-26T03:30:00.000Z',
    lastDay: '2027-12-26',
    endsSoon: false,
  };
  const member = {
    accountId: ID,
    name: 'Asha Rao',
    email: 'asha@example.com',
    role: 'admin',
    you: false,
    joinedAt: '2026-12-26T03:30:00.000Z',
    grants: [grant],
  };
  const invite = {
    id: ID,
    name: 'Asha Rao',
    email: 'asha@example.com',
    role: 'admin',
    place,
    lastDay: '2027-12-26',
    sentAt: '2026-12-26T03:30:00.000Z',
    expiresAt: '2026-12-29T03:30:00.000Z',
    expired: false,
  };
  const newInvite = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    role: 'admin',
    placeCode: 4185,
    lastDay: '2027-12-26',
  };

  it('three roles of an area, each of its own level, two for all of India, and the apps each opens', () => {
    expect(AREA_ROLES).toEqual(['stateAdmin', 'superAdmin', 'admin']);
    expect(AREA_ROLE_LEVELS).toEqual({
      stateAdmin: 'state',
      superAdmin: 'district',
      admin: 'subDistrict',
    });
    // The highest role has the highest place, down to the lowest.
    expect(AREA_ROLES.map((role) => AREA_ROLE_LEVELS[role])).toEqual(AREA_LEVELS);
    expect(NATIONAL_ROLES).toEqual(['sellerOpsLead', 'sellerOpsExecutive']);
    expect(APPOINTED_ROLES).toEqual([...AREA_ROLES, ...NATIONAL_ROLES]);
    expect([...APPOINTED_ROLES, 'master', null].filter(isNationalRole)).toEqual(NATIONAL_ROLES);
    expect(STAFF_ACCOUNT_ROLES).toEqual(['master', ...APPOINTED_ROLES]);
    expect(STAFF_ROLE_APPS).toEqual({
      master: ['master', 'super-admin', 'admin', 'support-desk'],
      stateAdmin: ['super-admin'],
      superAdmin: ['super-admin'],
      admin: ['admin'],
      sellerOpsLead: ['admin'],
      sellerOpsExecutive: ['admin'],
    });
    expect(Object.isFrozen(AREA_ROLE_LEVELS)).toBe(true);
    expect(Object.isFrozen(STAFF_ROLE_APPS)).toBe(true);
    expect([GRANT_DAYS_MAX, GRANT_ENDING_DAYS, INVITE_HOURS]).toEqual([365, 30, 72]);
    expect(PERSON_NAME).toEqual({ min: 2, max: 80, letters: /^\P{C}*$/u });
    expect(Object.isFrozen(PERSON_NAME)).toBe(true);
    expect(Object.isFrozen(staff)).toBe(true);
    expect(Object.isFrozen(invites)).toBe(true);
  });

  it('SR-037: Master’s app and the State and Super Admins’; each change asks for a fresh code, no read does', () => {
    // The pages of a state and of a district are in one app alone.
    const ofPages = new Set<string>([staff.ofState.id, staff.ofDistrict.id]);
    for (const route of [...Object.values(staff), ...Object.values(invites)]) {
      expect(route.apps, route.id).toEqual(
        ofPages.has(route.id) ? ['super-admin'] : ['super-admin', 'master'],
      );
      const reads = route.method === 'GET';
      expect(route.permission, route.id).toBe(
        reads ? identityPermissions.staffRead : identityPermissions.staffAppoint,
      );
      expect(route.stepUp, route.id).toBe(!reads);
    }
  });

  it('the staff list is a page, by a role, a text to find and the cursor of the page before', () => {
    const { query, response } = staff.list;
    expect(response).toBe(staffPageSchema);
    expect(messages(query, {})).toBeUndefined();
    expect(messages(query, { role: 'admin', find: 'asha', cursor: ID })).toBeUndefined();
    for (const role of ['owner', 5]) {
      expect(messages(query, { role }), String(role)).toEqual(['role is a role of the staff.']);
    }
    expect(query.parse({ find: '  asha ' })).toEqual({ find: 'asha' });
    expect(messages(query, { find: '  ' })).toEqual(['find must not be empty.']);
    expect(messages(query, { find: 5 })).toEqual(['find is text.']);
    expect(messages(query, { find: 'x'.repeat(STAFF_FIND_MAX) })).toBeUndefined();
    expect(messages(query, { find: 'x'.repeat(STAFF_FIND_MAX + 1) })).toEqual([
      'find is 80 characters or less.',
    ]);
    expect(messages(query, { cursor: 5 })).toEqual(['cursor is text.']);
    expect(messages(query, { cursor: 'x' })).toEqual(['cursor is the next of the page before.']);
    expect(messages(staffPageSchema, { staff: [member], next: ID })).toBeUndefined();
    expect(messages(staffPageSchema, { staff: [], next: null })).toBeUndefined();
    expect(staffPageSchema.safeParse({ staff: [] }).success).toBe(false);
  });

  it('what the State and Super Admins added is optional: an answer of before it still reads (D-544 rule 11)', () => {
    for (const [schema, item, field] of [
      [staffMemberSchema, member, 'elsewhere'],
      [staffInviteSchema, invite, 'stopped'],
    ] as const) {
      expect(messages(schema, item), field).toBeUndefined();
      expect(messages(schema, { ...item, [field]: true }), field).toBeUndefined();
      expect(schema.safeParse({ ...item, [field]: null }).success, field).toBe(false);
    }
  });

  it('the roles to give are of an area, and each sub-role is under one (D-547)', () => {
    const subRole = { id: `admin${'0'.repeat(24)}`, name: 'Pincode Admin', base: 'admin' };
    expect(staff.roles.response).toBe(givenRolesSchema);
    const given = { roles: ['admin'], subRoles: [subRole] };
    expect(messages(givenRolesSchema, given)).toBeUndefined();
    expect(messages(givenRolesSchema, { roles: [], subRoles: [] })).toBeUndefined();
    for (const wrong of [
      { ...given, extra: 1 },
      { ...given, roles: ['master'] },
      { ...given, subRoles: [{ ...subRole, id: 'admin' }] },
      { ...given, subRoles: [{ ...subRole, permissions: [] }] },
    ])
      expect(givenRolesSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
  });

  it('who answers for a state’s and a district’s places: a name, never an email (D-547)', () => {
    const one = {
      placeCode: 490,
      name: 'Kavya Iyer',
      since: '2026-12-26T03:30:00.000Z',
      lastDay: '2027-12-26',
      endsSoon: false,
    };
    const escalation = {
      kind: 'noAdmin',
      role: 'admin',
      district: { code: 490, name: 'Pune' },
      subDistrict: { code: 4185, name: 'Haveli' },
      name: null,
      lastDay: null,
    };
    expect(STAFF_ESCALATIONS).toEqual(['noSuperAdmin', 'noAdmin', 'endsSoon']);
    expect(staff.ofState.response).toBe(stateStaffSchema);
    expect(staff.ofDistrict.response).toBe(districtStaffSchema);
    const ofState = { superAdmins: [one], escalations: [escalation] };
    expect(messages(stateStaffSchema, ofState)).toBeUndefined();
    expect(messages(districtStaffSchema, { admins: [{ ...one, name: null }] })).toBeUndefined();
    for (const wrong of [
      { ...one, email: 'a@example.com' },
      { ...one, placeCode: 0 },
    ]) {
      expect(placeStaffSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
    for (const wrong of [
      { ...escalation, kind: 'late' },
      { ...escalation, role: 'stateAdmin' },
      { ...escalation, district: null },
      { ...escalation, extra: 1 },
    ])
      expect(staffEscalationSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    const ofSuperAdmin = { ...escalation, kind: 'noSuperAdmin', role: 'superAdmin' };
    expect(messages(staffEscalationSchema, { ...ofSuperAdmin, subDistrict: null })).toBeUndefined();
    // Each names its place by the LGD code alone.
    expect(messages(staff.ofState.params, { stateCode: '27' })).toBeUndefined();
    expect(messages(staff.ofDistrict.params, { districtCode: '490' })).toBeUndefined();
    for (const code of ['0', '027', '-1', 'pune', '']) {
      expect(staff.ofState.params.safeParse({ stateCode: code }).success, code).toBe(false);
      expect(staff.ofDistrict.params.safeParse({ districtCode: code }).success, code).toBe(false);
    }
    expect(messages(staff.ofState.params, { stateCode: 'pune' })).toEqual([
      'stateCode is an LGD code.',
    ]);
    expect(messages(staff.ofState.params, {})).toEqual(['stateCode is text.']);
    expect(messages(staff.ofDistrict.params, { districtCode: 'pune' })).toEqual([
      'districtCode is an LGD code.',
    ]);
    expect(messages(staff.ofDistrict.params, {})).toEqual(['districtCode is text.']);
  });

  it('a member has a name, an email, one role and its places; Master’s is of no one place', () => {
    expect(messages(staffMemberSchema, member)).toBeUndefined();
    expect(
      messages(staffMemberSchema, {
        ...member,
        name: null,
        role: 'master',
        you: true,
        grants: [{ ...grant, place: null }],
      }),
    ).toBeUndefined();
    expect(messages(staffMemberSchema, { ...member, role: null, grants: [] })).toBeUndefined();
    for (const wrong of [
      { ...member, extra: 1 },
      { ...member, accountId: `${ID}0` },
      { ...member, role: 'owner' },
      { ...member, joinedAt: 'today' },
      { ...member, you: undefined },
    ])
      expect(staffMemberSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    for (const wrong of [
      { ...grant, extra: 1 },
      { ...grant, id: `z${ID}` },
      { ...grant, lastDay: '2027-12-26T00:00:00.000Z' },
      { ...grant, since: '2026-12-26' },
      { ...grant, endsSoon: undefined },
      { ...grant, place: { ...place, extra: 1 } },
      { ...grant, place: { ...place, level: 'hub' } },
      { ...grant, place: { ...place, code: 0 } },
      { ...grant, place: { ...place, code: 1.5 } },
      { ...grant, place: { ...place, within: undefined } },
    ])
      expect(staffGrantSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    expect(messages(staffGrantSchema, { ...grant, place: { ...place, code: 1 } })).toBeUndefined();
  });

  it('an invite is a name, an email, a role, its place or none, and its last day', () => {
    const { body, response, errors, status } = invites.create;
    expect(status).toBe(201);
    expect(response).toBe(staffInviteSchema);
    expect(messages(body, newInvite)).toBeUndefined();
    expect(messages(body, {})).toEqual([
      'name is required.',
      'email is required.',
      'role is a role that an invite gives.',
      'placeCode is an LGD code, a whole number.',
      'lastDay is a day, YYYY-MM-DD.',
    ]);
    expect(body.parse({ ...newInvite, name: '  Asha Rao ' })).toEqual(newInvite);
    expect(messages(body, { ...newInvite, name: ' A ' })).toEqual([
      'name is 2 characters or more.',
    ]);
    expect(messages(body, { ...newInvite, name: 'Jo' })).toBeUndefined();
    expect(messages(body, { ...newInvite, name: 'n'.repeat(80) })).toBeUndefined();
    expect(messages(body, { ...newInvite, name: 'n'.repeat(81) })).toEqual([
      'name is 80 characters or less.',
    ]);
    for (const name of ['As\u0000ha', '\u202eAsha', 'As\nha'])
      expect(messages(body, { ...newInvite, name }), JSON.stringify(name)).toEqual([
        'name has letters, spaces and marks only.',
      ]);
    // Master's own role is never given by an invite (D-488).
    expect(messages(body, { ...newInvite, role: 'master' })).toEqual([
      'role is a role that an invite gives.',
    ]);
    // One for all of India has no place (D-553 rule 1).
    expect(
      messages(body, { ...newInvite, role: 'sellerOpsExecutive', placeCode: null }),
    ).toBeUndefined();
    expect(messages(body, { ...newInvite, placeCode: 0 })).toEqual([
      'placeCode is an LGD code of 1 or more.',
    ]);
    expect(messages(body, { ...newInvite, placeCode: 1 })).toBeUndefined();
    expect(messages(body, { ...newInvite, placeCode: 999_999 })).toBeUndefined();
    expect(messages(body, { ...newInvite, placeCode: 1_000_000 })).toEqual([
      'placeCode is an LGD code of at most 6 digits.',
    ]);
    expect(messages(body, { ...newInvite, lastDay: '2027-02-30' })).toEqual([
      'lastDay is a day, YYYY-MM-DD.',
    ]);
    expect(errors).toEqual({
      IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
      IDENTITY_STAFF_EXISTS: 409,
      IDENTITY_INVITE_EXISTS: 409,
      IDENTITY_PLACE_NOT_FOUND: 422,
      IDENTITY_SUB_ROLE_NOT_FOUND: 422,
    });
  });

  it('an invite never answers its code: it goes to the email alone', () => {
    expect(messages(staffInviteSchema, invite)).toBeUndefined();
    // Its email has not gone yet.
    expect(messages(staffInviteSchema, { ...invite, sentAt: null })).toBeUndefined();
    // For all of India (D-553 rule 1).
    expect(
      messages(staffInviteSchema, { ...invite, role: 'sellerOpsLead', place: null }),
    ).toBeUndefined();
    for (const wrong of [
      { ...invite, code: 'x' },
      { ...invite, id: 'x' },
      { ...invite, role: 'master' },
      { ...invite, place: undefined },
      { ...invite, lastDay: 'soon' },
      { ...invite, sentAt: 'now' },
      { ...invite, expiresAt: null },
      { ...invite, expired: undefined },
    ])
      expect(staffInviteSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    expect(invites.list.response).toBe(staffInvitesSchema);
    expect(messages(staffInvitesSchema, { invites: [invite] })).toBeUndefined();
    expect(staffInvitesSchema.safeParse({ invites: [invite], extra: 1 }).success).toBe(false);
  });

  it('an invite is sent again or cancelled by its id, which says what is wrong', () => {
    for (const route of [invites.sendAgain, invites.cancel]) {
      expect(messages(route.params, { inviteId: ID }), route.id).toBeUndefined();
      expect(messages(route.params, { inviteId: 'x' }), route.id).toEqual([
        'inviteId is an invite’s id.',
      ]);
      expect(messages(route.params, {}), route.id).toEqual(['inviteId is required.']);
    }
    expect(invites.sendAgain.response).toBe(staffInviteSchema);
    expect(invites.sendAgain.errors).toEqual({
      IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
      IDENTITY_PLACE_NOT_FOUND: 422,
    });
    expect(messages(invites.cancel.response, undefined)).toBeUndefined();
    expect(messages(invites.cancel.response, {})).toEqual(['The answer has no body.']);
  });

  it('a role is given in a place, moved to another last day, and taken away by its id', () => {
    const { giveRole, changeRole, removeRole } = staff;
    const given = { placeCode: 4185, lastDay: '2027-12-26' };
    expect(messages(giveRole.params, { accountId: ID })).toBeUndefined();
    expect(messages(giveRole.params, {})).toEqual(['accountId is required.']);
    expect(messages(giveRole.body, given)).toBeUndefined();
    // The account's own role: a person of another role has another account (D-017).
    expect(giveRole.body.safeParse({ ...given, role: 'admin' }).success).toBe(false);
    expect(giveRole.status).toBe(201);
    expect(giveRole.response).toBe(staffGrantSchema);
    expect(giveRole.errors).toEqual({
      IDENTITY_PLACE_NOT_FOUND: 422,
      IDENTITY_GRANT_EXISTS: 409,
      IDENTITY_SUB_ROLE_NOT_FOUND: 422,
    });
    expect(messages(changeRole.body, { lastDay: '2027-01-31' })).toBeUndefined();
    expect(messages(changeRole.body, {})).toEqual(['lastDay is a day, YYYY-MM-DD.']);
    expect(changeRole.response).toBe(staffGrantSchema);
    for (const route of [changeRole, removeRole]) {
      expect(messages(route.params, { accountId: ID, grantId: ID }), route.id).toBeUndefined();
      expect(messages(route.params, { accountId: 'x', grantId: 'x' }), route.id).toEqual([
        'accountId is an account’s id.',
        'grantId is a role’s id.',
      ]);
      expect(messages(route.params, {}), route.id).toEqual([
        'accountId is required.',
        'grantId is required.',
      ]);
    }
    expect(messages(removeRole.response, undefined)).toBeUndefined();
    expect(messages(removeRole.response, {})).toEqual(['The answer has no body.']);
  });
});

describe('the sub-roles that Master makes (D-546)', () => {
  const { subRoles, staff, invites } = identityRoutes;
  const DIGITS = '0123456789abcdef01234567';
  const LOOK = 'logistics.pincode.look';
  const subRole = {
    id: `admin${DIGITS}`,
    name: 'Pincode Admin',
    base: 'admin',
    permissions: [LOOK],
    people: 2,
    peopleBefore: 1,
    invites: 0,
    updatedAt: '2026-12-27T03:30:00.000Z',
  };
  const of = { id: subRole.id, name: subRole.name, base: 'admin', deleted: false };

  it('an id says which role it is under, and is never a role of the system', () => {
    for (const base of AREA_ROLES) {
      const id = `${base}${DIGITS}`;
      expect(isSubRoleId(id), id).toBe(true);
      expect(isSubRoleId(id) && baseRoleOf(id), id).toBe(base);
      expect(isSubRoleId(base), base).toBe(false);
      expect(isSubRoleId(null)).toBe(false);
      expect(baseRoleOf(base), base).toBe(base);
    }
    for (const wrong of [
      '',
      'master',
      DIGITS,
      `master${DIGITS}`,
      `admin${DIGITS}0`,
      `admin${DIGITS.slice(1)}`,
      `admin${DIGITS.toUpperCase()}`,
      `Xadmin${DIGITS}`,
      `admin${DIGITS}\n`,
    ])
      expect(isSubRoleId(wrong), JSON.stringify(wrong)).toBe(false);
  });

  it('SR-037: every route is Master’s; making, changing and deleting ask for a fresh code', () => {
    expect(Object.isFrozen(subRoles)).toBe(true);
    for (const route of Object.values(subRoles)) {
      expect(route.apps, route.id).toEqual(['master']);
      const reads = route.method === 'GET';
      expect(route.permission, route.id).toBe(
        reads ? identityPermissions.staffRead : identityPermissions.subRoleManage,
      );
      expect(route.stepUp, route.id).toBe(!reads);
    }
    expect(identityPermissions.subRoleManage).toMatchObject({
      name: 'identity.sub_role.manage',
      scope: 'global',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });
  });

  it('is made with a name, the role it is under and the permissions chosen, none too', () => {
    const { body, response, errors, status } = subRoles.create;
    expect(status).toBe(201);
    expect(response).toBe(subRoleSchema);
    expect(errors).toEqual({ IDENTITY_SUB_ROLE_EXISTS: 409 });
    const made = { name: 'Pincode Admin', base: 'admin', permissions: [LOOK] };
    expect(body.parse({ ...made, name: '  Pincode Admin ' })).toEqual(made);
    expect(messages(body, { ...made, permissions: [] })).toBeUndefined();
    expect(messages(body, {})).toEqual([
      'name is required.',
      'permissions is a list.',
      'base is a role of an area.',
    ]);
    expect(messages(body, { ...made, base: 'master' })).toEqual(['base is a role of an area.']);
    expect(messages(body, { ...made, base: subRole.id })).toEqual(['base is a role of an area.']);
    expect(SUB_ROLE_NAME).toEqual({ min: 2, max: 40 });
    expect(Object.isFrozen(SUB_ROLE_NAME)).toBe(true);
    expect(messages(body, { ...made, name: 'QC' })).toBeUndefined();
    expect(messages(body, { ...made, name: 'n'.repeat(40) })).toBeUndefined();
    expect(messages(body, { ...made, name: ' n ' })).toEqual(['name is 2 characters or more.']);
    expect(messages(body, { ...made, name: 'n'.repeat(41) })).toEqual([
      'name is 40 characters or less.',
    ]);
    expect(messages(body, { ...made, name: '\u202eAdmin' })).toEqual([
      'name has letters, spaces and marks only.',
    ]);
    expect(messages(body, { ...made, name: '- -' })).toEqual(['name has a letter or a number.']);
    // The owner's alerts say the name, and take no link.
    for (const name of ['www. orders', 'WWW.orders', 'see https://x']) {
      expect(messages(body, { ...made, name })).toEqual(['name is not a link.']);
    }
    expect(messages(body, { ...made, name: 'Orders: www / Pune' })).toBeUndefined();
    expect(messages(body, { ...made, permissions: [5] })).toEqual([
      'permissions[] is a permission.',
    ]);
    expect(messages(body, { ...made, permissions: ['p'.repeat(101)] })).toEqual([
      'permissions[] is a permission.',
    ]);
    expect(messages(body, { ...made, permissions: Array(50).fill(LOOK) })).toBeUndefined();
    expect(messages(body, { ...made, permissions: Array(51).fill(LOOK) })).toEqual([
      'permissions has at most 50 permissions.',
    ]);
  });

  it('a change says which one its form was opened with, and never moves it to another role', () => {
    const { body, params, response, errors } = subRoles.change;
    expect(response).toBe(subRoleSchema);
    expect(errors).toEqual({ IDENTITY_SUB_ROLE_EXISTS: 409 });
    const changed = { name: 'Pincode Admin', permissions: [], seen: subRole.updatedAt };
    expect(messages(body, changed)).toBeUndefined();
    expect(messages(body, { ...changed, seen: undefined })).toEqual([
      'seen is an ISO date and time in UTC.',
    ]);
    expect(messages(body, { ...changed, seen: null })).toEqual([
      'seen is an ISO date and time in UTC.',
    ]);
    expect(body.safeParse({ ...changed, base: 'stateAdmin' }).success).toBe(false);
    expect(messages(params, { subRoleId: subRole.id })).toBeUndefined();
    for (const subRoleId of ['admin', DIGITS, undefined])
      expect(messages(params, { subRoleId }), subRoleId).toEqual(['subRoleId is a sub-role’s id.']);
  });

  it('is deleted by its id, and the answer has no body', () => {
    const { params, response, errors, status } = subRoles.remove;
    expect(status).toBe(204);
    expect(errors).toEqual({ IDENTITY_SUB_ROLE_IN_USE: 409 });
    expect(messages(params, { subRoleId: subRole.id })).toBeUndefined();
    expect(messages(response, undefined)).toBeUndefined();
    expect(messages(response, {})).toEqual(['The answer has no body.']);
  });

  it('the list has each one with who has it, and what a sub-role of each role may do', () => {
    expect(subRoles.list.response).toBe(subRolesSchema);
    const choices = { stateAdmin: [LOOK], superAdmin: [LOOK], admin: [] };
    expect(messages(subRolesSchema, { subRoles: [subRole], choices })).toBeUndefined();
    expect(messages(subRoleSchema, { ...subRole, people: 0, peopleBefore: 0 })).toBeUndefined();
    for (const wrong of [
      { ...subRole, extra: 1 },
      { ...subRole, id: 'admin' },
      { ...subRole, base: 'master' },
      { ...subRole, people: -1 },
      { ...subRole, peopleBefore: -1 },
      { ...subRole, invites: 0.5 },
      { ...subRole, invites: -1 },
      { ...subRole, updatedAt: 'today' },
    ])
      expect(subRoleSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    for (const wrong of [
      { subRoles: [], choices, extra: 1 },
      { subRoles: [], choices: { ...choices, master: [] } },
      { subRoles: [], choices: { stateAdmin: [], superAdmin: [] } },
    ])
      expect(subRolesSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
  });

  it('the staff list is filtered by one, and an invite is to one', () => {
    expect(messages(staff.list.query, { role: subRole.id })).toBeUndefined();
    expect(messages(staff.list.query, { role: `master${DIGITS}` })).toEqual([
      'role is a role of the staff.',
    ]);
    const invite = {
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: subRole.id,
      placeCode: 4185,
      lastDay: '2027-12-26',
    };
    expect(messages(invites.create.body, invite)).toBeUndefined();
    expect(messages(invites.create.body, { ...invite, role: `x${subRole.id}` })).toEqual([
      'role is a role that an invite gives.',
    ]);
  });

  it('a member and an invite of one have no role of the system, and an answer of before it reads', () => {
    const place = { level: 'subDistrict', code: 4185, name: 'Haveli', within: 'Pune, Maharashtra' };
    const member = {
      accountId: ID,
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: null,
      you: false,
      joinedAt: '2026-12-26T03:30:00.000Z',
      grants: [],
    };
    const invite = {
      id: ID,
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: null,
      place,
      lastDay: '2027-12-26',
      sentAt: null,
      expiresAt: '2026-12-29T03:30:00.000Z',
      expired: false,
    };
    for (const [schema, item] of [
      [staffMemberSchema, member],
      [staffInviteSchema, invite],
    ] as const) {
      expect(messages(schema, item)).toBeUndefined();
      expect(messages(schema, { ...item, subRole: null })).toBeUndefined();
      expect(messages(schema, { ...item, subRole: of })).toBeUndefined();
      for (const wrong of [
        { ...of, id: 'admin' },
        { ...of, base: 'master' },
        { ...of, extra: 1 },
        { ...of, deleted: undefined },
      ])
        expect(schema.safeParse({ ...item, subRole: wrong }).success).toBe(false);
    }
    const subRoleInvites = [{ ...invite, subRole: of }];
    expect(messages(staffInvitesSchema, { invites: [], subRoleInvites })).toBeUndefined();
    expect(messages(staffInvitesSchema, { invites: [] })).toBeUndefined();
  });

  it('the audit shows the name, the role and the permissions, and all of them fit one entry', () => {
    const shown = (action: string) => [...(identityAuditActions.actions.get(action)?.shown ?? [])];
    expect(shown('identity.subRole.created')).toEqual(['name', 'base', 'permissions']);
    expect(shown('identity.subRole.changed')).toEqual(['name', 'permissions']);
    expect(shown('identity.subRole.deleted')).toEqual(['name', 'base', 'permissions']);
    expect(AUDIT_VALUE_MAX_LENGTH).toBe(200);
  });
});

describe('the policies and what is agreed to (D-552 rules 6 and 7)', () => {
  const policy = {
    policy: 'sellerAgreement',
    version: 'v1.0.0',
    title: 'Seller agreement',
    publishedAt: '2026-12-30T06:00:00.000Z',
    dummy: true,
    sections: [{ title: 'Who agrees', paragraphs: ['One.', 'Two.'] }],
    undertaking: ['The goods are genuine.'],
  };

  it('a policy is read by anyone in the Seller app, in its version of now', () => {
    expect(POLICIES).toEqual(['sellerAgreement']);
    expect(messages(policySchema, policy)).toBeUndefined();
    const version = (text: string) => policySchema.safeParse({ ...policy, version: text }).success;
    expect(['v1.0.0', 'v10.11.12'].map(version)).toEqual([true, true]);
    expect(['1', 'v1.0', 'xv1.0.0', 'v1.0.0x'].map(version)).toEqual([false, false, false, false]);
    expect(messages(policySchema, { ...policy, publishedAt: 'today' })).toEqual([
      'publishedAt is an ISO date and time in UTC.',
    ]);
    expect(policySchema.safeParse({ ...policy, by: ID }).success).toBe(false);
    const { get } = identityRoutes.policies;
    expect([get.permission, get.apps]).toEqual(['public', ['seller']]);
    expect(messages(get.params, { policy: 'terms' })).toEqual(['policy is a policy of the list.']);
  });

  it('it is agreed to by its version, with a tick of its own for the undertaking (D-240)', () => {
    const { agree } = identityRoutes.policies;
    expect([agree.permission, agree.apps]).toEqual([identityPermissions.consentGive, ['seller']]);
    expect(agree.errors).toEqual({ IDENTITY_POLICY_CHANGED: 409 });
    const body = { version: 'v1.0.0', agreed: true, undertaking: true };
    expect(messages(agree.body, body)).toBeUndefined();
    expect(messages(agree.body, { ...body, agreed: false, undertaking: false })).toEqual([
      'agreed is true: the text is agreed to.',
      'undertaking is true: it is given.',
    ]);
    expect(messages(agree.body, { agreed: true, undertaking: true })).toEqual([
      'version is required.',
    ]);
    expect(messages(agree.body, { ...body, version: 'v'.repeat(21) })).toEqual([
      'version is 20 characters or less.',
    ]);
  });

  it('the notice about a business’s details is agreed to by its version (D-552 rule 7)', () => {
    expect(SELLER_NOTICE_VERSION).toMatch(/^v\d+\.\d+\.\d+$/);
    const { sellerNotice } = identityRoutes.policies;
    expect([sellerNotice.permission, sellerNotice.apps]).toEqual([
      identityPermissions.consentGive,
      ['seller'],
    ]);
    expect(sellerNotice.errors).toEqual({ IDENTITY_POLICY_CHANGED: 409 });
    expect(messages(sellerNotice.body, { version: 'v1.0.0', agreed: true })).toBeUndefined();
    expect(messages(sellerNotice.body, { version: 'v1.0.0', agreed: false })).toEqual([
      'agreed is true: the notice is agreed to.',
    ]);
  });
});
