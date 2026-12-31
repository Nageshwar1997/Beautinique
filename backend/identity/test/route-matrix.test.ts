import { existsSync } from 'node:fs';

import {
  createMemoryIdempotencyStore,
  createRouteRunner,
  type Actor,
  type Grant,
  type Scope,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  APPS,
  AREA_ROLES,
  CONTRACT_ROUTES,
  NATIONAL_ROLES,
  STORE_ROLES,
  type AnyRoute,
  type App,
  type AreaRole,
  type ScopeType,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import { describe, expect, it } from 'vitest';

import {
  accountOwnerGrants,
  opensApp,
  ownGrantsOf,
  permissionsOfSubRole,
  storeStaffGrants,
  SUB_ROLE_CHOICES,
  SYSTEM_ROLES,
} from '../src/grants.ts';

// The matrix of every route and every role (RT-35, SR-032). It is here because the roles are
// identity's: what each of them may do is in ./roles.test.ts, and this says which routes that opens,
// in which app. A route of the contracts with no row fails, so none goes out before someone has
// written down who may call it. The gateway's side is backend/gateway/test/route-matrix.test.ts, and
// whose things a call reaches is each service's scope-matrix.int.test.ts.

const clock = createFakeClock(new Date('2026-12-30T06:00:00.000Z'));

/** Where each role of an area has its place here. */
const PLACES: Readonly<Record<AreaRole, Scope>> = {
  stateAdmin: { type: 'state', id: '27' },
  superAdmin: { type: 'district', id: '490' },
  admin: { type: 'subDistrict', id: '4185' },
};

const OWN: ReadonlySet<string> = new Set(
  CONTRACT_ROUTES.flatMap(({ permission }) =>
    permission !== 'public' && permission.scope === 'self' ? [permission.name] : [],
  ),
);

/** The grants of a role in its place, as a session has them: of what is its own, `self`. */
const grantsIn = (role: string, permissions: readonly string[], scope: Scope): Grant[] =>
  permissions.map((permission) => ({
    role,
    permission,
    scope: scope.type !== 'global' && OWN.has(permission) ? { type: 'self' } : scope,
  }));

function subRoleUnder(base: AreaRole, chosen: readonly string[]): Grant[] {
  const id = `${base}${'a'.repeat(24)}` as SubRoleId;
  return grantsIn(id, permissionsOfSubRole(id, chosen), PLACES[base]);
}

/** The store that an Account Owner has, and that its people have their role in (D-554). */
const STORE = 'e'.repeat(24);
/** An account that signed in with a code by email, because it has no authenticator (D-554 rule 7). */
const BARE = '/noAuthenticator';

/**
 * Each kind of account. A sub-role is there twice: with all that Master may choose, and with nothing.
 * So is each role in a store: with an authenticator and without one, though a session of a role that
 * asks for one never opens without it.
 */
const KINDS: ReadonlyMap<string, Grant[]> = new Map([
  ['customer', ownGrantsOf('customer')],
  ['seller', ownGrantsOf('seller')],
  ['accountOwner', [...ownGrantsOf('seller'), ...accountOwnerGrants(STORE)]],
  ...STORE_ROLES.flatMap((role): [string, Grant[]][] => [
    [role, storeStaffGrants(role, STORE)],
    [`${role}${BARE}`, storeStaffGrants(role, STORE)],
  ]),
  ['master', grantsIn('master', SYSTEM_ROLES.master, { type: 'global' })],
  ...AREA_ROLES.flatMap((role): [string, Grant[]][] => [
    [role, grantsIn(role, SYSTEM_ROLES[role], PLACES[role])],
    [`${role}/sub`, subRoleUnder(role, SUB_ROLE_CHOICES[role])],
    [`${role}/bare`, subRoleUnder(role, [])],
  ]),
  ...NATIONAL_ROLES.map((role): [string, Grant[]] => [
    role,
    grantsIn(role, SYSTEM_ROLES[role], { type: 'national' }),
  ]),
]);

/** Every caller there can be: a kind of account in an app that opens for it, `admin@admin`. */
const CALLERS: ReadonlyMap<string, Actor> = new Map(
  [...KINDS].flatMap(([kind, grants]) =>
    APPS.filter((app) => (kind === 'customer' ? app === 'customer' : opensApp(grants, app))).map(
      (app): [string, Actor] => [
        `${kind}@${app}`,
        {
          accountId: 'a'.repeat(24),
          personId: 'b'.repeat(24),
          app,
          sessionId: 'c'.repeat(24),
          deviceId: 'd'.repeat(24),
          authenticator: !kind.endsWith(BARE),
          stepUpUntil: clock.now().getTime() + 60_000,
          grants,
        },
      ],
    ),
  ),
);

const STATE_ADMIN = 'stateAdmin@super-admin';
const SUPER_ADMIN = 'superAdmin@super-admin';
const ADMIN = 'admin@admin';
/** Whoever has a role in the Super Admin app, sub-roles too. */
const IN_SUPER_ADMIN = ['stateAdmin', 'superAdmin'].flatMap((role) =>
  ['', '/sub', '/bare'].map((sub) => `${role}${sub}@super-admin`),
);
const IN_ADMIN = [ADMIN, 'admin/sub@admin', 'admin/bare@admin'];
const LEAD = 'sellerOpsLead@admin';
const SELLER_OPS = [LEAD, 'sellerOpsExecutive@admin'];
/** A seller before the approval and after it: what is the account's own is the same. */
const OWNER = 'accountOwner@seller';
const SELLERS = ['seller@seller', OWNER];
/** The people of a store (D-554): with an authenticator, whether their role asks for it or not. */
const WITH_AUTHENTICATOR = STORE_ROLES.map((role) => `${role}@seller`);
const STORE_STAFF = [...WITH_AUTHENTICATOR, ...STORE_ROLES.map((role) => `${role}${BARE}@seller`)];
const EVERY_STAFF = [
  'master@master',
  'master@super-admin',
  'master@admin',
  'master@support-desk',
  ...IN_SUPER_ADMIN,
  ...IN_ADMIN,
  ...SELLER_OPS,
];

interface Row {
  /** The widest thing its permission is of; `public` asks for no session. */
  scope: ScopeType | 'public';
  /** The callers it answers; every other gets a 403, and a call with no session a 401. */
  who: readonly string[];
  /** The apps of a public route: the gateway's to keep, so they are written here. */
  apps?: readonly App[];
  routes: readonly string[];
}

const PASSWORD_APPS: readonly App[] = [
  'admin',
  'finance',
  'growth-studio',
  'logistics-ops',
  'master',
  'seller',
  'super-admin',
  'support-desk',
];

/** Who may call each route. A new route joins the row of those who may, or gets its own. */
const MATRIX: readonly Row[] = [
  // With no session.
  {
    scope: 'public',
    who: [],
    apps: APPS,
    routes: ['identity.session.refresh', 'identity.session.sign_out', 'logs.client_errors.create'],
  },
  {
    scope: 'public',
    who: [],
    apps: PASSWORD_APPS,
    routes: [
      'identity.password_reset.code',
      'identity.password_reset.finish',
      'identity.setup.authenticator',
      'identity.setup.finish',
      'identity.sign_in.authenticator',
      'identity.sign_in.password',
    ],
  },
  {
    scope: 'public',
    who: [],
    apps: ['seller'],
    routes: [
      'identity.policy.get',
      'identity.sign_in.email',
      'identity.sign_in.enroll',
      'identity.sign_in.send_code',
      'identity.sign_up.code',
      'identity.sign_up.email',
      'identity.sign_up.finish',
      'identity.sign_up.state',
    ],
  },
  { scope: 'public', who: [], apps: ['customer'], routes: ['logistics.pincode.check'] },

  // What is the account's own.
  {
    scope: 'self',
    who: ['customer@customer', ...SELLERS, ...STORE_STAFF, ...EVERY_STAFF],
    routes: [
      'identity.session.current',
      'identity.sessions.end',
      'identity.sessions.end_others',
      'identity.sessions.list',
      'notify.inbox.list',
      'notify.inbox.mark_all_read',
      'notify.inbox.mark_read',
      'notify.inbox.unread_count',
    ],
  },
  {
    scope: 'self',
    who: [...SELLERS, ...WITH_AUTHENTICATOR, ...EVERY_STAFF],
    routes: ['identity.authenticator.recovery_codes', 'identity.authenticator.step_up'],
  },
  // By choice, where the role asks for none (D-554 rule 7).
  {
    scope: 'self',
    who: STORE_STAFF,
    routes: ['identity.authenticator.add', 'identity.authenticator.start'],
  },
  {
    scope: 'self',
    who: ['customer@customer'],
    routes: [
      'logistics.waitlist.join',
      'logistics.waitlist.leave',
      'logistics.waitlist.mine',
      'notify.push.get',
      'notify.push.subscribe',
      'notify.push.unsubscribe',
    ],
  },
  {
    scope: 'self',
    who: SELLERS,
    routes: [
      'catalog.appeal.send',
      'catalog.appeal.take_back',
      'catalog.application.brand',
      'catalog.application.business',
      'catalog.application.contacts',
      'catalog.application.gst',
      'catalog.application.mine',
      'catalog.application.options',
      'catalog.application.send',
      'catalog.application.start',
      'catalog.application.take_back',
      'catalog.document.add',
      'catalog.document.link',
      'catalog.document.remove',
      'catalog.document.upload',
      'identity.policy.agree',
      'identity.seller_notice.agree',
    ],
  },

  // A seller's store, once it is approved (D-553 rule 7): its record is for all its people, and the
  // rest for its owner (D-554 rules 1 and 4).
  { scope: 'seller', who: [OWNER, ...STORE_STAFF], routes: ['catalog.store.mine'] },
  {
    scope: 'seller',
    who: [OWNER],
    routes: [
      'catalog.store_contacts.change',
      'catalog.store_contacts.mine',
      'catalog.store_state.document',
      'catalog.store_state.send',
      'catalog.store_state.take_back',
      'catalog.store_state.upload',
      'identity.store_staff.cancel',
      'identity.store_staff.change',
      'identity.store_staff.give_again',
      'identity.store_staff.invite',
      'identity.store_staff.list',
      'identity.store_staff.remove',
      'identity.store_staff.send_again',
    ],
  },

  // The areas and their staff.
  {
    scope: 'subDistrict',
    who: ['master@master', 'master@super-admin', 'master@admin', ...IN_SUPER_ADMIN, ...IN_ADMIN],
    routes: [
      'logistics.area.mine',
      'logistics.district.get',
      'logistics.pincode.list',
      'logistics.pincode.unmapped',
      'logistics.state.get',
      'logistics.state.list',
      'logistics.sub_district.get',
      'logistics.sub_district_delivery.get',
    ],
  },
  {
    scope: 'subDistrict',
    who: ['master@master', 'master@super-admin', ...IN_SUPER_ADMIN],
    routes: ['logistics.district_delivery.get'],
  },
  {
    scope: 'subDistrict',
    who: ['master@super-admin', 'master@admin', ...IN_SUPER_ADMIN, ...IN_ADMIN],
    routes: ['logistics.pincode.places'],
  },
  {
    scope: 'subDistrict',
    who: [
      'master@master',
      'master@super-admin',
      'master@admin',
      STATE_ADMIN,
      'stateAdmin/sub@super-admin',
      SUPER_ADMIN,
      'superAdmin/sub@super-admin',
      ADMIN,
      'admin/sub@admin',
    ],
    routes: ['logistics.pincode.look', 'logistics.pincode.look_again'],
  },
  {
    scope: 'subDistrict',
    who: ['master@master', 'master@super-admin', 'master@admin', STATE_ADMIN, SUPER_ADMIN, ADMIN],
    routes: ['logistics.pincode.primary', 'logistics.sub_district.switch'],
  },
  {
    scope: 'subDistrict',
    who: ['master@admin', ADMIN, 'admin/sub@admin'],
    routes: ['logistics.hub.archive', 'logistics.hub.save'],
  },
  {
    scope: 'subDistrict',
    who: ['master@master', 'master@super-admin', STATE_ADMIN, SUPER_ADMIN],
    routes: [
      'identity.invites.cancel',
      'identity.invites.create',
      'identity.invites.list',
      'identity.invites.send_again',
      'identity.staff.change_role',
      'identity.staff.give_role',
      'identity.staff.list',
      'identity.staff.remove_role',
      'identity.staff.roles',
    ],
  },
  {
    scope: 'subDistrict',
    who: ['master@super-admin', STATE_ADMIN, SUPER_ADMIN],
    routes: ['identity.staff.of_district', 'identity.staff.of_state'],
  },
  {
    scope: 'subDistrict',
    who: ['master@master'],
    routes: [
      'identity.sub_roles.list',
      'logistics.district_delivery.change',
      'logistics.india_delivery.change',
      'logistics.india_delivery.get',
      'logistics.staff_plan.get',
      'logistics.state_delivery.change',
      'logistics.state_delivery.get',
      'logistics.sub_district_delivery.change',
    ],
  },
  {
    scope: 'district',
    who: ['master@master', 'master@super-admin', STATE_ADMIN, SUPER_ADMIN],
    routes: ['logistics.district.switch'],
  },
  {
    scope: 'district',
    who: ['master@master', 'master@super-admin', 'master@admin', STATE_ADMIN, SUPER_ADMIN],
    routes: ['logistics.pincode.override'],
  },
  {
    scope: 'district',
    who: [
      'master@super-admin',
      STATE_ADMIN,
      'stateAdmin/sub@super-admin',
      SUPER_ADMIN,
      'superAdmin/sub@super-admin',
    ],
    routes: ['logistics.warehouse.archive', 'logistics.warehouse.save'],
  },
  { scope: 'state', who: ['master@master'], routes: ['logistics.state.switch'] },
  {
    scope: 'state',
    who: ['master@super-admin', STATE_ADMIN, 'stateAdmin/sub@super-admin'],
    routes: [
      'logistics.legal.add',
      'logistics.legal.change',
      'logistics.legal.get',
      'logistics.legal.remove',
    ],
  },

  // The whole country: Seller Ops answers a seller, Master only reads, and an appeal is the Lead's
  // (D-553 rules 3 and 4).
  {
    scope: 'national',
    who: ['master@master', 'master@admin', ...SELLER_OPS],
    routes: [
      'catalog.seller.counts',
      'catalog.seller.queue',
      'catalog.seller.review',
      'catalog.store_state.queue',
    ],
  },
  {
    scope: 'national',
    who: SELLER_OPS,
    routes: [
      'catalog.seller.approve',
      'catalog.seller.document',
      'catalog.seller.reject',
      'catalog.store_state.approve',
      'catalog.store_state.open_document',
      'catalog.store_state.reject',
    ],
  },
  { scope: 'national', who: [LEAD], routes: ['catalog.appeal.approve', 'catalog.appeal.keep'] },

  // Master's alone.
  {
    scope: 'global',
    who: ['master@master'],
    routes: [
      'audit.entries.list',
      'audit.request_logs.list',
      'audit.security_events.list',
      'gateway.backup.record',
      'gateway.dead_letter.retry',
      'gateway.failed_timer.retry',
      'gateway.kill_switch.change',
      'gateway.kill_switch.read',
      'gateway.ops_status.read',
      'gateway.settings.change',
      'gateway.settings.read',
      'identity.allowlist.add',
      'identity.allowlist.list',
      'identity.allowlist.remove',
      'identity.authenticator.reset',
      'identity.sellers.list',
      'identity.sessions.end_all',
      'identity.sub_roles.change',
      'identity.sub_roles.create',
      'identity.sub_roles.remove',
      'logistics.location.get',
      'logistics.location_import.apply',
      'logistics.location_import.check',
      'logistics.location_import.create',
      'logistics.location_import.get',
      'logistics.location_import.list',
      'logistics.location_import.part',
      'logistics.staff_plan.change',
      'logistics.waitlist.district',
      'logistics.waitlist.summary',
      'notify.alert_days.get',
      'notify.alert_device.get',
      'notify.alert_device.others',
      'notify.alert_device.remove',
      'notify.alert_device.subscribe',
      'notify.alert_device.test',
      'notify.alert_device.unsubscribe',
      'notify.ops_inbox.list',
      'notify.ops_inbox.mark_all_read',
      'notify.ops_inbox.mark_read',
      'notify.ops_inbox.unread_count',
      'notify.security_inbox.list',
      'notify.security_inbox.mark_all_read',
      'notify.security_inbox.mark_read',
      'notify.security_inbox.unread_count',
    ],
  },
];

/** The apps that no account of R1 opens yet: a route may name them ahead of their roles. */
const NOBODY_YET: readonly App[] = [
  'creator',
  'delivery',
  'finance',
  'growth-studio',
  'logistics-ops',
];
/** The apps that a route names although nobody who opens them may call it, with why: none now. */
const IDLE: Readonly<Record<string, readonly App[]>> = {};

const ROWS: ReadonlyMap<string, Row> = new Map(
  MATRIX.flatMap((row) => row.routes.map((id): [string, Row] => [id, row])),
);

/** What the matrix lacks of these routes, and what it has that is no route of theirs. */
function gapsIn(routes: readonly AnyRoute[]) {
  const ids = new Set(routes.map((route) => route.id));
  return {
    unlisted: [...ids].filter((id) => !ROWS.has(id)),
    stale: [...ROWS.keys()].filter((id) => !ids.has(id)),
  };
}

/** What the server kit answers a caller at a route: its refusal, or that the call goes on. */
async function answerOf(route: AnyRoute, actor: Actor | undefined): Promise<401 | 403 | 'in'> {
  const run = createRouteRunner(route, () => Promise.resolve(undefined), {
    clock,
    logger: { error: () => undefined },
    idempotency: createMemoryIdempotencyStore(),
  });
  const { status } = await run({
    params: {},
    query: {},
    body: undefined,
    headers: {},
    requestId: 'req-matrix',
    actor,
  });
  // Past the permission it has no input, or an empty answer: a 400 or a 500, and not a refusal.
  return status === 401 || status === 403 ? status : 'in';
}

const sorted = (list: readonly string[]) => [...list].sort();

describe('RT-35, SR-032: every route with every role', () => {
  it('has each route of the contracts in one row, and no other', () => {
    expect(gapsIn(CONTRACT_ROUTES)).toEqual({ unlisted: [], stale: [] });
    expect(MATRIX.flatMap((row) => row.routes)).toHaveLength(CONTRACT_ROUTES.length);
  });

  it('fails for a route that nobody has listed, and for a row whose route is gone', () => {
    const [first, ...others] = CONTRACT_ROUTES as readonly [AnyRoute, ...AnyRoute[]];
    const added: AnyRoute = { ...first, id: 'audit.entries.erase' };
    expect(gapsIn([...CONTRACT_ROUTES, added])).toEqual({
      unlisted: ['audit.entries.erase'],
      stale: [],
    });
    expect(gapsIn(others)).toEqual({ unlisted: [], stale: [first.id] });
  });

  it('names only callers that there are, and every kind of account is one', () => {
    for (const row of MATRIX) {
      for (const who of row.who) expect([...CALLERS.keys()], who).toContain(who);
    }
    expect(sorted([...CALLERS.keys()])).toEqual(
      sorted(['customer@customer', ...SELLERS, ...STORE_STAFF, ...EVERY_STAFF]),
    );
  });

  it.each(CONTRACT_ROUTES.map((route): [string, AnyRoute] => [route.id, route]))(
    '%s answers only those in its row',
    async (id, route) => {
      const row = ROWS.get(id);
      expect(row, `${id} has no row`).toBeDefined();
      if (row === undefined) return;

      expect(route.permission === 'public' ? 'public' : route.permission.scope).toBe(row.scope);
      if (row.scope === 'public') {
        expect(await answerOf(route, undefined)).toBe('in');
        expect(sorted(route.apps)).toEqual(sorted(row.apps ?? []));
        return;
      }
      expect(await answerOf(route, undefined)).toBe(401);
      const letIn: string[] = [];
      for (const [who, actor] of CALLERS) {
        const answer = await answerOf(route, actor);
        if (answer === 'in') letIn.push(who);
        else expect(answer, who).toBe(403);
      }
      expect(sorted(letIn)).toEqual(sorted(row.who));
    },
  );

  // An app that a route names for nobody is a mistake in one of the two, or is written in `IDLE`.
  it('names no app where nobody may call the route', () => {
    const opened = (list: readonly string[]) => new Set(list.map((who) => who.split('@')[1]));
    const open = opened([...CALLERS.keys()]);
    expect(APPS.filter((app) => !open.has(app))).toEqual(NOBODY_YET);
    const idle = CONTRACT_ROUTES.flatMap((route): [string, App[]][] => {
      if (route.permission === 'public') return [];
      const used = opened(ROWS.get(route.id)?.who ?? []);
      const apps = route.apps.filter((app) => open.has(app) && !used.has(app));
      return apps.length === 0 ? [] : [[route.id, apps]];
    });
    expect(Object.fromEntries(idle)).toEqual(IDLE);
  });

  // Past its permission, a route for less than the whole country still asks whose thing it is.
  it('has the scope matrix of every service with such a route', () => {
    const services = new Set(
      CONTRACT_ROUTES.filter(
        ({ permission }) =>
          permission !== 'public' && !['national', 'global'].includes(permission.scope),
      ).map((route) => route.service),
    );
    expect(sorted([...services])).toEqual(['catalog', 'identity', 'logistics', 'notify']);
    for (const service of services) {
      const file = new URL(`../../${service}/test/scope-matrix.int.test.ts`, import.meta.url);
      expect(existsSync(file), `backend/${service}/test/scope-matrix.int.test.ts`).toBe(true);
    }
  });
});
