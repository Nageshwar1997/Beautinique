import { describe, expect, it } from 'vitest';

import {
  BACKUP_NOTE_MAX,
  buildOpenApi,
  buildRouteManifest,
  auditChanges,
  gatewayAuditActions,
  gatewayErrors,
  GATEWAY_ROUTES,
  gatewayPermissions,
  gatewayRoutes,
  identityErrors,
  identityKillSwitches,
  identityPermissions,
  KILL_SWITCHES,
  killSwitchesSchema,
  killSwitchStateSchema,
  mediaErrors,
  mediaKillSwitches,
  catalogPermissions,
  mediaPermissions,
  notifyPermissions,
  OPS_ITEMS_MAX,
  opsRecordsSchema,
  opsStatusSchema,
  releaseSettingSchema,
  serviceOpsSchema,
  SETTINGS_CHANGE_PERMISSIONS,
  SETTINGS_SERVICES,
  settingsPageSchema,
  settingStateSchema,
  WAKES_MAX,
} from '../src/index.ts';

const messages = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

const at = '2026-12-14T03:30:00.000Z';
const deadLetter = {
  eventId: 'a'.repeat(24),
  subscriber: 'audit',
  producer: 'identity',
  type: 'identity.audit.recorded',
  error: { type: 'TypeError', code: null },
  attempts: 8,
  failedAt: at,
};
const ops = {
  lastSweepAt: at,
  dailyJobs: [{ kind: 'audit.day.close', lastDoneDay: '2026-12-13', state: 'running' }],
  deadLetters: { open: 1, items: [deadLetter] },
  failedTimers: [{ kind: 'media.retention.daily', ref: '2026-12-12', attempts: 8, dueAt: at }],
};

