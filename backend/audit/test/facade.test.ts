import { describe, expect, test } from 'vitest';

import {
  actionRecordSchema,
  auditFacade,
  deniedCallSchema,
  securityEventSchema,
} from '../src/facade.ts';
import { AUDIT_APP_PRIVILEGES, AUDIT_APP_ROLE, auditAppPrivileges } from '../src/role.ts';
import { actionRecord, deniedCall, securityEvent } from './utils/fixtures.ts';

const messages = (
  schema: typeof deniedCallSchema | typeof securityEventSchema | typeof actionRecordSchema,
  value: unknown,
) => {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('the audit facade (D-486 rule 5)', () => {
  test('has the denied call, the single security event and the counted one', () => {
    expect(auditFacade.service).toBe('audit');
    expect(Object.keys(auditFacade.methods)).toEqual([
      'recordDenied',
      'recordSecurity',
      'countSecurity',
      'recordAction',
    ]);
  });

  test("D-508: the gateway's own work is one of its audited actions, and shows only that action's fields", () => {
    expect(messages(actionRecordSchema, actionRecord())).toEqual([]);
    expect(messages(actionRecordSchema, actionRecord({ action: 'gateway.ops.wiped' }))).toEqual([
      'action must be an audited action of the gateway.',
    ]);
    expect(
      messages(
        actionRecordSchema,
        actionRecord({
          action: 'gateway.backup.recorded',
          changes: [{ field: 'note', shown: true, before: null, after: 'Atlas export' }],
        }),
      ),
    ).toEqual([
      'The value of note is not shown by gateway.backup.recorded: the field goes hidden.',
    ]);
    expect(
      messages(
        actionRecordSchema,
        actionRecord({
          action: 'gateway.backup.recorded',
          changes: [{ field: 'note', shown: false }],
          scope: { type: 'global', id: 'x' },
        }),
      ),
    ).toEqual([]);
    expect(messages(actionRecordSchema, { ...actionRecord(), eventId: 'e-1' })).toEqual([
      'An action is { action, actor, target, scope, changes, requestId, ip, browser, at } and nothing else.',
    ]);
  });

  test('a denied call is a route of a service, an actor with a person, and when', () => {
    expect(messages(deniedCallSchema, deniedCall())).toEqual([]);
    expect(
      messages(deniedCallSchema, deniedCall({ permission: null, ip: null, browser: null })),
    ).toEqual([]);
    expect(messages(deniedCallSchema, deniedCall({ routeId: 'shop.order.list' }))).toEqual([
      'routeId must be <service>.<resource>.<action>, with a service of the list.',
    ]);
    expect(
      messages(deniedCallSchema, {
        ...deniedCall(),
        actor: { accountId: 'a', app: 'customer', sessionId: 's' },
      }),
    ).toEqual(['actor.personId is required.']);
    expect(messages(deniedCallSchema, deniedCall({ at: '3 Dec 2026' }))).toEqual([
      'at must be a UTC date and time, like 2026-12-03T09:00:00.000Z.',
    ]);
    expect(messages(deniedCallSchema, { ...deniedCall(), grants: [] })).toEqual([
      'A denied call is { routeId, permission, actor, requestId, ip, browser, at } and nothing else.',
    ]);
  });

  test('a security event is a kind of a service, ids and when; never more', () => {
    expect(messages(securityEventSchema, securityEvent())).toEqual([]);
    expect(
      messages(
        securityEventSchema,
        securityEvent({
          accountId: null,
          personId: null,
          app: null,
          ip: null,
          browser: null,
          requestId: null,
        }),
      ),
    ).toEqual([]);
    for (const kind of [
      'signIn.failed',
      'shop.signIn.failed',
      'identity.signIn',
      'identity.SignIn.failed',
    ]) {
      expect(messages(securityEventSchema, securityEvent({ kind }))).toEqual([
        'kind must be <service>.<thing>.<pastTense>, with a service of the list.',
      ]);
    }
    expect(messages(securityEventSchema, { ...securityEvent(), password: 'x' })).toEqual([
      'A security event is { kind, accountId, personId, app, sessionId, ip, browser, requestId, at } and nothing else.',
    ]);
    expect(messages(securityEventSchema, securityEvent({ ip: 'x'.repeat(65) }))).toEqual([
      'ip must be at most 64 characters.',
    ]);
  });
});

describe('the custom role of the app user (D-486 rule 1, AC-AUDIT-3)', () => {
  test('the entries and the events are only added and read; no collection is dropped', () => {
    expect(AUDIT_APP_ROLE).toBe('bqAuditApp');
    expect(AUDIT_APP_PRIVILEGES).toEqual({
      audit_entries: ['find', 'insert'],
      audit_days: ['find', 'insert'],
      audit_chunks: ['find', 'insert'],
      security_events: ['find', 'insert'],
      processed_events: ['find', 'insert'],
      timers: ['find', 'insert', 'update'],
      dead_letters: ['find', 'insert', 'update'],
      leases: ['find', 'insert', 'update', 'remove'],
      migrations: ['find'],
    });
    expect(Object.isFrozen(AUDIT_APP_PRIVILEGES)).toBe(true);
  });

  test('as createRole takes it, on one database', () => {
    const privileges = auditAppPrivileges('bq_audit');
    expect(privileges[0]).toEqual({
      resource: { db: 'bq_audit', collection: 'audit_entries' },
      actions: ['find', 'insert'],
    });
    expect(privileges).toHaveLength(9);
    expect(privileges.every((privilege) => privilege.resource.db === 'bq_audit')).toBe(true);
  });
});
