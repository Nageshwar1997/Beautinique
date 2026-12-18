# TASK 20: Master app (owner aur governance)

> **Status:** v1.0.12 (2026-12-18). Halat: implementation; ST-1 (D-505), ST-2 (D-508, PR #181), ST-3 (D-517, PR #200, live release PR #201) aur ST-4 (D-521, PR #204, `prerelease` me merge `ae123ac`, live release baaki) ho gaye: FL-3 ka E2E laptop pe hara (10 / 10), live Vercel project owner ke kaam OT-27 me; Home carousel ki screen (D-496). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `20-app-master`; charan 1 me dhaancha aur sign-in, baaki apne charan me (D-446). Progress: 12 / 30 points.

## 1. Lakshya

Owner aur governance ka app: system ki sehat aur alerts, allowlist aur kill switches, settings, location ka import aur area ka switch, top roles ke grants, kanooni orders aur policies, payout ki manzoori aur aankde. Koi "decide" permission nahi, approvals ka koi bypass nahi ([PRODUCT.md](../../PRODUCT.md) §3.2, SR-037).

## 2. Scope

**Andar:** `frontend/master` app (SPA, D-290; Vercel ka apna project, D-010): Master, Head of Operations, Nodal Officer, Security Contact, Marketplace Fairness Analyst aur Internal Auditor ke roles ki screens ([PRODUCT.md](../../PRODUCT.md) §3.2).

**Bahar:**

- Screens ke peeche ka kaam aur data: maalik services ke modules (logs, audit, identity, logistics, finance ...). Master sirf unke routes bulata hai.
- Trust & Safety Lead aur Marketing Head ke kaam (Master ke alag accounts, D-047): apne apps aur modules me.
- Break-glass aur backup: laptop ke commands (`27-operations`), app me nahi.

## 3. Functional requirements

1. **Dhaancha aur sign-in:** `frontend-app-shell` aur `frontend-auth-ui` se; staff ka sign-in authenticator ke saath (D-199); app ka naam aur host sign-in pe (DS-5.10); jaagne ka parda (DS-6.9); IdleWarning (DS-6.10).
2. **Ops page** ([OPERATIONS.md](../../OPERATIONS.md) §7 niyam 6): aakhri jaag, aakhri sweep, har roz ke kaam ka aakhri poora din, aakhri backup ki tareekh (haath se darj) aur khule alerts; dead letter dobara chalana sirf permission ke saath (§3 niyam 6).
3. **Ops aur security inbox:** alerts gambhirta ke saath (SR-078); owner ke alerts ki push subscription device se (SR-101, D-401).
4. **Logs aur audit dekhna:** logs sirf owner, `logs.read` aur dobara code ke saath, samay-khidki ya request id se, wajah ke saath (SR-100); audit owner aur Internal Auditor ke liye sirf padhna (SR-076).
5. **Allowlist aur kill switches:** badlav dobara code ke saath aur audit me; hataye gaye email ke sessions band (D-133); kill switch pe us flow ka saaf sandesh (SR-009, DS-6.7); "sab sessions band".
6. **Settings:** maalik services ki settings API se, bina deploy; har badlav dobara code ke saath aur audit me (SR-043, [ARCHITECTURE.md](../../ARCHITECTURE.md) §2.4 niyam 7). Fees, commission aur policies ka badlav ek account kare aur doosra manzoor kare (§11 niyam 6.4).
7. **Location aur area:** location master ka import, pehle dry run aur schema ki jaanch, galat file ka koi asar nahi, audit me ginti (D-022, SR-043); state ka switch aur live (D-015).
8. **Roles aur grants:** top roles ke grants §11 niyam 5 ki table se; naya sub-role bina deploy, par SR-037 wali permissions kisi sub-role me nahi; koi khud ko appoint nahi; authenticator reset (D-200).
9. **Nodal Officer:** policies aur seller agreement ke versions (D-150); sarkari aur court ke orders, aur content chhupane ke tools ek jagah, bina deploy, ghadi aur kaam audit me (D-251, [OPERATIONS.md](../../OPERATIONS.md) §8 niyam 9).
10. **Payout batch ki manzoori:** Finance ka bana batch Master ka doosra account dobara code se manzoor kare; banane wala account manzoor nahi kar sakta (D-189).
11. **Aankde:** owner ke aankde business events se (D-149, D-157), gateway ke composition route se ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.4 niyam 8).
12. **Home carousel (D-496):** Customer app ke Home ki slides: video ya image (media ke upload se), alt text, link (ek product chuno, ya products ki list: category, brand ya search), kram, chalu ya band, kab se kab tak (IST); catalog ke routes se, har badlav audit me. R2 me Growth Studio ka Storefront Merchandiser bhi.

