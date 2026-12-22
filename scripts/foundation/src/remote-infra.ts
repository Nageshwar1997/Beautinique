// The containers on the secondary laptop (docs/OPERATIONS.md §1 rules 11 to 14). The primary drives
// the secondary's Docker through a Docker context over SSH. The ports stay on the secondary's
// 127.0.0.1 and reach the primary's 127.0.0.1 through an SSH tunnel per compose project, opened under
// its own ssh host alias, so Docker's own ssh connections never try to bind a port.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { DEV_PROJECT, type ComposeConfig } from './infra.ts';
import { sshCommand, sshEnv } from './ssh.ts';

// The Docker context of the secondary laptop and the two ssh host aliases (~/.ssh/config).
export const INFRA_CONTEXT = 'bq-infra';
export const TUNNEL_HOST = 'bq-infra-tunnel';

// Where open tunnels are remembered: outside the repository, in the user's own folder.
export const TUNNEL_STATE_DIR = join(homedir(), '.bq-infra');

// How long `infra:up` waits for the tunnel's ports to open.
const TUNNEL_WAIT_MS = 15_000;

// A compose project name as Compose accepts it, and the state file it names.
const PROJECT_NAME = /^[a-z0-9][a-z0-9_-]*$/;
const STATE_FILE_NAME = /^tunnel(?:-([a-z0-9][a-z0-9_-]*))?\.json$/;

export interface TunnelState {
  pid: number;
  ports: number[];
}

/** A process that listens on one of the ports, as the system reports it. */
export interface PortHolder {
  port: number;
  pid: number;
}

/** What the tunnel code asks the system; the tests hand in stand-ins. */
export interface TunnelDeps {
  /** The program name of a process, lower case and without .exe; empty when it cannot be read. */
  nameOf: (pid: number) => string;
  /** Who listens on the ports; undefined when the system cannot tell. */
  holdersOf: (ports: number[]) => PortHolder[] | undefined;
}

/** A tunnel as its compose project's own state file remembers it. */
export interface RememberedTunnel {
  project: string;
  file: string;
  tunnel: TunnelState;
}

/** What really holds a compose project's tunnel ports now. */
export interface TunnelView {
  /** The project's remembered tunnel. */
  tunnel: TunnelState | undefined;
  /** Whether that tunnel still holds its ports (when the system cannot tell: whether they answer). */
  open: boolean;
  /** ssh processes that listen on the project's ports with no record, such as one whose record was lost. */
  strays: TunnelState[];
  /** Tunnels that other projects remember and that hold ports this project publishes too: theirs to close. */
  others: RememberedTunnel[];
}

// One file per compose project, so the tunnel of a test or mutation project (ports of its own) never
// replaces the record of the development one (docs/LESSONS.md §2, 2026-12-01). The development project
// keeps tunnel.json, the one file every project shared before, so a tunnel opened then is still found.
export function tunnelStateFile(project: string, dir: string = TUNNEL_STATE_DIR): string {
  if (!PROJECT_NAME.test(project)) {
    throw new Error(`"${project}" is not a compose project name (a-z, 0-9, - and _).`);
  }
  return join(dir, project === DEV_PROJECT ? 'tunnel.json' : `tunnel-${project}.json`);
}

// A Docker context whose endpoint starts with ssh:// is a machine other than this one.
export function isRemoteEndpoint(endpoint: string): boolean {
  return endpoint.startsWith('ssh://');
}

// The Docker endpoint of the current context: DOCKER_HOST wins, as it does for Docker itself.
export function dockerEndpoint(env: NodeJS.ProcessEnv = process.env): string {
  if (env.DOCKER_HOST) return env.DOCKER_HOST;
  const result = spawnSync(
    'docker',
    ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
    {
      encoding: 'utf8',
      env: sshEnv(env),
    },
  );
  return result.status === 0 ? result.stdout.trim() : '';
}

