# TASK 04: logs (request logs, errors aur ops ki nigrani)

> **Status:** v1.0.18 (2026-12-25). Halat: implementation; charan 1 poora: ST-1 aur ST-4 ho gaye (PR #126, D-479); ST-2 aur ST-5 ho gaye (PR #165, D-493); ST-3 ho gaya (PR #165 aur #166, D-493, D-494). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `04-logs`, charan 1 (D-446). Progress: 9 / 9 points.

## 1. Lakshya

Request logs kanooni samay tak surakshit rakhna (D-285, D-250, CL-106), server aur apps ki errors pakadna (D-286), aur system ki sehat ka snapshot aur alerts (D-297), sab ₹0 pe aur bina personal data ke.

## 2. Scope

**Andar:** logs service (`backend/logs`) aur uska apna Atlas cluster; request logs ke chunks; errors; ops snapshot aur alerts; `/health` aur `/ready`; logs padhne ka surakshit raasta.

**Bahar:**

- Structured logger aur redaction ka package: `02-platform` ka `backend-logger`.
- Audit aur security events: `05-audit`.
- Alerts ka bhejna (in-app inbox, push, email): `07-notify`. Master ka ops inbox aur logs ki screen: `20-app-master`.
- UptimeRobot aur jagane ke pings: `27-operations`.

## 3. Functional requirements

### 3.1 Request logs

1. Gateway har request ki ek line seedha logs service ko deta hai ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2); line me SR-077 ke fields, route ka template, request id aur UTC samay; raw URL, query aur personal data nahi (§8 niyam 1 aur 3).
2. Lines misaal har 60 second ya 1,000 lines pe ek gzip chunk; ek chunk ek document (§8 niyam 2). Ek chunk me ek ghante se zyada ki lines kabhi nahi (`CHUNK_SPAN_MAX_MS`): database der tak na likhe to ruki lines kai chunks me jaati hain, kyunki padhna khidki se ek ghante pehle tak ke hi chunks dekhta hai (§3.5 niyam 3).
3. Chunk ka TTL setting se: abhi 180 din, lagbhag 13 May 2027 se 365 din (D-250 niyam 5, §10.8 niyam 5).
4. Tay routes ke bahar ki rejected requests aur `/wake` aur `/ping` ki pings (`wake` aur `ping` lines, D-523 niyam 5): aam din har request ki line; ek IP se seema ke upar sirf ginti, pehle aur aakhri samay aur route ke saath (SR-105).
5. **Code ka roop (D-479):** workspace `@beautinique/service-logs`. Gateway har request pe facade `logs.append(line)` bulata hai; buffer logs service me, 60 s ya 1,000 lines pe ek gzip chunk (`startAt`, `endAt`, `count`); crash ya OOM pe aakhri ~60 s tak ki lines sirf stdout pe, SIGTERM pe buffer likha jaata hai. TTL `startAt` pe 180 din ka code constant, 365 din laptop ke release se. Dhaancha laptop ke `npm run db:release -- logs` se (live: `-- --from <file>`), alag release user (credentials owner ke private env folder se); boot pe sirf fingerprint ki jaanch. SR-105 ki ginti har IP (IPv6 /64) aur minute ki, 100 ke upar ek jodi line, Map ki seema ke saath. Likhna fail ho to agla flush dobara; buffer misaal 10,000 lines ke upar purani lines chhod ke ginti ke saath error.

### 3.2 Errors (D-286)

