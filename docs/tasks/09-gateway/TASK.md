# TASK 09: gateway (ek darwaza: session, seemaayein aur routing)

> **Status:** v1.0.23 (2026-12-30). Halat: implementation; ST-1 ho gaya (PR #126, D-479); ST-2 ho gaya (PR #128, D-480); ST-3 ho gaya (PR #163, D-492); ST-4 aur ST-5 ho gaye (PR #164, D-492, §3.6). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `09-gateway`, charan 1 (D-446). Progress: 13 / 13 points.

## 1. Lakshya

Backend ka ek hi darwaza: apps ke raaste ka secret, session ki jaanch, CSRF, rate limits, contract se bani routing aur errors ka ek roop, aur saari services ko ek process me jodna (bundle mode, D-049) ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2).

## 2. Scope

**Andar:** gateway (`backend/gateway`, koi database nahi); composition root (bundle aur split mode); edge ke pehre; route manifest se routing; rate limits; `/wake` aur pingers ka `/ping`; request logs ki line.

**Bahar:**

- Session aur revoke ka sach: `08-identity` (gateway uska facade bulata hai).
- `/health` aur `/ready`: `04-logs`.
- Apps ki Vercel rewrite aur headers ka saajha template, aur deploy: `27-operations`.
- Payment webhook ki jaanch (signature): `12-payments`; gateway sirf use tay routes ki list me rakhta hai.

## 3. Functional requirements

### 3.1 Composition root

1. **Bundle mode** (live, Render): saari services ek Express app me; gateway ke middleware ke baad seedha maalik service ka router, localhost HTTP hop nahi ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.4 niyam 10).
2. **Split mode** (laptop): har service alag process; gateway HTTP se aage bhejta hai aur andar ki calls signed (SR-071). Dono me ek hi facade, sirf transport alag.
3. Resolver jaise interfaces ki implementation yahin judti hai; sync calls ka graph bina chakkar ke, CI me jaancha (§2.4 niyam 9).
4. SIGTERM pe: naye requests band, chalte poore (connection jawab jaate hi band; warna khaali connection 120 second, `KEEP_ALIVE_MS`), ticker aur dispatcher ki lease chhodna, queue workers aur DB clients band, sab misaal 25 second me ([OPERATIONS.md](../../OPERATIONS.md) §3 niyam 4).
5. **Code ka roop (D-479):** gateway ka workspace `@beautinique/service-gateway`; `GATEWAY_MODE` `bundle` ya `split`. Har service ka `ServiceModule` (`backend-server-kit` ka type: naam, router, facade ki implementation, `start()`, `stop()`, `/ready` ke checks) composition root me judta hai; har module ke bulaye facades ka graph boot pe aur test me, chakkar pe boot ruk jaaye. Split me gateway route manifest se service pehchaan ke HTTP se aage bhejta hai. SIGTERM aur SIGINT pe chalte requests ko 20 s tak, modules ka `stop()` ulte kram me (logs sabse aakhir), 25 s pe zabardasti exit. Har service ka apna Mongo client, chhota pool (misaal 3). Build har workspace ka tsdown; Render pe ek web service aur ek deploy, `node backend/gateway/dist/main.mjs` saari services ek process me. Split me har service ka process gateway ka `service-main` chalata hai, aur gateway abhi path ke `/api/v1/<service>/` se aage bhejta hai (manifest se ST-3 me); code ke baaki chhote faisle D-479 ke asar me.

### 3.2 Edge ke pehre

