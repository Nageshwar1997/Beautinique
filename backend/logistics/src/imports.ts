// The import of the location master (TASK 10 §3.1, D-528): an import is opened with its digest and
// its parts' count, its parts come one by one (each under 100 KB), its dry run runs as a job, and
// its apply, asked with a fresh code, runs as a job too and writes only what changed. One import is
// open at a time; the apply's audit entry carries the counts before and after (rule 3).
import {
  defineJob,
  type JobKind,
  type Outbox,
  type ServiceJobs,
} from '@beautinique/backend-events';
import {
  defineCollection,
  isDuplicateKey,
  timeOf,
  withTransaction,
  type CollectionSpec,
} from '@beautinique/backend-mongo';
import { AppError, notFound, type Actor } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  auditChanges,
  LOCATION_IMPORT_HOURS,
  LOCATION_IMPORT_STATUSES,
  LOCATION_IMPORTS_LISTED,
  locationDigest,
  logisticsAuditActions,
  logisticsErrors,
  type LocationDryRun,
  type LocationImport,
  type LocationImportStatus,
  type LocationPart,
  type LocationSummary,
} from '@beautinique/shared-contracts';
import {
  ObjectId,
  type AnyBulkWriteOperation,
  type Db,
  type Document,
  type MongoClient,
} from 'mongodb';

import {
  assembleParts,
  dryRun,
  placesInUseHit,
  samePincode,
  stateInFile,
  stateOfRows,
  type LocationRows,
  type MasterNow,
  type RowCounts,
} from './dry-run.ts';
import type { Areas } from './areas.ts';
import type { Legal } from './legal.ts';
import type { LogisticsLogger } from './logger.ts';
import {
  DISTRICTS,
  PINCODES,
  STATES,
  SUB_DISTRICTS,
  type DistrictRecord,
  type PincodeRecord,
  type StateRecord,
  type SubDistrictRecord,
} from './places.ts';
import { importedByState, stateUpdate } from './state-primaries.ts';
import { scheduleWaitlist, waitlistFollowsMaster } from './waitlist-store.ts';

export const LOCATION_IMPORTS = 'location_imports';
export const LOCATION_IMPORT_PARTS = 'location_import_parts';

const HOUR_MS = 3_600_000;
/** How long a part is kept: the import's hours, and again from its dry run, so an apply still finds it. */
const PART_KEEP_MS = (LOCATION_IMPORT_HOURS + 1) * HOUR_MS;
/** The rows one write of the apply sends. */
export const APPLY_BATCH = 500;
/** How often an apply plans again for the pincodes changed under it: an Admin's change is rare. */
const APPLY_ROUNDS = 5;
/**
 * How many rows a second the apply writes at most: under the free cluster's 100 operations a
 * second (docs/RISKS.md §2.1), so the import never slows the shop's own reads.
 */
export const APPLY_ROWS_PER_SECOND = 90;

/** The statuses from which a new import cancels an old one: all but applying and the ends. */
const OPEN: readonly LocationImportStatus[] = [
  'uploading',
  'checking',
  'ready',
  'rejected',
  'failed',
];

/** Who asked for the apply, for its audit entry when the job ends (D-486, D-528 rule 3). */
interface ApplyRequest {
  actor: {
    accountId: string;
    personId: string;
    role: string;
    app: Actor['app'];
    sessionId: string;
  };
  ip: string | null;
  browser: string | null;
  requestId: string;
}

/** One import (D-528 rule 3): its file, its parts, its dry run and its apply. */
export interface ImportRecord {
  _id: ObjectId;
  status: LocationImportStatus;
  downloadedOn: string;
  digest: string;
  parts: number;
  /** The numbers of the parts that came. */
  received: number[];
  counts: RowCounts;
  createdAt: Date;
  createdBy: string;
  checkedAt: Date | null;
  dryRun: Omit<LocationDryRun, 'inUse'> | null;
  /**
   * What the dry run says of the places in use. Beside it and not in it: a server of the release
   * before answers with the stored dry run as it is, and its contract refuses a field it does not
   * know, so it could not show one import of the list.
   */
  inUse?: LocationDryRun['inUse'];
  progress: { done: number; total: number } | null;
  apply: ApplyRequest | null;
  /**
   * The master's counts when the apply was first asked for: the audit entry's "before". An apply
   * that stopped has written some of the file already, so asking again keeps the first counts.
   */
  before: RowCounts | null;
  appliedAt: Date | null;
  appliedBy: string | null;
  updatedAt: Date;
}

