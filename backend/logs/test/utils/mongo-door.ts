import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

import { MONGO_PORT } from './mongo.ts';

/** A way to the tests' MongoDB that lets no one through until it is opened. */
export interface MongoDoor {
  uri: string;
  open(): void;
  stop(): Promise<void>;
}

export async function closedMongoDoor(): Promise<MongoDoor> {
  let isOpen = false;
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    client.on('error', () => undefined);
    if (!isOpen) {
      client.destroy();
      return;
    }
    const mongo = connect(MONGO_PORT, '127.0.0.1');
    mongo.on('error', () => undefined);
    for (const [from, to] of [
      [client, mongo],
      [mongo, client],
    ] as const) {
      sockets.add(from);
      from.pipe(to);
      from.on('close', () => {
        sockets.delete(from);
        to.destroy();
      });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    uri: `mongodb://127.0.0.1:${String(port)}/?directConnection=true`,
    open: () => {
      isOpen = true;
    },
    stop: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