1. `/api/*` sirf apps ke raaste ke secret header ke saath; constant-time milaan; badalte waqt purani aur nayi dono values; bina header 403. Tay routes (payment webhook, `/health`, `/wake`, `/ping`) bina secret, apni jaanch ke saath (SR-002).
2. Asli client IP ek helper se: forwarded headers sirf sahi secret ke saath, warna connection ka IP; IPv6 /64 ke hisaab se (SR-003). Render ke peeche "connection ka IP" daayein se teesri entry hai, kyunki Cloudflare, Render ka edge aur Render ka andar ka proxy teeno `X-Forwarded-For` me jodte hain (`GATEWAY_PROXY_HOPS` 3, D-480, D-518); app ke raaste ek aur.
3. `/wake`: sirf `GET`, `204` bina body aur cookie, koi database ya service nahi, redirect nahi; CORS sirf apne apps ke exact origins, bina credentials (SR-089). Har jawab me header `X-Beautinique-Ping`: app ki background ping ka interval minute me (`gateway.wake.pingMinutes`, 0 = band), jise apne apps ke origin `Access-Control-Expose-Headers` se padh sakte hain (D-523). Bahar ke pingers ka alag `/ping` (`src/ping.ts`, D-523 niyam 5): `GET` aur `HEAD`, `204` bina body, `no-store`; CORS, ping ka header aur cookie nahi; database ya service nahi; har network ki minute me 30 ki apni ginti.
4. Render ke public host pe tay routes ke bahar har jawab sabse chhota (SR-105).
5. JSON body misaal 100 KB, request misaal 30 second; health, `/wake` aur `/ping` na version batayein, na database tak jaayein (SR-007).
6. Production config me fake adapter, test seed, test switch ya ghadi badalne ka hook mile to boot pe ruk jaaye (SR-102).
7. **Code ka roop (D-480):** gateway ka pehla middleware `createEdgeGuard` (`src/edge.ts`): har request ko ek request id (`x-request-id`, bahar wala sirf safe ho aur 64 akshar tak ka ho to: audit, request logs aur events itna hi lete hain) aur client ka IP andar ke header `x-beautinique-client-ip` me (bahar se aaya waisa header badal jaata hai); secret header `x-beautinique-edge` jaanch ke baad hat jaata hai. Har app ka apna secret (`GATEWAY_APP_SECRETS`: `<app>=<value>` comma se, contracts ke naam; badalte waqt us app ke do jode): `edgeAppOf` value se app pehchaanta hai aur guard use request ke saath rakhta hai, ST-3 ke CSRF ke liye. Secret ke bina sirf `OPEN_ROUTES` (`GET /health`, `HEAD /health` uptime monitors ke liye (QA-Q-12, D-485), `GET /wake`; aage payments ka webhook), baaki 403 bina body aur `Cache-Control: no-store`. IP `backend-server-kit` ke `clientIpOf` aur `networkOf` se (`GATEWAY_PROXY_HOPS`: live 1, laptop aur test 0; secret sahi ho to ek hop aur). Phir `createDeadline` (30 s pe 503 `SERVICE_UNAVAILABLE` ek roop me, `Retry-After` 5; der se aaya jawab server-kit aur forwarder chhod dete hain), `rejectLargeBodies` (`Content-Length` 100 KB se upar 413), `/wake` (`src/wake.ts`: 204, `Vary: Origin`, CORS sirf `GATEWAY_APP_ORIGINS` (`<app>=<origin>` comma se, contracts ke app naam) ke exact origins pe, credentials kabhi nahi; live (`production`) me har origin `https:`, `http://` sirf laptop ke apps ka, aur live me `http://` origin pe boot `ConfigError` se rukta hai, sandesh me sirf key ka naam, koi value nahi (`liveOriginProblems` in `src/config.ts`; QA-Q-13, D-485); har network minute me 30, process ke andar, 10,000 networks ke baad naya network `many` me; upar 429 aur `Retry-After` bina body), `/health` aur `/ready`, services. SR-102: `ServiceModule.fakes`, production me khaali na ho to `startBundle` modules shuru hone se pehle rukta hai (`src/fakes.ts`). Fake chunne ka tareeka `07-notify` me; handler tak `AbortSignal` ST-3 me; SR-105 ke bytes ki ginti `04-logs` ST-3 me.

### 3.3 Routing aur session