/** One part as it came, kept until `expireAt` (D-528 rule 2). */
interface PartRecord {
  _id: string;
  importId: ObjectId;
  part: number;
  kind: LocationPart['kind'];
  rows: LocationPart['rows'];
  expireAt: Date;
}

export const locationImportsCollection: CollectionSpec = defineCollection({
  name: LOCATION_IMPORTS,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['status', 'digest', 'parts', 'createdAt', 'createdBy'],
    properties: {
      status: { enum: [...LOCATION_IMPORT_STATUSES] },
      digest: { bsonType: 'string', pattern: '^[a-f0-9]{64}$' },
      parts: { bsonType: 'int', minimum: 1 },
      createdBy: { bsonType: 'string' },
    },
  },
  indexes: [
    // The open or running import, and the work a queue lost (oldest first).
    { name: 'status_1_created_1', key: { status: 1, createdAt: 1 } },
    // Master's list, the newest first.
    { name: 'created_desc', key: { createdAt: -1 } },
  ],
  expiry: {
    never: 'A few imports a year: the record of who changed the location master, and when.',
  },
  accountDelete: {
    none: 'A staff account id only, kept as the record of a change of reference data.',
  },
});

export const locationImportPartsCollection: CollectionSpec = defineCollection({
  name: LOCATION_IMPORT_PARTS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['importId', 'part', 'kind', 'rows', 'expireAt'],
    properties: {
      importId: { bsonType: 'objectId' },
      part: { bsonType: 'int', minimum: 1 },
      rows: { bsonType: 'array' },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'import_1_part_1', key: { importId: 1, part: 1 } },
    { name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: { none: 'Rows of public reference data, with no account in them.' },
});

const appError = (code: keyof typeof logisticsErrors, message: string): AppError =>
  new AppError({ status: logisticsErrors[code], code, message });

const closed = () =>
  appError('LOGISTICS_IMPORT_CLOSED', 'This import is past this step. Start a new one.');
const running = () =>
  appError('LOGISTICS_IMPORT_RUNNING', 'An import is being applied now. Wait for it to end.');

const PLACE_KINDS = [
  { kind: 'states', collection: STATES },
  { kind: 'districts', collection: DISTRICTS },
  { kind: 'subDistricts', collection: SUB_DISTRICTS },
  { kind: 'pincodes', collection: PINCODES },
] as const;

/** An import as Master sees it. */
export function importView(record: ImportRecord): LocationImport {
  const iso = (date: Date | null) => (date === null ? null : date.toISOString());
  const { dryRun, inUse } = record;
  return {
    id: record._id.toHexString(),
    status: record.status,
    downloadedOn: record.downloadedOn,
    digest: record.digest,
    parts: record.parts,
    received: record.received.length,
    counts: record.counts,
    createdAt: record.createdAt.toISOString(),
    createdBy: record.createdBy,
    checkedAt: iso(record.checkedAt),
    dryRun: dryRun === null || inUse === undefined ? dryRun : { ...dryRun, inUse },
    progress: record.progress,
    appliedAt: iso(record.appliedAt),
    appliedBy: record.appliedBy,
  };
}

export interface ImportsOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  /** What keeps a place's district and state beside the master, and which places are in use. */
  areas: Pick<Areas, 'inUse' | 'followMaster'>;
  legal: Pick<Legal, 'followMaster'>;
  logger: LogisticsLogger;
  /** The service's jobs, once it has started. */
  jobs: () => ServiceJobs | undefined;
  /** The apply's most rows a second; `APPLY_ROWS_PER_SECOND` when left out. */
  rowsPerSecond?: number;
  /** How the apply waits between its writes; a timer when left out. */
  wait?: (ms: number) => Promise<void>;
}

export interface StartImport {
  downloadedOn: string;
  digest: string;
  parts: number;
  counts: RowCounts;
}

