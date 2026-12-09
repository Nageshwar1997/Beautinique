# TASK 08: identity (accounts, sign-in, sessions, roles aur grants)

> **Status:** v1.1.10 (2026-12-09). Halat: implementation; charan 1 teen PR me (D-488); pehla PR (ST-1 aur ST-2) ho gaya: PR #137 merge (`adaff0d`), code ka roop §3.9 me. Doosra PR (ST-3) ho gaya: PR #138 merge (`1f15966`, 2026-12-09), release PR #160 (`67306c0`), code ka roop §3.10 me (D-489). Teesre PR (ST-4) ka roop §3.11 me (D-491), code branch pe. Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `08-identity`; charan 1 se shuru (D-446). Progress: 10 / 32 points.

## 1. Lakshya

Har app parivaar ka apna account (D-304), har app ka apna sign-in aur cookies (D-186), staff pe authenticator, sessions jo chori pakad lein, aur roles aur grants jo scope ke saath kaam ka haq tay karein ([ARCHITECTURE.md](../../ARCHITECTURE.md) §11).

## 2. Scope

**Andar:** identity service (`backend/identity`): accounts aur insaan ka jod, allowlist, credentials, authenticator aur recovery codes, sessions, devices, signing keys, roles, grants aur scope, invites, consents aur 18+ ka record, account delete.

**Bahar:**

- Har request pe session ki jaanch aur rate limit: `09-gateway` (identity ka facade bulata hai).
- Codes ke emails bhejna: `07-notify`.
- Sign-in ki screens: `03-frontend-kit` ka `frontend-auth-ui` aur apps ke modules.
- Kaun kis role ko appoint kare uski screens: `20-app-master` aur baaki staff apps.

## 3. Functional requirements

### 3.1 Accounts aur allowlist

1. Har app parivaar (customer, seller, partner, Creator, staff) ka alag account; email wahi ho sakta hai, unique `(emailNorm, family)` (D-304, SR-092).
2. `emailNorm`: aage-peeche ki jagah hatao, lowercase, domain IDNA se ASCII; `+` aur dots waise hi (SR-092).
3. Owner ke har role ka alag account, sab ek insaan se jude (D-017, D-047).
4. Live site pe sign-up, sign-in aur order sirf allowlist ke emails se, setting se, bina deploy (D-133). Entry ka type `exact` ya `aliases`; `aliases` sirf owner ke base emails pe, testers ki entry hamesha `exact` (SR-092, D-405). Allowlist se email hate to uske saare sessions band.
5. Allowlist ke bahar har raasta (password, social, email code, invite, seller aur partner sign-up, waitlist) pe account nahi aur "demo store" ka sandesh (SR-018).

### 3.2 Password aur rok

1. 12 se 128 akshar, koi "capital aur number" niyam nahi; leak hue passwords ki range API se jaanch; API band ho to password maana jaaye, nishaan ke saath, aur agle sign-in pe dobara jaanch (SR-013).
2. Galat koshish pe rok IP aur account mila ke: misaal ek IP se 10 galat pe us IP ki 1 ghante rok, sab IPs se 50 pe account 15 minute; rok me bhi reset chale; owner ko alert (D-182, SR-014).
3. Registered aur anjaan email pe ek jaisa jawab, kam se kam tay samay ke baad (SR-019).
4. Code wale emails ki seema: ek email ko ghante me 5 (ek IP se 3), sab mila ke ghante me 30, sign-up din me 20 (misaal) (D-187, SR-020).

### 3.3 Sessions aur tokens

1. Cookies sirf apne host ki: access `__Host-`, `SameSite=Lax`; refresh `__Secure-`, `SameSite=Strict`, sirf sign-in wale API path pe (SR-027).
2. Access token chhota (misaal 10 minute); refresh har istemaal pe badle; purane token ka dobara istemaal pakda jaaye to poori family band aur security email; usi device se misaal 60 second ke andar chori nahi maana jaata (SR-028).
3. Token ka `aud` app; `alg` ki pakki list; signing keys badalna (misaal 30 din); keys na milein to 503 (SR-031, D-197).
4. Umar app parivaar se: Customer 30 din aage, max 90 (D-180); staff 12 ghante, 30 minute bina kaam pe band (D-181); Seller 7 din aage, max 30; Creator 30 din aage, max 90; Delivery usi phone pe misaal 14 din (D-183).
5. Gateway ke liye session aur revoke ki jaanch ka facade (SR-029); background ke calls "aakhri kaam" nahi badhate (SR-094).

### 3.4 Staff ka doosra factor

1. Staff apps me har sign-in pe authenticator code (TOTP); wahi code dobara nahi (D-199, SR-011).
2. Recovery codes sirf hash, ek baar (SR-022).
3. Step-up: D-185 ki tay list ke kaam pe taaza code, misaal 5 minute ki khidki (SR-026).
4. Authenticator kho jaaye: pehle recovery codes, phir Master se reset (code, audit, saare sessions band, email, owner ko alert); Master ka reset recovery codes ya laptop ka break-glass command (D-200).

### 3.5 Roles, grants aur scope ([ARCHITECTURE.md](../../ARCHITECTURE.md) §11)

