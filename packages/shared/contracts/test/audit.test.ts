import { describe, expect, it } from 'vitest';

import {
  AUDIT_CHANGES_MAX,
  AUDIT_PRODUCERS,
  AUDIT_RECORDED_VERSION,
  AUDIT_VALUE_MAX_LENGTH,
  auditChanges,
  defineAuditActions,
  isForbiddenDataKey,
  type Service,
} from '../src/index.ts';

// Built in each test that uses them, not while the file is collected: a change that makes the
// building throw then fails that test (docs/LESSONS.md §6).
const fixtures = () => {
  const catalog = defineAuditActions('catalog', {
    'product.priceChanged': {
      description: 'A seller changed the price of a product.',
      shown: ['pricePaise', 'mrpPaise', 'status'],
    },
    'product.hidden': { description: 'Staff hid a product.', shown: [] },
  });
  const priceChanged = catalog.actions.get('catalog.product.priceChanged');
  if (priceChanged === undefined) throw new Error('The test action is missing.');
  return { catalog, priceChanged };
};

const entry = (data: Record<string, unknown> = {}) => ({
  eventId: 'evt_1',
  type: 'catalog.audit.recorded',
  version: 1,
  occurredAt: '2026-12-03T09:00:00.000Z',
  producer: 'catalog',
  aggregate: { type: 'product', id: 'prd-1', version: 4 },
  actor: { type: 'account', id: 'acc-1' },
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
    ...data,
  },
});

