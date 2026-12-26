# AUDIT_CHECKPOINT

State of the Senior QA audit (3 cycles). This branch (`audit/state`) is never merged. The repository is
public: security findings are described neutrally here (id, area, file, severity, status).

- **Audit base:** `0696edb4257e84376b2fa1765212fb95771e19c6` (`origin/prerelease`, 2026-12-23)
- **State:** finished on 2026-12-26: all three cycles and the final verification; the final report is in the chat. Nothing is running
- **Last completed step:** cycle 1 whole: 101 distinct findings (0 Critical, 2 High, 40 Medium, 59 Low), 100 fixed, 1 open
  (C1-O-07), no false positive; `audit/fix_round_1` (`933299b0`) merged into `audit/integration` as `efd70178`. All checks
  passed at `933299b0` (docs) / `07f5527a` (code): build, typecheck, lint, format:check, docs:check, apps:budget, the tests
  of all 36 workspaces, test:browser 100 of 100, mutation of the changed lines, npm audit, the secret scan, E2E customer 7,
  master 20 (5 skipped), admin 15 (11 skipped), super-admin 16 (10 skipped)
- **Cycle 2 whole:** 45 distinct findings, 1 false positive, 44 stand (0 Critical, 0 High, 7 Medium, 37 Low), all 44 fixed, and C1-O-07 of
  cycle 1; `audit/fix_round_2` (`7dffaaf8`, 49 commits) merged into `audit/integration` as `bd419eed`. Checks passed at `7dffaaf8`: build,
  typecheck, lint, format:check, docs:check, apps:budget, 4643 tests of all 36 workspaces (1 skipped), npm audit, the secret scan, E2E customer 8,
  admin 15 (11 skipped), super-admin 16 (10 skipped), master 20 (5 skipped); at `3eeee857` (only three test files differ): test:browser 105 of 105 and
  the mutation of the changed lines. One test failed once at `3eeee857` (it looked for a form before the step before it had left): the test was wrong, fixed in `7dffaaf8`