1. Role permissions ka set, data me; shuru ke roles release step ke seed se; Master bina deploy naya sub-role bana sake, par SR-037 wali permissions kisi sub-role me nahi.
2. Grant = account + role + scope + shuru aur khatam ki tareekh + kisne diya; har badlav dobara code ke saath aur audit me.
3. Scope ke type `self`, `seller`, `state`, `district`, `subDistrict`, `hub`, `warehouse`, `national`, `global`; kaun kise appoint kare §11 niyam 5 ki table se; koi khud ko ya barabar wale ko appoint nahi (SR-037).
4. Kaam ka bantwara (§11 niyam 6) ke niyam jo identity pe tike hain.

### 3.6 Invites

Staff aur partners sirf invite se: ek baar, misaal 72 ghante, usi email se; token sirf hash (SR-025).

### 3.7 Seller aur partner parivaar

1. Seller sign-up allowlist se (SR-018); seller ka staff sirf Account Owner de; authenticator jokhim ke hisaab se (D-184, SR-024); seller ka grant `catalog.seller.statusChanged` se.
2. Delivery partner: email aur password, Hub Manager ka manzoor ek phone, session usi phone pe; Hub Manager session band kar sake (D-183); partner ka grant `logistics.partner.activated` se.

### 3.8 Customer

1. Sign-up sirf 18+, aur har consent ka record (notice ka version, samay, raasta), sirf jodne wala; marketing opt-in alag aur khaali shuru (D-038, D-150, D-255).
2. Sign-in ke teen raaste: password, email code (ek baar, 5 koshish, 10 minute, usi browser me; SR-015) aur social (Google, LinkedIn, GitHub; `state`, PKCE, `nonce`, verified email; aakhri tareeka hatana mana; SR-017) (D-021).
3. "My devices" se session band; security badlav pe dobara pehchaan (D-180).
4. Profile sudhaar, marketing consent band, aur account delete: dobara pehchaan, 7 din me wapsi, phir `identity.account.erased` (D-151, SR-066).

### 3.9 ST-1 aur ST-2 ka code (D-488), pehla PR