1. Server ki har error fingerprint ke saath; error objects ke log me headers, keys ya email nahi (SR-098).
2. Apps ki errors aur CSP ki reports ek rate-limited route se: strict schema, size misaal 4 KB, IP aur session pe seema, ek page load se misaal 10 tak, naye fingerprint ke group ghante me misaal 20 tak (SR-099).
3. Nayi error ki khabar aur roz ka saar Master ke ops inbox me; text sirf text, koi HTML ya link nahi (SR-099).
4. **Code ka roop (D-493):** `backend-logger` ka `onError` hook har `error` aur `fatal` line ka saaf error har process ki tally (`createErrorReporter`) ko deta hai; fingerprint type, code, masked message (ids aur numbers bina) aur stack ke pehle 5 frame (bina line) se, dono me built file ke naam ka hash (`pages-B3TzwYH2.js`) bhi nahi, taaki release se wahi error naya na ho, SHA-256 ke 16 hex. Tally 60 second pe logs ke facade `recordErrors` ko (ek call me 250 records tak); khidki me 200 se zyada fingerprint pe baaki ek `overflow` ginti. Logs har fingerprint aur khidki ka ek record `errors` me `insert` karta hai; pehli baar dikha fingerprint `logs.error.new` (ops, gambhirta 2; details me `://` aur `www.` tode hue). Apps ka route `logs.client_errors.create` (public, saare apps, `POST /api/v1/logs/client-errors`, 204): body `kind` (`error` ya `csp`), `pageLoadId`, `route` (template), `type`, `message` (300), `stack` (2,000), `appVersion`, `deviceAt`; contract me 4 KB (`bodyLimitBytes`, upar 413); rate limit class `client-error` (IP network pe minute me 30); ek page load se 10 (baaki chhode, phir bhi 204); ghante me apps ke 20 fingerprint, baaki ek `overflow` ginti bina text. App `X-Beautinique-App` se (list me na ho to `unknown-app`). CSP: app ka `securitypolicyviolation` event isi route pe `kind: csp` se.

### 3.3 Ops snapshot aur alerts (D-297)

1. Har 60 second (jab server jaaga ho): RSS, heap, event loop ki der, chalte requests, har queue ki gehrai, sabse purane outbox event ki umar, dead letters, Redis ki memory aur connections, DB pool ka intezaar, aur ghante ke bheje bytes (SR-105); roz ka saar logs me ([ARCHITECTURE.md](../../ARCHITECTURE.md) §8 niyam 6).
2. Seemaayein (misaal) §8 niyam 8 se; ek fingerprint ka alert misaal ghante me ek, seema ke paar rahe to har 10 minute dobara bataya jaata hai (usi item pe ginti, aur notify din me har ghante push karta hai), theek hone pe "theek" ki khabar.
3. Alerts ops inbox aur push me; email sirf gambhir pe (SR-078). Notify kisi alert ya "theek" ko na le sake to logs use yaad rakhta hai (kind aur key se, aakhri baat hi, 100 tak, sirf memory me) aur agle tick pe dobara batata hai.
4. **Code ka roop (D-493):** logs ka monitor har 60 second (chunk ke saath): process ke naap (RSS, heap, event loop ki minute ki ausat der), composition root ke probes (gateway: chalte requests aur pichhle 60 minute ke bheje bytes; Valkey: memory ka hissa aur connections) aur 5 minute ke 5xx ka hissa (kam se kam 50 requests pe, logs ki request lines se; lagataar 5 snapshot isse kam pe rahein to hissa 0 maana jaata hai, taaki khula alert band ho). Seemaayein (code ke default): RSS 400 MB, event loop 500 ms, outbox 60 s, dead letter 0, Redis 60%, 5xx 2%; paar hone pe ek `logs.ops.threshold` (gambhirta 2), wapas aane pe `resolveAlert`. Bytes ka hissa: mahine ki bandwidth 100 GB ke din ke hisse ka 3 guna se tez to `logs.bandwidth.fast` (gambhirta 1, SR-105). Har process ka IST ghante ka record `ops_hours` (har naap ka sabse bada, aur ausat sirf un samples ka jinme wo naap tha); naye IST din ki pehli snapshot pichhle din ka saar `ops_daily` me ek baar (din pe unique) aur `logs.day.summary` (gambhirta 3). **Probes (D-494):** har service apne naap `probe` se deti hai: identity apne sabse purane pending outbox event ki umar (`outboxAgeSeconds`), audit bina suljhe dead letters (`deadLetters`), aur har service apne pool ka pichhle minute ka sabse lamba intezaar (`dbPoolWaitMs`, naya connection banana samet). Bundle me composition root har module ka probe aur process ki har job queue ki gehrai (`queueDepth`: waiting, prioritized, delayed aur active jobs) monitor ko deta hai. Har service ya queue ka apna alert (key `<naap>:<service ya queue>`, details me `part`) aur apna "theek"; `ops_hours` me process ka ek number (umar aur intezaar ka sabse bada, dead letters aur gehrai ka jod). Seemaayein: pool 1,000 ms, queue 100 jobs. Har probe 5 second tak; fail ya der ho to us snapshot me wo naap nahi, sirf log. Laptop ke split mode me ye naap nahi.

