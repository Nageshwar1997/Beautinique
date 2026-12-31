import {
  authorize,
  forbidden,
  networkOf,
  notFound,
  unauthenticated,
  type Actor,
  type Cookie,
  type Grant,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  APPOINTED_ROLES,
  AREA_ROLES,
  CONTRACT_ROUTES,
  identityRoutes,
  isStoreRole,
  permissionsByApp,
  SESSION_COOKIE_PATH,
  SESSION_COOKIES,
  type App,
  type AuditActor,
  type PermissionName,
  type StoreRole,
} from '@beautinique/shared-contracts';

import type { Accounts } from './accounts.ts';
import type { Allowlist, AllowlistEntry } from './allowlist.ts';
import { entryAllows } from './allowlist-match.ts';
import { contextOf, type ChangeContext, type RequestPlace } from './audit-trail.ts';
import type { AuthenticatorFlows, OwnStep } from './authenticator-flows.ts';
import { DEVICE_COOKIE_SECONDS, type Devices } from './devices.ts';
import type { EndAll } from './end-all.ts';
import { signedOutElsewhere } from './errors.ts';
import { lastDayOf, rolesGivenBy, type AreaOf } from './grants.ts';
import type { Consents } from './consents.ts';
import type { Invites } from './invites.ts';
import type { DeviceOwner, MyDevices } from './my-devices.ts';
import type { OwnAuthenticator } from './own-authenticator.ts';
import type { Policies } from './policies.ts';
import type { PasswordReset } from './reset.ts';
import { emailOrRefuse, proofOf, resetProofOf } from './reset.ts';
import type { SessionRecord, Sessions, SessionTokens } from './sessions.ts';
import type { Setup } from './setup.ts';
import type { Sellers } from './sellers.ts';
import type { SignIn } from './sign-in.ts';
import type { SignUp } from './sign-up.ts';
import type { StaffWatch } from './staff-watch.ts';
import type { Appointer, Staff, StaffReader } from './staff.ts';
import type { StoreOwner, StoreStaff } from './store-staff.ts';
import type { SubRoles } from './sub-roles.ts';

export { BROWSER_MAX, type RequestPlace } from './audit-trail.ts';

export interface IdentityRoutesOptions {
  kit: ServerKit;
  clock: Clock;
  accounts: Accounts;
  allowlist: Allowlist;
  reset: PasswordReset;
  signIn: SignIn;
  /** The sign-up of the apps whose people make their own account (D-551). */
  signUp: SignUp;
  /** The words of the kill switch while sign-ups are paused; `null` while they are not. */
  signUpsPaused: () => Promise<string | null>;
  /** The sellers' accounts, for Master (D-551 rule 5). */
  sellers: Sellers;
  /** The texts in their versions, and what a seller agrees to (D-552). */
  policies: Policies;
  consents: Consents;
  sessions: Sessions;
  devices: Devices;
  setup: Setup;
  flows: AuthenticatorFlows;
  /** An authenticator by one's own choice, from the Security page (D-554 rule 7). */
  ownAuthenticator: OwnAuthenticator;
  /** A seller's own staff and their invites (D-554). */
  storeStaff: StoreStaff;
  /** "End all sessions" of Master's page (SR-009, D-521). */
  endAll: EndAll;
  /** "My devices": the account's own sessions (D-533, D-535). */
  myDevices: MyDevices;
  /** The staff with their roles in places, and the invites to one (D-545). */
  staff: Staff;
  invites: Invites;
  /** Who answers for the places of a state or a district, for its page (D-547). */
  staffWatch: StaffWatch;
  /** The sub-roles that Master makes (D-546). */
  subRoles: SubRoles;
  /** A setup that is done: the account's security email (D-491). */
  onEnrolled: (accountId: string, app: App, place: RequestPlace) => Promise<void>;
  /** A refresh token used again: the session has ended; its audit event and email (SR-028). */
  onReused: (session: SessionRecord, place: RequestPlace) => Promise<void>;
  /** A session signed out: its browser gets no more push of its person's news (SR-074). */
  onSignedOut: (sessionId: string) => Promise<void>;
}