describe("the gateway's routes (D-508)", () => {
  it('are eight, of the Master app only, and make one manifest and one OpenAPI document', () => {
    expect(GATEWAY_ROUTES.map((route) => `${route.method} ${route.path}`)).toEqual([
      'GET /api/v1/gateway/ops-status',
      'POST /api/v1/gateway/dead-letters/retry',
      'POST /api/v1/gateway/failed-timers/retry',
      'PUT /api/v1/gateway/backup',
      'GET /api/v1/gateway/kill-switches',
      'PUT /api/v1/gateway/kill-switches/:key',
      'GET /api/v1/gateway/settings',
      'PUT /api/v1/gateway/settings/:key',
    ]);
    for (const route of GATEWAY_ROUTES) {
      expect(route.apps, route.id).toEqual(['master']);
      expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
      expect(Object.isFrozen(route), route.id).toBe(true);
    }
    expect(buildRouteManifest(GATEWAY_ROUTES)).toHaveLength(8);
    expect(Object.keys(buildOpenApi(GATEWAY_ROUTES, { title: 't', version: '1' }).paths)).toEqual(
      expect.arrayContaining(['/api/v1/gateway/ops-status', '/api/v1/gateway/backup']),
    );
    expect(Object.isFrozen(gatewayRoutes)).toBe(true);
    expect(Object.isFrozen(GATEWAY_ROUTES)).toBe(true);
  });

  it('ask for the authenticator and no sub-role; only a kill switch’s change a step-up', () => {
    const owner = { scope: 'global', authenticator: true, stepUp: false, subRoleAllowed: false };
    expect(gatewayPermissions).toEqual({
      opsStatusRead: { name: 'gateway.ops_status.read', ...owner },
      deadLetterRetry: { name: 'gateway.dead_letter.retry', ...owner },
      backupRecord: { name: 'gateway.backup.record', ...owner },
      killSwitchRead: { name: 'gateway.kill_switch.read', ...owner },
      killSwitchChange: { name: 'gateway.kill_switch.change', ...owner, stepUp: true },
      settingsRead: { name: 'gateway.settings.read', ...owner },
    });
    // A setting's change asks for its own service's permission and code, which the service checks.
    expect(gatewayRoutes.settings.permission).toBe(gatewayPermissions.settingsRead);
    expect(gatewayRoutes.setSetting.permission).toBe(gatewayPermissions.settingsRead);
    expect(gatewayRoutes.setSetting.stepUp).toBe(false);
    expect(gatewayRoutes.setSetting.rateLimit).toBe('write');
    // A value its service refuses beside another setting's: the page shows the sentence.
    expect(gatewayRoutes.setSetting.errors).toEqual({ UNPROCESSABLE: 422 });
    expect(gatewayRoutes.killSwitches.permission).toBe(gatewayPermissions.killSwitchRead);
    expect(gatewayRoutes.setKillSwitch.permission).toBe(gatewayPermissions.killSwitchChange);
    expect(gatewayRoutes.retryDeadLetter.permission).toBe(gatewayPermissions.deadLetterRetry);
    expect(gatewayRoutes.retryFailedTimer.permission).toBe(gatewayPermissions.deadLetterRetry);
    expect(gatewayErrors).toEqual({ GATEWAY_NOTHING_TO_RETRY: 409, GATEWAY_BACKUP_DAY_AHEAD: 422 });
    expect(gatewayRoutes.retryDeadLetter.errors).toEqual({ GATEWAY_NOTHING_TO_RETRY: 409 });
    expect(gatewayRoutes.retryFailedTimer.errors).toEqual({ GATEWAY_NOTHING_TO_RETRY: 409 });
  });

  it('a retry names its event or its timer exactly', () => {
    const { body } = gatewayRoutes.retryDeadLetter;
    expect(
      body.parse({ producer: 'identity', eventId: 'a'.repeat(24), subscriber: 'audit' }),
    ).toEqual({ producer: 'identity', eventId: 'a'.repeat(24), subscriber: 'audit' });
    expect(
      messages(body, { producer: 'shop', eventId: 'x', subscriber: 'Audit', extra: 1 }),
    ).toEqual(
      expect.arrayContaining([
        'producer is a service of the list.',
        'eventId is an event’s id.',
        'subscriber is <service> or <service>.<name>.',
      ]),
    );
    const timer = gatewayRoutes.retryFailedTimer.body;
    expect(timer.parse({ service: 'audit', kind: 'audit.day.close', ref: '2026-12-13' })).toEqual({
      service: 'audit',
      kind: 'audit.day.close',
      ref: '2026-12-13',
    });
    expect(messages(timer, { service: 'audit', kind: 'audit', ref: '' })).toEqual([
      'kind is <service>.<thing>.<work>.',
      'ref is 1 to 128 characters.',
    ]);
    expect(
      messages(timer, { service: 'audit', kind: 'audit.day.close', ref: 'r'.repeat(129) }),
    ).toEqual(['ref is 1 to 128 characters.']);
  });

  it('the backup is an IST day and a short note, trimmed', () => {
    const { body } = gatewayRoutes.recordBackup;
    expect(body.parse({ day: '2026-12-13', note: '  Before release  ' })).toEqual({
      day: '2026-12-13',
      note: 'Before release',
    });
    expect(body.parse({ day: '2026-12-13', note: '' }).note).toBe('');
    expect(messages(body, { day: '13-12-2026', note: 'n'.repeat(BACKUP_NOTE_MAX + 1) })).toEqual([
      'day is an IST day, YYYY-MM-DD.',
      `note is ${String(BACKUP_NOTE_MAX)} characters or less.`,
    ]);
    expect(messages(body, { day: '2026-12-13' })).toEqual(['note is text.']);
    expect(gatewayRoutes.recordBackup.errors).toEqual({ GATEWAY_BACKUP_DAY_AHEAD: 422 });
  });
});

