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
  buildOpenApi,
  buildRouteManifest,
  currentSessionSchema,
  deviceSessionSchema,
  deviceSessionsSchema,
  EMAIL_MAX,
  GRANT_DAYS_MAX,
  GRANT_ENDING_DAYS,
  IDENTITY_ROUTES,
  EMAIL_CODE_VALID_MINUTES,
  identityAuditActions,
  identityErrors,
  identityPermissions,
  identityRoutes,
  INVITE_HOURS,
  PASSWORD_INPUT_MAX,
  PASSWORD_LENGTH,
  PERSON_NAME,
  RECOVERY_CODE_COUNT,
  SESSION_COOKIE_PATH,
  SESSION_COOKIES,
  SETUP_TOKEN_HOURS,
  signInTicketSchema,
  STAFF_ACCOUNT_ROLES,
  STAFF_APPS,
  STAFF_FIND_MAX,
  STAFF_ROLE_APPS,
  staffGrantSchema,
  staffInviteSchema,
  staffInvitesSchema,
  staffMemberSchema,
  staffPageSchema,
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
    expect(IDENTITY_ROUTES).toHaveLength(27);
    expect(buildRouteManifest(IDENTITY_ROUTES)).toHaveLength(27);
    expect(IDENTITY_ROUTES.map((route) => route.id)).toEqual([
      'identity.allowlist.list',
      'identity.allowlist.add',
      'identity.allowlist.remove',
      'identity.password_reset.code',
      'identity.password_reset.finish',
      'identity.sign_in.password',
      'identity.sign_in.authenticator',
      'identity.setup.authenticator',
      'identity.setup.finish',
      'identity.authenticator.step_up',
      'identity.authenticator.recovery_codes',
      'identity.authenticator.reset',
      'identity.session.refresh',
      'identity.session.current',
      'identity.session.sign_out',
      'identity.sessions.list',
      'identity.sessions.end',
      'identity.sessions.end_others',
      'identity.sessions.end_all',
      'identity.staff.list',
      'identity.staff.give_role',
      'identity.staff.change_role',
      'identity.staff.remove_role',
      'identity.invites.list',
      'identity.invites.create',
      'identity.invites.send_again',
      'identity.invites.cancel',
    ]);
    expect(Object.keys(buildOpenApi(IDENTITY_ROUTES, { title: 't', version: '1' }).paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/identity/allowlist',
        '/api/v1/identity/allowlist/{entryId}',
        '/api/v1/identity/password-reset/code',
        '/api/v1/identity/password-reset',
        '/api/v1/identity/sign-in',
        '/api/v1/identity/sign-in/authenticator',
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
        '/api/v1/identity/staff/{accountId}/grants',
        '/api/v1/identity/staff/{accountId}/grants/{grantId}',
        '/api/v1/identity/invites',
        '/api/v1/identity/invites/{inviteId}',
        '/api/v1/identity/invites/{inviteId}/send',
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
      'POST /api/v1/identity/setup/authenticator sign-in 200',
      'POST /api/v1/identity/setup/finish sign-in 200',
      'POST /api/v1/identity/step-up sign-in 200',
      'POST /api/v1/identity/authenticator/recovery-codes sign-in 200',
      'POST /api/v1/identity/accounts/:accountId/authenticator/reset write 200',
      'POST /api/v1/identity/session/refresh write 204',
      'GET /api/v1/identity/me read 200',
      'POST /api/v1/identity/session/sign-out write 204',
      'GET /api/v1/identity/sessions read 200',
      'DELETE /api/v1/identity/sessions/:sessionId write 204',
      'POST /api/v1/identity/sessions/end-others write 200',
      'POST /api/v1/identity/sessions/end-all write 200',
      'GET /api/v1/identity/staff read 200',
      'POST /api/v1/identity/staff/:accountId/grants write 201',
      'PUT /api/v1/identity/staff/:accountId/grants/:grantId write 200',
      'DELETE /api/v1/identity/staff/:accountId/grants/:grantId write 204',
      'GET /api/v1/identity/invites read 200',
      'POST /api/v1/identity/invites write 201',
      'POST /api/v1/identity/invites/:inviteId/send write 200',
      'DELETE /api/v1/identity/invites/:inviteId write 204',
    ]);
    for (const route of IDENTITY_ROUTES) expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
  });

  it('the allowlist is the owner’s, in Master, with the authenticator and a fresh step-up', () => {
    const owner = { scope: 'global', authenticator: true, stepUp: true, subRoleAllowed: false };
    expect(identityPermissions).toEqual({
      allowlistRead: { name: 'identity.allowlist.read', ...owner },
      allowlistChange: { name: 'identity.allowlist.change', ...owner },
      authenticatorUse: {
        name: 'identity.authenticator.use',
        scope: 'self',
        authenticator: true,
        stepUp: false,
        subRoleAllowed: true,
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
      staffRead: { name: 'identity.staff.read', ...owner, stepUp: false },
      staffAppoint: { name: 'identity.staff.appoint', ...owner, scope: 'subDistrict' },
    });
    for (const route of Object.values(identityRoutes.allowlist))
      expect(route.apps, route.id).toEqual(['master']);
    expect(identityRoutes.allowlist.list.permission).toBe(identityPermissions.allowlistRead);
    expect(identityRoutes.allowlist.add.permission).toBe(identityPermissions.allowlistChange);
    expect(identityRoutes.allowlist.remove.permission).toBe(identityPermissions.allowlistChange);
  });

  it('the reset code is public, in the 7 staff apps only, and answers the demo store’s 403', () => {
    const code = identityRoutes.passwordReset.code;
    expect(code.permission).toBe('public');
    expect(code.apps).toEqual(STAFF_APPS);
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
    });
  });

  it('the reset body is an email and a staff app; the answer only a challenge id', () => {
    const { body, response } = identityRoutes.passwordReset.code;
    expect(messages(body, { email: 'owner@example.com', app: 'master' })).toBeUndefined();
    expect(messages(body, { email: 'owner@example.com', app: 'customer' })).toEqual([
      'app is one of the staff apps.',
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
  it('Q-413: the sign-in is public, in the staff apps only, and answers a ticket for the authenticator', () => {
    const route = identityRoutes.signIn.password;
    expect(route.permission).toBe('public');
    expect(route.apps).toEqual(STAFF_APPS);
    expect(route.response).toBe(signInTicketSchema);
    expect(route.errors).toEqual({
      IDENTITY_NOT_ALLOWLISTED: 403,
      IDENTITY_SIGN_IN_FAILED: 401,
      IDENTITY_PASSWORD_RESET_REQUIRED: 403,
    });
    expect(
      messages(signInTicketSchema, { challengeId: 'c', next: 'authenticator' }),
    ).toBeUndefined();
    expect(signInTicketSchema.safeParse({ challengeId: 'c', next: 'session' }).success).toBe(false);
    expect(signInTicketSchema.safeParse({ challengeId: 'c' }).success).toBe(false);
    expect(
      signInTicketSchema.safeParse({ challengeId: 'c', next: 'authenticator', extra: 1 }).success,
    ).toBe(false);
  });

  it('the sign-in body is an email, a password of up to 512 characters and a staff app', () => {
    const { body } = identityRoutes.signIn.password;
    const good = { email: 'owner@example.com', password: 'p', app: 'master' };
    expect(messages(body, good)).toBeUndefined();
    expect(messages(body, { ...good, password: 'p'.repeat(PASSWORD_INPUT_MAX) })).toBeUndefined();
    expect(messages(body, { ...good, password: 'p'.repeat(PASSWORD_INPUT_MAX + 1) })).toEqual([
      'password is 512 characters or less.',
    ]);
    expect(messages(body, { email: good.email, app: good.app })).toEqual(['password is required.']);
    expect(messages(body, { ...good, app: 'customer' })).toEqual(['app is one of the staff apps.']);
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
      ['identity.invite.created', ['role', 'place', 'lastDay']],
      ['identity.invite.sentAgain', ['role', 'place']],
      ['identity.invite.cancelled', ['role', 'place']],
      ['identity.invite.accepted', ['role', 'place', 'lastDay']],
      ['identity.grant.given', ['role', 'place', 'lastDay']],
      ['identity.grant.changed', ['role', 'place', 'lastDay']],
      ['identity.grant.removed', ['role', 'place', 'lastDay']],
    ]);
  });

  it('identity is a producer of the audit', () => {
    expect(AUDIT_PRODUCERS).toContain(identityAuditActions);
  });
});

