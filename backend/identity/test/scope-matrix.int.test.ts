import { newTotpSecret, totpCode, totpStep } from '@beautinique/backend-crypto';
import { OUTBOX_COLLECTION } from '@beautinique/backend-events';
import { LEASES_COLLECTION } from '@beautinique/backend-mongo';
import type { Actor, Scope } from '@beautinique/backend-server-kit';
import {
  IDENTITY_ROUTES,
  SELLER_NOTICE_VERSION,
  SESSION_COOKIES,
  type AnyRoute,
  type App,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it } from 'vitest';

import type { AccountFamily, AccountRecord } from '../src/accounts.ts';
import type { PlaceRole } from '../src/grant-records.ts';
import { opensApp, ownGrantsOf } from '../src/grants.ts';
import { SELLER_AGREEMENT_V1_0_0 } from '../src/policies/seller-agreement-v1.0.0.ts';
import type { IdentityService } from '../src/service.ts';
import { integrationRuns, MONGO_PORT } from './utils/containers.ts';
import {
  CHORYASI,
  GUJARAT,
  HAVELI,
  HOME,
  MAHARASHTRA,
  MULSHI,
  NASHIK,
  NIPHAD,
  PHRASE,
  PUNE,
  staffBench,
  SURAT,
  type Answer,
} from './utils/staff-bench.ts';
import { storeBench, type Store } from './utils/store-bench.ts';

// Whose things each route of identity reaches (RT-35, SR-032, SR-033, SR-035): the staff of a place
// is asked for by those of every place around it, and an account's own by another account. Which
// roles may call a route at all is ./route-matrix.test.ts. A new route for less than the whole
// country fails here until it has its entry.

const runs = await integrationRuns('scope-matrix.int.test.ts', [MONGO_PORT]);
const BASE = '/api/v1/identity';
const LAST_DAY = '2027-05-31';
/** The roles that Master gives: of an area, and for all of India (D-553 rule 2). */
const MASTER_GIVES = ['stateAdmin', 'superAdmin', 'admin', 'sellerOpsLead', 'sellerOpsExecutive'];

/** Who asks about the staff, and in which app: one of each role for each place. */
const ASKERS = {
  master: { of: 'owner', app: 'master' },
  'master in Super Admin': { of: 'owner', app: 'super-admin' },
  'State Admin of Maharashtra': { of: 'meera', app: 'super-admin' },
  'State Admin of Gujarat': { of: 'gita', app: 'super-admin' },
  'Super Admin of Pune': { of: 'kavya', app: 'super-admin' },
  'Super Admin of Nashik': { of: 'nina', app: 'super-admin' },
  'Super Admin of Surat': { of: 'ravi', app: 'super-admin' },
} as const satisfies Record<string, { of: string; app: App }>;
type Asker = keyof typeof ASKERS;
const askers = Object.keys(ASKERS) as Asker[];
/** Not the staff's: a permission of theirs held for one of these is none (a hub's staff, for one). */
const NOT_THEIRS: readonly Scope[] = [
  { type: 'hub', id: String(HAVELI) },
  { type: 'warehouse', id: String(PUNE) },
  { type: 'seller', id: String(HAVELI) },
  { type: 'self' },
];

/** The staff there is, by the first name of the email: Asha, an Admin in Pune, is who is asked for. */
const STAFF: readonly (readonly [string, PlaceRole, number])[] = [
  ['meera', 'stateAdmin', MAHARASHTRA],
  ['gita', 'stateAdmin', GUJARAT],
  ['kavya', 'superAdmin', PUNE],
  ['nina', 'superAdmin', NASHIK],
  ['ravi', 'superAdmin', SURAT],
  ['asha', 'admin', HAVELI],
  ['nila', 'admin', NIPHAD],
  ['sita', 'admin', CHORYASI],
];
/** The invites that wait: Devi's, to be an Admin in Pune, is who is asked for. */
const INVITED = [
  ['devi', 'admin', MULSHI],
  ['lata', 'admin', NIPHAD],
  ['mira', 'superAdmin', NASHIK],
] as const;

