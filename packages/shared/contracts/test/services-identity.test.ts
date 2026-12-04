import { describe, expect, it } from 'vitest';

import {
  ALLOWLIST_KINDS,
  ALLOWLIST_NOTE_MAX,
  allowlistEntrySchema,
  allowlistSchema,
  AUDIT_PRODUCERS,
  buildOpenApi,
  buildRouteManifest,
  EMAIL_MAX,
  IDENTITY_ROUTES,
  identityAuditActions,
  identityErrors,
  identityPermissions,
  identityRoutes,
  STAFF_APPS,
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
};

describe("identity's routes (D-488)", () => {
  it('make one manifest and one OpenAPI document: no two at one place', () => {
    expect(IDENTITY_ROUTES).toHaveLength(4);
    expect(buildRouteManifest(IDENTITY_ROUTES)).toHaveLength(4);
    expect(IDENTITY_ROUTES.map((route) => route.id)).toEqual([
      'identity.allowlist.list',
      'identity.allowlist.add',
      'identity.allowlist.remove',
      'identity.password_reset.code',
    ]);
    expect(Object.keys(buildOpenApi(IDENTITY_ROUTES, { title: 't', version: '1' }).paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/identity/allowlist',
        '/api/v1/identity/allowlist/{entryId}',
        '/api/v1/identity/password-reset/code',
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
    ]);
    for (const route of IDENTITY_ROUTES) expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
  });

  it('the allowlist is the owner’s, in Master, with the authenticator and a fresh step-up', () => {
    const owner = { scope: 'global', authenticator: true, stepUp: true, subRoleAllowed: false };
    expect(identityPermissions).toEqual({
      allowlistRead: { name: 'identity.allowlist.read', ...owner },
      allowlistChange: { name: 'identity.allowlist.change', ...owner },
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
    expect(identityErrors).toEqual({ IDENTITY_NOT_ALLOWLISTED: 403 });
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
  });

  it('an entry id is 24 hex digits, and says so', () => {
    const params = identityRoutes.allowlist.remove.params;
    expect(messages(params, { entryId: ID })).toBeUndefined();
    for (const entryId of ['x', `${ID}0`, `z${ID}`, `${ID}z`, 'A'.repeat(24)])
      expect(messages(params, { entryId }), entryId).toEqual(['entryId is an entry’s id.']);
    expect(messages(params, {})).toEqual(['entryId is required.']);
  });

  it('a remove answer has no body', () => {
    const { response } = identityRoutes.allowlist.remove;
    expect(messages(response, undefined)).toBeUndefined();
    expect(messages(response, {})).toEqual(['The answer has no body.']);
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
    expect(messages(allowlistSchema, { entries: [entry] })).toBeUndefined();
    expect(allowlistSchema.safeParse({}).success).toBe(false);
    expect(identityRoutes.allowlist.list.response).toBe(allowlistSchema);
    expect(identityRoutes.allowlist.add.response).toBe(allowlistEntrySchema);
  });
});

describe("identity's audited actions (D-486 rule 4, D-488)", () => {
  it('show only the kind of an entry: the email and the note stay hidden', () => {
    expect(identityAuditActions.service).toBe('identity');
    expect(identityAuditActions.event.type).toBe('identity.audit.recorded');
    expect([...identityAuditActions.actions.keys()]).toEqual([
      'identity.allowlist.added',
      'identity.allowlist.removed',
    ]);
    for (const action of identityAuditActions.actions.values())
      expect([...action.shown], action.id).toEqual(['kind']);
  });

  it('identity is a producer of the audit', () => {
    expect(AUDIT_PRODUCERS).toContain(identityAuditActions);
  });
});
