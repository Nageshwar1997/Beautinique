import { loadConfig, parseConfig, parseEnvFile, type RawValues } from '@beautinique/backend-config';
import { createMongoClient, releaseSchema, type ReleaseResult } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';

import { auditCollections } from './collections.ts';
import { auditConfig, auditReleaseConfig, SERVICE_DIR } from './config.ts';

export const RELEASE_USAGE = [
  'Usage: npm run db:release -- audit                       the laptop database (.env.development)',
  '       npm run db:release -- audit --from <file>         live, with the release user (D-400)',
].join('\n');

/** Where the release step goes, and as whom. */
export interface ReleaseTarget {
  where: 'development' | 'production';
  uri: string;
  dbName: string;
}

export interface ReleaseTargetDeps {
  env: RawValues;
  readFile: (path: string) => string;
  /** Where `.env.development` is: the service's folder when not told. */
  directory?: string;
}

/**
 * The target from the command's arguments. With no argument it is the laptop's database, from the
 * service's `.env.development`. With `--from` it is live: the file (in the owner's private env
 * folder, outside the repository) holds the release user's connection string and the database.
 */
export function releaseTargetOf(args: readonly string[], deps: ReleaseTargetDeps): ReleaseTarget {
  if (args.length === 0) {
    const config = loadConfig(auditConfig, {
      env: { ...deps.env, NODE_ENV: 'development' },
      directory: deps.directory ?? SERVICE_DIR,
    });
    return { where: 'development', uri: config.AUDIT_MONGO_URI, dbName: config.AUDIT_MONGO_DB };
  }
  const [flag, file, ...rest] = args;
  if (flag !== '--from' || file === undefined || file === '' || rest.length > 0) {
    throw new Error(RELEASE_USAGE);
  }
  const parsed = parseEnvFile(deps.readFile(file));
  if (parsed.problems.length > 0) {
    throw new Error(`${file}:\n  ${parsed.problems.join('\n  ')}`);
  }
  const config = parseConfig(auditReleaseConfig, parsed.values, 'file');
  return {
    where: 'production',
    uri: config.AUDIT_RELEASE_MONGO_URI,
    dbName: config.AUDIT_MONGO_DB,
  };
}

export interface ReleaseRun {
  clock: Clock;
  /** This laptop's run, for the release lease. */
  owner: string;
}

/** The audit schema (collections, validators, indexes) made with the release user (D-400). */
export async function releaseAuditSchema(
  target: ReleaseTarget,
  { clock, owner }: ReleaseRun,
): Promise<ReleaseResult> {
  const client = createMongoClient({
    uri: target.uri,
    appName: 'bq-audit-release',
    maxPoolSize: 1,
    socketTimeoutMS: 0,
  });
  try {
    return await releaseSchema(client.db(target.dbName), auditCollections, { clock, owner });
  } finally {
    await client.close();
  }
}