interface Ask {
  params?: Record<string, string>;
  body?: unknown;
}
/** What is there before each call. */
interface There {
  idOf: (name: string) => string;
  grantOf: (name: string) => string;
  inviteOf: (name: string) => string;
}
/** A route of one place: whoever is not named here gets a 404, as if it were not there. */
interface OfPlace {
  reaches: readonly Asker[];
  /** They have the place, but the role there is not theirs to give (D-547 rule 1): a 403. */
  notTheirs?: readonly Asker[];
  ask: (there: There) => Ask;
  /** The same, with the id of something of someone else: a 404 for everyone, or for `lentTo`. */
  borrowed?: (there: There) => Ask;
  lentTo?: readonly Asker[];
}
/** A list: what each asker sees of it. */
interface List {
  shows: (json: Record<string, unknown>) => unknown;
  to: Partial<Record<Asker, unknown>>;
}
/** Not of a place, and asked in the Master app alone: no role of a place opens that. */
interface MasterApp {
  masterApp: string;
}
/** The account's own: what another account has is neither changed nor shown. */
interface Own {
  own: (asker: SignedIn) => Ask;
  /** Whether it changes a record of the asker's. */
  changes: boolean;
  /** The same, with the id of what is another account's: a 404. */
  theirs?: (other: SignedIn) => Ask;
}
/** A new authenticator of one's own, in two steps: another account's step is not theirs to go on with. */
interface Adds {
  adds: 'start' | 'add';
}
/** A route of a store's owner: it takes no store's name, and reaches the store of the owner's grant. */
interface OfStore {
  /** What is asked, of the store `of`; with an id of another store it is a 404. */
  store: (of: StoreThere) => Ask;
}
/** What is in a store before each call: one who works there, one whose role is over, and an invite. */
interface StoreThere {
  owner: Store;
  person: string;
  seen: string;
  over: string;
  inviteId: string;
}
type Entry = OfPlace | List | MasterApp | Own | Adds | OfStore;

/** An account with an authenticator, and a session in each of two browsers. */
interface SignedIn {
  account: AccountRecord;
  actor: Actor;
  otherSession: string;
  code: string;
}

const MASTERS = ['master', 'master in Super Admin'] as const;
const APPOINTS_IN_PUNE: Pick<OfPlace, 'reaches' | 'notTheirs'> = {
  reaches: [...MASTERS, 'Super Admin of Pune'],
  notTheirs: ['State Admin of Maharashtra'],
};
const emailsOf = (list: unknown) =>
  (list as { email: string }[]).map((one) => one.email.split('@')[0]).sort();

