import {
  networkOf,
  notFound,
  unauthenticated,
  type Actor,
  type Cookie,
  type Grant,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import {
  identityRoutes,
  SESSION_COOKIE_PATH,
  SESSION_COOKIES,
  type App,
  type AuditActor,
} from '@beautinique/shared-contracts';

import type { Allowlist, AllowlistEntry } from './allowlist.ts';
import { contextOf, type ChangeContext, type RequestPlace } from './audit-trail.ts';
import type { AuthenticatorFlows, OwnStep } from './authenticator-flows.ts';
import { DEVICE_COOKIE_SECONDS, type Devices } from './devices.ts';
import type { PasswordReset } from './reset.ts';
import { emailOrRefuse, proofOf } from './reset.ts';
import type { SessionRecord, Sessions, SessionTokens } from './sessions.ts';
import type { Setup } from './setup.ts';
import type { SignIn, SignedIn } from './sign-in.ts';

export { BROWSER_MAX, type RequestPlace } from './audit-trail.ts';

export interface IdentityRoutesOptions {
  kit: ServerKit;
  allowlist: Allowlist;
  reset: PasswordReset;
  signIn: SignIn;
  sessions: Sessions;
  devices: Devices;
  setup: Setup;
  flows: AuthenticatorFlows;
  /** A sign-in that took a recovery code: the account's security email (D-491). */
  onRecoveryCodeUsed: (signedIn: SignedIn, app: App, place: RequestPlace) => Promise<void>;
  /** A setup that is done: the account's security email (D-491). */
  onEnrolled: (accountId: string, app: App, place: RequestPlace) => Promise<void>;
  /** A refresh token used again: the session has ended; its audit event and email (SR-028). */
  onReused: (session: SessionRecord, place: RequestPlace) => Promise<void>;
  /** An entry taken off the allowlist: the sessions of the emails it let in end (D-489). */
  onRemoved: (entry: AllowlistEntry) => Promise<void>;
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

const entryOf = (entry: AllowlistEntry) => ({
  id: entry._id.toHexString(),
  email: entry.emailNorm,
  kind: entry.kind,
  note: entry.note,
  addedAt: entry.addedAt.toISOString(),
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

/**
 * The routes of identity (TASK 08 §3.9 to §3.11): the owner's allowlist in Master, where a route
 * adds only an `exact` entry; a staff password reset by the email's code and the authenticator;
 * the staff sign-in's two steps; a setup token's two steps; the step-up, new recovery codes and
 * Master's reset of another staff account's authenticator; and a session's refresh and sign-out,
 * by their cookies (D-477, D-489, D-491).
 */
export function identityRegistrations(options: IdentityRoutesOptions): Registration[] {
  const { kit, allowlist, reset, signIn, sessions, devices, setup, flows } = options;
  const routes = identityRoutes;
  return [
    kit.route(routes.allowlist.list, async () => ({
      entries: (await allowlist.list()).map(entryOf),
    })),
    kit.route(routes.allowlist.add, async (ctx) => {
      const { emailNorm } = emailOrRefuse(ctx.body.email);
      const entry = await allowlist.add(
        { emailNorm, kind: 'exact', note: ctx.body.note ?? null },
        changeOf(ctx),
      );
      return entryOf(entry);
    }),
    kit.route(routes.allowlist.remove, async (ctx) => {
      const removed = await allowlist.remove(ctx.params.entryId, changeOf(ctx));
      if (removed === undefined) throw notFound();
      await options.onRemoved(removed);
    }),
    kit.route(routes.passwordReset.code, async ({ body, ip, userAgent, requestId }) =>
      reset.requestCode({ email: body.email, app: body.app, ip, userAgent, requestId }),
    ),
    kit.route(routes.passwordReset.finish, async ({ body, ip, userAgent, requestId }) => {
      await reset.finish({
        challengeId: body.challengeId,
        emailCode: body.emailCode,
        password: body.password,
        app: body.app,
        proof: proofOf(body),
        ip,
        userAgent,
        requestId,
      });
    }),
    kit.route(routes.signIn.password, async ({ body, ip, cookies, setCookie }) =>
      signIn.password({
        ...body,
        ip,
        // Only a right password makes a device: a wrong one leaves no record.
        device: async () => {
          const at = await devices.ensure(cookies[SESSION_COOKIES.device], body.app);
          if (at.newCookie !== undefined) setCookie(deviceCookie(at.newCookie));
          return at.deviceId;
        },
      }),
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
      });
      setSession(setCookie, signedIn.tokens);
      if (proof.kind === 'recoveryCode') {
        await options.onRecoveryCodeUsed(signedIn, body.app, { ip, userAgent, requestId });
      }
      return { recoveryCodesLeft: signedIn.recoveryCodesLeft };
    }),
    kit.route(routes.setup.authenticator, async ({ body }) => setup.start(body.token)),
    kit.route(routes.setup.finish, async ({ body, ip, userAgent, requestId }) => {
      const place = { ip, userAgent, requestId };
      const done = await setup.finish({
        token: body.token,
        password: body.password,
        code: body.code,
        context: contextOf(place, null),
      });
      await options.onEnrolled(done.accountId, body.app, place);
      return { recoveryCodes: done.recoveryCodes };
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
      throw unauthenticated();
    }),
    kit.route(routes.session.signOut, async ({ cookies, setCookie }) => {
      const token = cookies[SESSION_COOKIES.refresh];
      if (token !== undefined) await sessions.signOut(token);
      clearSession(setCookie);
    }),
  ];
}