### 3.4 `/health` aur `/ready`

`/health` sirf process aur event loop, kisi database tak nahi; `/ready` Mongo clusters, Redis, dispatcher aur ticker, finance nahi (§8 niyam 7, D-057). **Code ka roop (D-479):** `/health` ka jawab sirf `ok`, bina secret; `/ready` har hisse ka `ok` ya `down` (host aur version nahi), sirf apps ke secret header ke saath, bina header SR-105 ka sabse chhota jawab. `/ready` me `schema:logs` bhi: logs ka database release ke schema pe na ho to `down` (QA-Q-14, D-485), aur laptop se release aate hi bina restart `ok`.

### 3.5 Logs padhna (SR-100)

1. Sirf owner, `logs.read` permission aur dobara code (D-185) ke saath; ek samay-khidki ya request id se, wajah ke saath; har padhna audit me.
2. Audit ki har din ki chain ka aakhri hash logs me bhi rehta hai, taaki audit cluster ke bahar ek saboot ho (SR-100 niyam 1).
3. **Code ka roop (D-493):** route audit me: `audit.request_logs.list` (`GET /api/v1/audit/request-logs`, Master), permission `logs.requests.read` (authenticator, taaza step-up, sub-role nahi; Master role me). Query: `reason` (10 se 500), `from` aur `to` (zaroori, 24 ghante tak), `requestId` (128 tak), `cursor`. Audit pehle `audit.requestLogs.read` ki entry likhta hai, phir logs ka `requestLines`: `startAt` khidki se ek ghante pehle tak ke chunks, sabse naye pehle, har chunk ki lines ulti; page 100, ek page me 200 chunks tak; cursor `<chunk ka startAt>.<chunk id>.<line>`. Summary lines bhi aati hain, par request id ke saath nahi. Din ka hash (niyam 2) pehle se `anchorAuditDay` aur `auditAnchors` me (D-487).

## 4. Niyam

1. Logs ka DB user sirf `insert` aur `find` (§10.8 niyam 5, D-402). Logs ke cluster me collections, validators aur TTL ka kaam sirf laptop ke release command se, alag credentials se; boot pe sirf fingerprint ki jaanch aur alert (§10.4 niyam 5, D-400). Release ke baad ki pehli jaanch (agla 60 s ka tick, `/ready` ya agla boot) `logs.schema.mismatch` ka khula alert band karti hai, chahe wo kisi purane process ne uthaya ho. Boot pe database na mile to yahi tick har baar dobara connect karta hai, restart ki zaroorat nahi, aur ruki lines usi tick me likhta hai.
2. Kabhi log nahi: SR-077 ki list, private media ke signed URLs, idempotency keys, event ka poora `data`, search ka text (§8 niyam 3).
3. Har record me server ka UTC samay; client ka samay sirf `deviceAt` ke roop me (§8 niyam 10).

## 5. Data model

| Collection      | Kaam                                                                                                         | Retention class | Samay                               |
| --------------- | ------------------------------------------------------------------------------------------------------------ | --------------- | ----------------------------------- |
| `log_chunks`    | Request logs ke gzip chunks (`startAt`, `endAt`, ginti)                                                      | `tech`          | `startAt` pe TTL, setting se        |
| `errors`        | Fingerprint, source, kahan, ginti, pehla aur aakhri samay, ek namuna; ek fingerprint aur khidki ka ek record | `tech`          | `recordedAt` pe TTL, 90 din (D-493) |
| `ops_hours`     | Ek process ka ek IST ghanta: samples, har naap ka sabse bada aur ausat                                           | `tech`          | `hour` pe TTL, 30 din (D-493)       |
| `ops_daily`     | Ops snapshot aur errors ka roz ka saar, din pe unique                                                        | `agg`           | `createdAt` pe TTL, 400 din (D-493) |
| `audit_anchors` | Audit ki har din ki chain ka aakhri hash                                                                     | `tech`          | Audit ki umar jitna                 |

Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2). Fields aur indexes code ke saath is file me judte hain.

## 6. API

Routes contracts me ([tasks/README.md](../README.md)): apps ki errors ka route (public, rate-limited), logs padhne ka route (owner, step-up), aur `/health`, `/ready`. Gateway aur audit facade se likhte hain (§2.3).

