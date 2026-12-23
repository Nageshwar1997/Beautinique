// The live databases a backup reads (docs/OPERATIONS.md §6 rule 1, D-543), and the owner's private
// file that says how: one read-only user for each cluster and the public key that locks the files.
// The list is render.yaml's own `*_MONGO_DB` keys, so a service that goes live with a database is in
// the next backup, or the backup stops until its user is there. Finance's PostgreSQL (Neon) joins in
// phase 8 as a second `kind` of cluster (`pg_dump`, docs/ARCHITECTURE.md §10.9 rule 10).
import { string } from 'zod';

import {
  defineConfig,
  parseConfig,
  parseEnvFile,
} from '../../../../packages/backend/config/src/index.ts';
import {
  sealingKeySchema,
  type SealingKey,
} from '../../../../packages/backend/crypto/src/index.ts';
import type { EnvVar } from '../production-env.ts';

/** One service's database, before anyone connects to it. */
export interface ClusterName {
  service: string;
  database: string;
}

/** One live cluster to read: its service, its database and its read-only user's address. */
export interface Cluster extends ClusterName {
  uri: string;
}

const DATABASE_KEY = /^([A-Z][A-Z0-9]*)_MONGO_DB$/;

/**
 * The databases of render.yaml, in the order they are read. Audit is first and logs last: logs holds
 * the anchors of audit's days, so an anchor is never missing for a day that audit's part has.
 */
export function clusterNamesOf(envVars: readonly EnvVar[]): ClusterName[] {
  const names = envVars.flatMap(({ key, value }): ClusterName[] => {
    const service = DATABASE_KEY.exec(key)?.[1]?.toLowerCase();
    if (service === undefined) return [];
    if (typeof value !== 'string') throw new Error(`render.yaml has no value for ${key}`);
    return [{ service, database: value }];
  });
  const place = (service: string) => (service === 'audit' ? 0 : service === 'logs' ? 2 : 1);
  return names.sort(
    (a, b) => place(a.service) - place(b.service) || a.service.localeCompare(b.service),
  );
}

/** The key of a cluster's read-only user in the owner's file: `BACKUP_LOGS_MONGO_URI`. */
export const uriKeyOf = (service: string): string => `BACKUP_${service.toUpperCase()}_MONGO_URI`;
export const PUBLIC_KEY = 'BACKUP_PUBLIC_KEY';

// Atlas gives `mongodb+srv://` addresses, which always use TLS: a local or a plain one is a mistake.
const ATLAS_URI = /^mongodb\+srv:\/\//;

export interface BackupConfig {
  clusters: Cluster[];
  key: SealingKey;
}

/** The owner's private file (`PRODUCTION-ENVs/backup/.env.backup`), read. No message has a value. */
export function backupConfigOf(
  text: string,
  file: string,
  names: readonly ClusterName[],
): BackupConfig {
  const parsed = parseEnvFile(text);
  if (parsed.problems.length > 0) {
    throw new Error(`${file}:\n  ${parsed.problems.join('\n  ')}`);
  }
  const uris = Object.fromEntries(
    names.map(({ service }) => {
      const key = uriKeyOf(service);
      return [
        key,
        string(`${key} is required.`).regex(
          ATLAS_URI,
          `${key} must be the Atlas address of ${service}'s read-only user (mongodb+srv://).`,
        ),
      ] as const;
    }),
  );
  const definition = defineConfig({
    service: 'backup',
    keys: { ...uris, [PUBLIC_KEY]: sealingKeySchema(PUBLIC_KEY) },
  });
  const values = parseConfig(definition, parsed.values, 'file') as Record<string, unknown>;
  return {
    clusters: names.map((name) => ({ ...name, uri: String(values[uriKeyOf(name.service)]) })),
    key: values[PUBLIC_KEY] as SealingKey,
  };
}
