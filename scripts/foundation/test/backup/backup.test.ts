import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parse } from 'yaml';

import { BACKUP_NOTE_MAX } from '../../../../packages/shared/contracts/src/services/gateway.ts';
import { backupConfigOf, clusterNamesOf } from '../../src/backup/clusters.ts';
import {
  drillEnv,
  RESTORE_COMPOSE_FILE,
  RESTORE_MONGO_PORT,
  RESTORE_PROJECT,
} from '../../src/backup/drill.ts';
import { MANIFEST_FILE, manifestText } from '../../src/backup/files.ts';
import { assertLocalDocker } from '../../src/backup/guard.ts';
import { opsNoteOf } from '../../src/backup/note.ts';
import { writeActionsOf } from '../../src/backup/read.ts';
import { restoreBackup } from '../../src/backup/restore.ts';
import { pincodeProblems, readyProblems, smoke, SMOKE_ORIGIN } from '../../src/backup/smoke.ts';
import {
  backupsIn,
  findBackup,
  finishBackup,
  recentBackup,
  recordRun,
  rotateBackups,
  RUNS_FILE,
  takeOldAway,
} from '../../src/backup/store.ts';
import { ROOT } from '../../src/constants/paths.ts';
import { DEV_PROJECT } from '../../src/infra.ts';
import { blueprintVars, MEASURE_COMPOSE_FILE, MEASURE_PROJECT } from '../../src/memory-measure.ts';
import { cleanEnv } from '../utils/env.ts';
import { ID, keyPair, smallBackup, temporaryFolder } from './fixtures.ts';

let folder: string;
let remove: () => void;
beforeEach(() => {
  ({ path: folder, remove } = temporaryFolder());
});
afterEach(() => {
  remove();
});

