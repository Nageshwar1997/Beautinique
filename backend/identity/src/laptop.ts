import {
  parseConfig,
  parseEnvFile,
  type Config,
  type ConfigDefinition,
  type ConfigShape,
} from '@beautinique/backend-config';
import { join } from 'node:path';

import { SERVICE_DIR } from './config.ts';

/** Where a command of the laptop reads its env files. */
export interface LaptopFiles {
  readFile: (path: string) => string;
  /** Where `.env.development` is: the service's folder when not told. */
  directory?: string;
}

/** Which database a command goes to: the laptop's, or live's. */
export type LaptopWhere = 'development' | 'production';

// The command's keys from an env file. The file may hold the service's other keys (the laptop's
// `.env.development`, live's `.env.production`): only the command's own are read.
function keysOf<S extends ConfigShape>(
  definition: ConfigDefinition<S>,
  name: string,
  text: string,
): Config<S> {
  const parsed = parseEnvFile(text);
  if (parsed.problems.length > 0) {
    throw new Error(`${name}:\n  ${parsed.problems.join('\n  ')}`);
  }
  const values = Object.fromEntries(
    Object.keys(definition.keys).map((key) => [key, parsed.values[key]]),
  );
  return parseConfig(definition, values, 'file');
}

/**
 * The keys of a laptop command: from the service's `.env.development` with no more arguments, or,
 * for live, from the file of `--from <file>` (D-488). Anything else throws the usage.
 */
export function laptopConfig<S extends ConfigShape>(
  definition: ConfigDefinition<S>,
  rest: readonly string[],
  { usage, readFile, directory = SERVICE_DIR }: LaptopFiles & { usage: string },
): { where: LaptopWhere; config: Config<S> } {
  if (rest.length === 0) {
    let text: string;
    try {
      text = readFile(join(directory, '.env.development'));
    } catch {
      throw new Error(
        `.env.development cannot be read in ${directory}: \`npm run setup\` makes it from .env.example.`,
      );
    }
    return { where: 'development', config: keysOf(definition, '.env.development', text) };
  }
  const [flag, file, ...left] = rest;
  if (flag !== '--from' || file === undefined || file === '' || left.length > 0) {
    throw new Error(usage);
  }
  return { where: 'production', config: keysOf(definition, file, readFile(file)) };
}
