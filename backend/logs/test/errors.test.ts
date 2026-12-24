import { describe, expect, it, vi } from 'vitest';

import { ERRORS } from '../src/collections.ts';
import {
  createAppErrorGate,
  createErrorReporter,
  createErrorStore,
  createErrorTally,
  fingerprintOf,
  normalizedMessage,
  OVERFLOW,
  serverErrorOf,
  topFrames,
  type FingerprintInput,
} from '../src/errors.ts';
import { fakeDb } from './utils/fake-db.ts';
import { memoryLogger } from './utils/lines.ts';

const STACK = [
  'TypeError: Cannot read properties of undefined',
  '    at placeOrder (C:\\repo\\backend\\commerce\\src\\orders.ts:41:13)',
  '    at async run (/app/node_modules/express/lib/router.js:120:5)',
  '    at /app/backend/gateway/src/app.ts:10:2',
];

const input = (change: Partial<FingerprintInput> = {}): FingerprintInput => ({
  source: 'server',
  where: 'commerce',
  type: 'TypeError',
  message: 'Cannot read properties of undefined',
  stack: STACK.join('\n'),
  ...change,
});

const AT = new Date('2026-12-10T01:00:00.000Z');

describe('the fingerprint of an error (§3.2 rule 1, D-493)', () => {
  it('takes the ids and numbers out of a message', () => {
    expect(
      normalizedMessage(
        'Order 6750a1b2c3d4e5f6a7b8c9d0 of 3f2c1b8e-1a2b-4c3d-9e8f-0a1b2c3d4e5f failed after 3 tries ',
      ),
    ).toBe('Order :id of :id failed after # tries');
  });

  it('keeps the first frames of a stack as function@file, without lines and folders', () => {
    expect(topFrames(STACK.join('\n'))).toEqual([
      'placeOrder@orders.ts',
      'async run@router.js',
      '<anonymous>@app.ts',
    ]);
    expect(topFrames(undefined)).toEqual([]);
    const deep = Array.from({ length: 9 }, (_, index) => `    at f${String(index)} (a.js:1:1)`);
    expect(topFrames(deep.join('\n'))).toHaveLength(5);
  });

  it('is one for one bug, whatever its ids, numbers and lines', () => {
    const first = fingerprintOf(input({ message: 'Order 6750a1b2c3d4e5f6a7b8c9d0 failed' }));
    const again = fingerprintOf(
      input({
        message: 'Order 6750a1b2c3d4e5f6a7b8c9ff failed',
        stack: STACK.join('\n').replace(':41:13', ':52:1'),
      }),
    );
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(again).toBe(first);
  });

  it('is one for one bug of an app, whatever the hash that a release gave its built files', () => {
    const failed = (chunk: string) =>
      input({
        source: 'app',
        where: 'master',
        message: `Failed to fetch dynamically imported module: https://app.example.test/assets/${chunk}.js`,
        stack: [
          'TypeError: Failed to fetch dynamically imported module',
          `    at load (https://app.example.test/assets/${chunk}.js:2:4711)`,
          `    at https://app.example.test/assets/${chunk}.js:9:12`,
        ].join('\n'),
      });
    const one = fingerprintOf(failed('pages-B3TzwYH2'));
    // The hash has - and _ too, and may begin with one.
    for (const chunk of ['pages-Ct3ewQrC', 'pages-a_b-C1d2', 'pages--bcdefgh']) {
      expect(fingerprintOf(failed(chunk)), chunk).toBe(one);
    }
    // Another page's file is another bug.
    expect(fingerprintOf(failed('inbox-B3TzwYH2'))).not.toBe(one);
    expect(normalizedMessage('Unable to preload CSS for /assets/my-areas-B3TzwYH2.css')).toBe(
      'Unable to preload CSS for /assets/my-areas-#.css',
    );
    expect(topFrames('    at f (/app/dist/orders.js:41:13)')).toEqual(['f@orders.js']);
  });

  it('is another for another type, code, service, source or frame', () => {
    const base = fingerprintOf(input());
    for (const change of [
      { type: 'RangeError' },
      { code: 'E1' },
      { where: 'catalog' },
      { source: 'app' as const },
      { stack: STACK.join('\n').replace('placeOrder', 'cancelOrder') },
    ]) {
      expect(fingerprintOf(input(change)), JSON.stringify(change)).not.toBe(base);
    }
  });

  it("reads a server log's error as the tally takes it", () => {
    expect(serverErrorOf('identity', { type: 'Error', code: 11000, message: 'm' })).toEqual({
      source: 'server',
      where: 'identity',
      type: 'Error',
      code: 11000,
      message: 'm',
      stack: undefined,
    });
  });
});