describe('where the commands run (D-462)', () => {
  test("this laptop's own Docker is taken", () => {
    for (const endpoint of [
      'npipe:////./pipe/dockerDesktopLinuxEngine',
      'npipe:////./pipe/docker_engine',
      'unix:///var/run/docker.sock',
    ]) {
      expect(() => {
        assertLocalDocker(endpoint);
      }, endpoint).not.toThrow();
    }
  });

  test("a remote context, a remote DOCKER_HOST and an unknown one are not, with no host's name", () => {
    for (const endpoint of [
      'ssh://bq@bq-infra',
      'tcp://192.168.1.20:2375',
      'tcp://127.0.0.1:2375',
      'npipe:////other-laptop/pipe/docker_engine',
      '',
    ]) {
      const run = () => {
        assertLocalDocker(endpoint);
      };
      expect(run, endpoint).toThrow(/this laptop's own Docker only \(D-462\)/);
      expect(run).not.toThrow(/bq-infra|192\.168|other-laptop/);
    }
  });
});

test('both commands stop at once with a remote DOCKER_HOST, before any file or question', () => {
  for (const args of [['create', '--from', 'no-such-file'], ['restore']]) {
    const run = spawnSync(
      process.execPath,
      [join(ROOT, 'scripts', 'foundation', 'bin', 'backup.ts'), ...args],
      { env: { ...cleanEnv(), DOCKER_HOST: 'tcp://192.0.2.1:2375' }, encoding: 'utf8' },
    );
    expect(run.status, args[0]).toBe(1);
    expect(run.stderr, args[0]).toContain('another machine (tcp://)');
  }
}, 60_000);

describe("the clusters and the owner's file", () => {
  const names = clusterNamesOf(blueprintVars());
  const { text } = keyPair();
  const password = randomUUID();
  const file = (change: Record<string, string | undefined> = {}) =>
    Object.entries<string | undefined>({
      BACKUP_PUBLIC_KEY: text.publicKey,
      ...Object.fromEntries(
        names.map(({ service }) => [
          `BACKUP_${service.toUpperCase()}_MONGO_URI`,
          `mongodb+srv://${service}-backup:${password}@${service}.example.mongodb.net/`,
        ]),
      ),
      ...change,
    })
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${String(value)}`)
      .join('\n');

  test("are render.yaml's databases: audit first, logs, which holds its anchors, last", () => {
    expect(names.map(({ service }) => service)).toEqual([
      'audit',
      'catalog',
      'identity',
      'logistics',
      'media',
      'notify',
      'logs',
    ]);
    expect(names.at(-1)).toEqual({ service: 'logs', database: 'bq_logs' });
  });

  test('give each cluster its address, and the public key', () => {
    const { clusters, key } = backupConfigOf(file(), '.env.backup', names);
    expect(clusters.map(({ database }) => database)).toEqual(names.map((name) => name.database));
    expect(clusters[0]?.uri).toContain('audit-backup');
    expect(key.id).toBe('b1');
  });

  test('stop on a missing cluster, a local address and a private key, with no value shown', () => {
    const read = (change: Record<string, string | undefined>) => () =>
      backupConfigOf(file(change), '.env.backup', names);
    expect(read({ BACKUP_MEDIA_MONGO_URI: undefined })).toThrow(/BACKUP_MEDIA_MONGO_URI/);
    const local = read({ BACKUP_LOGS_MONGO_URI: `mongodb://u:${password}@127.0.0.1:27017/` });
    expect(local).toThrow(/BACKUP_LOGS_MONGO_URI/);
    expect(local).not.toThrow(password);
    const wrongHalf = read({ BACKUP_PUBLIC_KEY: text.privateKey });
    expect(wrongHalf).toThrow(/BACKUP_PUBLIC_KEY/);
    expect(wrongHalf).not.toThrow(text.privateKey.slice(3));
  });

  test('a user that can write is found by its privileges', () => {
    const actionsOn = (resource: Record<string, unknown>, ...actions: string[]) =>
      writeActionsOf(
        { authInfo: { authenticatedUserPrivileges: [{ resource, actions }] } },
        'bq_logs',
      );
    const own = { db: 'bq_logs', collection: '' };
    expect(actionsOn(own, 'find', 'listCollections', 'dbStats')).toEqual([]);
    expect(actionsOn(own, 'find', 'update', 'insert')).toEqual(['insert', 'update']);
    expect(actionsOn({ db: '', collection: '' }, 'remove')).toEqual(['remove']);
    expect(actionsOn({ anyResource: true }, 'anyAction')).toEqual(['anyAction']);
    expect(actionsOn({ db: 'config', collection: 'x' }, 'update')).toEqual([]);
    expect(writeActionsOf({}, 'bq_logs')).toEqual([]);
  });
});

