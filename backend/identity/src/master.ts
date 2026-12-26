import { parseConfig, parseEnvFile } from '@beautinique/backend-config';
import { createOutbox } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema, withTransaction } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { join } from 'node:path';

import { ObjectId, type Db, type MongoClient } from 'mongodb';

import { createAccounts } from './accounts.ts';
import { createAllowlist } from './allowlist.ts';
import { appendAudit, laptopContext } from './audit-trail.ts';
import { takeAuthenticatorAway } from './authenticator-flows.ts';
import { identityCollections } from './collections.ts';
import { identityReleaseConfig, SERVICE_DIR } from './config.ts';
import { EMAIL_PROBLEM_MESSAGES, mailboxKeyOf, normalizeEmail } from './email.ts';
import { createGrants, seedRoles } from './grants.ts';
import { IDENTITY_SUBSCRIPTIONS } from './service.ts';
import { issueSetupToken, type IssuedToken } from './setup.ts';

export const MASTER_USAGE = [
  'Usage: npm run identity:master -- setup <email>   the first Master: its account, the role for a year, a setup code',
  '       npm run identity:master -- renew           moves the Master role a year on',
  '       npm run identity:master -- reset           break-glass: takes the Master authenticator away, a new setup code',
  '       add --from <file> for live: the release user file in the private env folder (D-488)',
].join('\n');

/** The note of the owner's base email on the allowlist. */
export const MASTER_ALLOWLIST_NOTE = 'The owner, Master (D-488)';

export type MasterCommand =
  { kind: 'setup'; email: string } | { kind: 'renew' } | { kind: 'reset' };

/** Where the command goes, and as whom: the release user, of the laptop or of live. */
export interface MasterTarget {
  where: 'development' | 'production';
  uri: string;
  dbName: string;
}

export interface MasterArgsDeps {
  readFile: (path: string) => string;
  /** Where `.env.development` is: the service's folder when not told. */
  directory?: string;
}

const RELEASE_KEYS = Object.keys(identityReleaseConfig.keys);

// The release user and the database from an env file. The file may hold the service's other keys
// (the laptop's `.env.development`, live's `.env.production`): only these two are read.
function releaseUserOf(where: MasterTarget['where'], name: string, text: string): MasterTarget {
  const parsed = parseEnvFile(text);
  if (parsed.problems.length > 0) {
    throw new Error(`${name}:\n  ${parsed.problems.join('\n  ')}`);
  }
  const values = Object.fromEntries(RELEASE_KEYS.map((key) => [key, parsed.values[key]]));
  const config = parseConfig(identityReleaseConfig, values, 'file');
  return { where, uri: config.IDENTITY_RELEASE_MONGO_URI, dbName: config.IDENTITY_MONGO_DB };
}

/** The command and its target from the arguments; a wrong one throws the usage. */
export function masterArgsOf(
  args: readonly string[],
  deps: MasterArgsDeps,
): { command: MasterCommand; target: MasterTarget } {
  const [kind, ...more] = args;
  let command: MasterCommand;
  let rest: string[];
  if (kind === 'setup' && more[0] !== undefined && !more[0].startsWith('--')) {
    command = { kind, email: more[0] };
    rest = more.slice(1);
  } else if (kind === 'renew' || kind === 'reset') {
    command = { kind };
    rest = more;
  } else {
    throw new Error(MASTER_USAGE);
  }
  if (rest.length === 0) {
    const directory = deps.directory ?? SERVICE_DIR;
    let text: string;
    try {
      text = deps.readFile(join(directory, '.env.development'));
    } catch {
      throw new Error(
        `.env.development cannot be read in ${directory}: \`npm run setup\` makes it from .env.example.`,
      );
    }
    return { command, target: releaseUserOf('development', '.env.development', text) };
  }
  const [flag, file, ...left] = rest;
  if (flag !== '--from' || file === undefined || file === '' || left.length > 0) {
    throw new Error(MASTER_USAGE);
  }
  return { command, target: releaseUserOf('production', file, deps.readFile(file)) };
}

export interface MasterRun {
  clock: Clock;
  /** This laptop's run: the release lease's owner and the audit events' request. */
  owner: string;
}

