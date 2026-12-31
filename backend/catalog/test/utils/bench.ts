import { randomBytes, randomUUID } from 'node:crypto';

import { parseSealingKey } from '@beautinique/backend-crypto';
import { generateSealingKeyPair, parseOpeningKey } from '@beautinique/backend-crypto/break-glass';
import { createOutbox, OUTBOX_COLLECTION, type OutboxRecord } from '@beautinique/backend-events';
import { createMongoClient, withTransaction } from '@beautinique/backend-mongo';
import {
  AppError,
  createFacadeClient,
  createServerKit,
  inProcessTransport,
  notFound,
  type Actor,
  type FacadeResolver,
} from '@beautinique/backend-server-kit';
import { identityFacade } from '@beautinique/service-identity/facade';
import { logisticsFacade } from '@beautinique/service-logistics/facade';
import { mediaFacade } from '@beautinique/service-media/facade';
import type { FakeClock } from '@beautinique/shared-clock';
import {
  accountErasedEvent,
  catalogPermissions,
  type GstinCheck,
  type MediaFileType,
  type SellerApplication,
  type SellerBrand,
  type SellerBusiness,
  type SellerContacts,
  type SellerDocumentKind,
  type SellerFormSection,
  type SellerGst,
} from '@beautinique/shared-contracts';
import { makeDummyGstin } from '@beautinique/shared-validators';
import type { Db, MongoClient } from 'mongodb';

import { gstStateCodeOf } from '../../src/gst-states.ts';
import { catalogRegistrations } from '../../src/routes.ts';
import { createCatalogService, type CatalogService } from '../../src/service.ts';
import { holdTtls, MONGO_URI } from './mongo.ts';

export const DAY = 86_400_000;
export const MAHARASHTRA = 27;
export const ANDHRA = 28;
/** A state with no warehouse. */
export const KERALA = 32;
export const AGREEMENT = 'v1.0.0';

const YEAR = 365 * DAY;

const pair = generateSealingKeyPair('h1');
const TEST_HOLD_KEY = parseSealingKey(pair.publicKey, 'CATALOG_HOLD_PUBLIC_KEY');
/** Opens what the legal hold sealed: only a test has this key (D-554 rule 15). */
export const TEST_OPENING_KEY = parseOpeningKey(pair.privateKey);

/** The person of an account: their own, unless a test says another. */
const actorOf = (
  app: Actor['app'],
  letter: string,
  now: Date,
  grants: Actor['grants'],
  personId = letter.repeat(24),
): Actor => ({
  accountId: letter.repeat(24),
  personId,
  app,
  sessionId: `ses-${letter}`,
  deviceId: `dev-${letter}`,
  authenticator: true,
  stepUpUntil: now.getTime() + YEAR,
  grants,
});

/** A seller of an account named by one letter: only their own application. */
export const sellerOf = (letter: string, now: Date, personId?: string): Actor =>
  actorOf(
    'seller',
    letter,
    now,
    [
      {
        role: 'seller',
        permission: catalogPermissions.applicationManage.name,
        scope: { type: 'self' },
      },
    ],
    personId,
  );

/** The same with the role in their approved store (D-553 rule 7). */
export const ownerOf = (letter: string, now: Date, sellerId: string): Actor => {
  const seller = sellerOf(letter, now);
  const { storeRead, storeStateAdd, storeContactsChange } = catalogPermissions;
  const inStore = [storeRead, storeStateAdd, storeContactsChange].map(({ name }) => ({
    role: 'accountOwner',
    permission: name,
    scope: { type: 'seller' as const, id: sellerId },
  }));
  return { ...seller, grants: [...seller.grants, ...inStore] };
};

/** One of the store's people whose role asks for no authenticator (D-554 rule 4). */
export const storeStaffOf = (letter: string, now: Date, sellerId: string): Actor => ({
  ...actorOf('seller', letter, now, [
    {
      role: 'catalogManager',
      permission: catalogPermissions.storeRead.name,
      scope: { type: 'seller' as const, id: sellerId },
    },
  ]),
  authenticator: false,
  stepUpUntil: 0,
});

const inIndia = (role: string, permissions: readonly { name: string }[]) =>
  permissions.map(({ name }) => ({
    role,
    permission: name,
    scope: { type: 'national' as const },
  }));
