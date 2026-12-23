# AUDIT_CHECKPOINT

State of the Senior QA audit (3 cycles). This branch (`audit/state`) is never merged. The repository is
public: security findings are described neutrally here (id, area, file, severity, status).

- **Audit base:** `0696edb4257e84376b2fa1765212fb95771e19c6` (`origin/prerelease`, 2026-12-23)
- **Current cycle:** 1
- **Last completed step:** set-up of the second session's VM and the whole unit and integration baseline
- **Next step:** cycle 1, step 1: reviewer of half A is running (its report is only on the VM until it is
  finished); then parts A1 to A4 for what it did not read in full, then B1, B2, B3 (see the split below); then
  step 2. If this session is lost before a reviewer is recorded here, run cycle 1, step 1 by parts
- **Usage:** no percentage is readable in either session, so 1 agent at a time and this file after every agent
- **Branches:** `audit/integration` = the audit base, no commit of its own; `audit/state` = this file. Both
  pushed, and pushing them works. No `audit/fix_round_*` branch yet.

## Review and verification split (owner's additional instructions, 2026-12-23)

These change only the split; every other rule of the audit prompt stays.

- One fresh reviewer per part, in every cycle, reading its files in full, starting with the code changed since
  `f6687fff`, and following its code across the borders of the part (contracts, events, API calls):
  - A1: backend/logistics, packages/shared/*
  - A2: backend/gateway, backend/identity, packages/backend/server-kit, crypto, config
  - A3: backend/notify, media, logs, audit, packages/backend/events, mongo, logger, media
  - A4: scripts/*, infra/, render.yaml, .github/, configs/, dependencies
  - B1: frontend/master, admin, super-admin, customer, Vercel configuration
  - B2: packages/frontend/areas, auth-ui, app-shell, authz, api-client
  - B3: packages/frontend/components, data-table, forms, styles, icons, test-utils, and e2e/
- Finding ids use the part: `C1-A1-01`. The parts run one after another; the agent limits stay (usage not
  readable: 1 agent at a time).
- Cycles 2 and 3: tell each reviewer which files the earlier cycles only skimmed or did not reach (see
  "Coverage" below), never the earlier findings.
- Verification: fresh verifiers by part, about 10 to 15 findings each; they try to disprove each finding and
  reproduce every Critical and High one with a test or small experiment where possible.
- Every reviewer and verifier writes to a file as it goes. Save and push this file after every agent.
- Cycle 1 began with one reviewer for the whole of half A (ids `C1-A-..`). Its work counts; parts A1 to A4 then
  cover what it skimmed or did not reach, and B1 to B3 follow.

## Coverage

Filled in after each reviewer.

## VM set-up that worked (nothing of this is in the repository)

1. Node 24.24.0 is at `/opt/node24/bin`. `PATH=/opt/node24/bin:$PATH npm install --global npm@12.2.3`,
   then symlink `node`, `npm` and `npx` from there into `/root/.local/bin` (before Node 22 on the PATH).
2. `git fetch --unshallow origin prerelease release` (the clone is shallow; `f6687fff` is needed).
3. `npm ci --ignore-scripts`, `node scripts/foundation/bin/env-files.ts test`, `npm run build` (33 / 33).
4. `apt-get install -y iproute2`: without `ss`, 5 tests of `scripts/foundation/test/remote-infra.test.ts`
   fail. With it 24 / 24 pass: a gap of the VM, not a bug.
5. Docker: the VM has no CAP_SYS_RESOURCE (nofile limit 20000, `infra/compose.yaml` asks 64000) and no IPv6
   (Garage listens on `[::]`), so mongo and media do not start as they are. Copy `vm/runc-capped` of this
   branch to `/usr/local/bin/runc-capped` (`chmod +x`), then start the daemon with
   `dockerd --add-runtime capped=/usr/local/bin/runc-capped --default-runtime capped`. After that
   `npm run infra:up -- backend mail media` gives 4 healthy containers.
6. Chromium: `cdn.playwright.dev` is blocked (403). Playwright 1.66.0 wants r1259 (160); the VM has r1243
   (159). In `/opt/pw-browsers`: `ln -s chromium_headless_shell-1243 chromium_headless_shell-1259` and
   `ln -s ffmpeg-1011 ffmpeg-1013`. It launches; `test:browser` and E2E were not run yet.
7. gitleaks 8.30.1 downloads from GitHub with the SHA-256 of `ci.yml`.
8. Commits: the VM's identity is not the owner's, so pass `Nageshwar` and the email of the newest non-merge
   commit of `origin/prerelease` through `GIT_AUTHOR_*` and `GIT_COMMITTER_*`; git config unchanged.

## Set-up problems met in the first session (do not repeat them)

| What was seen | Cause | What to do |
| --- | --- | --- |
| `node -v` 22, npm 10; `npm ci` would refuse (devEngines) | Node 22 is first on the VM's PATH | Step 1. An `export PATH` is lost with the next command; the symlinks stay |
| `f6687fff` unknown, few branches | shallow clone of `release` | Step 2 |
| `docker info`: no daemon | dockerd is not started on the VM | Step 5 |
| mongo: `error setting rlimit type 7: operation not permitted`, at the start and again in its health check | nofile hard limit 20000, no CAP_SYS_RESOURCE | The wrapper, from the first start (it covers create and exec) |
| media exits with 139, a Rust panic in `System::run` | Garage listens on `[::]`, the kernel has `ipv6.disable=1` | The wrapper. After a failed first start: `docker volume rm beautinique_media-data` |
| `npx playwright install` fails, `cdn.playwright.dev` 403 | network rules | Step 6. Do not retry the download |
| 5 failures in `remote-infra.test.ts` | `ss` is not installed | Step 4 |
| `telemetry.vercel.com` 403 during the build | network rules, Turborepo's telemetry | Nothing: the build passes |
| `push negotiation failed; proceeding anyway` | first push of the orphan branch | Nothing: the push went through |
| Commits carry an SSH signature of the VM's key | the VM's own git config | Nothing: config unchanged; GitHub may show "Unverified" |

## Findings

None yet.

## Checks run on the base (0696edb4)

| Check                                                                | Result                                                |
| -------------------------------------------------------------------- | ----------------------------------------------------- |
| build, typecheck, lint, format:check, docs:check, apps:budget        | Passed                                                |
| Unit and integration tests, 36 workspaces                            | Passed (28 in the first session, 8 in the second)     |
| npm audit (0 vulnerabilities), secret scan (989 commits, no leak)    | Passed                                                |
| test:browser, E2E                                                    | Running                                               |
| mutation                                                             | Not run on the base (it compares changed lines only)  |

## Questions for the owner

None yet.
