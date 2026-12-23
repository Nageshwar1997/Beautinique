import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, test } from 'vitest';

import { DEV_PROJECT } from '../src/infra.ts';
import {
  closeTunnel,
  closeTunnels,
  describeTunnel,
  holdersFromNetstat,
  holdersFromSs,
  processName,
  isListening,
  isRemoteEndpoint,
  openTunnel,
  portHolders,
  portsTakenMessage,
  publishedPorts,
  readTunnel,
  rememberedTunnels,
  SYSTEM_DEPS,
  takenPorts,
  TUNNEL_HOST,
  tunnelArgs,
  type TunnelDeps,
  tunnelLeftOpenNotice,
  tunnelProcesses,
  tunnelStateFile,
  viewTunnel,
} from '../src/remote-infra.ts';

const servers: Server[] = [];
const folders: string[] = [];
const children: ChildProcess[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  for (const child of children.splice(0)) child.kill();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

// netstat on Windows and ss on Linux name the process that holds a port; elsewhere it is not known.
const SEES_HOLDERS = process.platform === 'win32' || process.platform === 'linux';

function stateDir(): string {
  const folder = mkdtempSync(join(tmpdir(), 'bq-tunnel-'));
  folders.push(folder);
  return folder;
}

// `count` distinct ports of 127.0.0.1 that are free now.
async function freePorts(count: number): Promise<number[]> {
  const held = await Promise.all(Array.from({ length: count }, () => listen()));
  await Promise.all(servers.splice(-count).map((server) => new Promise((r) => server.close(r))));
  return held.sort((a, b) => a - b);
}

// A stand-in for `ssh -N -L ...`: a process that listens on every forwarded port, like the tunnel,
// and runs until it is stopped.
const STAND_IN = [
  "const ports = (process.env.PORTS ?? '').split(',').filter(Boolean);",
  "for (const port of ports) require('node:net').createServer().listen(Number(port), '127.0.0.1');",
  'setInterval(() => {}, 1 << 30);',
].join(' ');

function startStandIn(ports: number[]): number | undefined {
  const child = spawn(process.execPath, ['-e', STAND_IN], {
    env: { ...process.env, PORTS: ports.join(',') },
    stdio: 'ignore',
  });
  children.push(child);
  return child.pid;
}

// The system's own answers, except that the stand-ins (node) count as ssh.
const STAND_IN_DEPS: TunnelDeps = {
  ...SYSTEM_DEPS,
  nameOf: (pid) => (children.some((child) => child.pid === pid) ? 'ssh' : SYSTEM_DEPS.nameOf(pid)),
};

// Waits until the stand-in has gone (a stopped tunnel).
async function gone(pid: number): Promise<void> {
  const child = children.find((candidate) => candidate.pid === pid);
  assert.ok(child, `process ${String(pid)} is no stand-in`);
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => child.once('exit', resolve));
}

// A real listener on a free port of 127.0.0.1, like a container's published port.
function listen(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    servers.push(server);
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as { port: number }).port);
    });
  });
}

// Stops the listener of `port`, which `listen` started last, and waits until it is really closed.
async function stopListening(): Promise<void> {
  const server = servers.pop();
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
}

function stateFile(): string {
  const folder = mkdtempSync(join(tmpdir(), 'bq-tunnel-'));
  folders.push(folder);
  return join(folder, 'tunnel.json');
}

// These start real processes (stand-in ssh, netstat or ss): under a full parallel run a start can take
// seconds, so they get 30 s, not the unit default of 5 s.
const PROCESS_TESTS = { timeout: 30_000 };