describe('each field of the ops page says what is wrong with it, by its own name (D-508)', () => {
  it('a retry: a missing value, a kind too long, a service not of the list', () => {
    expect(messages(gatewayRoutes.retryDeadLetter.body, { producer: 'identity' })).toEqual([
      'eventId is required.',
      'subscriber is required.',
    ]);
    const timer = gatewayRoutes.retryFailedTimer.body;
    expect(messages(timer, { service: 'shop' })).toEqual([
      'service is a service of the list.',
      'kind is required.',
      'ref is required.',
    ]);
    expect(
      messages(timer, { service: 'audit', kind: `audit.${'a'.repeat(60)}.close`, ref: 'r' }),
    ).toEqual(['kind is 64 characters or less.']);
    expect(messages(gatewayRoutes.recordBackup.body, { note: '' })).toEqual(['day is required.']);
    expect(messages(gatewayRoutes.retryDeadLetter.response, { done: true })).toEqual([
      'The answer has no body.',
    ]);
  });

  it('every time, day and service of the answers', () => {
    expect(
      messages(serviceOpsSchema, {
        ...ops,
        lastSweepAt: 'now',
        dailyJobs: [{ kind: 'audit.day.close', lastDoneDay: 'yesterday', state: 'running' }],
        deadLetters: { open: 1, items: [{ ...deadLetter, producer: 'shop', failedAt: 'then' }] },
        failedTimers: [{ ...ops.failedTimers[0], dueAt: 'soon' }],
      }),
    ).toEqual([
      'lastSweepAt is an ISO date and time in UTC.',
      'lastDoneDay is an IST day, YYYY-MM-DD.',
      'producer is a service of the list.',
      'failedAt is an ISO date and time in UTC.',
      'dueAt is an ISO date and time in UTC.',
    ]);
    expect(
      messages(opsRecordsSchema, {
        wakes: [{ bootedAt: 'boot', sweptAt: 'swept', version: 'v' }],
        backup: { day: '13-12-2026', note: '', recordedAt: 'then' },
      }),
    ).toEqual([
      'bootedAt is an ISO date and time in UTC.',
      'sweptAt is an ISO date and time in UTC.',
      'day is an IST day, YYYY-MM-DD.',
      'recordedAt is an ISO date and time in UTC.',
    ]);
    expect(
      messages(opsStatusSchema, {
        at: 'now',
        records: { state: 'not_answering' },
        services: [
          { service: 'shop', state: 'answered', ops },
          { service: 'shop', state: 'not_answering' },
        ],
      }),
    ).toEqual([
      'at is an ISO date and time in UTC.',
      'service is a service of the list.',
      'service is a service of the list.',
    ]);
  });

  it('an id, a day, a kind and a subscriber match whole, not in part', () => {
    const { body } = gatewayRoutes.retryDeadLetter;
    const letter = { producer: 'identity', eventId: 'a'.repeat(24), subscriber: 'audit' };
    for (const eventId of [`z${'a'.repeat(24)}`, `${'a'.repeat(24)}z`]) {
      expect(messages(body, { ...letter, eventId }), eventId).toEqual([
        'eventId is an event’s id.',
      ]);
    }
    for (const subscriber of ['audit-x', 'audit.', 'audit.Chain']) {
      expect(messages(body, { ...letter, subscriber }), subscriber).toEqual([
        'subscriber is <service> or <service>.<name>.',
      ]);
    }
    // A subscriber of its own name, as `backend-events` gives one.
    expect(body.parse({ ...letter, subscriber: 'audit.chainDays2' }).subscriber).toBe(
      'audit.chainDays2',
    );
    const timer = gatewayRoutes.retryFailedTimer.body;
    for (const kind of ['Audit.day.close', 'audit.day.close.x', 'audit.day']) {
      expect(messages(timer, { service: 'audit', kind, ref: 'r' }), kind).toEqual([
        'kind is <service>.<thing>.<work>.',
      ]);
    }
    for (const day of ['x2026-12-13', '2026-12-13x']) {
      expect(messages(gatewayRoutes.recordBackup.body, { day, note: '' }), day).toEqual([
        'day is an IST day, YYYY-MM-DD.',
      ]);
    }
  });
});

describe('the work of the ops page that audit keeps (D-508)', () => {
  it('a retry shows which subscriber or day and how it went, never the rest', () => {
    const shownOf = (name: string, after: Record<string, unknown>) => {
      const action = gatewayAuditActions.actions.get(name);
      if (action === undefined) throw new Error(`No ${name}.`);
      return auditChanges(action, null, after).map(({ field, shown }) => [field, shown]);
    };
    expect(
      shownOf('gateway.deadLetter.retried', {
        subscriber: 'audit',
        status: 'sent',
        eventId: 'a'.repeat(24),
      }),
    ).toEqual([
      ['eventId', false],
      ['status', true],
      ['subscriber', true],
    ]);
    expect(
      shownOf('gateway.failedTimer.retried', { ref: '2026-12-13', status: 'sent', kind: 'k' }),
    ).toEqual([
      ['kind', false],
      ['ref', true],
      ['status', true],
    ]);
  });

  it('is three actions of the gateway; the backup shows its day, never its note', () => {
    expect([...gatewayAuditActions.actions.keys()]).toEqual([
      'gateway.deadLetter.retried',
      'gateway.failedTimer.retried',
      'gateway.backup.recorded',
    ]);
    const backup = gatewayAuditActions.actions.get('gateway.backup.recorded');
    if (backup === undefined) throw new Error('No backup action.');
    expect(auditChanges(backup, null, { day: '2026-12-13', note: 'Atlas export' })).toEqual([
      { field: 'day', shown: true, before: null, after: '2026-12-13' },
      { field: 'note', shown: false },
    ]);
    expect(
      gatewayRoutes.retryFailedTimer.body.safeParse({
        service: 'audit',
        kind: `audit.${'a'.repeat(60)}.close`,
        ref: 'r',
      }).success,
    ).toBe(false);
  });
});

