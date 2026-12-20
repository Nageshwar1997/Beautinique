// The weekly check (docs/OPERATIONS.md §9, D-526): `npm run ops:weekly` on the laptop, once a week
// (Sunday, say). It asks the owner for each provider's number, read off its dashboard, and for each
// yes-or-no look; keeps the day's record in a git-ignored file (§9 rule 2); and prints a table with
// each number's share of its free limit, its change since the last record, and the owner's work at
// 70% (§9 rule 3). It never calls a provider or live: only the numbers the owner types.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** One question on the terminal, and the owner's answer. */
export type Ask = (question: string) => Promise<string>;

/** A number of the week, and the free limit it is held against (docs/ARCHITECTURE.md §9). */
export interface WeeklyNumber {
  id: string;
  label: string;
  /** Where on which dashboard the owner reads it. */
  where: string;
  unit: string;
  /** The free limit; none when the docs give none, and the number is kept without a share. */
  limit?: number;
  /** The owner's work when the number reaches 70% of its limit (§9 rule 3). */
  act?: string;
}

/** A look of the week with a yes or a no: a no is the owner's work too. */
export interface WeeklyLook {
  id: string;
  /** Said so that yes is the good answer. */
  label: string;
}

/** Each number's share of its limit at which the owner acts (§9 rule 2). */
export const ACT_AT = 0.7;

export const WEEKLY_NUMBERS: readonly WeeklyNumber[] = Object.freeze([
  {
    id: 'render-hours',
    label: 'Render: free instance hours this month',
    where: 'Render, the workspace Billing page: free instance hours used',
    unit: 'h',
    limit: 750,
    act: 'Shorten the wake window (OPERATIONS §5).',
  },
  {
    id: 'render-bandwidth',
    label: 'Render: outbound bandwidth this month',
    where: 'Render, the workspace Billing page: bandwidth used',
    unit: 'GB',
    limit: 5,
    act: 'Poll less, and check the CDN cache (OPERATIONS §9 rule 3).',
  },
  {
    id: 'render-build-minutes',
    label: 'Render: build minutes this month',
    where: 'Render, the workspace Billing page: pipeline minutes used',
    unit: 'min',
  },
  {
    id: 'atlas-size',
    label: 'Atlas: data size of the fullest cluster',
    where: 'Atlas, each cluster: data size; the largest of them',
    unit: 'MB',
    limit: 512,
    act: 'Archive old records, and shorten the age of the audit chunks (OPERATIONS §9 rule 3).',
  },
  {
    id: 'atlas-out',
    label: 'Atlas: data out in 7 days, busiest cluster',
    where: 'Atlas, each cluster: Metrics, network bytes out over 7 days; the largest of them',
    unit: 'GB',
    limit: 10,
    act: 'Find what reads so much, and spread the full backups out (OPERATIONS §6 rule 6).',
  },
  {
    id: 'neon-compute',
    label: 'Neon: compute hours this month',
    where: 'Neon, the project: Usage, compute hours',
    unit: 'CU-h',
    limit: 100,
    act: "Lengthen the finance batch's interval (OPERATIONS §9 rule 3).",
  },
  {
    id: 'neon-storage',
    label: 'Neon: storage',
    where: 'Neon, the project: Usage, storage',
    unit: 'GB',
    limit: 1,
    act: 'Export a closed financial year (D-309), and archive it.',
  },
  {
    id: 'neon-transfer',
    label: 'Neon: public transfer this month',
    where: 'Neon, the project: Usage, public network transfer',
    unit: 'GB',
    limit: 5,
    act: 'Take fewer full backups of Neon this month (OPERATIONS §6 rule 6).',
  },
  {
    id: 'emails-day',
    label: 'Emails: most sent in one day this week',
    where: "The email provider's dashboard: emails sent each day",
    unit: 'emails',
    limit: 300,
    act: "Look at which mails go, and at the day's caps (D-142).",
  },
  {
    id: 'email-bounces',
    label: 'Emails: bounces this week',
    where: "The email provider's dashboard: bounces",
    unit: 'bounces',
  },
  {
    id: 'media-credits',
    label: 'Media: credits used this month',
    where: "The media provider's dashboard: credits used",
    unit: 'credits',
  },
  {
    id: 'redis-memory',
    label: 'Redis: memory used',
    where: "Render, the Key Value's metrics (or the Ops page's snapshot): memory used",
    unit: 'MB',
    limit: 25,
    act: "Look at the queues' kept jobs and at the cache keys.",
  },
  {
    id: 'vercel-deploys',
    label: 'Vercel: deploys on the busiest day this week',
    where: 'Vercel, the team: Deployments of each day',
    unit: 'deploys',
    limit: 100,
    act: 'Release once or twice a day, and skip apps that did not change (OPERATIONS §9 rule 6).',
  },
]);

