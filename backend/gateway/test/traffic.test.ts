import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, it } from 'vitest';

import { createTraffic, valkeyProbe } from '../src/traffic.ts';

describe("the gateway's traffic for the ops snapshot (SR-105, D-493)", () => {
  it('counts the requests running and the bytes of the last 60 minutes', () => {
    const clock = createFakeClock(new Date('2026-12-10T01:00:00.000Z'));
    const traffic = createTraffic(clock);
    traffic.started();
    traffic.started();
    expect(traffic.probe()).toEqual({ inFlight: 2, bytesSentHour: 0 });

    traffic.ended(1_000);
    clock.advance(30 * 60_000);
    traffic.ended(500);
    expect(traffic.probe()).toEqual({ inFlight: 0, bytesSentHour: 1_500 });

    clock.advance(30 * 60_000);
    expect(traffic.probe()).toEqual({ inFlight: 0, bytesSentHour: 500 });
    clock.advance(30 * 60_000);
    expect(traffic.probe()).toEqual({ inFlight: 0, bytesSentHour: 0 });
  });

  it('never goes below 0 running', () => {
    const traffic = createTraffic(createFakeClock(new Date('2026-12-10T01:00:00.000Z')));
    traffic.ended(10);
    expect(traffic.probe().inFlight).toBe(0);
  });
});

describe("Valkey's part of the snapshot (D-493)", () => {
  const client = (memory: string, clients: string) => ({
    info: (section: string) => Promise.resolve(section === 'memory' ? memory : clients),
  });

  it('gives the memory as a share of its limit, and the connections', async () => {
    const probe = valkeyProbe(
      client(
        '# Memory\r\nused_memory:15000000\r\nmaxmemory:25000000\r\n',
        'connected_clients:7\r\n',
      ),
    );
    expect(await probe()).toEqual({ redisMemoryPercent: 60, redisConnections: 7 });
  });

  it('gives no share with no limit, and nothing it cannot read', async () => {
    expect(await valkeyProbe(client('used_memory:10\nmaxmemory:0\n', 'x:1'))()).toEqual({});
    expect(await valkeyProbe(client('', ''))()).toEqual({});
  });
});
