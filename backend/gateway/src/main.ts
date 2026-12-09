// The backend's process (docs/tasks/09-gateway/TASK.md §3.1, D-479): live on Render it is bundle
// mode, every service in it (`node dist/main.mjs`); on the laptop it may be split mode, each service
// in its own process.
import { randomBytes } from 'node:crypto';

import { environmentOf } from '@beautinique/backend-config';
import { createLogger } from '@beautinique/backend-logger';
import { systemClock } from '@beautinique/shared-clock';
import { createMemoryCounter, createValkeyCounter } from '@beautinique/backend-server-kit';
import { identityFacade } from '@beautinique/service-identity/facade';
import { logsFacade } from '@beautinique/service-logs/facade';
import { Redis } from 'ioredis';

import { signActors } from './actor.ts';
import { notifyRaise } from './alerts.ts';
import { appVersionSettings, createVersionCheck } from './app-version.ts';
import { createGatewayApp, listen } from './app.ts';
import { startBundle } from './bundle.ts';
import { appOriginsOf, appSecretsOf, loadGatewayConfig } from './config.ts';
import { createForwarder } from './forward.ts';
import { JOB_QUEUE_PREFIX, openProcessJobs } from './jobs.ts';
import { createShutdown, onSignals } from './lifecycle.ts';
import { SERVICES_JOINED, splitPortOf } from './registry.ts';
import { createRequestLimits, RATE_LIMIT_PREFIX } from './rate-limits.ts';
import { splitResolver } from './resolver.ts';
import { CONTRACT_ROUTES } from './routes.ts';
import { childChecks, startChildren, stopChildren } from './split.ts';

const env = process.env;
const logger = createLogger({ service: 'gateway', level: 'info' });
const clock = systemClock;
const exit = (code: number): void => process.exit(code);

try {
  const config = loadGatewayConfig(env);
  const production = environmentOf(env) === 'production';
  if (config.GATEWAY_MODE === 'split' && production) {
    throw new Error('GATEWAY_MODE split is for the laptop; live runs in bundle mode (D-049).');
  }
  const secrets = appSecretsOf(config.GATEWAY_APP_SECRETS);
  const appOrigins = appOriginsOf(config.GATEWAY_APP_ORIGINS);
  const edge = {
    secrets,
    proxyHops: config.GATEWAY_PROXY_HOPS,
    origins: [...appOrigins.values()],
  };
  // The rate limits' counts (ST-4) and the job queues live here, and identity's session cache (D-492).
  const redis = new Redis(config.GATEWAY_REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  // The checks of `/api` (D-492); the apps' oldest versions and the rate limits are the settings'
  // defaults until their store is there.
  const gate = {
    routes: CONTRACT_ROUTES,
    appOrigins,
    versionOk: createVersionCheck(appVersionSettings.minimum.defaultValue),
    limits: createRequestLimits({
      counter: createValkeyCounter(redis, { prefix: RATE_LIMIT_PREFIX }),
      local: createMemoryCounter(clock),
    }),
  };
  let redisDown = false;
  redis.on('error', (error: Error) => {
    if (!redisDown) logger.warn({ err: error }, 'Redis does not answer.');
    redisDown = true;
  });
  redis.on('ready', () => {
    redisDown = false;
  });
  redis.connect().catch(() => undefined);
  // A PING that comes back is up; one that fails (no connection, no offline queue) is down.
  const redisCheck = {
    name: 'redis',
    check: async () => {
      await redis.ping();
      return true;
    },
  };
  const closeRedis = async (): Promise<void> => {
    await redis.quit().catch(() => {
      redis.disconnect();
    });
  };

  if (config.GATEWAY_MODE === 'bundle') {
    const processJobs = openProcessJobs({
      redisUrl: config.GATEWAY_REDIS_URL,
      prefix: JOB_QUEUE_PREFIX,
      name: 'bq-gateway-jobs',
      logger,
    });
    const { server, modules } = await startBundle({
      entries: SERVICES_JOINED,
      deps: {
        env,
        logger: (service) => createLogger({ service, level: 'info' }),
        clock,
        jobs: processJobs.jobs,
        alert: processJobs.alert,
        keyValue: redis,
      },
      port: config.GATEWAY_PORT,
      ...edge,
      gate,
      production,
      checks: [redisCheck],
      raiseAlerts: (facades) => {
        processJobs.raiseWith(notifyRaise(facades));
      },
      clock,
      logger,
    });
    onSignals(
      createShutdown({
        server,
        modules,
        workers: [processJobs.stopWorkers],
        closers: [processJobs.closeConnection, closeRedis],
        logger,
        exit,
      }),
    );
  } else {
    const keyHex = randomBytes(32).toString('hex');
    const key = { id: 'split', secret: Buffer.from(keyHex, 'hex') };
    const children = await startChildren({
      entries: SERVICES_JOINED,
      keyHex,
      redisUrl: config.GATEWAY_REDIS_URL,
    });
    const facades = splitResolver({ key, clock, portOf: (service) => splitPortOf(service) });
    const app = createGatewayApp({
      checks: () => [redisCheck, ...childChecks(children)],
      ...edge,
      gate: {
        ...gate,
        authenticate: (input, requestId) =>
          facades(identityFacade).authenticate(input, { actor: undefined, requestId }),
        carry: signActors(key, clock),
      },
      log: (line, requestId) => facades(logsFacade).append(line, { actor: undefined, requestId }),
      forward: createForwarder({ portOf: (service) => splitPortOf(service) }),
      clock,
      logger,
    });
    const server = await listen(app, config.GATEWAY_PORT, '127.0.0.1');
    onSignals(
      createShutdown({
        server,
        modules: [],
        closers: [() => stopChildren(children), closeRedis],
        logger,
        exit,
      }),
    );
  }
  logger.info(
    { mode: config.GATEWAY_MODE, port: config.GATEWAY_PORT },
    'The gateway is listening.',
  );
} catch (error) {
  logger.error({ err: error }, 'The gateway did not start.');
  exit(1);
}
