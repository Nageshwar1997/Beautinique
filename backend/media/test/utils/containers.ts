import { Socket } from 'node:net';

// The tests' real MongoDB (docs/OPERATIONS.md §1 rule 6): `npm run infra:up -- backend`. The CI has
// it up. On a laptop with the container down the integration tests are skipped, and say so; in the
// CI one that does not answer is a failure, not a skip.
export const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
export const IN_CI = process.env['CI'] !== undefined;
export const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;

/** Whether something answers on a port of this machine. */
export function reachable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(1_000);
    socket.once('connect', () => {
      done(true);
    });
    socket.once('timeout', () => {
      done(false);
    });
    socket.once('error', () => {
      done(false);
    });
    socket.connect(port, '127.0.0.1');
  });
}

/** Whether a file's integration tests run: always in the CI, on a laptop when its containers are up. */
export async function integrationRuns(file: string, ports: readonly number[]): Promise<boolean> {
  if (IN_CI) return true;
  const up = await Promise.all(ports.map((port) => reachable(port)));
  if (up.includes(false)) {
    console.warn(
      `A container of ${file} does not answer (ports ${ports.join(', ')}): it is skipped.`,
    );
    return false;
  }
  return true;
}

// The local S3 container (`npm run infra:up -- media`) and its own key, the same as in
// infra/compose.yaml and backend/media/.env.example: the container's, never a secret.
export const VALKEY_PORT = Number(process.env['BQ_VALKEY_PORT'] ?? 6379);
export const VALKEY_URL = `redis://127.0.0.1:${String(VALKEY_PORT)}`;

export const S3_PORT = Number(process.env['BQ_MEDIA_PORT'] ?? 3900);
export const LOCAL_S3 = Object.freeze({
  endpoint: `http://127.0.0.1:${String(S3_PORT)}`,
  region: 'garage',
  bucket: 'bq-media-local',
  credentials: Object.freeze({
    keyId: 'GK000000000000000000000001',
    secret: '0000000000000000000000000000000000000000000000000000000000000001',
  }),
});