describe('AC-FOUNDATION-12: the secondary laptop is a remote Docker context', PROCESS_TESTS, () => {
  test('an ssh:// endpoint is remote; the local Docker and an empty endpoint are not', () => {
    assert.equal(isRemoteEndpoint('ssh://bq@bq-infra'), true);
    assert.equal(isRemoteEndpoint('npipe:////./pipe/docker_engine'), false);
    assert.equal(isRemoteEndpoint('unix:///var/run/docker.sock'), false);
    assert.equal(isRemoteEndpoint('tcp://192.168.1.20:2375'), false);
    assert.equal(isRemoteEndpoint(''), false);
  });

  test('every published port of the started profiles is read once, and sorted', () => {
    assert.deepEqual(
      publishedPorts({
        services: {
          mongo: { ports: [{ host_ip: '127.0.0.1', published: '27017', target: 27017 }] },
          valkey: { ports: [{ host_ip: '127.0.0.1', published: '6379', target: 6379 }] },
          again: { ports: [{ host_ip: '127.0.0.1', published: '6379', target: 6379 }] },
          mail: {},
        },
      }),
      [6379, 27017],
    );
    // A wrong example: a port that is not published adds nothing, and nothing is made up.
    assert.deepEqual(publishedPorts({ services: { mail: { ports: [{ target: 25 }] } } }), []);
    assert.deepEqual(publishedPorts({}), []);
  });

  test('the tunnel forwards each port from 127.0.0.1 to the secondary 127.0.0.1, under its own ssh alias', () => {
    const args = tunnelArgs([6379, 27017]);
    assert.deepEqual(args.slice(-5), [
      '-L',
      '127.0.0.1:6379:127.0.0.1:6379',
      '-L',
      '127.0.0.1:27017:127.0.0.1:27017',
      TUNNEL_HOST,
    ]);
    assert.equal(TUNNEL_HOST, 'bq-infra-tunnel');
    // It never asks for a passphrase nobody can see, and fails if a forward cannot be bound.
    assert.ok(args.includes('BatchMode=yes'));
    assert.ok(args.includes('ExitOnForwardFailure=yes'));
    // Small packets are not held back, and an older ssh that does not know the option still starts.
    const ignored = args.indexOf('IgnoreUnknown=ObscureKeystrokeTiming');
    assert.ok(ignored > 0);
    assert.ok(args.indexOf('ObscureKeystrokeTiming=no') > ignored);
    // A wrong example: no forward listens on a network address, and Docker's own alias is not used.
    assert.ok(args.every((arg) => !/^0\.0\.0\.0|^\*:/.test(arg)));
    assert.ok(!args.includes('bq-infra'));
  });

  test("AC-FOUNDATION-12: a down on this laptop's own Docker leaves the secondary's tunnel open and says so", () => {
    const notice = tunnelLeftOpenNotice([4242]) ?? '';
    assert.match(notice, /tunnel to the secondary laptop \(process 4242\) is still open/);
    assert.match(notice, /npm run infra:use -- secondary, then npm run infra:down/);
    // A wrong example: no open tunnel (none remembered, or one that no longer answers) says nothing.
    assert.equal(tunnelLeftOpenNotice([]), undefined);
  });

  test('a port already taken on this laptop is found, and the error says what to do', async () => {
    const port = await listen();
    assert.equal(await isListening(port), true);
    assert.deepEqual(await takenPorts([port]), [port]);

    const message = portsTakenMessage([port], []);
    assert.match(message, new RegExp(`Port ${String(port)} on 127.0.0.1 is already taken`));
    assert.match(message, /Docker on this laptop/);
    assert.match(portsTakenMessage([port], [4242]), /tunnel is still open \(process 4242\)/);
    // A listener that is no tunnel (this test, node) is never called one.
    const file = stateFile();
    assert.deepEqual(tunnelProcesses(await viewTunnel(file, [port])), []);
  });

  test('a free port is not reported as taken (wrong example for the check)', async () => {
    const port = await listen();
    await stopListening();
    assert.deepEqual(await takenPorts([port]), []);
  });

  test('opening a tunnel over a taken port fails before any ssh starts and leaves no state', async () => {
    const port = await listen();
    const file = stateFile();
    await assert.rejects(openTunnel([port], file), /already taken/);
    assert.equal(existsSync(file), false);
  });

  test('closing a tunnel whose ports no longer answer removes the state and kills nothing', async () => {
    const port = await listen();
    await stopListening();
    const file = stateFile();
    // This very process id stands for a reused one: it must survive.
    writeFileSync(file, JSON.stringify({ pid: process.pid, ports: [port] }));
    assert.equal(await closeTunnel(file), false);
    assert.equal(existsSync(file), false);
    assert.equal(await closeTunnel(file), false);
  });

  test('a process id that is no longer ssh is never killed, even while its ports answer (QA-Q-6)', async () => {
    const port = await listen();
    const file = stateFile();
    // This very process stands for a reused id, and the listener for another program on the ports.
    writeFileSync(file, JSON.stringify({ pid: process.pid, ports: [port] }));
    assert.equal(await closeTunnel(file), false);
    assert.equal(existsSync(file), false);
  });

  test('a tunnel whose process name cannot be read is neither killed nor forgotten (code review)', async () => {
    const port = await listen();
    const file = stateFile();
    writeFileSync(file, JSON.stringify({ pid: process.pid, ports: [port] }));
    await assert.rejects(
      closeTunnel(file, { ...SYSTEM_DEPS, nameOf: () => '' }),
      /could not be read/,
    );
    assert.equal(existsSync(file), true);
  });

  test('a remembered process that no longer holds its ports is never killed, while another program holds them', async () => {
    const port = await listen();
    // The stand-in listens nowhere: this test's own listener holds the port.
    const pid = startStandIn([]);
    assert.ok(pid !== undefined);
    const file = stateFile();
    writeFileSync(file, JSON.stringify({ pid, ports: [port] }));
    // Even named ssh, a process the system does not see on the port is a stale record (when it can tell).
    const closed = await closeTunnel(file, STAND_IN_DEPS);
    assert.equal(closed, !SEES_HOLDERS);
    assert.equal(existsSync(file), false);
  });

  test('the name of a running process is read from the system', () => {
    assert.equal(processName(process.pid), 'node');
    assert.equal(processName(2 ** 22 + 12345), '');
  });

  test('closing a live tunnel stops its process and removes the state', async () => {
    const ports = await freePorts(1);
    const file = stateFile();
    // The stand-in is node, not ssh: STAND_IN_DEPS tells closeTunnel it is the tunnel.
    await openTunnel(ports, file, startStandIn);
    const pid = readTunnel(file)?.pid ?? 0;
    assert.equal(await closeTunnel(file, STAND_IN_DEPS), true);
    await gone(pid);
    assert.equal(existsSync(file), false);
  });
});