// The session's cookies (SR-027): the access token to every path, the refresh token to the
// session's routes only, and the device for a year.
const accessCookie = (value: string, maxAgeSeconds: number): Cookie => ({
  name: SESSION_COOKIES.access,
  value,
  path: '/',
  maxAgeSeconds,
  sameSite: 'Lax',
});
const refreshCookie = (value: string, maxAgeSeconds: number): Cookie => ({
  name: SESSION_COOKIES.refresh,
  value,
  path: SESSION_COOKIE_PATH,
  maxAgeSeconds,
  sameSite: 'Strict',
});
const deviceCookie = (value: string): Cookie => ({
  name: SESSION_COOKIES.device,
  value,
  path: '/',
  maxAgeSeconds: DEVICE_COOKIE_SECONDS,
  sameSite: 'Lax',
});

function setSession(setCookie: (cookie: Cookie) => void, tokens: SessionTokens): void {
  setCookie(accessCookie(tokens.access.token, tokens.access.maxAgeSeconds));
  setCookie(refreshCookie(tokens.refresh.token, tokens.refresh.maxAgeSeconds));
}

// The device cookie stays: it outlives a session (D-401).
function clearSession(setCookie: (cookie: Cookie) => void): void {
  setCookie(accessCookie('', 0));
  setCookie(refreshCookie('', 0));
}

const entryOf = (entry: AllowlistEntry, keepsYouIn: boolean) => ({
  id: entry._id.toHexString(),
  email: entry.emailNorm,
  kind: entry.kind,
  note: entry.note,
  addedAt: entry.addedAt.toISOString(),
  keepsYouIn,
});

// A route that is not public always has an actor and a grant: the kit turns the rest away.
function auditActorOf(actor: Actor | undefined, grants: readonly Grant[]): AuditActor {
  const who = actor as Actor;
  return {
    accountId: who.accountId,
    personId: who.personId,
    role: (grants[0] as Grant).role,
    app: who.app,
    sessionId: who.sessionId,
  };
}

function changeOf(ctx: {
  actor: Actor | undefined;
  grants: readonly Grant[];
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}): ChangeContext {
  return contextOf(ctx, auditActorOf(ctx.actor, ctx.grants));
}

// The signed-in account's own step: its session, its app and its audit context.
function ownStepOf(ctx: {
  actor: Actor | undefined;
  grants: readonly Grant[];
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}): OwnStep {
  const actor = ctx.actor as Actor;
  return {
    accountId: actor.accountId,
    sessionId: actor.sessionId,
    app: actor.app,
    context: changeOf(ctx),
  };
}

// Who gives, changes or takes away a role: the route's own check answers for each place, so the
// audit entry has the grant that reached it, not just any of theirs.
function appointerOf(ctx: {
  actor: Actor | undefined;
  grants: readonly Grant[];
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  authorize: (resource: { area: AreaOf }) => readonly Grant[];
}): Appointer {
  return {
    accountId: (ctx.actor as Actor).accountId,
    grants: ctx.grants,
    reach: (area) => ctx.authorize({ area }),
    contextWith: (grant) => ({
      ...contextOf(ctx, auditActorOf(ctx.actor, [grant])),
      scope: grant.scope,
    }),
    call: callOf(ctx),
  };
}

// The call's request, for a question to another service.
const callOf = (ctx: { requestId: string }) => ({ actor: undefined, requestId: ctx.requestId });

// Who reads the staff: what they see of it is by their grants (D-547 rule 1).
const readerOf = (ctx: {
  actor: Actor | undefined;
  grants: readonly Grant[];
  requestId: string;
}): StaffReader => ({
  accountId: (ctx.actor as Actor).accountId,
  grants: ctx.grants,
  call: callOf(ctx),
});

// The Account Owner in their own store: the store is that of the grant that let the call in, and no
// request names one (SR-034).
function storeOwnerOf(ctx: {
  actor: Actor | undefined;
  grants: readonly Grant[];
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}): StoreOwner {
  const { scope } = ctx.grants[0] as Grant;
  // The permission's scope is a store: a grant of another kind here is a fault, never a wider reach.
  if (scope.type !== 'seller' || scope.id === undefined) throw forbidden();
  return {
    accountId: (ctx.actor as Actor).accountId,
    sellerId: scope.id,
    context: { ...changeOf(ctx), scope },
    call: callOf(ctx),
  };
}

const deviceOwnerOf = (actor: Actor | undefined): DeviceOwner => {
  const { accountId, sessionId } = actor as Actor;
  return { accountId, sessionId };
};

// The permissions each app's routes ask for, made once (CR-40).
const APP_PERMISSIONS = permissionsByApp(CONTRACT_ROUTES);