const MATRIX: Readonly<Record<string, Entry>> = {
  // The staff of a place.
  'identity.staff.of_state': {
    reaches: ['master in Super Admin', 'State Admin of Maharashtra'],
    ask: () => ({ params: { stateCode: String(MAHARASHTRA) } }),
  },
  'identity.staff.of_district': {
    reaches: ['master in Super Admin', 'State Admin of Maharashtra', 'Super Admin of Pune'],
    ask: () => ({ params: { districtCode: String(PUNE) } }),
  },
  'identity.staff.give_role': {
    ...APPOINTS_IN_PUNE,
    ask: ({ idOf }) => ({
      params: { accountId: idOf('asha') },
      body: { placeCode: MULSHI, lastDay: LAST_DAY },
    }),
    // One of another district's staff, for a place of the own district: Master's alone to do.
    borrowed: ({ idOf }) => ({
      params: { accountId: idOf('nila') },
      body: { placeCode: MULSHI, lastDay: LAST_DAY },
    }),
    lentTo: ['Super Admin of Pune'],
  },
  'identity.staff.change_role': {
    ...APPOINTS_IN_PUNE,
    ask: ({ idOf, grantOf }) => ({
      params: { accountId: idOf('asha'), grantId: grantOf('asha') },
      body: { lastDay: LAST_DAY },
    }),
    borrowed: ({ idOf, grantOf }) => ({
      params: { accountId: idOf('asha'), grantId: grantOf('nila') },
      body: { lastDay: LAST_DAY },
    }),
  },
  'identity.staff.remove_role': {
    ...APPOINTS_IN_PUNE,
    ask: ({ idOf, grantOf }) => ({
      params: { accountId: idOf('asha'), grantId: grantOf('asha') },
    }),
    borrowed: ({ idOf, grantOf }) => ({
      params: { accountId: idOf('asha'), grantId: grantOf('nila') },
    }),
  },
  'identity.invites.create': {
    ...APPOINTS_IN_PUNE,
    ask: () => ({
      body: {
        name: 'Uma Rao',
        email: 'uma@example.com',
        role: 'admin',
        placeCode: HAVELI,
        lastDay: LAST_DAY,
      },
    }),
  },
  'identity.invites.send_again': {
    ...APPOINTS_IN_PUNE,
    ask: ({ inviteOf }) => ({ params: { inviteId: inviteOf('devi') } }),
  },
  'identity.invites.cancel': {
    ...APPOINTS_IN_PUNE,
    ask: ({ inviteOf }) => ({ params: { inviteId: inviteOf('devi') } }),
  },

  // Lists.
  'identity.staff.list': {
    shows: (json) => emailsOf(json['staff']),
    to: {
      master: ['asha', 'gita', 'kavya', 'meera', 'nila', 'nina', 'owner+master', 'ravi', 'sita'],
      'master in Super Admin': [
        ...['asha', 'gita', 'kavya', 'meera', 'nila', 'nina', 'owner+master', 'ravi', 'sita'],
      ],
      'State Admin of Maharashtra': ['kavya', 'nina'],
      'State Admin of Gujarat': ['ravi'],
      'Super Admin of Pune': ['asha'],
      'Super Admin of Nashik': ['nila'],
      'Super Admin of Surat': ['sita'],
    },
  },
  'identity.staff.roles': {
    shows: (json) => json['roles'],
    to: {
      master: MASTER_GIVES,
      'master in Super Admin': MASTER_GIVES,
      'State Admin of Maharashtra': ['superAdmin'],
      'State Admin of Gujarat': ['superAdmin'],
      'Super Admin of Pune': ['admin'],
      'Super Admin of Nashik': ['admin'],
      'Super Admin of Surat': ['admin'],
    },
  },
  'identity.invites.list': {
    shows: (json) => emailsOf(json['invites']),
    to: {
      master: ['devi', 'lata', 'mira'],
      'master in Super Admin': ['devi', 'lata', 'mira'],
      'State Admin of Maharashtra': ['mira'],
      'State Admin of Gujarat': [],
      'Super Admin of Pune': ['devi'],
      'Super Admin of Nashik': ['lata'],
      'Super Admin of Surat': [],
    },
  },
  'identity.sub_roles.list': { masterApp: 'The sub-roles are Master’s to make (D-546).' },

  // A store's own, for its owner (SR-034, D-554).
  'identity.store_staff.list': { store: () => ({}) },
  'identity.store_staff.change': {
    store: ({ person, seen }) => ({
      params: { accountId: person },
      body: { role: 'complianceQuality', lastDay: LAST_DAY, seen },
    }),
  },
  'identity.store_staff.remove': { store: ({ person }) => ({ params: { accountId: person } }) },
  'identity.store_staff.give_again': {
    store: ({ over }) => ({
      params: { accountId: over },
      body: { role: 'complianceQuality', lastDay: LAST_DAY },
    }),
  },
  'identity.store_staff.invite': {
    store: () => ({
      body: {
        name: 'Uma Rao',
        email: 'uma@example.com',
        role: 'catalogManager',
        lastDay: LAST_DAY,
      },
    }),
  },
  'identity.store_staff.send_again': { store: ({ inviteId }) => ({ params: { inviteId } }) },
  'identity.store_staff.cancel': { store: ({ inviteId }) => ({ params: { inviteId } }) },

  // An account's own.
  'identity.authenticator.start': { adds: 'start' },
  'identity.authenticator.add': { adds: 'add' },
  'identity.session.current': { own: () => ({}), changes: false },
  'identity.sessions.list': { own: () => ({}), changes: false },
  'identity.sessions.end': {
    own: (asker) => ({ params: { sessionId: asker.otherSession } }),
    changes: true,
    theirs: (other) => ({ params: { sessionId: other.otherSession } }),
  },
  'identity.sessions.end_others': { own: () => ({}), changes: true },
  'identity.authenticator.step_up': {
    own: ({ code }) => ({ body: { code } }),
    changes: true,
  },
  'identity.authenticator.recovery_codes': {
    own: ({ code }) => ({ body: { code } }),
    changes: true,
  },
  'identity.policy.agree': {
    own: () => ({
      params: { policy: 'sellerAgreement' },
      body: { version: SELLER_AGREEMENT_V1_0_0.version, agreed: true, undertaking: true },
    }),
    changes: true,
  },
  'identity.seller_notice.agree': {
    own: () => ({ body: { version: SELLER_NOTICE_VERSION, agreed: true } }),
    changes: true,
  },
};