1. Route manifest `shared-contracts` se; jo route contract me nahi wo pahunch se bahar; "public" na ho to bina session 401 (SR-032).
2. Har route ke allowed apps aur token ka `aud`; customer ke token se staff ka route 403 (SR-035).
3. Request ka schema strict, anjaane fields pe 400 (SR-036).
4. Session ki jaanch identity ke facade se; Redis sirf tez cache, khaali ho to database se; sign-out, role khatam aur allowlist se hatna agli request pe asar kare (SR-029).
5. CSRF: badalne wale har route pe `Origin` ki allowlist, custom header (`X-Beautinique-App`, value app ka naam; contracts ka `APP_HEADER`, D-477) aur SameSite; social sign-in ke start aur callback ki alag list, sirf GET (SR-030).
6. `X-App-Version` app ke kam se kam version se purana ho to 426; Delivery ka sync route pichhla version bhi maane ([ARCHITECTURE.md](../../ARCHITECTURE.md) §5 niyam 5).
7. Personal jawab pe `Cache-Control: private, no-store`; public cache sirf tay public GET routes pe, bina `Set-Cookie` (SR-004).
8. Errors ka ek roop aur request id: jawab, logs, facade calls, events (`correlationId`) aur audit me wahi id; 500 pe stack nahi (§5 niyam 8, SR-077).

### 3.4 Rate limits (SR-008)

IP aur account dono pe; seemaayein settings se. Sign-in, codes, payment shuru, review, report aur daawa fail-closed (Redis na mile to 503); padhne wale routes fail-open, process ki apni chhoti seema ke saath; 429 pe `Retry-After` aur saaf sandesh. Counter `02-platform` ke `backend-server-kit` se.

### 3.5 Logs ki line

Har request ki line `04-logs` ko, SR-077 ke fields ke saath; background ke calls (`X-Activity: background`) ka nishaan, taaki session ka "aakhri kaam" na badle (SR-094).

### 3.6 ST-3 se ST-5 ka code (D-492)

Do PR (Q-422): pehla ST-3 (identity ke session cache samet), doosra ST-4 aur ST-5, pehle ke merge ke baad.

