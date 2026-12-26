import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/**
 * A way to Valkey that can go silent (RT-47): the connections there are stay open, new ones are
 * taken too, and nothing goes through any more, as when a network drops packets or Valkey stalls.
 */
export interface ValkeyDoor {
  readonly url: string;
  /** `true`: nothing goes through from now on. `false`: new connections work; the old stay dead. */
  silence(on: boolean): void;
  /** How many connections to the door are open now. */
  open(): number;
  close(): Promise<void>;
}

export async function openValkeyDoor(port: number): Promise<ValkeyDoor> {
  let silent = false;
  const clients = new Set<Socket>();
  const sockets = new Set<Socket>();
  const door = createServer((client) => {
    const valkey = connect(port, '127.0.0.1');
    // A connection that has met the silence stays dead.
    let dead = false;
    clients.add(client);
    sockets.add(client).add(valkey);
    const pass = (to: Socket) => (data: Buffer) => {
      dead ||= silent;
      if (!dead) to.write(data);
    };
    client.on('data', pass(valkey));
    valkey.on('data', pass(client));
    client.on('error', () => undefined);
    valkey.on('error', () => undefined);
    client.on('close', () => {
      clients.delete(client);
      valkey.destroy();
    });
    // Valkey ends a connection after `quit`; a dead one does not hear of it.
    valkey.on('close', () => {
      if (!dead) client.end();
    });
  });
  await new Promise<void>((resolve) => door.listen(0, '127.0.0.1', resolve));
  return {
    url: `redis://127.0.0.1:${String((door.address() as AddressInfo).port)}`,
    silence(on) {
      silent = on;
    },
    open: () => clients.size,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => door.close(resolve));
    },
  };
}
