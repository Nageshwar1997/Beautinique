// The one part of the audit service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { APPS, SERVICES } from '@beautinique/shared-contracts';
import { enum as enumOf, iso, null as nullOf, strictObject, string, type output } from 'zod';

const SERVICE_PATTERN = SERVICES.join('|');
/** A route id, as the contracts give it: `<service>.<resource>.<action>`. */
const ROUTE_ID = new RegExp(`^(${SERVICE_PATTERN})\\.[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*$`);
/** A security event's kind: `<service>.<thing>.<pastTense>`, like `identity.signIn.failed`. */
const SECURITY_KIND = new RegExp(`^(${SERVICE_PATTERN})\\.[a-z][A-Za-z0-9]*\\.[a-z][A-Za-z0-9]*$`);

const id = (name: string) =>
  string(`${name} is required.`)
    .min(1, `${name} must not be empty.`)
    .max(64, `${name} must be at most 64 characters.`);
const ip = string('ip must be text.')
  .min(1, 'ip must not be empty.')
  .max(64, 'ip must be at most 64 characters.')
  .nullable();
const browser = string('browser must be text.')
  .min(1, 'browser must not be empty.')
  .max(512, 'browser must be at most 512 characters.')
  .nullable();
const at = iso.datetime('at must be a UTC date and time, like 2026-12-03T09:00:00.000Z.');

/** A call that got a 403 `FORBIDDEN` (AC-AUDIT-2): the gateway gives it from the kit's hook. */
export const deniedCallSchema = strictObject(
  {
    routeId: string('routeId is required.').regex(
      ROUTE_ID,
      'routeId must be <service>.<resource>.<action>, with a service of the list.',
    ),
    permission: string('permission must be text.')
      .min(1, 'permission must not be empty.')
      .max(128, 'permission must be at most 128 characters.')
      .nullable(),
    actor: strictObject(
      {
        accountId: id('actor.accountId'),
        personId: id('actor.personId'),
        app: enumOf(APPS, 'actor.app must be an app of the list.'),
        sessionId: id('actor.sessionId'),
      },
      'actor must be { accountId, personId, app, sessionId }.',
    ),
    requestId: id('requestId'),
    ip,
    browser,
    at,
  },
  'A denied call is { routeId, permission, actor, requestId, ip, browser, at } and nothing else.',
);

export type DeniedCallInput = output<typeof deniedCallSchema>;

/** A security event (SR-100 rule 2, D-194): who, from where, and when; ids only. */
export const securityEventSchema = strictObject(
  {
    kind: string('kind is required.').regex(
      SECURITY_KIND,
      'kind must be <service>.<thing>.<pastTense>, with a service of the list.',
    ),
    accountId: id('accountId').nullable(),
    personId: id('personId').nullable(),
    app: enumOf(APPS, 'app must be an app of the list.').nullable(),
    sessionId: id('sessionId').nullable(),
    ip,
    browser,
    requestId: id('requestId').nullable(),
    at,
  },
  'A security event is { kind, accountId, personId, app, sessionId, ip, browser, requestId, at } and nothing else.',
);

export type SecurityEventInput = output<typeof securityEventSchema>;

/**
 * The calls other services make on audit (D-486 rule 5). A denied call and a single security event
 * are written in the call, before the caller answers; a failure is a 503, an error line and an
 * alert. `countSecurity` is for the ones that come often (a customer's wrong password or code, a
 * 429): it only counts, by network (an IPv6 /64) and account, and a minute's count is one record.
 */
export const auditFacade = defineFacade('audit', {
  recordDenied: { input: deniedCallSchema, output: nullOf() },
  recordSecurity: { input: securityEventSchema, output: nullOf() },
  countSecurity: { input: securityEventSchema, output: nullOf() },
});
