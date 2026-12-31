import type { SealingKey } from '@beautinique/backend-crypto';
import { createOutbox } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import { istDay, type Clock } from '@beautinique/shared-clock';
import { LEGAL_HOLD_DAYS, STORE_ROLE_NAMES } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';

import { createAccounts } from './accounts.ts';
import { createClosing } from './closing.ts';
import { identityCollections } from './collections.ts';
import { identityCloseConfig } from './config.ts';
import { EMAIL_PROBLEM_MESSAGES, normalizeEmail } from './email.ts';
import { lastDayOf } from './grants.ts';
import { laptopConfig, type LaptopFiles, type LaptopWhere } from './laptop.ts';
import { IDENTITY_SUBSCRIPTIONS } from './service.ts';

export const CLOSE_USAGE = [
  'Usage: npm run identity:close-account -w @beautinique/service-identity -- <email>',
  '         shows what the closing of this Seller account takes away, and changes nothing',
  '       add --apply to close it for good: it asks for the email once more, and nothing brings it back',
  '       add --from <file> for live: the private env file with the release user and the hold key',
].join('\n');

export interface CloseCommand {
  email: string;
  apply: boolean;
}

/** Where the command goes, as the release user, and the public key that its copies are sealed with. */
export interface CloseTarget {
  where: LaptopWhere;
  uri: string;
  dbName: string;
  holdKey: SealingKey;
}

/** The command and its target from the arguments; a wrong one throws the usage. */
export function closeArgsOf(
  args: readonly string[],
  files: LaptopFiles,
): { command: CloseCommand; target: CloseTarget } {
  const [email, ...more] = args;
  if (email === undefined || email === '' || email.startsWith('--')) throw new Error(CLOSE_USAGE);
  // `--apply` is before or after `--from <file>`, and once.
  const at = more.indexOf('--apply');
  const { where, config } = laptopConfig(
    identityCloseConfig,
    at === -1 ? more : more.toSpliced(at, 1),
    { ...files, usage: CLOSE_USAGE },
  );
  return {
    command: { email, apply: at !== -1 },
    target: {
      where,
      uri: config.IDENTITY_RELEASE_MONGO_URI,
      dbName: config.IDENTITY_MONGO_DB,
      holdKey: config.IDENTITY_HOLD_PUBLIC_KEY,
    },
  };
}

export interface CloseRun {
  clock: Clock;
  /** This laptop's run: the release lease's owner and the audit events' request. */
  owner: string;
  holdKey: SealingKey;
  /** Shows a line in the terminal. */
  say: (line: string) => void;
  /** Asks the terminal for a line: the email, typed once more. */
  ask: (question: string) => Promise<string>;
}

const peopleOf = (count: number): string => (count === 1 ? '1 person' : `${String(count)} people`);

/**
 * The laptop's command that closes a Seller account (D-554 rules 12 to 14), on a database. It first
 * shows what goes: the account and, of an Account Owner, the store with every person of it. With
 * `apply`, and the same email typed once more, it closes them for good. It works in identity's
 * database only: the other services do their part when they hear of it, on the server. Every module
 * that must stop a closing (a live listing, an open order, a payout) adds its own check here (TASK 08
 * §3.7).
 */
export async function closeAccountOn(
  client: MongoClient,
  db: Db,
  { email, apply }: CloseCommand,
  { clock, owner, holdKey, say, ask }: CloseRun,
): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!normalized.ok) throw new Error(EMAIL_PROBLEM_MESSAGES[normalized.problem]);
  const { emailNorm } = normalized;
  await releaseSchema(db, identityCollections, { clock, owner });
  const accounts = createAccounts(db, clock);
  const account = await accounts.byEmail(emailNorm, 'seller');
  if (account === undefined) {
    const staff = await accounts.byEmail(emailNorm, 'staff');
    throw new Error(
      staff === undefined
        ? `No Seller account has the email ${emailNorm}. Nothing was changed.`
        : `${emailNorm} is an account of the staff apps, which this command never closes. Nothing was changed.`,
    );
  }
  const outbox = createOutbox({
    service: 'identity',
    subscriptions: IDENTITY_SUBSCRIPTIONS,
    clock,
  });
  const closing = createClosing({ client, db, clock, outbox, holdKey });

  const accountId = account._id.toHexString();
  const stores = await closing.storesOf(accountId);
  const [staff, waiting] = await Promise.all([closing.staffOf(stores), closing.invitesOf(stores)]);
  const own = await closing.roleOf(accountId);
  const people = await accounts.byIds(staff.map((person) => person.accountId));
  say(
    `Seller account: ${emailNorm}${account.name === undefined ? '' : ` (${account.name})`}, since ${istDay(account.createdAt)}.`,
  );
  if (own !== undefined) {
    say(`It is one of a store's people: ${STORE_ROLE_NAMES[own.role]}. The store stays as it is.`);
  } else if (stores.length === 0) {
    say('It has no approved store. An application that it sent goes too, answered or not.');
  } else {
    say(`It owns the store ${stores.join(', ')}, which closes with it:`);
    say('  - the brand and the GSTINs are free for a new application;');
    say('  - its files are on no screen from now, and are deleted when their years are over;');
    say(`  - its invites that wait for an answer: ${String(waiting)};`);
    say(`  - its staff, whose accounts close too: ${peopleOf(staff.length)}.`);
    for (const person of staff) {
      const who = people.get(person.accountId);
      say(
        `      ${who?.emailNorm ?? person.accountId}: ${STORE_ROLE_NAMES[person.role]}, until ${lastDayOf(person.validUntil)}`,
      );
    }
  }
  say(
    `Each account's data is deleted, with a sealed copy for ${String(LEGAL_HOLD_DAYS)} days, and it gets one last email.`,
  );
  if (!apply) {
    say('Nothing was changed. To close it for good, run the same command with --apply.');
    return;
  }
  const typed = normalizeEmail(await ask('This cannot be undone. Type the email once more: '));
  if (!typed.ok || typed.emailNorm !== emailNorm) {
    throw new Error('That is not the same email. Nothing was changed.');
  }
  const done = await closing.closeWithStore(account, { system: 'laptop', requestId: owner });
  if (!done.closed) throw new Error('The account was closed by another run meanwhile.');
  say(
    stores.length === 0
      ? 'Closed.'
      : `Closed, with its store and the accounts of ${peopleOf(done.staff)}.`,
  );
  say('The other services delete their part, and send the email, while the server runs.');
}

/** The command on its target, with a client of its own that it closes. */
export async function closeAccount(
  command: CloseCommand,
  target: CloseTarget,
  run: Omit<CloseRun, 'holdKey'>,
): Promise<void> {
  const client = createMongoClient({
    uri: target.uri,
    appName: 'bq-identity-close-account',
    maxPoolSize: 1,
  });
  try {
    await closeAccountOn(client, client.db(target.dbName), command, {
      ...run,
      holdKey: target.holdKey,
    });
  } finally {
    await client.close();
  }
}

/** The audit events' request of one run of the command. */
export const closeRunId = (): string => `close-account-${new ObjectId().toHexString()}`;
