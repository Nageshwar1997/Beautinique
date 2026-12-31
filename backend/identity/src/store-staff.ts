import { newTotpSecret, verifyTotp } from '@beautinique/backend-crypto';
import { dailyJob, type Outbox, type TimerHandler } from '@beautinique/backend-events';
import { isDuplicateKey, timeOf, withTransaction } from '@beautinique/backend-mongo';
import {
  AppError,
  conflict,
  notFound,
  validationFailed,
  type CallContext,
} from '@beautinique/backend-server-kit';
import { addIstDays, istDay, type Clock } from '@beautinique/shared-clock';
import {
  DATA_NOTICE_VERSIONS,
  GRANT_ENDING_DAYS,
  needsAuthenticator,
  STORE_STAFF_KEPT_DAYS,
  storeRoleEndingEvent,
  type App,
  type storeInviteSchema,
  type storeMemberSchema,
  type StoreRole,
  type storeStaffSchema,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';
import type { output } from 'zod';

import type { AccountRecord, Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { appendAudit, type ChangeContext } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import type { Authenticators } from './authenticators.ts';
import { recordNewAccountConsents } from './consents.ts';
import type { Credentials } from './credentials.ts';
import {
  ADULT_ASKED_MESSAGE,
  codeWrong,
  inviteExists,
  inviteOtherApp,
  notInvitable,
  setupInvalid,
  storeFull,
  storeInvitesUsedUp,
  storeNotAllowlisted,
} from './errors.ts';
import {
  STORE_GRANTS,
  STORE_LIMITS,
  type StoreGrantRecord,
  type StoreLimitRecord,
} from './grant-records.ts';
import { endOf, lastDayOf, type Grants } from './grants.ts';
import { hasEnded, liveInvite, newInviteCode, sendInviteCode } from './invite-codes.ts';
import { STORE_INVITES, type StoreInviteRecord } from './invite-records.ts';
import { emailOrRefuse, notAllowlisted } from './reset.ts';
import { endSessionsOf, type Sessions } from './sessions.ts';
import type { StoreStaffLimits } from './settings.ts';
import { NOTICE_CHANGED_MESSAGE } from './sign-up.ts';
import { checkLastDay, endsSoon } from './staff.ts';

/** The app of every role of a store: its invites' codes work in that one only (SR-025). */
const APP = 'seller' satisfies App;
const DAY_MS = 86_400_000;

export type StoreMemberView = output<typeof storeMemberSchema>;
export type StoreInviteView = output<typeof storeInviteSchema>;

/** The Account Owner who asks, and the store of the grant that let them in: no request names one. */
export interface StoreOwner {
  accountId: string;
  sellerId: string;
  context: ChangeContext;
  call: CallContext;
}

/** What a sign-in asks of an account after its password (D-554 rule 7). */
export type SignInStep = 'authenticator' | 'emailCode' | 'enroll';

export interface AcceptStoreInvite {
  codeHash: string;
  password: string;
  /** The authenticator's first code, of a role that needs one. */
  code: string | undefined;
  app: App;
  adult: boolean;
  noticeVersion: string | undefined;
  context: ChangeContext;
}

export interface StoreStaff {
  /** The store's people, those whose role has ended too, and its invites; the newest first. */
  list(sellerId: string): Promise<output<typeof storeStaffSchema>>;
  /** Invites an email of the allowlist that no Seller account has, and sends its code there. */
  invite(
    invite: { name: string; email: string; role: StoreRole; lastDay: string },
    by: StoreOwner,
  ): Promise<StoreInviteView>;
  /** Sends a new code; the one before stops working. */
  sendAgain(inviteId: string, by: StoreOwner): Promise<StoreInviteView>;
  cancel(inviteId: string, by: StoreOwner): Promise<void>;
  /** Another role, or another last day. With another role the account's sessions end (D-554 rule 2). */
  change(
    input: { accountId: string; role: StoreRole; lastDay: string; seen: string },
    by: StoreOwner,
  ): Promise<StoreMemberView>;
  /** Takes the role away, with the account's sessions, at once. */
  remove(accountId: string, by: StoreOwner): Promise<void>;
  /** A role again for one whose role has ended, until their account is deleted (D-554 rule 9). */
  giveAgain(
    input: { accountId: string; role: StoreRole; lastDay: string },
    by: StoreOwner,
  ): Promise<StoreMemberView>;
  /**
   * The first step of an accept: the invite's email and role, with a new authenticator secret when
   * the role needs one. `undefined` when the code is of no invite of a store.
   */
  start(
    codeHash: string,
    app: App,
  ): Promise<{ email: string; role: StoreRole; secret: string | null } | undefined>;
  /**
   * The last step: the account with its name, its role in the store, the password, the two consents
   * and, where the role needs one, the authenticator, with their audit events, in one transaction
   * that takes the invite away. `undefined` when the code is of no invite of a store.
   */
  accept(
    input: AcceptStoreInvite,
  ): Promise<{ accountId: string; recoveryCodes: string[] } | undefined>;
  /** What a sign-in, or a reset, asks of an account of the sellers' family beside its password. */
  stepOf(accountId: string): Promise<SignInStep>;
  /** The account has its authenticator now: the next sign-in asks for its code, not for a new one. */
  enrolled(accountId: string, session: ClientSession): Promise<void>;
  /** The role in a store of each of these accounts that has, or had, one: Master's list of the sellers. */
  rolesOf(accountIds: readonly string[]): Promise<ReadonlyMap<string, StoreRole>>;
  /** The roles in force that end within `GRANT_ENDING_DAYS` and nobody was told of yet. */
  endingSoon(): Promise<StoreGrantRecord[]>;
  /** The person was told: the owner's news goes out with the mark, once (D-554 rule 8). */
  reminded(grant: StoreGrantRecord, requestId: string): Promise<void>;
  /** Whether a person has, or had not long ago, a role in any store (D-553 rule 11). */
  isStaff(personId: string): Promise<boolean>;
}

export interface StoreStaffDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Accounts;
  allowlist: Allowlist;
  grants: Pick<Grants, 'ownsStore' | 'ownersOf'>;
  credentials: Credentials;
  authenticators: Authenticators;
  sessions: Pick<Sessions, 'forgetAccounts'>;
  outbox: Outbox;
  notify: Pick<NotifyClient, 'sendCode'>;
  limits: () => StoreStaffLimits;
  /** Throws the kill switch's 503 while sign-ups are paused: an invite is one too (D-554 rule 5). */
  refuseIfPaused: () => Promise<void>;
  onNotSent: (requestId: string, error: unknown) => void;
}

const idOf = (id: string): ObjectId => ObjectId.createFromHexString(id);
const placeOf = (sellerId: string): string => `seller:${sellerId}`;

/** The daily job's kind, and its IST time: the news of a store's roles that end soon. */
export const STORE_ROLES_ENDING_JOB = Object.freeze({
  kind: 'identity.storeRoles.ending',
  at: Object.freeze({ hour: 9, minute: 30 }),
});

/** Every day, each role of a store that ends within `GRANT_ENDING_DAYS` is told of once. */
export const storeRolesEndingJob = (
  staff: Pick<StoreStaff, 'endingSoon'>,
  tell: (grant: StoreGrantRecord, day: string) => Promise<void>,
): TimerHandler =>
  dailyJob({
    ...STORE_ROLES_ENDING_JOB,
    run: async (day) => {
      for (const grant of await staff.endingSoon()) await tell(grant, day);
    },
  });

/**
 * A seller's own staff (TASK 08 §3.23, D-554, SR-024). Every read and every change is of the store of
 * the grant that let the caller in (SR-034): an account or an invite of another store is a 404, as one
 * that is not there. Each change writes its audit event in its transaction, and the session cache
 * hears of it once it has committed.
 */
export function createStoreStaff(deps: StoreStaffDeps): StoreStaff {
  const { client, db, clock, accounts, allowlist, credentials, authenticators, outbox } = deps;
  const grants = db.collection<StoreGrantRecord>(STORE_GRANTS);
  const invites = db.collection<StoreInviteRecord>(STORE_INVITES);
  const used = db.collection<StoreLimitRecord>(STORE_LIMITS);

  const isNow = (grant: StoreGrantRecord): boolean => grant.validUntil > clock.now();

  const memberOf = (
    grant: StoreGrantRecord,
    account: Pick<AccountRecord, 'emailNorm' | 'name'>,
    authenticator: boolean,
  ): StoreMemberView => {
    const lastDay = lastDayOf(grant.validUntil);
    const ended = !isNow(grant);
    return {
      accountId: grant.accountId,
      name: account.name ?? account.emailNorm,
      email: account.emailNorm,
      role: grant.role,
      since: grant.validFrom.toISOString(),
      lastDay: ended ? istDay(grant.validUntil) : lastDay,
      endsSoon: !ended && endsSoon(grant.validUntil, clock.now()),
      authenticator,
      keptUntil: ended ? addIstDays(istDay(grant.validUntil), STORE_STAFF_KEPT_DAYS) : null,
      updatedAt: grant.updatedAt.toISOString(),
    };
  };
  const inviteOf = (invite: StoreInviteRecord): StoreInviteView => ({
    id: invite._id.toHexString(),
    name: invite.name,
    email: invite.emailNorm,
    role: invite.role,
    lastDay: invite.lastDay,
    sentAt: invite.sentAt?.toISOString() ?? null,
    expiresAt: invite.expiresAt.toISOString(),
    expired: hasEnded(invite, clock.now()),
  });

  const send = (invite: StoreInviteRecord, code: string, { requestId }: CallContext) =>
    sendInviteCode(deps, invites, invite, { app: APP, code, requestId });

  /**
   * Takes one of the store's places, and one of its emails of the day, in the transaction of what uses
   * them: the store's one record is written first, so of two changes at once the later waits for the
   * earlier and counts again.
   */
  async function take(
    sellerId: string,
    what: { person: boolean; email: boolean },
    session: ClientSession,
  ): Promise<void> {
    const { people, invitesPerDay } = deps.limits();
    const now = clock.now();
    const today = istDay(now);
    const mine = await used.findOneAndUpdate(
      { _id: sellerId },
      { $inc: { changes: 1 }, $setOnInsert: { day: today, invites: 0 } },
      { upsert: true, returnDocument: 'after', ...timeOf(session) },
    );
    if (what.person) {
      const here = await grants.countDocuments(
        { sellerId, validUntil: { $gt: now } },
        timeOf(session),
      );
      const waiting = await invites.countDocuments({ sellerId }, timeOf(session));
      if (here + waiting >= people) throw storeFull(people);
    }
    if (what.email) {
      const sent = mine?.day === today ? mine.invites : 0;
      if (sent >= invitesPerDay) throw storeInvitesUsedUp(invitesPerDay);
      await used.updateOne(
        { _id: sellerId },
        { $set: { day: today, invites: sent + 1 } },
        timeOf(session),
      );
    }
  }

  const inTransaction = <T>(work: (session: ClientSession) => Promise<T>): Promise<T> =>
    withTransaction(client, work, { clock });

  const audit = (
    session: ClientSession,
    name:
      | 'invite.created'
      | 'invite.sentAgain'
      | 'invite.cancelled'
      | 'grant.given'
      | 'grant.changed'
      | 'grant.removed',
    target: { type: 'account' | 'invite'; id: string },
    fields: {
      before: Readonly<Record<string, string>> | null;
      after: Readonly<Record<string, string>> | null;
      of?: Readonly<Record<string, string>>;
    },
    context: ChangeContext,
  ) => appendAudit(outbox, db, session, { name, target, version: 0, ...fields, context });

  /** A person of the store, whether the role is in force or not: a 404 for one of another store. */
  async function personOf(accountId: string, sellerId: string): Promise<StoreGrantRecord> {
    const grant = await grants.findOne({ accountId, sellerId }, timeOf());
    if (grant === null) throw notFound();
    return grant;
  }
  async function inviteOfStore(inviteId: string, sellerId: string): Promise<StoreInviteRecord> {
    const invite = await invites.findOne({ _id: idOf(inviteId), sellerId }, timeOf());
    if (invite === null) throw notFound();
    return invite;
  }

  async function viewNow(grant: StoreGrantRecord): Promise<StoreMemberView> {
    const account = await accounts.byId(grant.accountId);
    if (account === undefined) throw notFound();
    return memberOf(grant, account, await authenticators.has(grant.accountId));
  }

  // Why an email gets no invite of this store: its own invite says so, and everything else is one
  // answer, which tells nothing of another store or of who has an account (D-554 rule 3).
  async function takenBy(emailNorm: string, sellerId: string): Promise<AppError | undefined> {
    if ((await accounts.byEmail(emailNorm, 'seller')) !== undefined) return notInvitable();
    const invite = await invites.findOne({ emailNorm }, timeOf());
    if (invite === null) return undefined;
    return invite.sellerId === sellerId ? inviteExists() : notInvitable();
  }

  const refuseUnlessAllowed = async (emailNorm: string): Promise<void> => {
    if (!(await allowlist.isAllowed(emailNorm))) throw storeNotAllowlisted();
  };

  /**
   * Whether the next sign-in sets an authenticator up (D-554 rule 2): the role begins to need one, and
   * the account has none. One that needed it before and has none lost it to a reset, and only the setup
   * token of that reset gives a new one (D-200).
   */
  const mustEnroll = async (before: StoreGrantRecord, role: StoreRole): Promise<boolean> =>
    needsAuthenticator(role) &&
    (before.enroll === true || !needsAuthenticator(before.role)) &&
    !(await authenticators.has(before.accountId));

  /** Writes a role as it is from now, if nobody changed it since it was read. */
  async function write(
    before: StoreGrantRecord,
    set: Pick<StoreGrantRecord, 'role' | 'validUntil'> &
      Partial<Pick<StoreGrantRecord, 'validFrom' | 'grantedBy'>>,
    enroll: boolean,
    session: ClientSession,
  ): Promise<StoreGrantRecord> {
    const written = await grants.findOneAndUpdate(
      { _id: before._id, updatedAt: before.updatedAt },
      {
        $set: { ...set, updatedAt: clock.now(), ...(enroll ? { enroll: true as const } : {}) },
        $unset: { remindedAt: 1, ...(enroll ? {} : { enroll: 1 }) },
      },
      { returnDocument: 'after', ...timeOf(session) },
    );
    if (written === null) throw conflict();
    return written;
  }

  return Object.freeze<StoreStaff>({
    async list(sellerId) {
      const [people, waiting, count] = await Promise.all([
        grants.find({ sellerId }, timeOf()).sort({ _id: -1 }).toArray(),
        invites.find({ sellerId }, timeOf()).sort({ _id: -1 }).toArray(),
        used.findOne({ _id: sellerId }, timeOf()),
      ]);
      const ids = people.map((grant) => grant.accountId);
      const [found, withOne] = await Promise.all([accounts.byIds(ids), authenticators.among(ids)]);
      const { people: most, invitesPerDay } = deps.limits();
      const sentToday = count?.day === istDay(clock.now()) ? count.invites : 0;
      return {
        people: people.flatMap((grant) => {
          const account = found.get(grant.accountId);
          return account === undefined
            ? []
            : [memberOf(grant, account, withOne.has(grant.accountId))];
        }),
        invites: waiting.map(inviteOf),
        limits: { people: most, invitesLeft: Math.max(0, invitesPerDay - sentToday) },
      };
    },

    async invite({ name, email, role, lastDay }, by) {
      const { emailNorm } = emailOrRefuse(email);
      const now = clock.now();
      checkLastDay(lastDay, now);
      await deps.refuseIfPaused();
      await refuseUnlessAllowed(emailNorm);
      const taken = await takenBy(emailNorm, by.sellerId);
      if (taken !== undefined) throw taken;
      const { code, fields } = newInviteCode(now);
      const invite: StoreInviteRecord = {
        _id: new ObjectId(),
        emailNorm,
        name,
        role,
        sellerId: by.sellerId,
        lastDay,
        invitedBy: by.accountId,
        createdAt: now,
        ...fields,
      };
      await inTransaction(async (session) => {
        await take(by.sellerId, { person: true, email: true }, session);
        await invites.insertOne(invite, { session });
        await audit(
          session,
          'invite.created',
          { type: 'invite', id: invite._id.toHexString() },
          { before: null, after: { role, place: placeOf(by.sellerId), lastDay } },
          by.context,
        );
      }).catch(async (error: unknown) => {
        // Invited by someone else since it was looked for.
        if (isDuplicateKey(error)) throw (await takenBy(emailNorm, by.sellerId)) ?? notInvitable();
        throw error;
      });
      return inviteOf(await send(invite, code, by.call));
    },

    async sendAgain(inviteId, by) {
      const before = await inviteOfStore(inviteId, by.sellerId);
      const now = clock.now();
      if (before.lastDay < istDay(now)) {
        throw validationFailed([
          {
            path: 'lastDay',
            message: 'The last day of this role has passed. Cancel the invite and make a new one.',
          },
        ]);
      }
      await deps.refuseIfPaused();
      await refuseUnlessAllowed(before.emailNorm);
      const { code, fields } = newInviteCode(now);
      const invite: StoreInviteRecord = { ...before, ...fields, invitedBy: by.accountId };
      await inTransaction(async (session) => {
        await take(by.sellerId, { person: false, email: true }, session);
        const written = await invites.updateOne(
          { _id: before._id, sellerId: by.sellerId },
          { $set: { ...fields, invitedBy: by.accountId } },
          { session },
        );
        // Accepted or cancelled since it was read.
        if (written.matchedCount !== 1) throw notFound();
        await audit(
          session,
          'invite.sentAgain',
          { type: 'invite', id: inviteId },
          { before: null, after: { role: before.role, place: placeOf(by.sellerId) } },
          by.context,
        );
      });
      return inviteOf(await send(invite, code, by.call));
    },

    async cancel(inviteId, by) {
      const invite = await inviteOfStore(inviteId, by.sellerId);
      await inTransaction(async (session) => {
        const gone = await invites.deleteOne({ _id: invite._id }, { session });
        if (gone.deletedCount !== 1) throw notFound();
        await audit(
          session,
          'invite.cancelled',
          { type: 'invite', id: inviteId },
          { before: { role: invite.role, place: placeOf(by.sellerId) }, after: null },
          by.context,
        );
      });
    },

    async change({ accountId, role, lastDay, seen }, by) {
      checkLastDay(lastDay, clock.now());
      const before = await personOf(accountId, by.sellerId);
      // One that has ended is given again, never moved: its account is on its way out.
      if (!isNow(before)) throw notFound();
      if (before.updatedAt.toISOString() !== seen) throw conflict();
      const was = lastDayOf(before.validUntil);
      const another = role !== before.role;
      if (!another && was === lastDay) return viewNow(before);
      const enroll = another ? await mustEnroll(before, role) : before.enroll === true;
      const after = await inTransaction(async (session) => {
        const written = await write(before, { role, validUntil: endOf(lastDay) }, enroll, session);
        if (another) await endSessionsOf(db, clock, [accountId], 'role', session);
        const changed = (its: { role: string; lastDay: string }) => ({
          ...(another ? { role: its.role } : {}),
          ...(was === lastDay ? {} : { lastDay: its.lastDay }),
        });
        await audit(
          session,
          'grant.changed',
          { type: 'account', id: accountId },
          {
            // What it was and stays: the entry says of which role and store.
            of: { ...(another ? {} : { role }), place: placeOf(by.sellerId) },
            before: changed({ role: before.role, lastDay: was }),
            after: changed({ role, lastDay }),
          },
          by.context,
        );
        return written;
      });
      await deps.sessions.forgetAccounts([accountId]);
      return viewNow(after);
    },

    async remove(accountId, by) {
      const before = await personOf(accountId, by.sellerId);
      if (!isNow(before)) throw notFound();
      await inTransaction(async (session) => {
        await write(
          before,
          { role: before.role, validUntil: clock.now() },
          before.enroll === true,
          session,
        );
        await endSessionsOf(db, clock, [accountId], 'role', session);
        await audit(
          session,
          'grant.removed',
          { type: 'account', id: accountId },
          {
            before: {
              role: before.role,
              place: placeOf(by.sellerId),
              lastDay: lastDayOf(before.validUntil),
            },
            after: null,
          },
          by.context,
        );
      });
      await deps.sessions.forgetAccounts([accountId]);
    },

    async giveAgain({ accountId, role, lastDay }, by) {
      checkLastDay(lastDay, clock.now());
      const before = await personOf(accountId, by.sellerId);
      if (isNow(before)) throw conflict();
      const enroll = await mustEnroll(before, role);
      const after = await inTransaction(async (session) => {
        await take(by.sellerId, { person: true, email: false }, session);
        const written = await write(
          before,
          { role, validFrom: clock.now(), validUntil: endOf(lastDay), grantedBy: by.accountId },
          enroll,
          session,
        );
        await audit(
          session,
          'grant.given',
          { type: 'account', id: accountId },
          { before: null, after: { role, place: placeOf(by.sellerId), lastDay } },
          by.context,
        );
        return written;
      });
      await deps.sessions.forgetAccounts([accountId]);
      return viewNow(after);
    },

    async start(codeHash, app) {
      const invite = await invites.findOne(liveInvite(codeHash, clock.now()), timeOf());
      if (invite === null) return undefined;
      if (app !== APP) throw inviteOtherApp('Seller');
      await deps.refuseIfPaused();
      const { emailNorm: email, role } = invite;
      if (!(await allowlist.isAllowed(email))) throw notAllowlisted();
      if (!needsAuthenticator(role)) return { email, role, secret: null };
      const secret = newTotpSecret();
      const pendingSecret = authenticators.sealPending(secret, {
        collection: STORE_INVITES,
        recordId: codeHash,
      });
      // One conditional write: an invite accepted, sent again or run out by now gets no secret.
      const kept = await invites.updateOne(liveInvite(codeHash, clock.now()), {
        $set: { pendingSecret },
      });
      if (kept.matchedCount !== 1) throw setupInvalid();
      return { email, role, secret };
    },

    async accept({ codeHash, password, code, app, adult, noticeVersion, context }) {
      const invite = await invites.findOne(liveInvite(codeHash, clock.now()), timeOf());
      if (invite === null) return undefined;
      const { emailNorm, name, role, sellerId, pendingSecret } = invite;
      if (app !== APP) throw inviteOtherApp('Seller');
      await deps.refuseIfPaused();
      if (!(await allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      if (!adult) throw validationFailed([{ path: 'adult', message: ADULT_ASKED_MESSAGE }]);
      if (noticeVersion !== DATA_NOTICE_VERSIONS[APP]) {
        throw validationFailed([{ path: 'noticeVersion', message: NOTICE_CHANGED_MESSAGE }]);
      }
      // The password's own checks first (SR-013): a 400 that says why, with no try taken.
      const prepared = await credentials.prepare(password);
      let enrolls: { secret: string; step: number } | undefined;
      if (needsAuthenticator(role)) {
        if (pendingSecret === null) throw setupInvalid();
        const secret = authenticators.openPending(pendingSecret, {
          collection: STORE_INVITES,
          recordId: codeHash,
        });
        // A new secret has used no code yet.
        const step =
          code === undefined
            ? undefined
            : verifyTotp(secret, code, { now: clock.now().getTime(), after: 0 });
        if (step === undefined) {
          await invites.updateOne(liveInvite(codeHash, clock.now()), { $inc: { attempts: 1 } });
          throw codeWrong();
        }
        enrolls = { secret, step };
      }
      try {
        return await inTransaction(async (session) => {
          const spent = await invites.deleteOne(
            { ...liveInvite(codeHash, clock.now()), pendingSecret },
            { session },
          );
          if (spent.deletedCount !== 1) throw setupInvalid();
          // Asked here and not before: a store that closes at this moment is one or the other.
          if (!(await deps.grants.ownsStore(invite.invitedBy, sellerId, session))) {
            throw setupInvalid();
          }
          const account = await accounts.create(
            {
              family: 'seller',
              emailNorm,
              personId: await accounts.personOf(emailNorm, session),
              name,
            },
            session,
          );
          const accountId = account._id.toHexString();
          const now = clock.now();
          await grants.insertOne(
            {
              _id: new ObjectId(),
              accountId,
              sellerId,
              role,
              validFrom: now,
              validUntil: endOf(invite.lastDay),
              grantedBy: invite.invitedBy,
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );
          await credentials.save(accountId, prepared, session);
          const recoveryCodes =
            enrolls === undefined
              ? []
              : await authenticators.enroll({ accountId, ...enrolls }, session);
          await recordNewAccountConsents(db, session, {
            accountId,
            app: APP,
            way: 'invite',
            noticeVersion,
            at: now,
          });
          const own = {
            target: { type: 'account', id: accountId },
            version: 0,
            before: null,
            context,
            accountId,
          };
          await appendAudit(outbox, db, session, {
            ...own,
            name: 'invite.accepted',
            after: { role, place: placeOf(sellerId), lastDay: invite.lastDay },
          });
          if (enrolls !== undefined) {
            await appendAudit(outbox, db, session, {
              ...own,
              name: 'authenticator.enrolled',
              after: { purpose: 'invite' },
            });
          }
          return { accountId, recoveryCodes };
        });
      } catch (error) {
        // The email made its own account at the sign-up meanwhile: an account is of one store (D-554
        // rule 3), so the invite opens nothing more.
        if (error instanceof AppError && error.code === 'CONFLICT') throw setupInvalid();
        throw error;
      }
    },

    async stepOf(accountId) {
      const [has, grant] = await Promise.all([
        authenticators.has(accountId),
        grants.findOne({ accountId }, timeOf()),
      ]);
      // A seller's own account always has one, but between a reset and its setup token (D-200).
      if (has || grant === null) return 'authenticator';
      if (!isNow(grant) || !needsAuthenticator(grant.role)) return 'emailCode';
      return grant.enroll === true ? 'enroll' : 'authenticator';
    },

    async enrolled(accountId, session) {
      await grants.updateOne({ accountId }, { $unset: { enroll: 1 } }, timeOf(session));
    },

    async rolesOf(accountIds) {
      const found = await grants
        .find({ accountId: { $in: [...accountIds] } }, timeOf())
        .project<Pick<StoreGrantRecord, 'accountId' | 'role'>>({ accountId: 1, role: 1 })
        .toArray();
      return new Map(found.map(({ accountId, role }) => [accountId, role]));
    },

    async endingSoon() {
      const now = clock.now();
      const until = new Date(now.getTime() + GRANT_ENDING_DAYS * DAY_MS);
      return grants
        .find({ validUntil: { $gt: now, $lte: until }, remindedAt: { $exists: false } }, timeOf())
        .toArray();
    },

    async reminded(grant, requestId) {
      const { accountId, sellerId, role, validUntil } = grant;
      const ownerId = (await deps.grants.ownersOf([sellerId])).get(sellerId);
      await inTransaction(async (session) => {
        // Given for longer meanwhile: that end is told of in its own time.
        const marked = await grants.updateOne(
          { _id: grant._id, validUntil, remindedAt: { $exists: false } },
          { $set: { remindedAt: clock.now() } },
          { session },
        );
        if (marked.modifiedCount !== 1 || ownerId === undefined) return;
        await outbox.append(db, session, storeRoleEndingEvent, {
          aggregate: { type: 'account', id: accountId, version: 0 },
          actor: { type: 'system', id: 'identity' },
          correlationId: requestId,
          causationId: requestId,
          data: { sellerId, ownerId, role, lastDay: lastDayOf(validUntil) },
        });
      });
    },

    async isStaff(personId) {
      const ids = await accounts.idsOfPerson(personId, 'seller');
      if (ids.length === 0) return false;
      const found = await grants.findOne(
        { accountId: { $in: ids } },
        { projection: { _id: 1 }, ...timeOf() },
      );
      return found !== null;
    },
  });
}