1. **Service:** workspace `@beautinique/service-identity` (`backend/identity`), gateway me laptop ka split port 8004 aur live ka bundle, audit ke baad (identity notify aur audit ko bulata hai). Apna cluster (D-011): app user `readWrite` (`IDENTITY_MONGO_URI`) aur release user (`IDENTITY_RELEASE_MONGO_URI`, sirf boot ke release step me, notify jaisa; [ARCHITECTURE.md](../../ARCHITECTURE.md) §10.4 niyam 5), `IDENTITY_MONGO_DB`; `IDENTITY_BLIND_KEYS` (codes ke hash, `backend-crypto` ka keyring; nayi key `npm run blind:key -w @beautinique/service-identity` se, jo sirf terminal me dikhati hai); `IDENTITY_LEAK_CHECK` `hibp` ya `fake` (fake sirf laptop aur tests me, readiness me `identity:leakCheck`; live pe boot ka pehra, SR-102). Keys `.env.example`, `render.yaml` aur [OPERATIONS.md](../../OPERATIONS.md) §4 me; identity ka Atlas owner ka kaam ([OWNER_TASKS.md](../../OWNER_TASKS.md)).
2. **Accounts (ST-1, D-304):** `accounts`: `family` (`customer`, `seller`, `partner`, `creator`, `staff`), `emailNorm`, `personId`, `status` (`active`, `disabled`), `createdAt`; unique index `(emailNorm, family)`. Account banane ke raaste aage: Master ka command ST-4 me (D-488), invites ST-6, sign-up apne charan me. Is PR me model aur repository, aur notify ka resolver: identity ke facade ka `emailOf(accountId)`. Resolver gateway me banta hai (composition root), taaki notify aur identity ek doosre ko na bulayein ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.4 niyam 9); notify ka `IDENTITY_NOT_JOINED` hat gaya. App se parivaar ek function `familyOf(app)` se: staff ke 7 apps (`STAFF_APPS`, identity ke contract me) `staff`, `delivery` `partner`, baaki app apna naam.
3. **`emailNorm` (ST-1, SR-092):** ek function: aage-peeche ki jagah hatao, lowercase, ek hi `@`, local hissa sirf ASCII (warna saaf sandesh), domain `domainToASCII` se (na bane to galat email), `+` aur dots waise hi. Mailbox key: local hisse me pehle `+` se aage ka hissa hata ke.
4. **Allowlist (ST-1, D-133, SR-018, D-405):** `allowlist`: `emailNorm` (unique), `kind` (`exact`, `aliases`), `note`, `addedBy`, `addedAt`. Ek hi function `isAllowed(emailNorm)`: `exact` me poora mel; `aliases` me wahi local hissa, phir `+` aur kuch bhi, aur wahi poora domain. Routes contracts ki `services/identity.ts` me, Master app, scope `global`, authenticator aur step-up (D-185): `GET /api/v1/identity/allowlist` (permission `identity.allowlist.read`), `POST /api/v1/identity/allowlist` aur `DELETE /api/v1/identity/allowlist/:entryId` (permission `identity.allowlist.change`, sub-role me nahi). Master ke route se sirf `exact` entry judti hai; `aliases` sirf laptop ke command se (owner ke base emails, D-488). Har badlav audit me (`identity.audit.recorded`: `allowlist.added`, `allowlist.removed`), entry ke saath ek hi transaction me outbox se; audit me sirf `kind` dikhta hai, email chhupa (identity audit ka pehla producer). Hatane pe us email ke sessions band hona ST-3 ke PR me (sessions wahin bante hain). Gateway ke session (uska ST-3) tak ye routes `NO_SESSION` se 401.
5. **Password (ST-2, SR-013):** 12 se 128 akshar (Unicode code points), koi aur niyam nahi. Hash argon2id Node ke `crypto.argon2` se (m=19 MiB, t=2, p=1, 16 byte salt, 32 byte tag), PHC roop me `credentials` me; ek process me ek saath 2 hash tak (512 MB). Leak ki jaanch HIBP Pwned Passwords ki range API (SHA-1 ke pehle 5 hex, padding ke saath, 3 s ki seema); API band ho to password maana aur `leakCheckPending`, agle sign-in pe dobara (sign-in ST-3 ke PR me). Fake ek chhoti tay list se.
6. **Rok (ST-2, D-182, SR-014):** identity ke database me, Valkey me nahi (sirf galat koshish pe likhna hota hai, aur restart pe ginti nahi khoti, R-010): `sign_in_failures` (account, IP ka key (IPv6 ka /64), samay; TTL) aur `sign_in_locks` (account aur IP, ya poora account; `until`; TTL). Ek IP se 15 minute me 10 galat: us IP se us account pe 1 ghante rok; saare IPs se 15 minute me 50: account pe 15 minute. Rok ke dauraan koshishein gini nahi jaatin, aur reset chalta hai. Rok lagte hi audit me security event aur owner ko alert (notify ki nayi kinds: `identity.signIn.locked`, alert ki key `<scope>:<accountId>`; aur ek IP se usi 15 minute ki khidki me 10 accounts pe galat koshish pe `identity.signIn.spray`, bina key). Numbers `defineSetting` ke default se (notify jaisa): `identity.signIn.lock.*` aur `identity.signIn.spray.accounts`. Is PR me rok ka module aur uske tests; use bulane wala sign-in route ST-3 ke PR me.
7. **Ek jaisa jawab (ST-2, SR-019):** public routes ka jawab registered aur anjaan email pe ek jaisa body, aur shuru se kam se kam 400 ms baad, galti pe bhi (ghadi aur intezaar inject, tests me bina asli intezaar). Allowlist ke bahar ke email ko "demo store" ka sandesh (D-133): error `IDENTITY_NOT_ALLOWLISTED` (403), "This is a demo store: only invited emails can have an account."
8. **Codes aur unki seemaayein (ST-2, D-187, SR-015, SR-020, SR-092):** `codes`: `purpose` (abhi `passwordReset`), `accountId`, hash (`createCodeHasher`, `blind` keys, context `otp` aur code ka id), `attempts`, `expiresAt` (10 minute, TTL), `usedAt`; 6 ank, 5 koshish, ek baar (conditional update). Naya code us account ke usi kaam ke purane codes hata deta hai. Dobara bhejna 3 baar tak ST-4 ke PR me (use `challengeId` wala route chahiye). Code ek `challengeId` se bandha jo maangne wale page ko jawab me milta hai ("usi browser me"); anjaan email pe bhi ek `challengeId` (kahin rakha nahi), taaki jawab ek jaisa rahe. Seemaayein `code_counts` me (key, khidki, ginti; TTL): ghante ki tay khidki, key me email ka blind index (email khula nahi); ek email ko ghante me 5 (ek IP se 3), mailbox key pe bhi wahi, saare emails ghante me 30 (`identity.codes.*` settings). Sign-up ke codes ki seema (din me 20, ek mailbox key pe din me 3) sign-up ke saath judegi; reset ke codes sign-up ki seema se alag. Ginti registered aur anjaan dono email pe, taaki seema ka sandesh bhi ek jaisa; seema pe turant saaf sandesh (429, `Retry-After`). Email notify ke `sendCode` se, request ke andar (D-482); anjaan email pe koi email nahi. Route: `POST /api/v1/identity/password-reset/code` (public, staff ke apps, body `{ email, app }`, jawab `{ challengeId }`; `app` body me kyunki bina session ke route ko app nahi milta, aur wo `STAFF_APPS` me se hi ho sakta hai); reset poora karna (email code, authenticator ya recovery code, naya password) ST-4 ke PR me (D-488).
9. **Tests:** unit (`emailNorm` ki table, allowlist ka mel, password ki lambai, argon2 ka hash aur jaanch, leak ki jaanch fake fetch se, rok ke niyam ghadi ke saath, codes ki seemaayein, 400 ms), aur secondary ke containers pe (release, unique index, rok aur codes ke conditional updates, ek saath do submit pe ek hi chale); contracts me `services-identity.test.ts`, kyunki kernel package ki badli lines pe mutation chalta hai (D-472).

### 3.10 ST-3 ka code (D-489), doosra PR