1. **Gateway ka gate (`src/gate.ts`, ST-3):** edge, deadline, body ki seema, `/wake`, `/ping` aur `/health` ke baad, services se pehle, sirf `/api` pe. Kram, aur pehli "na" pe ruk jaata hai: (a) manifest (contracts ke saare routes se boot pe ek baar, `createRouteMatcher`, CR-40): manifest ke bahar ya galat method 404; (b) app: edge ke secret ka app, `X-Beautinique-App` wahi ho, aur route ke `apps` me ho, warna 403 (SR-035); (c) CSRF: GET ke alawa har method pe `Origin` usi app ka exact origin (HEAD ka koi route nahi, to manifest use pehle hi 404 deta hai) (`GATEWAY_APP_ORIGINS`), na ho to bhi 403 (SR-030); (d) `X-App-Version` (`MAJOR.MINOR.PATCH`) app ke kam se kam version (setting `gateway.appVersion.minimum`, default `0.0.0`) se purana, galat ya na ho to 426; (e) public na ho to access cookie ka token identity ke `authenticate` ko (app aur `X-Activity: background` ke saath): cookie na ho, `invalid` ya `ended` to 401, identity na mile to 503 (SR-029, SR-031, SR-032). Saare jawab ek roop me, request id ke saath, `private, no-store`.
2. **Actor services tak:** live ke bundle me request ke saath (gateway ka `WeakMap`), aur har service ka `actorOf` use padhta hai (`OpenDeps.actorOf`, `NO_SESSION` hata). Laptop ke split me gateway actor ko andar ke header `x-beautinique-actor` me bhejta hai, kit ke `signCall` se signed (request id samet, facades wali key, SR-071); service ka process `createVerifier` se jaanch ke hi maanta hai. Bahar se aaya waisa header (aur `x-bq-*`) edge pe hi hat-ta hai.
3. **Handler ka `AbortSignal` (D-480 se baaki):** kit ke `HandlerContext` me `signal`: jawab pehle chala jaaye (gateway ki 30 second ki deadline) ya client chala jaaye to abort.
4. **Cache headers:** kit pehle se personal jawab pe `private, no-store`, public GET pe `public, max-age` aur cookie wale jawab pe hamesha `private, no-store` deta hai (SR-004, D-489); gateway ke tests ise bundle aur split dono raaste pe jaanchte hain.
5. **Session ka cache identity me** ([tasks/08-identity/TASK.md](../08-identity/TASK.md) §3.12): gateway ka apna koi cache nahi. Valkey ka connection live ke bundle me gateway ka hi (`OpenDeps.keyValue`), laptop ke split me identity ke process ka apna.
6. **Rate limits (ST-4, SR-008):** route ki class se kit ka `createRateLimiter` (Valkey ka counter, gateway ka `GATEWAY_REDIS_URL`). Bina session ke routes ki class IP network (IPv6 /64) pe, signed-in ki account pe; upar se har IP network pe saare `/api` ki kul seema minute me 600. IP wali ginti session ki jaanch se pehle, account wali uske baad. Seemaayein settings (`gateway.rateLimit.*`, code me, sirf release se badalti hain, D-522): SR-008 ki misaalein, padhna account minute me 300 aur bina session IP minute me 300, payment shuru account ghante me 10, bina session ke likhne wale IP minute me 120, delivery code ki class account minute me 60; Valkey band pe fail-open classes ki process ki seema har key minute me 60. Code (`src/rate-limits.ts`): chaar settings `gateway.rateLimit.network`, `.account` (har class ki seema), `.total` aur `.fallback`; Valkey ki keys `bq:gateway:rl:` ke neeche (`<class>:ip:<network>`, `<class>:account:<id>`, kul `read:api:<network>`). Gate me kram: network ki ginti (kul, phir public route ki class) manifest ke 404 se bhi pehle, taaki anjaan raaston ki bauchhar bhi gine; account ki ginti session ke baad. Valkey band ho to kul seema apni 600 hi rehti hai, process ki apni ginti se (owner, D-492), aur fail-open classes pe 60; fail-closed class 503 `Retry-After` 5. Valkey chup ho (connection juda, jawab nahi) to requests wala client (`src/key-value.ts`; identity ka session cache bhi isi pe) 1 second me jawab chhod ke connection bhi chhodta hai: usi waqt se wahi raaste chalte hain, agli requests bina intezaar ke (RT-47). Process rukte waqt ye client 1 second me band hota hai. Job queues ka connection alag hai, uspe ye seema nahi.
7. **Logs ki line (ST-5, SR-077, SR-094):** jawab poora hone pe `logs.append`: route ka template (manifest se), status, samay, IP, app, account, browser ka chhota roop (80 akshar tak, apna chhota parser), error code aur `background`. Bina secret ke ruke requests `rejected`, `/wake` ki ping `wake` aur bahar ke pingers ka `/ping` `ping` (D-523 niyam 5); `/health` ki line nahi. Code (`src/request-log.ts`): sabse pehla middleware, line jawab ke `close` pe (jawab poora ho ya client chala jaaye, ek hi baar); route manifest ka template, open route ka apna path, warna `/*` (path kabhi nahi); error code sirf error wale jawab (400 ya upar) ki body ke shuru se (`{"error":{"code":"…"`, bundle me kit ka JSON, split me service se piped; pehle 128 bytes hi rakhe jaate hain); client jawab se pehle chala jaaye to status 499; browser ka roop jaise `Chrome 131 on Android` (Brave aur Vivaldi apna User-Agent Chrome jaisa bhejte hain, to Chrome dikhte hain); logs line na le to gateway ka error log, jawab wahi. Bundle me line tabhi jab logs module chal raha ho.

### 3.7 Kill switches (D-521), `20-app-master` ST-4 ke PR me

1. **Routes (`src/kill-switches.ts`):** `GET /api/v1/gateway/kill-switches` (`gateway.kill_switch.read`, bina code) aur `PUT /api/v1/gateway/kill-switches/:key` (`gateway.kill_switch.change`, code ke saath), sirf Master app. Ops page ke routes ke saath gateway ke apne kit pe (`own`), bundle aur split dono me.
2. **Padhna:** contracts ki list `KILL_SWITCHES` se, sirf judi services ke switch; har maalik service se `killSwitchStates` saath-saath, 5 second me jawab nahi to us service ke switch "Not answering", baaki page chalta hai.
3. **Badalna:** anjaan key ya na judi service ka switch 404. Actor aur grant se audit ka actor, IP aur browser (512 akshar tak) service ke `setKillSwitch` ko; badlav aur audit wahi service ek transaction me karti hai. Switch naya "on" hua to notify ka alert `gateway.killSwitch.on` (gambhirta 1); alert na ja sake to sirf warning. Media ki registry entry ab `delivery` leti hai (media ka outbox).