const { sellerRead, documentOpen, sellerDecide, appealAnswer } = catalogPermissions;

/** Whoever answers the applications: an Executive of Seller Ops, for all of India (D-084, D-553). */
export const staffOf = (letter: string, now: Date, personId?: string): Actor =>
  actorOf(
    'admin',
    letter,
    now,
    inIndia('sellerOpsExecutive', [sellerRead, documentOpen, sellerDecide]),
    personId,
  );

/** The Lead, who answers the appeals too. */
export const leadOf = (letter: string, now: Date, personId?: string): Actor =>
  actorOf(
    'admin',
    letter,
    now,
    inIndia('sellerOpsLead', [sellerRead, documentOpen, sellerDecide, appealAnswer]),
    personId,
  );

export const BUSINESS: SellerBusiness = {
  name: 'Kavya Naturals Private Limited',
  addressLines: ['Plot 4, Market Yard'],
  city: 'Pune',
  stateCode: MAHARASHTRA,
  pincode: '411037',
  website: 'https://kavya.example',
  msmeNumber: 'DUMMY-MSME-01',
  epr: { kind: 'smallEnterprise' },
  relatedParty: false,
  platformEquityPercent: 0,
};
export const BRAND: SellerBrand = { name: 'Kavya', relation: 'owner' };
export const CONTACTS: SellerContacts = {
  customerCare: { email: 'care@kavya.example', phone: '02024260000' },
  grievanceOfficer: { name: 'Asha Rao', email: 'asha@kavya.example', phone: '9800000001' },
};
export const gstOf = (...stateCodes: number[]): SellerGst => ({
  registrations: stateCodes.map((stateCode) => ({
    stateCode,
    gstin: makeDummyGstin(gstStateCodeOf(stateCode)),
  })),
});

/** A file of media, as its own records would have it. */
interface FakeFile {
  purpose: string;
  accountId: string;
  type: MediaFileType;
  bytes: number;
  state: 'uploaded' | 'ready' | 'rejected' | 'attached' | 'deleting';
  recordId: string | null;
  /** When media deletes it, once it was told. */
  deleteAt?: string;
}

export interface Answer {
  status: number;
  /** What the call gave, or the code of its error. */
  body: unknown;
  code: string | undefined;
  details: unknown;
  message: string | undefined;
}

export interface AuditRead {
  action: string;
  actor: { accountId: string; role: string } | null;
  target: { type: string; id: string };
  scope: { type: string } | null;
  changes: { field: string; shown: boolean; before?: unknown; after?: unknown }[];
}

export interface Bench {
  client: MongoClient;
  db: Db;
  service: CatalogService;
  clock: FakeClock;
  warnings: string[];
  /** The files of media, by id. */
  files: Map<string, FakeFile>;
  /** What the other services answer; `down` makes a call fail. */
  others: {
    states: { code: number; name: string; warehouse: boolean }[];
    notice: Set<string>;
    agreed: Map<string, { version: string; at: string }>;
    current: string;
    /** The persons who work in a store, as identity knows them (D-554 rule 11). */
    storeStaff: Set<string>;
    down: Set<'setDeleteAt' | 'attach' | 'confirmUpload'>;
    /** What happens while media attaches a file: another call, at that moment. */
    whileAttaching: (() => Promise<unknown>) | undefined;
  };
  call(
    routeId: string,
    actor: Actor,
    input?: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown },
  ): Promise<Answer>;
  /** The asker's application as they read it. */
  read(actor: Actor): Promise<SellerApplication>;
  /** Saves a section as its form would: with the version that is there. */
  save(actor: Actor, section: SellerFormSection, value: unknown): Promise<Answer>;
  /** Uploads a document and adds it; gives its id. */
  add(actor: Actor, kind: SellerDocumentKind, stateCode?: number | null): Promise<string>;
  /** An application with every section done, not sent. */
  fill(
    actor: Actor,
    parts?: { business?: SellerBusiness; brand?: SellerBrand; gst?: SellerGst },
  ): Promise<SellerApplication>;
  /** ... and sent. */
  sent(
    actor: Actor,
    parts?: { business?: SellerBusiness; brand?: SellerBrand; gst?: SellerGst },
  ): Promise<SellerApplication>;
  /** An approved seller of an account named by one letter: their store, and the owner of it. */
  store(
    letter: string,
    parts?: { business?: SellerBusiness; brand?: SellerBrand; gst?: SellerGst },
  ): Promise<{ sellerId: string; owner: Actor; applicationId: string }>;
  /** Uploads the certificate of one more state and adds it; gives its id. */
  certify(owner: Actor, stateCode: number): Promise<string>;
  /** Identity's news that an account was closed, through catalog's inbox, twice, as it may come. */
  closeAccount(accountId: string): Promise<void>;
  /** The data of the events of a type in the outbox, in the order they were written. */
  events(type: string): Promise<Record<string, unknown>[]>;
  audits(): Promise<AuditRead[]>;
  close(): Promise<void>;
}