**Code ka roop (ST-1, D-505):** `frontend/master` (`@beautinique/app-master`, private), Vite 8 aur React 19; laptop pe `npm run dev -w @beautinique/app-master` (`127.0.0.1:3005`, `/api` laptop ke gateway pe). Routes: root pe `AppRoot` (toasts, reporter); sign-in pages pe Master ka pitch (D-516); staff ke sign-in ke raaste `frontend-auth-ui` se (`/sign-in`, `/setup`, `/reset-password`); session ke andar `StaffSession` ka layout: `/` Home ("Welcome", email, session kab tak, Security ki link), `/account/security`, `/help` (`HelpPage`: recovery code, "Forgot password?" aur laptop ka `identity:master` command), `/credits`, aur baaki pe Not found. Session ke pages `lazy`. API client me staff auth ke routes aur `logs.clientErrors`. Build pe `/.well-known/security.txt`. Vercel ki file `frontend/master/vercel.json` template se ([27-operations](../27-operations/TASK.md) §3.1 niyam 6). `main.tsx` ka pehla import `no-eval.ts`: zod ka `jitless`, kyunki CSP me `'unsafe-eval'` nahi (D-505). Pehli load ka budget (D-506): `npm run apps:budget`, CI ke `static` job me build ke baad; abhi JS 305.2 kB (350 tak), CSS 13.2 kB (30 tak). Tests: Vitest (routes, Home, Help, Credits, lazy pages) aur E2E `e2e/flows/fl-03-staff-sign-in.spec.ts` (setup, sign-in, galat password aur code, recovery code, step-up se naye codes, idle warning, Vercel ke headers, axe).

**Code ka roop (ST-2, D-508):**