const messages = (value: unknown) => {
  const result = fixtures().catalog.event.schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('defineAuditActions (D-486 rules 2 and 4)', () => {
  it('gives the service its own audit.recorded event and its actions by id', () => {
    const { catalog, priceChanged } = fixtures();
    expect(catalog.service).toBe('catalog');
    expect(catalog.event.type).toBe('catalog.audit.recorded');
    expect(catalog.event.version).toBe(AUDIT_RECORDED_VERSION);
    expect(catalog.event.producer).toBe('catalog');
    expect(catalog.event.description).toBe('An action of catalog that audit keeps (SR-076).');
    expect([...catalog.actions.keys()]).toEqual([
      'catalog.product.priceChanged',
      'catalog.product.hidden',
    ]);
    expect(priceChanged).toEqual({
      id: 'catalog.product.priceChanged',
      description: 'A seller changed the price of a product.',
      shown: new Set(['pricePaise', 'mrpPaise', 'status']),
    });
    expect(Object.isFrozen(catalog)).toBe(true);
    expect(Object.isFrozen(catalog.event)).toBe(true);
    expect(Object.isFrozen(priceChanged)).toBe(true);
  });

  it('refuses a list that is not right', () => {
    const one = { description: 'Something.', shown: [] };
    expect(() => defineAuditActions('shop' as Service, { 'thing.done': one })).toThrow(
      'shop is not a service of the list.',
    );
    for (const name of ['thing', 'Thing.done', 'thing.done.again', 'thing-x.done', 'thing.']) {
      expect(() => defineAuditActions('catalog', { [name]: one })).toThrow(
        `The audited action ${name} of catalog is not <thing>.<pastTense>.`,
      );
    }
    expect(() =>
      defineAuditActions('catalog', { 'thing.done': { description: ' ', shown: [] } }),
    ).toThrow('The audited action catalog.thing.done has no description.');
    for (const field of ['price.paise', 'Price', 'price_paise', '']) {
      expect(() =>
        defineAuditActions('catalog', { 'thing.done': { description: 'x', shown: [field] } }),
      ).toThrow(`The shown field ${field} of catalog.thing.done is not a plain name.`);
    }
    for (const field of ['password', 'otp', 'pan', 'bankAccount', 'address']) {
      expect(() =>
        defineAuditActions('catalog', { 'thing.done': { description: 'x', shown: [field] } }),
      ).toThrow(
        `The shown field ${field} of catalog.thing.done is a secret, a code or personal data: it is never shown.`,
      );
    }
    expect(() =>
      defineAuditActions('catalog', {
        'thing.done': { description: 'x', shown: ['status', 'status'] },
      }),
    ).toThrow('The shown field status of catalog.thing.done is on the list twice.');
    expect(() => defineAuditActions('catalog', {})).toThrow('catalog has no audited action.');
  });

  it('a name that never goes in an event is found in any case', () => {
    expect(isForbiddenDataKey('PassWord')).toBe(true);
    expect(isForbiddenDataKey('status')).toBe(false);
  });
});

describe('<service>.audit.recorded: the event (AC-AUDIT-6, D-486)', () => {
  it('takes an entry of an action of the list, and one of a job of the system', () => {
    expect(messages(entry())).toEqual([]);
    expect(
      messages(
        entry({
          action: 'catalog.product.hidden',
          actor: null,
          scope: null,
          changes: [],
          reason: 'Reported three times.',
          ip: null,
          browser: null,
          requestId: null,
        }),
      ),
    ).toEqual([]);
    expect(messages(entry({ result: 'denied', scope: { type: 'global' } }))).toEqual([]);
  });

  it('refuses an action that is not on the list, and an event of another service', () => {
    expect(messages(entry({ action: 'catalog.product.deleted' }))).toEqual([
      'action must be an audited action of this service.',
    ]);
    expect(messages({ ...entry(), type: 'commerce.audit.recorded' })).toEqual([
      'type must be catalog.audit.recorded.',
    ]);
    expect(messages({ ...entry(), producer: 'commerce' })).toEqual(['producer must be catalog.']);
    expect(messages({ ...entry(), version: 2 })).toEqual(['version must be 1.']);
  });

  it('refuses the value of a field that the action does not show, and a field named twice', () => {
    const { catalog } = fixtures();
    expect(
      messages(
        entry({
          action: 'catalog.product.hidden',
          changes: [{ field: 'pricePaise', shown: true, before: 1, after: 2 }],
        }),
      ),
    ).toEqual([
      'The value of pricePaise is not shown by catalog.product.hidden: the field goes hidden.',
    ]);
    expect(
      messages(
        entry({
          changes: [
            { field: 'pricePaise', shown: true, before: 1, after: 2 },
            { field: 'pricePaise', shown: false },
          ],
        }),
      ),
    ).toEqual(['The field pricePaise is in the changes twice.']);
    const result = catalog.event.schema.safeParse(
      entry({ changes: [{ field: 'secretNote', shown: true, before: 'a', after: 'b' }] }),
    );
    expect(result.error?.issues[0]).toMatchObject({ code: 'custom', path: ['data', 'changes', 0] });
    const twice = catalog.event.schema.safeParse(
      entry({
        changes: [
          { field: 'note', shown: false },
          { field: 'note', shown: false },
        ],
      }),
    );
    expect(twice.error?.issues[0]).toMatchObject({
      code: 'custom',
      path: ['data', 'changes', 1, 'field'],
    });
  });

  it('refuses a shown value that is not plain, too long or with a field more', () => {
    expect(
      messages(entry({ changes: [{ field: 'status', shown: true, before: {}, after: 'live' }] })),
    ).toEqual(['A shown value must be text, a number, true, false or null.']);
    expect(
      messages(
        entry({
          changes: [
            {
              field: 'status',
              shown: true,
              before: 'x'.repeat(AUDIT_VALUE_MAX_LENGTH + 1),
              after: 'live',
            },
          ],
        }),
      ),
    ).toEqual([`A shown value must be at most ${String(AUDIT_VALUE_MAX_LENGTH)} characters.`]);
    expect(
      messages(entry({ changes: [{ field: 'status', shown: false, before: 'a', after: 'b' }] })),
    ).toEqual(['A hidden change is { field, shown } and nothing else.']);
    expect(messages(entry({ changes: [{ field: 'status', shown: 'yes' }] }))).toEqual([
      'A change must be shown (true) or hidden (false).',
    ]);
    expect(
      messages(
        entry({ changes: [{ field: 'status', shown: true, before: 1, after: 2, note: 'x' }] }),
      ),
    ).toEqual(['A shown change is { field, shown, before, after } and nothing else.']);
    expect(messages(entry({ changes: [{ shown: false }] }))).toEqual(['field is required.']);
    expect(messages(entry({ changes: [{ field: '', shown: false }] }))).toEqual([
      'field must not be empty.',
    ]);
    expect(messages(entry({ changes: [{ field: 'f'.repeat(65), shown: false }] }))).toEqual([
      'field must be at most 64 characters.',
    ]);
    expect(messages(entry({ changes: 'none' }))).toEqual(['changes must be a list.']);
    expect(
      messages(
        entry({
          changes: Array.from({ length: AUDIT_CHANGES_MAX + 1 }, (_, index) => ({
            field: `field${String(index)}`,
            shown: false,
          })),
        }),
      ),
    ).toEqual([`changes must have at most ${String(AUDIT_CHANGES_MAX)} fields.`]);
  });

  it('refuses an entry without who, what or how it ended', () => {
    expect(
      messages(
        entry({
          actor: { accountId: 'acc-1', app: 'seller', sessionId: 's', role: 'r', personId: '' },
        }),
      ),
    ).toEqual(['actor.personId must not be empty.']);
    expect(
      messages(
        entry({
          actor: {
            accountId: 'acc-1',
            personId: 'per-1',
            role: 'r',
            app: 'shop',
            sessionId: 's',
          },
        }),
      ),
    ).toEqual(['actor.app must be an app of the list.']);
    expect(messages(entry({ result: 'maybe' }))).toEqual(['result must be succeeded or denied.']);
    expect(messages(entry({ scope: { type: 'planet' } }))).toEqual([
      'scope.type must be a scope type.',
    ]);
    expect(messages(entry({ target: { type: 'product' } }))).toEqual(['target.id is required.']);
    expect(messages(entry({ reason: '' }))).toEqual(['reason must not be empty.']);
    expect(messages(entry({ ip: 'x'.repeat(65) }))).toEqual(['ip must be at most 64 characters.']);
    expect(messages(entry({ browser: 'x'.repeat(513) }))).toEqual([
      'browser must be at most 512 characters.',
    ]);
    const actor = {
      accountId: 'acc-1',
      personId: 'per-1',
      role: 'seller-owner',
      app: 'seller',
      sessionId: 'ses-1',
    };
    expect(messages(entry({ actor: { ...actor, accountId: 'a'.repeat(65) } }))).toEqual([
      'actor.accountId must be at most 64 characters.',
    ]);
    expect(messages(entry({ actor: { ...actor, role: '' } }))).toEqual([
      'actor.role must not be empty.',
    ]);
    expect(messages(entry({ actor: { ...actor, sessionId: undefined } }))).toEqual([
      'actor.sessionId is required.',
    ]);
    expect(messages(entry({ actor: { ...actor, deviceId: 'dev-1' } }))).toEqual([
      'actor must be { accountId, personId, role, app, sessionId }.',
    ]);
    expect(messages(entry({ scope: { type: 'seller', id: '' } }))).toEqual([
      'scope.id must not be empty.',
    ]);
    expect(messages(entry({ scope: { type: 'seller', id: 's', name: 'x' } }))).toEqual([
      'scope must be { type, id }.',
    ]);
    expect(messages(entry({ target: { type: '', id: 'prd-1' } }))).toEqual([
      'target.type must not be empty.',
    ]);
    expect(messages(entry({ target: { type: 'product', id: 'prd-1', name: 'x' } }))).toEqual([
      'target must be { type, id }.',
    ]);
    expect(messages(entry({ reason: 5 }))).toEqual(['reason must be text.']);
    expect(messages(entry({ reason: 'r'.repeat(501) }))).toEqual([
      'reason must be at most 500 characters.',
    ]);
    expect(messages(entry({ ip: 5 }))).toEqual(['ip must be text.']);
    expect(messages(entry({ ip: '' }))).toEqual(['ip must not be empty.']);
    expect(messages(entry({ browser: 5 }))).toEqual(['browser must be text.']);
    expect(messages(entry({ browser: '' }))).toEqual(['browser must not be empty.']);
    expect(messages(entry({ requestId: '' }))).toEqual(['requestId must not be empty.']);
    expect(messages(entry({ extra: true }))).toEqual([
      'The data of catalog.audit.recorded has only action, actor, target, scope, changes, reason, result, ip, browser, requestId.',
    ]);
  });

  it('every producer of the list has its own event', () => {
    const services = AUDIT_PRODUCERS.map((producer) => producer.service);
    expect(new Set(services).size).toBe(services.length);
    for (const producer of AUDIT_PRODUCERS) {
      expect(producer.event.type).toBe(`${producer.service}.audit.recorded`);
    }
    expect(Object.isFrozen(AUDIT_PRODUCERS)).toBe(true);
  });
});

describe('auditChanges: what changed, shown or hidden (D-486 rule 4)', () => {
  it('shows a field of the list with its value before and after, and only names the others', () => {
    const { priceChanged } = fixtures();
    expect(
      auditChanges(
        priceChanged,
        { pricePaise: 49_900, mrpPaise: 59_900, note: 'old', status: 'live' },
        { pricePaise: 45_900, mrpPaise: 59_900, note: 'new', status: 'live' },
      ),
    ).toEqual([
      { field: 'note', shown: false },
      { field: 'pricePaise', shown: true, before: 49_900, after: 45_900 },
    ]);
  });

  it('a thing made or removed has null on the other side, and a missing field is null', () => {
    const { priceChanged } = fixtures();
    expect(auditChanges(priceChanged, null, { status: 'draft', pricePaise: 100 })).toEqual([
      { field: 'pricePaise', shown: true, before: null, after: 100 },
      { field: 'status', shown: true, before: null, after: 'draft' },
    ]);
    expect(auditChanges(priceChanged, { status: 'live', tags: ['a'] }, null)).toEqual([
      { field: 'status', shown: true, before: 'live', after: null },
      { field: 'tags', shown: false },
    ]);
    expect(auditChanges(priceChanged, { status: undefined }, { status: null })).toEqual([]);
    expect(auditChanges(priceChanged, null, null)).toEqual([]);
  });

  it('a value that is the same, in any order of keys, is not a change', () => {
    const { priceChanged } = fixtures();
    expect(
      auditChanges(
        priceChanged,
        { meta: { b: 1, a: [1, { y: 2, x: 1 }] }, at: new Date('2026-12-03T00:00:00.000Z') },
        { meta: { a: [1, { x: 1, y: 2 }], b: 1 }, at: new Date('2026-12-03T00:00:00.000Z') },
      ),
    ).toEqual([]);
    expect(auditChanges(priceChanged, { meta: { a: [1, 2] } }, { meta: { a: [2, 1] } })).toEqual([
      { field: 'meta', shown: false },
    ]);
  });

  it('a date shown is its UTC text; true and false are shown as they are', () => {
    const shows = defineAuditActions('catalog', {
      'product.scheduled': { description: 'x', shown: ['liveFrom', 'featured'] },
    }).actions.get('catalog.product.scheduled');
    if (shows === undefined) throw new Error('missing');
    expect(
      auditChanges(
        shows,
        { liveFrom: new Date('2026-12-03T00:00:00.000Z'), featured: false },
        { liveFrom: new Date('2026-12-04T00:00:00.000Z'), featured: true },
      ),
    ).toEqual([
      { field: 'featured', shown: true, before: false, after: true },
      {
        field: 'liveFrom',
        shown: true,
        before: '2026-12-03T00:00:00.000Z',
        after: '2026-12-04T00:00:00.000Z',
      },
    ]);
  });

  it('a shown field whose value is not plain stops the producer, so it is never kept', () => {
    const { priceChanged } = fixtures();
    const notPlain = `The shown field status of catalog.product.priceChanged is not short text, a number, true or false: show a plain value.`;
    expect(() => auditChanges(priceChanged, { status: 'a' }, { status: { x: 1 } })).toThrow(
      notPlain,
    );
    expect(() => auditChanges(priceChanged, { status: 'a' }, { status: Number.NaN })).toThrow(
      notPlain,
    );
    expect(() => auditChanges(priceChanged, { status: 'a' }, { status: ['live'] })).toThrow(
      notPlain,
    );
    expect(() =>
      auditChanges(
        priceChanged,
        { status: 'a' },
        { status: 'x'.repeat(AUDIT_VALUE_MAX_LENGTH + 1) },
      ),
    ).toThrow(notPlain);
    expect(
      auditChanges(priceChanged, { status: 'a' }, { status: 'x'.repeat(AUDIT_VALUE_MAX_LENGTH) }),
    ).toEqual([
      { field: 'status', shown: true, before: 'a', after: 'x'.repeat(AUDIT_VALUE_MAX_LENGTH) },
    ]);
  });
});
