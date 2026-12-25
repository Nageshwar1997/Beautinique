import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A shell script in `dir` that a test starts in place of a program such as docker. The test makes
 * `dir` the whole PATH, so the real one is never found. Not on Windows, which starts no script by
 * the name of a program.
 */
export function standIn(dir: string, name: string, lines: readonly string[]): void {
  writeFileSync(join(dir, name), ['#!/bin/sh', ...lines, ''].join('\n'), { mode: 0o755 });
}
