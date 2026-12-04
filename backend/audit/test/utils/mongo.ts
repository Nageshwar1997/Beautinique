import { Socket } from 'node:net';

// The tests' real MongoDB (docs/OPERATIONS.md §1 rule 6): `npm run infra:up -- backend`. The CI has
// it up. On a laptop with no container up the integration tests are skipped, and say so; in the CI
// a MongoDB that does not answer is a failure, not a skip.
export const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
export const IN_CI = process.env['CI'] !== undefined;
export const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;

function mongoReachable(port = MONGO_PORT): Promise<boolean> {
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

/** Whether a file's integration tests run: always in the CI, on a laptop when MongoDB is up. */
export async function integrationRuns(file: string): Promise<boolean> {
  if (IN_CI) return true;
  const up = await mongoReachable();
  if (!up) {
    console.warn(`MongoDB does not answer on port ${String(MONGO_PORT)}: ${file} is skipped.`);
  }
  return up;
}