- **Running now:** cycle 3, step 1: the reviewers on `bd419eed` (rules `prompts/review-common-3.md`, `parts.md`, `coverage-3.md`), reports in
  `c3/<part>/report.md` of the VM's scratchpad. One at a time while no usage value is known. Done: A1 (1 Medium,
  1 question for the owner), A2 (4 Medium, one of them the same as A1's; 2 questions),
  A3 (1 Medium, 4 Low; 1 question). A4 (2 Low; no question).
  B1 (1 Medium, 7 Low; no question).
  B2 (2 Medium, 2 Low; two of them the same as B1's). B3 (2 Medium, 4 Low; no question)
- **Cycle 3, step 1 done:** 7 reviewers, 30 findings reported (0 Critical, 0 High), 3 of them the same as another one: 27 to check (9 Medium, 18 Low)
- **Cycle 3, step 3 done (2026-12-26):** G1 (12 commits `ac6725f5` to `816adcf9`), G2 (11 commits `d4775822` to `dd0cd609`) and G3 (6 commits `a4366e4c` to
  `9c1ff3de`, report `c3/fix/g3/report.md`): all 25 findings to fix now are fixed, all three diffs read by the orchestrator and taken, pushed. The commit `de7a95ed`
  has a header of 75 characters (no rewritten commits, so it stays). The VM slept again until 04:28 UTC
- **Cycle 3 whole:** 27 distinct findings, 1 false positive, 26 stand (0 Critical, 0 High, 7 Medium, 19 Low); 25 fixed, 1 for later with the "Put right" button (C3-A3-04).
  `audit/fix_round_3` (`21ed3f28`, 33 commits: G1 12, G2 11, G3 6, the orchestrator 4) merged into `audit/integration` as `8f0864ac`. Checks passed: at `21ed3f28` build,
  typecheck, lint, format:check, docs:check, apps:budget, npm audit, the secret scan and 4711 tests of all 36 workspaces (1 skipped); at `05f862a3` (only two test files differ)
  test:browser 112 of 112, mutation of the changed lines 5 killed and 0 undetected, E2E customer 8, admin 15 (11 skipped), super-admin 16 (10 skipped), master 20 (5 skipped).
  Twice before, tests of app-master's `audit.test.tsx` stopped at their 5 s limit on a slow VM beside other work; they now paste long texts (`fbe7d61f`, `21ed3f28`)
- **Final commit `7f89a9c0` on `audit/integration`:** build, typecheck, lint, format:check, docs:check, npm audit, the secret scan (1192 commits), apps:budget, 4712 tests of all 36 workspaces
  (1 skipped) and mutation of the lines changed since the base (408 killed, 0 undetected, 0 timed out) passed, all with no build cache. test:browser and the four E2E suites passed at `8f0864ac`;
  only two unit test files differ. Findings in all: 171 stand (0 Critical, 2 High, 54 Medium, 115 Low), 170 fixed, 1 for later (C3-A3-04), 2 false positives. `prerelease` and `release` hold no
  commit of the audit. What is left is the owner's: a pull request `audit/integration` to `prerelease` when they ask for it
- **The final verification (the orchestrator, no agent), `logs/final/results.txt`:** at `8f0864ac` all afresh, with no build cache: build, typecheck, lint, format:check, docs:check, npm audit,
  the secret scan, apps:budget, test:browser 112 of 112, E2E customer 8, admin 15 (11 skipped), super-admin 16 (10 skipped), master 20 (5 skipped) passed. Two failed: one test of
  frontend-areas over its 5 s limit (5062 ms, a slow VM; it typed three dates, now two tests, `726185dd`), and one mutant of server-kit's `owed-alerts.ts` ended by its time limit and not
  by a failed test (`39823451` makes it fail at once: 0.35 s, was 15 s). Both are test files only; merged as `7f89a9c0`, where everything but the browser tests and E2E runs again.
  C1-A2-01 and C1-A3-01 read again in the final code: fixed. The source files that more than one cycle changed read again as they are now: they fit together. Then the final report A to H in chat
- **Fixers of cycle 2 done, diff read, pushed:** G1 (10 commits, `c35947c7` to `6f521152`; all its findings fixed, its tests and the
  mutation of its kernel lines passed: contracts 15, server-kit 29 killed, 0 missed). G2 (14 commits, `d1f41f9a` to `f8a8e535`; all its findings done, its tests and mutation passed)
- **`42879631`** (the orchestrator): the owner's rule on new fields in ARCHITECTURE, OPERATIONS and D-544, C2-A3-07, and the notes of G1 and
  G2 in D-544 ("chakkar 2"), D-462 and D-487. The notes of G3 and G4 joined in `3eeee857`
- **G4 done, diff read, pushed:** 12 commits, `d9b774c6` to `9aa3dd78`; all 13 findings of its task fixed (report `c2/fix/g4/report.md`)
- **G3 done, diff read, pushed:** 10 commits, `59782f2e` to `9da58283`; all 13 findings of its task fixed. Notes for D-544: D-349 rule 5,
  D-503/504 (idle), D-504/535 (lost answers), D-487/517 (45 days), D-542 with CR-9, D-534/537/538 (`c2/fix/g3/report.md`)
- **The fixers of cycle 2**, one at a time, each fresh (rules `prompts/fix-common-2.md`, tasks `prompts/fix2-g1.md` to `fix2-g4.md`):
  - G1: C2-A1-01 to 04, C2-A2-01 to 04, C1-O-07
  - G2 (done): C2-A3-01, 03 (docs), 04, 05, 06, C2-A4-01 to 05
  - G3 (done): C2-B2-01 to 06, C2-B1-01, 02, 07 to 10
  - G4 (done): C2-B3-01 to 13 (with C2-B1-05 and 06)
  - The orchestrator (done): C2-A3-07 (a line of D-544), the docs rule on new fields
- **Cycle 2, step 2 done:** 45 distinct findings checked: 44 stand (0 Critical, 0 High, 7 Medium, 37 Low), 1 false positive
- **Cycle 2, V4 done (report `c2/v4/report.md`):** 13 checked, all stand (C2-B3-11 partly); C2-B1-05 is part of C2-B3-06, C2-B1-06 the same as C2-B3-10
- **Cycle 2, V3 done (report `c2/v3/report.md`):** 11 checked, all stand (C2-B1-07 partly); C2-B2-01, C2-B1-02 and C2-B1-09 are Low, not Medium
- **Cycle 2, V2 done (report `c2/v2/report.md`):** 13 checked, all Low: 11 verified, C2-A3-05 partly, C2-A3-02 a false positive
  (D-544 rule 5). C2-A3-03 is latent: one sentence in TASK 06, no code. No question for the owner is left of A3's two
- **Cycle 2, V1 done (report `c2/v1/report.md`):** 9 checked: 8 verified, C2-A2-02 partly; C2-A1-01 is Low, not Medium. C2-B1-03 is
  the same as C2-A1-02 and 03; C2-B1-04 and C2-B2-07 the same as C2-A1-04. 1 question for the owner
- **Cycle 2, step 1 done:** 7 reviewers, 50 findings reported (0 Critical, 0 High, 12 Medium, 38 Low), 5 of them the same as
  another one or part of it: 45 to check, with C1-O-07; 6 questions for the owner (below)
- **C1-O-07** (Low, open since cycle 1): fixed by G1
- **Fixers of cycle 1, all diffs read, all pushed:** F1 (10 commits, `cef68322` to `d4089dd5`), F2 (10, `0460360e` to
  `4054f83c`), F3 (11, `9889d6fd` to `3c6b6078`), F4 (11, `d65518f1` to `5850e49b`), F5 (8, `384ec5ad` to `2bf3988c`),
  F6 (9, `328a2b76` to `b57a96b3`), `1e74136c` (the orchestrator's own), F7 (12, `a5ed3c32` to `cd81f2d0`), F8 (16,
  `109943f5` to `fd414074`), F9 (11, `707d16c3` to `a7e157e0`), F10 (3, `1873b266` to
  `bbae9ba8`), F11 (7, `488d3a0c` to `07f5527a`)
- **Next step:** the other reviewers of cycle 3 (A2, A3, A4, B1, B2, B3; two at once below 80%), then the verifiers (`prompts/verify-common-3.md`), the
  fixers on `audit/fix_round_3` (it exists, at `bd419eed`; mutation base `bd419eed`), the checks, the merge, the report, then the final verification
- **Owner's answer, 2026-12-25:** from now on the server takes a new field one release before an app sends it. Written in `42879631`. No question is open
- **The fixers of cycle 1**, one at a time, each fresh (rules: `prompts/fix-common.md` in the VM's scratchpad), in this
  order, because the later ones build on the earlier:
  - F1, kernel: C1-A3-01, 02, 03 (= C1-A-02), 04, 19, 21, C1-A-04, C1-V4-N1, C1-A2-10, the logger side of C1-B2-15
  - F2, gateway and identity: C1-A2-01 to 09, 11, 12, C1-V2-N1 (C1-A2-05 = C1-A-03)
  - F3, notify and logs: C1-A3-04 (the insert), 05 to 09, 15, 20, C1-B1-15, C1-V6-N2, the server side of C1-B1-03
  - F4, audit and media: C1-A3-10 to 14, 16, 17, 18, C1-O-02
  - F5, logistics and shared: C1-O-01 first (answer 15), then C1-A-01, 05 to 09, C1-B2-05, C1-B1-08
  - F6, scripts and CI: C1-A4-01 to 09
  - F7, shared frontend: C1-B2-01 to 04, 06, 07, 08, 10, 12, 14, 15, 16, C1-B1-12, C1-B1-14, C1-V8-N1
  - F8, components, forms and e2e: C1-B3-01 to 11, 13, and C1-B1-07
  - F9, the apps: C1-B1-01 to 07, 09, 10, 11, 13, C1-V6-N1, the Inbox sentences (answer 13)
  - Package versions stay as they are: nothing is published before R1 is complete (D-520)
- **Usage:** no percentage is readable here; the owner gives it in chat. The last one: 33% about 15:55 UTC on 2026-12-25
  (a new window, so it should end about 20:33 UTC). The weekly value is not known
- **Branches:** `audit/integration` = the audit base and cycles 1 and 2 (`bd419eed`); `audit/fix_round_1` and `audit/fix_round_2` merged;
  `audit/fix_round_3` starts there; `audit/state` = this file. All pushed. `origin/prerelease` is still the audit base (09:45 UTC, 2026-12-25)

One fresh reviewer per part, in every cycle, reading its files in full, starting with the code changed since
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

Cycle 1:

- **A1, read in full:** all source of backend/logistics and packages/shared/_, their READMEs, 10 logistics test
  files. **Skimmed:** backend/logistics/test/{apply-plan,lgd,post,prepare}.test.ts, packages/shared/_/test/*.
  **Not reached:** backend/logistics/.env.example (blocked by the deny rules)
- **A2, read in full:** all source of gateway, identity, server-kit, crypto, config. **Skimmed:** their tests
  (only the gateway's gate, edge, session and rate-limit tests and parts of identity's integration tests were
  read; the search for false tests is incomplete). **Not reached:** auth-ui routes.tsx, auth-page.tsx,
  copy-button.tsx; api-client query.ts, sleep.ts; contracts contract-routes.ts, error-codes.ts (read by A1); the
  READMEs of the five workspaces; the two .env.example files
- **A3, read in full:** all source of backend/{notify,media,logs,audit} (with bin) and
  packages/backend/{events,mongo,logger,media}. Tests nearly in full: notify alerts.int, notices.int; parts of audit
  service.int, chain.int and logs ops. **Skimmed:** the tests of events (dispatcher, ticker, queues, inbox, ops,
  settings, kill switches), notify service and routes, logs service, errors, chunks, audit routes, media service and
  retention. **Not reached:** the other unit and config tests, the package READMEs; every .env.example (deny rule)
- **A4, read in full:** all source of scripts/{foundation,packages,mutation,render}, infra/, render.yaml, .github/,
  configs/, the root config files; the lockfile against all 38 manifests, the tarballs of all 22 packages. Tests in
  full: foundation turbo-pipeline, app-install, backup.int, live-smoke, shared-configs, env-files, dev-data;
  packages workflow, publish. **Skimmed:** foundation tests backup, production-env, workflows, memory-measure,
  memory-load; packages tests republish, verify, create, template; all mutation tests. **Not reached:** the other
  foundation tests (remote-infra, backup/files, vercel-config, bundle-budget ...), backend/audit/src/chain.ts,
  packages/backend/crypto/src/break-glass.ts, the root README's commands; every .env.example (deny rule)
- **B1, read in full:** the src of all four apps, their vercel.json, index.html, Vite configs, Master's manifest and
  sw.js; the Vercel generator, its routing check, the bundle budget tool; packages/frontend/areas; the main files of
  api-client, authz and auth-ui. Tests in full: Master audit, audit-views, push; the app tests of all four apps; all
  Customer tests; the Vercel config test. **Skimmed:** the other Master tests, Super Admin state and district tests,
  E2E flows 03 and 06. **Not reached:** the apps' styles.css and env.d.ts; the areas, delivery, pincode and waitlist
  services line by line against each screen; every .env.example (deny rule). Not checked: phones, screen readers,
  Firefox, Safari
- **B2, read in full:** all source of api-client, auth-ui, app-shell (except the drawing in error-art.tsx), authz and
  areas (except index.ts); form.tsx, errors.tsx, resolver.ts of forms. **Skimmed:** the tests of all five packages
  (names, bodies only in part; those of areas and authz not line by line), most browser specs. **Not reached:**
  forms/controls.tsx (part B3); every .env.example (deny rule). Not checked: real browser push, Firefox, Safari, a
  real screen reader
- **B3, read in full:** the source of all six packages, everything in e2e/, all tests of components, forms, data-table
  and test-utils, docs/FLOWS.md, docs/DESIGN.md. **Skimmed:** styles/playground/showcase.tsx, the styles tests tokens
  and credits, the icons tests copy and sanitize. **Not reached:** every .env.example (deny rule). Not checked:
  Firefox, WebKit, phones, screen readers. The skipped E2E tests (5, 11, 10) are pages of another app: right
- **Outside A1, read in full by the same reviewer before the split:** most of packages/backend/{mongo,server-kit,
  events}/src, backend/identity/src and bin, backend/gateway/src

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

| What was seen                                                                                             | Cause                                                     | What to do                                                                         |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `node -v` 22, npm 10; `npm ci` would refuse (devEngines)                                                  | Node 22 is first on the VM's PATH                         | Step 1. An `export PATH` is lost with the next command; the symlinks stay          |
| `f6687fff` unknown, few branches                                                                          | shallow clone of `release`                                | Step 2                                                                             |
| `docker info`: no daemon                                                                                  | dockerd is not started on the VM                          | Step 5                                                                             |
| mongo: `error setting rlimit type 7: operation not permitted`, at the start and again in its health check | nofile hard limit 20000, no CAP_SYS_RESOURCE              | The wrapper, from the first start (it covers create and exec)                      |
| media exits with 139, a Rust panic in `System::run`                                                       | Garage listens on `[::]`, the kernel has `ipv6.disable=1` | The wrapper. After a failed first start: `docker volume rm beautinique_media-data` |
| `npx playwright install` fails, `cdn.playwright.dev` 403                                                  | network rules                                             | Step 6. Do not retry the download                                                  |
| 5 failures in `remote-infra.test.ts`                                                                      | `ss` is not installed                                     | Step 4                                                                             |
| `test:browser`: "Executable doesn't exist at /root/.cache/ms-playwright"                                  | Turborepo does not pass PLAYWRIGHT_BROWSERS_PATH on       | `ln -s /opt/pw-browsers /root/.cache/ms-playwright`                                |
| No Docker daemon after the VM slept                                                                       | the VM was restarted, its disk kept                       | remove `/var/run/docker.pid`, start dockerd as in step 5, `infra:up`               |
| `telemetry.vercel.com` 403 during the build                                                               | network rules, Turborepo's telemetry                      | Nothing: the build passes                                                          |
| `push negotiation failed; proceeding anyway`                                                              | first push of the orphan branch                           | Nothing: the push went through                                                     |
| Commits carry an SSH signature of the VM's key                                                            | the VM's own git config                                   | Nothing: config unchanged; GitHub may show "Unverified"                            |

## Findings

Status: reported, verified, fixed, open, false positive. Security findings are neutral here on purpose.

| Id       | Severity | Area                 | File                                                                 | What                                                                              | Status   |
| -------- | -------- | -------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------- |
| C1-A-01  | Medium   | logistics            | backend/logistics/src/imports.ts, areas.ts                           | An import that moves a place leaves switch, hub and warehouse under the old codes | fixed |
| C1-A-02  | Medium   | events, logistics    | packages/backend/events/src/queues.ts                                | A job stalled twice fails for good without an alert                               | fixed |
| C1-A-03  | Medium   | identity (security)  | backend/identity/src/sign-in.ts, service.ts                          | A check of the first sign-in step is not repeated in the second                   | fixed |
| C1-A-04  | Medium   | logistics, identity  | backend/*/src, packages/backend/server-kit/src/errors.ts             | Database away gives 500, not 503; queries without a time limit                    | fixed |
| C1-A-05  | Medium   | logistics, contracts | backend/logistics/src/dry-run.ts, contracts logistics.ts             | The decided dry-run warning about hubs (D-528) is missing                         | fixed |
| C1-A-06  | Low      | logistics            | backend/logistics/src/imports.ts                                     | "Try again" on a half applied import: wrong audit counts                          | fixed |
| C1-A-07  | Low      | logistics, contracts | backend/logistics/src/imports.ts                                     | The same import request twice at once gives a 500                                 | fixed |
| C1-A-08  | Low      | docs                 | packages/shared/contracts/README.md, clock/README.md                 | README contradicts what is published                                              | fixed |
| C1-A-09  | Medium   | logistics            | backend/logistics/src/state-primaries.ts                             | An import keeps an Admin's primary on a retired or moved place                    | fixed |
| C1-A2-01 | High     | gateway              | backend/gateway/src/main.ts, service-main.ts                         | Valkey clients without a command timeout (RT-47)                                  | fixed |
| C1-A2-02 | Medium   | identity (security)  | backend/identity/src/sessions.ts                                     | Session refresh: a repeated old token is not treated as decided                   | fixed |
| C1-A2-03 | Medium   | identity (security)  | backend/identity/src/sign-in.ts                                      | Lock check under simultaneous requests                                            | fixed |
| C1-A2-04 | Medium   | identity (security)  | backend/identity/src/codes.ts                                        | What counts toward a shared hourly limit                                          | fixed |
| C1-A2-05 | Medium   | identity (security)  | backend/identity/src/sign-in.ts                                      | Same root as C1-A-03, plus the password reset case                                | fixed |
| C1-A2-06 | Medium   | identity (security)  | backend/identity/src/authenticator-flows.ts                          | New recovery codes do not do all of SR-022                                        | fixed |
| C1-A2-07 | Medium   | identity             | backend/identity/src/password.ts                                     | The hash queue has no limit (SR-007)                                              | fixed |
| C1-A2-08 | Low      | identity             | backend/identity/src/allowlist.ts                                    | Two removals at the same moment break D-521                                       | fixed |
| C1-A2-09 | Low      | identity             | backend/identity/src/routes.ts                                       | A failure after the commit of the set-up loses its answer                         | fixed |
| C1-A2-10 | Medium   | server-kit, logs     | packages/backend/server-kit/src/express.ts                           | A malformed path gives a 500 and an alert each                                    | fixed |
| C1-A2-11 | Low      | identity             | backend/identity/src/service.ts                                      | One failed audit call drops a security email                                      | fixed |
| C1-A4-01 | Low      | turbo                | turbo.json                                                           | `npm test` answers from the cache after a file the guards read has changed        | fixed |
| C1-A4-02 | Medium   | packages CLI         | scripts/packages/src/republish.ts, workspace.ts                      | A major republish leaves apps and services on the old version                     | fixed |
| C1-A4-03 | Medium   | memory measure       | scripts/foundation/src/memory-measure.ts                             | `Pass` although the load was answered with errors                                 | fixed |
| C1-A4-04 | Low      | CI (security)        | .gitleaks.toml, scripts/packages/src/pack.ts, ci.yml                 | Gaps in what the secret scan covers                                               | fixed |
| C1-A4-05 | Low      | lint                 | configs/eslint/base.js                                               | The service wall does not see every form of import                                | fixed |
| C1-A4-06 | Medium     | CI (security)        | .github/workflows/publish.yml                                        | How the publish job names the tarball (0 runs so far)                             | fixed |
| C1-A4-07 | Low      | backup (security)    | scripts/foundation/bin/backup.ts                                     | Clean-up of the restore on other ways to end than Ctrl+C                          | fixed |
| C1-A4-08 | Low      | live smoke           | scripts/foundation/src/live-smoke.ts, docs/OPERATIONS.md             | The smoke cannot tell which release answered                                      | fixed |
| C1-A4-09 | Low      | packages CLI         | scripts/packages/src/template.ts                                     | `packages:create` writes older tool versions                                      | fixed |
| C1-A3-01 | High     | events               | packages/backend/events/src/queues.ts                                | Adding a job hangs while Valkey is away                                           | fixed |
| C1-A3-02 | Medium   | events               | packages/backend/events/src/queues.ts                                | An outage uses up a job's tries; its record is then blocked for days              | fixed |
| C1-A3-03 | Medium   | events               | packages/backend/events/src/queues.ts                                | Same as C1-A-02 (a job stalled twice)                                             | fixed |
| C1-A3-04 | Medium   | logger, logs         | packages/backend/logger/src/mask-text.ts, backend/logs/src/errors.ts | A message can become longer than the database allows                              | fixed |
| C1-A3-05 | Medium   | logs                 | backend/logs/src/service.ts                                          | An alert notify does not take once is not raised again                            | fixed |
| C1-A3-06 | Medium   | notify               | backend/notify/src/alerts/alerts.ts                                  | An alert that goes on is pushed once only                                         | fixed |
| C1-A3-07 | Medium   | notify               | backend/notify/src/alerts/alerts.ts                                  | A push refused by every device counts as sent                                     | fixed |
| C1-A3-08 | Low      | notify               | backend/notify/src/push/webpush.ts                                   | One bad subscription stops the push for the devices after it                      | fixed |
| C1-A3-09 | Low      | logs                 | backend/logs/src/ops.ts                                              | The ops day summary: hours left out, a mean too low                               | fixed |
| C1-A3-10 | Low   | media                | backend/media/src/facade.ts                                          | The facade refuses every real transformation name (no caller yet)                 | fixed |
| C1-A3-11 | Low   | media                | backend/media/src/assets.ts                                          | Confirming private uploads: memory without a limit (no private purpose yet)       | fixed |
| C1-A3-12 | Low      | media                | backend/media/src/cloudinary/provider.ts                             | One file of another format stops the weekly match                                 | fixed |
| C1-A3-13 | Medium   | audit                | backend/audit/src/entries.ts                                         | Half a surrogate pair in a text breaks the nightly chain check                    | fixed |
| C1-A3-14 | Low      | audit, events        | backend/audit/src/service.ts, packages/backend/events/src/inbox.ts   | No severity 1 alert when audit's cluster is full or away                          | fixed |
| C1-A3-15 | Low      | logs                 | backend/logs/src/ops.ts                                              | The 5xx alert stays open when traffic falls                                       | fixed |
| C1-A3-16 | Low      | audit                | backend/audit/src/chain.ts                                           | The nightly check does not notice days that were never closed                     | fixed |
| C1-A3-17 | Low      | media                | backend/media/bin/live-check.ts                                      | The clean-up reports a kept copy as gone                                          | fixed |
| C1-A3-18 | Low      | mongo                | packages/backend/mongo/src/release.ts                                | A migration cut by a killed process waits without a log line                      | fixed |
| C1-A3-19 | Low      | logger (security)    | packages/backend/logger/src/mask-text.ts                             | Order of two steps in the masking                                                 | fixed |
| C1-A3-20 | Low      | notify               | backend/notify/src/email/caps.ts                                     | Two settings that can shut out every other email                                  | fixed |
| C1-A3-21 | Medium   | mongo                | packages/backend/mongo/src/client.ts                                 | A silent Mongo connection hangs a query without a limit                           | fixed |
| C1-B1-01 | Medium | apps, app-shell | frontend/{master,admin,super-admin}/src/routes.tsx, app-shell route-error.tsx | An open tab after a deploy ends in a raw error page | fixed |
| C1-B1-02 | Medium | auth-ui, Vercel | auth-ui my-devices.tsx, master other-alert-devices.tsx, vercel-config.ts | An animation breaks the CSP and is reported as an error | fixed |
| C1-B1-03 | Medium | master | frontend/master/public/sw.js | Every alert push has one tag, so a later one replaces a grave one | fixed |
| C1-B1-04 | Low | master | frontend/master/src/ops.tsx | "Refresh" does not read the open alerts again | fixed |
| C1-B1-05 | Low | master | frontend/master/src/audit.tsx | "Show" for a request id does nothing with the window on "Custom" | fixed |
| C1-B1-06 | Low | master | frontend/master/src/audit.tsx | Back can show rows under another read's filters | fixed |
| C1-B1-07 | Low | super-admin | frontend/super-admin/src/legal.tsx | "Cancel" during a save hides its failure | fixed |
| C1-B1-08 | Low | super-admin, contracts | frontend/super-admin/src/legal.tsx, contracts logistics.ts | A year typed with two digits is saved as it is | fixed |
| C1-B1-09 | Low | customer | frontend/customer/src/place-check.tsx | An old error stays under a good pincode | fixed |
| C1-B1-10 | Low | customer | frontend/customer/src/place-check.tsx | An answer wipes the next pincode while it is typed | fixed |
| C1-B1-11 | Low | master | frontend/master/public/sw.js | A click on an alert does not open the Inbox in a hard-reloaded tab | fixed |
| C1-B1-12 | Low | areas | packages/frontend/areas/src/pincodes.tsx | An earlier choice is still sent while its boxes are empty | fixed |
| C1-B1-13 | Medium | master | frontend/master/src/ops.tsx, inbox.tsx | Alerts are not ordered as the screen says | fixed |
| C1-B1-14 | Low | auth-ui | packages/frontend/auth-ui/src/recovery-codes.tsx | New recovery codes are lost by a click on a link | fixed |
| C1-B1-15 | Medium | logs, audit | backend/logs/src/service.ts, backend/audit/src/service.ts | Only four alert kinds are ever resolved | fixed |
| C1-B2-01 | Medium | app-shell | app-shell/src/idle.tsx | The idle warning and sign-out do not come when their timer fires early | fixed |
| C1-B2-02 | Medium | auth-ui (security) | auth-ui/src/session.tsx | A sign-out that does not reach the server | fixed |
| C1-B2-03 | Medium | app-shell | app-shell/src/wake.tsx | Offline, a press covers the app with "Starting up" | fixed |
| C1-B2-04 | Medium | api-client | api-client/src/query.ts | Offline changes are sent later by themselves (DS-6.8) | fixed |
| C1-B2-05 | Medium | logistics, areas | backend/logistics/src/areas.ts, legal.ts, areas site.tsx | Saves carry no version, so a later one undoes an earlier one | fixed |
| C1-B2-06 | Low | areas, auth-ui | areas pincodes.tsx, site.tsx, auth-ui my-devices.tsx | Focus is lost when the opener of a dialog goes | fixed |
| C1-B2-07 | Low | auth-ui | auth-ui sign-in.tsx, step-up.tsx | The code field still sends while locked after a 429 | fixed |
| C1-B2-08 | Medium | app-shell | app-shell/src/wake.tsx | The wake screen comes up behind an open dialog | fixed |
| C1-B2-09 | Low | areas | areas/src/pincodes.tsx | Same as C1-B1-12 | fixed |
| C1-B2-10 | Low | auth-ui | auth-ui/src/setup.tsx | A lost answer at the end of the set-up sends a ready person away | fixed |
| C1-B2-11 | Medium | app-shell, apps | app-shell route-error.tsx, routes.tsx of the staff apps | Same as C1-B1-01 | fixed |
| C1-B2-12 | Low | auth-ui (security) | auth-ui few-codes.ts, session.tsx | A notice of one account outlives its sign-out | fixed |
| C1-B2-13 | Low | auth-ui | auth-ui/src/recovery-codes.tsx | Same as C1-B1-14 | fixed |
| C1-B2-14 | Low | app-shell | app-shell/src/idle.tsx | "Stay signed in" closes the warning without an answer | fixed |
| C1-B2-15 | Low | app-shell (security) | app-shell/src/clean-text.ts | Order of two steps in the cleaning of an error text | fixed |
| C1-B2-16 | Low | auth-ui | auth-ui/src/auth-page.tsx | New steps leave the focus on the body (DS-8.9) | fixed |
| C1-B2-17 | Low | super-admin | frontend/super-admin/src/legal.tsx | Same as C1-B1-07, plus the next dialog's input | fixed |
| C1-B3-01 | Medium | components | components/src/date-picker.tsx | A range calendar: the Month or Year select ends the range | fixed |
| C1-B3-02 | Low | components | components/src/dialog.tsx | Closing a dialog in a dialog closes both (no app page nests today) | fixed |
| C1-B3-03 | Low | components | components/src/dialog.tsx, toast.tsx | A long email runs out of the box | fixed |
| C1-B3-04 | Low | data-table | data-table/src/data-table.tsx | "Load more" loses the focus on the last page | fixed |
| C1-B3-05 | Low | data-table | data-table/src/hidden-value.tsx | "Show" loses the focus and announces nothing | fixed |
| C1-B3-06 | Low | components | components/src/hierarchy-select.tsx | Ctrl+A chooses what cannot be chosen | fixed |
| C1-B3-07 | Low | customer, components | frontend/customer/src/home.tsx, art.tsx, color-picker.tsx | Classes that give no CSS | fixed |
| C1-B3-08 | Low | test-utils | test-utils/src/browser/check.ts | The playground check passes a crashed page | fixed |
| C1-B3-09 | Low | forms | forms/src/errors.tsx, resolver.ts | A rule of the whole form stops the submit without a word | fixed |
| C1-B3-10 | Low | data-table | data-table/README.md | The example loses loaded rows on one failed page | fixed |
| C1-B3-11 | Low | test-utils | test-utils/src/held.ts | `expectDialogHeld` passes a dialog that can be closed | fixed |
| C1-B3-12 | Low | super-admin, contracts | frontend/super-admin/src/legal.tsx, contracts logistics.ts | Same as C1-B1-08 | fixed |
| C1-B3-13 | Low | docs | components/README.md, forms/README.md | Still the template's README (CR-36) | fixed |
| C1-A2-12 | Medium | identity (security) | backend/identity/src/sessions.ts | The owner's answer 1 below: SR-028 instead of D-489 5 (e) | fixed |
| C1-V2-N1 | Medium | identity | backend/identity/src/sessions.ts | Three or more tabs that refresh at once: one is signed out | fixed |
| C1-V4-N1 | Medium | audit, logs, mongo | backend/{audit,logs}/src, packages/backend/mongo/src/errors.ts | After an outage at the first connection the service fails until a restart | fixed |
| C1-V6-N1 | Low | master | frontend/master/src/audit.tsx | Back shows one account's rows with the other id in the field | fixed |
| C1-V6-N2 | Low | logs | backend/logs/src/errors.ts | The hash in a chunk's name goes into an error's fingerprint | fixed |
| C1-V8-N1 | Low | api-client | packages/frontend/api-client/src/errors.ts | A field named `body.x` by the contract check reaches no form field | fixed |
| C1-O-01 | Medium | identity, notify | backend/identity/src/service.ts, backend/notify/src/alerts/kinds.ts | Two owner alerts do not have the severity that SR-078 and OPERATIONS §7 rule 3 give | fixed |
| C1-O-02 | Medium | audit, media | backend/{audit,media}/src/service.ts | An alert that notify does not take is logged and dropped | fixed |
| C1-O-03 | Medium | components | packages/frontend/components/src/dialog.tsx | On a slow device the focus is lost as a dialog closes | fixed |
| C1-O-04 | Low | identity (security) | backend/identity/src/service.ts, allowlist.ts | A removal's follow-up runs after its own transaction | fixed |
| C1-O-05 | Low | identity (security) | backend/identity/src/sign-in.ts, end-all.ts | The second sign-in step writes in two steps | fixed |
| C1-O-06 | Low | identity (security) | backend/identity/src/sign-in.ts | The first sign-in step and a reset at the same moment | fixed |
| C1-O-07 | Low | identity (security) | backend/identity/src/credentials.ts | The leak check asked again, and a password set in between | fixed (cycle 2) |

Notes of the verification for the fixer (cycle 1):

- C1-A2-02, C1-A2-12 and C1-V2-N1 are one design (`c1/v2/report.md` and `c1/v2/refresh-design.patch` on the VM); it
  needs C1-A2-11 with it. Settle what happens to the refresh tokens that exist at the deploy.
- C1-A2-01: both a command and a socket time limit on the two clients of the gateway, never on BullMQ's connection.
- C1-A2-06: the account's other sessions end, the present one stays (so the owner was asked); SR-022's text is
  corrected to say so.
- C1-A2-09 and C1-A2-11 share one wrapper; not on the daily job that ends Master's sessions.
- C1-A3-01, 02, 03 and C1-A-02 are one design in packages/backend/events/src/queues.ts (`c1/v3/queues.patch`): one
  connection with `socketTimeout: 15_000`, never `commandTimeout`; a producer's call is refused at once when Valkey is
  away and given up after 2 s when it is silent; "away" moves the job back without a try (1, 2, 4, 8, then every
  15 min); "for good" is `job.finishedOn`; a failed job of a pending record is put back after an hour (a line in
  D-468); an `error` listener on each Queue; `closeConnection` in the gateway's jobs.ts races `quit()` with 2 s. Do not
  raise `maxStalledCount`. `alerts.raise`, severity 1: the email record first, then the box item, then the push.
- C1-A3-04 and 19: cut again after masking, and mask before the cut; `ordered: false`. The logger is published: version.
- C1-A3-05: one `tell()` in logs that holds a refused raise and tells it at the next tick. C1-A3-06: `pushedAt` on the
  item and a 09:00 IST timer. C1-A3-07: `failed` and `notify.alertPush.lost`. C1-A3-20: a check across the two settings.
- C1-B1-15, first step only: resolve `gateway.killSwitch.on`, `events.deadLetter`, `events.timerFailed`,
  `events.jobFailed`; the gateway's alerts.ts passes `over: true` to `resolveAlert` with the same key.
- Queued emails: one email holds one place of the day's cap however many tries it takes.
- C1-A-01, C1-A-05 and C1-A-09 are one change (`c1/v1/report.md`, copy in `c1/v1/patched`): `areas.followMaster` in the
  import's `finish` transaction compares every switch, hub and warehouse with the master, moves a moved district's
  legal items, and sends `logistics.area.changed` once for each state touched; an Admin's primary stays only while the
  file has that sub-district in that state (also in `samePincode`); the dry run names the places in use that are
  missing or moved. Nothing is turned on or off by an import.
- C1-A-04 with C1-A3-21: the 503 in `toAppError` (server-kit/src/errors.ts, by the driver's error names, a test in
  backend-mongo keeps the lists equal); `socketTimeoutMS: 10_000` and `connectTimeoutMS: 5_000` in
  `createMongoClient`, about 70 s for audit's service, no limit for release, migration, backup and restore clients.
- C1-A-06: `before: record.before ?? (await countsNow())`. C1-A-07: insert first and compare on a duplicate key; throw
  `running()` in `apply`. C1-A-08: the two READMEs.
- C1-B2-05: optional `seen` in the bodies of hub, warehouse and legal change, 409 `CONFLICT`; the same values return
  before the check. C1-B1-08: the holiday form's rule in the form, a range on the request body only.
- C1-A4-06: `./` before the path and `--ignore-scripts --allow-git=none`; the test in workflow.test.ts gets stricter.
- C1-A4-01: `"cache": false` on 7 tasks (test, typecheck, lint of scripts-foundation and scripts-mutation, test of
  scripts-packages). C1-A4-02: also move the ranges of workspaces outside packages/. C1-A4-03: judge non-2xx only for
  `read` and `signIn`, except 503; OPERATIONS §10 rule 4. C1-A4-04: the regex, `--diff-merges=remerge`, one line in
  .gitleaksignore, workflows.test.ts:291. C1-A4-05: a second pattern and `ImportExpression`, keep `...CLOCK_SYNTAX`.
  C1-A4-07: a detached `docker compose down` and a line in BACKUP.md. C1-A4-08: print the commit the gateway should
  show, from Render's build filter. C1-A4-09: `create` reads the versions from an existing frontend package.
- C1-A3-21 corrects the note on audit's client above: audit's client also gets 10 s and 5 s (its inbox runs in each
  producer's dispatcher, whose lease is 30 s); only `createChain` gets a small client of its own with 70 s.
- C1-A3-13 (`c1/v4/report.md`): `withHash` in backend/audit/src/entries.ts hashes and stores what BSON will keep; an
  old entry is repaired at the check by trying the 2,048 halves against its stored hash, and nothing is rewritten.
- C1-V4-N1: `client.connect()` before the schema read in audit and logs, repeated on a beat;
  `MongoTopologyClosedError` joins `isMongoUnavailable`.
- C1-A3-10: `-` in the facade's pattern, or an enum of `MEDIA_TRANSFORMATIONS`. C1-A3-11: a gate of 1 around the
  private part of `confirm`, shared with the encode. C1-A3-12: `list` without a strict type. C1-A3-14: a hook in
  `createInbox`. C1-A3-16: `verify` reports `missing`; two chunk tests are wrong. C1-A3-17: list by the upload key as
  prefix. C1-A3-18: on `elsewhere` wait 60 s and try again, and log it.
- The apps (`c1/v6/report.md`, patched copies in `c1/v6/exp/unit/fix/`): C1-B1-01, `RouteError` offers "Load again" for
  all but an `ApiError`, and one more `errorElement` above the auth and session routes of each staff app; no reload by
  itself. C1-B1-02, take `mode="popLayout"` out of both files, a lint guard, the CSP stays. C1-B1-03, an opaque `tag`
  from the server (severity 1: a hash of the fingerprint; 2: of the kind), `sw.js` falls back to `bq-alert`, SR-101
  gets the words. C1-B1-04 with 13, one `useOpsRefresh()`, both boxes read, sorted by severity, the sentence only when
  both were read. C1-B1-07, both Cancel buttons off while sending, `expectDialogHeld` presses Cancel. C1-B1-09 with
  10, clear when an ask starts. C1-B1-11, take `includeUncontrolled` out of `sw.js`. C1-B1-06, `crypto.randomUUID()`;
  C1-V6-N1 beside it, the form keyed by the history entry. C1-V6-N2, cut `-[\w-]{8}` before `.js` or `.css`.
- Shared frontend (`c1/v7/report.md`, patched copies in `c1/v7/fix/`): C1-B2-01 with 14 in idle.tsx (a counter in the
  timer; the warning waits for the answer). C1-B2-03 with 08 in wake.tsx (a native `<dialog>` with `showModal()`,
  asleep only when online). C1-B2-04, `networkMode: 'always'` in query.ts. C1-B2-02 with 12 in session.tsx (a mark in
  `localStorage` until the server has answered, "Try again" on `/sign-in`; all toasts closed at a session's end).
  C1-B2-10, words that lead to the sign-in. C1-B1-14, a `useBlocker` guard that lets a replace to `/sign-in` through.
  C1-B2-07, one `useLock` in seven forms. C1-B1-12, `district` stays in `ChangeForm`. C1-B2-06, `focusAfter` on
  `Dialog`. C1-B2-16, `AuthPage` focuses the heading. C1-B2-15, after the cut drop the last run with an `@`, also in
  packages/backend/logger/src/mask-text.ts. Together +1.65 kB of first load; 7 existing tests change on purpose.
- Components, forms and e2e (`c1/v8/report.md`, patched copies in `c1/v8/fix/`, whose dialog.tsx wins over `c1/v7`):
  C1-B3-01, the header selects stop `pointerup`, the time groups move inside `RangeCalendar`. C1-B3-02 with C1-B2-06,
  one dialog.tsx; `focusAfter` also covers C1-B3-05, not 04 (a hook in data-table). C1-B3-06, ignore `all`. C1-B3-07,
  Home `max-w-144`, a guard with Tailwind's `compile()`, `text-gradient-foreground` stays. C1-B3-08, wait for an `h1`,
  report page errors. C1-B3-09, `FormError` shows the root message. C1-B3-11 with the "Cancel" step: after C1-B1-07.
  C1-V8-N1, take `body.` off in `fieldErrorsOf`. +0.09 kB of first load for the staff apps.

After the fixers (for F3, the docs and the later cycles):

- F1 gives F3: a job whose `run` throws `serviceUnavailable()` waits without a try for as long as it lasts, so an age
  limit is checked inside `run`; the title of `events.jobFailed` does not fit a job whose process ended twice.
- For DECISIONS.md, from F1: D-468 points 9 and 10 (away is not a try: 1, 2, 4, 8, then every 15 min; the job's end,
  not its count; a pending record's failed job is replaced after 1 hour; a producer waits 2 s at most); a silent
  database connection ends after 10 s, a new one has 5 s, none for release, backup and restore, 70 s for audit's chain;
  a database that does not answer is a 503 on every route.
- Open, not a finding: the 2 s `maxTimeMS` rule (ARCHITECTURE §10.2 rule 3) is not kept in logistics and identity
  (about 105 reads); the 10 s limit is their only bound. A question for the owner in the report.
- For DECISIONS.md, from F2 (`c1/f2/report.md`, its last sections): D-489 small decisions 3 and 5, D-491, D-182, D-187,
  D-521, SR-007 (20 wait, then 503), D-492 with RT-47 (1 s). Nobody signs in again at the deploy; a rollback signs
  everyone out.
- For F7 from F2: the words above the form of new recovery codes and its toast (the other devices are signed out),
  "My devices" loads again after it, the playground's fake, and a 503 with `Retry-After` at sign-in, reset and set-up.
- To settle in step 4 of cycle 1, from F2's open list: a removal ends the sessions after its own transaction, so a
  failure there leaves them; a second step at the same moment as a reset; manuals/COMMON.md on new codes.
- For DECISIONS.md, from F3 (`c1/f3/report.md`): D-468 and D-482 (a provider that is away costs no try; the age limits;
  one place of the day; `notify.emailProvider.away`), D-483 (pushed again each hour by day and at 09:00 IST; the tag;
  `failed` when every device refuses), D-142 with D-522 (the check across the two caps), D-493 and D-494, D-508 and
  D-521 (which alerts the code puts right). No `db:release` is needed so far; notify, identity release theirs at start.
- For F9 from F3: `sw.js`, `tag: payload.test === true ? 'bq-test' : text(payload.tag, 'bq-alert')`.
- For the report, small choices that the owner may change: at least 1 place left beside the codes' room in the day's
  cap; `notify.alert.repeatMinutes` works as 60 at least, its bounds stay. After the release look once at the Inbox for
  old open alerts of kill switches, dead letters and timers.
- For DECISIONS.md, from F4 (`c1/f4/report.md`): an entry's hash is of its text as the database keeps it (old entries
  are checked with the 2,048 halves); the inbox's `onRefusedWrite`; days never closed are `missing`, and the check
  waits for a late close; an alert that notify does not take is tried again by its job or held by `createOwedAlerts`;
  one private file in memory at a time in media, a stream before any purpose with 30 MB files; a data migration held
  elsewhere is asked for again every 60 s. No `db:release` is needed.
- For HANDOFF.md, from F4: after the deploy the migration `2026-12-pincode-states` finishes by itself (a log line). The
  owner may look once for files of earlier live checks in the `-test` bucket under `live-check-files/`.
- For the report, from F4: the memory at the turn of 1 was not measured again; held alerts live in memory only.
- For DECISIONS.md, from F5 (`c1/f5/report.md`): D-491, small decision 12 (severity 1: `identity.authenticator.reset`,
  `identity.session.reused`, new, one per account, and `identity.master.ending`; severity 2: the password reset and the
  new recovery codes); D-528, D-529, D-531 (places in use move with an import, the dry run names them, nothing is
  turned on or off; an Admin's primary stays only while the file has it in that state); D-529 and D-541 (a save of a
  form that is behind is a 409; a legal item's day is from 2000 to 2099). No `db:release` is needed.
- For HANDOFF.md, from F5: one release later make `seen` required. During the deploy a new app on the old server gets
  400 on a hub, warehouse or legal save for some minutes: the form stays open.
- For step 4, from F5: look at the conflict in the warehouse and legal forms in a browser.
- For DECISIONS.md, from F6 (`c1/f6/report.md`): D-525 rule 4 (a refused or missing read or sign-in fails a row; 503 is
  apart), D-479 with CR-13 (the wall covers folder paths and `import()`), D-445 (`republish` moves the ranges of apps,
  services and `e2e`; the publish step's flags), D-543 (a closed window takes the restored data away in the
  background), D-524 (the smoke ends with the commit the gateway should run).
- For the report, from F6: the closed-window clean-up was not tried on Windows; the memory measure was not run.
- For DECISIONS.md, from F7 (`c1/f7/report.md`): CR-28 with SR-027 (the mark), D-504 rules 1 to 3 and 6 (a sign-out
  counts once the server has answered; "Your account may be ready"; "Leave without saving your codes?"), DS-6.10 with
  D-503 ("Stay signed in" waits for the answer), D-349 (offline is not asleep; a modal dialog), mutations offline fail
  at once, DS-8.4 (`focusAfter`), DS-6.6 (`Retry-After` holds these forms).
- To settle in step 4, from F7: the glow of `auth-page.tsx` (line 70) is wider than its frame at 320 px; the focus on
  the Security page when the form gives way to the codes. For the report: buttons that change something are not off
  while the browser is offline (DS-6.8, the verifier's second step).
- For HANDOFF.md, from F8 (`c1/f8/report.md`): when the packages are published, raise the range of
  `frontend-components` in data-table, areas, auth-ui (and super-admin) to the version with `focusAfter`; a class that
  makes no CSS fails `npm test`; a "Visibility" section with the template's words fails `verify`. The owner looks once
  at Home of the Customer app: its column is 576 px wide from 768 px up.
- For the report, from F8: one screenshot run of the built Customer app asked the live server 17 times; the proxy of
  this session refused each call (403), so none reached it.

## Checks run on the base (0696edb4)

| Check                                                             | Result                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| build, typecheck, lint, format:check, docs:check, apps:budget     | Passed                                                                         |
| Unit and integration tests, 36 workspaces                         | Passed (28 in the first session, 8 in the second)                              |
| npm audit (0 vulnerabilities), secret scan (989 commits, no leak) | Passed                                                                         |
| E2E master, admin, super-admin, customer                          | Passed: 20, 15, 16, 7; 5, 11, 10, 0 skipped (Chromium 159, not the pinned 160) |
| test:browser                                                      | Passed (Chromium 159; first run failed on the VM's browser path)               |
| mutation                                                          | Not run on the base (it compares changed lines only)                           |

## Questions for the owner

None open.

Answered by the owner (2026-12-23), to be built in the fix round of cycle 1 and written into docs/DECISIONS.md:

1. **An old or foreign refresh token:** SR-028 and AC-IDENTITY-6 hold: the session ends, with a security event
   and an email. D-489 small decision 5 (e) changes accordingly. Tracked as C1-A2-12 (Medium, identity,
   backend/identity/src/sessions.ts), together with C1-A2-02.
2. **New recovery codes:** SR-022 holds: the account's sessions end and the owner is alerted (C1-A2-06).
3. **Restore into live** (part A4): before the first real users, a command for it or a rehearsed way by hand must
   exist. It is work of its own, not a fix of this audit: only write the decision into the docs (DECISIONS, and the
   plan of 27-operations) with the docs of the final step.
4. **An alert that goes on** (C1-A3-06): while it lasts it is pushed again each hour by day, and one that began at
   night gets a push at 09:00 IST if it is still open. Severity 1 and 2 only.
5. **The 5 tries of a queued email** (changes D-468 / TASK 07 on this point, with C1-A3-02): "the provider is away"
   does not count as a try, as for events and timers; the email's age sets the end instead. The fixer proposes the
   age limit from what the docs already say of each kind of email, and it is written into DECISIONS.
6. **Closing alerts** (C1-B1-15): in this audit an alert is resolved where the code knows it is over (a kill switch
   turned back, a retry that went through). A "Put right" button in the Inbox for the other kinds is a feature of its
   own after the audit: only write the decision into the docs.
7. **The Ops page's open alerts** (C1-B1-13): they also show the Security box's, for a role that may read that box.
8. **The shortcuts `/` and `?` of the staff lists** (DS-5.6, WCAG 2.1.4): a switch to turn them off, after the audit;
   only write the decision into the docs.
9. **Closing a dialog with a filled form:** the longer forms (warehouse, hub, delivery holidays) ask once when
   something was changed, after the audit; only write the decision into the docs.
10. **The age limits of queued emails** (with answer 5): a grave alert 3 days, a security email 7 days, "area opened"
    14 days, the daily digest until the next one.
11. **Emails that wait more than an hour because the provider is away** raise a new severity 2 alert.
12. **A severity 1 trouble that lasts days** sends one email, as today; the push repeats (answer 4).
13. **Master's Inbox keeps the newest alert first.** Correct the two sentences that say "the most severe first"
    (frontend/master/src/inbox.tsx and pitch.tsx) in the fix round of cycle 1; the order does not change.
14. **CR-28 gets one exception** (C1-B2-02): `localStorage` may hold a mark, without user data or token, that a
    sign-out has not reached the server yet. The next visit finishes the sign-out before it opens anything.
15. **Both alerts of SR-078 are severity 1** (C1-O-01): a refresh token used again gets an owner alert of its own, and
    the authenticator reset goes from 2 to 1 (D-491, small decision 12, changes).

## Findings of cycle 2 (as reported; not verified yet)

| Id       | Severity | Area                  | File                                                    | Short title                                                          | Status   |
| -------- | -------- | --------------------- | ------------------------------------------------------- | -------------------------------------------------------------------- | -------- |
| C2-A1-01 | Low      | logistics             | backend/logistics/src/imports.ts, waitlist.ts           | An import that moves a pincode leaves its waitlist entries behind    | fixed |
| C2-A1-02 | Medium   | contracts, areas      | packages/shared/contracts/src/services/logistics.ts     | `seen`: a new app with an old server cannot save                     | fixed |
| C2-A1-03 | Medium   | contracts             | packages/shared/contracts/src/client.ts                 | A field added to an answer breaks the pages that are already open    | fixed |
| C2-A1-04 | Low      | logistics, master     | backend/logistics/src/areas.ts                          | The staff list has no check that it changed since the form opened    | fixed |
| C2-A2-01 | Medium   | identity (security)   | backend/identity/src/reset.ts                           | The last step of the reset does not answer alike (SR-019)            | fixed |
| C2-A2-02 | Low      | server-kit            | packages/backend/server-kit/src/owed-alerts.ts          | A failed raise is told again after its trouble is over               | fixed |
| C2-A2-03 | Low      | gateway, server-kit   | backend/gateway/test, packages/backend/server-kit/test  | Eight integration files are green without their containers (D-501)   | fixed |
| C2-A2-04 | Low      | server-kit            | packages/backend/server-kit/src/express.ts              | A body that the client broke is counted as the server's 500          | fixed |
| C2-A3-01 | Low      | notify                | backend/notify/src/alerts/alerts.ts                     | The 09:00 push is skipped when the night's push is younger           | fixed |
| C2-A3-02 | Low      | notify                | backend/notify/src/email/queued.ts                      | "The provider is away" after one failed call in the morning          | false positive |
| C2-A3-03 | Low      | media                 | backend/media/src/s3/storage.ts                         | The weekly match asks for each private file on its own               | fixed |
| C2-A3-04 | Low      | notify                | backend/notify/test/routes.int.test.ts                  | A test of the Inbox's boxes never runs its check                     | fixed |
| C2-A3-05 | Low      | media, logs           | backend/media/src, backend/logs/src/anchors.ts          | Queries without a time limit (ARCHITECTURE 10.2 rule 3)              | fixed |
| C2-A3-06 | Low      | audit                 | backend/audit/src/read.ts                               | One broken chunk makes a whole read of audit fail                    | fixed |
| C2-A3-07 | Low      | docs                  | docs/DECISIONS.md (D-544)                               | It says that 30 MB files are streamed; they are not yet              | fixed |
| C2-A4-01 | Low      | build                 | turbo.json                                              | The e2e typecheck and lint come from the cache after a change        | fixed |
| C2-A4-02 | Low      | scripts               | scripts/foundation/bin/setup.ts                         | Setup on the secondary's Docker opens no tunnel                      | fixed |
| C2-A4-03 | Low      | scripts               | scripts/foundation/src/dev-data.ts                      | A broken-off copy leaves new collections behind                      | fixed |
| C2-A4-04 | Low      | scripts               | scripts/foundation/bin/db-release.ts                    | Two commands run on built packages, and nothing says so              | fixed |
| C2-A4-05 | Low      | docs                  | README.md                                               | It describes an older state of the CI and the apps                   | fixed |
| C2-B1-01 | Low      | master                | frontend/master/src/audit.tsx                           | Back to a read shows its rows under other filters                    | fixed |
| C2-B1-02 | Low      | master                | frontend/master/src/locations.tsx                       | A lost answer of "Check" or "Apply" leaves the page wrong            | fixed |
| C2-B1-03 | Medium   | contracts, apps       | packages/shared/contracts/src/services/logistics.ts     | Same as C2-A1-02 and C2-A1-03                                        | duplicate |
| C2-B1-04 | Low      | logistics, master     | backend/logistics/src/areas.ts                          | Same as C2-A1-04                                                     | duplicate |
| C2-B1-05 | Low      | master                | frontend/master/src/other-alert-devices.tsx, others     | Three dialogs lose the focus as their button goes                    | duplicate |
| C2-B1-06 | Low      | areas                 | packages/frontend/areas/src/switch-dialog.tsx           | A dialog of one field does not start in it (DS-6.11)                 | duplicate |
| C2-B1-07 | Low      | apps                  | frontend/master/src/format.ts, others                   | Counts without the `en-IN` grouping (CR-30)                          | fixed |
| C2-B1-08 | Medium   | data-table, logs      | packages/frontend/data-table/src/data-table.tsx         | An empty first page hides that there is more                         | fixed |
| C2-B1-09 | Low      | master, audit         | frontend/master/src/audit-views.ts                      | A request id does not search every day, though the page says so      | fixed |
| C2-B1-10 | Low      | Vercel configuration  | scripts/foundation/src/vercel-config.ts                 | A missing asset may be kept for a year                               | fixed |
| C2-B2-01 | Low      | app-shell, auth-ui    | packages/frontend/app-shell/src/idle.tsx                | "Stay signed in" with a second tab open still ends the session       | fixed |
| C2-B2-02 | Medium   | app-shell, api-client | packages/frontend/app-shell/src/wake.tsx                | After a long time away a sleeping server brings no wake screen       | fixed |
| C2-B2-03 | Low      | app-shell             | packages/frontend/app-shell/src/idle.tsx                | A sign-out from the idle warning whose answer is lost                | fixed |
| C2-B2-04 | Low      | app-shell             | packages/frontend/app-shell/src/idle.tsx                | After the computer's sleep the idle warning does not come            | fixed |
| C2-B2-05 | Low      | auth-ui               | packages/frontend/auth-ui/src/security.tsx, others      | A change whose answer is lost is told as not done                    | fixed |
| C2-B2-06 | Low      | areas, apps           | packages/frontend/areas/src/site.tsx, others            | A saved form stays until every read of the page has answered         | fixed |
| C2-B2-07 | Low      | master, logistics     | frontend/master/src/areas.tsx                           | Same as C2-A1-04                                                     | duplicate |
| C2-B3-01 | Low      | e2e                   | e2e/flows/fl-03-master.setup.ts, others                 | The CSP check of the setups reads only the last page                 | fixed |
| C2-B3-02 | Low      | e2e                   | e2e/flows/fl-03-staff-sign-in.spec.ts, others           | The "no frame" check passes when framing is allowed                  | fixed |
| C2-B3-03 | Medium   | components            | packages/frontend/components/src/provider.tsx           | A missing animation chunk leaves forms and dialogs invisible         | fixed |
| C2-B3-04 | Medium   | data-table            | packages/frontend/data-table/src/data-table.tsx         | The focused row lies under the sticky header                         | fixed |
| C2-B3-05 | Low      | data-table            | packages/frontend/data-table/src/hidden-value.tsx       | A hidden value shows after a cancel                                  | fixed |
| C2-B3-06 | Low      | master                | frontend/master/src/access.tsx, others                  | Five actions lose the focus (with C2-B1-05)                          | fixed |
| C2-B3-07 | Low      | test-utils            | packages/frontend/test-utils/src/browser/check.ts       | The reflow check does not see content that is cut off                | fixed |
| C2-B3-08 | Low      | customer              | frontend/customer/src/home.tsx                          | With larger text parts of Home are cut off                           | fixed |
| C2-B3-09 | Low      | areas                 | packages/frontend/areas/src/pincodes.tsx                | A submit without a place says nothing that is heard                  | fixed |
| C2-B3-10 | Low      | areas                 | packages/frontend/areas/src/switch-dialog.tsx           | Same as C2-B1-06                                                     | fixed |
| C2-B3-11 | Low      | e2e                   | e2e/flows/fl-06-customer.spec.ts, others                | Two tests claim more than they check                                 | fixed |
| C2-B3-12 | Low      | forms                 | packages/frontend/forms/src/form.tsx                    | A press is lost when leaving a field shows its error                 | fixed |
| C2-B3-13 | Low      | areas, forms          | packages/frontend/areas/src/site.tsx, others            | No long form lists its errors at the top                             | fixed |

## Findings of cycle 3 (as reported, not yet verified)

| Id | Severity | Area | File | Title | Status |
| --- | --- | --- | --- | --- | --- |
| C3-A1-01 | Medium | server-kit, audit | packages/backend/server-kit/src/request-id.ts | Two parts take request ids of different lengths | fixed |
| C3-A2-01 | Medium | identity | backend/identity/src/reset.ts | A finished password reset leaves the sign-in lock on | fixed |
| C3-A2-02 | Low | gateway | backend/gateway/src/app.ts | The HTTP server's keep-alive is Node's default behind a proxy | fixed |
| C3-A2-03 | Medium | server-kit, logs | packages/backend/server-kit/src/request-id.ts | Same as C3-A1-01 | duplicate |
| C3-A2-04 | Medium | identity, audit | backend/identity/src/sign-in.ts | A sign-in is not among the security events (SR-077) | fixed |
| C3-A3-01 | Low | logs | backend/logs/src/chunks.ts, reader.ts | Lines kept late are missing from a window of the request logs | fixed |
| C3-A3-02 | Low | audit | backend/audit/src/read.ts | The page's reads of closed days have the jobs' time limit | fixed |
| C3-A3-03 | Medium | notify | backend/notify/src/inbox/templates.ts | An alert of a kind the server does not know fails the whole box | fixed |
| C3-A3-04 | Low | master, notify | frontend/master/src/ops.tsx | "The gravest first" holds only among the newest 50 | for later |
| C3-A3-05 | Low | audit | backend/audit/src/service.ts, chain.ts | Two alerts are not closed when their trouble is over | fixed |
| C3-A4-01 | Low | scripts | scripts/foundation/bin/dev-data.ts | A copy stopped by hand can cost the laptop's own test data | fixed |
| C3-A4-02 | Low | Vercel configuration | scripts/foundation/src/vercel-config.ts | A missing asset's answer may still be kept for a year | false positive |
| C3-B1-01 | Low | master | frontend/master/src/access.tsx | The focus is lost after "Remove" in the card view | fixed |
| C3-B1-02 | Medium | master, areas | frontend/master/src/access.tsx, ops.tsx, others | Some actions are told as not done when their answer is lost | fixed |
| C3-B1-03 | Low | master | frontend/master/src/locations.tsx | A wrong file hides the import that waits | fixed |
| C3-B1-04 | Low | master, docs | frontend/master/src/alert-device.tsx | The card names fewer alerts than a device gets | fixed |
| C3-B1-05 | Low | super-admin | frontend/super-admin/src/legal.tsx | "Add an item" can add it twice after a lost answer | fixed |
| C3-B1-06 | Low | customer | frontend/customer/src/data.ts, place-check.tsx | A sentence about the delivery day after midnight is not true | fixed |
| C3-B1-07 | Low | components, areas | packages/frontend/components/src/focus-back.ts | The change that empties a table loses the focus | fixed |
| C3-B1-08 | Low | master | frontend/master/src/ops.tsx | A long link in a backup note makes the page scroll sideways | fixed |
| C3-B2-01 | Medium | areas | packages/frontend/areas/src/pincodes.tsx, parts.tsx | Same as C3-B1-02, for the area pages | duplicate |
| C3-B2-02 | Low | auth-ui | packages/frontend/auth-ui/src/session.tsx | The page stays usable while a sign-out waits for its answer | fixed |
| C3-B2-03 | Medium | auth-ui | packages/frontend/auth-ui/src/sign-in.tsx, session.tsx | Two tabs of one app end each other's session | fixed |
| C3-B2-04 | Low | super-admin | frontend/super-admin/src/legal.tsx | Same as C3-B1-05 | duplicate |
| C3-B3-01 | Low | components | packages/frontend/components/src/popover.tsx | A key pressed while a list closes is lost | fixed |
| C3-B3-02 | Low | components | packages/frontend/components/src/picker.tsx, date-picker.tsx | The chosen radio and days are not marked in forced colors | fixed |
| C3-B3-03 | Low | components | packages/frontend/components/src/popover.tsx | A combo box's list does not close by a press beside it | fixed |
| C3-B3-04 | Low | icons | packages/frontend/icons/src/credits/icon-credits.tsx | A touch target is smaller than 44 px | fixed |
| C3-B3-05 | Medium | components | packages/frontend/components/src/popover.tsx | On a touch screen a combo box's list can be unseen | fixed |
| C3-B3-06 | Low | components | packages/frontend/components/src/date-picker.tsx | The calendar is wider than a 320 px touch screen | fixed |

- **V1 done (report and patches `c3/v1/`):** 11 checked: 9 verified (one for later), 1 partly (C3-A2-02, Low), 1 false positive (C3-A4-02). Q1's fix worked out. For the
  fixers: C3-A2-01 with 04, C3-A3-02 with 05; the reviewers' own fixes of C3-A2-02 and C3-A3-05 must not go in as written. The rollback notes for the release are in the report
- **V2 done (report `c3/v2/report.md`, patches in its `lab/patch/`):** all 10 (12 with the duplicates) verified, C3-B1-02 and C3-B2-03 Medium, the rest Low; no question
- Usage given by the owner on 2026-12-25: 67% at about 17:03 UTC, 80% at about 17:50 UTC (the window ends at about 20:33 UTC). When G1 has finished: G2 only if the usage is
  below 90%, else pause and schedule G2 for just after 20:33 UTC
- **V3 done (report `c3/v3/report.md`):** all 6 stand (C3-B3-05 Medium, the rest Low, C3-B3-03 partly). Total of cycle 3: 27 distinct, 26 stand (0 Critical, 0 High), 1 false positive.
  The reviewer's fix of C3-B3-01 must not go in: V3's own is in the report
- **C3-Q5 (V3), the owner's answer of 2026-12-25: yes.** A list, menu or calendar that a key closes goes at once, without its fade; by mouse and finger the fade stays (with C3-B3-01,
  DESIGN.md and D-544). No question is open
- **The fixers of cycle 3**, one at a time (rules `prompts/fix-common-3.md`, tasks `prompts/fix3-g1.md` to `fix3-g3.md`): G1 backend and scripts (all of A, Q1, Q4, the server half
  of C3-B1-05), G2 apps and shared frontend (C3-B1 without 07, C3-B2), G3 components and icons (C3-B3, C3-B1-07)
- **C3-Q4 (V1), the owner's answer of 2026-12-25: yes.** A finished setup lifts the account's sign-in locks and counted failures too, as a finished password reset does
  (`backend/identity/src/setup.ts`, `finish()`), with C3-A2-01
- **C3-Q3 (A3), the owner's answer of 2026-12-25: with the first upload purpose.** The 450 MB memory guard (ARCHITECTURE §9 rule 4, D-298, OPERATIONS §7 rule 3)
  is built with the first upload feature, not now. To do with the docs of cycle 3: say so in those places, in TASK 06 as a condition of the first purpose, and in D-544.
  No question is open
- **C3-Q2 (A2), the owner's answer of 2026-12-25: yes.** A finished password reset lifts the account's sign-in locks and its counted failures at once.
  To do with the fixes of cycle 3 (C3-A2-01), and written in D-182 and D-544
- **C3-Q1 (A1), the owner's answer of 2026-12-25: yes.** When an import moves the data's primary sub-district of a pincode that an Admin marked
  "Looks right" (and did not choose by hand), "Needs a look" comes back in that state, and the primary follows the data as before. To do with the fixes of
  cycle 3: `backend/logistics/src/state-primaries.ts` (`importedByState`) with a test, TASK 10 §3.1, D-528/D-531 and D-544

Question for the owner from A1: an import puts a waited pincode in more than one new state, none of them the chosen one:
which one does the entry follow? Suggested: none, and the person is asked to choose again.

Questions from A3: a limit of tries for an email whose provider answers too late each time; a push has 5 tries only while the
push service is away, an email waits: is that meant?

Questions from B1: does a rollback of Render take the apps of the same release with it; where the focus starts in the
turn-off dialog; may Entries search older days for a request id through a chosen window.