export const WEEKLY_LOOKS: readonly WeeklyLook[] = Object.freeze([
  {
    id: 'render-ips',
    label: "Render's outbound IPs are the ones in every Atlas IP access list (D-421).",
  },
  {
    id: 'github-ping',
    label: 'GitHub: the Ping workflow ran on schedule this week and is not turned off.',
  },
  { id: 'github-alerts', label: 'GitHub: every Dependabot and security alert is looked at.' },
  {
    id: 'cron-jobs',
    label:
      "cron-job.org: both jobs are on, match OPERATIONS §5's table, and the week's failures are looked at.",
  },
  {
    id: 'better-stack',
    label:
      "Better Stack: the monitor is on, its maintenance window and interval match OPERATIONS §5, and the week's incidents are looked at.",
  },
  { id: 'uptimerobot', label: "UptimeRobot: the week's incidents are looked at." },
  { id: 'vercel-usage', label: "Vercel: the week's deploys and usage are looked at." },
  { id: 'backup', label: 'The last backup is 8 days old or less (D-323).' },
  {
    id: 'dead-man',
    label: "Master's Ops page: the Last 7 days card has no red day (OPERATIONS §7 rule 9).",
  },
  { id: 'push-shown', label: "Each alert device showed the week's daily test pushes." },
]);

/** One week's record: the numbers read (a skipped one is not there) and the looks' answers. */
export interface WeeklyRecord {
  /** The IST day of the check, `YYYY-MM-DD`. */
  day: string;
  numbers: Record<string, number>;
  looks: Record<string, boolean>;
}

/** The git-ignored file of the records (§9 rule 2), from the repository root. */
export const RECORDS_PATH = join('weekly-check', 'records.json');

const IST_OFFSET_MS = 5.5 * 60 * 60_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The IST day of a moment, `YYYY-MM-DD` (IST is UTC + 5:30 all year). */
export function istDayOf(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function isRecord(value: unknown): value is WeeklyRecord {
  if (typeof value !== 'object' || value === null) return false;
  const { day, numbers, looks } = value as Record<string, unknown>;
  const allOf = (map: unknown, type: 'number' | 'boolean') =>
    typeof map === 'object' &&
    map !== null &&
    !Array.isArray(map) &&
    Object.values(map).every((entry) =>
      type === 'number'
        ? typeof entry === 'number' && Number.isFinite(entry)
        : typeof entry === type,
    );
  return (
    typeof day === 'string' && DAY.test(day) && allOf(numbers, 'number') && allOf(looks, 'boolean')
  );
}

/** The records of the file, the oldest first; none when the file is not there yet. */
export function readRecords(path: string): WeeklyRecord[] {
  if (!existsSync(path)) return [];
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const records =
    typeof parsed === 'object' && parsed !== null
      ? (parsed as { records?: unknown }).records
      : undefined;
  if (!Array.isArray(records) || !records.every(isRecord))
    throw new Error(`${path} is not a weekly check's records file; it is left as it is.`);
  return [...records].sort((a, b) => a.day.localeCompare(b.day));
}

/** Keeps `record`, in place of one of the same day; the file is swapped in whole, never half written. */
export function saveRecord(path: string, record: WeeklyRecord): WeeklyRecord[] {
  const records = readRecords(path).filter((kept) => kept.day !== record.day);
  records.push(record);
  records.sort((a, b) => a.day.localeCompare(b.day));
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, `${JSON.stringify({ records }, null, 2)}\n`);
  renameSync(temporary, path);
  return records;
}

/** A number as the owner types it: `1,234.5` or `1234.5`; never below 0. `undefined`: not one. */
export function parseNumber(text: string): number | undefined {
  const plain = text.trim().replaceAll(',', '');
  if (!/^\d+(\.\d+)?$/.test(plain)) return undefined;
  return Number(plain);
}

const YES = new Set(['y', 'yes', 'haan']);
const NO = new Set(['n', 'no', 'nahi']);