describe('the ops page (D-508)', () => {
  it("a service's part: its sweep, daily jobs, dead letters and failed timers", () => {
    expect(serviceOpsSchema.parse(ops)).toEqual(ops);
    expect(
      serviceOpsSchema.safeParse({
        ...ops,
        deadLetters: { open: 1, items: [{ ...deadLetter, error: { type: 'E', message: 'x' } }] },
      }).success,
    ).toBe(false);
    expect(
      serviceOpsSchema.safeParse({
        ...ops,
        deadLetters: {
          open: 21,
          items: Array.from({ length: OPS_ITEMS_MAX + 1 }, () => deadLetter),
        },
      }).success,
    ).toBe(false);
    expect(
      serviceOpsSchema.safeParse({
        ...ops,
        dailyJobs: [{ kind: 'audit.day.close', lastDoneDay: null, state: 'stopped' }],
      }).success,
    ).toBe(false);
  });

  it('the records of logs, and each service answered or not', () => {
    const records = {
      wakes: [{ bootedAt: at, sweptAt: null, version: 'abc1234' }],
      backup: { day: '2026-12-13', note: '', recordedAt: at },
    };
    expect(opsRecordsSchema.parse(records)).toEqual(records);
    expect(
      opsRecordsSchema.safeParse({
        ...records,
        wakes: Array.from({ length: WAKES_MAX + 1 }, () => records.wakes[0]),
      }).success,
    ).toBe(false);
    const status = {
      at,
      records: { state: 'answered', ...records },
      services: [
        { service: 'audit', state: 'answered', ops },
        { service: 'media', state: 'not_answering' },
      ],
    };
    expect(opsStatusSchema.parse(status)).toEqual(status);
    expect(
      opsStatusSchema.parse({ ...status, records: { state: 'not_answering' } }).records,
    ).toEqual({ state: 'not_answering' });
    expect(
      opsStatusSchema.safeParse({
        ...status,
        services: [{ service: 'media', state: 'not_answering', ops }],
      }).success,
    ).toBe(false);
    expect(gatewayRoutes.opsStatus.response).toBe(opsStatusSchema);
  });
});

