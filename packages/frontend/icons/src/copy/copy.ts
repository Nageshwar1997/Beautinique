import { fileURLToPath } from 'node:url';

import { format, resolveConfig } from 'prettier';

import { ICON_SETS, type IconSetCredit } from '../credits/sets.ts';
import { CopyError } from './errors.ts';
import {
  type IconFileInput,
  iconFile,
  iconsIndex,
  type NoticeInput,
  noticesFile,
} from './generate.ts';
import { ICON_LIST, type IconEntry } from './icon-list.ts';
import { sanitizeBody } from './sanitize.ts';
import { checkCredit, type IconSource, loadSource, resolveIcon } from './sources.ts';

/** The package's folder; the files the copy writes are relative to it. */
export const PACKAGE_ROOT = fileURLToPath(new URL('../../', import.meta.url));

export const ICONS_DIR = 'src/icons';
export const NOTICES_FILE = 'THIRD_PARTY_NOTICES.md';

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const SOURCE = /^([a-z0-9-]+):([a-z0-9-]+)$/;

export interface CopyInput {
  list?: readonly IconEntry[];
  credits?: readonly IconSetCredit[];
  load?: (prefix: string) => IconSource;
}

interface ParsedEntry extends IconEntry {
  prefix: string;
  icon: string;
}

function parseList(list: readonly IconEntry[]): ParsedEntry[] {
  const names = new Set<string>();
  const sources = new Set<string>();
  return list.map((entry) => {
    const match = SOURCE.exec(entry.source);
    if (!NAME.test(entry.name)) {
      throw new CopyError(`"${entry.name}": an icon's name is kebab case, like chevron-down.`);
    }
    if (match === null) {
      throw new CopyError(`${entry.name}: its source "${entry.source}" is not <set>:<icon>.`);
    }
    if (names.has(entry.name)) throw new CopyError(`${entry.name}: the name is in the list twice.`);
    if (sources.has(entry.source)) {
      throw new CopyError(`${entry.name}: ${entry.source} is already in the list by another name.`);
    }
    names.add(entry.name);
    sources.add(entry.source);
    return { ...entry, prefix: match[1] as string, icon: match[2] as string };
  });
}

async function prettify(path: string, source: string): Promise<string> {
  const filepath = `${PACKAGE_ROOT}${path}`;
  const options = await resolveConfig(filepath);
  return format(source, { ...options, filepath });
}

/**
 * Copies every icon of the list from its set, checked (D-350, D-476), and returns the files to
 * write: `src/icons/<name>.tsx`, `src/icons/index.ts` and THIRD_PARTY_NOTICES.md, by their path in
 * the package. Throws a CopyError on the first icon or set it refuses, so nothing half-checked is
 * written.
 */
export async function copyIcons(input: CopyInput = {}): Promise<Map<string, string>> {
  const { list = ICON_LIST, credits = ICON_SETS, load = loadSource } = input;
  const entries = parseList(list);
  const prefixes = [...new Set(entries.map((entry) => entry.prefix))];
  const sources = new Map(
    prefixes.map((prefix) => {
      const source = load(prefix);
      const credit = checkCredit(
        source,
        credits.find((each) => each.prefix === prefix),
      );
      return [prefix, { source, credit }] as const;
    }),
  );
  for (const credit of credits) {
    if (!sources.has(credit.prefix)) {
      throw new CopyError(
        `${credit.prefix}: the set has a credit but no icon in the list; take its credit out.`,
      );
    }
  }

  const raw = new Map<string, string>();
  for (const entry of entries) {
    const { source, credit } = sources.get(entry.prefix) as {
      source: IconSource;
      credit: IconSetCredit;
    };
    const { body } = resolveIcon(source, entry.icon);
    const file: IconFileInput = {
      name: entry.name,
      source: entry.source,
      packageVersion: source.version,
      credit,
      drawing: sanitizeBody(entry.source, body, source),
    };
    raw.set(`${ICONS_DIR}/${entry.name}.tsx`, iconFile(file));
  }
  raw.set(`${ICONS_DIR}/index.ts`, iconsIndex(entries.map((entry) => entry.name)));
  const notices: NoticeInput[] = prefixes.map((prefix) => ({
    credit: (sources.get(prefix) as { credit: IconSetCredit }).credit,
    icons: entries.filter((entry) => entry.prefix === prefix),
  }));
  raw.set(NOTICES_FILE, noticesFile(notices));

  const files = new Map<string, string>();
  for (const [path, source] of raw) files.set(path, await prettify(path, source));
  return files;
}