- **Contracts:** `services/gateway.ts` gateway ke apne routes, sirf Master app: `GET /api/v1/gateway/ops-status` (`gateway.ops_status.read`), `POST /api/v1/gateway/dead-letters/retry` aur `POST /api/v1/gateway/failed-timers/retry` (dono `gateway.dead_letter.retry`), `PUT /api/v1/gateway/backup` (`gateway.backup.record`, sirf owner); errors `GATEWAY_NOTHING_TO_RETRY` (409) aur `GATEWAY_BACKUP_DAY_AHEAD` (422); audit ke kaam `gateway.deadLetter.retried`, `gateway.failedTimer.retried` aur `gateway.backup.recorded`. Notify ke box ki list me `state=open`, aur `POST /api/v1/notify/alert-device/test` (rate limit `push-test`: ghante me 6; bina device `NOTIFY_NO_ALERT_DEVICE` 409).
- **`backend-events`:** har service ka ops facade `opsFacadeOf(service)`: `opsState` (ticker ka aakhri pass, roz ke kaam aur unka aakhri poora din, khule dead letters 20 tak, failed timers 20 tak; galti ka message kabhi nahi), `opsRetryDelivery` aur `opsRetryTimer` (sirf apne `kind` ka). Ticker ka `lastSweepAt()`. Naye index: timers pe `kind_ref_failed`, dead letters pe `resolvedAt_failedAt`.
- **Gateway:** `ops-page.ts` me chaaron routes; har service ka hissa aur logs ke records saath-saath, 5 second me jawab nahi to "Not answering". Retry aur backup me pehle audit (`audit.recordAction`), phir kaam; audit band ho to kaam nahi (503). `ops-wakes.ts`: boot pe `booted`, phir sab services ka pehla pass hone pe `swept` (5 koshish tak), version Render ka commit (pehle 7 akshar) ya `laptop`. `registry.ts` me `ops: true` wali services (audit, identity, media, notify) page pe aati hain. Bundle aur split dono me; split me ek service ke facades ek router me (`facadesByService`, kyunki signed path service aur method ka hai). Har service me ops facade `facades` ki list me aakhir me.
- **Logs:** naye collections `ops_wakes` (TTL 30 din) aur `ops_backups` (TTL 400 din), facade ke `recordWake`, `recordBackup` aur `opsRecords` (pichhle 24 ghante ke jaag, 48 tak, aur aakhri backup). **Audit:** `recordAction` (gateway ke kaam, `service: 'gateway'`). **Identity:** gateway ki teeno permissions Master ki permissions me.
- **App:** `/` Ops page (`ops.tsx`), `/inbox` Inbox (`inbox.tsx`: tabs aur filter address me, side sheet, "Load more"), header ki ghanti (`bell.tsx`, 60 s, app-shell ka naya `actions` slot), "Alerts on this device" (`alert-device.tsx`, browser ka hissa `push.ts` ke peeche), `public/sw.js` (sirf push aur click, koi cache nahi), `manifest.webmanifest` aur `icon.svg`. Backup ka din pichhle 31 din ki list se: calendar wala DatePicker pehli load me 49 kB jodta tha, kyunki `frontend-components` ek hi file hai. Pehli load: JS 318.4 kB (350 tak), CSS 13.5 kB.
- **Tests:** contracts, events (`ops.test.ts`, `ops.int.test.ts`), logs, audit, notify ke routes, gateway (`ops-page.test.ts` asli Express app aur nakli facades pe, `ops-wakes.test.ts`, `forward.test.ts` me ek service ke do facades, `events.int.test.ts` me split me audit ka `opsState`), app-shell aur auth-ui ka `actions`, app ke 33 tests (Ops, Inbox, ghanti, device card, `push.ts` aur `sw.js`). FL-3 ka E2E ab pehle page pe "Ops" dekhta hai. Badli lines ka mutation (`mutation:changed`): sab Killed (events ke 2 static Timeout 60 s ke rerun me Killed); events me `OPS_METHODS` module load se bahar (static Timeouts ka ilaaj), aur har read ke options, dono naye index aur adhoore tick ke tests.

**Code ka roop (ST-3, D-517):**