describe("identity's authenticator routes (D-491)", () => {
  const ticket = 'c'.repeat(22);
  const good = { challengeId: ticket, app: 'master', code: '012345' };

  it('the second sign-in step is public, in the staff apps, and takes a code or a recovery code', () => {
    const route = identityRoutes.signIn.authenticator;
    expect(route.permission).toBe('public');
    expect(route.apps).toEqual(STAFF_APPS);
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

  it('a setup is public, in the staff apps: a token for the secret, then the password and a first code', () => {
    const { authenticator, finish } = identityRoutes.setup;
    for (const route of [authenticator, finish]) {
      expect(route.permission, route.id).toBe('public');
      expect(route.apps, route.id).toEqual(STAFF_APPS);
    }
    const token = 't'.repeat(43);
    expect(messages(authenticator.body, { token })).toBeUndefined();
    expect(messages(authenticator.body, { token: 't'.repeat(65) })).toEqual([
      'token is 64 characters or less.',
    ]);
    expect(messages(authenticator.body, {})).toEqual(['token is required.']);
    expect(
      messages(authenticator.response, { email: 'a@b', secret: 'S', otpauthUri: 'otpauth://x' }),
    ).toBeUndefined();
    expect(authenticator.errors).toEqual({
      IDENTITY_SETUP_INVALID: 400,
      IDENTITY_INVITE_OTHER_APP: 400,
      IDENTITY_NOT_ALLOWLISTED: 403,
    });
    // The app comes with the release after this one (D-544 rule 11): with it or without, it is good.
    expect(messages(authenticator.body, { token, app: 'admin' })).toBeUndefined();
    expect(messages(authenticator.body, { token, app: 'customer' })).toEqual([
      'app is one of the staff apps.',
    ]);
    const done = { token, password: 'p', code: '000000', app: 'master' };
    expect(messages(finish.body, done)).toBeUndefined();
    expect(messages(finish.body, { ...done, code: undefined })).toEqual(['code is required.']);
    expect(messages(finish.body, { ...done, password: undefined })).toEqual([
      'password is required.',
    ]);
    // The app of the setup: its security email says where (no session gives it, D-491).
    expect(messages(finish.body, { ...done, app: 'customer' })).toEqual([
      'app is one of the staff apps.',
    ]);
    expect(messages(finish.response, { recoveryCodes: ['ABCDE-FGHIJ'] })).toBeUndefined();
    expect(finish.errors).toEqual({
      IDENTITY_SETUP_INVALID: 400,
      IDENTITY_CODE_WRONG: 400,
      IDENTITY_INVITE_OTHER_APP: 400,
      IDENTITY_NOT_ALLOWLISTED: 403,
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
      expect(route.apps, route.id).toEqual(STAFF_APPS);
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
    expect(finish.apps).toEqual(STAFF_APPS);
    expect(messages(finish.body, body)).toBeUndefined();
    for (const emailCode of ['12345', '1234567', 'a123456', '123456a']) {
      expect(messages(finish.body, { ...body, emailCode }), emailCode).toEqual([
        'emailCode is the 6 digits of the email.',
      ]);
    }
    expect(messages(finish.body, { ...body, emailCode: undefined })).toEqual([
      'emailCode is required.',
    ]);
    expect(messages(finish.body, { ...body, app: 'seller' })).toEqual([
      'app is one of the staff apps.',
    ]);
    expect(messages(finish.response, undefined)).toBeUndefined();
    expect(finish.errors).toEqual({ IDENTITY_CODE_WRONG: 400, IDENTITY_CHALLENGE_EXPIRED: 400 });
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

  it('three roles of an area, each of its own level, and the apps each role opens', () => {
    expect(AREA_ROLES).toEqual(['stateAdmin', 'superAdmin', 'admin']);
    expect(AREA_ROLE_LEVELS).toEqual({
      stateAdmin: 'state',
      superAdmin: 'district',
      admin: 'subDistrict',
    });
    // The highest role has the highest place, down to the lowest.
    expect(AREA_ROLES.map((role) => AREA_ROLE_LEVELS[role])).toEqual(AREA_LEVELS);
    expect(STAFF_ACCOUNT_ROLES).toEqual(['master', ...AREA_ROLES]);
    expect(STAFF_ROLE_APPS).toEqual({
      master: ['master', 'super-admin', 'admin'],
      stateAdmin: ['super-admin'],
      superAdmin: ['super-admin'],
      admin: ['admin'],
    });
    expect(Object.isFrozen(AREA_ROLE_LEVELS)).toBe(true);
    expect(Object.isFrozen(STAFF_ROLE_APPS)).toBe(true);
    expect([GRANT_DAYS_MAX, GRANT_ENDING_DAYS, INVITE_HOURS]).toEqual([365, 30, 72]);
    expect(PERSON_NAME).toEqual({ min: 2, max: 80, letters: /^\P{C}*$/u });
    expect(Object.isFrozen(PERSON_NAME)).toBe(true);
    expect(Object.isFrozen(staff)).toBe(true);
    expect(Object.isFrozen(invites)).toBe(true);
  });

  it('SR-037: every route is Master’s for now; each change asks for a fresh code, no read does', () => {
    for (const route of [...Object.values(staff), ...Object.values(invites)]) {
      expect(route.apps, route.id).toEqual(['master']);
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
    expect(messages(query, { role: 'owner' })).toEqual(['role is a role of the staff.']);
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

  it('an invite is a name, an email, a role of an area, its place and its last day', () => {
    const { body, response, errors, status } = invites.create;
    expect(status).toBe(201);
    expect(response).toBe(staffInviteSchema);
    expect(messages(body, newInvite)).toBeUndefined();
    expect(messages(body, {})).toEqual([
      'name is required.',
      'email is required.',
      'role is a role of an area.',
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
      'role is a role of an area.',
    ]);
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
    });
  });

  it('an invite never answers its code: it goes to the email alone', () => {
    expect(messages(staffInviteSchema, invite)).toBeUndefined();
    // Its email has not gone yet.
    expect(messages(staffInviteSchema, { ...invite, sentAt: null })).toBeUndefined();
    for (const wrong of [
      { ...invite, code: 'x' },
      { ...invite, id: 'x' },
      { ...invite, role: 'master' },
      { ...invite, place: null },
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
