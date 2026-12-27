import { hashToken, newTotpSecret, randomToken, verifyTotp } from '@beautinique/backend-crypto';
import type { Outbox } from '@beautinique/backend-events';
import { isDuplicateKey, timeOf, withTransaction } from '@beautinique/backend-mongo';
import { notFound, validationFailed } from '@beautinique/backend-server-kit';
import { istDay, type Clock } from '@beautinique/shared-clock';
import {
  AREA_ROLE_LEVELS,
  INVITE_HOURS,
  STAFF_ROLE_APPS,
  type App,
  type AreaRole,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';

import type { Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { appendAudit, type ChangeContext } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import type { Authenticators } from './authenticators.ts';
import type { Credentials } from './credentials.ts';
import {
  codeWrong,
  inviteExists,
  inviteNotAllowlisted,
  inviteOtherApp,
  setupInvalid,
  staffExists,
} from './errors.ts';
import { appointingGrant, endOf, type Grants } from './grants.ts';
import { INVITE_ATTEMPTS, INVITES, type InviteRecord } from './invite-records.ts';
import { emailOrRefuse, notAllowlisted } from './reset.ts';
import type { PlaceView, StaffPlaces } from './staff-places.ts';
import {
  checkLastDay,
  grantFields,
  grantGivenAlert,
  type Appointer,
  type RoleInPlace,
} from './staff.ts';

/** A code is 32 random bytes, like a setup token's: 43 base64url characters. */
const CODE_BYTES = 32;
const HOUR_MS = 3_600_000;
/** The most invites a list shows. */
export const INVITES_MAX = 500;

export interface InviteView {
  id: string;
  name: string;
  email: string;
  role: AreaRole;
  place: PlaceView;
  lastDay: string;
  sentAt: string | null;
  expiresAt: string;
  expired: boolean;
}

export interface NewInvite {
  name: string;
  email: string;
  role: AreaRole;
  placeCode: number;
  lastDay: string;
}

/** The last step of an invite: the password, the authenticator's first code, and the app it is in. */
export interface AcceptInvite {
  codeHash: string;
  password: string;
  code: string;
  app: App;
  context: ChangeContext;
}

export interface Invites {
  /** The invites that wait, the newest first. */
  list(call: Appointer['call']): Promise<InviteView[]>;
  /** Invites an email of the allowlist, and sends its code there (SR-025). */
  create(invite: NewInvite, by: Appointer): Promise<InviteView>;
  /** Sends a new code; the one before stops working. */
  sendAgain(inviteId: string, by: Appointer): Promise<InviteView>;
  cancel(inviteId: string, by: Appointer): Promise<void>;
  /** The first step of an accept: the invite's email, with a new authenticator secret kept for it. */
  start(codeHash: string, app: App | undefined): Promise<{ email: string; secret: string }>;
  /**
   * The last step: the account with its name, its role in the place, the password, the
   * authenticator and ten recovery codes, with their audit events, all in one transaction that
   * takes the invite away.
   */
  accept(input: AcceptInvite): Promise<{ accountId: string; recoveryCodes: string[] }>;
}

export interface InvitesDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Accounts;
  allowlist: Allowlist;
  grants: Grants;
  credentials: Credentials;
  authenticators: Authenticators;
  places: StaffPlaces;
  outbox: Outbox;
  /** The code's email, which says whether it went; and the owner's alert, which never fails. */
  notify: Pick<NotifyClient, 'sendCode' | 'raiseAlert'>;
  /** An email of an invite that did not go: the list says so, and it is sent again. */
  onNotSent: (requestId: string, error: unknown) => void;
}

/** The app of an invite's role: its code works in that one only (SR-025). */
const appOf = (role: AreaRole) => STAFF_ROLE_APPS[role][0];
/** That app's name: a State Admin and a Super Admin share theirs. */
const appNameOf = (role: AreaRole) => (role === 'admin' ? 'Admin' : 'Super Admin');

function checkApp(role: AreaRole, app: App): void {
  if (app !== appOf(role)) throw inviteOtherApp(appNameOf(role));
}

const roleInPlace = (invite: InviteRecord): RoleInPlace => ({
  role: invite.role,
  scope: invite.scope,
  validUntil: endOf(invite.lastDay),
});

export function createInvites(deps: InvitesDeps): Invites {
  const { client, db, clock, accounts, allowlist, grants, credentials, authenticators } = deps;
  const { places, outbox, notify } = deps;
  const invites = db.collection<InviteRecord>(INVITES);

  const ended = (invite: InviteRecord, now: Date): boolean =>
    invite.expiresAt <= now ||
    invite.attempts >= INVITE_ATTEMPTS ||
    // Its role would be over before it began.
    invite.lastDay < istDay(now);
  const live = (codeHash: string, now: Date) => ({
    codeHash,
    expiresAt: { $gt: now },
    attempts: { $lt: INVITE_ATTEMPTS },
    lastDay: { $gte: istDay(now) },
  });

  const viewOf = (invite: InviteRecord, place: PlaceView): InviteView => ({
    id: invite._id.toHexString(),
    name: invite.name,
    email: invite.emailNorm,
    role: invite.role,
    place,
    lastDay: invite.lastDay,
    sentAt: invite.sentAt?.toISOString() ?? null,
    expiresAt: invite.expiresAt.toISOString(),
    expired: ended(invite, clock.now()),
  });

  const newCode = (now: Date) => {
    const code = randomToken(CODE_BYTES);
    return {
      code,
      fields: {
        codeHash: hashToken(code),
        pendingSecret: null,
        attempts: 0,
        sentAt: null,
        expiresAt: new Date(now.getTime() + INVITE_HOURS * HOUR_MS),
      },
    };
  };

  // The code goes out once its invite is written: one that does not go leaves an invite that says
  // so, to be sent again, and never a code that is in no invite.
  async function send(invite: InviteRecord, code: string, call: Appointer['call']) {
    try {
      await notify.sendCode(
        {
          to: invite.emailNorm,
          app: appOf(invite.role),
          purpose: 'invite',
          code,
          validMinutes: INVITE_HOURS * 60,
          requestedAt: clock.now().toISOString(),
        },
        { actor: undefined, requestId: call.requestId },
      );
    } catch (error) {
      deps.onNotSent(call.requestId, error);
      return invite;
    }
    const sentAt = clock.now();
    await invites.updateOne({ _id: invite._id, codeHash: invite.codeHash }, { $set: { sentAt } });
    return { ...invite, sentAt };
  }

  const audit = (
    session: ClientSession,
    name: 'invite.created' | 'invite.sentAgain' | 'invite.cancelled',
    invite: InviteRecord,
    context: ChangeContext,
  ) => {
    const { lastDay, ...asked } = grantFields(roleInPlace(invite));
    const fields = name === 'invite.created' ? { ...asked, lastDay } : asked;
    return appendAudit(outbox, db, session, {
      name,
      target: { type: 'invite', id: invite._id.toHexString() },
      version: 0,
      // Sent again, it is as it was: the entry still says of which role and place.
      before: name === 'invite.cancelled' ? fields : null,
      after: name === 'invite.cancelled' ? null : fields,
      context,
    });
  };

  async function byId(inviteId: string): Promise<InviteRecord> {
    const invite = await invites.findOne({ _id: ObjectId.createFromHexString(inviteId) }, timeOf());
    if (invite === null) throw notFound();
    return invite;
  }

  const refuseUnlessAllowed = async (emailNorm: string): Promise<void> => {
    if (!(await allowlist.isAllowed(emailNorm))) throw inviteNotAllowlisted();
  };

  return Object.freeze({
    async list(call: Appointer['call']) {
      const waiting = await invites
        .find({}, timeOf())
        .sort({ _id: -1 })
        .limit(INVITES_MAX)
        .toArray();
      const placeOf = await places.known(
        waiting.map((invite) => invite.scope),
        call,
      );
      return waiting.map((invite) => viewOf(invite, placeOf(invite.scope).view));
    },

    async create({ name, email, role, placeCode, lastDay }: NewInvite, by: Appointer) {
      const { emailNorm } = emailOrRefuse(email);
      const now = clock.now();
      checkLastDay(lastDay, now);
      const place = await places.forRole(role, placeCode, by.call);
      const context = by.contextWith(appointingGrant(by.reach(place.area), role));
      await refuseUnlessAllowed(emailNorm);
      if ((await accounts.byEmail(emailNorm, 'staff')) !== undefined) throw staffExists();
      const { code, fields } = newCode(now);
      const invite: InviteRecord = {
        _id: new ObjectId(),
        emailNorm,
        name,
        role,
        scope: { type: AREA_ROLE_LEVELS[role], id: String(placeCode) },
        lastDay,
        invitedBy: by.accountId,
        createdAt: now,
        ...fields,
      };
      await withTransaction(
        client,
        async (session) => {
          await invites.insertOne(invite, { session });
          await audit(session, 'invite.created', invite, context);
        },
        { clock },
      ).catch((error: unknown) => {
        if (isDuplicateKey(error)) throw inviteExists();
        throw error;
      });
      return viewOf(await send(invite, code, by.call), place.view);
    },

    async sendAgain(inviteId: string, by: Appointer) {
      const before = await byId(inviteId);
      const now = clock.now();
      const place = await places.forRole(before.role, Number(before.scope.id), by.call);
      const context = by.contextWith(appointingGrant(by.reach(place.area), before.role));
      if (before.lastDay < istDay(now)) {
        throw validationFailed([
          {
            path: 'lastDay',
            message: 'The last day of this role has passed. Cancel the invite and make a new one.',
          },
        ]);
      }
      await refuseUnlessAllowed(before.emailNorm);
      const { code, fields } = newCode(now);
      const invite: InviteRecord = { ...before, ...fields, invitedBy: by.accountId };
      await withTransaction(
        client,
        async (session) => {
          const written = await invites.updateOne(
            { _id: before._id },
            { $set: { ...fields, invitedBy: by.accountId } },
            { session },
          );
          // Accepted or cancelled since it was read.
          if (written.matchedCount !== 1) throw notFound();
          await audit(session, 'invite.sentAgain', invite, context);
        },
        { clock },
      );
      return viewOf(await send(invite, code, by.call), place.view);
    },

    async cancel(inviteId: string, by: Appointer) {
      const invite = await byId(inviteId);
      const { area } = (await places.known([invite.scope], by.call))(invite.scope);
      const context = by.contextWith(appointingGrant(by.reach(area), invite.role));
      await withTransaction(
        client,
        async (session) => {
          const gone = await invites.deleteOne({ _id: invite._id }, { session });
          if (gone.deletedCount !== 1) throw notFound();
          await audit(session, 'invite.cancelled', invite, context);
        },
        { clock },
      );
    },

    async start(codeHash: string, app: App | undefined) {
      const invite = await invites.findOne(live(codeHash, clock.now()), timeOf());
      if (invite === null) throw setupInvalid();
      if (app !== undefined) checkApp(invite.role, app);
      if (!(await allowlist.isAllowed(invite.emailNorm))) throw notAllowlisted();
      const secret = newTotpSecret();
      const pendingSecret = authenticators.sealPending(secret, {
        collection: INVITES,
        recordId: codeHash,
      });
      // One conditional write: an invite accepted, sent again or run out by now gets no secret.
      const kept = await invites.updateOne(live(codeHash, clock.now()), {
        $set: { pendingSecret },
      });
      if (kept.matchedCount !== 1) throw setupInvalid();
      return { email: invite.emailNorm, secret };
    },

    async accept({ codeHash, password, code, app, context }: AcceptInvite) {
      const invite = await invites.findOne(live(codeHash, clock.now()), timeOf());
      if (invite === null || invite.pendingSecret === null) throw setupInvalid();
      const { emailNorm, name, role, pendingSecret } = invite;
      checkApp(role, app);
      if (!(await allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      // The password's own checks first (SR-013): a 400 that says why, with no try taken.
      const prepared = await credentials.prepare(password);
      const secret = authenticators.openPending(pendingSecret, {
        collection: INVITES,
        recordId: codeHash,
      });
      // A new secret has used no code yet.
      const step = verifyTotp(secret, code, { now: clock.now().getTime(), after: 0 });
      if (step === undefined) {
        await invites.updateOne(live(codeHash, clock.now()), { $inc: { attempts: 1 } });
        throw codeWrong();
      }
      const done = await withTransaction(
        client,
        async (session) => {
          const spent = await invites.deleteOne(
            { ...live(codeHash, clock.now()), pendingSecret },
            { session },
          );
          if (spent.deletedCount !== 1) throw setupInvalid();
          const account = await accounts.create(
            {
              family: 'staff',
              emailNorm,
              personId: await accounts.personOf(emailNorm, session),
              name,
            },
            session,
          );
          const accountId = account._id.toHexString();
          const grant = await grants.give(
            {
              accountId,
              role,
              code: Number(invite.scope.id),
              validUntil: endOf(invite.lastDay),
              grantedBy: invite.invitedBy,
            },
            session,
          );
          // A new account has no grant yet, so it always gets one.
          if (grant === undefined) throw setupInvalid();
          await credentials.save(accountId, prepared, session);
          const recoveryCodes = await authenticators.enroll({ accountId, secret, step }, session);
          const target = { type: 'account', id: accountId };
          const own = { target, version: 0, before: null, context, accountId };
          await appendAudit(outbox, db, session, {
            ...own,
            name: 'invite.accepted',
            after: grantFields(grant),
          });
          await appendAudit(outbox, db, session, {
            ...own,
            name: 'authenticator.enrolled',
            after: { purpose: 'invite' },
          });
          return { accountId, recoveryCodes, grant };
        },
        { clock },
      );
      await notify.raiseAlert(grantGivenAlert(done.grant), {
        actor: undefined,
        requestId: context.requestId,
      });
      return { accountId: done.accountId, recoveryCodes: done.recoveryCodes };
    },
  });
}
