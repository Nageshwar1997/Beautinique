// Master's settings (docs/tasks/20-app-master/TASK.md ST-5, SR-043, D-522): each setting lives in
// its owner service, which keeps it, checks its own permission and a fresh code, and audits its
// change with the reason in one transaction. The gateway joins the services, so it alone gives the
// page every service's settings, and takes a change to the service of its key. Its own settings
// (the rate limits, the apps' oldest versions, the wake ping) change only with a release: it has no
// database.
import { settingsFacadeOf } from '@beautinique/backend-events';
import {
  notFound,
  type FacadeResolver,
  type RateLimit,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  APPS,
  gatewayRoutes,
  RATE_LIMIT_CLASSES,
  SETTINGS_SERVICES,
  type RateLimitClass,
  type Service,
} from '@beautinique/shared-contracts';

import { appVersionSettings } from './app-version.ts';
import { BROWSER_MAX } from './events.ts';
import { OPS_ANSWER_MS, within, type OpsLogger } from './ops-page.ts';
import { DEFAULT_RATE_LIMITS, rateLimitSettings } from './rate-limits.ts';
import { wakeSettings } from './wake.ts';

export interface SettingsPageOptions {
  facades: FacadeResolver;
  /** The joined services: only those of `SETTINGS_SERVICES` have settings shown and changed. */
  services: readonly Service[];
  clock: Clock;
  logger: OpsLogger;
  answerMs?: number;
}

const MINUTE = 60_000;
const WINDOWS: ReadonlyMap<number, string> = new Map([
  [MINUTE, 'a minute'],
  [60 * MINUTE, 'an hour'],
  [24 * 60 * MINUTE, 'a day'],
]);

/** A limit in words: "300 a minute", or "7 in 90 minutes" for a window without a name. */
export function limitWords({ limit, windowMs }: RateLimit): string {
  const named = WINDOWS.get(windowMs);
  if (named !== undefined) return `${String(limit)} ${named}`;
  const minutes = windowMs / MINUTE;
  return Number.isInteger(minutes)
    ? `${String(limit)} in ${String(minutes)} minutes`
    : `${String(limit)} in ${String(windowMs)} ms`;
}

/** A name of the list in words: `sign-in` is "Sign in", `support-desk` "Support desk". */
export function nameWords(name: string): string {
  const words = name.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The wake ping in words: "Every 10 minutes", "Every minute", or "Off" for 0 (D-523). */
export function pingWords(minutes: number): string {
  if (minutes === 0) return 'Off';
  return minutes === 1 ? 'Every minute' : `Every ${String(minutes)} minutes`;
}

const CLASSES = Object.keys(RATE_LIMIT_CLASSES) as RateLimitClass[];

/**
 * The gateway's settings as it runs them, line by line (D-522): the rate limits, the apps' oldest
 * versions and the wake ping are their defaults, read once at the start.
 */
export function releaseSettings() {
  const byClass = (limits: Readonly<Record<RateLimitClass, RateLimit>>) =>
    CLASSES.map((rateClass) => ({
      label: nameWords(rateClass),
      value: limitWords(limits[rateClass]),
    }));
  const words = (setting: { key: string; group: string; title: string; description: string }) => ({
    key: setting.key,
    group: setting.group,
    title: setting.title,
    description: setting.description,
  });
  const oldest = appVersionSettings.minimum.defaultValue;
  return [
    { ...words(rateLimitSettings.network), lines: byClass(DEFAULT_RATE_LIMITS.network) },
    { ...words(rateLimitSettings.account), lines: byClass(DEFAULT_RATE_LIMITS.account) },
    {
      ...words(rateLimitSettings.total),
      lines: [{ label: 'All routes', value: limitWords(DEFAULT_RATE_LIMITS.total) }],
    },
    {
      ...words(rateLimitSettings.fallback),
      lines: [{ label: 'Each key', value: limitWords(DEFAULT_RATE_LIMITS.fallback) }],
    },
    {
      ...words(appVersionSettings.minimum),
      lines: APPS.map((app) => ({ label: nameWords(app), value: oldest[app] })),
    },
    {
      ...words(wakeSettings.pingMinutes),
      lines: [
        {
          label: 'An app in use',
          value: pingWords(wakeSettings.pingMinutes.defaultValue),
        },
      ],
    },
  ];
}

/** The routes of the settings, on the gateway's own kit. */
export function settingsRegistrations(
  kit: ServerKit,
  options: SettingsPageOptions,
): Registration[] {
  const { facades, clock, logger, answerMs = OPS_ANSWER_MS } = options;
  const joined = new Set<Service>(options.services);
  // The owners of the page, in the order of the list.
  const owners = SETTINGS_SERVICES.filter((service) => joined.has(service));
  const ownersSet = new Set<string>(owners);
  // The same every time: built once, at the start.
  const release = releaseSettings();

  return [
    kit.route(gatewayRoutes.settings, async ({ actor, requestId }) => {
      // The service reads its own settings; the reader's permission is the route's.
      const call = { actor, requestId };
      const services = await Promise.all(
        owners.map((service) =>
          within(facades(settingsFacadeOf(service)).settingStates({}, call), answerMs).then(
            (answer) => ({ service, state: 'answered' as const, settings: answer.settings }),
            (thrown: unknown) => {
              logger.warn({ err: thrown, service }, 'A service did not give its settings.');
              return { service, state: 'not_answering' as const };
            },
          ),
        ),
      );
      return { at: clock.now().toISOString(), services, release };
    }),

    kit.route(gatewayRoutes.setSetting, async (context) => {
      const { actor, requestId, ip, userAgent } = context;
      const { key } = context.params;
      const service = key.slice(0, key.indexOf('.'));
      // A key of a service that is not joined, or that has no settings here, is not there.
      if (!ownersSet.has(service)) throw notFound();
      // The service checks the setting's own permission and the fresh code on this actor (SR-071).
      return facades(settingsFacadeOf(service as Service)).setSetting(
        {
          key,
          value: context.body.value,
          reason: context.body.reason,
          ip: ip === null || ip === '' ? null : ip,
          browser: userAgent === null || userAgent === '' ? null : userAgent.slice(0, BROWSER_MAX),
        },
        { actor, requestId },
      );
    }),
  ];
}