/**
 * The account's permissions that its app's routes ask for (D-498), each once: those that the server
 * would let it use now, in this session, as `authorize` decides. One that waits only for a fresh
 * authenticator code counts: the app asks for the code before the act (D-504).
 */
export function sessionPermissionsOf(actor: Actor, now: Date): PermissionName[] {
  return (APP_PERMISSIONS.get(actor.app) ?? [])
    .filter((permission) => {
      const decision = authorize(actor, permission, undefined, now);
      return decision.allowed || decision.reason === 'step-up-required';
    })
    .map((permission) => permission.name);
}

/** The role of one of a store's own staff, with its last day, for their Home (D-554 rule 4). */
export function storeRoleOf(
  actor: Pick<Actor, 'grants'>,
  now: Date,
): { role: StoreRole; lastDay: string } | undefined {
  for (const { role, validUntil } of actor.grants) {
    if (isStoreRole(role) && validUntil !== undefined && validUntil > now.getTime())
      return { role, lastDay: lastDayOf(new Date(validUntil)) };
  }
  return undefined;
}

/**
 * The routes of identity (TASK 08 §3.9 to §3.11): the owner's allowlist in Master, where a route
 * adds only an `exact` entry; a password reset by the email's code and the authenticator; the
 * sign-in's two steps; the sign-up's three, with whether it is paused (D-551); a setup token's two
 * steps; the step-up, new recovery codes and Master's reset of another account's authenticator; a session's refresh and sign-out, by
 * their cookies; the account's own live sessions, "My devices" (D-535); and Master's end of every
 * other session (D-477, D-489, D-491, D-521); and the staff with their roles in places and their
 * invites (D-545), the sub-roles that Master makes (D-546), the sellers' accounts (D-551), and the policies with what a seller agrees to (D-552). An entry that alone lets the signed-in account in
 * says so, and is never removed (D-521). A seller's own staff are their Account Owner's (D-554).
 */