- **Backend:** naya kuch nahi; audit ke teen routes pehle se (D-486, D-487, D-493): `GET /api/v1/audit/entries` (`audit.entries.read`), `GET /api/v1/audit/security-events` (`audit.security_events.read`) aur `GET /api/v1/audit/request-logs` (`logs.requests.read`), sirf Master, step-up ke saath, har read pehle apni entry likhta hai (`audit.entries.read`, `audit.securityEvents.read`, `audit.requestLogs.read`, wajah ke saath). Request logs 60 second ke chunk me likhe jaate hain (D-479), to nayi line ek minute tak me dikhti hai.
- **App:** `/audit` (`audit.tsx`, apna lazy chunk; nav me "Audit", page ki permission `audit.entries.read`): tabs Entries, Security events aur Request logs (`choices.tsx`, har tab apni permission se). `audit-views.ts`: har tab ki khidkiyan (entries aur security events: 24 ghante default, 7 aur 31 din; logs: 15 minute, 1 ghanta default, 6 aur 24 ghante; "Custom" pe DateRangePicker time ke saath, seema ki galti field pe; preset ki khidki "Show" pe nahi, code ke baad pehle page ke read pe banti hai aur ek minute aage khatm hoti hai, to read ki apni entry aur log ki line usme; "Load more" pehle page ki hi khidki rakhta hai), filters (account id, request id, action, kind) aur "kaun" ("You", id ka aakhri hissa, "The system", "No account", "Not signed in"). Wajah ka box (10 se 500 akshar, ginti ke saath) sirf page ki memory me; pehli read ke baad "Reason: ..." aur "Change reason". "Show" hi akela read: address me tab, khidki aur filters, aur history ke state me us read ka number, to Back pichhli read memory se dikhata hai (dobara nahi padhta); har read `useStepUp().run` se, React Query me `retry`, focus, reconnect aur timer ka refetch band; page chhodte hi saari reads cache se hatti hain. Lists `frontend-data-table` pe (`md` se table, phone pe cards, "Load more" cursor se); entries pe khoye din (`lostDays`) ki chetavni. Detail side sheet me (`audit-details.tsx`): poore ids copy ke button ke saath, badle fields (dikhe to pehle aur baad, chhupe to sirf naam; audit ke apne read ki entry me "Filters": diye filters ke naam, D-487), hash; "Only this account", "Only this request" aur "Request logs" (request ke aas-paas ±30 minute). Code na diya to "were not read" aur "Try again". Help me "Audit" ka hissa.
- **Pehli load:** calendar aur table Audit ke chunk me (gzip 82 kB, sirf page khulne pe); pehli load JS 324.2 kB (350 tak), CSS 15.1 kB.
- **Tests:** app ke 52 tests (Audit page ke 10: Show se pehle koi read nahi, wajah aur code, khidki code ke baad tak, address me wajah nahi, detail se "Only this account" aur Back, request logs ki khidki, read ki entry ke "Filters", khoye din aur Load more ki wahi khidki, code band karna aur galti, security events aur "You", request id pe har din, custom khidki, read ke baad "Custom" pe galti agle "Show" pe hi, tabs permission se, "Change reason"; `audit-views` ke 9). Tabs (`choices.tsx`) har label ek line me; 350 px pe bhi teeno tabs page ke andar (jagah kam ho to sirf tabs ki patti scroll). Header ki ghanti (`bell.tsx`, ST-2) ab ek hi count dikhati hai: naya count apni jagah aata hai aur purana turant hat-ta hai (pehle dono ek pal saath rehte the, "811", jo button ke naam "Inbox, 11 unread" se alag tha; E2E ke axe ne pakda). FL-3 ke E2E me Master ka Audit: wajah aur dobara code, apni read ki entry, security events, aur request logs me read ki apni line (ek minute tak dobara "Show"); `/audit` pe axe.

**Code ka roop (ST-4, D-521):**