### 3.8 Settings (D-522), `20-app-master` ST-5 ke PR me

1. **Routes (`src/settings.ts`):** `GET /api/v1/gateway/settings` aur `PUT /api/v1/gateway/settings/:key` (dono `gateway.settings.read`, bina code), sirf Master app; ops page aur kill switches ke saath `own` pe, bundle aur split dono me.
2. **Padhna:** `SETTINGS_SERVICES` (identity, notify, media) me se judi services se `settingStates` saath-saath, padhne wale ka actor call me; 5 second me jawab nahi to us service ka "Not answering", baaki page chalta hai. Saath me gateway ki apni settings (`release`): chaaron rate limits har class ki line ke saath ("300 a minute") har app ka sabse purana version, aur app ki background ping ka interval (`gateway.wake.pingMinutes`, "Every 10 minutes", D-523); ye code me, sirf release se badalti hain ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.4 niyam 7 ki chhoot).
3. **Badalna:** key ka pehla hissa service; `SETTINGS_SERVICES` me nahi ya judi nahi to 404. Value (poora number, ya `null` yaani default), wajah, IP aur browser (512 akshar tak) maalik service ke `setSetting` ko, bulane wale ka asli actor call me: permission (`<service>.settings.change`) aur taaza code service khud jaanchti hai (SR-071), gateway nahi.
4. **Bundle ki delivery:** registry me likhe subscribers bhi raasta maane jaate hain, kyunki notify (producer) audit (subscriber) se pehle khulta hai; khulne ke baad `assertInboxes` dono milata hai. Notify ki registry entry ab `delivery` leti hai.

## 4. Niyam

1. Gateway ka koi database nahi; settings aur sach maalik services me ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2).
2. Doosri service ka database koi nahi padhta; sirf facade aur events (SR-071, CR-13).
3. Finance kisi tez padhne wale raaste me nahi bulaya jaata (§2.4 niyam 9, R-014).

## 5. Data model

Koi database nahi. Redis (Render Key Value) me gateway ka sirf rate limit ke counters; session ka 60 second ka cache identity ka hai (D-492), aur dono sach nahi ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.1, §6 niyam 11).

## 6. API

Gateway ke apne routes: `/wake` aur `/ping`. Baaki saare routes maalik services ke, contracts se ([tasks/README.md](../README.md)). Events: na bhejta, na leta (§2.2).

## 7. Security

SR-002, SR-003, SR-004, SR-007, SR-008, SR-029, SR-030, SR-032, SR-035, SR-036, SR-071, SR-089, SR-094, SR-102, SR-105. Route manifest aur rate limit ka counter kernel ke hisse hain: mutation (RT-21). Contracts ka har route har app se asli gate pe: `route-matrix.test.ts` (RT-35).

## 8. Dependencies

- **Tika hai:** `02-platform`, `04-logs`, `08-identity`.
- **Is pe tike:** saare apps aur services ke routes; `27-operations` ka pehla deploy.
- **Owner ke kaam:** Render ki web service aur Key Value, pehle live deploy se pehle ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.2 `GATEWAY` (`AC-GATEWAY-1` se `AC-GATEWAY-10`).
- **Manuals aur testing:** gateway kisi role ka feature nahi, isliye laagu nahi.

## 10. Subtasks

