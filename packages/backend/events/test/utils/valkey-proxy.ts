import { createServer, connect, type AddressInfo, type Server, type Socket } from 'node:net';

import { VALKEY_PORT } from './mongo.ts';

/** A way to Valkey that a test can cut, or make silent. */
export interface ValkeyProxy {
  url(): string;
  /** Nothing answers on the port any more, and every open connection ends. */
  cut(): Promise<void>;
  /** The way is there again, on the same port. */
  restore(): Promise<void>;
  /** The connections of now stay open and pass nothing any more; a new one works. */
  silence(): void;
  stop(): Promise<void>;
}

/** A TCP proxy before the tests' Valkey, on a port of its own. */
export async function startValkeyProxy(): Promise<ValkeyProxy> {
  let server: Server;
  let port = 0;
  let sockets: Socket[] = [];
  let silencers: (() => void)[] = [];

  async function listen(): Promise<void> {
    server = createServer((client) => {
      const valkey = connect(VALKEY_PORT, '127.0.0.1');
      let silent = false;
      silencers.push(() => {
        silent = true;
      });
      for (const [from, to] of [
        [client, valkey],
        [valkey, client],
      ] as const) {
        sockets.push(from);
        from.on('error', () => undefined);
        from.on('data', (data) => {
          if (!silent) to.write(data);
        });
        from.on('close', () => to.destroy());
      }
    });
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  }
  async function cut(): Promise<void> {
    const closed = new Promise((resolve) => server.close(resolve));
    for (const socket of sockets) socket.destroy();
    sockets = [];
    silencers = [];
    await closed;
  }

  await listen();
  return {
    url: () => `redis://127.0.0.1:${String(port)}`,
    cut,
    restore: listen,
    silence() {
      for (const silence of silencers) silence();
    },
    stop: cut,
  };
}