/** Asks for each number and look; an empty number is skipped, a look waits for a yes or a no. */
export async function askRecord(ask: Ask, day: string): Promise<WeeklyRecord> {
  const numbers: Record<string, number> = {};
  for (const item of WEEKLY_NUMBERS) {
    for (;;) {
      const answer = await ask(`${item.label} (${item.unit}) [${item.where}]; empty to skip: `);
      if (answer.trim() === '') break;
      const value = parseNumber(answer);
      if (value !== undefined) {
        numbers[item.id] = value;
        break;
      }
    }
  }
  const looks: Record<string, boolean> = {};
  for (const look of WEEKLY_LOOKS) {
    for (;;) {
      const answer = (await ask(`${look.label} (yes/no) `)).trim().toLowerCase();
      if (YES.has(answer) || NO.has(answer)) {
        looks[look.id] = YES.has(answer);
        break;
      }
    }
  }
  return { day, numbers, looks };
}

/** A number of the record, against its limit and the record before. */
export interface NumberLine {
  item: WeeklyNumber;
  value?: number;
  /** Its share of the limit, `0.55` for 55%; none without a limit or a value. */
  share?: number;
  /** Since the record before; none when either has no value. */
  change?: number;
  /** 70% of the limit or more: the owner's work. */
  act: boolean;
}

export interface WeeklyResult {
  record: WeeklyRecord;
  /** The record before it, if there is one. */
  before?: WeeklyRecord;
  lines: NumberLine[];
  /** The looks answered no. */
  noes: WeeklyLook[];
}

/** The record held against the limits and the record before (§9 rules 2 and 3). */
export function weighRecord(record: WeeklyRecord, before?: WeeklyRecord): WeeklyResult {
  const lines = WEEKLY_NUMBERS.map((item): NumberLine => {
    const value = record.numbers[item.id];
    if (value === undefined) return { item, act: false };
    const share = item.limit === undefined ? undefined : value / item.limit;
    const earlier = before?.numbers[item.id];
    return {
      item,
      value,
      ...(share === undefined ? {} : { share }),
      ...(earlier === undefined ? {} : { change: value - earlier }),
      act: share !== undefined && share >= ACT_AT,
    };
  });
  const noes = WEEKLY_LOOKS.filter((look) => record.looks[look.id] === false);
  return { record, ...(before === undefined ? {} : { before }), lines, noes };
}

const amount = (value: number, unit: string) =>
  `${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${unit}`;

/** The table and the lists the command prints. */
export function weeklyText({ record, before, lines, noes }: WeeklyResult): string[] {
  const rows = lines
    .filter((line) => line.value !== undefined)
    .map((line) => {
      const { item, value = 0, share, change } = line;
      return [
        item.label,
        amount(value, item.unit),
        item.limit === undefined ? 'None' : amount(item.limit, item.unit),
        share === undefined ? 'None' : `${String(Math.round(share * 100))}%${line.act ? ' !' : ''}`,
        change === undefined ? 'None' : `${change > 0 ? '+' : ''}${amount(change, item.unit)}`,
      ];
    });
  const heads = ['Number', 'This week', 'Limit', 'Used', 'Change'];
  const widths = heads.map((head, column) =>
    Math.max(head.length, ...rows.map((row) => row[column]?.length ?? 0)),
  );
  const line = (cells: string[]) =>
    cells
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join('  ')
      .trimEnd();
  const out = [
    `Weekly check of ${record.day}${before === undefined ? ', the first record' : `, against ${before.day}`}.`,
  ];
  if (rows.length > 0) out.push('', line(heads), ...rows.map(line));
  const acts = lines.filter((entry) => entry.act);
  if (acts.length > 0) {
    out.push('', `Act on (${String(ACT_AT * 100)}% of the limit or more):`);
    for (const entry of acts)
      out.push(
        `- ${entry.item.label}, ${String(Math.round((entry.share ?? 0) * 100))}%: ${entry.item.act ?? ''}`,
      );
  }
  if (noes.length > 0) {
    out.push('', 'Answered no:');
    for (const look of noes) out.push(`- ${look.label}`);
  }
  const skipped = lines.filter((entry) => entry.value === undefined);
  if (skipped.length > 0)
    out.push('', `Not read this week: ${skipped.map((entry) => entry.item.label).join('; ')}.`);
  return out;
}

export interface WeeklyCheckOptions {
  ask: Ask;
  /** The records file. */
  path: string;
  /** @default now */
  now?: Date;
}

/** The whole check: asks, keeps the day's record, and weighs it against the record before. */
export async function weeklyCheck({ ask, path, now = new Date() }: WeeklyCheckOptions) {
  const day = istDayOf(now);
  // Read first: a broken file stops the check before the owner types a thing.
  readRecords(path);
  const record = await askRecord(ask, day);
  const records = saveRecord(path, record);
  const before = records.filter((kept) => kept.day < day).at(-1);
  return weighRecord(record, before);
}
