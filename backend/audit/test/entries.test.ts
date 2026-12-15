import { describe, expect, test } from 'vitest';

import {
  contentHashOf,
  entryOfDenied,
  entryOfEvent,
  withHash,
  type AuditEntry,
  type RecordedEvent,
} from '../src/entries.ts';
import { catalogAudit, deniedCall, recordedEvent } from './utils/fixtures.ts';

const recordedAt = new Date('2026-12-03T09:00:02.000Z');
const eventOf = (change: Parameters<typeof recordedEvent>[0] = {}): RecordedEvent =>
  catalogAudit.event.schema.parse(recordedEvent(change));

describe('an entry of an audited action (AC-AUDIT-6, D-486 rules 3 and 6)', () => {
  test('keeps who, by which role, what, on what, in which scope, the changes and when', () => {
    expect(entryOfEvent(eventOf(), recordedAt)).toEqual({
      eventId: 'evt-1',
      service: 'catalog',
      action: 'catalog.product.priceChanged',
      permission: null,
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
      occurredAt: new Date('2026-12-03T09:00:00.000Z'),
      recordedAt,
    });
  });

  test('a scope with no id has none, and a job of the system has no actor', () => {
    const entry = entryOfEvent(eventOf({ data: { scope: { type: 'global' } } }), recordedAt);
    expect(entry.scope).toEqual({ type: 'global' });
    expect(Object.keys(entry.scope ?? {})).toEqual(['type']);
    expect(entryOfEvent(eventOf({ data: { scope: null } }), recordedAt).scope).toBeNull();

    const system = {
      ...eventOf({ data: { actor: null } }),
      actor: { type: 'system' as const, id: 'job' },
    };
    expect(entryOfEvent(system, recordedAt).actor).toBeNull();
  });

  test("D-510: a person's own step with no session names the account only on itself", () => {
    const own = { actor: null, scope: null, target: { type: 'account', id: 'acc-1' } };
    const entry = entryOfEvent(eventOf({ data: own }), recordedAt);
    expect(entry.actor).toBeNull();
    expect(entry.target).toEqual({ type: 'account', id: 'acc-1' });
    expect(entry.scope).toBeNull();

    const message =
      'The event evt-1 names one actor in its envelope and another in its audit data.';
    // Another account, or a target that is not an account, is not the person's own step.
    expect(() => entryOfEvent(eventOf({ data: own, actorId: 'acc-9' }), recordedAt)).toThrow(
      message,
    );
    const product = { ...own, target: { type: 'product', id: 'acc-1' } };
    expect(() => entryOfEvent(eventOf({ data: product }), recordedAt)).toThrow(message);
  });

  test('D-486 rule 3: an event whose envelope names another actor than its data is refused', () => {
    const message =
      'The event evt-1 names one actor in its envelope and another in its audit data.';
    expect(() => entryOfEvent(eventOf({ actorId: 'acc-9' }), recordedAt)).toThrow(message);
    expect(() => entryOfEvent(eventOf({ data: { actor: null } }), recordedAt)).toThrow(message);
    const system = { ...eventOf(), actor: { type: 'system' as const, id: 'job' } };
    expect(() => entryOfEvent(system, recordedAt)).toThrow(message);
  });
});

describe('an entry of a denied call (AC-AUDIT-2)', () => {
  test('the route is the action, the permission it needed is kept, no role and nothing changed', () => {
    expect(entryOfDenied(deniedCall(), recordedAt)).toEqual({
      eventId: null,
      service: 'commerce',
      action: 'commerce.order.list',
      permission: 'commerce.order.read',
      actor: {
        accountId: 'acc-2',
        personId: 'per-2',
        app: 'customer',
        sessionId: 'ses-2',
        role: null,
      },
      target: null,
      scope: null,
      changes: [],
      reason: null,
      result: 'denied',
      ip: '203.0.113.9',
      browser: 'Mozilla/5.0 (test)',
      requestId: 'req-2',
      occurredAt: new Date('2026-12-03T09:01:00.000Z'),
      recordedAt,
    });
  });
});

describe('the hash of an entry (SR-076)', () => {
  const entry: AuditEntry = entryOfEvent(eventOf(), recordedAt);

  test('is SHA-256 in hex, the same for the same entry in any order of keys', () => {
    const hash = contentHashOf(entry);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const reordered = Object.fromEntries(Object.entries(entry).reverse()) as unknown as AuditEntry;
    expect(contentHashOf(reordered)).toBe(hash);
    expect(withHash(entry)).toEqual({ ...entry, contentHash: hash });
  });

  test('changes with any field, a date included', () => {
    const hash = contentHashOf(entry);
    expect(contentHashOf({ ...entry, reason: 'x' })).not.toBe(hash);
    expect(contentHashOf({ ...entry, recordedAt: new Date(recordedAt.getTime() + 1) })).not.toBe(
      hash,
    );
    expect(contentHashOf({ ...entry, changes: [{ field: 'note', shown: false }] })).not.toBe(hash);
  });

  test('a field that is not there and one that is undefined give one hash, as the database keeps it', () => {
    const plain = { ...entry, scope: { type: 'global' as const } };
    const withUndefined = { ...entry, scope: { type: 'global' as const, id: undefined } };
    expect(contentHashOf(withUndefined as unknown as AuditEntry)).toBe(contentHashOf(plain));
  });
});