/** What the apply's request knows of who asks, for the audit entry at its end. */
export interface ApplyAsk {
  actor: Actor;
  /** The role of the actor's grant that let the call in. */
  role: string;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

export interface Imports {
  /** The two jobs, for the service's queues. */
  readonly kinds: readonly JobKind[];
  create(input: StartImport, actor: Actor): Promise<LocationImport>;
  putPart(importId: string, part: number, body: LocationPart): Promise<void>;
  check(importId: string): Promise<LocationImport>;
  apply(importId: string, digest: string, ask: ApplyAsk): Promise<LocationImport>;
  get(importId: string): Promise<LocationImport>;
  list(): Promise<LocationImport[]>;
  summary(): Promise<LocationSummary>;
  /** The jobs' own work, for the tests. */
  runCheck(importId: string): Promise<void>;
  runApply(importId: string): Promise<void>;
}

const BROWSER_MAX = 512;

/** The audited action of an apply: the contract has it, or the service does not start. */
function importedAction() {
  const action = logisticsAuditActions.actions.get('logistics.location.imported');
  if (action === undefined) throw new Error('The audited action of the import is missing.');
  return action;
}

type ReadTime = ReturnType<typeof timeOf>;

/** A record of the location master, by its code: a number, or a pincode. */
type MasterDoc = Document & { _id: number | string };

export function createImports(options: ImportsOptions): Imports {
  const { client, db, clock, outbox, areas, legal, logger } = options;
  const imports = db.collection<ImportRecord>(LOCATION_IMPORTS);
  const parts = db.collection<PartRecord>(LOCATION_IMPORT_PARTS);
  const rowsPerSecond = options.rowsPerSecond ?? APPLY_ROWS_PER_SECOND;
  const wait =
    options.wait ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const imported = importedAction();

  const idOf = (importId: string): ObjectId => {
    // The contract's params let only 24 hex characters through.
    return ObjectId.createFromHexString(importId);
  };

  async function recordOf(importId: string): Promise<ImportRecord> {
    const record = await imports.findOne({ _id: idOf(importId) }, timeOf());
    if (record === null) throw notFound();
    return record;
  }

  const pendingOf = (status: LocationImportStatus) => async (_db: Db, limit: number) =>
    (
      await imports
        .find({ status }, { projection: { _id: 1 } })
        .sort({ createdAt: 1 })
        .limit(limit)
        .toArray()
    ).map((record) => record._id.toHexString());

  const checkKind = defineJob({
    name: 'logistics.locationImport.check',
    queue: 'light',
    pending: pendingOf('checking'),
    run: (importId) => runCheck(importId),
  });
  // One at a time in the process, and paced: the whole of India is some 25,000 rows (D-528 rule 3).
  const applyKind = defineJob({
    name: 'logistics.locationImport.apply',
    queue: 'heavy',
    pending: pendingOf('applying'),
    run: (importId) => runApply(importId),
  });

  async function enqueue(kind: JobKind, importId: ObjectId): Promise<void> {
    const jobs = options.jobs();
    if (jobs === undefined) throw new Error('The logistics service has not started.');
    await jobs.enqueue(kind, importId.toHexString());
  }

  // A request reads the parts and the counts in its queries' time (`timeOf`), a job with no limit.
  async function storedParts(record: ImportRecord, time: ReadTime = {}): Promise<LocationPart[]> {
    const kept = await parts.find({ importId: record._id }, time).sort({ part: 1 }).toArray();
    return kept.map(({ kind, rows }) => ({ kind, rows }) as LocationPart);
  }

  async function masterNow(): Promise<MasterNow> {
    const all = <R extends Document>(name: string) => db.collection<R>(name).find({}).toArray();
    return {
      states: new Map((await all<StateRecord>(STATES)).map((record) => [record._id, record])),
      districts: new Map(
        (await all<DistrictRecord>(DISTRICTS)).map((record) => [record._id, record]),
      ),
      subDistricts: new Map(
        (await all<SubDistrictRecord>(SUB_DISTRICTS)).map((record) => [record._id, record]),
      ),
      pincodes: new Map((await all<PincodeRecord>(PINCODES)).map((record) => [record._id, record])),
    };
  }

  async function countsNow(time: ReadTime = {}): Promise<RowCounts> {
    const inForce = (name: string) => db.collection(name).countDocuments({ retired: false }, time);
    return {
      states: await inForce(STATES),
      districts: await inForce(DISTRICTS),
      subDistricts: await inForce(SUB_DISTRICTS),
      pincodes: await inForce(PINCODES),
    };
  }

  async function runCheck(importId: string): Promise<void> {
    const record = await imports.findOne({ _id: idOf(importId) });
    if (record?.status !== 'checking') return;
    const rows = assembleParts(await storedParts(record));
    const master = await masterNow();
    const result = dryRun(rows, master, record.counts);
    const inUse = placesInUseHit(rows, master, await areas.inUse());
    const now = clock.now();
    const done = await imports.updateOne(
      { _id: record._id, status: 'checking' },
      {
        $set: {
          status: result.invalid === 0 ? 'ready' : 'rejected',
          dryRun: result,
          ...(inUse === undefined ? {} : { inUse }),
          checkedAt: now,
          updatedAt: now,
        },
      },
    );
    // Its parts stay for the apply's 24 hours from now.
    if (done.modifiedCount === 1 && result.invalid === 0) {
      await parts.updateMany(
        { importId: record._id },
        { $set: { expireAt: new Date(now.getTime() + PART_KEEP_MS) } },
      );
    }
  }

  async function runApply(importId: string): Promise<void> {
    const record = await imports.findOne({ _id: idOf(importId) });
    if (record?.status !== 'applying') return;
    try {
      const kept = await storedParts(record);
      // Only the whole file of the dry run: parts that are gone would retire the master (D-528 rule 3).
      if (kept.length !== record.parts || (await locationDigest(kept)) !== record.digest) {
        throw new Error('The parts of the import are not all there.');
      }
      const rows = assembleParts(kept);
      let done = 0;
      // A pincode an Admin changed since the plan read it is not written over (its filter): the
      // plan is made again from the master as it is now, until every row is in.
      for (let round = 1, missed = true; missed; round += 1) {
        if (round > APPLY_ROUNDS) throw new Error('The pincodes kept changing during the apply.');
        missed = false;
        const plan = applyPlan(rows, await masterNow(), record._id, clock.now());
        const total = done + plan.reduce((sum, step) => sum + step.rows, 0);
        await imports.updateOne({ _id: record._id }, { $set: { progress: { done, total } } });
        for (const step of plan) {
          const began = clock.now().getTime();
          const written = await db
            .collection<MasterDoc>(step.collection)
            .bulkWrite(step.ops, { ordered: false });
          if (step.guarded && written.matchedCount + written.upsertedCount < step.rows) {
            missed = true;
          }
          done += step.rows;
          await imports.updateOne({ _id: record._id }, { $set: { progress: { done, total } } });
          const spent = clock.now().getTime() - began;
          const due = (step.rows / rowsPerSecond) * 1000;
          if (due > spent && Number.isFinite(due)) await wait(due - spent);
        }
      }
      await finish(record, await countsNow());
    } catch (failed) {
      logger.error(
        { err: failed, importId },
        'An import of the location master could not be applied.',
      );
      const now = clock.now();
      await imports.updateOne(
        { _id: record._id, status: 'applying' },
        { $set: { status: 'failed', updatedAt: now } },
      );
    }
  }

  /**
   * The import is applied: its record, what is kept of a place beside the master (its switch, hub,
   * warehouse and legal items, and who waits for a pincode) and its audit entry in one transaction.
   */
  async function finish(record: ImportRecord, after: RowCounts): Promise<void> {
    const ask = record.apply;
    if (ask === null) throw new Error('An apply without its request.');
    const now = clock.now();
    const last = await imports.findOne(
      { status: 'applied' },
      { sort: { appliedAt: -1 }, projection: { digest: 1, downloadedOn: 1 } },
    );
    const before = record.before ?? { states: 0, districts: 0, subDistricts: 0, pincodes: 0 };
    await withTransaction(
      client,
      async (session) => {
        const done = await imports.updateOne(
          { _id: record._id, status: 'applying' },
          {
            $set: {
              status: 'applied',
              appliedAt: now,
              appliedBy: ask.actor.accountId,
              progress: null,
              updatedAt: now,
            },
          },
          { session },
        );
        if (done.modifiedCount !== 1) return;
        await areas.followMaster(session, {
          actor: { type: 'account', id: ask.actor.accountId },
          cause: ask.requestId,
        });
        await legal.followMaster(session);
        await waitlistFollowsMaster(db, session);
        // Its pincodes may go to a live sub-district now: whoever waits for one is told once that
        // has held (D-541 rule 3).
        await scheduleWaitlist(db, session, { importId: record._id.toHexString() }, now);
        await outbox.append(db, session, logisticsAuditActions.event, {
          aggregate: { type: 'location_import', id: record._id.toHexString(), version: 0 },
          actor: { type: 'account', id: ask.actor.accountId },
          correlationId: ask.requestId,
          causationId: ask.requestId,
          data: {
            action: imported.id,
            actor: ask.actor,
            target: { type: 'location_import', id: record._id.toHexString() },
            scope: { type: 'global' },
            changes: auditChanges(
              imported,
              { ...before, digest: last?.digest ?? null, downloadedOn: last?.downloadedOn ?? null },
              { ...after, digest: record.digest, downloadedOn: record.downloadedOn },
            ),
            reason: null,
            result: 'succeeded',
            ip: ask.ip,
            browser: ask.browser,
            requestId: ask.requestId,
          },
        });
      },
      { clock },
    );
  }

  return {
    kinds: [checkKind, applyKind],

    async create(input, actor) {
      if (
        (await imports.findOne({ status: 'applying' }, { projection: { _id: 1 }, ...timeOf() })) !==
        null
      ) {
        throw running();
      }
      const now = clock.now();
      // One import is open at a time (D-528 rule 5): a new one closes the one left.
      await imports.updateMany(
        { status: { $in: [...OPEN] } },
        { $set: { status: 'cancelled', updatedAt: now } },
      );
      const record: ImportRecord = {
        _id: new ObjectId(),
        status: 'uploading',
        downloadedOn: input.downloadedOn,
        digest: input.digest,
        parts: input.parts,
        received: [],
        counts: input.counts,
        createdAt: now,
        createdBy: actor.accountId,
        checkedAt: null,
        dryRun: null,
        progress: null,
        apply: null,
        before: null,
        appliedAt: null,
        appliedBy: null,
        updatedAt: now,
      };
      await imports.insertOne(record);
      return importView(record);
    },

    async putPart(importId, part, body) {
      const record = await recordOf(importId);
      if (record.status !== 'uploading') throw closed();
      if (part > record.parts) {
        throw appError(
          'LOGISTICS_PART_OUT_OF_RANGE',
          `This import has ${String(record.parts)} parts, not ${String(part)}.`,
        );
      }
      const id = `${importId}.${String(part)}`;
      // Written before it is compared: of one part sent twice at once, the second finds the first.
      try {
        await parts.insertOne({
          _id: id,
          importId: record._id,
          part,
          kind: body.kind,
          rows: body.rows,
          expireAt: new Date(clock.now().getTime() + PART_KEEP_MS),
        });
      } catch (thrown) {
        if (!isDuplicateKey(thrown)) throw thrown;
        // The same part again changes nothing; other rows under its number are refused.
        const kept = await parts.findOne({ _id: id }, timeOf());
        if (JSON.stringify({ kind: kept?.kind, rows: kept?.rows }) !== JSON.stringify(body)) {
          throw appError('LOGISTICS_PART_CHANGED', 'This part came before with other rows.');
        }
      }
      await imports.updateOne(
        { _id: record._id },
        { $addToSet: { received: part }, $set: { updatedAt: clock.now() } },
      );
    },

    async check(importId) {
      const record = await recordOf(importId);
      if (record.status !== 'uploading') throw closed();
      const kept = await storedParts(record, timeOf());
      if (kept.length !== record.parts) {
        throw appError(
          'LOGISTICS_PARTS_MISSING',
          `${String(record.parts - kept.length)} of the ${String(record.parts)} parts have not come.`,
        );
      }
      if ((await locationDigest(kept)) !== record.digest) {
        throw appError('LOGISTICS_DIGEST_MISMATCH', "The parts are not the file's. Start again.");
      }
      const now = clock.now();
      const moved = await imports.findOneAndUpdate(
        { _id: record._id, status: 'uploading' },
        { $set: { status: 'checking', updatedAt: now } },
        { returnDocument: 'after' },
      );
      if (moved === null) throw closed();
      await enqueue(checkKind, record._id);
      return importView(moved);
    },

    async apply(importId, digest, ask) {
      const record = await recordOf(importId);
      if (record.status !== 'ready' && record.status !== 'failed') {
        throw appError('LOGISTICS_NOT_READY', 'Only a dry run without errors can be applied.');
      }
      if (digest !== record.digest) {
        throw appError('LOGISTICS_DIGEST_MISMATCH', 'This is not the file of the dry run.');
      }
      const now = clock.now();
      if (
        record.checkedAt === null ||
        now.getTime() - record.checkedAt.getTime() > LOCATION_IMPORT_HOURS * HOUR_MS
      ) {
        throw appError(
          'LOGISTICS_DRY_RUN_EXPIRED',
          `The dry run is older than ${String(LOCATION_IMPORT_HOURS)} hours. Start a new import.`,
        );
      }
      if (
        (await imports.findOne({ status: 'applying' }, { projection: { _id: 1 }, ...timeOf() })) !==
        null
      ) {
        throw running();
      }
      const apply: ApplyRequest = {
        actor: {
          accountId: ask.actor.accountId,
          personId: ask.actor.personId,
          role: ask.role,
          app: ask.actor.app,
          sessionId: ask.actor.sessionId,
        },
        ip: ask.ip,
        browser:
          ask.userAgent === null || ask.userAgent === ''
            ? null
            : ask.userAgent.slice(0, BROWSER_MAX),
        requestId: ask.requestId,
      };
      const moved = await imports.findOneAndUpdate(
        { _id: record._id, status: { $in: ['ready', 'failed'] } },
        {
          $set: {
            status: 'applying',
            apply,
            before: record.before ?? (await countsNow(timeOf())),
            progress: { done: 0, total: 0 },
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
      // The same apply, asked for twice at once: the other one has it.
      if (moved === null) throw running();
      await enqueue(applyKind, record._id);
      return importView(moved);
    },

    async get(importId) {
      return importView(await recordOf(importId));
    },

    async list() {
      const records = await imports
        .find({}, timeOf())
        .sort({ createdAt: -1 })
        .limit(LOCATION_IMPORTS_LISTED)
        .toArray();
      return records.map(importView);
    },

    async summary() {
      const last = await imports.findOne(
        { status: 'applied' },
        { sort: { appliedAt: -1 }, ...timeOf() },
      );
      const counts = await countsNow(timeOf());
      const pincodes = db.collection<PincodeRecord>(PINCODES);
      return {
        lastImport:
          last?.appliedAt == null || last.appliedBy === null
            ? null
            : {
                id: last._id.toHexString(),
                downloadedOn: last.downloadedOn,
                appliedAt: last.appliedAt.toISOString(),
                appliedBy: last.appliedBy,
              },
        counts: {
          ...counts,
          // In any of its states (D-531 rule 4): its first state's at the top, the others' in `others`.
          unmapped: await pincodes.countDocuments(
            {
              retired: false,
              $or: [{ primary: null }, { others: { $elemMatch: { primary: null } } }],
            },
            timeOf(),
          ),
          review: await pincodes.countDocuments(
            {
              retired: false,
              $or: [{ review: true }, { others: { $elemMatch: { review: true } } }],
            },
            timeOf(),
          ),
        },
      };
    },

    runCheck,
    runApply,
  };
}

/** One write of the apply: its collection, its operations and how many rows they are. */
export interface ApplyStep {
  collection: string;
  ops: AnyBulkWriteOperation<MasterDoc>[];
  rows: number;
  /** Rows written only as the plan read them: a row not matched changed since, and is planned again. */
  guarded: boolean;
}

/**
 * What the apply writes (D-528 rule 3), from the rows and the master as it is: only the rows that
 * are new or changed, then the records the file has not, retired. In the order of the kinds, in
 * batches of `APPLY_BATCH`. A name that changes keeps the old one with its end (D-016 rule 7). In
 * each of a pincode's states (D-531 rule 4) an Admin's primary stays while the file has it there,
 * and "Needs a look" comes back only when it does not, or when its sub-districts there change; a
 * pincode is written only as the plan read it, so a change of an Admin's after that is never lost.
 */
export function applyPlan(
  rows: LocationRows,
  master: MasterNow,
  importId: ObjectId,
  now: Date,
): ApplyStep[] {
  const stamp = { retired: false, importId, updatedAt: now };
  const place = <R extends { name: string; retired: boolean }>(
    code: number,
    record: R | undefined,
    fields: Readonly<Record<string, unknown>>,
    same: (record: R) => boolean,
  ): AnyBulkWriteOperation<MasterDoc> | undefined => {
    if (record === undefined) {
      return {
        updateOne: {
          filter: { _id: code },
          update: { $set: { ...fields, ...stamp }, $setOnInsert: { formerNames: [] } },
          upsert: true,
        },
      };
    }
    if (!record.retired && same(record)) return undefined;
    const update: Document = { $set: { ...fields, ...stamp } };
    if (record.name !== fields['name']) {
      update['$push'] = { formerNames: { name: record.name, until: now } };
    }
    return { updateOne: { filter: { _id: code }, update } };
  };

  const districtState = new Map(rows.districts.map((row) => [row.code, row.stateCode] as const));
  const writes: Record<string, AnyBulkWriteOperation<MasterDoc>[]> = {
    [STATES]: [],
    [DISTRICTS]: [],
    [SUB_DISTRICTS]: [],
    [PINCODES]: [],
  };
  const add = (collection: string, op: AnyBulkWriteOperation<MasterDoc> | undefined) => {
    if (op !== undefined) writes[collection]?.push(op);
  };
  for (const row of rows.states) {
    add(
      STATES,
      place(row.code, master.states.get(row.code), { name: row.name }, (r) => r.name === row.name),
    );
  }
  for (const row of rows.districts) {
    const fields = { name: row.name, stateCode: row.stateCode };
    add(
      DISTRICTS,
      place(
        row.code,
        master.districts.get(row.code),
        fields,
        (r) => r.name === row.name && r.stateCode === row.stateCode,
      ),
    );
  }
  for (const row of rows.subDistricts) {
    const fields = {
      name: row.name,
      districtCode: row.districtCode,
      stateCode: districtState.get(row.districtCode),
    };
    add(
      SUB_DISTRICTS,
      place(
        row.code,
        master.subDistricts.get(row.code),
        fields,
        (r) =>
          r.name === row.name &&
          r.districtCode === row.districtCode &&
          r.stateCode === fields.stateCode,
      ),
    );
  }
  // A pincode's primary in each of its states (D-531 rule 4), the file's own states of its
  // sub-districts first.
  const stateOf = stateOfRows(rows, master);
  const inFile = stateInFile(rows);
  for (const row of rows.pincodes) {
    const record = master.pincodes.get(row.pincode);
    if (record !== undefined && !record.retired && samePincode(record, row, stateOf, inFile)) {
      continue;
    }
    add(PINCODES, {
      updateOne: {
        filter: {
          _id: row.pincode,
          ...(record === undefined ? {} : { updatedAt: record.updatedAt }),
        },
        update: stateUpdate(
          importedByState(record, row, stateOf, inFile),
          { states: row.states, subDistricts: row.subDistricts, ...stamp },
          record?.others !== undefined,
        ),
        upsert: record === undefined,
      },
    });
  }

  // The records the file has not, by kind: retired, never deleted (D-016 rule 7).
  type Kept = ReadonlyMap<number | string, { retired: boolean }>;
  const kept: readonly (readonly [string, Kept, ReadonlySet<number | string>])[] = [
    [STATES, master.states, new Set(rows.states.map((row) => row.code))],
    [DISTRICTS, master.districts, new Set(rows.districts.map((row) => row.code))],
    [SUB_DISTRICTS, master.subDistricts, new Set(rows.subDistricts.map((row) => row.code))],
    [PINCODES, master.pincodes, new Set(rows.pincodes.map((row) => row.pincode))],
  ];

  const steps: ApplyStep[] = [];
  for (const { collection } of PLACE_KINDS) {
    const ops = writes[collection] ?? [];
    for (let i = 0; i < ops.length; i += APPLY_BATCH) {
      const batch = ops.slice(i, i + APPLY_BATCH);
      steps.push({
        collection,
        ops: batch,
        rows: batch.length,
        guarded: collection === PINCODES,
      });
    }
  }
  for (const [collection, records, inFile] of kept) {
    const gone: (number | string)[] = [];
    for (const [key, record] of records) {
      if (!record.retired && !inFile.has(key)) gone.push(key);
    }
    for (let i = 0; i < gone.length; i += APPLY_BATCH) {
      const batch = gone.slice(i, i + APPLY_BATCH);
      steps.push({
        collection,
        ops: [
          {
            updateMany: {
              filter: { _id: { $in: batch }, retired: false },
              update: { $set: { retired: true, updatedAt: now } },
            },
          },
        ],
        rows: batch.length,
        guarded: false,
      });
    }
  }
  return steps;
}
