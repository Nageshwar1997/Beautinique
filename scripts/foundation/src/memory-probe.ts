// The probe of the 512 MB measure (docs/OPERATIONS.md §10, D-525), in the gateway's own process,
// and only in the measure's container: its `NODE_OPTIONS=--import` loads `bin/memory-probe.ts`;
// live's start command never does. Every second one line of the process's memory; on SIGUSR2 one
// line of the event loop's delay since the last one, so the laptop's command cuts a run into its
// states. Each line is JSON on stderr with its own tag, apart from the gateway's logs on stdout.
import { monitorEventLoopDelay } from 'node:perf_hooks';

type LoopHistogram = ReturnType<typeof monitorEventLoopDelay>;

/** Every line of the probe carries this tag, so the command finds it among the gateway's logs. */
export const PROBE_TAG = 'bq-memory-probe';
/** How often a memory line is written. */
export const SAMPLE_EVERY_MS = 1_000;
/** The signal that closes a window of the event loop's delay and starts the next. */
export const WINDOW_SIGNAL = 'SIGUSR2';
/** The event loop's delay is sampled this often (ms), as fine as a 0.1 CPU can bear. */
export const LOOP_RESOLUTION_MS = 10;

const MB = 1024 * 1024;
const KB_PER_MB = 1024;
const NS_PER_MS = 1e6;

/** One second's memory of the process, in MB with one decimal. */
export interface MemorySample {
  tag: typeof PROBE_TAG;
  kind: 'sample';
  at: string;
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  externalMb: number;
  /** The process's highest RSS since it started, from the kernel (`ru_maxrss`). */
  maxRssMb: number;
}

/** The event loop's delay since the window before (ms with one decimal). */
export interface LoopWindow {
  tag: typeof PROBE_TAG;
  kind: 'window';
  at: string;
  /** 1 for the first window, then one more on each signal. */
  index: number;
  loopP99Ms: number;
  loopMaxMs: number;
  loopMeanMs: number;
  /** The CPU the process used in the window, as a percent of one core (0.1 CPU is 10). */
  cpuPercent: number;
}

export type ProbeLine = MemorySample | LoopWindow;

const tenths = (value: number): number => Math.round(value * 10) / 10;
const mbOf = (bytes: number): number => tenths(bytes / MB);
const msOf = (ns: number): number => (Number.isFinite(ns) ? tenths(ns / NS_PER_MS) : 0);

/** A memory line from `process.memoryUsage()` and `process.resourceUsage().maxRSS` (in KB). */
export function sampleOf(
  memory: Pick<NodeJS.MemoryUsage, 'rss' | 'heapUsed' | 'heapTotal' | 'external'>,
  maxRssKb: number,
  at: Date,
): MemorySample {
  return {
    tag: PROBE_TAG,
    kind: 'sample',
    at: at.toISOString(),
    rssMb: mbOf(memory.rss),
    heapUsedMb: mbOf(memory.heapUsed),
    heapTotalMb: mbOf(memory.heapTotal),
    externalMb: mbOf(memory.external),
    maxRssMb: tenths(maxRssKb / KB_PER_MB),
  };
}

/**
 * A window line from the histogram of the event loop's delay (its numbers are in ns), and the CPU
 * the process used in it (`process.cpuUsage()`'s user and system time, in µs) over its length.
 */
export function windowOf(
  histogram: Pick<LoopHistogram, 'percentile' | 'max' | 'mean' | 'count'>,
  index: number,
  at: Date,
  cpu: { usedUs: number; wallMs: number } = { usedUs: 0, wallMs: 0 },
): LoopWindow {
  const empty = histogram.count === 0;
  return {
    tag: PROBE_TAG,
    kind: 'window',
    at: at.toISOString(),
    index,
    loopP99Ms: empty ? 0 : msOf(histogram.percentile(99)),
    loopMaxMs: empty ? 0 : msOf(histogram.max),
    loopMeanMs: empty ? 0 : msOf(histogram.mean),
    cpuPercent: cpu.wallMs > 0 ? tenths((cpu.usedUs / 1000 / cpu.wallMs) * 100) : 0,
  };
}

export interface ProbeDeps {
  write: (line: string) => void;
  now: () => Date;
  memory: () => NodeJS.MemoryUsage;
  maxRssKb: () => number;
  cpuUsage: () => NodeJS.CpuUsage;
  /** Runs `handler` on the window signal; returns the way to stop listening. */
  onSignal: (handler: () => void) => () => void;
  everyMs?: number;
}

/**
 * Starts the probe: a memory line every second and a window line on each signal. Its timer and its
 * histogram never keep the process alive, so the gateway stops as it would without it.
 */
export function startProbe(deps: ProbeDeps): { stop(): void } {
  const histogram = monitorEventLoopDelay({ resolution: LOOP_RESOLUTION_MS });
  histogram.enable();
  const emit = (line: ProbeLine): void => {
    deps.write(`${JSON.stringify(line)}\n`);
  };
  let index = 0;
  const cpuOf = (): number => {
    const used = deps.cpuUsage();
    return used.user + used.system;
  };
  let windowCpu = cpuOf();
  let windowAt = deps.now().getTime();
  const timer = setInterval(() => {
    emit(sampleOf(deps.memory(), deps.maxRssKb(), deps.now()));
  }, deps.everyMs ?? SAMPLE_EVERY_MS);
  timer.unref();
  const stopListening = deps.onSignal(() => {
    index += 1;
    const at = deps.now();
    const cpu = cpuOf();
    emit(
      windowOf(histogram, index, at, { usedUs: cpu - windowCpu, wallMs: at.getTime() - windowAt }),
    );
    windowCpu = cpu;
    windowAt = at.getTime();
    histogram.reset();
  });
  return {
    stop() {
      clearInterval(timer);
      stopListening();
      histogram.disable();
    },
  };
}

/** The probe of the real process: stderr, the clock, Node's own numbers and SIGUSR2. */
export function processProbeDeps(): ProbeDeps {
  return {
    write: (line) => process.stderr.write(line),
    now: () => new Date(),
    memory: () => process.memoryUsage(),
    maxRssKb: () => process.resourceUsage().maxRSS,
    cpuUsage: () => process.cpuUsage(),
    onSignal: (handler) => {
      process.on(WINDOW_SIGNAL, handler);
      return () => process.off(WINDOW_SIGNAL, handler);
    },
  };
}

/** The probe's lines in a log, in order; every other line is left out. */
export function probeLinesOf(text: string): ProbeLine[] {
  const lines: ProbeLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const start = raw.indexOf('{');
    if (start === -1 || !raw.includes(PROBE_TAG)) continue;
    try {
      const value = JSON.parse(raw.slice(start)) as Partial<ProbeLine>;
      if (value.tag === PROBE_TAG && (value.kind === 'sample' || value.kind === 'window')) {
        lines.push(value as ProbeLine);
      }
    } catch {
      // A gateway line that only names the tag: not the probe's.
    }
  }
  return lines;
}