// The lines that show a setup code, once: only in this terminal.
const tokenLines = (issued: IssuedToken): string[] => [
  `Setup code (shown once): ${issued.token}`,
  `It works once, until ${issued.expiresAt.toISOString()} (72 hours).`,
  'Open the setup page of a staff app with it: a new password, the authenticator app and the recovery codes.',
];

/**
 * The laptop's Master command (D-488, D-491) on a database: the schema and the system roles first,
 * then `setup` (only with no Master role in force: the base email on the allowlist as `aliases`, the
 * staff account, the role for a year, a setup code and the audit event, in one transaction),
 * `renew` (the role a year on) or `reset` (break-glass: the Master's authenticator goes, its
 * sessions end, a new setup code). What it did, as lines to print.
 */
export async function runMasterOn(
  client: MongoClient,
  db: Db,
  command: MasterCommand,
  { clock, owner }: MasterRun,
): Promise<string[]> {
  await releaseSchema(db, identityCollections, { clock, owner });
  await seedRoles(db);
  const outbox = createOutbox({
    service: 'identity',
    subscriptions: IDENTITY_SUBSCRIPTIONS,
    clock,
  });
  const grants = createGrants(db, clock);
  const context = laptopContext(owner);
  const inTransaction = <T>(work: Parameters<typeof withTransaction<T>>[1]) =>
    withTransaction(client, work, { clock });

  if (command.kind === 'setup') {
    const normalized = normalizeEmail(command.email);
    if (!normalized.ok) throw new Error(EMAIL_PROBLEM_MESSAGES[normalized.problem]);
    const { emailNorm } = normalized;
    if ((await grants.masterNow()) !== undefined) {
      throw new Error('A Master role is in force: setup runs only once. Use renew, or reset.');
    }
    const accounts = createAccounts(db, clock);
    const allowlist = createAllowlist({ client, db, clock, accounts, outbox });
    const existing = await accounts.byEmail(emailNorm, 'staff');
    const done = await inTransaction(async (session) => {
      await allowlist.addWithin(
        session,
        { emailNorm: mailboxKeyOf(emailNorm), kind: 'aliases', note: MASTER_ALLOWLIST_NOTE },
        context,
      );
      const account =
        existing ??
        (await accounts.create({ family: 'staff', emailNorm, personId: new ObjectId() }, session));
      const accountId = account._id.toHexString();
      const grant = await grants.giveMaster(accountId, session);
      const issued = await issueSetupToken(db, clock, accountId, 'masterSetup', session);
      await appendAudit(outbox, db, session, {
        name: 'master.setUp',
        target: { type: 'account', id: accountId },
        version: 0,
        before: null,
        after: { validUntil: grant.validUntil.toISOString() },
        context,
      });
      return { grant, issued };
    });
    return [
      `Master: ${emailNorm}, its role until ${done.grant.validUntil.toISOString()}.`,
      ...tokenLines(done.issued),
    ];
  }

  if (command.kind === 'renew') {
    const grant = await inTransaction(async (session) => {
      const renewed = await grants.renewMaster(session);
      if (renewed === undefined) throw new Error('No Master role is in force: run setup.');
      await appendAudit(outbox, db, session, {
        name: 'master.renewed',
        target: { type: 'account', id: renewed.accountId },
        version: 0,
        before: null,
        after: { validUntil: renewed.validUntil.toISOString() },
        context,
      });
      return renewed;
    });
    return [`The Master role now ends ${grant.validUntil.toISOString()}.`];
  }

  const master = await grants.masterNow();
  if (master === undefined) throw new Error('No Master role is in force: run setup.');
  const issued = await inTransaction((session) =>
    takeAuthenticatorAway({ db, clock, outbox }, session, {
      accountId: master.accountId,
      context,
      name: 'master.reset',
    }),
  );
  return [
    'The Master authenticator was taken away, and every session of the account ended.',
    ...tokenLines(issued),
  ];
}

/** The command on its target, with a client of its own that it closes. */
export async function runMaster(
  command: MasterCommand,
  target: MasterTarget,
  run: MasterRun,
): Promise<string[]> {
  const client = createMongoClient({
    uri: target.uri,
    appName: 'bq-identity-master',
    maxPoolSize: 1,
  });
  try {
    return await runMasterOn(client, client.db(target.dbName), command, run);
  } finally {
    await client.close();
  }
}