describe('the kill switches (SR-009, D-521)', () => {
  it('are the sign-ups and media’s uploads for now, each with its own 503 of its service', () => {
    expect(KILL_SWITCHES.map((killSwitch) => killSwitch.key)).toEqual([
      'identity.signUps',
      'media.uploads',
    ]);
    expect(KILL_SWITCHES).toEqual([identityKillSwitches.signUps, mediaKillSwitches.uploads]);
    expect(mediaKillSwitches.uploads).toEqual({
      key: 'media.uploads',
      service: 'media',
      title: 'Uploads',
      message: 'Uploads are paused right now.',
      description:
        'No new upload starts in any app: photos, documents and videos. Files already up stay.',
      code: 'MEDIA_UPLOADS_PAUSED',
    });
    const errors: Readonly<Record<string, number>> = { ...identityErrors, ...mediaErrors };
    for (const killSwitch of KILL_SWITCHES) {
      expect(errors[killSwitch.code], killSwitch.key).toBe(503);
    }
    expect(new Set(KILL_SWITCHES.map((killSwitch) => killSwitch.key)).size).toBe(
      KILL_SWITCHES.length,
    );
    expect(Object.isFrozen(KILL_SWITCHES)).toBe(true);
  });

  it('a change names its switch and says on or off, and nothing else', () => {
    const { params, body } = gatewayRoutes.setKillSwitch;
    expect(params.parse({ key: 'media.uploads' })).toEqual({ key: 'media.uploads' });
    for (const key of ['media', 'Media.uploads', 'media.Uploads', 'media.up-loads', '']) {
      expect(params.safeParse({ key }).success, key).toBe(false);
    }
    expect(messages(params, { key: 'media' })).toEqual([
      'key is a kill switch’s <service>.<name>.',
    ]);
    expect(body.parse({ on: true })).toEqual({ on: true });
    expect(messages(body, { on: 'yes' })).toEqual(['on is true or false.']);
    expect(body.safeParse({ on: false, by: 'me' }).success).toBe(false);
  });

  it('a switch’s state is off and unchanged until it is changed, by an account', () => {
    const state = { key: 'media.uploads', on: false, changedAt: null, changedBy: null };
    expect(messages(killSwitchStateSchema, state)).toBeUndefined();
    expect(
      messages(killSwitchStateSchema, {
        ...state,
        on: true,
        changedAt: at,
        changedBy: 'b'.repeat(24),
      }),
    ).toBeUndefined();
    expect(killSwitchStateSchema.safeParse({ ...state, changedBy: 'someone' }).success).toBe(false);
    expect(killSwitchStateSchema.safeParse({ ...state, extra: 1 }).success).toBe(false);
    expect(messages(killSwitchStateSchema, { ...state, key: 5 })).toEqual(['key is required.']);
    expect(messages(killSwitchStateSchema, { ...state, changedAt: 'today' })).toEqual([
      'changedAt is an ISO date and time in UTC.',
    ]);
  });

  it('the page has each switch with its words, and its state or that its service did not answer', () => {
    const words = {
      key: 'media.uploads',
      service: 'media',
      title: 'Uploads',
      message: 'Uploads are paused right now.',
      description: 'No new upload starts.',
    };
    const page = {
      at,
      switches: [
        { ...words, state: 'answered', on: true, changedAt: at, changedBy: 'b'.repeat(24) },
        { ...words, state: 'not_answering' },
      ],
    };
    expect(messages(killSwitchesSchema, page)).toBeUndefined();
    expect(
      killSwitchesSchema.safeParse({
        at,
        switches: [{ ...words, state: 'not_answering', on: true }],
      }).success,
    ).toBe(false);
    expect(
      killSwitchesSchema.safeParse({ at, switches: [{ ...words, state: 'answered' }] }).success,
    ).toBe(false);
    expect(messages(killSwitchesSchema, { ...page, at: 'now' })).toEqual([
      'at is an ISO date and time in UTC.',
    ]);
    expect(
      messages(killSwitchesSchema, {
        at,
        switches: [{ ...words, service: 'nowhere', state: 'not_answering' }],
      }),
    ).toEqual(['service is a service of the list.']);
    expect(
      messages(killSwitchesSchema, {
        at,
        switches: [{ ...page.switches[0], changedAt: 'today' }],
      }),
    ).toEqual(['changedAt is an ISO date and time in UTC.']);
  });
});

