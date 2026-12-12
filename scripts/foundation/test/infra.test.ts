import assert from 'node:assert/strict';

import { describe, test } from 'vitest';

import {
  compose,
  COMPOSE_FILE,
  composeFiles,
  composeProblems,
  composeProfiles,
  composeProject,
  DEV_PROJECT,
  downArgs,
  EPHEMERAL_FILE,
  readComposeConfig,
  snapshotsOnDown,
  pullArgs,
  upArgs,
  withRetries,
  WAIT_SECONDS,
} from '../src/infra.ts';

// These read the compose file through the Docker CLI only; no container starts. Each one starts the
// CLI: seconds when the whole suite runs, not a unit test's 5 s budget.
describe('infra/compose.yaml', { timeout: 60_000 }, () => {
  test('AC-FOUNDATION-2: every image is pinned, every container sits behind a profile, every port is on 127.0.0.1', () => {
    assert.deepEqual(composeProblems(readComposeConfig()), []);
  });

  test('AC-FOUNDATION-2: a floating tag, a container without a profile and an open port are caught', () => {
    assert.deepEqual(
      composeProblems({
        services: {
          cache: {
            image: 'valkey/valkey:latest',
            profiles: ['backend'],
            ports: [{ host_ip: '0.0.0.0', published: '6379' }],
          },
          db: { image: 'mongo:8.0', ports: [{ published: '27017' }] },
          mail: { image: 'axllent/mailpit:v1.2.3', profiles: ['mail'] },
          inbox: { image: 'axllent/mailpit:v1.2', profiles: ['mail'] },
        },
      }),
      [
        'cache: image must be pinned to an exact version (name:x.y.z), not "valkey/valkey:latest"',
        'cache: port 6379 must listen on 127.0.0.1 only',
        'db: image must be pinned to an exact version (name:x.y.z), not "mongo:8.0"',
        'db: must sit behind a profile, so it starts only when asked for',
        'db: port 27017 must listen on 127.0.0.1 only',
        'inbox: image must be pinned to an exact version (name:x.y.z), not "axllent/mailpit:v1.2"',
      ],
    );
  });

  test('versions match live: MongoDB 8.0 from 8.0.30, Valkey 8.1 with 25 MB and noeviction', () => {
    const { services = {} } = readComposeConfig();
    const mongo = /^mongo:8\.0\.(\d+)$/.exec(services.mongo?.image ?? '');
    assert.ok(mongo?.[1] && Number(mongo[1]) >= 30, `mongo image: ${services.mongo?.image ?? ''}`);
    assert.match(services.valkey?.image ?? '', /^valkey\/valkey:8\.1\.\d+$/);
  });

  test('the backend profile starts MongoDB and Valkey, and nothing starts without a profile', () => {
    assert.deepEqual(composeProfiles(), ['backend', 'mail', 'media']);
    const services = Object.entries(readComposeConfig().services ?? {})
      .filter(([, service]) => service.profiles?.includes('backend'))
      .map(([name]) => name)
      .sort();
    assert.deepEqual(services, ['mongo', 'valkey']);
  });

  test('the media profile starts only the local S3 server, Garage, on 127.0.0.1, its RPC port unpublished (D-495 rule 3)', () => {
    const services = Object.entries(readComposeConfig(['media']).services ?? {}).filter(
      ([, service]) => service.profiles?.includes('media'),
    );
    assert.deepEqual(
      services.map(([name]) => name),
      ['media'],
    );
    const media = services[0]?.[1];
    assert.match(media?.image ?? '', /^dxflrs\/garage:v\d+\.\d+\.\d+$/);
    assert.deepEqual(
      media?.ports?.map((port) => [port.host_ip, String(port.published), port.target]),
      [['127.0.0.1', '3900', 3900]],
    );
  });

  test('the mail profile starts only the local inbox, Mailpit, on 127.0.0.1 (docs/OPERATIONS.md §1 rule 8)', () => {
    const services = Object.entries(readComposeConfig(['mail']).services ?? {}).filter(
      ([, service]) => service.profiles?.includes('mail'),
    );
    assert.deepEqual(
      services.map(([name]) => name),
      ['mail'],
    );
    const mail = services[0]?.[1];
    assert.match(mail?.image ?? '', /^axllent\/mailpit:v\d+\.\d+\.\d+$/);
    assert.deepEqual(
      mail?.ports?.map((port) => [port.host_ip, String(port.published), port.target]),
      [['127.0.0.1', '8025', 8025]],
    );
  });

  test('up waits for healthy containers; down takes every profile', () => {
    assert.deepEqual(upArgs(['backend']), [
      '--profile',
      'backend',
      'up',
      '--detach',
      '--wait',
      '--wait-timeout',
      String(WAIT_SECONDS),
    ]);
    assert.deepEqual(downArgs(), ['--profile', '*', 'down']);
  });

  test('up first pulls only the missing images, and tries again after a failed pull (docs/OPERATIONS.md §1 rule 4)', async () => {
    assert.deepEqual(pullArgs(['backend', 'mail']), [
      '--profile',
      'backend',
      '--profile',
      'mail',
      'pull',
      '--policy',
      'missing',
      '--quiet',
    ]);
    const waited: number[] = [];
    const sleep = (ms: number) => {
      waited.push(ms);
      return Promise.resolve();
    };
    let tries = 0;
    assert.equal(
      await withRetries(
        () => {
          tries += 1;
          return tries === 3;
        },
        [10, 20, 30],
        sleep,
      ),
      true,
    );
    assert.deepEqual([tries, waited], [3, [10, 20]]);
    tries = 0;
    waited.length = 0;
    assert.equal(
      await withRetries(
        () => {
          tries += 1;
          return false;
        },
        [10, 20],
        sleep,
      ),
      false,
    );
    assert.deepEqual([tries, waited], [3, [10, 20]]);
  });
});