export interface BenchOptions {
  gstinCheck?: GstinCheck;
  client?: MongoClient;
}

/** The catalog service on a test database of its own, with the other services' answers made up. */
export async function openBench(
  name: string,
  clock: FakeClock,
  options: BenchOptions = {},
): Promise<Bench> {
  const own = createMongoClient({ uri: MONGO_URI, appName: `bq-test-${name}`, maxPoolSize: 3 });
  const dbName = `bq_test_catalog_${name}_${randomUUID().slice(0, 6)}`;
  const db = own.db(dbName);
  const warnings: string[] = [];
  const files = new Map<string, FakeFile>();
  const others: Bench['others'] = {
    states: [
      { code: MAHARASHTRA, name: 'Maharashtra', warehouse: true },
      { code: ANDHRA, name: 'Andhra Pradesh', warehouse: true },
      { code: KERALA, name: 'Kerala', warehouse: false },
    ],
    notice: new Set(),
    agreed: new Map(),
    current: AGREEMENT,
    storeStaff: new Set(),
    down: new Set(),
    whileAttaching: undefined,
  };

  const fileOf = (assetId: string, purpose: string): FakeFile => {
    const file = files.get(assetId);
    if (file?.purpose !== purpose) throw notFound();
    return file;
  };
  const viewOf = (assetId: string, file: FakeFile) => ({
    assetId,
    purpose: file.purpose,
    state: file.state,
    type: file.type,
    bytes: file.bytes,
    rejectReason: file.state === 'rejected' ? ('type' as const) : null,
  });
  const upDown = (call: 'setDeleteAt' | 'attach' | 'confirmUpload') => {
    if (others.down.has(call)) {
      throw new AppError({ status: 503, code: 'SERVICE_UNAVAILABLE', message: 'Try again soon.' });
    }
  };
  // Each facade as the bundle has it: what catalog sends is checked by the other's own contract.
  const clients: Record<string, unknown> = {
    identity: createFacadeClient(
      identityFacade,
      inProcessTransport(identityFacade, {
        sellerConsents: ({ accountId }: { accountId: string }) =>
          Promise.resolve({
            agreement: { current: others.current, agreed: others.agreed.get(accountId) ?? null },
            noticeAgreed: others.notice.has(accountId),
          }),
        isStoreStaff: ({ personId }: { personId: string }) =>
          Promise.resolve(others.storeStaff.has(personId)),
      } as never),
    ),
    logistics: createFacadeClient(
      logisticsFacade,
      inProcessTransport(logisticsFacade, {
        states: () => Promise.resolve(others.states),
      } as never),
    ),
    media: createFacadeClient(
      mediaFacade,
      inProcessTransport(mediaFacade, {
        signUpload: ({ purpose, accountId, type, bytes }: Omit<FakeFile, 'state' | 'recordId'>) => {
          const assetId = randomBytes(16).toString('base64url');
          files.set(assetId, {
            purpose,
            accountId,
            type,
            bytes,
            state: 'uploaded',
            recordId: null,
          });
          return Promise.resolve({
            assetId,
            upload: { method: 'PUT', url: `https://storage.example/${assetId}`, headers: {} },
            expiresAt: new Date(clock.now().getTime() + 600_000).toISOString(),
          });
        },
        confirmUpload: async ({ assetId, purpose }: { assetId: string; purpose: string }) => {
          await Promise.resolve();
          upDown('confirmUpload');
          return viewOf(assetId, fileOf(assetId, purpose));
        },
        attach: async (input: {
          assetId: string;
          purpose: string;
          accountId: string;
          recordId: string;
        }) => {
          upDown('attach');
          const file = fileOf(input.assetId, input.purpose);
          if (file.accountId !== input.accountId) throw notFound();
          file.state = 'attached';
          file.recordId = input.recordId;
          const happens = others.whileAttaching;
          others.whileAttaching = undefined;
          await happens?.();
          return viewOf(input.assetId, file);
        },
        privateUrl: ({ assetId, purpose }: { assetId: string; purpose: string }) => {
          const { state } = fileOf(assetId, purpose);
          if (state !== 'attached') return Promise.reject(notFound());
          return Promise.resolve({
            url: `https://storage.example/${assetId}?signed`,
            expiresAt: new Date(clock.now().getTime() + 300_000).toISOString(),
          });
        },
        setDeleteAt: async (input: {
          purpose: string;
          recordId: string;
          assetIds: string[];
          deleteAt: string;
        }) => {
          await Promise.resolve();
          upDown('setDeleteAt');
          let count = 0;
          for (const assetId of input.assetIds) {
            const file = files.get(assetId);
            if (
              file?.state === 'attached' &&
              file.purpose === input.purpose &&
              file.recordId === input.recordId
            ) {
              file.state = 'deleting';
              file.deleteAt = input.deleteAt;
              count += 1;
            }
          }
          return { files: count };
        },
      } as never),
    ),
  };
  const facades = ((facade: { service: string }) =>
    clients[facade.service]) as unknown as FacadeResolver;

  const service = createCatalogService({
    client:
      options.client ??
      createMongoClient({ uri: MONGO_URI, appName: 'bq-test-catalog', maxPoolSize: 3 }),
    releaseClient: createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-catalog-release',
      maxPoolSize: 1,
    }),
    dbName,
    clock,
    logger: {
      error: (_fields, message) => warnings.push(`error: ${message}`),
      warn: (_fields, message) => warnings.push(message),
      info: () => undefined,
    },
    actorOf: () => undefined,
    facades,
    alert: () => undefined,
    holdKey: TEST_HOLD_KEY,
    // The events stay in the outbox, for the tests to read.
    delivery: {
      subscribers: new Set(['audit', 'identity', 'notify']),
      deliver: () => Promise.resolve('failed'),
    },
    ...(options.gstinCheck === undefined ? {} : { gstinCheck: options.gstinCheck }),
    tickMs: 3_600_000,
    bootDelayMs: 3_600_000,
  });
  await service.start();
  await holdTtls(db);
  warnings.length = 0;

  const kit = createServerKit({
    clock,
    logger: { error: () => undefined },
    actorOf: () => undefined,
  });
  const registrations = catalogRegistrations(kit, service.parts);
  let requests = 0;

  const call: Bench['call'] = async (routeId, actor, input = {}) => {
    requests += 1;
    const registration = registrations.find((one) => one.route.id === routeId);
    if (registration === undefined) throw new Error(`No route ${routeId}.`);
    const { status, body } = await registration.run({
      params: input.params ?? {},
      query: input.query ?? {},
      body: input.body,
      headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0 (test)' },
      requestId: `req-${name}-${String(requests)}`,
      actor,
    });
    const { error } = (body ?? {}) as { error?: Partial<Answer> };
    return {
      status,
      body,
      code: error?.code,
      details: error?.details,
      message: error?.message,
    };
  };
  const read: Bench['read'] = async (actor) => {
    const { body } = await call('catalog.application.mine', actor);
    const { application } = body as { application: SellerApplication | null };
    if (application === null) throw new Error('There is no application.');
    return application;
  };
  const save: Bench['save'] = async (actor, section, value) => {
    const { version } = (await read(actor))[section];
    return call(`catalog.application.${section}`, actor, { body: { version, value } });
  };
  const add: Bench['add'] = async (actor, kind, stateCode = null) => {
    const signed = await call('catalog.document.upload', actor, {
      body: { kind, stateCode, type: 'pdf', bytes: 2_000 },
    });
    if (signed.code !== undefined) throw new Error(`The upload gave ${signed.code}.`);
    const { documentId } = signed.body as { documentId: string };
    const file = files.get(documentId);
    if (file !== undefined) file.state = 'ready';
    const added = await call('catalog.document.add', actor, { params: { documentId } });
    if (added.code !== undefined) throw new Error(`The file gave ${added.code}.`);
    return documentId;
  };
  const fill: Bench['fill'] = async (actor, parts = {}) => {
    others.notice.add(actor.accountId);
    await call('catalog.application.start', actor);
    const gst = parts.gst ?? gstOf(MAHARASHTRA);
    for (const [section, value] of Object.entries({
      business: parts.business ?? BUSINESS,
      brand: parts.brand ?? BRAND,
      gst,
      contacts: CONTACTS,
    })) {
      const { code, details } = await save(actor, section as SellerFormSection, value);
      if (code !== undefined) throw new Error(`${section}: ${code} ${JSON.stringify(details)}`);
    }
    await add(actor, 'pan');
    await add(actor, 'brandProof');
    for (const { stateCode } of gst.registrations) await add(actor, 'gstCertificate', stateCode);
    others.agreed.set(actor.accountId, { version: AGREEMENT, at: clock.now().toISOString() });
    return read(actor);
  };
  const sent: Bench['sent'] = async (actor, parts) => {
    const { version } = await fill(actor, parts);
    const answer = await call('catalog.application.send', actor, { body: { version } });
    if (answer.code !== undefined) throw new Error(`The send gave ${answer.code}.`);
    return answer.body as SellerApplication;
  };
  const events: Bench['events'] = async (type) =>
    (
      await db
        .collection<{ payload: string }>(OUTBOX_COLLECTION)
        .find({ type })
        .sort({ _id: 1 })
        .toArray()
    ).map(({ payload }) => (JSON.parse(payload) as { data: Record<string, unknown> }).data);

  return {
    client: own,
    db,
    service,
    clock,
    warnings,
    files,
    others,
    call,
    read,
    save,
    add,
    fill,
    sent,
    async store(letter, parts) {
      const { id, version } = await sent(sellerOf(letter, clock.now()), parts);
      const answer = await call('catalog.seller.approve', staffOf('f', clock.now()), {
        params: { applicationId: id },
        body: { version },
      });
      if (answer.code !== undefined) throw new Error(`The approval gave ${answer.code}.`);
      const { sellerId } = answer.body as { sellerId: string };
      return { sellerId, owner: ownerOf(letter, clock.now(), sellerId), applicationId: id };
    },
    async certify(owner, stateCode) {
      const params = { stateCode: String(stateCode) };
      const signed = await call('catalog.store_state.upload', owner, {
        params,
        body: { type: 'pdf', bytes: 2_000 },
      });
      if (signed.code !== undefined) throw new Error(`The upload gave ${signed.code}.`);
      const { documentId } = signed.body as { documentId: string };
      const file = files.get(documentId);
      if (file !== undefined) file.state = 'ready';
      const added = await call('catalog.store_state.document', owner, {
        params: { ...params, documentId },
      });
      if (added.code !== undefined) throw new Error(`The file gave ${added.code}.`);
      return documentId;
    },
    async closeAccount(accountId) {
      const outbox = createOutbox({
        service: 'identity',
        subscriptions: { 'identity.account.erased': ['catalog'] },
        clock,
      });
      const payload = await withTransaction(
        own,
        async (session) => {
          await outbox.append(db, session, accountErasedEvent, {
            aggregate: { type: 'account', id: accountId, version: 0 },
            actor: { type: 'system', id: 'laptop' },
            correlationId: `close-${accountId}`,
            causationId: `close-${accountId}`,
            data: { accountId, app: 'seller', why: 'asked' },
          });
          const mine = { type: 'identity.account.erased', aggregateKey: `account:${accountId}` };
          const written = db.collection<OutboxRecord>(OUTBOX_COLLECTION);
          const event = await written.findOneAndDelete(mine, { session });
          return event?.payload ?? '';
        },
        { clock },
      );
      const request = { subscriber: 'catalog', payload, attempt: 1, maxAttempts: 5 };
      for (const attempt of [1, 2]) {
        const status = await service.inboxes?.[0]?.receive({ ...request, attempt });
        if (status !== 'delivered') throw new Error(`The closing gave ${String(status)}.`);
      }
    },
    events,
    audits: async () => (await events('catalog.audit.recorded')) as unknown as AuditRead[],
    async close() {
      await service.stop();
      await db.dropDatabase();
      await own.close();
    },
  };
}
