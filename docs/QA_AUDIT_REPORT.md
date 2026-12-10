# QA AUDIT REPORT — BQ

> **Status:** v2.6.7 (2026-12-10). Audit base: `origin/prerelease` @ `b316ecd` (PR #130 ke baad). Auditor: Claude Code (Opus 5.5). Ye report audit ki single source of truth hai; fixes alag se, ek-ek karke. Pichhle audit (2026-11-25, base `7abdd29`) ke findings §4.0 me.

## 0. Audit state (har session ke aakhir me update)

- **Gate 1:** approved (2026-12-03, [DECISIONS.md](DECISIONS.md) D-484). Owner ke jawab:
  - **Scope:** deploy ka raasta poora: `09-gateway` (ST-1, ST-2), `04-logs` (ST-1, ST-4), `07-notify` (ST-1 se ST-4), `27-operations` ka `render.yaml` aur production env (ST-1, ST-4) aur CI. Kernel aur shared packages ka sirf wo hissa jo ye teen services sach me chalati hain. Frontend packages, kernel ke baaki hisse aur planned modules bahar.
  - **Report:** isi file ka naya version; pichhle 11 findings §4.0 ki table me, taaki koi ID dobara na lage.
  - **Docker:** secondary (`bq-infra`), `npm run infra:up -- backend mail`. Integration tests aur gateway ka asli process (built bundle, sirf shell ke nakli env vars, koi env file nahi), Valkey ya Mailpit beech me band karke dependency ki jaanch; ant me bachi `bq_test_*` ki jaanch aur `npm run infra:down`.
  - **Live requests:** kuch nahi: na Render, Atlas, Brevo, asli npm registry, na koi MCP connector. `render.yaml` ka milaan files, Render ke public schema aur [OWNER_TASKS.md](OWNER_TASKS.md) OT-17 me darj settings se.
  - **Mutation:** naya run nahi; CI ke `mutation` job (PR #126, #128, #129, #130) aur 2026-11-30 ke kernel run ke nateeje saboot (§8).
  - **Kram:** baseline, GW, NTF, LOGS, OPS+CI, DOC+TOOL (§3.2).
  - **Security detail:** har finding me poora repro aur asli output report me hi (owner, 2026-12-03). Live abhi band hai (OT-19) aur naya code kabhi deploy nahi hua, isliye koi finding abhi live pe exposed nahi.
  - **Tareeka:** audit me code nahi badalta, sirf ye report (aur rokte waqt HANDOFF). Fix audit ke baad, ek-ek karke, owner ki haan pe, har ek apne PR ke saath (base `prerelease`).
- **Ho chuke modules:** BASE, GW, NTF, LOGS, OPS+CI, DOC+TOOL: sab | **Chalu:** fix ek-ek karke (§10, D-485) | **Audit ka PR:** [#131](https://github.com/Nageshwar1997/Beautinique/pull/131) `prerelease` me merge (`814047f`, 2026-12-03, CI ke 6 checks green). **Fix:** QA-OPS-001 Fixed ([PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132), merge `829f372`, CI ke 6 checks green); QA-Q-13 Fixed ([PR #133](https://github.com/Nageshwar1997/Beautinique/pull/133), merge `5a25a51`, CI ke 6 checks green; merge ke baad `prerelease` ki CI bhi green). **Agla:** QA-Q-12 `27-operations` ST-3 ke saath, aur QA-Q-14 `09-gateway` ST-5 se pehle (abhi nahi). QA-Q-12 aur QA-Q-14 **Fixed** ([PR #169](https://github.com/Nageshwar1997/Beautinique/pull/169), merge `d141829`).
- **Khula:** koi faisla nahi (owner ke jawab D-485 me). Probe databases (`bq_qa_logs`, `bq_qa_notify`, `bq_qa_ntf_caps`) aur Valkey DB 9 audit ke ant me hataye, `npm run infra:down` ke baad `infra:status`: containers none, tunnel band. Bacha `bq_test_locks` tests ka saajha fail-point lock hai (`packages/backend/mongo/test/utils/mongo.ts:93`), jaanbujh ke.
- **Base SHA:** `origin/prerelease` @ `b316ecd`. Audit branch `docs/qa-audit-deploy-path` (`--no-track`) isi se bani. Agle session me: `git log b316ecd..origin/prerelease --oneline`; jo commits `backend/`, `packages/backend/`, `packages/shared/`, `render.yaml`, `scripts/foundation/` ya `.github/` chhoote hain, unke areas dobara dekhne hain.
- **Khule blockers:** koi nahi.

## 1. Project Overview

- **Naam:** Beautinique (BQ). India ka beauty marketplace; R1 me 26 modules ([PROJECT_PLAN.md](PROJECT_PLAN.md) §3).
- **Abhi kya bana hai:** charan 0 (`01-foundation`, `28-packages`), `02-platform` ST-1 se ST-10 (kernel packages), `03-frontend-kit` ST-1 se ST-4 (frontend packages), aur charan 1 ke kadam 1 se 3 (D-478): `09-gateway` ST-1 aur ST-2, `04-logs` ST-1 aur ST-4, `07-notify` ST-1 se ST-4, `27-operations` ST-1 ka code (`render.yaml`, asli deploy baaki) aur ST-4.
- **Deploy ka raasta (architecture):**
  - Live: ek Render web service (`render.yaml`: `bq-live`, audit ke waqt `beautinique-api` (QA-OPS-001); node, free, Singapore, branch `release`), jisme gateway `bundle` mode me logs aur notify ko ek hi Express process me chalata hai (`node --max-old-space-size=256 backend/gateway/dist/main.mjs`). Render Key Value (`bq-live-kv`, audit ke waqt `beautinique-kv`) BullMQ ki queues aur `/wake` ke liye. Logs aur notify ke alag Atlas clusters (OT-18, OT-20). Email live pe Brevo, laptop pe Mailpit; web push `node:crypto` se (RFC 8291, RFC 8292).
  - Laptop: `split` mode; har service apna process (`service-main`), gateway path ke `/api/v1/<service>/` se HTTP pe aage bhejta hai, facade calls signed (SR-071).
  - Bahar se har request pehle gateway ke edge guard se: har app ka apna secret header (`x-beautinique-edge`), asli IP (`GATEWAY_PROXY_HOPS`), request id, 30 s deadline, 100 KB body. Bina secret sirf `GET /health` aur `GET /wake`.
  - Session check, route manifest, CSRF aur rate limits abhi nahi (`09-gateway` ST-3, ST-4); tab tak notify ke routes ka actor `NO_SESSION`, yaani 401 (D-483 (g)).
- **Stack (pinned ya lockfile se):** Node 24.22.3, npm 12.2.3 (D-458), TypeScript 6.0.3, Express ^5.3.0, mongodb ^7.9.1, ioredis ^6.0.0, bullmq ^6.7.8, zod ^4.6.7, Vitest 5.1.1, Turborepo 2.11.13, tsdown 0.23.7, Stryker 10.1.1. Containers: `mongo:8.0.38` (replica set `rs0`), `valkey/valkey:8.1.12`, `axllent/mailpit:v1.34.0`.
- **Code ka size (src, tests ke bina):**

| Workspace                                    | Files | Lines | Test files |
| -------------------------------------------- | ----- | ----- | ---------- |
| `backend/gateway`                            | 18    | 1,485 | 13         |
| `backend/logs`                               | 10    | 713   | 6          |
| `backend/notify`                             | 27    | 3,342 | 11         |
| `render.yaml`                                | 1     | 90    | `scripts/foundation/test/production-env.test.ts` |
| Kernel aur shared (sirf jude hisse scope me) | 114   | ~12,100 | —        |

- **Audit scope:**
  - **Andar:** upar ke teen services, `render.yaml`, production env ki table ([OPERATIONS.md](OPERATIONS.md) §4) aur uska test, `.github/workflows/ci.yml` (jitna in services ko chhoota hai), aur kernel ke jude hisse: `backend-server-kit` (service, actor, client-ip, express, decode), `backend-mongo` (release, collections), `backend-events` (outbox, queues, ticker, dispatcher, jitna notify aur gateway chalate hain), `backend-crypto` (facade signing ka MAC), `backend-config`, `backend-logger`, `shared-contracts` (notify ke routes aur permissions, push hosts).
  - **Bahar:** frontend packages (`03-frontend-kit`); kernel ke baaki hisse; `01-foundation` aur `28-packages` (pichhla audit); planned modules aur subtasks (`09-gateway` ST-3 se ST-5, `04-logs` ST-2, ST-3, ST-5, `07-notify` ST-5 se ST-7, `27-operations` ST-2 aur aage): §7; live par kuch bhi.
- **Environment:** Windows 11 Home 10.0.26300, Git Bash aur PowerShell 7; Node 24.22.3, npm 12.2.3; Docker context `bq-infra` (secondary, Ubuntu Server 26.04.1, SSH tunnel se 127.0.0.1 ke ports); gitleaks local; browser ki zaroorat nahi (scope me UI nahi).

## 2. Overall Testing Summary

Audit poora (2026-12-03). Fix: QA-OPS-001 Fixed ([PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132)), QA-Q-13 Fixed ([PR #133](https://github.com/Nageshwar1997/Beautinique/pull/133)); neeche ki ginti audit ke waqt ki.

| Metric                             | Count |
| ---------------------------------- | ----- |
| Areas                              | 6 (GW, NTF, LOGS, OPS, CI, KRN) + DOC, TOOL, BASE |
| Features                           | 25    |
| Planned test cases                 | 54    |
| Executed                           | 51    |
| Static-only                        | 3     |
| PASS                               | 53    |
| FAIL                               | 1     |
| BLOCKED                            | 0     |
| NOT TESTED                         | 0     |
| NEEDS CLARIFICATION                | 0     |
| NOT IMPLEMENTED (subtasks)         | 18    |
| KNOWN                              | 7     |
| Bugs P0 / P1 / P2 / P3 / P4        | 0 / 0 / 1 / 0 / 0 |
| Confirmed (E1–E3) / Suspected (E4) | 1 / 0 |

## 2a. Baseline: checks aur known issues

**Baseline commands** (2026-12-03, primary, tree `b316ecd`; containers secondary pe; logs scratchpad me):

| Command                                                      | Result                                  | Duration | Note                                                                     |
| ------------------------------------------------------------ | --------------------------------------- | -------- | ------------------------------------------------------------------------ |
| `npm ci --ignore-scripts`                                    | PASS                                    | 140 s    | Lockfile se, 611 packages; 3 moderate (K-5)                              |
| `npm run format:check`                                       | PASS                                    | 17 s     |                                                                          |
| `npx turbo run lint lint:root --force --concurrency=2`       | PASS, 34 / 34                           | 133 s    | Bina cache ke                                                            |
| `npx turbo run typecheck typecheck:root --force --concurrency=2` | PASS, 34 / 34                        | 69 s     | Bina cache ke                                                            |
| `npx turbo run build --force --concurrency=2`                | PASS, 18 / 18                           | 32 s     |                                                                          |
| `npm run docs:check`                                         | PASS                                    | 1 s      | 67 files ki links aur commands                                           |
| `npm run secrets:scan`                                       | PASS                                    | 4 s      | 619 commits, koi leak nahi                                               |
| `npm audit`                                                  | 3 moderate, 0 high                      | 2 s      | Sirf minimatch (K-5); CI ka level high hai                               |
| `npm test -w @beautinique/service-gateway`                   | PASS, 13 files, 66 tests                | 9 s      | Coverage: statements 78.7%, branches 81.1% (entry files `main`, `service-main`, `dev` bina test) |
| `npm test -w @beautinique/service-logs`                      | PASS, 6 files, 34 tests                 | 6 s      | Statements 93.1%, branches 96.8%; int test asli MongoDB pe               |
| `npm test -w @beautinique/service-notify`                    | PASS, 11 files, 146 tests               | 167 s    | Statements 90.8%, branches 84.5%; asli MongoDB, Valkey, Mailpit          |
| `npm test -w @beautinique/backend-server-kit`                | PASS, 13 files, 209 tests               | 5 s      | Statements 99.6%, branches 98.6%                                         |
| `npm test -w @beautinique/backend-mongo`                     | PASS, 12 files, 104 tests               | 33 s     | Statements 100%, branches 99.4%                                          |
| `npm test -w @beautinique/backend-events`                    | PASS, 14 files, 129 tests               | 66 s     | Statements 100%, branches 98%                                            |
| `npm test -w @beautinique/backend-crypto`                    | PASS, 9 files, 75 tests                 | 7 s      | 100% / 100%                                                              |
| `npm test -w @beautinique/backend-config`                    | PASS, 7 files, 78 tests                 | 3 s      | 100% / 100%                                                              |
| `npm test -w @beautinique/backend-logger`                    | PASS, 4 files, 72 tests                 | 3 s      | Statements 99.2%, branches 100%                                          |
| `npm test -w @beautinique/shared-contracts`                  | PASS, 9 files, 135 tests                | 3 s      | 100% / 100%                                                              |
| `npx vitest run` (`scripts/foundation`: `production-env`, `workflows`, `db-release`) | PASS, 31 tests  | 3 s      |                                                                          |

Kisi bhi test log me "skipped" ya "does not answer" nahi: saare int tests asli containers pe chale. `git status` har command ke baad sirf is report aur DECISIONS.md ke saath.

**KNOWN issues:**

| #   | Issue                                                                                                   | Source                                             | Abhi bhi sach?                                                         |
| --- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------- |
| K-1 | Laptop ki notify env files me 5 nayi keys nahi, to `npm run dev` pe notify aur gateway boot nahi hote   | [OWNER_TASKS.md](OWNER_TASKS.md) OT-16             | Haan (owner ka kaam); audit ne gateway sirf shell ke env vars se chalaya |
| K-2 | Naya code kabhi live deploy nahi hua                                                                    | OT-17, OT-18, OT-20, OT-21; TASK 27 ST-1           | Haan                                                                   |
| K-3 | Logs ke database ka release nahi, to boot pe schema ki error line (D-479)                               | [HANDOFF.md](HANDOFF.md) §2 (PR #128)              | Haan; probe me bhi wahi line (§3.3 TC-LOGS)                            |
| K-4 | Routes ka actor `09-gateway` ST-3 tak nahi: notify ke saare routes 401                                  | D-483 (g)                                          | Haan (probe: 401 `UNAUTHENTICATED`)                                    |
| K-5 | `npm audit`: minimatch ke 3 moderate                                                                     | D-472                                              | Haan                                                                   |
| K-6 | Live pe `X-Forwarded-For` ki entries ka naap nahi hua                                                    | [HANDOFF.md](HANDOFF.md) §2 (PR #128)              | Haan; audit me sirf laptop pe nakli headers se                         |
| K-7 | Owner ke alerts ka manual aur Master ki screen nahi                                                      | [testing/MASTER.md](testing/MASTER.md), TASK 07 §9 | Haan (by design, `20-app-master`)                                      |

## 3. Module-wise Testing Status

### 3.1 Inventory

Area codes: `GW` (`09-gateway`), `NTF` (`07-notify`), `LOGS` (`04-logs`), `OPS` (`27-operations`: `render.yaml`, production env), `CI` (`.github/workflows/ci.yml`), `KRN` (kernel aur shared packages ke jude hisse), `DOC` (docs aur code ka milan), `TOOL` (`.claude/` ke pehre), `BASE` (baseline).

| Area | Feature                                                                                       | Task                    | Contract / AC / SR                                       | Existing tests                                                    |
| ---- | --------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------- | ----------------------------------------------------------------- |
| GW   | G1 Composition root: bundle aur split, facades ka graph, SIGTERM                              | 09 ST-1                 | AC-OPERATIONS-1; TASK 09 §3.1                            | `graph`, `lifecycle`, `app`, `split`, `split.int`                 |
| GW   | G2 Edge guard: har app ka secret, open routes, request id, client IP ka header               | 09 ST-2                 | AC-GATEWAY-1, AC-GATEWAY-2; SR-002, SR-003               | `edge`, `config`, server-kit `client-ip`                          |
| GW   | G3 `/wake`: CORS, network ki seema                                                            | 09 ST-2                 | AC-GATEWAY-10; SR-089                                    | `wake`                                                            |
| GW   | G4 Deadline 30 s, body 100 KB, `/health`, `/ready`, chhota 404                                | 09 ST-2                 | AC-GATEWAY-7; SR-007, SR-105                             | `deadline`, `app`                                                 |
| GW   | G5 Production me fakes pe boot rok                                                            | 09 ST-2                 | SR-102                                                   | `app`, notify `config`                                            |
| GW   | G6 Split ka forward aur signed facade calls                                                   | 09 ST-1                 | SR-071                                                   | `forward`, `split.int`                                            |
| GW   | G7 Process ki queues, ticker, dead letters aur unke alerts                                    | 07 ST-4 (gateway hissa) | D-483 (g); OPERATIONS §7                                 | `jobs`, `jobs.int`, `alerts`                                      |
| NTF  | N1 Email transport (Brevo, inbox) aur templates                                               | 07 ST-1                 | AC-NOTIFY-5; SR-012, SR-073, SR-102                      | `transport`, `templates`, `config`                                |
| NTF  | N2 Codes ka email aur din ki chhat                                                            | 07 ST-2                 | AC-NOTIFY-3, AC-NOTIFY-4; SR-015, SR-092                 | `caps`, `facade`, `service.int`                                   |
| NTF  | N3 Queue wale emails: record, job, ticker, dobara koshish                                     | 07 ST-2                 | AC-NOTIFY-8                                              | `service.int`, `inbox.int`                                        |
| NTF  | N4 In-app inbox aur saajhe boxes                                                              | 07 ST-3                 | SR-033, SR-099; contracts `notifyRoutes`                 | `routes.int`, `inbox.int`                                         |
| NTF  | N5 Alert device, web push, `raiseAlert`, `resolveAlert`, roz ka test push                     | 07 ST-4                 | SR-072, SR-074, SR-078, SR-101                           | `alerts.int`, `webpush`, `push-transport`, `routes.int`           |
| LOGS | L1 `append`, gzip chunks, TTL                                                                 | 04 ST-1                 | AC-LOGS-1, AC-LOGS-2; SR-077                             | `line`, `chunks`, `service.int`                                   |
| LOGS | L2 SR-105 ki ginti (rejected requests, `/wake`)                                               | 04 ST-1                 | SR-105                                                   | `rejected`                                                        |
| LOGS | L3 Release aur boot pe fingerprint                                                            | 04 ST-1                 | D-400, D-479                                             | `service.int`, mongo `release.int`, foundation `db-release`       |
| LOGS | L4 `/health` aur `/ready`                                                                     | 04 ST-4                 | AC-LOGS-5                                                | `health`                                                          |
| OPS  | O1 `render.yaml` Blueprint                                                                    | 27 ST-1                 | TASK 27 §3.1; OPERATIONS §3 niyam 2; D-480, D-481        | foundation `production-env`                                       |
| OPS  | O2 Live env keys ki table aur `.env.example` ka PRODUCTION hissa                              | 27 ST-4                 | OPERATIONS §4; D-441, D-430                              | foundation `production-env`, har service ka `config`              |
| CI   | C1 `ci.yml`: containers, mutation job, `check`                                                | 01, 02 ST-10            | AC-FOUNDATION-4 se 8                                     | foundation `workflows`                                            |
| KRN  | K1 `backend-server-kit`: service, actor, client-ip, express, decode                           | 02 ST-5                 | SR-003, SR-036                                           | server-kit ke tests                                               |
| KRN  | K2 `backend-mongo`: release, collections                                                      | 02 ST-6                 | D-400                                                    | mongo ke tests                                                    |
| KRN  | K3 `backend-events`: outbox, queues, ticker, dispatcher                                       | 02 ST-7                 | AC-OPERATIONS-1                                          | events ke tests                                                   |
| KRN  | K4 `backend-crypto` ka MAC aur facade signing                                                 | 02 ST-8                 | SR-071                                                   | crypto ke tests                                                   |
| KRN  | K5 `shared-contracts`: notify ke routes, permissions, push hosts                              | 07 ST-3, ST-4           | D-483 (4)                                                | `services-notify`                                                 |

### 3.2 Module charters (kram)

0. **BASE:** root checks (install, format, lint, typecheck, build, docs, secrets, audit) aur scope ke saare tests, containers ke saath.
1. **GW (+ K1, K4):** har route bina secret, galat secret, doosri app ka secret, secret badalte waqt do values; jhoothe `X-Forwarded-For` aur `x-beautinique-client-ip`, IPv6 /64; `/wake` ki CORS (anjaan, `null`, milte-julte origins), seema (31vi ping, `many` ka bucket, 10,000 networks); 100 KB body (bina `Content-Length`, chunked), 30 s deadline aur der se aaya jawab; `/health`, `/ready` aur 404 ka roop aur headers; production me fakes pe boot rok; split ka forward (path traversal, headers ka chhanna, signature, replay); SIGTERM; process ke alerts jab notify na ho.
2. **NTF (+ K3, K5):** templates me escape, CRLF aur link; Brevo ka jawab har status pe, redirect, timeout, key ya address galti ke sandesh me; din ki chhat ek saath bheje emails pe (race), IST din ka badalna, 80% ki chetavni ek baar; code kahin save na ho (record, log, job); queue ke emails ka dobara koshish aur ek record; inbox ka IDOR, cursor, `limit` ki seemaayein, saajhe box ka "padha"; push endpoint ki allowlist, `gone` pe delete, alert ki dohraav ki rok, raat ka niyam, aakhri device ka `alertPush.lost`; Valkey ya Mailpit band ho to kya hota hai.
3. **LOGS (+ K2):** line me SR-077 ke fields aur personal data; chunk 60 s ya 1,000 lines, TTL, likhna fail ho to dobara, buffer ki 10,000 ki seema; SR-105 ki ginti ki seema aur Map ki seema; release ka fingerprint aur bina release boot; `/health` aur `/ready` jab Mongo ya Redis band ho.
4. **OPS + CI:** `render.yaml` OPERATIONS §3 niyam 2, D-480 aur D-481 (naam, purani service ka apnana) se; har live key table me aur har table key `render.yaml` me; secrets `sync: false`; build filter; `ci.yml` ke jobs aur pehre.
5. **DOC + TOOL:** TASK, ACCEPTANCE, OPERATIONS, HANDOFF aur code ka milan; `.claude/settings.json` ke pehre naye services ki env files pe.

### 3.3 Test cases aur nateeje

`Exec` = chala ke (existing tests, scratchpad ke probe, asli process, local containers); `Static` = code padh ke. Har module ke baad bharega.

GW ke probes asli process pe: `backend/gateway/dist/main.mjs`, `NODE_ENV=production`, `bundle`, `GATEWAY_PROXY_HOPS=1`, do app (`customer`, `master` ke do secret), har secret har run me random, MongoDB aur Valkey secondary pe (alag databases `bq_qa_*`, Valkey DB 9), aur ek preload jo 127.0.0.1 ke bahar har connection rokta hai (koi request bahar nahi gayi). Scripts: scratchpad `probe/gw-probe.mjs`, `probe/gw-probe2.mjs`.

| TC         | Feature | Kya jaancha                                                                                                   | Status | Kaise                        | Bug / Note                                                        |
| ---------- | ------- | ------------------------------------------------------------------------------------------------------------- | ------ | ---------------------------- | ----------------------------------------------------------------- |
| TC-GW-001  | G2      | Bina secret `/api/*`, `/ready`, anjaan path: 403, 0 bytes, `no-store`                                         | PASS   | Exec                         | AC-GATEWAY-1, SR-105                                              |
| TC-GW-002  | G2      | Galat secret (aakhri akshar badla) aur do baar bheja header: 403                                              | PASS   | Exec                         |                                                                   |
| TC-GW-003  | G2      | Har app ka apna secret, aur badalte waqt purana bhi (`master` ke do): `/ready` 200                            | PASS   | Exec                         |                                                                   |
| TC-GW-004  | G2      | `HEAD /health`, `/Health`, `/health/`: 403 (open routes sirf exact `GET`)                                     | PASS   | Exec                         | QA-Q-12 (HEAD wale monitors)                                      |
| TC-GW-005  | G2      | Bahar se aaya `x-beautinique-client-ip` badal jaata hai                                                       | PASS   | Exec                         | Alag header ke 31 pings, ek network: 31vi 429                     |
| TC-GW-006  | G2      | `X-Forwarded-For` ki left entries jhoothi, hops 1: Render ki (aakhri) entry gini                              | PASS   | Exec                         | AC-GATEWAY-2                                                      |
| TC-GW-007  | G2      | App ke secret ke saath ek hop aur: aakhri se pehli entry gini                                                 | PASS   | Exec                         |                                                                   |
| TC-GW-008  | G2      | IPv6: ek /64 ke do address ek network, doosra /64 alag                                                        | PASS   | Exec                         |                                                                   |
| TC-GW-009  | G2      | Request id: safe wala wapas, `<script>` aur 300 akshar wala naya UUID                                         | PASS   | Exec                         |                                                                   |
| TC-GW-010  | G3      | `/wake` app ke origin se: 204, CORS, `Vary: Origin`, `no-store`, cookie aur credentials nahi                  | PASS   | Exec                         | AC-GATEWAY-10                                                     |
| TC-GW-011  | G3      | Anjaan, `null`, `/` wala aur bade akshar wala origin: CORS header nahi                                        | PASS   | Exec                         |                                                                   |
| TC-GW-012  | G3      | `POST` aur `OPTIONS /wake` bina secret: 403                                                                   | PASS   | Exec                         |                                                                   |
| TC-GW-013  | G3      | Ek network ki 31vi ping 429 aur `Retry-After`, bina body; doosra network 204                                  | PASS   | Exec                         | SR-089                                                            |
| TC-GW-014  | G4      | `Content-Length` 200 KB: 413 ek roop me                                                                       | PASS   | Exec                         | AC-GATEWAY-7                                                      |
| TC-GW-015  | G4      | Chunked 200 KB aur adhoora JSON: route body padhne se pehle 401 deta hai                                      | PASS   | Exec                         | Body ka parser ST-3 ke baad dobara (§8)                           |
| TC-GW-016  | G4      | 30 s ki deadline aur der se aaya jawab                                                                        | PASS   | Exec (unit `deadline.test`)  | Asli process me koi route der nahi karta (sab 401 turant)         |
| TC-GW-017  | G4      | `/health` 200 `ok`, `x-powered-by` aur version nahi; `/ready` me host aur version nahi                        | PASS   | Exec                         |                                                                   |
| TC-GW-018  | G4      | 401 aur 404 ek roop me, `requestId`, stack nahi, `private, no-store`                                          | PASS   | Exec                         | AC-GATEWAY-9 ka bana hissa                                        |
| TC-GW-019  | G5      | Live pe push `fake` ya email `inbox`: exit 1, sandesh me SR-102                                               | PASS   | Exec                         | SR-102                                                            |
| TC-GW-020  | G1      | Live pe `GATEWAY_MODE=split`: exit 1                                                                          | PASS   | Exec                         |                                                                   |
| TC-GW-021  | G2      | Galat config (chhota secret, anjaan app, ek value do baar, Brevo key ka prefix, VAPID ki galat jodi): exit 1, kisi log line me koi value nahi | PASS | Exec | Har case me secrets ki ginti 0 |
| TC-GW-022  | G2      | Live pe `http://` origin: boot hota hai                                                                       | PASS   | Exec                         | QA-Q-13 (hardening); Fixed ([PR #133](https://github.com/Nageshwar1997/Beautinique/pull/133)): ab boot rukta hai                                               |
| TC-GW-023  | G1      | Valkey boot pe band: process sunta hai, `/ready` me `redis: down`                                             | PASS   | Exec                         | AC-LOGS-5                                                         |
| TC-GW-024  | G1      | Valkey beech me band: `/ready` 503, `/health` 200, `/wake` 204; chalu hone ke 2 s baad `ok`, process zinda     | PASS   | Exec                         | 23 s me 42 error lines (§6)                                       |
| TC-GW-025  | G1      | SIGTERM: chalte requests, `stop()` ulte kram me, 25 s                                                         | PASS   | Exec (unit `lifecycle.test`) | Windows pe asli SIGTERM nahi jaata (Node `kill` seedha band karta hai); Linux pe nahi chala (§8) |
| TC-GW-026  | G6      | Split: forward, signed facade call, doosri key pe 401                                                         | PASS   | Exec (`split.int`, asli fork) + Static | `signing.ts`: 60 s window, nonce yaad                    |
| TC-GW-027  | G7      | Process ke ops alerts notify tak; notify na ho to log line                                                    | PASS   | Exec (`jobs.int`, `alerts.test`) |                                                               |
| TC-GW-028  | G1      | Facades ka graph, chakkar pe boot ruke                                                                        | PASS   | Exec (`graph.test`)          |                                                                   |

NTF: existing 146 tests (asli MongoDB, Valkey, Mailpit) aur scratchpad `probe/ntf-probe.mjs` (asli MongoDB pe `bq_qa_ntf_caps`, network ka pehra). Notify ke routes abhi 401 (K-4), isliye routes ki access, IDOR aur inbox `routes.int` ke injected actor se.

| TC         | Feature | Kya jaancha | Status | Kaise | Bug / Note |
| ---------- | ------- | ----------- | ------ | ----- | ---------- |
| TC-NTF-001 | N2 | Din ki chhat pe 40-40 ek saath reservations (chhoti seemaayein: din 30, OTP ke 6, `other` 10, `alert` 2): `other` 10, `money` 14 (non-OTP 24), `alert` 2, `otp` 4, kul 30; koi line upar nahi | PASS | Exec (probe, asli MongoDB) | AC-NOTIFY-3 |
| TC-NTF-002 | N2 | 80% ki chetavni sirf ek reservation pe (`warned` 1, `warnedAt` ek baar) | PASS | Exec | D-483 (1) |
| TC-NTF-003 | N2 | IST din: 18:29:59.999Z pehla din, 18:30Z agla; 31 Dec ka agla 1 Jan | PASS | Exec | D-482 |
| TC-NTF-004 | N2 | Code ka email: code record, log ya job me nahi; provider 429/402/5xx pe 503, 4xx pe 500 aur jagah wapas | PASS | Exec (`facade`, `service.int`) + Static (`email/codes.ts`) | AC-NOTIFY-4, SR-015 |
| TC-NTF-005 | N2 | `sendCode` ka input: `browser` sirf akshar, ank aur space (link nahi ban sakta) | PASS | Static (`facade.ts:32-52`) + Exec (`facade.test`) | SR-012 |
| TC-NTF-006 | N1 | Templates: escape, subject me line break nahi, kisi hisse me link nahi | PASS | Exec (`templates.test`) + Static (`templates/template.ts:45-95`) | AC-NOTIFY-5, SR-073 |
| TC-NTF-007 | N1 | Brevo ka jawab har status pe, redirect nahi, 10 s; galti ke sandesh me key ya address nahi | PASS | Exec (`transport.test`) | |
| TC-NTF-008 | N3 | Queue ke emails: 429/5xx pe sirf queue se dobara, job id = record id | PASS | Exec (`service.int`, `inbox.int` asli Mailpit) | AC-NOTIFY-8 |
| TC-NTF-009 | N4 | Inbox: kisi aur ka item 404, permission ke bina box 403, cursor aur `limit` 1 se 50 | PASS | Exec (`routes.int`) + Static (`routes.ts`, server-kit `run-route.ts:136-227`) | SR-033 |
| TC-NTF-010 | N5 | Push endpoint ki allowlist: 20 URL (http, port, userinfo, `host.evil`, `#@`, `\\@`, trailing dot, IDN, loopback, metadata IP, milte-julte subdomain): sirf chaar asli hosts maane | PASS | Exec (probe) | SR-072 |
| TC-NTF-011 | N5 | Web push: RFC 8291 ka example, VAPID signature, 404/410 pe delete, alert ki dohraav ki rok, raat ka niyam | PASS | Exec (`webpush`, `push-transport`, `alerts.int`) | SR-074, SR-101 |
| TC-NTF-012 | N5 | Alert device sirf session ke `deviceId` se, boxes sirf permission se | PASS | Static (`routes.ts`) + Exec (`routes.int`) | |
| TC-NTF-013 | N6 | Live config: fake push, inbox email, galat key prefix, VAPID ki galat jodi pe boot ruke, value na chhape | PASS | Exec (TC-GW-019, TC-GW-021) | SR-102 |

LOGS: existing 34 tests aur `probe/logs-probe.mjs` (release `bq_qa_logs` pe, phir production boot). OPS, CI, DOC, TOOL: existing tests aur files.

| TC          | Feature | Kya jaancha | Status | Kaise | Bug / Note |
| ----------- | ------- | ----------- | ------ | ----- | ---------- |
| TC-LOGS-001 | L3 | Release: validators, `log_chunks` ka `startAt` pe 180 din ka TTL, fingerprint; uske baad boot pe schema ki error line nahi | PASS | Exec (probe) | D-400, AC-LOGS-2 |
| TC-LOGS-002 | L3 | Bina release boot: error line (K-3), process chalu, `/ready` phir bhi `mongo:logs: ok` | PASS | Exec (probe) | QA-Q-14 |
| TC-LOGS-003 | L1 | Line me SR-077 ke fields; raw URL, query aur personal data nahi | PASS | Exec (`line.test`) | AC-LOGS-1 |
| TC-LOGS-004 | L1 | 60 s ya 1,000 lines pe gzip chunk, UTC, likhna fail ho to agla flush, 10,000 lines ki seema | PASS | Exec (`chunks.test`, `service.int`) | AC-LOGS-2 |
| TC-LOGS-005 | L2 | SR-105 ki ginti har IP aur minute, Map ki seema | PASS | Exec (`rejected.test`) | SR-105 |
| TC-LOGS-006 | L4 | `/health` 200 jab Redis band; `/ready` me band hissa | PASS | Exec (TC-GW-023, TC-GW-024; `health.test`) | AC-LOGS-5 |
| TC-OPS-001  | O1 | `render.yaml` ke naam aur D-481 / OPERATIONS §3 niyam 2 | FAIL | Static | QA-OPS-001 (Fixed, [PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132): ab `production-env.test` jaanchta hai) |
| TC-OPS-002  | O1 | Baaki settings: free, Singapore, `release`, `checksPass`, build filter, start `node --max-old-space-size=256`, `/health`, 30 s, KV `noeviction` aur `ipAllowList: []` | PASS | Exec (`production-env.test`) + Static | |
| TC-OPS-003  | O2 | Har live key table me, table ki har key `render.yaml` me, secrets `sync: false`, koi value nahi | PASS | Exec (`production-env.test`) | OPERATIONS §4 |
| TC-OPS-004  | O1 | Render jaisa build aur start: turbo build, phir `backend/gateway/dist/main.mjs` | PASS | Exec (baseline build; saare probes isi file pe) | |
| TC-CI-001   | C1 | `ci.yml`: `infra:up -- backend mail`, mutation job sirf PR pe, `check` saare jobs pe | PASS | Exec (`workflows.test`) + Static | |
| TC-DOC-001  | —  | HANDOFF aur TASK 04, 07, 09, 27 ke "Ho gaya" aur code (files, routes, keys) | PASS | Static | Sirf QA-OPS-001 wala farq |
| TC-TOOL-001 | —  | `.claude/settings.json`: `Read(//**/.env.*)` aur `Edit(//**/.env.*)` naye `backend/*` ki env files pe bhi | PASS | Static | |

## 4. Bug Report

### 4.0 Pichhle audit ke findings (2026-11-25, base `7abdd29`)

Saare 11 fix ho chuke (PR #107, 2026-11-25); poora detail git history me (is file ka v1.2.5). ID dobara use nahi hote.

| ID          | Title                                                                                     | Severity | Status |
| ----------- | ----------------------------------------------------------------------------------------- | -------- | ------ |
| QA-PKG-001  | Workflow publish that fails midway leaves the published versions untagged for good        | P2       | Fixed  |
| QA-PKG-002  | verify's secret check misses this project's own secret shapes in packed files             | P2       | Fixed  |
| QA-PKG-003  | Laptop publish of a named package goes out while the internal version it needs is not on npm | P3    | Fixed  |
| QA-FND-001  | The root typecheck does not cover .github/scripts, though the task says it does           | P3       | Fixed  |
| QA-TOOL-001 | Claude's deny rules miss .env.\* variants that CLAUDE.md says are blocked                 | P3       | Fixed  |
| QA-PKG-004  | republish leaves a new CHANGELOG.md behind after a lockfile failure, while saying the files are back | P3 | Fixed |
| QA-FND-002  | A critical coverage glob that matches no file passes silently (fail-open)                 | P4       | Fixed  |
| QA-FND-003  | infra.int test and infra:down leave an anonymous /data/configdb volume each run           | P4       | Fixed  |
| QA-FND-004  | The tracked-env-file guard is case sensitive (.ENV, .Env.Production pass)                 | P4       | Fixed  |
| QA-PKG-005  | The tests' network guard stops TLS but not plain TCP or HTTP connections                  | P4       | Fixed  |
| QA-DOC-001  | Task docs contradict the code and each other on provenance and on the ST-8 real runs      | P4       | Fixed  |

### 4.1 Is audit ke findings

### [QA-OPS-001] render.yaml names a new web service and Key Value, while the project adopts the suspended bq-live and bq-live-kv

**Module:** 27-operations | **Feature:** O1 `render.yaml` | **Task/Doc:** TASK 27 ST-1, §3.1 niyam 5; D-480, D-481; OPERATIONS §3 niyam 2
**Severity:** P2 (docs aur Blueprint aapas me ulte; Blueprint lagane pe doosri web service ban sakti hai, D-056 ke khilaaf) | **Priority:** Medium (pehle deploy se pehle) | **Status:** Fixed ([PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132), 2026-12-03)
**Testing Type:** Configuration, docs | **Evidence level:** E3 | **Reproducibility:** Always | **Environment:** static (live ko haath nahi, D-484)
**Description:** D-481 (2026-12-02) ne tay kiya ki naya project purani suspended Render web service `bq-live` aur Key Value `bq-live-kv` apnata hai, aur OPERATIONS §3 niyam 2 aur OT-17 yahi kehte hain. Par `render.yaml`, TASK 27 §3.1 niyam 5 aur `production-env` ka test naye naam `beautinique-api` aur `beautinique-kv` rakhte hain.
**Steps to Reproduce:**
1. `grep -n 'name:' render.yaml` → `7: name: beautinique-api`, `54: name: beautinique-kv` (`fromService`), `84: name: beautinique-kv`.
2. `docs/OPERATIONS.md:65`: "Render ki web service purane project wali `bq-live` (`https://bq-live.onrender.com`) aur Key Value `bq-live-kv`; abhi suspend, pehle deploy pe naye code ki settings ke saath resume (D-481)".
3. `docs/tasks/27-operations/TASK.md:28` (§3.1 niyam 5, D-480): "web service `beautinique-api` ... aur Key Value `beautinique-kv`".
4. `docs/OWNER_TASKS.md:15` (OT-17 (3)): "Blueprint (`render.yaml`) tabhi jab pakka ho ki wo purani service ko apnata hai (D-481)".
**Expected Result:** Ek hi naam har jagah: D-481 (baad ka faisla) ke hisaab se `bq-live` aur `bq-live-kv`, ya docs me saaf ki Blueprint pehle deploy pe nahi lagega (source: D-481, D-056, OPERATIONS §3 niyam 2).
**Actual Result:** `render.yaml`, TASK 27 aur test me `beautinique-*`; OPERATIONS, OT-17 aur D-481 me `bq-live*`.
**Evidence:** upar ke kadmon ke grep (2026-12-03, base `b316ecd`).
**Root Cause:** D-480 ne `render.yaml` naye naamon ke saath banaya; usi din D-481 ne purani service apnane ka faisla kiya aur OPERATIONS §3 niyam 2 aur OT-17 badle, par `render.yaml`, TASK 27 §3.1 niyam 5 aur test nahi badle. Asar: Render Blueprint service ko naam se pehchaanta hai (Claude ki samajh; Render ke docs is audit me nahi khole, isliye E3), to Blueprint lagane pe naya `beautinique-api` ban sakta hai: doosri free web service (D-056), alag address jo apps ki CSP ke `/wake` URL (OPERATIONS §3 niyam 3) se mel nahi khata, aur `GATEWAY_REDIS_URL` naye `beautinique-kv` se.
**Affected Files:** `render.yaml:7`, `render.yaml:54`, `render.yaml:84`, `docs/tasks/27-operations/TASK.md:28`, `docs/OPERATIONS.md:65`, `scripts/foundation/test/production-env.test.ts` (naam ki jaanch)
**Recommended Fix:** owner ka faisla (D-485): `render.yaml` me live ke naam `bq-live` (web service ka `name`) aur `bq-live-kv` (Key Value ka `name` aur `fromService`), saath me TASK 27 §3.1 niyam 5 aur test; Render pe naam nahi badlenge.
**Fix route:** chhota fix, ek PR (base `prerelease`): `render.yaml`, TASK 27, test; mutation zaroori nahi.
**Regression Risk:** Low.
**Regression test to add:** `production-env.test.ts`: web service aur Key Value ke naam OPERATIONS §3 niyam 2 ke naam se milein.
**Owner decision:** 2026-12-03, D-485: `render.yaml` me live ke naam `bq-live` aur `bq-live-kv`; Render pe naam nahi badlenge.
**Fix:** [PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132) (branch `fix/render-live-names`, base `prerelease`): `render.yaml` me web service `bq-live` aur Key Value `bq-live-kv` (`fromService` samet); `scripts/foundation/src/production-env.ts` me `liveServiceNames` (OPERATIONS §3 niyam 2 se dono naam) aur `blueprintNameProblems`, jo `productionEnvProblems` (CI ka test) me jude; TASK 27 §3.1 niyam 5 aur OT-17 (3). Render pe kuch nahi badla. **Retest:** `production-env.test.ts` 18 / 18; purane `render.yaml` pe naye tests 2 fail (`web.name is "beautinique-api", not "bq-live"`, `keyvalue.name is "beautinique-kv", not "bq-live-kv"`), naye pe pass. Blueprint ki asli pehli sync OT-17 ke din.

## 5. Security Findings

Is audit me koi security finding nahi. QA-Q-12 aur QA-Q-13 sirf hardening ke sawal (§9); QA-Q-13 Fixed ([PR #133](https://github.com/Nageshwar1997/Beautinique/pull/133)).

**Jo controls PASS hue (Exec):** har app ka apna edge secret, constant-time milaan, badalte waqt do values, bina secret sirf exact `GET /health` aur `GET /wake`, baaki 403 bina body (SR-002, SR-105); asli IP sirf trusted hops se, bahar ka client-ip header badalta hai, IPv6 /64 (SR-003); `/wake` ki CORS sirf exact origins, credentials kabhi nahi, network ki seema (SR-089); 100 KB body pe 413, ek roop ke errors bina stack (SR-007, SR-077); live pe fakes aur split pe boot ruke (SR-102); config ki galti me koi value log me nahi; push sirf chaar hosts pe, 20 chakma wale URL mana (SR-072); din ki chhat race me bhi paar nahi (AC-NOTIFY-3); code kahin save nahi (SR-015, tests). Probes ke dauraan network ke pehre ne 127.0.0.1 ke bahar koi koshish nahi pakdi.

## 6. Performance Findings

Koi finding nahi. Note: Valkey beech me band ho to gateway har queue worker aur client ke reconnect pe line likhta hai: 23 s me 42 error ya warn lines (TC-GW-024), sirf stdout; lambe outage me Render ke logs bharte hain, par koi database ya bahar ka call nahi. Notify ke int tests sabse lambe (167 s).

## 7. Integration Issues

| Raasta | Halat | Dependency band ho to |
| ------ | ----- | --------------------- |
| App (Vercel) → gateway edge → services (bundle) | PASS (Exec, asli process) | — |
| Gateway → Valkey (queues, `/ready`) | PASS (Exec) | `/ready` 503, `/health` 200, `/wake` 204, chalu hone ke 2 s baad theek |
| Gateway → logs, notify (bundle me function call) | PASS (Exec) | Mongo ka hissa `/ready` me |
| Gateway ↔ service process (split, signed HTTP) | PASS (`split.int`) | 503 ek roop me (`forward.test`) |
| Notify → Brevo | PASS (fake transport ke tests); asli Brevo nahi (D-484) | 429/402/5xx/timeout ke raaste tests me |
| Notify → Mailpit (laptop) | PASS (`inbox.int`, `service.int`) | — |
| Notify → push services | PASS (allowlist probe, `push-transport.test`); asli push host nahi | 404/410 delete, 429/5xx queue |
| Logs ka release → Atlas | PASS (local MongoDB pe probe); asli Atlas nahi (OT-18) | Bina release: error line, `/ready` ok (QA-Q-14) |
| Render Blueprint → services | QA-OPS-001 Fixed ([PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132)); asli sync OT-17 ke din | — |

**NOT IMPLEMENTED** (planned, bug nahi): `09-gateway` ST-3 se ST-5 (session, manifest, CSRF, rate limits, request logs), `04-logs` ST-2, ST-3, ST-5, `07-notify` ST-5 se ST-7, `27-operations` ST-2, ST-3, ST-5 se ST-11, aur ST-1 ka asli deploy.

## 8. Missing Test Coverage

| Module | Scenario | Kyun zaroori | Test type |
| ------ | -------- | ------------ | --------- |
| 09-gateway | Asli SIGTERM Linux process pe (chalte requests, leases, 25 s) | Render Linux hai; Windows pe asli SIGTERM nahi jaata | Integration (CI Linux) |
| 09-gateway | `main.ts`, `service-main.ts`, `dev.ts` (coverage 78.7% inhi ki wajah) | Boot ke raaste sirf probes se | Integration |
| 09-gateway | 30 s deadline asli process me, aur chunked body ka parser limit | Abhi har route 401 turant deta hai | ST-3 ke saath |
| 04-logs | `/ready` jab database release ke schema pe nahi | QA-Q-14 | Unit |
| 27-operations | Web service aur Key Value ke naam OPERATIONS se milein | QA-OPS-001; juda ([PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132)) | Unit |

Mutation: naya run nahi (D-484). Kernel ki badli lines ke pichhle `mutation:changed` runs aur CI ke `mutation` job ke nateeje (0 bache) HANDOFF §2 me darj hain; is audit ne unhe dobara nahi chalaya.

## 9. Questions and Unverified Assumptions

| Q-ID | Sawal | Kyun zaroori | Evidence | Claude ki recommendation | Owner ka jawab |
| ---- | ----- | ------------ | -------- | ------------------------ | -------------- |
| QA-Q-12 | Uptime monitor (`27-operations` ST-3, UptimeRobot) `HEAD /health` bheje to gateway 403 deta hai (open routes sirf exact `GET`); kya monitor ka method `GET` tay karein? | Soye server pe bahar ka alert yahi hai (OPERATIONS §7 niyam 5); galat 403 pe jhootha "down" | E4: TC-GW-004 (`backend/gateway/src/edge.ts:26-30`, `:90`); monitor ka default method provider ke docs se nahi jaancha | ST-3 me monitor `GET /health` pe, ya open routes me `HEAD /health`; abhi badlav nahi | Salah maani (D-485): `HEAD /health` bhi khula, `27-operations` ST-3 ke saath **Fixed** ([PR #169](https://github.com/Nageshwar1997/Beautinique/pull/169), merge `d141829`). |
| QA-Q-13 | Live config `GATEWAY_APP_ORIGINS` me `http://` origin bhi maan leta hai | Live apps sirf https (OPERATIONS §3 niyam 3); galti se http origin ko `/wake` ki CORS milti | TC-GW-022; `backend/gateway/src/config.ts:63-67` (`isOrigin`; audit ke waqt `:55-59`); fix `:135-163` (`liveOriginProblems`, `loadGatewayConfig`) | Production me sirf `https:` (hardening); `/wake` me na credentials na data, to asar chhota | Salah maani (D-485): live pe sirf `https:`, apne chhote PR me. **Fixed** ([PR #133](https://github.com/Nageshwar1997/Beautinique/pull/133)) |
| QA-Q-14 | Logs ka database release ke schema pe na ho to boot sirf error line deta hai aur `/ready` me `mongo:logs: ok` rehta hai; kya `/ready` me ye dikhe? | Gateway ST-5 ke baad lines bina release ke bina TTL wali collection me ja sakti hain (D-250 ki umar) | TC-LOGS-002; `backend/logs/src/service.ts:83-90` | `/ready` me `mongo:logs` ki jagah schema ki halat bhi, ya ST-5 se pehle `append` release ke bina na likhe; abhi badlav nahi (latent) | Salah maani (D-485): `/ready` me schema ki halat, `09-gateway` ST-5 se pehle **Fixed** ([PR #169](https://github.com/Nageshwar1997/Beautinique/pull/169), merge `d141829`). |

## 10. Recommended Fixing Order

Har fix audit ka PR `prerelease` me jaane ke baad, `origin/prerelease` se nayi branch pe, owner ki haan pe, apne PR me (D-484).

1. **QA-OPS-001** (D-485), **Fixed** ([PR #132](https://github.com/Nageshwar1997/Beautinique/pull/132)): pehle live deploy (OT-17) se pehle, ek chhota PR: `render.yaml` me `bq-live` aur `bq-live-kv`, TASK 27 §3.1 niyam 5, aur `production-env` ke test me naamon ki jaanch (OPERATIONS §3 niyam 2 se milaan).
2. **QA-Q-13** (D-485), **Fixed** ([PR #133](https://github.com/Nageshwar1997/Beautinique/pull/133)): gateway ka chhota PR, live pe sirf `https:` origins.
3. **QA-Q-12** (D-485), **Fixed** ([PR #169](https://github.com/Nageshwar1997/Beautinique/pull/169), merge `d141829`): open routes me `HEAD /health`, ST-3 se pehle hi.
4. **QA-Q-14** (D-485), **Fixed** ([PR #169](https://github.com/Nageshwar1997/Beautinique/pull/169), merge `d141829`): `/ready` me `schema:logs`, aur owner ki haan se audit me bhi `schema:audit`.

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                  |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0 se v1.2.5 | 2026-11-25 | Pichhla audit (base `7abdd29`): `28-packages` + CI aur `01-foundation` + TOOL + DOC, 52 test cases, 11 findings (P2 2, P3 4, P4 5), saare fix (§4.0); poora itihaas git me (D-442).                     |
| v2.1.1 se v2.6.5 | 2026-12-03 | Naya audit, deploy ka raasta (base `b316ecd`, D-484): Gate 1 ke jawab, overview, inventory aur charters; pichhle findings §4.0 ki table me. Baseline (saare checks aur 1,079 tests green) aur GW (28 test cases asli process pe, sab PASS, koi bug nahi; §9 me QA-Q-12, QA-Q-13). NTF (13 test cases, sab PASS: chhat ki race, IST din, push hosts ki allowlist), LOGS (6, sab PASS; QA-Q-14), OPS+CI (5: QA-OPS-001, P2), DOC+TOOL (2, PASS); §2, §5 se §10 bhare; v2.6.1. Kul 54 test cases: 53 PASS, 1 FAIL. Owner ke faisle (D-485): QA-OPS-001 me `render.yaml` ke naam `bq-live` aur `bq-live-kv`, QA-Q-12 se QA-Q-14 salah ke hisaab se; §10 ka kram. Audit ka PR #131 merge (`814047f`); QA-OPS-001 Fixed (PR #132: `render.yaml` me `bq-live` aur `bq-live-kv`, `production-env` ke test me naamon ki jaanch). PR #132 merge (`829f372`); QA-Q-13 Fixed (PR #133: live pe `GATEWAY_APP_ORIGINS` ka `http://` origin boot rokta hai; §9 me uske saboot ki lines nayi). PR #133 merge (`5a25a51`, CI green). |
| v2.6.6 se v2.6.7 | 2026-12-10 | QA-Q-12 aur QA-Q-14 **Fixed** ([PR #169](https://github.com/Nageshwar1997/Beautinique/pull/169), merge `d141829`); audit ka `/ready` bhi (owner, D-485). PR #169 merge (`d141829`). |
