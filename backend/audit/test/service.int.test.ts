import { randomUUID } from 'node:crypto';

import {
  DEAD_LETTERS_COLLECTION,
  PROCESSED_EVENTS_COLLECTION,
  RETRY_DELAYS_MS,
  type OpsAlert,
} from '@beautinique/backend-events';
import {
  createMongoClient,
  MIGRATIONS_COLLECTION,
  releasedFingerprint,
} from '@beautinique/backend-mongo';
import type { ReadinessCheck } from '@beautinique/backend-server-kit';
import { AppError, createFacadeClient, inProcessTransport } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { Collection, MongoClient, type Db, type Document } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import {
  AUDIT_ENTRIES,
  auditCollections,
  SECURITY_EVENT_TTL_DAYS,
  SECURITY_EVENTS,
} from '../src/collections.ts';
import { contentHashOf, entryOfDenied, withHash, type AuditEntry } from '../src/entries.ts';
import { auditFacade } from '../src/facade.ts';
import { releaseAuditSchema } from '../src/release.ts';
import { AUDIT_APP_PRIVILEGES, auditAppPrivileges } from '../src/role.ts';
import {
  COUNT_FLUSH_MS,
  createAuditService,
  RETRY_AFTER_SECONDS,
  WRITES_QUIET_MS,
  type AuditService,
} from '../src/service.ts';
import {
  catalogAudit,
  actionRecord,
  deniedCall,
  delivery,
  memoryLogger,
  notifyFake,
  recordedEvent,
  securityEvent,
} from './utils/fixtures.ts';
import { closedMongoDoor } from './utils/mongo-door.ts';
import { HELD_TTL_SECONDS, holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('service.int.test.ts');
const clock = createFakeClock(new Date('2026-12-03T09:02:30.000Z'));

/** Each part of `/ready` of one service, by name. */
const readyOf = async (service: {
  readiness: readonly ReadinessCheck[];
}): Promise<Record<string, boolean>> =>
  Object.fromEntries(
    await Promise.all(
      service.readiness.map(async ({ name, check }): Promise<[string, boolean]> => [
        name,
        await check(),
      ]),
    ),
  );

/** The laptop's release as `migrations` keeps it: only the record, so no TTL starts here. */
const markReleased = (db: Db, fingerprint: string) =>
  db
    .collection<{ _id: string; at: Date; fingerprint: string }>(MIGRATIONS_COLLECTION)
    .insertOne({ _id: 'schema', at: clock.now(), fingerprint });
const call = { actor: undefined, requestId: 'req-call' };

// An entry as it was read: its hash, and what the hash is of.
function partsOf(entry: Document): { contentHash: unknown; content: Document } {
  const content: Document = { ...entry };
  const contentHash: unknown = content['contentHash'];
  delete content['_id'];
  delete content['contentHash'];
  return { contentHash, content };
}

describe.skipIf(!runs)(
  'the audit service on the real MongoDB (docs/tasks/05-audit/TASK.md)',
  () => {
    const suffix = randomUUID().slice(0, 8);
    const dbName = `bq_test_audit_${suffix}`;
    const bareDbName = `bq_test_audit_bare_${suffix}`;
    const beatDbName = `bq_test_audit_beat_${suffix}`;
    const brokenDbName = `bq_test_audit_broken_${suffix}`;
    const fullDbName = `bq_test_audit_full_${suffix}`;
    const sleptDbName = `bq_test_audit_slept_${suffix}`;
    const owedDbName = `bq_test_audit_owed_${suffix}`;
    const jobDbName = `bq_test_audit_job_${suffix}`;
    const quietDbName = `bq_test_audit_quiet_${suffix}`;
    const roleName = `bqAuditApp_${suffix}`;
    const userName = `bq_audit_app_${suffix}`;
    let admin: MongoClient;
    let releasedTtls: Record<string, number> = {};

    const open = (
      name = dbName,
      {
        failingNotify = false,
        client = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-audit', maxPoolSize: 3 }),
        chainClient = client,
      }: { failingNotify?: boolean; client?: MongoClient; chainClient?: MongoClient } = {},
    ) => {
      const logger = memoryLogger();
      const notify = notifyFake(failingNotify);
      const alerts: OpsAlert[] = [];
      let work: (() => void) | undefined;
      const service = createAuditService({
        client,
        chainClient,
        dbName: name,
        clock,
        logger,
        facades: notify.facades,
        alert: (alert) => {
          alerts.push(alert);
        },
        actorOf: () => undefined,
        producers: [catalogAudit],
        tickMs: 3_600_000,
        bootDelayMs: 3_600_000,
        every: (ms, given) => {
          expect(ms).toBe(COUNT_FLUSH_MS);
          work = given;
          return () => {
            work = undefined;
          };
        },
      });
      return { service, logger, notify, alerts, tick: () => work?.() };
    };
    const auditOf = (service: AuditService) => {
      const [binding] = service.facades;
      return createFacadeClient(
        auditFacade,
        inProcessTransport(auditFacade, binding?.implementation as never),
      );
    };
    const entriesOf = async (name = dbName) =>
      (await admin.db(name).collection(AUDIT_ENTRIES).find().toArray()) as Document[];
    const securityOf = async (name = dbName) =>
      (await admin.db(name).collection(SECURITY_EVENTS).find().toArray()) as Document[];
    const inbox = (service: AuditService) => {
      const [first] = service.inboxes ?? [];
      if (first === undefined) throw new Error('The audit service has no inbox.');
      return first;
    };

    beforeAll(async () => {
      admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-audit-admin', maxPoolSize: 3 });
      for (const name of [dbName, brokenDbName]) {
        await releaseAuditSchema(
          { where: 'development', uri: MONGO_URI, dbName: name },
          { clock, owner: 'test' },
        );
      }
      // The fake clock's records pass their TTL by the wall clock: only this file takes them.
      releasedTtls = await holdTtls(admin.db(dbName));
      await holdTtls(admin.db(brokenDbName));
      // Audit cannot write here: every new entry and security event fails its validator.
      for (const collection of [AUDIT_ENTRIES, SECURITY_EVENTS]) {
        await admin.db(brokenDbName).command({
          collMod: collection,
          validator: { $jsonSchema: { bsonType: 'object', required: ['neverThere'] } },
        });
      }
    });

    afterAll(async () => {
      await admin
        .db(dbName)
        .command({ dropUser: userName })
        .catch(() => undefined);
      await admin
        .db(dbName)
        .command({ dropRole: roleName })
        .catch(() => undefined);
      for (const name of [
        dbName,
        bareDbName,
        beatDbName,
        brokenDbName,
        fullDbName,
        sleptDbName,
        owedDbName,
        jobDbName,
        quietDbName,
      ]) {
        await admin.db(name).dropDatabase();
      }
      await admin.close();
    });

    test('D-400: the release step makes the entries and the security events with a 1 year TTL; again, nothing', async () => {
      const indexes = (await admin
        .db(dbName)
        .collection(SECURITY_EVENTS)
        .listIndexes()
        .toArray()) as Document[];
      expect(indexes.find((index) => index['name'] === 'recordedAt_ttl')).toMatchObject({
        key: { recordedAt: 1 },
        expireAfterSeconds: HELD_TTL_SECONDS,
      });
      expect(releasedTtls[`${SECURITY_EVENTS}.recordedAt_ttl`]).toBe(
        SECURITY_EVENT_TTL_DAYS * 24 * 60 * 60,
      );
      expect(await releasedFingerprint(admin.db(dbName))).toBe(auditCollections.fingerprint);
      const again = await releaseAuditSchema(
        { where: 'development', uri: MONGO_URI, dbName },
        { clock, owner: 'test' },
      );
      expect(again.changes).toEqual([]);
    });

    test("AC-AUDIT-3: the app user's role is made from the one list: insert and find only on the entries", async () => {
      const db = admin.db(dbName);
      await db.command({ createRole: roleName, privileges: auditAppPrivileges(dbName), roles: [] });
      await db.command({
        createUser: userName,
        pwd: randomUUID(),
        roles: [{ role: roleName, db: dbName }],
      });
      const info = (await db.command({ rolesInfo: roleName, showPrivileges: true })) as {
        roles: { privileges: { resource: { collection: string }; actions: string[] }[] }[];
      };
      const held = Object.fromEntries(
        (info.roles[0]?.privileges ?? []).map((privilege) => [
          privilege.resource.collection,
          [...privilege.actions].sort(),
        ]),
      );
      expect(held).toEqual(
        Object.fromEntries(
          Object.entries(AUDIT_APP_PRIVILEGES).map(([name, actions]) => [
            name,
            [...actions].sort(),
          ]),
        ),
      );
      for (const name of [AUDIT_ENTRIES, 'audit_days', 'audit_chunks', SECURITY_EVENTS]) {
        expect(held[name]).toEqual(['find', 'insert']);
      }
      const users = (await db.command({ usersInfo: userName })) as {
        users: { roles: { role: string; db: string }[] }[];
      };
      expect(users.users[0]?.roles).toEqual([{ role: roleName, db: dbName }]);
    });

    test('an audited action of a producer is one entry with its hash, however often it comes', async () => {
      const { service } = open();
      await service.start();
      const event = recordedEvent({ eventId: 'evt-once' });

      expect(await inbox(service).receive(delivery(event))).toBe('delivered');
      expect(await inbox(service).receive(delivery(event, 2))).toBe('delivered');
      await service.stop();

      const found = (await entriesOf()).filter((entry) => entry['eventId'] === 'evt-once');
      expect(found).toHaveLength(1);
      const [entry] = found as [Document];
      const { contentHash, content } = partsOf(entry);
      expect(content).toMatchObject({
        service: 'catalog',
        action: 'catalog.product.priceChanged',
        actor: { accountId: 'acc-1', personId: 'per-1', role: 'seller-owner' },
        scope: { type: 'seller', id: 'sel-1' },
        changes: [
          { field: 'pricePaise', shown: true, before: 49_900, after: 45_900 },
          { field: 'note', shown: false },
        ],
        result: 'succeeded',
        occurredAt: new Date('2026-12-03T09:00:00.000Z'),
        recordedAt: clock.now(),
      });
      expect(contentHash).toBe(contentHashOf(content as unknown as AuditEntry));
    });

    test('D-486 rules 3 and 4: an action of no list, a hidden value shown or another actor is no entry, and at last a dead letter', async () => {
      const { service, alerts } = open();
      await service.start();
      const unknown = recordedEvent({
        eventId: 'evt-unknown',
        data: { action: 'catalog.product.deleted' },
      });
      const shown = recordedEvent({
        eventId: 'evt-shown',
        data: { changes: [{ field: 'note', shown: true, before: 'a', after: 'b' }] },
      });
      const other = recordedEvent({ eventId: 'evt-other', actorId: 'acc-9' });

      expect(await inbox(service).receive(delivery(unknown))).toBe('failed');
      expect(await inbox(service).receive(delivery(shown))).toBe('failed');
      expect(await inbox(service).receive(delivery(other))).toBe('failed');
      expect(await inbox(service).receive(delivery(other, 5, 5))).toBe('dead');
      await service.stop();

      const ids = (await entriesOf()).map((entry) => entry['eventId'] as unknown);
      expect(ids).not.toContain('evt-unknown');
      expect(ids).not.toContain('evt-shown');
      expect(ids).not.toContain('evt-other');
      expect(alerts).toEqual([
        expect.objectContaining({ kind: 'events.deadLetter', severity: 2, service: 'audit' }),
      ]);
    });

    test('AC-AUDIT-2: a denied call is an entry, written in the call', async () => {
      const { service } = open();
      await service.start();
      expect(
        await auditOf(service).recordDenied(deniedCall({ requestId: 'req-denied' }), call),
      ).toBe(null);
      await service.stop();

      const [entry] = (await entriesOf()).filter(
        (found) => found['requestId'] === 'req-denied',
      ) as [Document];
      expect(entry).toMatchObject({
        eventId: null,
        service: 'commerce',
        action: 'commerce.order.list',
        permission: 'commerce.order.read',
        actor: { accountId: 'acc-2', personId: 'per-2', role: null },
        result: 'denied',
        recordedAt: clock.now(),
      });
      const { contentHash, content } = partsOf(entry);
      expect(contentHash).toBe(contentHashOf(content as unknown as AuditEntry));
    });

    test("D-508: the gateway's own work is an entry of the gateway, written in the call", async () => {
      const { service } = open();
      await service.start();
      expect(await auditOf(service).recordAction(actionRecord(), call)).toBe(null);
      await service.stop();

      const [entry] = (await entriesOf()).filter((found) => found['requestId'] === 'req-ops') as [
        Document,
      ];
      expect(entry).toMatchObject({
        eventId: null,
        service: 'gateway',
        action: 'gateway.deadLetter.retried',
        permission: null,
        actor: { accountId: 'acc-1', role: 'master' },
        target: { type: 'deadLetter', id: 'a'.repeat(24) },
        scope: { type: 'global' },
        result: 'succeeded',
        recordedAt: clock.now(),
      });
      const { contentHash, content } = partsOf(entry);
      expect(contentHash).toBe(contentHashOf(content as unknown as AuditEntry));
    });

    test('SR-100 rule 2: a single security event is its own record; the counted ones are one a minute', async () => {
      const { service, tick } = open();
      await service.start();
      const audit = auditOf(service);
      await audit.recordSecurity(securityEvent({ kind: 'identity.session.revoked' }), call);
      for (let index = 0; index < 1_000; index += 1) {
        await audit.countSecurity(securityEvent({ at: '2026-12-03T09:02:15.000Z' }), call);
      }
      // Not yet: its minute has not ended.
      tick();
      expect((await securityOf()).filter((record) => record['counted'] === true)).toEqual([]);

      clock.set(new Date('2026-12-03T09:03:00.000Z'));
      tick();
      await vi.waitFor(async () => {
        expect((await securityOf()).filter((record) => record['counted'] === true)).toHaveLength(1);
      });
      await audit.countSecurity(securityEvent({ at: '2026-12-03T09:03:05.000Z' }), call);
      await service.stop();
      clock.set(new Date('2026-12-03T09:02:30.000Z'));

      const records = await securityOf();
      expect(records.find((record) => record['counted'] === false)).toMatchObject({
        kind: 'identity.session.revoked',
        count: 1,
        ip: '2001:db8:1:2:3:4:5:6',
        requestId: 'req-3',
      });
      expect(
        records
          .filter((record) => record['counted'] === true)
          .map((record) => [record['count'], record['ip'], record['browser']] as unknown[]),
      ).toEqual([
        [1_000, '2001:db8:1:2::/64', null],
        [1, '2001:db8:1:2::/64', null],
      ]);
    });

    test('SR-100 rule 4: when audit cannot write, the event waits with no dead letter, the call is a 503, and a severity 1 alert goes', async () => {
      const { service, logger, notify, alerts } = open(brokenDbName);
      await service.start();
      const event = recordedEvent({ eventId: 'evt-broken' });

      expect(await inbox(service).receive(delivery(event, 5, 5))).toBe('unavailable');
      const denied = await auditOf(service)
        .recordDenied(deniedCall(), call)
        .catch((thrown: unknown) => thrown);
      expect(denied).toBeInstanceOf(AppError);
      expect(denied).toMatchObject({
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        retryAfterSeconds: RETRY_AFTER_SECONDS,
      });
      await expect(auditOf(service).recordSecurity(securityEvent(), call)).rejects.toMatchObject({
        status: 503,
      });
      await vi.waitFor(() => {
        expect(notify.raised).toHaveLength(3);
      });
      await service.stop();

      expect(alerts).toEqual([]);
      expect(await admin.db(brokenDbName).collection('dead_letters').countDocuments()).toBe(0);
      expect(notify.raised).toEqual([
        { kind: 'audit.write.failed', service: 'audit', key: 'entry', details: { what: 'entry' } },
        {
          kind: 'audit.write.failed',
          service: 'audit',
          key: 'denied',
          details: { what: 'denied' },
        },
        {
          kind: 'audit.write.failed',
          service: 'audit',
          key: 'security',
          details: { what: 'security' },
        },
      ]);
      expect(logger.errors.map((line) => line.message)).toEqual([
        'Audit could not write.',
        'Audit could not write.',
        'Audit could not write.',
      ]);
    });

    test('SR-100 rule 4: a cluster that refuses every write: the events wait, no try counts, and the alert goes', async () => {
      await releaseAuditSchema(
        { where: 'development', uri: MONGO_URI, dbName: fullDbName },
        { clock, owner: 'test' },
      );
      const full = admin.db(fullDbName);
      await holdTtls(full);
      // As a full cluster: each new record of these is refused.
      const refuse = (collection: string) =>
        full.command({
          collMod: collection,
          validator: { $jsonSchema: { bsonType: 'object', required: ['neverThere'] } },
        });
      await refuse(DEAD_LETTERS_COLLECTION);
      const { service, logger, notify, alerts } = open(fullDbName);
      await service.start();
      // An event that audit will never take, on its last try: its dead letter is refused.
      const other = recordedEvent({ eventId: 'evt-full-other', actorId: 'acc-9' });
      expect(await inbox(service).receive(delivery(other, 4))).toBe('failed');
      expect(notify.raised).toEqual([]);
      expect(await inbox(service).receive(delivery(other, 5))).toBe('unavailable');

      await refuse(PROCESSED_EVENTS_COLLECTION);
      const event = recordedEvent({ eventId: 'evt-full' });
      expect(await inbox(service).receive(delivery(event, 1))).toBe('unavailable');
      expect(await inbox(service).receive(delivery(event, 5))).toBe('unavailable');
      await service.stop();

      const raised = {
        kind: 'audit.write.failed',
        service: 'audit',
        key: 'entry',
        details: { what: 'entry' },
      };
      expect(notify.raised).toEqual([raised, raised, raised]);
      expect(logger.errors.map((line) => line.message)).toEqual([
        'Audit could not write.',
        'Audit could not write.',
        'Audit could not write.',
      ]);
      expect(alerts).toEqual([]);
      expect(await full.collection(DEAD_LETTERS_COLLECTION).countDocuments()).toBe(0);
    });

    test('a database not at this release: the start says so and raises an alert, /ready says so until the release (QA-Q-14), and the release ends the alert; at it, no alert', async () => {
      const bare = open(bareDbName);
      await bare.service.start();
      await vi.waitFor(() => {
        expect(bare.notify.raised).toHaveLength(1);
      });
      expect(await readyOf(bare.service)).toMatchObject({
        'mongo:audit': true,
        'schema:audit': false,
      });
      // The laptop's release while it runs: ready from then on, with no restart, and the alert ends.
      await markReleased(admin.db(bareDbName), auditCollections.fingerprint);
      expect(await readyOf(bare.service)).toMatchObject({
        'mongo:audit': true,
        'schema:audit': true,
      });
      // A second read resolves nothing again.
      await readyOf(bare.service);
      expect(bare.notify.resolved).toEqual([
        { kind: 'audit.schema.mismatch', service: 'audit', key: 'fingerprint' },
      ]);
      await bare.service.stop();
      expect(bare.logger.errors).toEqual([
        expect.objectContaining({
          message: expect.stringContaining('npm run db:release -- audit') as string,
          fields: { released: 'none', planned: auditCollections.fingerprint },
        }),
      ]);
      expect(bare.notify.raised).toEqual([
        {
          kind: 'audit.schema.mismatch',
          service: 'audit',
          key: 'fingerprint',
          details: { what: 'fingerprint' },
        },
      ]);

      const released = open();
      await released.service.start();
      expect(await readyOf(released.service)).toEqual({
        'mongo:audit': true,
        'schema:audit': true,
        'ticker:audit': true,
      });
      await released.service.stop();
      expect(released.logger.errors).toEqual([]);
      expect(released.notify.raised).toEqual([]);
      // At it from the start: an older process's alert, if one is open, ends.
      expect(released.notify.resolved).toEqual([
        { kind: 'audit.schema.mismatch', service: 'audit', key: 'fingerprint' },
      ]);
    });

    test("the 10 s beat finds the laptop's release too: a read that fails waits for the next beat, and a notify out of reach is a log line", async () => {
      const beat = open(beatDbName, { failingNotify: true });
      await beat.service.start();
      await markReleased(admin.db(beatDbName), auditCollections.fingerprint);

      // The database out of reach at one beat: nothing said, and still not at the schema.
      const read = vi
        .spyOn(Collection.prototype, 'findOne')
        .mockRejectedValueOnce(new Error('the database is out of reach'));
      beat.tick();
      await vi.waitFor(() => {
        expect(read).toHaveBeenCalled();
      });
      read.mockRestore();

      // The next beat reads the release; notify does not answer the resolve.
      beat.tick();
      await vi.waitFor(() => {
        expect(beat.logger.errors.map(({ message }) => message)).toContain(
          'An alert of audit could not be resolved.',
        );
      });
      expect(await readyOf(beat.service)).toMatchObject({ 'schema:audit': true });
      await beat.service.stop();
      expect(beat.logger.errors.map(({ message }) => message)).toEqual([
        'The audit database is not at the schema of this release: run `npm run db:release -- audit` from the laptop (D-400).',
        'An alert of audit could not be raised.',
        'An alert of audit could not be resolved.',
      ]);
    });

    test('an alert raised outside a job that notify does not take is told again at the next beat, and the last word stands', async () => {
      const { service, notify, tick } = open(owedDbName, { failingNotify: true });
      const mismatch = { kind: 'audit.schema.mismatch', service: 'audit', key: 'fingerprint' };
      const taken = async (list: readonly unknown[], count: number) => {
        await vi.waitFor(() => {
          tick();
          expect(list).toHaveLength(count);
        });
      };
      await service.start();
      try {
        expect(notify.raised).toEqual([]);
        notify.state.takes = () => true;
        await taken(notify.raised, 1);
        expect(notify.raised).toEqual([{ ...mismatch, details: { what: 'fingerprint' } }]);

        // The release, while notify is away again: its "put right" waits too.
        notify.state.takes = () => false;
        await markReleased(admin.db(owedDbName), auditCollections.fingerprint);
        await vi.waitFor(async () => {
          tick();
          expect(await readyOf(service)).toMatchObject({ 'schema:audit': true });
        });
        expect(notify.resolved).toEqual([]);
        notify.state.takes = () => true;
        await taken(notify.resolved, 1);
        expect(notify.resolved).toEqual([mismatch]);
      } finally {
        await service.stop();
      }
      expect(notify.raised).toHaveLength(1);
    });

    test('SR-100 rule 4: the alert that audit cannot write waits for notify too', async () => {
      const { service, notify, tick } = open(brokenDbName, { failingNotify: true });
      await service.start();
      try {
        await expect(auditOf(service).recordDenied(deniedCall(), call)).rejects.toMatchObject({
          status: 503,
        });
        notify.state.takes = () => true;
        await vi.waitFor(() => {
          tick();
          expect(notify.raised).toEqual([
            {
              kind: 'audit.write.failed',
              service: 'audit',
              key: 'denied',
              details: { what: 'denied' },
            },
          ]);
        });
      } finally {
        await service.stop();
      }
    });

    test('D-544: "audit cannot write" is put right by a good write once none has failed for 10 minutes', async () => {
      const db = admin.db(quietDbName);
      await releaseAuditSchema(
        { where: 'development', uri: MONGO_URI, dbName: quietDbName },
        { clock, owner: 'test' },
      );
      await holdTtls(db);
      // One event's entry is refused each time, while the others are taken.
      const refuseOne = { eventId: { not: { enum: ['evt-refused'] } } };
      await db.command({
        collMod: AUDIT_ENTRIES,
        validator: { $jsonSchema: { bsonType: 'object', properties: refuseOne } },
      });
      const began = clock.now();
      const { service, notify } = open(quietDbName);
      const keys = (list: readonly unknown[]) =>
        (list as { kind: string; key: string }[])
          .filter(({ kind }) => kind === 'audit.write.failed')
          .map(({ key }) => key);
      const refused = () =>
        inbox(service).receive(delivery(recordedEvent({ eventId: 'evt-refused' }), 1, 5));
      const taken = () =>
        inbox(service).receive(delivery(recordedEvent({ eventId: randomUUID() })));
      const putRight = (expected: readonly string[]) =>
        vi.waitFor(() => {
          expect(keys(notify.resolved)).toEqual(expected);
        });
      await service.start();
      try {
        // The event comes back every minute, and another is written after it: its alert stays as it
        // is. The two others may be open since an older process: 10 minutes after the start they go.
        for (let minute = 0; minute < 15; minute += 1) {
          expect(await refused()).toBe('unavailable');
          expect(await taken()).toBe('delivered');
          await auditOf(service).recordSecurity(securityEvent(), call);
          expect(keys(notify.resolved)).toEqual(minute < 10 ? [] : ['denied', 'security']);
          clock.advance(60_000);
        }
        expect(keys(notify.raised)).toEqual(Array(15).fill('entry'));

        // It is written at last: the first good write 10 minutes after its last failure says so, once.
        await db.command({ collMod: AUDIT_ENTRIES, validator: {} });
        expect(await refused()).toBe('delivered');
        clock.advance(WRITES_QUIET_MS - 60_001);
        await auditOf(service).recordDenied(deniedCall(), call);
        await putRight(['denied', 'security']);
        clock.advance(1);
        await auditOf(service).recordDenied(deniedCall(), call);
        expect(await taken()).toBe('delivered');
        await putRight(['denied', 'security', 'entry']);
      } finally {
        await service.stop();
        clock.set(began);
      }
    });

    test('a database out of reach at the start: a beat after it is back connects both clients, and the entries are written', async () => {
      const door = await closedMongoDoor();
      const clientOf = () => new MongoClient(door.uri, { serverSelectionTimeoutMS: 300 });
      const [client, chainClient] = [clientOf(), clientOf()];
      const late = open(dbName, { client, chainClient });
      const denied = () =>
        auditOf(late.service).recordDenied(deniedCall({ requestId: 'req-late' }), call);
      try {
        await late.service.start();
        expect(late.logger.errors.map(({ message }) => message)).toEqual([
          'The schema of the audit database could not be checked.',
        ]);
        await expect(denied()).rejects.toMatchObject({ status: 503 });

        door.open();
        await vi.waitFor(
          () => {
            late.tick();
            expect(late.notify.resolved).toHaveLength(1);
          },
          { timeout: 5_000 },
        );

        expect(await readyOf(late.service)).toEqual({
          'mongo:audit': true,
          'schema:audit': true,
          'ticker:audit': true,
        });
        expect(await denied()).toBeNull();
        expect(await late.service.chain.firstDay()).toBeUndefined();
      } finally {
        await late.service.stop();
        await door.stop();
      }
    });

    test('a check of /ready after the stop does not open the client again', async () => {
      const bare = open(`${bareDbName}_stopped`);
      await bare.service.start();
      await bare.service.stop();
      const connects = vi.spyOn(MongoClient.prototype, 'connect');
      try {
        await expect(readyOf(bare.service)).rejects.toThrow();
        expect(connects).not.toHaveBeenCalled();
      } finally {
        connects.mockRestore();
      }
    });

    test('D-486 rules 6 to 8: the ticker closes yesterday, anchors it on logs and tells the owner', async () => {
      const { service, notify } = open();
      await service.start();
      try {
        await service.tick();
      } finally {
        await service.stop();
      }

      // Every entry here is of 3 Dec (IST), so the chain begins with the day before it.
      const days = await admin
        .db(dbName)
        .collection('audit_days')
        .find({}, { projection: { _id: 0, day: 1, count: 1 } })
        .toArray();
      expect(days).toEqual([{ day: '2026-12-02', count: 0 }]);
      expect([...notify.anchors.keys()]).toEqual(['2026-12-02']);
      const kinds = notify.raised.map((alert) => (alert as { kind: string }).kind);
      expect(kinds).toEqual(['audit.day.summary']);
    });

    test('SR-100 rule 1: after a sleep the check waits for a close that is late, and raises nothing; a close given up is a missing day', async () => {
      await releaseAuditSchema(
        { where: 'development', uri: MONGO_URI, dbName: sleptDbName },
        { clock, owner: 'test' },
      );
      const slept = admin.db(sleptDbName);
      await holdTtls(slept);
      const closing = async (allowed: boolean) => {
        await slept.command({
          collMod: 'audit_days',
          validationAction: allowed ? 'warn' : 'error',
        });
      };
      await slept.command({
        collMod: 'audit_days',
        validator: { $jsonSchema: { bsonType: 'object', required: ['neverThere'] } },
        validationAction: 'warn',
      });
      const days = async () =>
        (
          await slept
            .collection('audit_days')
            .find({}, { projection: { _id: 0, day: 1 } })
            .sort({ day: 1 })
            .toArray()
        ).map((record) => record['day'] as unknown);
      const { service, notify, alerts } = open(sleptDbName);
      const broken = () =>
        notify.raised.filter((alert) => (alert as { kind: string }).kind === 'audit.chain.broken');
      await service.start();
      try {
        // A new audit: its first entry is of today, and its first tick closes yesterday.
        await auditOf(service).recordDenied(deniedCall(), call);
        await service.tick();
        expect(await days()).toEqual(['2026-12-02']);

        // Awake again on the third day after, with a close that fails at first.
        clock.set(new Date('2026-12-06T04:00:00.000Z'));
        await closing(false);
        await service.tick();
        expect(await days()).toEqual(['2026-12-02']);
        await closing(true);
        clock.advance(60_000);
        await service.tick();
        expect(await days()).toEqual(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
        expect(broken()).toEqual([]);
        expect(await slept.collection('timers').countDocuments({ status: 'done' })).toBe(12);

        // The next day's close fails all its tries: then the check that waited says what is missing.
        clock.set(new Date('2026-12-07T04:00:00.000Z'));
        await closing(false);
        for (const wait of RETRY_DELAYS_MS) {
          await service.tick();
          clock.advance(wait);
        }
        expect(broken()).toEqual([]);
        await service.tick();
        expect(alerts.map(({ kind, details }) => [kind, details['ref']])).toEqual([
          ['events.timerFailed', '2026-12-06'],
        ]);
        clock.advance(60_000);
        await service.tick();
        expect(broken()).toEqual([
          {
            kind: 'audit.chain.broken',
            service: 'audit',
            key: '2026-12-06',
            details: { day: '2026-12-06', what: 'missing', problems: 1 },
          },
        ]);
      } finally {
        await service.stop();
        clock.set(new Date('2026-12-03T09:02:30.000Z'));
      }
    });

    test('SR-100 rule 1: an alert of the chain that notify does not take: its job tries again until it is taken, and then no more', async () => {
      await releaseAuditSchema(
        { where: 'development', uri: MONGO_URI, dbName: jobDbName },
        { clock, owner: 'test' },
      );
      const db = admin.db(jobDbName);
      await holdTtls(db);
      const entry = withHash(entryOfDenied(deniedCall(), new Date('2026-12-02T06:00:00.000Z')));
      await db.collection(AUDIT_ENTRIES).insertOne({ ...entry, ip: '198.51.100.1' });
      const { service, notify } = open(jobDbName, { failingNotify: true });
      const raised = () =>
        notify.raised.map((alert) => {
          const { kind, key } = alert as { kind: string; key: string };
          return `${kind} ${key}`;
        });
      const next = async () => {
        await service.tick();
        clock.advance(60_000);
      };
      await service.start();
      try {
        // The day is closed and anchored, and nobody was told of it.
        await next();
        expect([...notify.anchors.keys()]).toEqual(['2026-12-02']);
        expect(raised()).toEqual([]);

        notify.state.takes = (kind) => kind !== 'audit.chain.broken';
        await next();
        expect(raised()).toEqual(['audit.day.summary 2026-12-02']);

        notify.state.takes = () => true;
        const told = ['audit.day.summary 2026-12-02', 'audit.chain.broken 2026-12-02'];
        await next();
        expect(raised()).toEqual(told);
        await next();
        expect(raised()).toEqual(told);
        expect(await db.collection('timers').countDocuments({ status: 'done' })).toBe(3);
      } finally {
        await service.stop();
        clock.set(new Date('2026-12-03T09:02:30.000Z'));
      }
    });

    test('AC-LOGS-4, D-494: the probe counts the open dead letters and gives the pool wait', async () => {
      const { service } = open();
      await service.start();
      try {
        const before = await service.probe?.();
        expect(Object.keys(before ?? {}).sort()).toEqual(['dbPoolWaitMs', 'deadLetters']);
        expect(before?.dbPoolWaitMs).toBeGreaterThanOrEqual(0);
        const letters = before?.deadLetters ?? -1;
        expect(letters).toBeGreaterThanOrEqual(0);

        const other = recordedEvent({ eventId: 'evt-probe', actorId: 'acc-9' });
        expect(await inbox(service).receive(delivery(other, 5, 5))).toBe('dead');
        expect((await service.probe?.())?.deadLetters).toBe(letters + 1);

        // Dealt with, it is no longer counted.
        await admin
          .db(dbName)
          .collection(DEAD_LETTERS_COLLECTION)
          .updateOne({ eventId: 'evt-probe' }, { $set: { resolvedAt: clock.now() } });
        expect((await service.probe?.())?.deadLetters).toBe(letters);
      } finally {
        await service.stop();
      }
    });
  },
);