1. **Kernel (`backend-server-kit`):** nayi `src/cookies.ts`: `parseCookies` (request ka `Cookie` header, pehla naam jeetta hai, galat jodi chhodi jaati hai) aur `serializeCookie` (`HttpOnly`, `Secure`, `SameSite`, `Path`, `Max-Age`; `Domain` kabhi nahi; naam `__Host-` ya `__Secure-` se, `__Host-` ka path `/`, value sirf base64url ke akshar; iske bahar `RangeError`). `HandlerContext` me `cookies` aur `setCookie(cookie)` (function wali field, taaki handler use baaki fields ki tarah nikaal sake); set ki gayi cookies jawab ke `set-cookie` me, galti wale jawab me bhi. Cookie wala jawab hamesha `private, no-store`, cached route pe bhi, taaki shared cache kisi aur ko cookie na de; `SameSite` sirf `Lax` ya `Strict`, type ke bahar ki value pe bhi `RangeError`. `RouteResponse.headers` ki value ek string ya strings ki list. Package ka version 1.0.0 hi: kernel packages ka pehla publish abhi baaki hai (owner ke kehne pe).
2. **Contracts (`services/identity.ts`):** `SESSION_COOKIES` (`access`, `refresh`, `device` ke naam), `SESSION_COOKIE_PATH` (`/api/v1/identity/session`); errors `IDENTITY_SIGN_IN_FAILED` (401) aur `IDENTITY_PASSWORD_RESET_REQUIRED` (403); routes: `POST /api/v1/identity/sign-in` (staff ke apps, public, rate limit `sign-in`, body `{ email, password, app }`, jawab `{ challengeId, next: 'authenticator' }`), `POST /api/v1/identity/session/refresh` aur `POST /api/v1/identity/session/sign-out` (saare apps, public, bina input, 204; D-477). Apna test `test/services-identity.test.ts` me.
3. **Signing keys aur token (`src/tokens.ts`, Q-415):** ES256 ki key sirf process ki memory me (`generateKeyPairSync('ec', P-256)`), `kid` 8 random bytes; 30 din purani ho to sign karte waqt nayi, aur pichhli access token ki umar (10 minute) aur 60 second ki chhoot tak sirf jaanch ke liye. Compact JWS: header `{ alg: 'ES256', typ: 'at+jwt', kid }`, claims `{ iss: 'beautinique-identity', aud: <app>, sub: <accountId>, sid: <sessionId>, iat, nbf, exp }`; signature `ieee-p1363` roop me. Jaanch: token 2,048 akshar tak, teen hisse base64url, header me sirf ye teen key aur `alg` sirf ES256, `kid` jaana hua, signature, phir claims ka strict schema, `iss`, `aud` (maangi gayi app), `nbf` aur `exp` (60 second ki chhoot); har galti ek hi `invalid`.
4. **Device (`src/devices.ts`):** `devices`: `_id`, `tokenHash` (unique, SHA-256), `app`, `createdAt`, `lastSeenAt` (TTL 400 din). Cookie ki value 16 random bytes base64url; anjaan ya galat value pe naya device aur nayi cookie. Actor ka `deviceId` record ka `_id`.
5. **Sign-in ka pehla kadam (`src/sign-in.ts`, Q-413):** `emailNorm`, allowlist (403 `IDENTITY_NOT_ALLOWLISTED`), phir 400 ms ki chaal me: staff account (`familyOf(app)`) `active` ho, uspe rok na ho (`lockout.lockOf`), password sahi ho (galat pe `lockout.recordFailure`); inme se kuch bhi nahi to `IDENTITY_SIGN_IN_FAILED`. Account na ho, band ho ya ruka ho to bhi password ki jaanch jitna samay (settings ka ek nakli argon2 hash, `credentials.checkNone`), taaki samay account ka pata na de (SR-019). Device sirf sahi password pe banta ya dikhta hai. `leakCheckPending` ho to leak ki dobara jaanch (`credentials.recheckLeak`): `leaked` pe `IDENTITY_PASSWORD_RESET_REQUIRED`, `clean` pe nishaan hat-ta hai, `unknown` pe rehta hai. Sahi hone pe `sign_in_tickets` me ticket: `_id` = `challengeId` ka SHA-256, `accountId`, `app`, `deviceId`, `expiresAt` (5 minute, TTL), `usedAt`; `take(challengeId, deviceId, app)` ek conditional update se ek hi baar (ST-4 isi se session kholta hai); galat roop ka `challengeId` seedha kuch nahi.
6. **Sessions (`src/sessions.ts`, Q-414):** `sessions`: `_id`, `accountId`, `personId`, `family`, `app`, `deviceId`, `authenticator`, `stepUpUntil` (ST-4), `createdAt`, `lastActiveAt`, `expiresAt` (bina kaam aur aakhri umar me jo pehle), `maxUntil` (aakhri umar, TTL), `refresh` (`current`, `previous`, `salt`, `orphan`, `rotatedAt`, `rotatedDevice`, `rotatedNetwork`), `endedAt`, `endReason` (`signOut`, `expired`, `idle`, `reused`, `allowlist`); index `accountId_1`. Kaam: `open` (andar ka, ST-4 aur tests ke liye), `refresh`, `end`, `endAllOf`, `authenticate`. Umar parivaar ki table se (D-489 chhota faisla 4). Refresh ka niyam D-489 chhota faisla 5: agla secret = `blind` keyring ka keyed hash (pichhla secret, salt; code hasher ka purpose `refresh_next`). Abhi wala hash mile to nayi jodi aur naya salt; pichhla 60 second me (aakhri baar bhejne se) usi device aur network se aaye to wahi agla token dobara aur `rotatedAt` aage; pichhla baad me ya doosre network se aaye to naya token, aur purana `current` ab `orphan`; `orphan` wapas aaye to session `reused` se band, audit me security event aur security email; koi aur token 401. Har write is shart pe ki `current` aur `rotatedAt` padhe gaye jaise hon (`matchedCount`), do ek saath aayein to doosra dobara padhta hai. Umar khatam ho to `expired` ya `idle` se band aur 401. `authenticate({ token, app, background })`: token ki jaanch, session `_id` se, band na ho, `aud`, `sub` aur app session se milein, `expiresAt` aage ho (warna band karke `ended`); user ke kaam wali request pe `lastActiveAt` aur `expiresAt` minute me ek baar (conditional). Actor: `accountId`, `personId`, `app`, `sessionId`, `deviceId`, `authenticator`, `stepUpUntil`, `grants` (source ST-4 aur ST-5 me, abhi khaali).
7. **Routes aur facade:** refresh: refresh cookie se `refresh`, nayi access aur refresh cookie, 204 (device usi session ka hona zaroori, isliye nayi device cookie nahi); har 401 pe access aur refresh cookie saaf. Sign-out: refresh cookie ka session `signOut` se band (cookie na ho ya galat ho tab bhi), access aur refresh cookie saaf, 204. Allowlist se hatane ke baad (`remove` ab hataayi entry deta hai) jin accounts ko wo entry andar aane deti thi (`accounts.letInBy`) aur ab koi entry nahi deti, unke sessions `allowlist` se band. Facade me naya call `authenticate`: input `{ token, app, background }`, jawab `{ actor }` ya `{ problem: 'invalid' | 'ended' }` (gateway ka ST-3 ise cookie se bulayega).
8. **Notify:** facade me `sendSecurity` (`{ accountId, app, kind: 'sessionReused', at, browser }`), template `security@1` (koi link nahi, D-419), queued email line `other`, pata identity ke resolver se. `SECURITY_KINDS` aur browser ka pattern facade ki halki file `security-kinds.ts` me.
9. **Collections:** `sessions`, `devices`, `sign_in_tickets` identity ke release me; readiness me `identity:keys` (key bani hai).
10. **Tests:** unit: cookies (parse aur serialize ki table, galat naam, path aur value), tokens (sign aur jaanch, `alg: none`, HS256, doosra `kid`, badla signature aur payload, galat `aud`, `exp` aur `nbf`, rotation ghadi ke saath), umar ki table; containers (secondary) pe: sign-in ka pehla kadam (sahi, galat, rok, anjaan email ka ek jaisa jawab, leak ki dobara jaanch), ticket ek hi baar, refresh ki rotation, 60 second ki chhoot, chori pe band aur security email, ek saath do refresh, bina kaam aur aakhri umar, sign-out, allowlist se hatna, facade ka `authenticate`; contracts aur server-kit ke apne tests (kernel ki badli lines pe mutation, D-472).

