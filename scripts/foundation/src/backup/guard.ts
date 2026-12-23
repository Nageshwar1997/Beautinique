// Where the backup and the restore may run (D-462, D-543): only on the laptop whose own Docker is in
// use. With the secondary's Docker picked, or a DOCKER_HOST of another machine, live's data would be
// restored on that machine, so both commands stop before they read anything.
import { BackupError } from './files.ts';

// Docker's endpoints on this machine: a socket on Linux and macOS, a named pipe on Windows. Anything
// else (ssh://, tcp://, http://) may be another machine, also a tcp:// on 127.0.0.1: a tunnel is one.
const LOCAL_ENDPOINT = /^(?:unix:\/\/\/|npipe:\/\/\/\/\.\/)/;

export const isLocalDocker = (endpoint: string): boolean => LOCAL_ENDPOINT.test(endpoint);

/** Stops when Docker is another machine's, or when it is not known whose it is. */
export function assertLocalDocker(endpoint: string): void {
  if (isLocalDocker(endpoint)) return;
  const what =
    endpoint === ''
      ? 'Docker does not say where it runs'
      : `Docker is set to another machine (${endpoint.split('://')[0] ?? ''}://)`;
  throw new BackupError(
    `${what}: a backup and a restore run on this laptop's own Docker only (D-462). In this terminal set DOCKER_CONTEXT to desktop-linux (or run npm run infra:use -- primary), and take DOCKER_HOST away if it is set.`,
  );
}