describe(
  'AC-FOUNDATION-12: each compose project has a tunnel record of its own (2026-12-01)',
  PROCESS_TESTS,
  () => {
    test('the development project keeps tunnel.json, every other project its own file', () => {
      const dir = stateDir();
      assert.equal(tunnelStateFile(DEV_PROJECT, dir), join(dir, 'tunnel.json'));
      assert.equal(
        tunnelStateFile('beautinique-mutation', dir),
        join(dir, 'tunnel-beautinique-mutation.json'),
      );
      assert.equal(tunnelStateFile('bq-infra-test', dir), join(dir, 'tunnel-bq-infra-test.json'));
      // Wrong examples: a name Compose refuses never becomes a path (no folders, no dots, no case).
      for (const bad of ['', '../x', 'a/b', 'Beautinique', '.hidden', '-x']) {
        assert.throws(() => tunnelStateFile(bad, dir), /is not a compose project name/);
      }
    });

    test('every remembered tunnel is listed with its project; other files are not', () => {
      const dir = stateDir();
      writeFileSync(tunnelStateFile(DEV_PROJECT, dir), JSON.stringify({ pid: 11, ports: [6379] }));
      writeFileSync(
        tunnelStateFile('beautinique-mutation', dir),
        JSON.stringify({ pid: 22, ports: [6380] }),
      );
      writeFileSync(join(dir, 'tunnel-broken.json'), '{');
      writeFileSync(join(dir, 'notes.json'), JSON.stringify({ pid: 33, ports: [1] }));
      assert.deepEqual(
        rememberedTunnels(dir).map(({ project, tunnel }) => [project, tunnel.pid]),
        [
          ['beautinique', 11],
          ['beautinique-mutation', 22],
        ],
      );
      assert.deepEqual(rememberedTunnels(join(dir, 'missing')), []);
    });

    test("the mutation run's up and down leave the development tunnel open, remembered and closable", async () => {
      const dir = stateDir();
      const devFile = tunnelStateFile(DEV_PROJECT, dir);
      const mutationFile = tunnelStateFile('beautinique-mutation', dir);
      const free = await freePorts(4);
      const [devPorts, mutationPorts] = [free.slice(0, 2), free.slice(2)];

      // `infra:up -- backend`, then the mutation run's `infra:up -- backend` with its own project.
      await openTunnel(devPorts, devFile, startStandIn);
      const dev = readTunnel(devFile);
      await openTunnel(mutationPorts, mutationFile, startStandIn);
      assert.deepEqual(
        readTunnel(devFile),
        dev,
        'the mutation tunnel replaced the development record',
      );

      // The mutation run's `infra:down` closes its own tunnel only.
      const mutation = readTunnel(mutationFile)?.pid ?? 0;
      assert.deepEqual(await closeTunnels(mutationFile, mutationPorts, STAND_IN_DEPS), {
        remembered: true,
        strays: [],
      });
      await gone(mutation);
      assert.deepEqual(await takenPorts(mutationPorts), []);
      assert.deepEqual(readTunnel(devFile), dev);
      assert.deepEqual(await takenPorts(devPorts), devPorts);

      // `infra:status` still sees the development tunnel, and its `infra:down` closes it.
      const view = await viewTunnel(devFile, devPorts, STAND_IN_DEPS);
      assert.deepEqual(view, { tunnel: dev, open: true, strays: [], others: [] });
      assert.match(
        describeTunnel(view),
        new RegExp(`^open on 127\\.0\\.0\\.1 ports ${devPorts.join(', ')}`),
      );
      assert.deepEqual(await closeTunnels(devFile, devPorts, STAND_IN_DEPS), {
        remembered: true,
        strays: [],
      });
      await gone(dev?.pid ?? 0);
      assert.deepEqual(await takenPorts(devPorts), []);
      assert.equal(existsSync(devFile), false);
    });

    test.skipIf(!SEES_HOLDERS)(
      'a tunnel that another project remembers is never a stray, though both publish its ports (2026-12-22)',
      async () => {
        const dir = stateDir();
        const devFile = tunnelStateFile(DEV_PROJECT, dir);
        const mutationFile = tunnelStateFile('beautinique-mutation', dir);
        const free = await freePorts(5);
        // Mail and media: the mutation project publishes them on the development ports, never started.
        const [shared, devOwn, mutationOwn] = [free.slice(0, 2), free.slice(2, 4), free.slice(4)];
        await openTunnel([...shared, ...devOwn], devFile, startStandIn);
        const dev = readTunnel(devFile);
        await openTunnel(mutationOwn, mutationFile, startStandIn);
        const mutation = readTunnel(mutationFile);

        const published = [...shared, ...mutationOwn];
        const view = await viewTunnel(mutationFile, published, STAND_IN_DEPS);
        assert.deepEqual(view, {
          tunnel: mutation,
          open: true,
          strays: [],
          others: [{ project: DEV_PROJECT, file: devFile, tunnel: dev }],
        });
        assert.deepEqual(tunnelProcesses(view), [mutation?.pid]);

        // Its `infra:down` closes its own tunnel only.
        assert.deepEqual(await closeTunnels(mutationFile, published, STAND_IN_DEPS), {
          remembered: true,
          strays: [],
        });
        await gone(mutation?.pid ?? 0);
        assert.deepEqual(readTunnel(devFile), dev);
        assert.deepEqual(await takenPorts([...shared, ...devOwn]), [...shared, ...devOwn]);

        // An `infra:up` that needs a shared port names the project whose tunnel holds it.
        const blocked = await viewTunnel(mutationFile, shared, STAND_IN_DEPS);
        assert.match(
          portsTakenMessage(shared, tunnelProcesses(blocked), blocked.others),
          new RegExp(
            `The SSH tunnel of the compose project beautinique \\(process ${String(dev?.pid)}\\) holds it`,
          ),
        );
      },
    );

    test.skipIf(!SEES_HOLDERS)(
      "a true stray is still closed beside another project's tunnel, and so is one whose process id an old record names for other ports (wrong examples)",
      async () => {
        const dir = stateDir();
        const devFile = tunnelStateFile(DEV_PROJECT, dir);
        const mutationFile = tunnelStateFile('beautinique-mutation', dir);
        const [devPort = 0, lostPort = 0, reusedPort = 0] = await freePorts(3);
        await openTunnel([devPort], devFile, startStandIn);
        await openTunnel([lostPort], mutationFile, startStandIn);
        const lost = readTunnel(mutationFile)?.pid ?? 0;
        await openTunnel([reusedPort], mutationFile, startStandIn);
        const reused = readTunnel(mutationFile)?.pid ?? 0;
        rmSync(mutationFile);
        // An old record of a third project: the same process id, for a port that is not held here.
        writeFileSync(
          tunnelStateFile('bq-infra-test', dir),
          JSON.stringify({ pid: reused, ports: [1] }),
        );

        const closed = await closeTunnels(
          mutationFile,
          [devPort, lostPort, reusedPort],
          STAND_IN_DEPS,
        );
        assert.equal(closed.remembered, false);
        assert.deepEqual(
          closed.strays.sort((a, b) => (a.ports[0] ?? 0) - (b.ports[0] ?? 0)),
          [
            { pid: lost, ports: [lostPort] },
            { pid: reused, ports: [reusedPort] },
          ].sort((a, b) => (a.ports[0] ?? 0) - (b.ports[0] ?? 0)),
        );
        await Promise.all([gone(lost), gone(reused)]);
        assert.deepEqual(await takenPorts([devPort, lostPort, reusedPort]), [devPort]);
      },
    );

    test.skipIf(!SEES_HOLDERS)(
      'a tunnel whose record was lost is still seen by status and up, and closed by down',
      async () => {
        const dir = stateDir();
        const file = tunnelStateFile(DEV_PROJECT, dir);
        const ports = await freePorts(2);
        await openTunnel(ports, file, startStandIn);
        const pid = readTunnel(file)?.pid ?? 0;
        // What the one shared record did on 2026-12-01: another project's down removed it.
        rmSync(file);

        const view = await viewTunnel(file, ports, STAND_IN_DEPS);
        assert.deepEqual(view, {
          tunnel: undefined,
          open: false,
          strays: [{ pid, ports }],
          others: [],
        });
        assert.match(
          describeTunnel(view),
          new RegExp(
            `^ssh process ${String(pid)} listens on 127\\.0\\.0\\.1 ports ${ports.join(', ')} with no record`,
          ),
        );
        assert.match(
          portsTakenMessage(ports, tunnelProcesses(view)),
          new RegExp(`An SSH tunnel is still open \\(process ${String(pid)}\\)`),
        );
        assert.deepEqual(await closeTunnels(file, ports, STAND_IN_DEPS), {
          remembered: false,
          strays: [{ pid, ports }],
        });
        await gone(pid);
        assert.deepEqual(await takenPorts(ports), []);
      },
    );

    test.skipIf(!SEES_HOLDERS)(
      'a listener with no record that is not ssh is never a tunnel and never stopped (wrong example)',
      async () => {
        const port = await listen();
        const file = tunnelStateFile(DEV_PROJECT, stateDir());
        // This test's own listener is node: Docker Desktop on the primary holds the ports the same way.
        assert.deepEqual(await viewTunnel(file, [port], STAND_IN_DEPS), {
          tunnel: undefined,
          open: false,
          strays: [],
          others: [],
        });
        assert.deepEqual(await closeTunnels(file, [port], STAND_IN_DEPS), {
          remembered: false,
          strays: [],
        });
        assert.equal(await isListening(port), true);
      },
    );
  },
);