### 3.11 ST-4 ka code (D-491), teesra PR

1. **Kernel (`backend-crypto`, nayi `src/totp.ts`):** `newTotpSecret()` (20 random byte, base32), `totpUri({ secret, issuer, account })` (`otpauth://totp/...`, SHA1, 6 ank, 30 second), `verifyTotp(secret, code, now)` (aage-peeche ek kadam, har kadam constant-time se; jawab mila hua kadam ya `undefined`), `encodeBase32` aur `decodeBase32` (RFC 4648, bina padding). RFC 6238 ke test vectors se test; kernel hai, to poora mutation (RT-21).
2. **Config:** `IDENTITY_FIELD_KEYS` (`keyringSchema`, Q-416); nayi key `npm run field:key -w @beautinique/service-identity` (sirf terminal me). `.env.example`, `render.yaml` aur [OPERATIONS.md](../../OPERATIONS.md) §4 me; live ki key OT-24.
3. **Authenticator (`src/authenticators.ts`):** `authenticators`: `_id` (account), `secret` (field cipher, jagah `authenticators.secret` aur account), `lastStep`, `recoveryCodes` (10 × `{ hash, usedAt }`), `enrolledAt`. Kaam: `prove(accountId, proof)` (proof code ho to kadam `lastStep` se aage aur conditional update se, SR-011; recovery code ho to unused code ka hash milne pe us jagah ka conditional update, SR-022; jawab bache codes ki ginti), `enroll` (setup se), `renewRecoveryCodes`, `has`, aur `removeAuthenticator` (reset se). Recovery code 10 base32 akshar, `XXXXX-XXXXX` roop me; hash `createCodeHasher` (`blind` keys, purpose `recovery_code`, ref account); typed code me chhote-bade akshar, jagah aur `-` maaf. Setup ke beech ka naya secret bhi field cipher se (jagah `setup_tokens.pendingSecret` aur token ka record).
4. **Setup token (`src/setup.ts`):** `setup_tokens`: `_id` (token ka SHA-256; token 32 random byte base64url), `accountId`, `purpose` (`masterSetup`, `authenticatorReset`), `pendingSecret` (encrypted ya `null`), `attempts`, `expiresAt` (72 ghante, TTL), `usedAt`, `createdAt`. `issueSetupToken` us account ke purane token hata ke naya deta hai. Routes (public, staff ke apps, rate limit `sign-in`): `POST /api/v1/identity/setup/authenticator` (body `{ token }`, jawab `{ email, secret, otpauthUri }`; har baar naya secret) aur `POST /api/v1/identity/setup/finish` (body `{ token, password, code, app }`, jawab `{ recoveryCodes }`): password ki jaanch (SR-013), pending secret pe pehla code, phir ek transaction me token `usedAt`, password, authenticator, 10 recovery codes aur audit; phir security email `authenticatorAdded`. 5 galat code pe token khatam. Galat, chala hua ya purana token `IDENTITY_SETUP_INVALID` (400).
5. **Sign-in ka doosra kadam (`src/sign-in.ts`):** ticket me `attempts` (5). `POST /api/v1/identity/sign-in/authenticator` (staff ke apps, public, rate limit `sign-in`, body `{ challengeId, app, code }` ya `{ challengeId, app, recoveryCode }`, dono ya koi nahi to 400, jawab `{ recoveryCodesLeft }`): ticket usi device aur app ka, account `active` aur bina rok ke, phir code (galat pe ticket ki koshish aur rok ki ginti, `IDENTITY_CODE_WRONG`), phir ticket ek baar (`take`), phir session `authenticator: true` aur cookies. Ticket na ho, purana ho, doosre device ka ho ya koshish khatam to `IDENTITY_CHALLENGE_EXPIRED` (400). Recovery code chale to security email `recoveryCodeUsed`.
6. **Step-up aur recovery codes (`src/authenticator-flows.ts`):** permission `identity.authenticator.use` (scope `self`, authenticator chahiye, step-up nahi). `POST /api/v1/identity/step-up` (session ke path ke bahar, SR-027; body `{ code }` ya `{ recoveryCode }`, jawab `{ stepUpUntil, recoveryCodesLeft }`): session ka `stepUpUntil` 5 minute aage (`STEP_UP_MS`); galat code rok me ginta hai. `POST /api/v1/identity/authenticator/recovery-codes` (body `{ code }`, apna code, D-185): 10 naye codes, purane band, audit (ek transaction me) aur security email `recoveryCodesRenewed`.
7. **Reset poora karna (`src/reset.ts`):** `POST /api/v1/identity/password-reset` (public, staff ke apps, rate limit `sign-in`, body `{ challengeId, emailCode, password, app }` aur `code` ya `recoveryCode`, 204): password ki jaanch (lambai, leak) sabse pehle (`credentials.prepare`); phir email code (`codes.check` `spend: false`, koshish ginti hai, kharch nahi), phir authenticator code ya recovery code, phir email code `codes.consume` (conditional) se; phir ek transaction me password (`credentials.save`) aur audit, us account ke saare sessions band (`passwordReset`), security email `passwordReset` aur owner ko alert. Galat email code ya proof `IDENTITY_CODE_WRONG`, chala ya purana code `IDENTITY_CHALLENGE_EXPIRED`. Dobara bhejna wahi `password-reset/code` route (ghante ki seemaayein).
8. **Master ka reset (Q-418):** `POST /api/v1/identity/accounts/:accountId/authenticator/reset` (Master app, permission `identity.authenticator.reset`: `global`, authenticator aur step-up, sub-role me nahi): sirf staff ka doosra `active` account (apna 403, D-200; na mile to 404); ek transaction me authenticator hata, saare sessions band (`authenticatorReset`), setup token `authenticatorReset` aur audit; phir security email `authenticatorReset` aur owner ko alert. Jawab me ek baar `{ setupToken, expiresAt }` (Q-419), jo Master staff tak khud pahunchata hai. Token se setup ke wahi do routes (naya password, authenticator aur recovery codes).
9. **Master ke roles aur grants (`src/grants.ts`):** `roles`: `_id` (naam), `permissions`, `system`; role `master` har start pe release ke baad code se (permissions ki list code me: abhi ki saari permissions, koi "decide" wali nahi). `grants`: `_id`, `accountId`, `role`, `scope` (`{ type: 'global' }`), `validFrom`, `validUntil`, `grantedBy`, `createdAt`; index `accountId` aur `role_validUntil`. Actor ke grants (`GrantSource`) chalte grants aur unke role ki permissions se. Sub-roles aur appoint ST-5 me.
10. **Command (`src/master.ts`, `bin/master.ts`, `npm run identity:master -w @beautinique/service-identity`):** pehle schema aur roles; phir `setup <email>` (koi chalu Master na ho tab: ek transaction me base email allowlist me `aliases`, staff account (pehle se ho to wahi), `master` grant 1 saal, setup token `masterSetup` aur audit `master.setUp`; token sirf terminal me), `renew` (grant 1 saal aage, audit `master.renewed`) aur `reset` (break-glass: chalu Master ka authenticator hata, sessions band, setup token `authenticatorReset`, audit `master.reset`, ek transaction me; email ya alert nahi). Bina flag laptop ki `.env.development` ka release user; `--from <file>` live ki file (private env folder se, identity ki poori `.env.production` bhi chalegi): file se sirf `IDENTITY_RELEASE_MONGO_URI` aur `IDENTITY_MONGO_DB` padhi jaati hain, baaki keys nahi. Command ko keys nahi chahiye. Grant khatam hone se 30 din pehle owner ko alert `identity.master.ending` (identity ka roz ka job, IST 9 baje, ticker ke saath); lambi neend ke baad ek jaag pe sirf pichhle poore din ka ek alert, chhoote dinon ka nahi.
11. **Notify:** `SECURITY_KINDS` me `authenticatorAdded`, `authenticatorReset`, `recoveryCodesRenewed`, `recoveryCodeUsed`, `passwordReset`; `security@1` me har kind ka apna subject, sandesh aur "kya karein" (koi link nahi, D-419). Alerts ki band list me `identity.password.reset`, `identity.authenticator.reset` (security, gambhirta 2) aur `identity.master.ending` (security, gambhirta 1).
12. **Audit aur errors:** audit actions `authenticator.enrolled` (dikhe `purpose`), `authenticator.reset`, `recoveryCodes.renewed`, `password.reset` (dikhe `proof`), `master.setUp` aur `master.renewed` (dikhe `validUntil`) aur `master.reset`; outbox se usi transaction me, `src/audit-trail.ts` ke ek function se (allowlist bhi ab isi se). Bina session ke kadam (setup, reset) ka actor wahi account. Errors teeno 400: `IDENTITY_CODE_WRONG`, `IDENTITY_CHALLENGE_EXPIRED`, `IDENTITY_SETUP_INVALID` (401 pe app ka client refresh karta hai; 410 contract me nahi).
13. **Tests:** kernel me TOTP (RFC vectors, base32, khidki, galat roop); contracts ka apna test; notify me naye kinds ke sandesh; containers (secondary) pe `test/authenticator.int.test.ts`: pehla Master (command se setup tak), setup token ki 5 koshish, sign-in ka poora raasta, wahi code dobara, ticket ek device pe aur ek baar, recovery code ek baar (chhote akshar aur jagah ke saath), ticket ki 5 koshish aur rok ki ginti, step-up aur uske bina 403, apna reset 403 aur anjaan 404, Master ka reset aur token se naya authenticator, naye recovery codes, reset poora karna (ek saath do pe ek), grant ka alert (6 din ki neend ke baad ek), `renew` aur break-glass `reset`, guards (galat roop ka token, start se pehle finish, ek saath do finish, ek ticket pe code aur recovery code ek saath, beech me band account, beech me khatam session, recovery code se step-up), command ka apna client, readiness, account delete ke hooks; `test/master.test.ts` me command ke arguments (laptop ki poori file aur live ki file se sirf do keys, galat arguments). [ACCEPTANCE.md](../../ACCEPTANCE.md) `AC-IDENTITY-9` aur `AC-IDENTITY-10` ke hisse.