describe('the tally of a window', () => {
  it('counts one record a fingerprint, with its first and last time and the first sample', () => {
    const tally = createErrorTally();
    tally.add(input({ message: 'Order 1 failed for a@b.test' }), AT);
    tally.add(input({ message: 'Order 2 failed for c@d.test' }), new Date(AT.getTime() + 5_000));
    tally.add(input({ message: 'Order 3 failed for e@f.test' }), new Date(AT.getTime() - 5_000));

    const [record] = tally.drain();
    expect(record).toMatchObject({
      source: 'server',
      where: 'commerce',
      type: 'TypeError',
      count: 3,
      firstAt: '2026-12-10T00:59:55.000Z',
      lastAt: '2026-12-10T01:00:05.000Z',
    });
    expect(record?.message).toContain('Order 1 failed');
    expect(record?.message).not.toContain('a@b.test');
    expect(tally.drain()).toEqual([]);
  });

  it('past its limit puts the new fingerprints in one overflow count, with no text', () => {
    const tally = createErrorTally(2);
    for (const type of ['A', 'B', 'C', 'D']) tally.add(input({ type }), AT);
    tally.add(input({ type: 'A' }), AT);

    const records = tally.drain();
    expect(records.map((record) => [record.type, record.count])).toEqual([
      ['A', 2],
      ['B', 1],
      ['C', 2],
    ]);
    expect(records[2]).toMatchObject({ fingerprint: OVERFLOW });
    expect(records[2]?.message).toBe('More fingerprints than one window counts apart.');
    expect(records[2]).not.toHaveProperty('stack');
  });

  it('keeps the route, the version and the code of a sample', () => {
    const tally = createErrorTally();
    tally.add(
      { ...input({ code: 42, stack: undefined }), route: '/cart', appVersion: '1.0.0' },
      AT,
    );
    expect(tally.size).toBe(1);
    expect(tally.drain()[0]).toMatchObject({ code: '42', route: '/cart', appVersion: '1.0.0' });
  });
});

describe('the gate of the apps’ errors (SR-099)', () => {
  it('takes at most 10 from one page load', () => {
    const gate = createAppErrorGate();
    const verdicts = Array.from({ length: 12 }, () => gate.admit('page-0001', 'f1', AT));
    expect(verdicts.filter((verdict) => verdict === 'take')).toHaveLength(10);
    expect(verdicts.slice(10)).toEqual(['drop', 'drop']);
    expect(gate.admit('page-0002', 'f1', AT)).toBe('take');
  });

  it('takes at most 20 fingerprints in an hour, then counts the rest, and starts again the next hour', () => {
    const gate = createAppErrorGate({ perPageLoad: 1_000 });
    for (let index = 0; index < 20; index += 1) {
      expect(gate.admit('page-0001', `f${String(index)}`, AT)).toBe('take');
    }
    expect(gate.admit('page-0001', 'f20', AT)).toBe('overflow');
    expect(gate.admit('page-0001', 'f3', AT)).toBe('take');
    expect(gate.admit('page-0001', 'f20', new Date(AT.getTime() + 3_600_000))).toBe('take');
  });

  it('forgets the page loads when there are too many, so memory stays small', () => {
    const gate = createAppErrorGate({ perPageLoad: 1, pageLoadsMax: 2 });
    expect(gate.admit('page-0001', 'f', AT)).toBe('take');
    expect(gate.admit('page-0001', 'f', AT)).toBe('drop');
    gate.admit('page-0002', 'f', AT);
    gate.admit('page-0003', 'f', AT);
    expect(gate.admit('page-0001', 'f', AT)).toBe('take');
  });
});