describe('the system names the process that holds a port', () => {
  test.skipIf(!SEES_HOLDERS)(
    'the listener of a port of this process is found, and only it',
    async () => {
      const port = await listen();
      const free = (await freePorts(1))[0] ?? 0;
      assert.deepEqual(portHolders([port, free]), [{ port, pid: process.pid }]);
      assert.deepEqual(portHolders([]), []);
    },
  );

  test('another system cannot tell, so nothing is ever taken for a stray there', () => {
    assert.equal(portHolders([27017], 'darwin'), undefined);
  });

  test('netstat (Windows): listening sockets of 127.0.0.1 and every address, in any language', () => {
    const output = [
      '',
      'Active Connections',
      '',
      '  Proto  Local Address          Foreign Address        State           PID',
      '  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1180',
      '  TCP    127.0.0.1:6379         0.0.0.0:0              LISTENING       5120',
      '  TCP    127.0.0.1:27017        0.0.0.0:0              ABHÖREN         5120',
      '  TCP    0.0.0.0:27018          0.0.0.0:0              LISTENING       7000',
      '  TCP    127.0.0.1:27017        127.0.0.1:50311        ESTABLISHED     5120',
      '  TCP    127.0.0.1:50311        127.0.0.1:27017        ESTABLISHED     9000',
      '  TCP    192.168.1.5:6380       0.0.0.0:0              LISTENING       8000',
      '  UDP    127.0.0.1:6380         *:*                                    8001',
    ].join('\r\n');
    assert.deepEqual(holdersFromNetstat(output, [6379, 6380, 27017, 27018]), [
      { port: 6379, pid: 5120 },
      { port: 27017, pid: 5120 },
      { port: 27018, pid: 7000 },
    ]);
    // Wrong examples: connections, another address and UDP are no listeners; nothing is made up.
    assert.deepEqual(holdersFromNetstat(output, [50311, 6380]), []);
    assert.deepEqual(holdersFromNetstat('', [6379]), []);
  });

  test('ss (Linux): listening sockets of 127.0.0.1 and every address, each process of a shared one', () => {
    const output = [
      'LISTEN 0      128        127.0.0.1:6379       0.0.0.0:*    users:(("ssh",pid=5120,fd=4))',
      'LISTEN 0      128        127.0.0.1:27017      0.0.0.0:*    users:(("ssh",pid=5120,fd=5))',
      'LISTEN 0      511          0.0.0.0:27018      0.0.0.0:*    users:(("node",pid=7000,fd=20),("node",pid=7001,fd=20))',
      'LISTEN 0      4096   127.0.0.53%lo:53         0.0.0.0:*    users:(("systemd-resolve",pid=600,fd=14))',
      'LISTEN 0      511             [::1]:6380         [::]:*    users:(("node",pid=8000,fd=21))',
      'LISTEN 0      4096       127.0.0.1:6390       0.0.0.0:*',
    ].join('\n');
    assert.deepEqual(holdersFromSs(output, [6379, 6380, 6390, 27017, 27018, 53]), [
      { port: 6379, pid: 5120 },
      { port: 27017, pid: 5120 },
      { port: 27018, pid: 7000 },
      { port: 27018, pid: 7001 },
    ]);
    // Wrong examples: IPv6 only, another user's socket (no process shown) and other ports add nothing.
    assert.deepEqual(holdersFromSs(output, [9999]), []);
    assert.deepEqual(holdersFromSs('', [6379]), []);
  });
});