## 4. Niyam

1. Codes, recovery codes aur invite tokens sirf hash ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.3 niyam 7).
2. Code ek baar aur 5 koshish tak, ek conditional update se; delete ka 7 din ka timer, wapsi pe cancel (§10.7 niyam 2).
3. Refresh token `<sessionId>.<random>`, session me abhi aur pichhla hash; consents sirf jodna (§10.7 niyam 1).
4. Master ke paas koi "decide" permission nahi (§11 niyam 6.5).

## 5. Data model

| Collection        | Kaam                                                  | Retention class  | Samay                               |
| ----------------- | ----------------------------------------------------- | ---------------- | ----------------------------------- |
| `accounts`        | Account (parivaar, `emailNorm`, halat), insaan ka jod | `account`        | Delete pe tombstone                 |
| `allowlist`       | `exact` aur `aliases` entries                         | `ref`            | Hamesha                             |
| `credentials`     | Password hash, social links                           | `account`        | Delete pe                           |
| `authenticators`  | TOTP ka secret (encrypted), recovery codes ka hash    | `account`        | Delete pe                           |
| `sessions`        | Session, refresh ka abhi aur pichhla hash, device     | `tech`           | Aakhri umar pe TTL                  |
| `devices`         | Browser ka device: cookie ka hash aur app (D-489); customer ke devices aur partner ka manzoor phone apne subtasks me | `tech` | 400 din bina dekhe TTL |
| `codes`           | Email codes ka hash, koshish ki ginti                 | `tech`           | 10 minute ke baad TTL               |
| `sign_in_tickets` | Sign-in ka ticket: `challengeId` ka hash, account, app, device | `tech` | 5 minute ke baad TTL |
| `setup_tokens` | Ek baar ka setup token ka hash, account, kaam, pending secret (encrypted) (D-491) | `tech` | 72 ghante ke baad TTL |
| `roles`, `grants` | Permissions ke set; account + role + scope + samay    | `ref`, `account` | Grant khatam ke baad audit ke samay |
| `invites`         | Invite token ka hash, email, role, khatam ka samay    | `tech`           | 72 ghante ke baad TTL               |
| `consents`        | Consent aur 18+ ka record, sirf jodna                 | `account`        | Rok ke niyam se                     |

Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2). Fields aur indexes code ke saath is file me judte hain. Token ki signing keys ka koi collection nahi: wo sirf identity ke process ki memory me (D-489).