const SCOPED: readonly AnyRoute[] = IDENTITY_ROUTES.filter(
  ({ permission }) => permission !== 'public' && !['national', 'global'].includes(permission.scope),
);

it('RT-35: has an entry for every route of identity for less than the whole country', () => {
  expect(Object.keys(MATRIX).sort()).toEqual(SCOPED.map((route) => route.id).sort());
});

describe.skipIf(!runs)('RT-35, SR-035: whose things the routes of identity reach', () => {
  const bench = staffBench('scope_matrix');
  const { clock, db, call, member, actorOf, grantsOf, allow, invite, asOwner, refusal } = bench;
  const store = storeBench(bench);
  let service: IdentityService;
  let owner: AccountRecord;
  beforeEach(() => {
    ({ service, owner } = bench.now());
  });

  /** Asks a route by its contract: its own method and path. */
  function ask(route: AnyRoute, as: Actor, { params = {}, body }: Ask): Promise<Answer> {
    const path = route.path
      .slice(BASE.length)
      .replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ''));
    return call(route.method, path, { as, ...(body === undefined ? {} : { body }) });
  }

  /** An event's delivery goes on by itself meanwhile: of an event, what it says is what is compared. */
  const fieldsOf = (name: string) => (name === OUTBOX_COLLECTION ? { payload: 1 } : {});
  /** Every record of identity's, as text. */
  async function records(): Promise<string[]> {
    const names = await db().listCollections({ type: 'collection' }).toArray();
    const all = await Promise.all(
      names
        .filter(({ name }) => name !== LEASES_COLLECTION)
        .map(async ({ name }) =>
          (
            await db()
              .collection(name)
              .find({}, { projection: fieldsOf(name) })
              .toArray()
          ).map((record) => `${name} ${JSON.stringify(record)}`),
        ),
    );
    return all.flat().sort();
  }
  const naming = (list: readonly string[], marks: readonly string[]) =>
    list.filter((line) => marks.some((mark) => line.includes(mark)));

  describe.each(SCOPED.map((route): [string, AnyRoute] => [route.id, route]))('%s', (id, route) => {
    const entry = MATRIX[id];
    if (entry === undefined) return;

    if ('own' in entry) {
      async function signedIn(name: string, family: AccountFamily, app: App): Promise<SignedIn> {
        const account =
          family === 'staff'
            ? owner
            : await service.accounts.create({
                family,
                emailNorm: `${name}@example.com`,
                personId: new ObjectId(),
                name: `Test ${name}`,
              });
        const accountId = account._id.toHexString();
        const secret = newTotpSecret();
        await service.authenticators.enroll({ accountId, secret, step: 0 });
        const open = async () => {
          const { deviceId } = await service.devices.ensure(undefined, app);
          return service.sessions.open({
            owner: { accountId, personId: account.personId.toHexString(), family },
            app,
            deviceId,
            browser: `The browser of ${name}`,
            network: HOME,
            authenticator: true,
          });
        };
        const [{ sessionId }, other] = [await open(), await open()];
        const actor = await actorOf(account, {
          app,
          sessionId,
          ...(family === 'staff' ? {} : { grants: ownGrantsOf(family) }),
        });
        const code = totpCode(secret, totpStep(clock.now().getTime()));
        return { account, actor, otherSession: other.sessionId, code };
      }
      /** The other account, and what gives it away in a record or in an answer. */
      async function another() {
        const other = await signedIn('meghna', 'seller', 'seller');
        const { account, actor, otherSession } = other;
        const marks = [account._id.toHexString(), actor.sessionId, otherSession, 'meghna'];
        return { other, marks };
      }
      // A seller has its own things by `self`, and Master by `global`, which is still its own alone.
      const kinds = (
        [
          ['seller', 'seller', 'seller'],
          ['master', 'staff', 'master'],
        ] as const
      ).filter(([, , app]) => route.apps.includes(app));

      it.each(kinds)('is of the asker’s own account: %s', async (name, family, app) => {
        const { other, marks } = await another();
        const asker = await signedIn(name, family, app);
        // The other did it first, so a call that forgot the account would find theirs.
        const first = await ask(route, other.actor, entry.own(other));
        expect(first.status, JSON.stringify(first.json)).toBe(route.status);
        const own = [asker.account._id.toHexString()];
        const before = await records();
        const answer = await ask(route, asker.actor, entry.own(asker));
        expect(answer.status, JSON.stringify(answer.json)).toBe(route.status);
        for (const mark of marks) expect(JSON.stringify(answer.json)).not.toContain(mark);
        const after = await records();
        expect(naming(before, marks)).not.toEqual([]);
        expect(naming(after, marks)).toEqual(naming(before, marks));
        if (entry.changes) expect(naming(after, own)).not.toEqual(naming(before, own));
        else expect(after).toEqual(before);
      });

      const { theirs } = entry;
      if (/:\w+Id\b/.test(route.path)) {
        it.each(kinds)('has nothing at another account’s id: %s', async (name, family, app) => {
          const { other } = await another();
          const asker = await signedIn(name, family, app);
          if (theirs === undefined) throw new Error(`${id} takes an id: ask it with another’s.`);
          const before = await records();
          expect(refusal(await ask(route, asker.actor, theirs(other)))).toEqual([404, 'NOT_FOUND']);
          expect(await records()).toEqual(before);
        });
      }

      it('is not for a grant of a place', async () => {
        const asker = await signedIn('asker', 'seller', kinds[0]?.[2] ?? 'seller');
        const before = await records();
        const { permission } = route;
        if (permission === 'public') throw new Error(`${id} is public.`);
        for (const type of ['state', 'district', 'subDistrict', 'hub', 'warehouse'] as const) {
          const grants = [{ role: 'test', permission: permission.name, scope: { type, id: '27' } }];
          const answer = await ask(route, { ...asker.actor, grants }, entry.own(asker));
          expect(refusal(answer), type).toEqual([403, 'FORBIDDEN']);
        }
        expect(await records()).toEqual(before);
      });
      return;
    }

    if ('adds' in entry) {
      it('is of the asker’s own account, and goes on with no step of another’s', async () => {
        const mine = await store.storeOf('bela');
        const people = [];
        for (const name of ['mohan', 'meghna']) {
          const person = await store.joined(mine, name);
          const device = await store.signInByEmail(person.email);
          people.push({ person, device, as: await store.actorOfPerson(person) });
        }
        const [asker, other] = people;
        if (asker === undefined || other === undefined) throw new Error('Nobody joined.');
        const at = (device: string) => ({ cookies: { [SESSION_COOKIES.device]: device } });
        const start = (one: typeof asker, device = one.device) =>
          call('POST', '/authenticator/new', {
            as: one.as,
            body: { password: PHRASE },
            ...at(device),
          });
        const marks = [other.person.accountId, other.as.sessionId];

        // In the other's own browser, so that nothing but the account keeps the two apart.
        const theirs = await start(other);
        expect(theirs.status, JSON.stringify(theirs.json)).toBe(200);
        const before = await records();
        const code = store.codeNow(String(theirs.json['secret']));
        const taken = await call('POST', '/authenticator', {
          as: asker.as,
          body: { challengeId: theirs.json['challengeId'], code },
          ...at(other.device),
        });
        expect(refusal(taken)).toEqual([400, 'IDENTITY_CHALLENGE_EXPIRED']);
        expect(await records()).toEqual(before);

        const mineOwn = await start(asker);
        expect(mineOwn.json).toMatchObject({ email: asker.person.email });
        if (entry.adds === 'add') {
          const done = await call('POST', '/authenticator', {
            as: asker.as,
            body: {
              challengeId: mineOwn.json['challengeId'],
              code: store.codeNow(String(mineOwn.json['secret'])),
            },
            ...at(asker.device),
          });
          expect(done.status, JSON.stringify(done.json)).toBe(route.status);
        }
        expect(naming(before, marks)).not.toEqual([]);
        expect(naming(await records(), marks)).toEqual(naming(before, marks));
      });
      return;
    }

    if ('store' in entry) {
      /** Two stores with the same in each. */
      async function twoStores(): Promise<[StoreThere, StoreThere]> {
        const made = [];
        for (const [name, person, over, waits] of [
          ['bela', 'mohan', 'lata', 'mira'],
          ['dev', 'gopal', 'hari', 'indu'],
        ] as const) {
          const of = await store.storeOf(name);
          const there = await store.joined(of, person);
          const gone = await store.joined(of, over);
          const removed = await call('DELETE', `/store/staff/${gone.accountId}`, {
            as: await store.as(of),
          });
          expect(removed.status).toBe(204);
          const { id } = await store.invited(of, waits);
          const list = await call('GET', '/store/staff', { as: await store.as(of) });
          const found = (list.json['people'] as { accountId: string; updatedAt: string }[]).find(
            ({ accountId }) => accountId === there.accountId,
          );
          made.push({
            owner: of,
            person: there.accountId,
            seen: String(found?.updatedAt),
            over: gone.accountId,
            inviteId: id,
          });
        }
        await allow('uma@example.com');
        const [one, two] = made;
        if (one === undefined || two === undefined) throw new Error('There are no two stores.');
        return [one, two];
      }
      const marksOf = ({ owner: of, person, over, inviteId }: StoreThere) => [
        of.sellerId,
        of.account._id.toHexString(),
        person,
        over,
        inviteId,
      ];

      it('SR-034: reaches the store of the owner who asks, and leaves the other as it is', async () => {
        const [mine, other] = await twoStores();
        const marks = marksOf(other);
        const before = await records();
        const answer = await ask(route, await store.as(mine.owner), entry.store(mine));
        expect(answer.status, JSON.stringify(answer.json)).toBe(route.status);
        for (const mark of marks) expect(JSON.stringify(answer.json)).not.toContain(mark);
        expect(naming(before, marks)).not.toEqual([]);
        expect(naming(await records(), marks)).toEqual(naming(before, marks));
      });

      if (/:\w+Id\b/.test(route.path)) {
        it('SR-034: finds nothing at an id of another store', async () => {
          const [mine, other] = await twoStores();
          const before = await records();
          const answer = await ask(route, await store.as(mine.owner), entry.store(other));
          expect(refusal(answer)).toEqual([404, 'NOT_FOUND']);
          expect((answer.json['error'] as { message: string }).message).toBe('This was not found.');
          expect(await records()).toEqual(before);
        });
      }

      it('is not for a person of the store, or for a grant that is not of a store', async () => {
        const [mine] = await twoStores();
        const asked = entry.store(mine);
        const owners = await store.as(mine.owner);
        const { permission } = route;
        if (permission === 'public') throw new Error(`${id} is public.`);
        const before = await records();
        const person = await store.actorOfPerson({ accountId: mine.person });
        const full = { ...person, authenticator: true, stepUpUntil: owners.stepUpUntil };
        expect(refusal(await ask(route, full, asked))).toEqual([403, 'FORBIDDEN']);
        for (const type of ['self', 'state', 'district', 'subDistrict', 'hub'] as const) {
          const scope = type === 'self' ? { type } : { type, id: mine.owner.sellerId };
          const grants = [{ role: 'test', permission: permission.name, scope }];
          const answer = await ask(route, { ...owners, grants }, asked);
          expect(refusal(answer), type).toEqual([403, 'FORBIDDEN']);
        }
        expect(await records()).toEqual(before);
      });
      return;
    }

    if ('masterApp' in entry) {
      it(`is asked in the Master app alone, which opens for Master alone: ${entry.masterApp}`, async () => {
        expect(route.apps).toEqual(['master']);
        for (const [name, role, place] of STAFF) {
          const account = await member(`${name}@example.com`, role, [place]);
          const grants = await service.grants.of(account._id.toHexString());
          expect(opensApp(grants, 'master'), name).toBe(false);
        }
        const master = await asOwner();
        expect(opensApp(master.grants, 'master')).toBe(true);
        expect((await ask(route, master, {})).status).toBe(route.status);
      });
      return;
    }

    /** All the staff and the invites, and each asker as they sign in. */
    async function everyone() {
      const accounts = new Map([
        ['owner', owner],
        ...(await Promise.all(
          STAFF.map(
            async ([name, role, place]) =>
              [name, await member(`${name}@example.com`, role, [place])] as const,
          ),
        )),
      ]);
      const master = await asOwner();
      const invites = new Map(
        await Promise.all(
          INVITED.map(async ([name, role, placeCode]) => {
            const email = `${name}@example.com`;
            await allow(email);
            const made = await invite(master, { email, role, placeCode });
            expect(made.status, name).toBe(201);
            return [name, String(made.json['id'])] as const;
          }),
        ),
      );
      await allow('uma@example.com');
      const grants = new Map(
        await Promise.all(
          [...accounts].map(async ([name, account]) => {
            const [grant] = await grantsOf(account._id.toHexString());
            return [name, String(grant?._id)] as const;
          }),
        ),
      );
      const from = (map: ReadonlyMap<string, string>) => (name: string) => {
        const found = map.get(name);
        if (found === undefined) throw new Error(`There is no ${name}.`);
        return found;
      };
      const ids = new Map(
        [...accounts].map(([name, account]) => [name, account._id.toHexString()] as const),
      );
      const there: There = {
        idOf: from(ids),
        grantOf: from(grants),
        inviteOf: from(invites),
      };
      const actorFor = async (asker: Asker) => {
        const { of, app } = ASKERS[asker];
        const account = accounts.get(of);
        if (account === undefined) throw new Error(`There is no ${of}.`);
        return actorOf(account, { app });
      };
      return { there, actorFor };
    }
    const here = askers.filter((asker) => route.apps.includes(ASKERS[asker].app));

    /** A grant that is not of a place of the staff holds none of it. */
    async function refusesOthers(actor: Actor, asked: Ask) {
      const { permission } = route;
      if (permission === 'public') throw new Error(`${id} is public.`);
      for (const scope of NOT_THEIRS) {
        const grants = [{ role: 'test', permission: permission.name, scope }];
        const answer = await ask(route, { ...actor, grants }, asked);
        expect(refusal(answer), scope.type).toEqual([403, 'FORBIDDEN']);
      }
    }

    if ('shows' in entry) {
      it('shows each asker what is of their own places', async () => {
        const { actorFor } = await everyone();
        const seen: Record<string, unknown> = {};
        for (const asker of here) {
          const answer = await ask(route, await actorFor(asker), {});
          expect(answer.status, asker).toBe(route.status);
          seen[asker] = entry.shows(answer.json);
        }
        expect(seen).toEqual(entry.to);
        await refusesOthers(await actorFor('Super Admin of Pune'), {});
      });
      return;
    }

    it('is for its own place alone, and nothing is changed for anyone else', async () => {
      const { there, actorFor } = await everyone();
      const asked = entry.ask(there);
      const before = await records();
      const answers: Record<string, unknown> = {};
      const expected: Record<string, unknown> = {};
      for (const asker of here) {
        if (entry.reaches.includes(asker)) continue;
        answers[asker] = refusal(await ask(route, await actorFor(asker), asked));
        expected[asker] =
          entry.notTheirs?.includes(asker) === true ? [403, 'FORBIDDEN'] : [404, 'NOT_FOUND'];
      }
      expect(answers).toEqual(expected);
      await refusesOthers(await actorFor('Super Admin of Pune'), asked);
      expect(await records()).toEqual(before);
    });

    it.each(entry.reaches)('is reached by %s', async (asker) => {
      const { there, actorFor } = await everyone();
      const answer = await ask(route, await actorFor(asker), entry.ask(there));
      expect(answer.status, JSON.stringify(answer.json)).toBe(route.status);
    });

    const { borrowed } = entry;
    if (borrowed !== undefined) {
      it('takes no id of someone else’s', async () => {
        const { there, actorFor } = await everyone();
        const before = await records();
        for (const asker of entry.lentTo ?? here) {
          const answer = await ask(route, await actorFor(asker), borrowed(there));
          expect(refusal(answer), asker).toEqual([404, 'NOT_FOUND']);
        }
        expect(await records()).toEqual(before);
      });
    }
  });
});
