import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  generateSealingKeyPair,
  parseOpeningKey,
} from '../../../../packages/backend/crypto/src/break-glass.ts';
import { parseSealingKey } from '../../../../packages/backend/crypto/src/index.ts';
import {
  ContentHash,
  MANIFEST_FORMAT,
  newDataKey,
  sealManifest,
  writeLocked,
  type BackupManifest,
} from '../../src/backup/files.ts';
import { emptyFolder } from '../../src/backup/store.ts';

export const ID = '2026-12-23T10-20-30Z';
export const COMMIT = 'a'.repeat(40);

/** A pair of the owner's keys, made for the test. */
export function keyPair(id = 'b1') {
  const pair = generateSealingKeyPair(id);
  return {
    text: pair,
    publicKey: parseSealingKey(pair.publicKey, 'BACKUP_PUBLIC_KEY'),
    privateKey: parseOpeningKey(pair.privateKey),
  };
}

export function temporaryFolder(): { path: string; remove: () => void } {
  const path = mkdtempSync(join(tmpdir(), 'bq-backup-'));
  return {
    path,
    remove: () => {
      rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

export async function* each(lines: readonly string[]): AsyncGenerator<string> {
  for (const line of lines) {
    await Promise.resolve();
    yield line;
  }
}

/** One collection of one service, written and sealed as the command does. */
export async function smallBackup(folder: string, lines: readonly string[], keys = keyPair()) {
  const { dataKey, sealedKey } = newDataKey(ID, keys.publicKey);
  emptyFolder(join(folder, 'logs'));
  const place = { folder, id: ID, service: 'logs', collection: 'requests' };
  const content = new ContentHash();
  for (const line of lines) content.add(line);
  const file = await writeLocked(place, dataKey, each(lines));
  const manifest: BackupManifest = sealManifest(
    {
      format: MANIFEST_FORMAT,
      id: ID,
      startedAt: '2026-12-23T10:20:30.000Z',
      finishedAt: '2026-12-23T10:21:30.000Z',
      commit: COMMIT,
      dirty: false,
      keyId: keys.publicKey.id,
      sealedKey,
      clusters: [
        {
          kind: 'mongo',
          service: 'logs',
          database: 'bq_logs',
          readAt: '2026-12-23T10:20:31.000Z',
          snapshot: true,
          releasedFingerprint: null,
          schemaHash: 'b'.repeat(64),
          collections: [
            {
              name: 'requests',
              count: content.count,
              contentHash: content.digest(),
              reordered: 0,
              ...file,
              options: {},
              indexes: [],
            },
          ],
        },
      ],
    },
    dataKey,
  );
  return { manifest, dataKey, place, keys };
}
