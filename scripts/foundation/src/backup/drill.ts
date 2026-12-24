// The containers of a restore (docs/OPERATIONS.md §6 rule 7, D-543): a compose project of their own
// on this laptop's Docker, from the 512 MB measure's file and infra/restore.compose.yaml. The
// development project and its data are never touched, and no env file is read: every secret of the
// restored gateway is a fake of that run, so it can start and answer but opens no protected field.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { MongoClient } from 'mongodb';

import { releaseAuditSchema } from '../../../../backend/audit/src/release.ts';
import { releaseLogsSchema } from '../../../../backend/logs/src/release.ts';
import { systemClock } from '../../../../packages/shared/clock/src/index.ts';
import { ROOT } from '../constants/paths.ts';
import { readComposeConfig, WAIT_SECONDS } from '../infra.ts';
import {
  appVersionOf,
  blueprintVars,
  gatewayEnv,
  MEASURE_COMPOSE_FILE,
  newFakeSecrets,
  toolsEnv,
} from '../memory-measure.ts';
import { sshEnv } from '../ssh.ts';
import { BackupError, type BackupManifest } from './files.ts';
import { expectedPincodeOf, SMOKE_APP, SMOKE_ORIGIN } from './smoke.ts';

export const RESTORE_PROJECT = 'beautinique-restore';
export const RESTORE_COMPOSE_FILE = join(ROOT, 'infra', 'restore.compose.yaml');
/** Below 32768, as every port of this repository's containers (docs/LESSONS.md §4). */
export const RESTORE_MONGO_PORT = 27_117;
export const restoreUri = (port: number = RESTORE_MONGO_PORT): string =>
  `mongodb://127.0.0.1:${String(port)}/?directConnection=true`;

/** The environment of the restore's compose files, every value of them. */
export function drillEnv(images: { mongo: string; valkey: string }): Record<string, string> {
  const secrets = newFakeSecrets();
  return {
    BQ_MEMORY_MONGO_IMAGE: images.mongo,
    BQ_MEMORY_VALKEY_IMAGE: images.valkey,
    BQ_MEMORY_NODE_VERSION: process.versions.node,
    // The smoke is no measure of time: a whole CPU.
    BQ_MEMORY_CPUS: '1',
    BQ_RESTORE_MONGO_PORT: String(RESTORE_MONGO_PORT),
    ...gatewayEnv(blueprintVars(), secrets),
    GATEWAY_APP_ORIGINS: `${SMOKE_APP}=${SMOKE_ORIGIN}`,
    GATEWAY_APP_SECRETS: `${SMOKE_APP}=${secrets.appSecret}`,
    ...toolsEnv(secrets, appVersionOf(SMOKE_APP)),
    MEMORY_APP_ORIGIN: SMOKE_ORIGIN,
  };
}

const COMPOSE = ['compose', '-f', MEASURE_COMPOSE_FILE, '-f', RESTORE_COMPOSE_FILE];
const DOWN = ['--profile', '*', 'down', '--volumes', '--remove-orphans'];
/** No time for the gateway's own stop (30 s): a closing window leaves about 10. */
const QUICKLY = ['--timeout', '1'];

/**
 * The same `down` as a process of its own, with no window and no parent to end with: it goes on
 * after this command, and nobody waits for it.
 */
export function downDetached(env: NodeJS.ProcessEnv, start: typeof spawn = spawn): void {
  const child = start('docker', [...COMPOSE, '-p', RESTORE_PROJECT, ...DOWN, ...QUICKLY], {
    cwd: ROOT,
    detached: true,
    env: sshEnv(env),
    stdio: 'ignore',
    windowsHide: true,
  });
  // No docker to start: `clean` says what to do when there is still somebody to read it.
  child.on('error', () => undefined);
  child.unref();
}

export interface Drill {
  /** Takes the containers and the restored data away; throws when Docker does not do it. */
  clean(): void;
  /** The same in the background, for a command that ends now (stop.ts). */
  cleanDetached(): void;
  /** The gateway's image, before any data is open: Docker's memory is all the build's. */
  build(): void;
  /** An empty MongoDB (and Valkey), ready. */
  start(): void;
  /** The gateway on the restored data, and its smoke. */
  smoke(manifest: BackupManifest): Promise<void>;
}

export function createDrill(say: (line: string) => void): Drill {
  const infra = readComposeConfig(['backend']).services ?? {};
  const env = {
    ...process.env,
    ...drillEnv({ mongo: infra['mongo']?.image ?? '', valkey: infra['valkey']?.image ?? '' }),
  };
  const compose = (args: string[], { shown = false, allowFail = false } = {}): string => {
    const result = spawnSync('docker', [...COMPOSE, '-p', RESTORE_PROJECT, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      env: sshEnv(env),
      maxBuffer: 64 * 1024 ** 2,
      stdio: shown ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'],
    });
    if (result.status !== 0 && !allowFail) {
      const why = shown ? '' : `:\n${result.stderr.slice(-3000)}`;
      throw new BackupError(`docker compose ${args[0] ?? ''} failed${why}`);
    }
    return shown ? '' : result.stdout;
  };

  return {
    clean() {
      try {
        compose(DOWN);
      } catch {
        // Once more: a Ctrl+C goes to the docker command of the same terminal too.
        try {
          compose([...DOWN, ...QUICKLY]);
        } catch {
          throw new BackupError(
            'The restored data may still be on this laptop: take it away with "npm.cmd run backup:restore -- --clean", or quit Docker Desktop.',
          );
        }
      }
    },
    cleanDetached() {
      downDetached(env);
    },
    build() {
      say("Building the gateway's image from this checkout (some minutes the first time).");
      compose(['build', 'gateway'], { shown: true });
    },
    start() {
      compose([
        'up',
        '--detach',
        '--wait',
        '--wait-timeout',
        String(WAIT_SECONDS),
        'mongo',
        'valkey',
      ]);
    },
    async smoke(manifest) {
      const databaseOf = (service: string): string => {
        const found = manifest.clusters.find((cluster) => cluster.service === service);
        if (found === undefined) throw new BackupError(`The backup has no ${service}.`);
        return found.database;
      };
      const uri = restoreUri();
      const client = new MongoClient(uri);
      const pincode = await expectedPincodeOf(client.db(databaseOf('logistics'))).finally(() =>
        client.close(),
      );
      // As a release on live (D-400): logs' and audit's schemas from the laptop, and each other
      // service makes its own as the gateway starts. So the smoke is of today's code on that data.
      const run = { clock: systemClock, owner: 'backup-restore' };
      const at = (service: string) => ({
        where: 'development' as const,
        uri,
        dbName: databaseOf(service),
      });
      await releaseLogsSchema(at('logs'), run);
      await releaseAuditSchema(at('audit'), run);
      compose(['up', '--detach', '--no-deps', 'gateway']);
      try {
        compose([
          'run',
          '--rm',
          '--no-deps',
          'tools',
          'node',
          'scripts/foundation/bin/restore-smoke.ts',
          '--services',
          manifest.clusters.map(({ service }) => service).join(','),
          '--pincode',
          pincode.pincode,
          '--states',
          pincode.states.join(','),
        ]);
      } catch (error) {
        const lines = compose(['logs', '--no-color', '--tail', '40', 'gateway'], {
          allowFail: true,
        });
        say(`The gateway's last lines:\n${lines}`);
        throw error;
      }
    },
  };
}