## 6. API

Routes contracts me ([tasks/README.md](../README.md)): har app ka sign-up, sign-in, sign-out, refresh (route `public` aur bina input ka, kyunki `frontend-api-client` use 401 pe khud background me bulata hai; D-477), codes, authenticator, recovery codes, step-up, devices, profile, delete; staff ke invites, roles aur grants. Facade: gateway ke liye session ki jaanch (§2.3). Bhejta hai: `identity.account.created`, `.changed`, `.erased`; `identity.grant.changed`; `identity.consent.recorded`. Leta hai: `catalog.seller.statusChanged`, `logistics.partner.activated` ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2).

## 7. Security

SR-011, SR-013 se SR-019, SR-022, SR-024 se SR-029, SR-031, SR-037, SR-066, SR-092, SR-094. Sabse zyada jokhim wala module: kernel ke hisse (grants aur scope, step-up ki list) pe mutation (RT-21).

## 8. Dependencies

- **Tika hai:** `02-platform`, `07-notify` (codes ke emails), `05-audit`.
- **Is pe tike:** `09-gateway` aur saare apps.
- **Owner ke kaam:** Google, LinkedIn aur GitHub ke sign-in apps, customer ke charan se pehle ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.3 `IDENTITY` (`AC-IDENTITY-1` se `AC-IDENTITY-13`).
- **Manuals aur testing:** sign-in, devices aur account ke kaam har app ke manual me; saare apps me ek jaisa ho to ek hi baar [manuals/COMMON.md](../../manuals/COMMON.md) me (D-440), aur testing ki file usi app ke module me.

