import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
import {
  PROBE_TAG,
  probeLinesOf,
  sampleOf,
  startProbe,
  windowOf,
  type ProbeLine,
} from '../src/memory-probe.ts';

const MB = 1024 * 1024;
const AT = new Date('2026-12-20T09:00:00Z');

describe("the probe's lines (D-525 rule 3)", () => {
  test('memory in MB with one decimal, the kernel peak from KB', () => {
    assert.deepEqual(
      sampleOf(
        { rss: 180.26 * MB, heapUsed: 70 * MB, heapTotal: 90.04 * MB, external: 4.55 * MB },
        200 * 1024,
        AT,
      ),
      {
        tag: PROBE_TAG,
        kind: 'sample',
        at: AT.toISOString(),
        rssMb: 180.3,
        heapUsedMb: 70,
        heapTotalMb: 90,
        externalMb: 4.6,
        maxRssMb: 200,
      },
    );
  });

  test("the event loop's delay in ms from ns, the CPU in % of a core; an empty window is 0", () => {
    const histogram = { count: 50, percentile: () => 12_340_000, max: 40_000_000, mean: 2_000_000 };
    assert.deepEqual(windowOf(histogram, 2, AT, { usedUs: 6_000_000, wallMs: 60_000 }), {
      tag: PROBE_TAG,
      kind: 'window',
      at: AT.toISOString(),
      index: 2,
      loopP99Ms: 12.3,
      loopMaxMs: 40,
      loopMeanMs: 2,
      cpuPercent: 10,
    });
    const empty = windowOf(
      { count: 0, percentile: () => Number.NaN, max: 0, mean: Number.NaN },
      1,
      AT,
    );
    assert.equal(empty.loopP99Ms, 0);
    assert.equal(empty.cpuPercent, 0);
  });

  test('a sample on each tick, a numbered window on each signal, and stop ends both', async () => {
    const written: string[] = [];
    let signal: (() => void) | undefined;
    const probe = startProbe({
      write: (line) => written.push(line),
      now: () => AT,
      memory: () => process.memoryUsage(),
      maxRssKb: () => 1024,
      cpuUsage: () => process.cpuUsage(),
      onSignal: (handler) => {
        signal = handler;
        return () => {
          signal = undefined;
        };
      },
      everyMs: 5,
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    signal?.();
    signal?.();
    probe.stop();
    const count = written.length;
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(written.length, count, 'nothing after stop');
    assert.equal(signal, undefined);
    const lines = probeLinesOf(written.join(''));
    const windows = lines.filter((line) => line.kind === 'window');
    assert.deepEqual(
      windows.map((line) => line.index),
      [1, 2],
    );
    assert.ok(lines.filter((line) => line.kind === 'sample').length >= 2);
  });

  test("its lines are found among the gateway's, with Docker's prefix or none", () => {
    const sample = JSON.stringify({
      tag: PROBE_TAG,
      kind: 'sample',
      at: AT.toISOString(),
      rssMb: 1,
    });
    const text = [
      '{"level":30,"msg":"listening"}',
      `gateway-1  | ${sample}`,
      `{"msg":"${PROBE_TAG} is a word here"}`,
      `{"tag":"${PROBE_TAG}","kind":"other"}`,
      `${sample}\r`,
      `not json ${PROBE_TAG} {`,
    ].join('\n');
    const found: ProbeLine[] = probeLinesOf(text);
    assert.equal(found.length, 2);
  });

  test('loaded by --import before a program, as the measure loads it before the gateway', () => {
    const script = [
      'setTimeout(() => {',
      "  if (process.platform !== 'win32') process.kill(process.pid, 'SIGUSR2');",
      '}, 1300);',
      'setTimeout(() => {}, 1600);',
    ].join('\n');
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        pathToFileURL(join(ROOT, 'scripts', 'foundation', 'bin', 'memory-probe.ts')).href,
        '-e',
        script,
      ],
      { encoding: 'utf8', timeout: 20_000 },
    );
    assert.equal(result.status, 0, result.stderr);
    const lines = probeLinesOf(result.stderr);
    assert.ok(
      lines.some((line) => line.kind === 'sample'),
      result.stderr,
    );
    if (process.platform !== 'win32') {
      assert.ok(
        lines.some((line) => line.kind === 'window' && line.index === 1),
        result.stderr,
      );
    }
    assert.equal(probeLinesOf(result.stdout).length, 0, 'nothing on stdout');
  });
});