- **Contracts:** `kill-switch.ts` me `defineKillSwitch` (key `<service>.<naam>`, code `<SERVICE>_<NAAM>_PAUSED` 503, title, users ka sandesh aur description ki seema). `services/media.ts`: switch `media.uploads` (`MEDIA_UPLOADS_PAUSED`, "Uploads are paused right now.") aur audit ka kaam `media.killSwitch.changed` (media ab audit ka producer). `services/gateway.ts`: list `KILL_SWITCHES`, permissions `gateway.kill_switch.read` (bina code) aur `gateway.kill_switch.change` (code ke saath), routes `GET /api/v1/gateway/kill-switches` aur `PUT /api/v1/gateway/kill-switches/:key`. `services/identity.ts`: permission `identity.sessions.end_all` (code ke saath, sub-role nahi), route `POST /api/v1/identity/sessions/end-all` (jawab `{ ended }`), audit ka kaam `sessions.endedAll`, allowlist ki entry me `keepsYouIn`, error `IDENTITY_ALLOWLIST_SELF` (409).
- **`backend-events`:** `kill-switches.ts`: collection `settings` (`_id` switch ki key, value, kab aur kisne), `createKillSwitches` (`isOn`, `refuseIfOn`, `states`, `set`; badlav aur audit event ek transaction me, wahi halat dobara pe kuch nahi), `pausedError` aur facade `killSwitchesFacadeOf(service)`. Saath me ST-5 ki settings bhi isi collection me aayengi (D-521 niyam 2).
- **Services:** media me outbox aur dispatcher, `signUpload` sabse pehle switch dekhta hai ([06-media](../06-media/TASK.md) §3.1 niyam 5). Identity me "End all sessions" aur allowlist ki rok ([08-identity](../08-identity/TASK.md) §3.13). Gateway ke do routes ([09-gateway](../09-gateway/TASK.md) §3.7). Notify ki band list me alerts `gateway.killSwitch.on` aur `identity.sessions.endedAll` (dono security box, gambhirta 1). `frontend-api-client` me 503 `_PAUSED` ka `paused` kind, bina retry ([03-frontend-kit](../03-frontend-kit/TASK.md) §3.6).
- **App:** `/access` (`access.tsx`, apna lazy chunk; nav me "Access" chaabi ke icon ke saath, page ki permission `identity.allowlist.read`): tabs Allowlist aur Kill switches (`choices.tsx`, har tab apni permission se, `?view=`). Allowlist: "Show the allowlist" pe code, phir "Add email" (email aur note, `FieldRow`, `md` se do column) aur list (`frontend-data-table`: email aur "Lets you in", type, note, kab, Remove; phone pe cards); Remove ka dialog "Their sessions end now"; akeli entry ka Remove band; code na diya to "was not read" aur "Try again"; page chhodte hi list cache se hat-ti hai. Kill switches: har switch ek card (Running ya Paused, kya rukta hai, "Users see", aakhri badlav kab aur kisne), "Pause uploads" aur "Resume uploads" dialog aur code ke saath; service chup ho to "Not answering" bina button; neeche "End all sessions" ka card aur dialog ("Every other session ends now, in every app. You stay signed in here."). Help me "Access".
- **Pehli load:** Access ka chunk gzip 4.6 kB (sirf page khulne pe; table Audit ke saath saajha chunk me); pehli load JS 325.5 kB (350 tak), CSS 15.2 kB.
- **Tests:** contracts (`kill-switch.test.ts`, gateway, identity aur media ke routes), `backend-events` (`kill-switches.test.ts` aur Mongo pe `kill-switches.int.test.ts`: pehle sab band, on pe record aur audit event, wahi halat dobara pe event nahi, off, anjaan key, outbox fail pe kuch nahi badla, do saath me ek event, schema), media (uploads switch on pe 503 aur koi record nahi, `/ready` aur probe), identity (akeli entry ka 409 aur `keepsYouIn`, "End all sessions" har parivaar me, apna session aur baad wala bache, audit aur alert), gateway (`kill-switches.test.ts`: page, "Not answering", on pe alert, alert fail pe sirf warning, 404 aur 400, permission aur purana code), api-client (`paused` aur bina retry), app ke 63 tests (Access ke 11). FL-3 ke E2E me Master ka Access (allowlist code ke saath, email jodna aur hatana, Uploads pause aur resume, "End all sessions" ke baad apna session chalta) aur `/access` pe axe.

## 4. Niyam

1. Master ke paas koi "decide" permission nahi: listing ki manzoori ya grant dene wala sub-role Master ke account se nahi (SR-037).
2. Har bada kaam D-185 ki list se dobara code (StepUpDialog).
3. Har screen DESIGN §5 ke staff data-dense parivaar ki (DS-5.6): sidebar me sirf permission wale sections.

## 5. Data model aur API

App ka apna data nahi; sab maalik services ke routes se, `frontend-api-client` ke typed client ke saath (CR-27).

## 6. Security

SR-009 (kill switches), SR-037 (Master ki seema), SR-043 (settings aur imports audit me), SR-076, SR-078, SR-100, SR-101; staff app ke saajhe niyam (session 12 ghante, authenticator, SR-005 ke headers).

## 7. Dependencies

- **Tika hai:** `03-frontend-kit`, `08-identity`, `09-gateway`, `04-logs`, `05-audit`, `07-notify`; apne charan me `10-logistics` (location aur area), `14-finance` (payout) aur baaki maalik services ki settings.
- **Owner ke kaam:** Master ka Vercel project ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3); OT-1 (location data) charan 2 ke import se pehle.