## 10. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446): staff ka sign-in charan 1 me (Master), roles aur invites charan 3 me, seller charan 4 me, customer charan 7 me, delivery partner charan 9 me. Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #     | Subtask                                                                  | Charan | Size   | Halat |
| ----- | ------------------------------------------------------------------------ | ------ | ------ | ----- |
| ST-1  | Service ka dhaancha, parivaar ke accounts, `emailNorm` aur allowlist     | 1      | M (2)  | Ho gaya |
| ST-2  | Password, leak ki jaanch, rok, ek jaisa jawab aur codes ki seemaayein    | 1      | L (4)  | Ho gaya |
| ST-3  | Sessions, cookies, refresh ki family, signing keys aur gateway ka facade | 1      | L (4)  | Ho gaya |
| ST-4  | Staff ka authenticator, recovery codes, step-up aur reset                | 1      | L (4)  | Code branch pe |
| ST-5  | Roles, grants aur scope; appoint ke niyam                                | 3      | L (4)  | Baaki |
| ST-6  | Invites                                                                  | 3      | M (2)  | Baaki |
| ST-7  | Seller parivaar: sign-up, seller ka staff, jokhim wala authenticator     | 4      | M (2)  | Baaki |
| ST-8  | Customer ka sign-up: 18+ aur consents                                    | 7      | M (2)  | Baaki |
| ST-9  | Customer sign-in ke teen raaste                                          | 7      | L (4)  | Baaki |
| ST-10 | "My devices", profile aur account delete                                 | 7      | M (2)  | Baaki |
| ST-11 | Delivery partner: phone ki manzoori aur session                          | 9      | M (2)  | Baaki |
|       | **Kul**                                                                  |        | **32** |       |

## Change log

| Version | Date       | Badlav                                                           |
| ------- | ---------- | ---------------------------------------------------------------- |
| v1.0.0  | 2026-11-22 | Module 08 ka pehla spec aur 11 subtasks (D-446); code abhi nahi. |
| v1.0.1 | 2026-12-01 | Refresh ka route `public` aur bina input ka, `frontend-api-client` ke `refreshRoute` ke liye (D-477). |
| v1.1.1 | 2026-12-03 | Charan 1 ka roop (D-488, Q-410 se Q-412): teen PR; pehle PR (ST-1 aur ST-2) ka code ka roop §3.9 me. |
| v1.1.2 se v1.1.5 | 2026-12-04 | ST-1 aur ST-2 ka code branch pe (D-488), 6 / 32; §3.9 me code ke chhote faisle: resolver gateway me, `familyOf`, audit me sirf `kind`, spray aur alert ki key, `IDENTITY_NOT_ALLOWLISTED`, naya code purane hataye, dobara bhejna ST-4 me, ghante ki khidki aur blind index, sign-up ki seema sign-up ke saath, reset ki body me `app`, blind key ka command `blind:key`. PR #137 merge (`adaff0d`, CI ke saare 6 checks paas): ST-1 aur ST-2 ho gaye. ST-3 ka roop §3.10 me (D-489, Q-413 se Q-415). ST-3 ka code branch pe, 10 / 32: refresh me wahi agla token 60 s tak, baad me naya token aur kabhi na pahuncha token lautne pe copy (D-489 me owner ka jod); §3.10 code ke hisaab se; §5 me `devices` aur `sign_in_tickets`, signing keys sirf memory me. |
| v1.1.6 se v1.1.10 | 2026-12-09 | §3.10 niyam 1: cookie wala jawab hamesha `private, no-store` aur `SameSite` ki jaanch runtime pe bhi (PR #138 ki branch `prerelease` ke saath milne ke baad). PR #138 merge (`1f15966`, 2026-12-09), release PR #160 (`67306c0`): ST-3 ho gaya. §3.11 me ST-4 ka roop (D-491, Q-416 se Q-419), phir code ke saath sudhara (errors 400, step-up ka path, `prove`, `src/grants.ts`, setup me `app`, reset ek transaction me, naye alerts, tests ki list; command ki file se sirf do keys, roz ka alert ek din ka). |
