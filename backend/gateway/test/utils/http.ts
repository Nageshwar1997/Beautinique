import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Express } from 'express';

/** The app on a free port of this machine; gives its base URL and the server. */
export async function serve(app: Express): Promise<{ base: string; server: Server }> {
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, '127.0.0.1', () => {
      resolve(started);
    });
  });
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${String(port)}`, server };
}

export function close(server: Server | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (server?.listening !== true) {
      resolve();
      return;
    }
    server.closeAllConnections();
    server.close(() => {
      resolve();
    });
  });
}

/** A logger that keeps what it was given. */
export function memoryLogger() {
  const errors: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  const infos: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  const warnings: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  return {
    errors,
    infos,
    warnings,
    warn(fields: Readonly<Record<string, unknown>>, message: string) {
      warnings.push({ fields, message });
    },
    error(fields: Readonly<Record<string, unknown>>, message: string) {
      errors.push({ fields, message });
    },
    info(fields: Readonly<Record<string, unknown>>, message: string) {
      infos.push({ fields, message });
    },
  };
}
