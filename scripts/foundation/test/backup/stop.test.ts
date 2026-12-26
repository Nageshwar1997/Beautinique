import type { spawn } from 'node:child_process';
import { spawn as start } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { describe, expect, test, vi } from 'vitest';

import { downDetached, RESTORE_COMPOSE_FILE, RESTORE_PROJECT } from '../../src/backup/drill.ts';
import { withOpenData, type OpenDataOptions } from '../../src/backup/stop.ts';
import { ROOT } from '../../src/constants/paths.ts';
import { MEASURE_COMPOSE_FILE } from '../../src/memory-measure.ts';
import { cleanEnv } from '../utils/env.ts';
import { temporaryFolder } from './fixtures.ts';

const SIGNALS = ['SIGINT', 'SIGHUP', 'SIGTERM', 'SIGBREAK'] as const;

// A run on a fake drill, with signals of its own: `signal` sends one while the work waits.
function setup(options: Partial<OpenDataOptions> = {}, clean: () => void = () => undefined) {
  const source = new EventEmitter();
  const events: string[] = [];
  const drill = {
    clean: () => {
      events.push('clean');
      clean();
    },
    cleanDetached: () => events.push('cleanDetached'),
  };
  const said: string[] = [];
  const run = (work: () => Promise<string>) =>
    withOpenData(drill, work, {
      keep: false,
      say: (line) => said.push(line),
      fail: (error) => events.push(`fail ${(error as Error).message}`),
      record: (note) => events.push(`record ${note}`),
      source,
      exit: (code) => events.push(`exit ${String(code)}`),
      ...options,
    });
  return { source, events, said, run };
}

describe('the end of a restore (D-543)', () => {
  test('good or failed work: the data is taken away, once, and no signal listener stays', async () => {
    const good = setup();
    await expect(good.run(() => Promise.resolve('done'))).resolves.toBe('done');
    const failed = setup();
    await expect(failed.run(() => Promise.reject(new Error('no answer')))).rejects.toThrow(
      'no answer',
    );
    for (const { events, source } of [good, failed]) {
      expect(events).toEqual(['clean']);
      for (const signal of SIGNALS) expect(source.listenerCount(signal), signal).toBe(0);
    }
  });

  test('--keep leaves only a whole backup running, and a later signal does not touch it', async () => {
    const whole = setup({ keep: true });
    await whole.run(() => Promise.resolve('done'));
    whole.source.emit('SIGHUP');
    expect(whole.events).toEqual([]);
    expect(whole.said.at(-1)).toContain('--clean');
    const failed = setup({ keep: true });
    await expect(failed.run(() => Promise.reject(new Error('no answer')))).rejects.toThrow();
    expect(failed.events).toEqual(['clean']);
  });

  test('Ctrl+C: waits for Docker, then the run is recorded; a second one, or another signal, changes nothing', async () => {
    const { source, events, run } = setup();
    await run(async () => {
      source.emit('SIGINT');
      source.emit('SIGINT');
      source.emit('SIGHUP');
      return Promise.resolve('done');
    });
    expect(events).toEqual(['clean', 'record stopped with Ctrl+C', 'exit 130']);
  });

  test.each([
    ['SIGHUP', 'stopped: the window was closed', 129],
    ['SIGTERM', 'stopped from outside', 143],
    ['SIGBREAK', 'stopped with Ctrl+Break', 149],
  ] as const)(
    '%s: the data is taken away in the background, once, recorded, and the command ends',
    async (signal, note, code) => {
      const { source, events, run } = setup();
      await run(async () => {
        source.emit(signal);
        source.emit(signal);
        source.emit('SIGINT');
        return Promise.resolve('done');
      });
      expect(events).toEqual(['cleanDetached', `record ${note}`, `exit ${String(code)}`]);
    },
  );

  test('a signal that came while docker held the loop is handled before the slow clean-up starts', async () => {
    const { source, events, run } = setup();
    const work = run(() => {
      // As the loop's next turn delivers it, after the docker command of the closed window failed.
      setImmediate(() => source.emit('SIGHUP'));
      return Promise.reject(new Error('docker compose up failed'));
    });
    await expect(work).rejects.toThrow('docker compose up failed');
    expect(events).toEqual(['cleanDetached', 'record stopped: the window was closed', 'exit 129']);
  });

  test('when Docker does not take it away in this window, the background tries, and the failure is told', async () => {
    const { events, run } = setup({}, () => {
      throw new Error('still there');
    });
    await run(() => Promise.resolve('done'));
    expect(events).toEqual(['clean', 'cleanDetached', 'fail still there']);
  });
});