// Every port the started containers publish, once each, from `docker compose config`.
export function publishedPorts(config: ComposeConfig): number[] {
  const ports = Object.values(config.services ?? {}).flatMap((service) =>
    (service.ports ?? []).map((port) => Number(port.published)),
  );
  return [...new Set(ports.filter((port) => Number.isInteger(port) && port > 0))].sort(
    (a, b) => a - b,
  );
}

// The ssh arguments of the tunnel: one forward per published port, 127.0.0.1 on both sides. BatchMode
// makes ssh fail at once instead of asking for a passphrase nobody can see; the key comes from the ssh agent.
// ObscureKeystrokeTiming hides typing by holding small packets back, which made every short Valkey command
// take 33 ms instead of 2. Nobody types in this tunnel, so it is off here only. An ssh older than 9.5 does
// not know the option: IgnoreUnknown has to come before it.
export function tunnelArgs(ports: number[], host: string = TUNNEL_HOST): string[] {
  return [
    '-N',
    '-o',
    'BatchMode=yes',
    '-o',
    'ExitOnForwardFailure=yes',
    '-o',
    'ServerAliveInterval=30',
    '-o',
    'IgnoreUnknown=ObscureKeystrokeTiming',
    '-o',
    'ObscureKeystrokeTiming=no',
    ...ports.flatMap((port) => ['-L', `127.0.0.1:${String(port)}:127.0.0.1:${String(port)}`]),
    host,
  ];
}

// Whether something already answers on the primary's 127.0.0.1:port.
export function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

export async function takenPorts(ports: number[]): Promise<number[]> {
  const states = await Promise.all(
    ports.map(async (port) => [port, await isListening(port)] as const),
  );
  return states.filter(([, listening]) => listening).map(([port]) => port);
}

export function readTunnel(stateFile: string): TunnelState | undefined {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8')) as TunnelState;
  } catch {
    return undefined;
  }
}

// Every tunnel remembered in `dir`, of every compose project, sorted by project.
export function rememberedTunnels(dir: string = TUNNEL_STATE_DIR): RememberedTunnel[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .flatMap((name) => {
      const match = STATE_FILE_NAME.exec(name);
      const file = join(dir, name);
      const tunnel = match ? readTunnel(file) : undefined;
      return tunnel ? [{ project: match?.[1] ?? DEV_PROJECT, file, tunnel }] : [];
    })
    .sort((a, b) => a.project.localeCompare(b.project));
}

// "127.0.0.1:27017" → its port, when 127.0.0.1 reaches the address (it or every address); else undefined.
function loopbackPort(address: string, hosts: ReadonlySet<string>): number | undefined {
  const colon = address.lastIndexOf(':');
  const port = Number(address.slice(colon + 1));
  return colon > 0 && hosts.has(address.slice(0, colon)) && Number.isInteger(port) && port > 0
    ? port
    : undefined;
}

const NETSTAT_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', '0.0.0.0']);
const SS_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', '0.0.0.0', '*']);

// The listeners of `ports` in `netstat -ano -p TCP` (Windows): "TCP 127.0.0.1:27017 0.0.0.0:0
// LISTENING 1234". A listening socket is the one whose foreign address is 0.0.0.0:0, so the state's
// word, which Windows writes in its own language, is never read.
export function holdersFromNetstat(output: string, ports: number[]): PortHolder[] {
  const wanted = new Set(ports);
  return output.split(/\r?\n/).flatMap((line) => {
    const fields = line.trim().split(/\s+/);
    if (fields[0] !== 'TCP' || fields[2] !== '0.0.0.0:0') return [];
    const port = loopbackPort(fields[1] ?? '', NETSTAT_HOSTS);
    const pid = Number(fields.at(-1));
    return port !== undefined && wanted.has(port) && Number.isInteger(pid) && pid > 0
      ? [{ port, pid }]
      : [];
  });
}

