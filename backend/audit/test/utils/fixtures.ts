import {
  createFacadeClient,
  inProcessTransport,
  type FacadeResolver,
} from '@beautinique/backend-server-kit';
import { logsFacade, type AuditAnchor } from '@beautinique/service-logs/facade';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { defineAuditActions } from '@beautinique/shared-contracts';

import type { ActionRecordInput, DeniedCallInput, SecurityEventInput } from '../../src/facade.ts';

/** A producer of audited actions, as a service gives its list (D-486 rule 4). */
export const catalogAudit = defineAuditActions('catalog', {
  'product.priceChanged': {
    description: 'A seller changed the price of a product.',
    shown: ['pricePaise'],
  },
});

/** A `catalog.audit.recorded` event, with only what a test changes. */
export function recordedEvent(
  change: { eventId?: string; data?: Record<string, unknown>; actorId?: string } = {},
) {
  return {
    eventId: change.eventId ?? 'evt-1',
    type: 'catalog.audit.recorded',
    version: 1,
    occurredAt: '2026-12-03T09:00:00.000Z',
    producer: 'catalog',
    aggregate: { type: 'product', id: 'prd-1', version: 4 },
    actor: { type: 'account', id: change.actorId ?? 'acc-1' },
    correlationId: 'req-1',
    causationId: 'req-1',
    data: {
      action: 'catalog.product.priceChanged',
      actor: {
        accountId: 'acc-1',
        personId: 'per-1',
        role: 'seller-owner',
        app: 'seller',
        sessionId: 'ses-1',
      },
      target: { type: 'product', id: 'prd-1' },
      scope: { type: 'seller', id: 'sel-1' },
      changes: [
        { field: 'pricePaise', shown: true, before: 49_900, after: 45_900 },
        { field: 'note', shown: false },
      ],
      reason: null,
      result: 'succeeded',
      ip: '203.0.113.7',
      browser: 'Mozilla/5.0 (test)',
      requestId: 'req-1',
      ...change.data,
    },
  };
}

/** One try of an event, as a dispatcher gives it. */
export function delivery(event: unknown, attempt = 1, maxAttempts = 5) {
  return { subscriber: 'audit', payload: JSON.stringify(event), attempt, maxAttempts };
}

/** A denied call, as the gateway gives it from the kit's hook. */
export function deniedCall(change: Partial<DeniedCallInput> = {}): DeniedCallInput {
  return {
    routeId: 'commerce.order.list',
    permission: 'commerce.order.read',
    actor: { accountId: 'acc-2', personId: 'per-2', app: 'customer', sessionId: 'ses-2' },
    requestId: 'req-2',
    ip: '203.0.113.9',
    browser: 'Mozilla/5.0 (test)',
    at: '2026-12-03T09:01:00.000Z',
    ...change,
  };
}

/** The gateway's own work on the ops page (D-508), with only what a test changes. */
export function actionRecord(change: Partial<ActionRecordInput> = {}): ActionRecordInput {
  return {
    action: 'gateway.deadLetter.retried',
    actor: {
      accountId: 'acc-1',
      personId: 'per-1',
      role: 'master',
      app: 'master',
      sessionId: 'ses-1',
    },
    target: { type: 'deadLetter', id: 'a'.repeat(24) },
    scope: { type: 'global' },
    changes: [
      { field: 'subscriber', shown: true, before: 'audit', after: 'audit' },
      { field: 'status', shown: true, before: 'dead', after: 'pending' },
    ],
    requestId: 'req-ops',
    ip: '203.0.113.1',
    browser: 'Mozilla/5.0 (test)',
    at: '2026-12-03T09:01:00.000Z',
    ...change,
  };
}

/** A security event, with only what a test changes. */
export function securityEvent(change: Partial<SecurityEventInput> = {}): SecurityEventInput {
  return {
    kind: 'identity.signIn.failed',
    accountId: 'acc-3',
    personId: 'per-3',
    app: 'customer',
    sessionId: null,
    ip: '2001:db8:1:2:3:4:5:6',
    browser: 'Mozilla/5.0 (test)',
    requestId: 'req-3',
    at: '2026-12-03T09:02:10.000Z',
    ...change,
  };
}

/** A logger that keeps what it was given. */
export function memoryLogger() {
  const errors: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  const warnings: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  return {
    errors,
    warnings,
    error(fields: Readonly<Record<string, unknown>>, message: string) {
      errors.push({ fields, message });
    },
    warn(fields: Readonly<Record<string, unknown>>, message: string) {
      warnings.push({ fields, message });
    },
  };
}

/**
 * Notify's and logs' facades in the process: notify keeps the alerts raised and resolved
 * (`failing` makes every raise and resolve fail, until the test changes `state.takes`), and logs
 * keeps the anchors of the chain's days.
 */
export function notifyFake(failing = false) {
  const raised: unknown[] = [];
  const resolved: unknown[] = [];
  const state: { takes: (kind: string) => boolean } = { takes: () => !failing };
  const client = createFacadeClient(
    notifyFacade,
    inProcessTransport(notifyFacade, {
      sendCode: () => Promise.resolve(null),
      sendSecurity: () => Promise.resolve(null),
      forgetPush: () => Promise.resolve(null),
      raiseAlert: (input) => {
        if (!state.takes(input.kind)) return Promise.reject(new Error('notify is down'));
        raised.push(input);
        return Promise.resolve(null);
      },
      resolveAlert: (input) => {
        if (!state.takes(input.kind)) return Promise.reject(new Error('notify is down'));
        resolved.push(input);
        return Promise.resolve(null);
      },
    }),
  );
  const anchors = new Map<string, AuditAnchor>();
  const logs = createFacadeClient(
    logsFacade,
    inProcessTransport(logsFacade, {
      append: () => Promise.resolve(null),
      recordErrors: () => Promise.resolve(null),
      requestLines: () => Promise.resolve({ items: [], next: null }),
      // The ops page's records (D-508): never asked by audit.
      recordWake: () => Promise.resolve(null),
      recordBackup: () => Promise.resolve(null),
      opsRecords: () => Promise.resolve({ wakes: [], backup: null }),
      anchorAuditDay: (anchor) => {
        anchors.set(anchor.day, anchor);
        return Promise.resolve(null);
      },
      auditAnchors: ({ from, to }) =>
        Promise.resolve(
          [...anchors.values()]
            .filter((anchor) => anchor.day >= from && anchor.day <= to)
            .sort((left, right) => (left.day < right.day ? -1 : 1)),
        ),
    }),
  );
  const facades = ((facade: { service: string }) =>
    facade.service === 'logs' ? logs : client) as unknown as FacadeResolver;
  return { raised, resolved, state, anchors, facades };
}