describe('the folder of the backups', () => {
  const add = (id: string) => {
    mkdirSync(join(folder, id));
    writeFileSync(join(folder, id, MANIFEST_FILE), '{}');
  };
  const DAYS = ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22'].map(
    (day) => `${day}T10-00-00Z`,
  );

  test('keeps the newest 3, takes a half-written one away, and touches nothing else', () => {
    for (const id of DAYS) add(id);
    mkdirSync(join(folder, `${ID}.partial`));
    mkdirSync(join(folder, 'other'));
    mkdirSync(join(folder, '2026-11-01T10-00-00Z'));
    writeFileSync(join(folder, RUNS_FILE), '');
    expect(rotateBackups(folder)).toEqual(DAYS.slice(0, 1));
    expect(backupsIn(folder)).toEqual(DAYS.slice(1));
    expect(existsSync(join(folder, `${ID}.partial`))).toBe(false);
    // A folder with a backup's name and no manifest is not known to be one.
    for (const left of ['other', '2026-11-01T10-00-00Z', RUNS_FILE]) {
      expect(existsSync(join(folder, left)), left).toBe(true);
    }
  });

  test('an older one that cannot be taken away is said, and the new backup stands', () => {
    const said: string[] = [];
    const say = (line: string) => said.push(line);
    const held = () => {
      throw Object.assign(new Error('held'), { code: 'EPERM' });
    };
    expect(takeOldAway(folder, say, held)).toEqual([]);
    expect(said).toEqual([expect.stringContaining('could not be taken away')]);
    for (const id of DAYS) add(id);
    expect(takeOldAway(folder, say)).toEqual(DAYS.slice(0, 1));
    expect(said).toHaveLength(1);
  });

  test('knows a backup of the last 7 days', () => {
    expect(recentBackup(folder, new Date())).toBeUndefined();
    for (const id of DAYS) add(id);
    expect(recentBackup(folder, new Date('2026-12-29T09:59:59Z'))).toBe(DAYS[3]);
    expect(recentBackup(folder, new Date('2026-12-29T10:00:00Z'))).toBeUndefined();
  });

  test('gives the newest or the named backup, and says which there are', async () => {
    expect(() => findBackup(folder)).toThrow(/no backup/);
    const { manifest } = await smallBackup(folder, ['{"_id":1}']);
    mkdirSync(join(folder, `${ID}.partial`));
    writeFileSync(join(folder, `${ID}.partial`, MANIFEST_FILE), manifestText(manifest));
    await finishBackup(folder, ID);
    expect(findBackup(folder).manifest).toEqual(manifest);
    expect(findBackup(folder, ID).folder).toBe(join(folder, ID));
    expect(() => findBackup(folder, '../x')).toThrow(`There are: ${ID}`);
    mkdirSync(join(folder, '2026-12-24T00-00-00Z'));
    writeFileSync(join(folder, '2026-12-24T00-00-00Z', MANIFEST_FILE), manifestText(manifest));
    expect(() => findBackup(folder)).toThrow(`has the manifest of ${ID}`);
  });

  test('has the list of the runs, a line for each', () => {
    const run = { at: 'x', command: 'backup', result: 'failed', commit: 'c', note: 'n' } as const;
    recordRun(folder, run);
    recordRun(folder, { ...run, command: 'restore' });
    const lines = readFileSync(join(folder, RUNS_FILE), 'utf8').trimEnd().split('\n');
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      run,
      { ...run, command: 'restore' },
    ]);
  });
});

test("the note for the Ops page has the manifest's hash whole, and the day of India", async () => {
  const { manifest } = await smallBackup(folder, ['{"_id":1}']);
  const hash = 'f'.repeat(64);
  const late = { ...manifest, startedAt: '2026-12-23T19:00:00.000Z' };
  expect(opsNoteOf(late, hash)).toEqual({
    day: '2026-12-24',
    note: `1 clusters, 1 docs, manifest ${hash}`,
  });
  const [cluster] = manifest.clusters;
  if (cluster === undefined) throw new Error('The manifest has a cluster.');
  const many = Array.from({ length: 99 }, () => ({
    ...cluster,
    collections: cluster.collections.map((each) => ({ ...each, count: 999_999 })),
  }));
  const { note } = opsNoteOf({ ...manifest, clusters: many }, hash);
  expect(note.endsWith(hash)).toBe(true);
  expect(note.length).toBeLessThanOrEqual(BACKUP_NOTE_MAX);
});

test('a restore writes to 127.0.0.1 only', async () => {
  const { manifest, keys } = await smallBackup(folder, ['{"_id":1}']);
  for (const uri of ['mongodb+srv://a.example.net/', 'mongodb://10.0.0.5:27017/']) {
    await expect(restoreBackup({ folder, manifest, key: keys.privateKey, uri })).rejects.toThrow(
      '127.0.0.1 only',
    );
  }
});