export function identityRegistrations(options: IdentityRoutesOptions): Registration[] {
  const { kit, clock, accounts, allowlist, reset, signIn, sessions, devices, setup, flows } =
    options;
  const { myDevices, staff, staffWatch, invites, subRoles, signUp, sellers } = options;
  const { ownAuthenticator, storeStaff } = options;
  const routes = identityRoutes;
  // The signed-in account's email: what an entry must not lock out (D-521).
  const ownEmail = async (actor: Actor | undefined): Promise<string> => {
    const email = await accounts.emailOf((actor as Actor).accountId);
    if (email === undefined) throw unauthenticated();
    return email;
  };
  return [
    kit.route(routes.allowlist.list, async ({ actor }) => {
      const email = await ownEmail(actor);
      const entries = await allowlist.list();
      const letting = entries.filter((entry) => entryAllows(entry, email));
      const only = letting.length === 1 ? letting[0] : undefined;
      return { entries: entries.map((entry) => entryOf(entry, entry === only)) };
    }),
    kit.route(routes.allowlist.add, async (ctx) => {
      const { emailNorm } = emailOrRefuse(ctx.body.email);
      const email = await ownEmail(ctx.actor);
      const entry = await allowlist.add(
        { emailNorm, kind: 'exact', note: ctx.body.note ?? null },
        changeOf(ctx),
      );
      const letting = await allowlist.lettingIn(email);
      const id = entry._id.toHexString();
      return entryOf(entry, letting.length === 1 && letting[0] === id);
    }),
    kit.route(routes.allowlist.remove, async (ctx) => {
      const email = await ownEmail(ctx.actor);
      const out = await allowlist.remove(ctx.params.entryId, changeOf(ctx), email);
      if (out === undefined) throw notFound();
      // Their sessions ended in the transaction; the cache hears of it once it has committed.
      await sessions.forgetAccounts(out);
    }),
    kit.route(routes.sessions.list, async ({ actor }) => {
      const live = await myDevices.list(deviceOwnerOf(actor));
      return {
        sessions: live.map((session) => ({
          ...session,
          signedInAt: session.signedInAt.toISOString(),
          lastActiveAt: session.lastActiveAt.toISOString(),
          endsAt: session.endsAt.toISOString(),
        })),
      };
    }),
    kit.route(routes.sessions.end, async (ctx) => {
      const { sessionId } = ctx.params;
      // Another account's session is not there for this one (SR-033), and neither is its own.
      if (!(await myDevices.end(deviceOwnerOf(ctx.actor), sessionId, changeOf(ctx)))) {
        throw notFound();
      }
    }),
    kit.route(routes.sessions.endOthers, async (ctx) => ({
      ended: await myDevices.endOthers(deviceOwnerOf(ctx.actor), changeOf(ctx)),
    })),
    kit.route(routes.sessions.endAll, async (ctx) => ({
      ended: await options.endAll.endAllBut((ctx.actor as Actor).sessionId, changeOf(ctx)),
    })),
    kit.route(routes.passwordReset.code, async ({ body, ip, userAgent, requestId }) =>
      reset.requestCode({ email: body.email, app: body.app, ip, userAgent, requestId }),
    ),
    kit.route(routes.passwordReset.finish, async ({ body, ip, userAgent, requestId }) => {
      await reset.finish({
        challengeId: body.challengeId,
        emailCode: body.emailCode,
        password: body.password,
        app: body.app,
        proof: resetProofOf(body),
        ip,
        userAgent,
        requestId,
      });
    }),
    kit.route(routes.signIn.password, async (ctx) => {
      const { body, cookies, setCookie, ip, userAgent, requestId } = ctx;
      const { tokens, ...ticket } = await signIn.password({
        ...body,
        ip,
        userAgent,
        requestId,
        // Only a right password makes a device: a wrong one leaves no record. The cookie goes out
        // at every sign-in, a new one or the same: its year begins again, so it never ends before
        // the session that this browser gets (SR-028).
        device: async () => {
          const at = await devices.ensure(cookies[SESSION_COOKIES.device], body.app);
          setCookie(deviceCookie(at.cookie));
          return at.deviceId;
        },
      });
      // A known browser of an account with no authenticator: the session is open (D-554 rule 7).
      if (tokens !== undefined) setSession(setCookie, tokens);
      return ticket;
    }),
    kit.route(
      routes.signIn.email,
      async ({ body, cookies, setCookie, ip, userAgent, requestId }) => {
        const done = await signIn.email({
          ...body,
          deviceId: await devices.find(cookies[SESSION_COOKIES.device]),
          ip,
          userAgent,
          requestId,
        });
        if ('authenticator' in done) return done;
        setSession(setCookie, done.tokens);
        return { authenticator: null };
      },
    ),
    kit.route(routes.signIn.sendCode, async ({ body, cookies, ip, userAgent, requestId }) => {
      const deviceId = await devices.find(cookies[SESSION_COOKIES.device]);
      await signIn.sendCode({ ...body, deviceId, ip, userAgent, requestId });
    }),
    kit.route(
      routes.signIn.enroll,
      async ({ body, cookies, setCookie, ip, userAgent, requestId }) => {
        const place = { ip, userAgent, requestId };
        const deviceId = await devices.find(cookies[SESSION_COOKIES.device]);
        const done = await signIn.enroll({ ...body, ...place, deviceId });
        setSession(setCookie, done.tokens);
        await options.onEnrolled(done.accountId, body.app, place);
        return { recoveryCodes: done.recoveryCodes };
      },
    ),
    kit.route(routes.signIn.authenticator, async (ctx) => {
      const { body, cookies, setCookie, ip, userAgent, requestId } = ctx;
      const proof = proofOf(body);
      const signedIn = await signIn.authenticator({
        challengeId: body.challengeId,
        app: body.app,
        deviceId: await devices.find(cookies[SESSION_COOKIES.device]),
        proof,
        ip,
        userAgent,
        requestId,
      });
      setSession(setCookie, signedIn.tokens);
      return { recoveryCodesLeft: signedIn.recoveryCodesLeft };
    }),
    kit.route(routes.signUp.state, async () => ({ paused: await options.signUpsPaused() })),
    kit.route(routes.signUp.code, async (ctx) => {
      const { body, cookies, setCookie, ip, userAgent, requestId } = ctx;
      return signUp.requestCode({
        name: body.name,
        email: body.email,
        app: body.app,
        noticeVersion: body.noticeVersion,
        ip,
        userAgent,
        requestId,
        // Only an email of the allowlist within the limits makes a device, as a right password does.
        device: async () => {
          const at = await devices.ensure(cookies[SESSION_COOKIES.device], body.app);
          setCookie(deviceCookie(at.cookie));
          return at.deviceId;
        },
      });
    }),
    kit.route(routes.signUp.email, async ({ body, cookies }) =>
      signUp.confirmEmail({
        ...body,
        deviceId: await devices.find(cookies[SESSION_COOKIES.device]),
      }),
    ),
    kit.route(routes.signUp.finish, async ({ body, cookies, ip, userAgent, requestId }) => {
      const place = { ip, userAgent, requestId };
      const done = await signUp.finish({
        ...body,
        ...place,
        deviceId: await devices.find(cookies[SESSION_COOKIES.device]),
      });
      await options.onEnrolled(done.accountId, body.app, place);
      return { recoveryCodes: done.recoveryCodes };
    }),
    kit.route(routes.sellers.list, ({ query }) => sellers.list(query)),
    kit.route(routes.policies.get, ({ params }) => options.policies.current(params.policy)),
    kit.route(routes.policies.agree, async ({ actor, params, body }) => {
      await options.consents.agree((actor as Actor).accountId, params.policy, body.version);
    }),
    kit.route(routes.policies.sellerNotice, async ({ actor, body }) => {
      await options.consents.agreeToSellerNotice((actor as Actor).accountId, body.version);
    }),
    kit.route(routes.setup.authenticator, async (ctx) =>
      setup.start(ctx.body.token, ctx.body.app, callOf(ctx)),
    ),
    kit.route(routes.setup.finish, async ({ body, ip, userAgent, requestId }) => {
      const place = { ip, userAgent, requestId };
      const done = await setup.finish({
        token: body.token,
        password: body.password,
        code: body.code,
        app: body.app,
        adult: body.adult === true,
        noticeVersion: body.noticeVersion,
        context: contextOf(place, null),
      });
      // An account of a store's staff may have no authenticator: then there is no news of one.
      if (done.recoveryCodes.length > 0) {
        await options.onEnrolled(done.accountId, body.app, place);
      }
      return { recoveryCodes: done.recoveryCodes };
    }),
    kit.route(routes.authenticator.start, async (ctx) =>
      ownAuthenticator.start(ownStepOf(ctx), {
        password: ctx.body.password,
        deviceId: await devices.find(ctx.cookies[SESSION_COOKIES.device]),
      }),
    ),
    kit.route(routes.authenticator.add, async (ctx) => {
      const step = ownStepOf(ctx);
      const recoveryCodes = await ownAuthenticator.add(step, {
        ...ctx.body,
        deviceId: await devices.find(ctx.cookies[SESSION_COOKIES.device]),
      });
      await options.onEnrolled(step.accountId, step.app, ctx);
      return { recoveryCodes };
    }),
    kit.route(routes.authenticator.stepUp, async (ctx) => {
      const done = await flows.stepUp(ownStepOf(ctx), proofOf(ctx.body));
      return {
        stepUpUntil: done.stepUpUntil.toISOString(),
        recoveryCodesLeft: done.recoveryCodesLeft,
      };
    }),
    kit.route(routes.authenticator.recoveryCodes, async (ctx) => ({
      recoveryCodes: await flows.renewRecoveryCodes(ownStepOf(ctx), ctx.body.code),
    })),
    kit.route(routes.authenticator.reset, async (ctx) => {
      const issued = await flows.reset(ctx.params.accountId, changeOf(ctx));
      return { setupToken: issued.token, expiresAt: issued.expiresAt.toISOString() };
    }),
    kit.route(routes.session.refresh, async ({ cookies, setCookie, ip, userAgent, requestId }) => {
      const token = cookies[SESSION_COOKIES.refresh];
      const deviceId = await devices.find(cookies[SESSION_COOKIES.device]);
      const result =
        token === undefined
          ? ({ kind: 'refused' } as const)
          : await sessions.refresh(token, deviceId, networkOf(ip ?? ''));
      if (result.kind === 'renewed') {
        setSession(setCookie, result);
        return;
      }
      clearSession(setCookie);
      if (result.kind === 'reused')
        await options.onReused(result.session, { ip, userAgent, requestId });
      throw result.kind === 'endedElsewhere' ? signedOutElsewhere() : unauthenticated();
    }),
    kit.route(routes.session.current, async (ctx) => {
      const actor = ctx.actor as Actor;
      const [email, times] = await Promise.all([
        accounts.emailOf(actor.accountId),
        sessions.timesOf(actor.sessionId),
      ]);
      // The gateway checked the session a moment ago: one that has ended since signs in again.
      if (email === undefined || times === undefined) throw unauthenticated();
      const storeRole = storeRoleOf(actor, clock.now());
      return {
        accountId: actor.accountId,
        email,
        app: actor.app,
        permissions: sessionPermissionsOf(actor, clock.now()),
        stepUpUntil: times.stepUpUntil?.toISOString() ?? null,
        idleExpiresAt: times.expiresAt.toISOString(),
        endsAt: times.maxUntil.toISOString(),
        ...(storeRole === undefined ? {} : { storeRole }),
      };
    }),
    kit.route(routes.session.signOut, async ({ cookies, setCookie }) => {
      const token = cookies[SESSION_COOKIES.refresh];
      const ended = token === undefined ? undefined : await sessions.signOut(token);
      clearSession(setCookie);
      if (ended !== undefined) await options.onSignedOut(ended);
    }),
    kit.route(routes.staff.list, (ctx) => staff.list(ctx.query, readerOf(ctx))),
    kit.route(routes.staff.roles, async ({ grants }) => {
      const given = new Set(grants.flatMap((grant) => rolesGivenBy(grant.role)));
      return {
        roles: APPOINTED_ROLES.filter((role) => given.has(role)),
        subRoles: await subRoles.under(AREA_ROLES.filter((role) => given.has(role))),
      };
    }),
    kit.route(routes.staff.ofState, (ctx) =>
      staffWatch.ofState(ctx.params.stateCode, {
        reach: (area) => ctx.authorize({ area }),
        call: callOf(ctx),
      }),
    ),
    kit.route(routes.staff.ofDistrict, (ctx) =>
      staffWatch.ofDistrict(ctx.params.districtCode, {
        reach: (area) => ctx.authorize({ area }),
        call: callOf(ctx),
      }),
    ),
    kit.route(routes.staff.giveRole, (ctx) =>
      staff.give({ accountId: ctx.params.accountId, ...ctx.body }, appointerOf(ctx)),
    ),
    kit.route(routes.staff.changeRole, (ctx) =>
      staff.change({ ...ctx.params, ...ctx.body }, appointerOf(ctx)),
    ),
    kit.route(routes.staff.removeRole, (ctx) => staff.remove(ctx.params, appointerOf(ctx))),
    kit.route(routes.invites.list, (ctx) => invites.list(readerOf(ctx))),
    kit.route(routes.invites.create, (ctx) => invites.create(ctx.body, appointerOf(ctx))),
    kit.route(routes.invites.sendAgain, (ctx) =>
      invites.sendAgain(ctx.params.inviteId, appointerOf(ctx)),
    ),
    kit.route(routes.invites.cancel, (ctx) =>
      invites.cancel(ctx.params.inviteId, appointerOf(ctx)),
    ),
    kit.route(routes.storeStaff.list, (ctx) => storeStaff.list(storeOwnerOf(ctx).sellerId)),
    kit.route(routes.storeStaff.change, (ctx) =>
      storeStaff.change({ ...ctx.params, ...ctx.body }, storeOwnerOf(ctx)),
    ),
    kit.route(routes.storeStaff.remove, (ctx) =>
      storeStaff.remove(ctx.params.accountId, storeOwnerOf(ctx)),
    ),
    kit.route(routes.storeStaff.giveAgain, (ctx) =>
      storeStaff.giveAgain({ ...ctx.params, ...ctx.body }, storeOwnerOf(ctx)),
    ),
    kit.route(routes.storeStaff.invite, (ctx) => storeStaff.invite(ctx.body, storeOwnerOf(ctx))),
    kit.route(routes.storeStaff.sendAgain, (ctx) =>
      storeStaff.sendAgain(ctx.params.inviteId, storeOwnerOf(ctx)),
    ),
    kit.route(routes.storeStaff.cancel, (ctx) =>
      storeStaff.cancel(ctx.params.inviteId, storeOwnerOf(ctx)),
    ),
    kit.route(routes.subRoles.list, () => subRoles.list()),
    kit.route(routes.subRoles.create, (ctx) => subRoles.create(ctx.body, changeOf(ctx))),
    kit.route(routes.subRoles.change, (ctx) =>
      subRoles.change(ctx.params.subRoleId, ctx.body, changeOf(ctx)),
    ),
    kit.route(routes.subRoles.remove, (ctx) =>
      subRoles.remove(ctx.params.subRoleId, changeOf(ctx)),
    ),
  ];
}