describe('the clean-up in the background', () => {
  test("is a process of its own, without a window: the restore project's down, quickly, with its data", () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    const fake = vi.fn(() => child);
    downDetached({ BQ_X: '1' }, fake as unknown as typeof spawn);
    const files = ['-f', MEASURE_COMPOSE_FILE, '-f', RESTORE_COMPOSE_FILE];
    const down = ['--profile', '*', 'down', '--volumes', '--remove-orphans', '--timeout', '1'];
    expect(fake.mock.calls).toEqual([
      [
        'docker',
        ['compose', ...files, '-p', RESTORE_PROJECT, ...down],
        expect.objectContaining({
          cwd: ROOT,
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: expect.objectContaining({ BQ_X: '1' }) as object,
        }),
      ],
    ]);
    expect(child.unref).toHaveBeenCalledOnce();
    // No docker on the machine is no crash of a command that is already ending.
    expect(() => child.emit('error', new Error('ENOENT'))).not.toThrow();
  });

  // Real signals to a real process group, as a closed terminal sends them; `docker` is a script.
  // Windows has no such group and no script without a shell: there the parts above are the test.
  test.skipIf(process.platform === 'win32').each([
    ['it waits', 'await new Promise((done) => setTimeout(done, 20_000));'],
    [
      'a docker command holds it',
      "if (spawnSync('docker', ['up']).status !== 0) throw new Error('docker up failed');",
    ],
  ])(
    'outlives the command when the window closes while %s',
    { timeout: 30_000 },
    async (_when, work) => {
      const { path: folder, remove } = temporaryFolder();
      try {
        const log = join(folder, 'docker.log');
        const docker = join(folder, 'docker');
        writeFileSync(
          docker,
          `#!/bin/sh\nif [ "$1" = up ]; then touch '${folder}/up'; exec sleep 20; fi\nsleep 1\necho "$@" >> '${log}'\n`,
        );
        chmodSync(docker, 0o755);
        const source = (file: string) =>
          JSON.stringify(pathToFileURL(join(ROOT, 'scripts/foundation/src/backup', file)).href);
        const command = join(folder, 'command.mjs');
        writeFileSync(
          command,
          `import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { downDetached } from ${source('drill.ts')};
import { withOpenData } from ${source('stop.ts')};
const note = (line) => appendFileSync(${JSON.stringify(join(folder, 'notes'))}, line + '\\n');
const drill = { clean: () => note('clean'), cleanDetached: () => downDetached(process.env) };
await withOpenData(drill, async () => { note('open'); ${work} }, { keep: false, say: () => {}, fail: note, record: note });
`,
        );
        const notes = () =>
          existsSync(join(folder, 'notes')) ? readFileSync(join(folder, 'notes'), 'utf8') : '';
        const child = start(process.execPath, [command], {
          detached: true,
          stdio: 'ignore',
          env: {
            ...cleanEnv(),
            PATH: [folder, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter),
          },
        });
        const ended = once(child, 'exit');
        await vi.waitFor(
          () => {
            expect(notes()).toBe('open\n');
          },
          { timeout: 15_000 },
        );
        if (work.includes('docker')) {
          await vi.waitFor(() => {
            expect(existsSync(join(folder, 'up'))).toBe(true);
          }, 5_000);
        }
        await pause(100);
        process.kill(-Number(child.pid), 'SIGHUP');
        expect(await ended).toEqual([129, null]);
        expect(notes()).toBe('open\nstopped: the window was closed\n');
        expect(existsSync(log), 'the command did not wait for docker').toBe(false);
        await vi.waitFor(() => {
          expect(readFileSync(log, 'utf8')).toMatch(/ down --volumes /);
        }, 10_000);
      } finally {
        remove();
      }
    },
  );
});