## 8. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §2.5 `MASTER` (`AC-MASTER-1` se `AC-MASTER-7`), aur apps ke saajhe criteria.
- **Manuals:** har role ka manual `manuals/master/<ROLE_NAME>.md`, us role ke pehle feature ke PR me ([manuals/README.md](../../manuals/README.md), D-440).
- **Testing:** [testing/MASTER.md](../../testing/MASTER.md), har feature ke PR me (DD-13).

## 9. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #     | Subtask                                                                           | Charan | Size   | Halat |
| ----- | --------------------------------------------------------------------------------- | ------ | ------ | ----- |
| ST-1  | App ka dhaancha, staff ka sign-in, Vercel project, manual aur testing ki shuruaat | 1      | L (4)  | Ho gaya |
| ST-2  | Ops page, ops aur security inbox, alerts ki device subscription (D-508)          | 1      | L (4)  | Ho gaya |
| ST-3  | Logs aur audit dekhna (D-517)                                                     | 1      | M (2)  | Ho gaya |
| ST-4  | Allowlist aur kill switches (D-521)                                               | 1      | M (2)  | Ho gaya |
| ST-5  | Settings ki screen (maalik services ki settings API)                              | 1      | M (2)  | Baaki |
| ST-6  | Location master ka import aur state ka switch aur live                            | 2      | L (4)  | Baaki |
| ST-7  | Roles, sub-roles, grants aur authenticator reset                                  | 3      | L (4)  | Baaki |
| ST-8  | Policies aur seller agreement ke versions                                         | 4      | S (1)  | Baaki |
| ST-9  | Sarkari aur court ke orders, content chhupane ke tools                            | 11     | M (2)  | Baaki |
| ST-10 | Payout batch ki manzoori                                                          | 12     | S (1)  | Baaki |
| ST-11 | Owner ke aankde                                                                   | 13     | M (2)  | Baaki |
| ST-12 | Home carousel ki screen (D-496)                                                   | 5      | M (2)  | Baaki |
|       | **Kul**                                                                           |        | **30** |       |

## Change log

| Version | Date       | Badlav                                                           |
| ------- | ---------- | ---------------------------------------------------------------- |
| v1.0.0  | 2026-11-22 | Module 20 ka pehla spec aur 11 subtasks (D-446); code abhi nahi. |
| v1.0.1  | 2026-12-10 | §3 niyam 12 aur naya ST-12: Home carousel ki screen (D-496, charan 5, M); 28 points. |
| v1.0.2 se v1.0.3 | 2026-12-13 | ST-1 ke code ka roop (D-505): `frontend/master`, routes, Home aur Help, Vercel ki file aur FL-3 ka E2E; pehli load ka budget aur CI ki jaanch (D-506); code branch pe. ST-1 ho gaya: FL-3 ka E2E laptop pe hara; `no-eval.ts`; 4 / 28. |
| v1.0.4 se v1.0.6 | 2026-12-14 | ST-2 ka roop (D-508): ops ka status, dead letter ka retry, backup ki tareekh, Inbox aur device ki push; ST-2 L (4), 30 points. ST-2 ke code ka roop; code branch `feat/app-master-ops` pe, unit aur integration tests aur FL-3 ka E2E (10 / 10) hare. ST-2 ho gaya (PR #181 merge): 8 / 30. |
| v1.0.7 se v1.0.9 | 2026-12-15 | Master me demo ki patti nahi (D-515). Sign-in pages pe Master ka pitch (D-516). ST-3 ka roop aur code (D-517): `/audit` ke teen tabs, wajah aur dobara code, `frontend-data-table`; ST-3 ho gaya, 10 / 30. |
| v1.0.10 | 2026-12-16 | ST-3 PR #200 se merge aur release PR #201 se live. |
| v1.0.11 se v1.0.12 | 2026-12-18 | ST-4 ka roop aur code (D-521): `/access` ke do tabs (allowlist code ke saath, kill switches), "Uploads" ka switch aur "End all sessions"; ST-4 ho gaya, 12 / 30. PR #204 se `prerelease` me merge (`ae123ac`); CI ke saare checks hare, mutation me koi bacha ya timeout nahi. |