Saare charan 1 me ([PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5, D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                  | Charan | Size   | Halat             |
| ---- | ------------------------------------------------------------------------ | ------ | ------ | ----------------- |
| ST-1 | Composition root: bundle aur split mode, resolvers, SIGTERM              | 1      | L (4)  | Ho gaya           |
| ST-2 | Edge ke pehre: secret header, asli IP, `/wake`, chhota jawab, seemaayein | 1      | M (2)  | Ho gaya           |
| ST-3 | Route manifest se routing, session, CSRF, app version, cache aur errors  | 1      | L (4)  | Ho gaya (PR #163) |
| ST-4 | Rate limits: fail-closed aur fail-open                                   | 1      | M (2)  | Ho gaya (PR #164) |
| ST-5 | Request logs ki line aur background ke calls                             | 1      | S (1)  | Ho gaya (PR #164) |
|      | **Kul**                                                                  |        | **13** |                   |

## Change log

| Version            | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0             | 2026-11-22 | Module 09 ka pehla spec aur 5 subtasks (D-446); code abhi nahi.                                                                                                                                                                                                                                                                                                                                     |
| v1.0.1 se v1.0.3   | 2026-12-01 | Custom header ka naam `X-Beautinique-App`, contracts ke `APP_HEADER` se (D-477). ST-1 ka roop (D-479, §3.1 niyam 5) aur code branch pe: 4 / 13.                                                                                                                                                                                                                                                     |
| v1.0.4 se v1.0.5   | 2026-12-02 | ST-1 ho gaya: PR #126 merge (`04acc50`). ST-2 ka roop (D-480, §3.2 niyam 7) aur code branch pe: 6 / 13.                                                                                                                                                                                                                                                                                             |
| v1.0.6             | 2026-12-02 | ST-2 ho gaya: PR #128 merge (`19ce134`).                                                                                                                                                                                                                                                                                                                                                            |
| v1.0.7             | 2026-12-03 | §3.2 niyam 7: live pe `GATEWAY_APP_ORIGINS` ka har origin `https:`, `http://` origin pe boot rukta hai (QA-Q-13, D-485).                                                                                                                                                                                                                                                                            |
| v1.0.8 se v1.0.10  | 2026-12-09 | §3.6: ST-3 se ST-5 ka roop (D-492, Q-420 se Q-422), do PR; §5: session ka cache identity ka. ST-3 ka code branch pe; §3.6 niyam 5 me Valkey ka connection; CSRF me HEAD ka zikr hata (uska koi route nahi).                                                                                                                                                                                         |
| v1.0.11 se v1.0.13 | 2026-12-10 | PR #163 merge: ST-3 ho gaya; ST-4 aur ST-5 ka code branch pe (§3.6 niyam 6 aur 7 me code ka roop, Valkey band pe kul seema 600, owner): 13 / 13. `HEAD /health` bhi khula (QA-Q-12), PR #169 se `prerelease` me (`d141829`). PR #169 merge (`d141829`).                                                                                                                                             |
| v1.0.14            | 2026-12-15 | ST-4 aur ST-5 ki halat "Ho gaya": dono PR #164 se `prerelease` me (merge `87552f0`, 2026-12-10).                                                                                                                                                                                                                                                                                                    |
| v1.0.15 se v1.0.17 | 2026-12-18 | §3.2 niyam 2: Render ke peeche daayein se teesri entry, `GATEWAY_PROXY_HOPS` 3 (live naap, D-518). §3.7: kill switches ke do routes (D-521).                                                                                                            §3.8: Master ki settings ke do routes, gateway ki apni settings sirf release se, aur bundle ki delivery registry ke subscribers se (D-522). |
| v1.0.18 se v1.0.19 | 2026-12-19 | §3.2 niyam 3 aur §3.8: `/wake` ke jawab ka header `X-Beautinique-Ping` aur gateway ki setting `gateway.wake.pingMinutes` (D-523). Bahar ke pingers ka `/ping` (`GET` aur `HEAD`, apni ginti, logs me `ping`), D-523 niyam 5.                                                                                                                                                                        |
| v1.0.20            | 2026-12-24 | §3.6 niyam 6: Valkey chup ho to requests wala client 1 second me aage badhta hai (RT-47). |
| v1.0.21 se v1.0.22 | 2026-12-25 | §3.2 niyam 7: bahar ki request id 64 akshar tak. §3.1 niyam 4: khaali connection 120 second, rukte waqt jawab jaate hi band. |
| v1.0.23            | 2026-12-30 | §7: route × app ka matrix (RT-35). |
