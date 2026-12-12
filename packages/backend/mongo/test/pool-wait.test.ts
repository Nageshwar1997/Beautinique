import { ConnectionCheckedOutEvent, MongoClient } from 'mongodb';
import { describe, expect, it } from 'vitest';

import { watchPoolWait } from '../src/pool-wait.ts';

// A checkout as the driver tells it (its class, made without a pool); only its time is read.
const checkedOut = (durationMS: number): ConnectionCheckedOutEvent =>
  Object.assign(Object.create(ConnectionCheckedOutEvent.prototype) as ConnectionCheckedOutEvent, {
    durationMS,
  });

describe('the pool wait of the ops snapshot (docs/ARCHITECTURE.md §8 rule 6, D-494)', () => {
  // A client that never connects: the events are told to it by hand.
  const clientOf = () => new MongoClient('mongodb://127.0.0.1:1/?directConnection=true');

  it('AC-LOGS-4: the longest checkout since the last take, in whole ms, and 0 after the take', () => {
    const client = clientOf();
    const wait = watchPoolWait(client);

    expect(wait.take()).toBe(0);
    client.emit('connectionCheckedOut', checkedOut(12.4));
    client.emit('connectionCheckedOut', checkedOut(310.6));
    client.emit('connectionCheckedOut', checkedOut(7));
    expect(wait.take()).toBe(311);
    expect(wait.take()).toBe(0);

    client.emit('connectionCheckedOut', checkedOut(2.5));
    expect(wait.take()).toBe(3);
  });

  it('AC-LOGS-4: a stopped watch hears no more checkouts, and another watch is not stopped by it', () => {
    const client = clientOf();
    const stopped = watchPoolWait(client);
    const other = watchPoolWait(client);

    stopped.stop();
    client.emit('connectionCheckedOut', checkedOut(40));

    expect(stopped.take()).toBe(0);
    expect(other.take()).toBe(40);
    expect(client.listenerCount('connectionCheckedOut')).toBe(1);
  });
});
