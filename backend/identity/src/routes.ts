import {
  notFound,
  type Actor,
  type Grant,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import { identityRoutes, type AuditActor } from '@beautinique/shared-contracts';

import type { Allowlist, AllowlistEntry, ChangeContext } from './allowlist.ts';
import type { PasswordReset } from './reset.ts';
import { emailOrRefuse } from './reset.ts';

/** A browser as audit keeps it: at most this many characters. */
export const BROWSER_MAX = 512;

export interface IdentityRoutesOptions {
  kit: ServerKit;
  allowlist: Allowlist;
  reset: PasswordReset;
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
  return {
    actor: auditActorOf(ctx.actor, ctx.grants),
    requestId: ctx.requestId,
    ip: ctx.ip === '' ? null : ctx.ip,
    browser:
      ctx.userAgent === null || ctx.userAgent === '' ? null : ctx.userAgent.slice(0, BROWSER_MAX),
  };
}

/**
 * The routes of identity in its first PR (TASK 08 §3.9, D-488): the owner's allowlist in Master,
 * where a route adds only an `exact` entry, and the code of a staff password reset.
 */
export function identityRegistrations({
  kit,
  allowlist,
  reset,
}: IdentityRoutesOptions): Registration[] {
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
      if (!(await allowlist.remove(ctx.params.entryId, changeOf(ctx)))) throw notFound();
    }),
    kit.route(routes.passwordReset.code, async ({ body, ip, userAgent, requestId }) =>
      reset.requestCode({ email: body.email, app: body.app, ip, userAgent, requestId }),
    ),
  ];
}