describe('the store of the errors', () => {
  const setup = (knownMax?: number) => {
    const { db, collection } = fakeDb();
    const alerts: { kind: string; key: string; details: Readonly<Record<string, unknown>> }[] = [];
    const logger = memoryLogger();
    const store = createErrorStore({
      db,
      logger,
      raise: (kind, key, details) => {
        alerts.push({ kind, key, details });
        return Promise.resolve();
      },
      ...(knownMax === undefined ? {} : { knownMax }),
    });
    return { store, alerts, logger, errors: collection(ERRORS) };
  };
  const recordOf = (fingerprint: string, change: Record<string, unknown> = {}) => ({
    fingerprint,
    source: 'server' as const,
    where: 'commerce',
    type: 'TypeError',
    message: 'See https://x.test and www.example.test',
    count: 2,
    firstAt: '2026-12-10T01:00:00.000Z',
    lastAt: '2026-12-10T01:00:30.000Z',
    ...change,
  });

  it('a failure of the whole insert is thrown, with nothing remembered and no alert', async () => {
    const { store, alerts, errors } = setup();
    const insertMany = vi
      .spyOn(errors, 'insertMany')
      .mockRejectedValueOnce(new Error('the database is out of reach'));
    await expect(store.record([recordOf('aaaaaaaaaaaaaaaa')], AT)).rejects.toThrow('out of reach');
    expect(alerts).toEqual([]);
    await store.record([recordOf('aaaaaaaaaaaaaaaa')], AT);
    expect(insertMany).toHaveBeenCalledTimes(2);
    expect(alerts).toHaveLength(1);
  });

  it('writes a record a fingerprint with its dates, and a new fingerprint is one alert, never a link', async () => {
    const { store, alerts, errors, logger } = setup();
    await store.record([recordOf('aaaaaaaaaaaaaaaa'), recordOf(OVERFLOW)], AT);
    await store.record([recordOf('aaaaaaaaaaaaaaaa')], AT);

    expect(errors.docs).toHaveLength(3);
    expect(errors.docs[0]).toMatchObject({
      fingerprint: 'aaaaaaaaaaaaaaaa',
      firstAt: new Date('2026-12-10T01:00:00.000Z'),
      recordedAt: AT,
    });
    expect(alerts).toEqual([
      {
        kind: 'logs.error.new',
        key: 'aaaaaaaaaaaaaaaa',
        details: {
          source: 'server',
          where: 'commerce',
          type: 'TypeError',
          message: 'See https: //x.test and www .example.test',
          count: 2,
        },
      },
    ]);
    expect(logger.warns).toHaveLength(1);
  });

  it('asks the database once a process forgets, and writes nothing for an empty window', async () => {
    const { store, alerts, errors } = setup(1);
    await store.record([], AT);
    expect(errors.docs).toHaveLength(0);
    await store.record([recordOf('aaaaaaaaaaaaaaaa'), recordOf('bbbbbbbbbbbbbbbb')], AT);
    await store.record([recordOf('aaaaaaaaaaaaaaaa')], AT);
    expect(alerts.map((alert) => alert.key)).toEqual(['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb']);
  });

  it('a write that fails throws, and raises nothing', async () => {
    const { store, alerts, errors } = setup();
    errors.state.failWrites = true;
    await expect(store.record([recordOf('aaaaaaaaaaaaaaaa')], AT)).rejects.toThrow('out of reach');
    expect(alerts).toEqual([]);
  });
});

describe("the process's reporter of errors (D-493)", () => {
  it('counts before logs can be called, and sends the tally once it can, every 60 s', async () => {
    const reporter = createErrorReporter({ clock: { now: () => AT } });
    const sent: unknown[][] = [];
    let tick: (() => Promise<void>) | undefined;
    const onError = reporter.onError('identity');
    onError({ type: 'Error', message: 'boom 1' });
    await reporter.flush();
    expect(sent).toEqual([]);

    reporter.connect((records) => {
      sent.push(records);
      return Promise.resolve();
    });
    reporter.start((ms, work) => {
      expect(ms).toBe(60_000);
      tick = work;
      return () => undefined;
    });
    onError({ type: 'Error', message: 'boom 2' });
    await tick?.();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual([
      expect.objectContaining({ source: 'server', where: 'identity', count: 2 }),
    ]);

    await reporter.stop();
    expect(sent).toHaveLength(1);
  });

  it('a send that fails is not thrown, and the stop sends what is left', async () => {
    const reporter = createErrorReporter({ clock: { now: () => AT } });
    const send = vi.fn(() => Promise.reject(new Error('logs is out of reach')));
    reporter.connect(send);
    reporter.onError('notify')({ type: 'Error', message: 'down' });
    await expect(reporter.stop()).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