## 7. Security

SR-077 aur SR-098 (logs me kya nahi), SR-099 (apps ki errors ka route), SR-100 (logs aur audit ki suraksha), SR-105 (Render ke public host pe chhota jawab aur ginti), SR-078 (alerts).

## 8. Dependencies

- **Tika hai:** `02-platform`, aur alerts ke liye `07-notify`.
- **Is pe tike:** `09-gateway` (request logs), `05-audit` (din ka hash), `20-app-master` (ops inbox aur logs ki screen).
- **Owner ke kaam:** logs ka Atlas project aur free cluster, pehle live deploy se pehle ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.13 `LOGS` (`AC-LOGS-1` se `AC-LOGS-5`).
- **Manuals aur testing:** owner ke liye ops inbox aur logs padhna Master ke manual aur testing file me, usi PR me jisme screen bane (`20-app-master`, D-440, DD-13).

## 10. Subtasks

Saare charan 1 me ([PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5, D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                               | Charan | Size  | Halat   |
| ---- | --------------------------------------------------------------------- | ------ | ----- | ------- |
| ST-1 | Service ka dhaancha aur request logs ke chunks (TTL, SR-105 ki ginti) | 1      | M (2) | Ho gaya |
| ST-2 | Errors: fingerprint, apps ki errors ka route, ops inbox ki khabar     | 1      | M (2) | Ho gaya |
| ST-3 | Ops snapshot, alerts ki seemaayein aur "theek" ki khabar              | 1      | M (2) | Ho gaya |
| ST-4 | `/health` aur `/ready`                                                | 1      | S (1) | Ho gaya |
| ST-5 | Logs padhne ka surakshit raasta aur audit ke din ka hash              | 1      | M (2) | Ho gaya |
|      | **Kul**                                                               |        | **9** |         |

## Change log

| Version           | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| v1.0.0            | 2026-11-22 | Module 04 ka pehla spec aur 5 subtasks (D-446); code abhi nahi.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| v1.0.1 se v1.0.2  | 2026-12-01 | ST-1 aur ST-4 ka roop (D-479, §3.1 niyam 5, §3.4) aur code branch pe: 3 / 9.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| v1.0.3            | 2026-12-02 | ST-1 aur ST-4 ho gaye: PR #126 merge (`04acc50`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| v1.0.4 se v1.0.10 | 2026-12-10 | ST-2, ST-3 aur ST-5 ka roop (D-493: §3.2 niyam 4, §3.3 niyam 4, §3.5 niyam 3, §5) aur code branch `feat/logs-errors` pe, int tests secondary pe pass; ST-3 ke kuch probes baaki. PR #165 merge (`83e9722`): ST-2 aur ST-5 ho gaye, 7 / 9. ST-3 ke bache probes ka roop (D-494, §3.3 niyam 4) aur code branch `feat/logs-probes` pe, int tests secondary pe pass. PR #166 merge (`0d70a1c`): ST-3 ho gaya, 9 / 9. `/ready` me `schema:logs` (QA-Q-14), PR #169 se `prerelease` me (`d141829`). PR #169 merge (`d141829`). |
| v1.0.11           | 2026-12-12 | Release ke baad ki pehli schema jaanch `logs.schema.mismatch` ka khula alert band karti hai (§4 niyam 1, D-400).                                                                                                                                                                                                                                                                                                                                                                                                         |
| v1.0.12           | 2026-12-19 | Line ka naya kind `ping`: bahar ke pingers ka `/ping`, rejected aur wake jaisa gina jaata hai (D-523 niyam 5).                                                                                                                                                                                                                                                                                                                                                                                                           |
| v1.0.13 se v1.0.17 | 2026-12-24 | §4 niyam 1: boot pe database na mile to 60 s ka tick dobara connect karta hai. §3.3 niyam 2: seema ke paar naap har 10 minute dobara bataya jaata hai. §3.3 niyam 3: jo alert notify na le, wo agle tick pe dobara. §3.3 niyam 4: ghante IST ke, ausat har naap ke apne samples ka, aur kam requests pe 5xx ka alert band. §3.2 niyam 4: fingerprint me built file ka hash nahi. |
| v1.0.18 | 2026-12-25 | §3.1 niyam 2: ek chunk me ek ghante tak ki lines. |