// The listeners of `ports` in `ss -Hltnp` (Linux): "LISTEN 0 128 127.0.0.1:27017 0.0.0.0:*
// users:(("ssh",pid=1234,fd=4))". The local address is the first field with a port (the queues have
// no colon, the peer's port is *); a socket several processes share lists each of them.
export function holdersFromSs(output: string, ports: number[]): PortHolder[] {
  const wanted = new Set(ports);
  return output.split(/\r?\n/).flatMap((line) => {
    const fields = line.trim().split(/\s+/);
    const users = fields.findIndex((field) => field.startsWith('users:'));
    if (users < 0) return [];
    const port = fields
      .slice(0, users)
      .map((field) => loopbackPort(field, SS_HOSTS))
      .find((found) => found !== undefined);
    if (port === undefined || !wanted.has(port)) return [];
    const owners = fields.slice(users).join(' ');
    return [...owners.matchAll(/pid=(\d+)/g)].map((match) => ({ port, pid: Number(match[1]) }));
  });
}

// Who listens on each of `ports`, from the system's own tool: netstat on Windows, ss on Linux.
// Undefined on any other system, or when the tool does not run.
export function portHolders(
  ports: number[],
  platform: NodeJS.Platform = process.platform,
): PortHolder[] | undefined {
  if (ports.length === 0) return [];
  if (platform === 'win32') {
    const result = spawnSync('netstat', ['-ano', '-p', 'TCP'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    return result.status === 0 ? holdersFromNetstat(result.stdout, ports) : undefined;
  }
  if (platform === 'linux') {
    const result = spawnSync('ss', ['-Hltnp'], { encoding: 'utf8' });
    return result.status === 0 ? holdersFromSs(result.stdout, ports) : undefined;
  }
  return undefined;
}

// The program name of a running process, lower case and without .exe; empty when there is none.
export function processName(pid: number): string {
  // Linux: the executable itself, since `ps -o comm=` shows the main thread's name, which a program
  // may change (Node calls it MainThread). A process of another user or none at all reads as ''.
  if (process.platform === 'linux') {
    try {
      return basename(readlinkSync(`/proc/${String(pid)}/exe`))
        .replace(/ \(deleted\)$/, '')
        .toLowerCase();
    } catch {
      return '';
    }
  }
  const result =
    process.platform === 'win32'
      ? spawnSync('tasklist', ['/FI', `PID eq ${String(pid)}`, '/FO', 'CSV', '/NH'], {
          encoding: 'utf8',
          windowsHide: true,
        })
      : spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
  if (result.status !== 0) return '';
  const first = result.stdout.trim().split(/\r?\n/)[0] ?? '';
  // tasklist: "ssh.exe","1234",...; with no such process it prints an INFO line, not a quoted name.
  const name = process.platform === 'win32' ? (/^"([^"]+)"/.exec(first)?.[1] ?? '') : first;
  return (
    name
      .toLowerCase()
      .replace(/\.exe$/, '')
      .split(/[\\/]/)
      .at(-1) ?? ''
  );
}

export const SYSTEM_DEPS: TunnelDeps = { nameOf: processName, holdersOf: portHolders };

// The ports of `ports` that answer, and who holds them, but only when the system names a holder for
// every one: a listener it cannot see (another user's, or output it did not expect) gives undefined,
// and the callers go by the answering ports alone, so a live tunnel is never taken for a dead one.
async function holdersOfAnswering(
  ports: number[],
  deps: TunnelDeps,
): Promise<{ taken: number[]; holders: PortHolder[] | undefined }> {
  const taken = await takenPorts(ports);
  if (taken.length === 0) return { taken, holders: [] };
  const holders = deps.holdersOf(taken);
  const held = new Set(holders?.map((holder) => holder.port));
  return { taken, holders: taken.every((port) => held.has(port)) ? holders : undefined };
}

// The project's remembered tunnel and every ssh that listens on its ports without a record. `ports`
// are the project's published ports (the remembered ones are added), so `infra:status`, `infra:up`
// and `infra:down` see the tunnel that really listens, even one whose record was lost. Two projects
// may publish the same port (a mutation run moves only the ports it starts), so a tunnel that another
// project's file beside this one remembers for a port it holds here is that project's, never a stray.
export async function viewTunnel(
  stateFile: string,
  ports: number[],
  deps: TunnelDeps = SYSTEM_DEPS,
): Promise<TunnelView> {
  const tunnel = readTunnel(stateFile);
  const all = [...new Set([...ports, ...(tunnel?.ports ?? [])])];
  const { taken, holders } = await holdersOfAnswering(all, deps);
  const open =
    tunnel !== undefined &&
    (holders
      ? holders.some((holder) => holder.pid === tunnel.pid)
      : tunnel.ports.some((port) => taken.includes(port)));
  const byPid = new Map<number, Set<number>>();
  for (const { port, pid } of holders ?? []) {
    if (pid === tunnel?.pid) continue;
    byPid.set(pid, (byPid.get(pid) ?? new Set()).add(port));
  }
  const others = rememberedTunnels(dirname(stateFile)).filter(
    (other) =>
      basename(other.file) !== basename(stateFile) &&
      other.tunnel.ports.some((port) => byPid.get(other.tunnel.pid)?.has(port)),
  );
  const theirs = new Set(others.map((other) => other.tunnel.pid));
  const strays = [...byPid]
    .filter(([pid]) => !theirs.has(pid) && deps.nameOf(pid) === 'ssh')
    .map(([pid, held]) => ({ pid, ports: [...held].sort((a, b) => a - b) }));
  return { tunnel, open, strays, others };
}

// The tunnel processes a view found: the remembered one while it is open, and every stray.
export function tunnelProcesses(view: TunnelView): number[] {
  const remembered = view.open && view.tunnel ? [view.tunnel.pid] : [];
  return [...remembered, ...view.strays.map((stray) => stray.pid)];
}

// `infra:status`'s words for a view.
export function describeTunnel(view: TunnelView): string {
  const parts: string[] = [];
  if (view.tunnel) {
    parts.push(
      view.open
        ? `open on 127.0.0.1 ports ${view.tunnel.ports.join(', ')} (process ${String(view.tunnel.pid)})`
        : 'remembered but not answering (npm run infra:down clears it)',
    );
  }
  for (const stray of view.strays) {
    parts.push(
      `ssh process ${String(stray.pid)} listens on 127.0.0.1 ports ${stray.ports.join(', ')} with no record (npm run infra:down on the secondary closes it)`,
    );
  }
  return parts.length > 0 ? parts.join('; ') : 'not open';
}

// The error when a port is already taken: a tunnel (remembered or not), another project's tunnel, which
// this project's `infra:down` leaves open, or Docker running on this laptop.
export function portsTakenMessage(
  taken: number[],
  tunnels: number[],
  others: RememberedTunnel[] = [],
): string {
  const list = taken.join(', ');
  const [other] = others;
  const cause =
    tunnels.length > 0
      ? `An SSH tunnel is still open (process ${tunnels.join(', ')}): run npm run infra:down first.`
      : other
        ? `The SSH tunnel of the compose project ${other.project} (process ${String(other.tunnel.pid)}) holds it: stop that project's containers first (npm run infra:down with its COMPOSE_PROJECT_NAME), or give this project ports of its own (the BQ_*_PORT variables of infra/compose.yaml).`
        : 'Docker on this laptop may be running its own containers: stop them (npm run infra:down on the local context) and try again.';
  return `Port ${list} on 127.0.0.1 is already taken, so the secondary's containers cannot be reached there. ${cause}`;
}

// The tunnel belongs to the secondary's containers, so only `down` on the secondary closes it. A `down`
// on this laptop's own Docker leaves it open and says so, because the secondary's containers keep running.
export function tunnelLeftOpenNotice(tunnels: number[]): string | undefined {
  if (tunnels.length === 0) return undefined;
  return `An SSH tunnel to the secondary laptop (process ${tunnels.join(', ')}) is still open, and its containers keep running: run npm run infra:use -- secondary, then npm run infra:down.`;
}

async function waitForPorts(ports: number[], timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await takenPorts(ports)).length === ports.length) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