describe('the settings (SR-043, D-522)', () => {
  const state = {
    key: 'identity.signIn.lock.windowMinutes',
    group: 'Sign-in lock',
    title: 'Window',
    description: 'd',
    unit: 'minutes',
    min: 1,
    max: 1440,
    value: 20,
    defaultValue: 15,
    source: 'set',
    changedAt: at,
    changedBy: 'b'.repeat(24),
  };

  it('are identity’s, notify’s, media’s and catalog’s, in the order of the page', () => {
    expect(SETTINGS_SERVICES).toEqual(['identity', 'notify', 'media', 'catalog']);
    expect(Object.isFrozen(SETTINGS_SERVICES)).toBe(true);
    // Each with the permission that changes its settings, checked by the service itself (SR-071).
    expect(Object.keys(SETTINGS_CHANGE_PERMISSIONS)).toEqual([...SETTINGS_SERVICES]);
    expect(Object.isFrozen(SETTINGS_CHANGE_PERMISSIONS)).toBe(true);
    expect(SETTINGS_CHANGE_PERMISSIONS).toEqual({
      identity: identityPermissions.settingsChange,
      notify: notifyPermissions.settingsChange,
      media: mediaPermissions.settingsChange,
      catalog: catalogPermissions.settingsChange,
    });
    // Master's session carries them, so its page shows "Change" only to who may (D-522).
    expect(gatewayRoutes.setSetting.ownerChecks).toEqual(
      Object.values(SETTINGS_CHANGE_PERMISSIONS),
    );
    expect(gatewayRoutes.settings.ownerChecks).toEqual([]);
  });

  it('a setting’s state: its words, its bounds, its value and where it comes from', () => {
    expect(settingStateSchema.parse(state)).toEqual(state);
    for (const source of ['default', 'set', 'fallback']) {
      expect(settingStateSchema.safeParse({ ...state, source }).success, source).toBe(true);
    }
    expect(settingStateSchema.safeParse({ ...state, source: 'env' }).success).toBe(false);
    expect(settingStateSchema.safeParse({ ...state, unit: 'hours' }).success).toBe(false);
    expect(settingStateSchema.safeParse({ ...state, value: 1.5 }).success).toBe(false);
    expect(
      settingStateSchema.safeParse({
        ...state,
        source: 'default',
        changedAt: null,
        changedBy: null,
      }).success,
    ).toBe(true);
    expect(settingStateSchema.safeParse({ ...state, changedBy: 'owner' }).success).toBe(false);
    expect(settingStateSchema.safeParse({ ...state, extra: 1 }).success).toBe(false);
    expect(messages(settingStateSchema, { ...state, changedAt: 'yesterday' })).toEqual([
      'changedAt is an ISO date and time in UTC.',
    ]);
  });

  it('a key is <service>.<name>, with up to five names', () => {
    const key = gatewayRoutes.setSetting.params.shape.key;
    for (const good of ['media.match.unknownMax', 'gateway.rateLimit.network', 'a.b.c.d.e.f']) {
      expect(key.safeParse(good).success, good).toBe(true);
    }
    for (const wrong of [
      'media',
      'media.',
      'Media.x',
      'media.Match',
      'media.a_b',
      'a.b.c.d.e.f.g',
    ]) {
      expect(key.safeParse(wrong).success, wrong).toBe(false);
    }
    expect(key.safeParse(`media.${'a'.repeat(40)}`).success).toBe(true);
    expect(key.safeParse(`media.${'a'.repeat(41)}`).success).toBe(false);
    expect(messages(key, 'media')).toEqual(['key is a setting’s <service>.<name>.']);
    expect(messages(key, undefined)).toEqual(['key is required.']);
    expect(messages(key, `media.${'a'.repeat(115)}`)).toEqual([
      'key is 120 characters or less.',
      'key is a setting’s <service>.<name>.',
    ]);
  });

  it('a change is a whole number or null (back to the default), with a reason of 10 to 500 characters', () => {
    const body = gatewayRoutes.setSetting.body;
    const reason = 'The day limit is too low for the launch.';
    expect(body.parse({ value: 20, reason: `  ${reason}  ` })).toEqual({ value: 20, reason });
    expect(body.parse({ value: null, reason })).toEqual({ value: null, reason });
    expect(body.safeParse({ reason }).success).toBe(false);
    expect(messages(body, { value: 1 })).toEqual(['reason is required.']);
    expect(messages(body, { value: 1.5, reason })).toEqual(['value is a whole number.']);
    expect(messages(body, { value: 1, reason: ' too short ' })).toEqual([
      'reason is 10 characters or more.',
    ]);
    expect(body.safeParse({ value: 1, reason: 'x'.repeat(500) }).success).toBe(true);
    expect(messages(body, { value: 1, reason: 'x'.repeat(501) })).toEqual([
      'reason is 500 characters or less.',
    ]);
    expect(body.safeParse({ value: 1, reason, extra: true }).success).toBe(false);
  });

  it('the page has each service’s settings, or that it did not answer, and the ones of a release', () => {
    const release = {
      key: 'gateway.rateLimit.total',
      group: 'Rate limits',
      title: 'All of /api, one network',
      description: 'd',
      lines: [{ label: 'Limit', value: '600 per minute' }],
    };
    const page = {
      at,
      services: [
        { service: 'identity', state: 'answered', settings: [state] },
        { service: 'notify', state: 'not_answering' },
      ],
      release: [release],
    };
    expect(settingsPageSchema.parse(page)).toEqual(page);
    expect(messages(settingsPageSchema, { ...page, at: 'now' })).toEqual([
      'at is an ISO date and time in UTC.',
    ]);
    expect(
      messages(settingsPageSchema, {
        ...page,
        services: [{ service: 'shop', state: 'answered', settings: [] }],
      }),
    ).toEqual(['service is a service of the list.']);
    expect(
      messages(settingsPageSchema, {
        ...page,
        services: [{ service: 'shop', state: 'not_answering' }],
      }),
    ).toEqual(['service is a service of the list.']);
    expect(releaseSettingSchema.safeParse({ ...release, lines: [] }).success).toBe(true);
    expect(
      settingsPageSchema.safeParse({
        ...page,
        services: [{ service: 'notify', state: 'not_answering', settings: [] }],
      }).success,
    ).toBe(false);
    expect(
      settingsPageSchema.safeParse({
        ...page,
        services: [{ service: 'shop', state: 'not_answering' }],
      }).success,
    ).toBe(false);
  });
});
