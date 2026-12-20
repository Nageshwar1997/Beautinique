# TASK 27: operations (deploy, jagana, backup aur release)

> **Status:** v1.0.33 (2026-12-20). Halat: implementation; ST-7 ka code branch `feat/operations-weekly-check` pe (D-526); ST-5 ho gaya (PR #212, D-524); ST-6 ho gaya (PR #213, `f4ab1c4`, D-525: `npm run memory:measure`, judge wali 0.4 pe chaaron halat `Pass`); ST-3 ka code release #211 se live (D-523), cron-job.org ke minute 16 aur 19 (D-523 niyam 6), unke pehle runs safal, baaki OT-32 me 2026-12-21 ke poore din ki jaanch; ST-4 ho gaya (PR #128, D-480); ST-2 (Vercel ka template) ho gaya, branch `feat/app-master-shell` pe (D-505); ST-1: Render pe pehla deploy ho gaya (2026-12-04, `f7a96bf`), live smoke 2026-12-15 ko hara (headers, CSP, `/api`, sign-in, Ops page aur test push); baaki build filter (Blueprint sync). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `27-operations`; charan 1 me pehla deploy, baaki charan 2 aur 13 me (D-446). Progress: 6 / 20 points.

## 1. Lakshya

System ko ₹0 pe live chalana aur bachana: Render aur Vercel pe deploy, soye server ko jagana, backup aur restore, memory ka naap, hafte ki jaanch, incident ke runbooks aur R1 ka release gate ([OPERATIONS.md](../../OPERATIONS.md) §3 se §12).

## 2. Scope

**Andar:** Render ki web service aur Vercel ke projects ka setup aur template; jagane ke raaste; secrets ki table; live smoke check; backup, restore aur break-glass ke laptop commands; 512 MB ka naap; hafte ki jaanch; runbooks; release gate.

**Bahar:**

- CI aur branch ke pehre: `01-foundation`.
- `/health`, `/ready`, ops snapshot aur alerts: `04-logs`. Ops page aur alerts ki screen: `20-app-master`.
- Graceful shutdown ka code: `09-gateway`.
- Providers ke accounts banana, keys daalna aur dashboard ki settings: owner ke kaam ([OWNER_TASKS.md](../../OWNER_TASKS.md)).

## 3. Functional requirements

### 3.1 Pehla deploy (charan 1)

1. **Render** ([OPERATIONS.md](../../OPERATIONS.md) §3 niyam 2): ek free web service, Singapore; auto-deploy "After CI checks pass"; build filter sirf backend aur saajhe packages ke paths aur lockfile; health check `/health`; start seedha `node`, flags `--max-old-space-size` misaal 256 aur `UV_THREADPOOL_SIZE` misaal 2. Koi doosri web service nahi (D-056).
2. **Vercel** (§3 niyam 3): har app ka apna project ek hi template se: `/api/*` ka gateway pe rewrite aur apps ke raaste ka secret header, har app ka apna (SR-002, D-052, D-480), headers aur CSP (SR-005), CSP ke `connect-src` me Render ka sirf exact `/wake` URL (SR-089); production branch `release`, preview band, deploy `check` ka intezaar kare. Pehla app Master.
3. **Secrets ki table** (§4 niyam 1): naam, kaam, kahan rehta hai, kaun padhta hai, aakhri badlav, badalne ka kram; value kabhi nahi. Har nayi env key PR ke note me aur [OWNER_TASKS.md](../../OWNER_TASKS.md) me (D-430, D-441).
4. **Live smoke check** (§3 niyam 9, D-524): bina account wala hissa laptop ka command `npm run live:smoke` (`scripts/foundation/src/live-smoke.ts`): Render ke khule raaste (`/health`, `/ping`, `/wake` ka ping header aur sirf app ke origin ka CORS) aur bina secret 403; har live app ke headers aur CSP Vercel ke template se hubahu, `security.txt`, assets ka cache aur app ke raaste `/api` ke pehre (403, 426, bina session 401 aur CDN se cache nahi, bina `Origin` ke `POST` 403); soye server pe ruk ke Master kholne ko kehta hai; test nakli gateway aur app pe (`scripts/foundation/test/live-smoke.test.ts`), live pe kabhi nahi. Haath se: allowlist ke account se sign-in, `/ready` (app ke secret se, owner), SR-004 ka sign-in wala hissa, SR-003 ka "Network" aur ops inbox. Nateeja §12 ki table me, har SR aur hisse ki ek row, har smoke pe update. Order wala hissa apne charan me judta hai.
5. **Code ka roop (D-480, D-485):** Render ki settings repo ke root ke `render.yaml` Blueprint me: web service `bq-live` (node, free, Singapore, branch `release`, `autoDeployTrigger: checksPass`, build filter backend aur saajhe packages ke paths, lockfile aur `scripts/render` pe, `.md` aur `test` ke bina; build `sh scripts/render/build.sh` aur start `sh scripts/render/start.sh` (D-509: build file Render ka `store-dir` variable hatati hai, phir `devEngines` wala npm build ke apne folder me (Render ke Node ka global folder read-only) aur `PATH` me sabse aage, `npm ci --include=dev` aur `node_modules` me turbo ke apne binary se (node launcher se nahi) gateway aur uski dependencies; start file `exec node --max-old-space-size=256 backend/gateway/dist/main.mjs`); health check `/health`; `maxShutdownDelaySeconds` 30) aur Key Value `bq-live-kv` (free, Singapore, `noeviction`, `ipAllowList: []`); `GATEWAY_REDIS_URL` Key Value se `fromService`, secrets `sync: false`. Dono naam wahi jo Render pe pehle se hain, kyunki project purani suspended service aur Key Value apnata hai (D-481, OPERATIONS §3 niyam 2); Render pe naam nahi badlenge, aur Blueprint ki pehli sync pe Render naam aur type se unhe pehchaan ke jodne ka poochhta hai, to doosri service nahi banti (D-056, D-485). Owner Blueprint pehle deploy ke din Claude ke saath lagata hai (OT-17). Env keys ki table [OPERATIONS.md](../../OPERATIONS.md) §4 ke aakhir me (live keys aur laptop ke live credentials alag), aur nayi key ka kram §4 niyam 11 me. CI ka test `scripts/foundation/test/production-env.test.ts`: `render.yaml` ki settings OPERATIONS §3 niyam 2 se, web service aur Key Value ke naam usi niyam ke naamon se (QA-OPS-001), har deployable ke `.env.example` ke PRODUCTION hisse ki har key aur `render.yaml` ki har key table me, table me faltu key nahi, har backend key `render.yaml` me, kisi secret ki value `render.yaml` me nahi, aur Render ki dono files ke zaroori hisse (D-509).
6. **Vercel ka template (ST-2, D-505):** ek hi template `scripts/foundation/src/vercel-config.ts` me, aur `npm run apps:vercel` har app ki `frontend/<app>/vercel.json` likhta hai (abhi Master). Sirf `routes`: `/api/*` Render pe `x-beautinique-edge` = `$BQ_EDGE_SECRET` ke saath; har jawab pe security headers aur CSP (`connect-src` me `'self'` aur Render ka `/wake`, theme script ka hash `script-src` me, react-aria ki do inline styles ke hash `style-src` me; `'unsafe-inline'` aur `'unsafe-eval'` nahi); `/assets/*` pe `immutable` cache; aur dot ke bina har path `index.html` (dot wala path file ya 404). Install root se pinned npm ke saath, build turbo se, Git deploy sirf `release`. Test routes ko Vercel ki routing library se chalata hai (SR-002, SR-005), committed file ko template se aur hosts ko [OPERATIONS.md](../../OPERATIONS.md) §3 niyam 3 se milata hai. Project ki dashboard wali settings (root directory, Node 24, Deployment Checks, env) owner ke kaam [OWNER_TASKS.md](../../OWNER_TASKS.md) OT-27 me.

### 3.2 Jagana (§5)

1. Jagane ka kram (owner, D-523 niyam 4): Better Stack (pehla jagane wala, `/ping` har 30 minute, raat 22:00 se 09:00 band), cron-job.org ke do jobs (Better Stack ke jagaye server pe minute 16 aur 19, D-523 niyam 6; owner dashboard pe haath se, OT-32), UptimeRobot ka `BQ Ping` monitor, GitHub ka `ping` workflow aur har app ka apna `/wake`; bahar ke saare pinger gateway ka `/ping` bulaate hain (`GET` aur `HEAD`, D-523 niyam 5), aur bahar ke ping ki har cheez ka naam `ping`: GitHub ka `ping` workflow (`.github/workflows/ping.yml`, job aur concurrency group `ping`), cron-job.org ka `BQ Ping` (aur `BQ Check`), Better Stack ka `BQ Ping` aur UptimeRobot ka `BQ Ping`; settings [OPERATIONS.md](../../OPERATIONS.md) §5 niyam 5 me. Render ab soye server pe bina browser wale pinger ko 503 deta hai, to cron-job.org aur UptimeRobot sirf jaage server ko jaga rakhte hain. Master ki Vercel site pe UptimeRobot ka `BQ Master`, aur baaki 10 apps ke aise monitor paused, har app ke pehle deploy pe chalu (OPERATIONS §7 niyam 5).
2. GitHub ka `ping` workflow (`.github/workflows/ping.yml`, pehle se hai) `/ping` bulata hai (baaki pingers jaisa) aur kram me chautha, IST ki khidki ki jaanch ke saath; test `scripts/foundation/test/workflows.test.ts` uski script ko nakli samay pe chalata hai (khidki ke bahar ka late run kuch nahi jagata, AC-OPERATIONS-3).
3. Jagane ki khidki ghante me ek baar, 09:00 se 22:00 IST (D-322). App ki background ping ka interval gateway ki code wali setting `gateway.wake.pingMinutes` (default 10, 0 = band) se, Master ke Settings page pe sirf padhne ko; har `/wake` ke jawab ka header `X-Beautinique-Ping` app ko batata hai (D-349 niyam 6, D-523).
4. Atlas ka free cluster 30 din bina connection ke ruke to resume ka kram ([OPERATIONS.md](../../OPERATIONS.md) §5 niyam 12): pehchaan, Resume, jagana aur `/ready`.

### 3.3 Backup aur restore (§6)

1. Laptop ka backup command: har Atlas cluster Extended JSON me (har collection ek file), aur finance aane pe Neon ka `pg_dump`; encrypted; repo ke andar git se bahar wale folder me, chaar pehron ke saath (D-013); laptop pe aakhri 3.
2. Har backup ka manifest: samay (UTC), git commit, har collection ki ginti aur hash, schema ka fingerprint, encrypted file ka hash; keys backup me kabhi nahi.
3. Laptop ka IP Atlas ki list me sirf backup ya release command ke waqt; kaam ke baad hatna (D-421). Credentials alag aur kam haq wale, `.env.production` se nahi (§6 niyam 12).
4. Restore pehle laptop pe: ginti aur hash, audit chain ka verify, finance ka journal barabar, aur ek smoke; phir hi production; production restore ka kram §6 niyam 9 se.

### 3.4 Naap aur nigrani

1. 512 MB ka naap `npm run memory:measure` se (D-525, [OPERATIONS.md](../../OPERATIONS.md) §10): naap ka apna compose project usi Docker pe jo `infra:use` ne chuna; gateway Render jaisa (wahi build aur start command, bundle mode, 512 MB bina swap; CPU ki judge wali seema, yaani laptop ki wo seema jahan cold start live ke boot se mile, aaj 0.4, aur tulna ke liye Render ki 0.15 aur 0.1), apna khaali Mongo aur Valkey, nakli keys, kisi `.env.*` file se kuch nahi. Chaar halat aaj ke hisse tak (place order, PDF aur export/import apne module ke PR me judte hain), har naap 3 baar; `Fail` sirf judge wali seema pe, aur har naap pe live ke boot (Render ke logs) se milaan, 30% se zyada farq pe seema badalti hai (D-525 niyam 5); command §10 ki table ki rows aur milaan ki line khud chhaapta hai. Script `scripts/foundation` me, sirf laptop pe, live pe kabhi nahi.
2. Hafte ki jaanch (misaal Sunday, 15 minute; D-526, [OPERATIONS.md](../../OPERATIONS.md) §9 niyam 2): laptop ka command `npm run ops:weekly` providers ke number aur haan/na wali jaanch poochhta hai, record git-ignored `weekly-check/records.json` me, aur table me seema ka %, pichhle record se badlav aur 70% pe laal ke saath us number ka kaam; seemaayein ARCHITECTURE §9 se mili hui. Alerts ka "dead man" check (§7 niyam 9) Master ke Ops page ke "Last 7 days" card se: pichhle 7 IST din ke logs aur audit ke roz ke saar aur har alert device ka roz ka test push (notify ka naya route `GET /api/v1/notify/alert-days`), chhoota din laal. AC-OPERATIONS-7.

### 3.5 Incident aur release (charan 13)

1. Runbooks ek dhaanche me: data leak (CERT-In 6 ghante, D-248), secret leak, provider account pe kabza, laptop ka kho jaana, OOM, free tier khatam, sarkari order, Redis ya cluster ki gadbad (§8).
2. Restore ka abhyaas (pehla R1 se pehle), break-glass command, aur saal me ek baar band record aur band FY ki file kholne ka abhyaas (§6 niyam 10, SR-097).
3. R1 ka release gate: RG-1 se RG-14 ka report ([RULES.md](../../RULES.md) §2.1), poora live smoke, aur §12 ki security records ki table.

## 4. Niyam

1. Har release se pehle backup (har contract wale release se pehle zaroor), aur hafte me ek (D-323).
2. Laptop, tests aur CI kabhi live databases se nahi judte; live tak laptop ki pahunch sirf backup, restore ke abhyaas aur break-glass ko (§1 niyam 7).
3. Render ki keep-alive pe chetavni aaye to bahar ke pinger turant band (§5 niyam 11).
4. Tag aur release notes sirf owner ke kehne pe; kahin koi AI attribution nahi (§3 niyam 12, CLAUDE.md).
5. **Backup, restore ka abhyaas aur break-glass ke tools remote Docker context pe chalne se mana karte hain** (owner, 2026-11-23; D-462). Live data sirf primary laptop pe ([OPERATIONS.md](../../OPERATIONS.md) §1 niyam 11): tool shuru me current Docker context ka endpoint dekhta hai (`ssh://` se shuru ho to remote), `DOCKER_HOST` bhi, aur remote hone pe kuch kiye bina saaf sandesh ke saath ruk jata hai. Test: remote context pe har tool ruke, local pe na ruke (galat misaal ke saath); restore ke abhyaas ke containers apne compose project aur volumes me, development ke `beautinique` project se alag.

## 5. Data model aur API

Koi database ya HTTP API nahi. Is module ki files: Vercel ka template, Render ki settings ka record, `scripts/` ke backup, restore, break-glass aur naap ke commands, aur [OPERATIONS.md](../../OPERATIONS.md) ki tables.

## 6. Security

SR-002, SR-005 aur SR-089 (apps ka template), SR-081 (providers pe MFA, deploy sirf `release` se), SR-083 (backup kabhi artifact nahi), SR-084 (incident ki gambhirta), SR-097 (band records), SR-103 (`security.txt` aur security fix ka raasta).

## 7. Dependencies

- **Tika hai:** `01-foundation`, `09-gateway`, `04-logs`.
- **Is pe tike:** har charan ka live deploy.
- **Owner ke kaam:** Render, Vercel, Atlas, cron-job.org, UptimeRobot aur Better Stack ke accounts; har deployable ki `.env.production`; OT-2 (disk encryption) ho gaya ([OWNER_TASKS.md](../../OWNER_TASKS.md)).

## 8. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.17 `OPERATIONS` (`AC-OPERATIONS-1` se `AC-OPERATIONS-6`, D-450). Har criterion ka test ya likha record ([RULES.md](../../RULES.md) DD-1, RT-34).
- **Manuals aur testing:** chalane ka manual [OPERATIONS.md](../../OPERATIONS.md) hi hai; Master ke ops page ka manual `20-app-master` ke saath.

## 9. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #     | Subtask                                                               | Charan | Size   | Halat                                                                                                                                                                   |
| ----- | --------------------------------------------------------------------- | ------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ST-1  | Render ki web service aur pehla deploy                                | 1      | M (2)  | Render pe pehla deploy (2026-12-04, `f7a96bf`, release PR #140); live headers, CSP, Master ka `/api`, sign-in, Ops page aur test push 2026-12-15 ko hare; baaki: build filter Blueprint sync pe |
| ST-2  | Vercel ke projects ka template (rewrite, secret header, headers, CSP) | 1      | M (2)  | Ho gaya                                                                                                                                                                 |
| ST-3  | Jagane ke raaste aur Atlas resume ka kram                             | 1      | S (1)  | Code aur docs PR #210 se, release #211 live (D-523): ping ka interval `/wake` ke header se, `ping` workflow ka test, jobs ki table aur Atlas resume ka kram; `HEAD /health` (QA-Q-12) PR #169 se; pingers ka `/ping` (D-523 niyam 5), teeno dashboards `/ping` pe. Naye minute ke pehle runs (2026-12-20, 15:16 aur 15:19 IST) safal, aur GitHub ka `ping` schedule 15:10 pe chala (`/ping` pe 204). Baaki: OT-32 me 2026-12-21 ke poore din ki jaanch (har ghante dono jobs aur GitHub ka schedule) |
| ST-4  | Secrets ki table aur env keys ka kram                                 | 1      | S (1)  | Ho gaya                                                                                                                                                                 |
| ST-5  | Live smoke check (charan 1 ka hissa)                                  | 1      | S (1)  | Ho gaya (PR #212, `577f0ae`, D-524)                                                                                                                                     |
| ST-6  | 512 MB ka naap: script aur table                                      | 1      | M (2)  | Ho gaya (PR #213, `f4ab1c4`, D-525): `npm run memory:measure`, tests aur naap ([OPERATIONS.md](../../OPERATIONS.md) §10 niyam 9); judge wali 0.4 pe chaaron halat `Pass` |
| ST-7  | Hafte ki jaanch ki table aur alerts ka "dead man" check               | 1      | S (1)  | Code aur docs branch `feat/operations-weekly-check` pe (D-526): `npm run ops:weekly`, notify ka `alert-days` route aur Ops page ka "Last 7 days" card, unke tests hare (notify ke Mongo wale bhi); baaki: PR |
| ST-8  | Backup command, manifest aur laptop pe restore                        | 2      | L (4)  | Baaki                                                                                                                                                                   |
| ST-9  | Incident ke runbooks                                                  | 13     | M (2)  | Baaki                                                                                                                                                                   |
| ST-10 | Restore ka abhyaas, break-glass aur band records ka abhyaas           | 13     | M (2)  | Baaki                                                                                                                                                                   |
| ST-11 | R1 ka release gate aur poora live smoke                               | 13     | M (2)  | Baaki                                                                                                                                                                   |
|       | **Kul**                                                               |        | **20** |                                                                                                                                                                         |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                         |
| ---------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0 se v1.0.1 | 2026-11-22 | Module 27 ka pehla spec, 11 subtasks (D-446) aur criteria ki link (D-450); code abhi nahi.                                                                                                                     |
| v1.0.2 se v1.0.3 | 2026-11-23 | OT-2 ho gaya (owner); remote Docker context pe backup, restore aur break-glass mana (D-462).                                                                                                                   |
| v1.0.4           | 2026-12-02 | ST-1 aur ST-4 ka roop (D-480, §3.1 niyam 5) aur code branch pe: `render.yaml`, env keys ki table aur unka CI test; 1 / 20 (ST-1 asli deploy ke baad).                                                          |
| v1.0.5           | 2026-12-02 | ST-4 ho gaya: PR #128 merge (`19ce134`); ST-1 ka code `prerelease` me, deploy OT-17 aur OT-18 ke baad.                                                                                                         |
| v1.0.6           | 2026-12-03 | §3.1 niyam 5: `render.yaml` me live ke naam `bq-live` aur `bq-live-kv`, aur CI ka test naamon ko OPERATIONS §3 niyam 2 se milata hai (QA-OPS-001, D-485).                                                      |
| v1.0.7           | 2026-12-04 | ST-1 ka asli deploy `08-identity` ST-3 ke PR ke merge se pehle (D-478 ka jod, owner). ST-1: Render `bq-live` pe pehla live deploy (release PR #140, `f7a96bf`); smoke me `/health`, `/wake`, `/ready` (Master ke secret se) aur bina secret `/api` pe 403 theek; sign-in aur live headers/CSP baaki. |
| v1.0.8 se v1.0.9 | 2026-12-10 | ST-3 ka `HEAD /health` (QA-Q-12, D-485) pehle hi, PR #169 se `prerelease` me (`d141829`). PR #169 merge (`d141829`). |
| v1.0.10 se v1.0.11 | 2026-12-13 | §3.1 niyam 6: Vercel ka template aur uska test (ST-2, D-505); code branch pe. ST-2 ho gaya (FL-3 ka E2E laptop pe hara); CSP me react-aria ki do styles ka hash; 3 / 20. |
| v1.0.12 se v1.0.14 | 2026-12-14 | §3.1 niyam 5: Render ka build aur start repo ki files `scripts/render/build.sh` aur `start.sh` se, unka test (D-509). Build file ka npm build ke apne folder me (D-509). Turbo apne binary se (D-509). |
| v1.0.15 se v1.0.17 | 2026-12-15 | ST-1: live headers, CSP, Master ka `/api`, phir pehle Master ka sign-in aur Ops page hare ([OPERATIONS.md](../../OPERATIONS.md) §12, release PR #193); phir test push bhi, smoke hara; baaki build filter (Blueprint sync). |
| v1.0.18 se v1.0.22 | 2026-12-19 | ST-3 ka roop (D-523): §3.2 me cron-job.org ke jobs ki table aur `BQ check` ka email, Better Stack ka ghante wala check Render pe, UptimeRobot sirf Vercel pe, ping ka interval `/wake` ke header se, `wake` workflow ka test aur Atlas resume ka kram; code branch pe. §3.2 niyam 1: jagane ka kram Better Stack, cron-job.org, UptimeRobot, GitHub ka `wake` aur har app ka apna `/wake`, kyunki Render soye server pe pinger ko 503 deta hai (D-523 niyam 4). Niyam 2: `wake` workflow `/wake` pe. Baaki 10 apps ke UptimeRobot monitor paused. Bahar ke pinger `/ping` pe (D-523 niyam 5). Bahar ke ping ki har cheez ka naam `ping` (owner). ST-3: release #211 live, pinger `/ping` pe. ST-3 me OT-32 ka sirf (4) baaki. |
| v1.0.23 se v1.0.33 | 2026-12-20 | ST-5 ka roop (D-524): §3.1 niyam 4 me live smoke ka command `npm run live:smoke` aur haath ka hissa; code, test aur docs branch pe. Release #211 pe command ka pehla run 20 / 20 Pass, haath wale hisse bhi Pass. ST-5 ho gaya: PR #212 merge (`577f0ae`), 4 / 20; ST-6 ke roop ke sawal Q-501 se Q-504 (G56). Q-501 se Q-504 tay (D-525): §3.4 niyam 1 me naap ka roop; command, tests aur pehla naap branch pe, CPU seema ka sawal Q-505. Q-505 tay (D-525 niyam 5): §3.4 niyam 1 me judge wali seema 0.4 aur live ke boot se milaan. Doosra naap: 0.4 pe chaaron halat `Pass`; ST-6 ho gaya, 6 / 20. §3.2: cron-job.org ke jobs minute 16 aur 19 pe, Better Stack ke jagaye server pe (D-523 niyam 6). ST-6 PR #213 se (`f4ab1c4`); ST-3 me naye minute ke pehle runs safal aur GitHub ka `ping` schedule chala, poore din ki jaanch 2026-12-21 ko. ST-7 ka roop (D-526): §3.4 niyam 2 me `npm run ops:weekly` aur Ops page ka "Last 7 days" card; code branch pe, notify ke Mongo wale tests bhi hare. |