// Starts ssh with the forwards of `ports` in the background: its process id.
function startSsh(ports: number[]): number | undefined {
  const child = spawn(sshCommand(), tunnelArgs(ports), {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: sshEnv(),
  });
  child.unref();
  return child.pid;
}

// Opens the one tunnel of a compose project for `ports`, remembers its process id in the project's
// own state file, and returns once every port answers. `start` is ssh; the tests hand in a stand-in.
export async function openTunnel(
  ports: number[],
  stateFile: string,
  start: (ports: number[]) => number | undefined = startSsh,
): Promise<void> {
  if (ports.length === 0) return;
  const taken = await takenPorts(ports);
  if (taken.length > 0) {
    const view = await viewTunnel(stateFile, taken);
    throw new Error(portsTakenMessage(taken, tunnelProcesses(view), view.others));
  }

  const pid = start(ports);
  if (pid === undefined) throw new Error('ssh did not start: is OpenSSH installed?');
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify({ pid, ports } satisfies TunnelState));

  if (!(await waitForPorts(ports, TUNNEL_WAIT_MS))) {
    // The tunnel not opening is the news; a problem closing what did open comes second.
    let closing = '';
    try {
      await closeTunnel(stateFile);
    } catch (error) {
      closing = `\n${(error as Error).message}`;
    }
    throw new Error(
      `The SSH tunnel (${TUNNEL_HOST}) did not open its ports. Check that ${TUNNEL_HOST} is in ~/.ssh/config, the secondary is on and the ssh agent holds the key.${closing}`,
    );
  }
}