describe("the restore's containers", () => {
  interface ComposeFile {
    services: Record<
      string,
      { networks?: string[]; ports?: string[]; command?: string[]; environment?: string[] }
    >;
    networks?: Record<string, unknown>;
  }
  const read = (path: string) => parse(readFileSync(path, 'utf8')) as ComposeFile;
  const added = read(RESTORE_COMPOSE_FILE);

  test("add only MongoDB's port on 127.0.0.1: the gateway stays with no way out", () => {
    expect([DEV_PROJECT, MEASURE_PROJECT]).not.toContain(RESTORE_PROJECT);
    expect(Object.keys(added.services)).toEqual(['mongo']);
    expect(added.services['mongo']?.ports).toEqual([
      expect.stringMatching(/^127\.0\.0\.1:\$\{BQ_RESTORE_MONGO_PORT:\?.*\}:27017$/),
    ]);
    expect(RESTORE_MONGO_PORT).toBeLessThan(32_768);
    expect(added.services['mongo']?.command).toContain('ttlMonitorEnabled=false');
    const base = read(MEASURE_COMPOSE_FILE);
    expect(base.networks?.['measure']).toEqual({ internal: true });
    expect(base.services['gateway']?.networks).toEqual(['measure']);
  });

  test('take every value of the two files from the command, each secret a fake', () => {
    const env = drillEnv({ mongo: 'mongo:8', valkey: 'valkey:8' });
    const text =
      readFileSync(MEASURE_COMPOSE_FILE, 'utf8') + readFileSync(RESTORE_COMPOSE_FILE, 'utf8');
    const asked = [...text.matchAll(/\$\{([A-Z_]+):\?/g)].map((match) => String(match[1]));
    expect(asked.length).toBeGreaterThan(4);
    for (const name of asked) expect(env[name], name).toBeTruthy();
    const base = read(MEASURE_COMPOSE_FILE);
    for (const service of ['gateway', 'tools']) {
      for (const name of base.services[service]?.environment ?? []) {
        if (!name.includes('=')) expect(env[name], name).toBeTruthy();
      }
    }
    expect(env['GATEWAY_APP_SECRETS']).toBe(`customer=${String(env['MEMORY_EDGE_SECRET'])}`);
  });
});

describe('the smoke', () => {
  test("AC-OPERATIONS-5: it passes on the restored data's own answers, and a missing database or another pincode's answer stops it", async () => {
    const good = {
      ready: { parts: { 'mongo:logs': 'ok', 'mongo:logistics': 'ok' } },
      pincode: { status: 'known', states: [{ state: { code: 7 } }] },
    };
    let answers = good;
    const server = createServer((request, response) => {
      const { url = '' } = request;
      const answer =
        url === '/ready'
          ? answers.ready
          : url === '/api/v1/logistics/pincodes/110001'
            ? answers.pincode
            : {};
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(answer));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const { port } = server.address() as AddressInfo;
      const run = (change: Partial<typeof good> = {}) => {
        answers = { ...good, ...change };
        return smoke(
          {
            gateway: `http://127.0.0.1:${String(port)}`,
            app: 'customer',
            appOrigin: SMOKE_ORIGIN,
            edgeSecret: randomUUID(),
            appVersion: '1.0.0',
            clientIp: '203.0.113.9',
          },
          { services: ['logs', 'logistics'], pincode: { pincode: '110001', states: [7] } },
        );
      };
      await expect(run()).resolves.toBeUndefined();
      const parts = { 'mongo:logs': 'ok', 'mongo:logistics': 'down' };
      await expect(run({ ready: { parts } })).rejects.toThrow('mongo:logistics is down');
      await expect(run({ pincode: { status: 'unknown', states: [] } })).rejects.toThrow(
        /pincode check says unknown/,
      );
    } finally {
      server.close();
    }
  });

  test('/ready must have every restored database, ok', () => {
    const text = JSON.stringify({ parts: { 'mongo:logs': 'ok', 'mongo:audit': 'down' } });
    expect(readyProblems(text, ['logs'])).toEqual([]);
    expect(readyProblems(text, ['logs', 'audit', 'media'])).toEqual([
      '/ready: mongo:audit is down',
      '/ready: mongo:media is not there',
    ]);
  });

  test("the pincode check must give the restored pincode's states", () => {
    const known = JSON.stringify({
      status: 'known',
      states: [{ state: { code: 9 } }, { state: { code: 7 } }],
    });
    expect(pincodeProblems(known, { pincode: '110001', states: [7, 9] })).toEqual([]);
    expect(pincodeProblems(known, { pincode: '110001', states: [7] })).toHaveLength(1);
    expect(pincodeProblems(known, { pincode: '110001', states: [] })).toHaveLength(1);
    const unknown = JSON.stringify({ status: 'unknown' });
    expect(pincodeProblems(unknown, { pincode: '110001', states: [] })).toEqual([]);
    expect(pincodeProblems(unknown, { pincode: '110001', states: [7] })).toHaveLength(1);
  });
});
