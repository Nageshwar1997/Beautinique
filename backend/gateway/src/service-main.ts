// One service in its own process (split mode, the laptop): the gateway starts it with `fork` and
// tells it which service, its port and the key that signs the calls (docs/ARCHITECTURE.md §2.4
// rule 10, SR-071). It answers the service's routes (with the actor that the gateway signed, D-492),
// the signed calls of its facades and the signed deliveries of events to its inboxes (D-486).
import { randomUUID } from 'node:crypto';

import { createLogger } from '@beautinique/backend-logger';
import { createServerKit, createVerifier } from '@beautinique/backend-server-kit';
import { createErrorReporter } from '@beautinique/service-logs';
import { logsFacade } from '@beautinique/service-logs/facade';
import { systemClock } from '@beautinique/shared-clock';
import express from 'express';

import { signedActorOf } from './actor.ts';
import { notifyRaise } from './alerts.ts';
import { listen } from './app.ts';
import { deniedToAudit, inboxRouter, splitDelivery } from './events.ts';
import { openProcessJobs, splitJobPrefixOf } from './jobs.ts';
import { closeKeyValue, createKeyValue } from './key-value.ts';
import { createShutdown, onSignals } from './lifecycle.ts';
import { createMemoryGuard, memoryNews } from './memory-guard.ts';
import { SERVICES_JOINED, splitPortOf } from './registry.ts';
import { facadesByService, splitResolver } from './resolver.ts';
import type { FromChild, ToChild } from './split.ts';

const tell = (message: FromChild): void => {
  process.send?.(message);
};

async function run({
  service,
  port,
  keyHex,
  redisUrl,
}: Extract<ToChild, { kind: 'start' }>): Promise<void> {
  const entry = SERVICES_JOINED.find((joined) => joined.service === service);
  if (entry === undefined) throw new Error(`The gateway does not join ${service}.`);
  const clock = systemClock;
  const key = { id: 'split', secret: Buffer.from(keyHex, 'hex') };
  // This process's errors, by fingerprint, to logs' own process every 60 s (D-493).
  const reporter = createErrorReporter({ clock });
  const loggerOf = (name: string) =>
    createLogger({ service: name, level: 'info', onError: reporter.onError(name) });
  const logger = loggerOf(service);
  const processJobs = openProcessJobs({
    redisUrl,
    prefix: splitJobPrefixOf(service),
    name: `bq-${service}-jobs`,
    logger,
  });
  const memory = createMemoryGuard({
    hold: (held) => {
      processJobs.jobs.holdHeavy(held);
    },
    clock,
    logger,
  });
  memory.start();
  // Identity's own Valkey connection, for its session cache (D-492); it fails fast, and a failed
  // read or mark sends the check to the database. The other services have none.
  const keyValue = service === 'identity' ? createKeyValue(redisUrl) : undefined;
  keyValue?.on('error', () => undefined);
  const facades = splitResolver({ key, clock, portOf: (name) => splitPortOf(name) });
  const verifier = createVerifier([key], clock);
  const module = entry.open({
    env: process.env,
    logger: loggerOf,
    clock,
    facades,
    jobs: processJobs.jobs,
    alert: processJobs.alert,
    memoryTight: memory.tight,
    delivery: splitDelivery({ entries: SERVICES_JOINED, key, clock, logger }),
    onDenied: deniedToAudit(facades),
    // The actor that the gateway found and signed (D-492); none on a public route.
    actorOf: signedActorOf(verifier),
    ...(keyValue === undefined ? {} : { keyValue }),
  });

  const kit = createServerKit({ clock, logger, actorOf: () => undefined });
  const app = express();
  app.disable('x-powered-by');
  if (module.router !== undefined) app.use(module.router);
  for (const { facade, implementation } of facadesByService(module.facades)) {
    app.use(kit.facadeRouter(facade, implementation, { verifier, logger }));
  }
  app.use(inboxRouter(module.inboxes ?? [], { verifier, logger }));
  app.use((request, response) => {
    kit.notFound(request, response);
  });

  await module.start();
  processJobs.jobs.startWorkers();
  const server = await listen(app, port, '127.0.0.1');
  // The ops alerts go to notify's own process (signed HTTP), which is up once this tells it is ready.
  processJobs.raiseWith(notifyRaise(facades));
  memory.tellWith(memoryNews(facades, service));
  reporter.connect((errors) =>
    facades(logsFacade).recordErrors(
      { errors },
      { actor: undefined, requestId: `errors-${randomUUID()}` },
    ),
  );
  reporter.start();
  const shutdown = createShutdown({
    server,
    modules: [module],
    workers: [() => memory.stop(), processJobs.stopWorkers, () => reporter.stop()],
    closers: [
      processJobs.closeConnection,
      ...(keyValue === undefined ? [] : [() => closeKeyValue(keyValue)]),
    ],
    logger,
    exit: (code) => process.exit(code),
  });
  onSignals(shutdown);
  process.on('message', (message: ToChild) => {
    if (message.kind === 'stop') void shutdown('stop');
  });
  // The gateway has gone (it crashed, or was killed): this process does not stay behind.
  process.once('disconnect', () => {
    void shutdown('disconnect');
  });
  tell({ kind: 'ready' });
}

process.once('message', (message: ToChild) => {
  if (message.kind !== 'start') return;
  run(message).catch((error: unknown) => {
    tell({ kind: 'failed', message: error instanceof Error ? error.message : String(error) });
    process.exit(1);
  });
});