// Closes the tunnel the state file remembers. The process is only killed while it still holds its
// ports (when the system cannot tell who holds them: while they answer) and it is still ssh, so a
// process id that was reused (after a reboot, or after ssh exited when the network went) is never
// touched, even when another program now holds those ports. When its name cannot be read at all,
// nothing is killed and the state stays, so a live tunnel is never forgotten: the error says how to
// check it. True if a tunnel was closed.
export async function closeTunnel(
  stateFile: string,
  deps: TunnelDeps = SYSTEM_DEPS,
): Promise<boolean> {
  const tunnel = readTunnel(stateFile);
  if (!tunnel) return false;
  const { taken, holders } = await holdersOfAnswering(tunnel.ports, deps);
  const answering = holders
    ? holders.some((holder) => holder.pid === tunnel.pid)
    : taken.length > 0;
  const name = answering ? deps.nameOf(tunnel.pid) : '';
  if (answering && name === '') {
    const pid = String(tunnel.pid);
    throw new Error(
      `The SSH tunnel's ports still answer, but the name of process ${pid} could not be read, so it is left running and still remembered in ${stateFile}. Check it (tasklist /FI "PID eq ${pid}"); if it is ssh, stop it (Stop-Process -Id ${pid}) and run npm run infra:down again.`,
    );
  }
  const alive = answering && name === 'ssh';
  if (alive) {
    try {
      process.kill(tunnel.pid);
    } catch {
      // Already gone.
    }
  }
  rmSync(stateFile, { force: true });
  return alive;
}

// `infra:down` on the secondary: the project's remembered tunnel, then every ssh that still listens
// on the project's ports with no record (one whose record an older version lost). A stray is only
// stopped while the system names it as the holder of one of those ports and it is ssh (viewTunnel), and
// never when another project remembers it: a mutation run's `down` closed the development tunnel, which
// holds the mail and media ports the mutation project publishes too (docs/LESSONS.md §2, 2026-12-22).
export async function closeTunnels(
  stateFile: string,
  ports: number[],
  deps: TunnelDeps = SYSTEM_DEPS,
): Promise<{ remembered: boolean; strays: TunnelState[] }> {
  const before = readTunnel(stateFile);
  const remembered = await closeTunnel(stateFile, deps);
  const { strays } = await viewTunnel(stateFile, [...ports, ...(before?.ports ?? [])], deps);
  // The remembered process was closeTunnel's to judge; it may still be listed while it exits.
  const closed = strays.filter((stray) => stray.pid !== before?.pid);
  for (const stray of closed) {
    try {
      process.kill(stray.pid);
    } catch {
      // Already gone.
    }
  }
  return { remembered, strays: closed };
}