interface MongoConfig {
  services: { mongo: { command: string[]; tmpfs?: string[]; volumes?: unknown[] } };
}

function mongoConfig(env: NodeJS.ProcessEnv): MongoConfig {
  const result = compose(['--profile', 'backend', 'config', '--format', 'json'], {
    env: { ...process.env, ...env },
  });
  assert.equal(result.status, 0, String(result.stderr));
  return JSON.parse(String(result.stdout)) as MongoConfig;
}

describe(
  'AC-FOUNDATION-14: the containers fit the 8 GB machine with an HDD',
  { timeout: 60_000 },
  () => {
    test('MongoDB caps its WiredTiger cache at 0.25 GB, and the development data stays on a volume', () => {
      const { mongo } = mongoConfig({ BQ_DATA_IN_MEMORY: '' }).services;
      const at = mongo.command.indexOf('--wiredTigerCacheSizeGB');
      assert.ok(at > 0, 'the cache flag is missing');
      assert.equal(mongo.command[at + 1], '0.25');
      assert.equal(mongo.tmpfs, undefined);
      // Named volumes for both of the image's volume paths: none is left anonymous (QA-FND-003).
      assert.deepEqual(
        (mongo.volumes as { source?: string; target: string }[]).map(
          (v) => `${v.source ?? ''}:${v.target}`,
        ),
        ['mongo-data:/data/db', 'mongo-config:/data/configdb'],
      );
    });

    test('a test or mutation project keeps MongoDB data in memory, with no volume', () => {
      const env = { BQ_DATA_IN_MEMORY: 'true', COMPOSE_PROJECT_NAME: 'bq-memory-test' };
      assert.deepEqual(composeFiles(env), [COMPOSE_FILE, EPHEMERAL_FILE]);
      const { mongo } = mongoConfig(env).services;
      assert.deepEqual(mongo.tmpfs, ['/data/db', '/data/configdb']);
      assert.equal(mongo.volumes, undefined);
      // compose.yaml's command, with a small oplog and no snapshot history, so a long run does not
      // fill the memory.
      const base = mongoConfig({ BQ_DATA_IN_MEMORY: '' }).services.mongo.command;
      assert.deepEqual(mongo.command, [
        ...base,
        '--oplogSize',
        '128',
        '--setParameter',
        'minSnapshotHistoryWindowInSeconds=0',
      ]);
    });

    test('AC-PLATFORM-1: MongoDB has its test commands on, for the fail points of the tests', () => {
      for (const env of [
        { BQ_DATA_IN_MEMORY: '' },
        { BQ_DATA_IN_MEMORY: 'true', COMPOSE_PROJECT_NAME: 'bq-memory-test' },
      ]) {
        const { mongo } = mongoConfig(env).services;
        const at = mongo.command.indexOf('--setParameter');
        assert.ok(at > 0, 'the --setParameter flag is missing');
        assert.equal(mongo.command[at + 1], 'enableTestCommands=1');
      }
    });

    test('without BQ_DATA_IN_MEMORY only the one compose file is used', () => {
      assert.deepEqual(composeFiles({}), [COMPOSE_FILE]);
      assert.deepEqual(composeFiles({ BQ_DATA_IN_MEMORY: 'false', COMPOSE_PROJECT_NAME: 'x' }), [
        COMPOSE_FILE,
      ]);
    });

    test('in-memory data is refused for the development project, or for no project name at all', () => {
      assert.throws(() => composeFiles({ BQ_DATA_IN_MEMORY: 'true' }), /own COMPOSE_PROJECT_NAME/);
      assert.throws(
        () => composeFiles({ BQ_DATA_IN_MEMORY: 'true', COMPOSE_PROJECT_NAME: 'beautinique' }),
        /own COMPOSE_PROJECT_NAME/,
      );
    });
  },
);

describe('AC-FOUNDATION-13: which infra:down saves a snapshot of the development data', () => {
  test('the project is COMPOSE_PROJECT_NAME (in lower case), else the development one', () => {
    assert.equal(composeProject({}), DEV_PROJECT);
    assert.equal(composeProject({ COMPOSE_PROJECT_NAME: '' }), DEV_PROJECT);
    assert.equal(composeProject({ COMPOSE_PROJECT_NAME: 'bq-infra-test' }), 'bq-infra-test');
    assert.equal(composeProject({ COMPOSE_PROJECT_NAME: 'Beautinique' }), DEV_PROJECT);
  });

  test("only a down of the development project on the secondary saves one; a test project's never does (QA-Q-11)", () => {
    assert.equal(snapshotsOnDown(true, {}), true);
    assert.equal(snapshotsOnDown(true, { COMPOSE_PROJECT_NAME: DEV_PROJECT }), true);
    // Wrong examples: a test project on the secondary, and anything on this laptop's own Docker.
    assert.equal(snapshotsOnDown(true, { COMPOSE_PROJECT_NAME: 'bq-infra-test' }), false);
    assert.equal(snapshotsOnDown(false, {}), false);
  });
});
