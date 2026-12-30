# TASK 05: audit (kaun, kya, kab: sirf jodne wala record)

> **Status:** v1.1.18 (2026-12-29). Halat: module poora; ST-1 aur ST-2 ho gaye (PR #134, D-486), ST-3 se ST-5 ho gaye (PR #135, D-487). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `05-audit`, charan 1 (D-446). Progress: 9 / 9 points.

## 1. Lakshya

Staff ke har likhne wale kaam, paise ke kaam, personal data dekhne, aur security events ka aisa record jo sirf judta hai, kabhi badalta nahi, aur jiski chhedchhad roz pakdi jaati hai (SR-076, D-194).

## 2. Scope

**Andar:** audit service (`backend/audit`) aur uska apna Atlas cluster; `audit.recorded` events ka hash chain me judna; security events; roz ki chain aur uski jaanch; purane din ke chunks; audit padhne ka raasta.

**Bahar:**

- Har service ka `audit.recorded` event usi transaction me likhna: `02-platform` ka `backend-events` aur har service ka module.
- Alerts ka bhejna: `07-notify`. Audit dekhne ki screen aur owner ka security inbox: `20-app-master`.
- Din ke aakhri hash ki copy rakhna: `04-logs`.

## 3. Functional requirements

1. **Entry:** har `audit.recorded` event se ek entry: account, insaan ka jod (owner ke saare accounts ek insaan se, D-017, D-047), role, app, session, kaam, cheez, scope, pehle aur baad (chhupa), wajah, nateeja, IP, browser, request id aur samay (SR-076). Har entry ka `contentHash`.
2. **Kya audit me:** staff ka har likhne wala kaam, paise ke kaam, settings aur imports, exports, personal data dekhna, security events, seller ke daam ke badlav aur listing versions; mana hue kaam (403) bhi (SR-076).
3. **Badlav hai to audit hai:** badlav aur `audit.recorded` ek hi transaction me; event likhna fail ho to poora badlav ulta ([ARCHITECTURE.md](../../ARCHITECTURE.md) §3 niyam 10).
4. **Security events:** alag record, 1 saal (D-194). Bahut baar aane wale (customer ka galat password, galat code, rate limit ka 429) per IP aur account ek minute ka ek gina hua record (pehla aur aakhri samay, ginti); staff ke kaam aur baaki security events hamesha ek-ek (SR-100 niyam 2).
5. **Roz ki chain:** roz ka job pichhle din se judi din ki chain (`audit_days`) banata hai aur jaanchta hai; din gayab, ginti ghati ya chain tooti to gambhirta 1 ka alert (SR-076, SR-078, SR-100 niyam 1). Finance wali jaanch hafte me ek, Neon ke ghante dekh ke (R-014).
6. **Din ka hash bahar bhi:** har din ki chain ka aakhri hash `04-logs` me aur owner ke roz ke security saar me (SR-100 niyam 1).
7. **Purane din ke chunks:** misaal 30 din se purane din ek gzip chunk (`audit_chunks`) me, hash ke saath; kram: chunk likho, hash jaancho, phir entries ka TTL chunk ki umar se misaal 15 din baad; chunk misaal 7 din peeche ho to alert; chunk ki umar setting se ([ARCHITECTURE.md](../../ARCHITECTURE.md) §8 niyam 4, §10.8 niyam 2 aur 3).
8. **Padhna:** owner aur Internal Auditor apne permission ke saath, filters (samay, account, kaam, cheez, request id) se, cursor pages me; audit padhna bhi audit me.

**Code ka roop (D-486):**

1. **App user:** ek custom role: `audit_entries`, `audit_days`, `audit_chunks`, `security_events` aur `processed_events` pe sirf `find` aur `insert`; `timers` aur `dead_letters` pe `find`, `insert` aur `update`; `leases` pe `find`, `insert`, `update` aur `remove`; `migrations` pe sirf `find`. Role ki list code me ek jagah; containers ke tests usi se role aur user banate hain; Atlas me owner banata hai.
2. **Entries events se:** contracts me `*.audit.recorded` ka contract (data ka ek roop, har producer ka apna type). Server-kit ke `ServiceModule` me subscriber ke inboxes, gateway ke `OpenDeps` me producer ka delivery transport (bundle me process ke andar, split me signed HTTP aur `/internal/events/<subscriber>`).
3. **Insaan aur role:** actor me `personId` aur har grant me `role`; `authorize` jis grant se kaam hone deta hai, uska role aur scope entry me.
4. **Pehle aur baad:** har audit wale kaam ke dikhne wale fields ki allowlist contracts me; baaki fields ka sirf naam aur "chhupa" ka nishaan.
5. **403 aur security events:** audit ka facade. Mana kaam aur ek-ek wale events jawab se pehle; bahut baar aane wale per IP (IPv6 /64) aur account ek minute ka ek gina hua record, map ki seema ke saath. Server-kit me 403 ka hook; audit ka likhna fail ho to jawab phir bhi 403, error log aur alert.
6. **Chain ka din:** audit ke likhne ke samay (`recordedAt`) ka IST din; din khatam hone ke misaal 10 minute baad band. `occurredAt` bhi entry me.
7. **Roz ki jaanch:** saare `audit_days` ki chain aur bahar ke hash se milaan, taaza entries aur pichhle 7 din ke chunks roz; purane chunks ka roz saatvan hissa.
8. **Din ka hash bahar:** logs me `audit_anchors` (logs ka facade call, sirf jodna) aur roz ka security saar notify ke `raiseAlert` se (security box, gambhirta 3).
9. **Padhna:** routes aur permissions contracts ki `services/audit.ts` me, scope `global`, authenticator aur step-up (D-185); gateway ke ST-3 tak `NO_SESSION` (401). Har padhna apni entry ke roop me chain me.
10. **Do PR:** pehla ST-1 aur ST-2 (audit gateway me split, port 8003, aur live bundle me; `npm run db:release -- audit`); doosra ST-3, ST-4 aur ST-5.

**ST-1 aur ST-2 ka code (D-486):** workspace `@beautinique/service-audit`, gateway me split port 8003 aur live bundle me; release `npm run db:release -- audit` (laptop se, `AUDIT_RELEASE_MONGO_URI`). Contracts me `defineAuditActions(service, ...)`: har producer apne audit wale kaam (`<thing>.<pastTense>`, matlab aur dikhne wale fields) batata hai, event `<service>.audit.recorded` (version 1); `auditChanges` pehle aur baad se badle fields banata hai (dikhne wale sirf saadi value: text 200 akshar tak, number, haan/na ya samay; baaki sirf naam). Producers ki list (`AUDIT_PRODUCERS`) abhi khaali: jo service pehla audit wala kaam banaye, wo usi PR me judti hai. Audit ka facade (sirf process bulata hai, koi insaan nahi): `recordDenied` (mana kaam ki entry: `result: denied`, kaam = route, permission ke saath, role `null`), `recordSecurity` (ek-ek wala event) aur `countSecurity` (gina jaane wala); event ka kind `<service>.<thing>.<pastTense>`. Gine hue records memory me minute ke hisaab se: har 10 second me khatam minute ke records likhe jaate hain, band hone pe bache hue; seema 10,000 alag (kind, network, account), uske baad naye ek `many` record me gine jaate hain. Likhna fail ho to error log, notify ka alert `audit.write.failed` (security, gambhirta 1) aur 503 (`Retry-After` 30); event ka inbox use "unavailable" maanta hai, to dead letter nahi, event dobara aata hai. Cluster har likhna mana kare (bhara hua) to pehle inbox ke apne records (`processed_events`, `dead_letters`) hi nahi likhe jaate: wahan bhi yahi, inbox ke `onRefusedWrite` se. Server-kit ka 403 hook jawab se pehle, 2 second ki seema; fail ho to jawab phir bhi 403 aur error log. Boot pe database ka fingerprint alag ho to error log aur alert `audit.schema.mismatch` (ops, gambhirta 2). Laptop ke containers bina auth ke chalte hain, isliye tests role ke haq ki list jaanchte hain; "app user update ya delete nahi kar sakta" ki asli jaanch Atlas pe ([OWNER_TASKS.md](../../OWNER_TASKS.md) OT-22).

**ST-3 se ST-5 ka code (D-486, D-487), doosra PR:**

1. **Din band karna (ST-3):** audit ke ticker ka roz ka job `audit.day.close` (`dailyJob`, IST 00:10): pichhla IST din (`recordedAt` se) `audit_days` me ek document: `day`, `count`, `previousHash` (pichhle din ka `hash`; pehle din 64 zero) aur `hash` = SHA-256 (`previousHash`, din, ginti aur din ki har entry ka `contentHash`, `recordedAt` aur `_id` ke kram me, newline se jude), `closedAt`. Din pehle se band ho to kuch nahi (dobara chalna safe). Jab koi din band nahi, pehla band sabse purani entry ke din se shuru hota hai, to koi entry chain ke bahar nahi rehti. Chain ka apna chhota Mongo client (pool 2, `CHAIN_SOCKET_TIMEOUT_MS` 70 second), kyunki uski ek read 60 second tak chal sakti hai; entries likhne wala client chup connection ko 10 second me chhodta hai.
2. **Din ka hash bahar (ST-3):** band karne ke baad logs ke facade se `anchorAuditDay` (din, `hash`, ginti; logs me `audit_anchors`, sirf jodna; wahi din dobara aaye to wahi hash hi maana) aur notify ka `raiseAlert` naya kind `audit.day.summary` (security box, gambhirta 3; details me din, ginti aur hash). Audit ke `calls`: `notify` aur `logs`. Chain ke jobs ka alert (din ka hash, tooti chain, peeche chunk) notify na le to error ki line, aur job dobara chalta hai jab tak alert na jaaye; saare anchors aur chunks us se pehle ho chuke hote hain. Job ke bahar ke alert (`audit.write.failed`, `audit.schema.mismatch` aur uska band hona) memory me rehte hain aur agli 10 s ki dhadkan pe dobara jaate hain (`createOwedAlerts`, logs jaisa).
3. **Roz ki jaanch (ST-3):** job `audit.chain.verify` (IST 00:30): saare `audit_days` kram se: din gayab (pehle din se kal tak; jo din kabhi band hi nahi hua wo bhi, aur koi din band na ho to sabse purani entry ke din se; naye audit me jiski entries aaj ki hain kuch gayab nahi), `previousHash` ka jod, ginti aur `hash` taaza entries se dobara (jin dino ki entries abhi hain), chunks se (pichhle 7 din ke chunks roz, purane chunks me se roz saatvan hissa: din ki ginti mod 7), aur logs ke anchors se milaan (logs ka facade `auditAnchors`). Entry ka text jisme aadha surrogate pair (kata hua emoji) aaye, likhne se pehle hi U+FFFD ban jaata hai, jaisa database use rakhta hai, aur hash usi ka; pehle ki entry, jiska hash aadhe pair se bana tha, jaanch me 2,048 aadhe hisse aazma ke milayi jaati hai (kuch dobara likha nahi jaata). Isse aage (ek entry me do alag aadhe hisse) wo milti nahi maani jaati, aur din ki pehli na milne wali entry ke baad baaki nahi dekhi jaati. Us din ya usse pehle ka `audit.day.close` abhi baaki ho (neend ke baad ya koshish fail hone pe) to jaanch ek-ek minute ruk ke uske baad chalti hai, aur kuch gayab nahi kehti; band karna haar maan le to din gayab hai. Koi bhi gadbad: naya alert kind `audit.chain.broken` (security, gambhirta 1, key din).
4. **Purane din ke chunks (ST-4):** job `audit.chunk.daily` (IST 00:50): band din jo chunk ki umar (code ka constant `CHUNK_AGE_DAYS` = 30, D-487) se purane aur bina chunk ke, unki entries canonical JSON lines me gzip, `audit_chunks` me hisson (`part`) me (ek document 16 MB se chhota: misaal 5,000 entries ek hissa), har hisse ka SHA-256; sab hisse likhne ke baad wapas padh ke din ka `hash` dobara bana ke `audit_days` se milaan, phir ek aakhri document (`part` = `done`, hisson ki ginti) jo din ka chunk poora batata hai. Milaan na ho to `audit.chain.broken`.
5. **TTL ka kram (ST-4):** `audit_entries` pe TTL index `recordedAt` se 45 din (chunk ki umar + 15, D-487); kram ke liye alag index `recordedAt_1__id_1`. Sabse purana bina chunk wala band din 37 din (umar + 7) se purana ho to alert `audit.chunk.behind` (ops, gambhirta 2); wo din chunks me aate hi alert "theek". Umar badalna code aur release se.
6. **Padhne ka API (ST-5):** contracts ki `services/audit.ts` me do routes, Master app, scope `global`, authenticator aur step-up (D-185): `GET /api/v1/audit/entries` (permission `audit.entries.read`; filters `from` aur `to` (31 din tak) ya `requestId`, aur `accountId`, `action`, `targetType` aur `targetId`) aur `GET /api/v1/audit/security-events` (permission `audit.security_events.read`, kyunki permission ke naam ke hisse snake_case me; `from` aur `to`, `kind`, `accountId`). Dono me `reason` (10 se 500 akshar), page 50, cursor (`recordedAt` aur `_id`). Purane din (entries TTL se gayi) chunks se padhe jaate hain; page ki har read, chunks ki bhi, request ke 2 second aur service ke apne client pe (`chainReads`), chain ke jobs ka client aur 60 second sirf jobs ke; sirf `requestId` (bina khidki) sirf taaza entries me dhoondhta hai. Entries ke page me `lostDays`: khidki ke wo din jinki entries TTL le gaya aur chunk nahi bana (D-487 niyam 3), aur wo din jinka chunk toota ya gayab hai. Toote chunk ka din, jab tak uski entries TTL ne na li hon, unhi se padha jaata hai aur `lostDays` me nahi aata; warna use wahi page batata hai jo us din tak pahunche, isliye app saare pages ke `lostDays` jodta hai. Baaki dinon ki entries dono me waise hi. `/ready` me `schema:audit`: database release ke schema pe na ho to `down` (D-485 niyam 4). Har padhna audit ki apni entry, padhne se pehle (likh na sake to 503 aur kuch nahi padha jaata): kaam `audit.entries.read` ya `audit.securityEvents.read`, `reason` me wajah, `changes` me filters ke sirf naam (chhupe), `result: succeeded`, aur `ip` aur `browser` (server-kit ab handler ko dono deta hai).
7. **Release:** naye `audit_days`, `audit_chunks` aur entries ke naye indexes se audit ka naya fingerprint (`npm run db:release -- audit`); logs ke `audit_anchors` se logs ka bhi (`npm run db:release -- logs`), laptop aur live (OT-18 aur OT-22 me).

## 4. Niyam

1. Audit ka app user sirf `insert` aur `find`; update aur delete ka haq nahi (§10.8 niyam 1, SR-076).
2. Audit ke cluster me collections, validators aur TTL ka kaam sirf laptop ke release command se, alag credentials se; boot pe sirf fingerprint ki jaanch aur alert (§10.4 niyam 5, D-400, SR-100). Release ke baad ki pehli jaanch (agli 10 s ki dhadkan, `/ready` ya agla boot) `audit.schema.mismatch` ka khula alert band karti hai, chahe wo kisi purane process ne uthaya ho. Boot pe database na mile to bhi yahi dhadkan har baar dobara connect karti hai, restart ki zaroorat nahi.
3. Audit ka samay: audit log misaal 2 saal, sign-in aur security events 1 saal (D-194). **Baaki:** 2 saal purane `audit_chunks` hatane ka job abhi nahi (collection `never`, aur app user ke paas `remove` nahi); pehla chunk December 2028 me itna purana hoga, job usse pehle.
4. Entry me "pehle aur baad" ke personal fields chhupe; poora data kabhi nahi.

## 5. Data model

| Collection        | Kaam                                      | Retention class | Samay                                   |
| ----------------- | ----------------------------------------- | --------------- | --------------------------------------- |
| `audit_entries`   | Taaza entries, `contentHash` ke saath     | `book`          | Chunk ki umar se misaal 15 din baad TTL |
| `audit_days`      | Din ki chain (pichhle din ka hash, ginti) | `book`          | D-194 ka samay                          |
| `audit_chunks`    | Purane din ka gzip chunk, hash ke saath   | `book`          | D-194 ka samay                          |
| `security_events` | Security events aur gine hue records      | `tech`          | 1 saal TTL                              |

Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2). Fields aur indexes code ke saath is file me judte hain.

**ST-1 aur ST-2 ke fields (D-486):** `audit_entries`: `eventId` (event se; mana kaam pe `null`), `service`, `action`, `permission` (sirf mana kaam pe), `actor` (`accountId`, `personId`, `role`, `app`, `sessionId`; process ka kaam ho to `null`), `target`, `scope`, `changes` (misaal 100 fields tak; har field `shown` ke saath, dikhne wale ka pehle aur baad), `reason`, `result` (`succeeded`, `denied`), `ip`, `browser`, `requestId`, `occurredAt`, `recordedAt` aur `contentHash` (entry ke canonical JSON ka SHA-256); validator ke saath, index `recordedAt_1`; TTL ST-4 ke chunks ke baad. `security_events`: `kind`, `counted`, `count`, `accountId`, `personId`, `app`, `sessionId`, `ip` (gine hue me network: IPv4 poora, IPv6 /64, ya `many`), `browser`, `requestId`, `firstAt`, `lastAt` aur `recordedAt`; index `recordedAt_ttl` (365 din). Account delete pe dono me kuch nahi hat-ta: inme sirf ids hain aur ye apne kanooni samay tak rehte hain (D-194).

**ST-3 se ST-5 ke fields (D-487):** `audit_days`: `day` (unique), `count`, `previousHash`, `hash` aur `closedAt`. `audit_chunks`: din ke hisse (`day`, `part` 0 se, `count`, `chunkedAt`, `sha256` aur `data`: gzip ki canonical JSON lines; ek hissa 5,000 entries ya 8 MiB tak) aur aakhri document (`part: 'done'`, `parts`); index `day_1_part_1` unique. `audit_entries` ke index ab `recordedAt_ttl` (`{ recordedAt: -1 }`, 45 din), `recordedAt_1__id_1` aur `requestId_1`; pehle release ka `recordedAt_1` isi release me hat-ta hai. `security_events` pe bhi `recordedAt_1__id_1`. Logs me `audit_anchors`: `day` (unique), `hash`, `count` aur `anchoredAt`, kabhi nahi mit-ta.

## 6. API

Routes contracts me ([tasks/README.md](../README.md)): audit aur security events ki list (owner, Internal Auditor). Leta hai: har service ka `*.audit.recorded` (§2.2). Bhejta kuch nahi; alerts `07-notify` ke facade se.

## 7. Security

SR-076 (sirf jodna, chain, kya audit me), SR-078 (alerts ki gambhirta), SR-100 (chain ka hash bahar, gine hue events, padhne ki seema), D-400 (release sirf laptop se).

## 8. Dependencies

- **Tika hai:** `02-platform`, `04-logs` (din ka hash), `07-notify` (alerts).
- **Is pe tike:** saari services (audit events bhejti hain), `20-app-master` (audit ki screen aur security inbox).
- **Owner ke kaam:** audit ka Atlas project, free cluster, custom role aur dono users, pehle live deploy se pehle ([OWNER_TASKS.md](../../OWNER_TASKS.md) OT-22).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.11 `AUDIT` (`AC-AUDIT-1` se `AC-AUDIT-6`).
- **Manuals aur testing:** audit dekhna Master ke manual aur testing file me, usi PR me jisme screen bane (`20-app-master`, D-440, DD-13).

## 10. Subtasks

Saare charan 1 me ([PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5, D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                         | Charan | Size  | Halat   |
| ---- | ------------------------------------------------------------------------------- | ------ | ----- | ------- |
| ST-1 | Service ka dhaancha, `insert` aur `find` wala user, `audit.recorded` se entries | 1      | M (2) | Ho gaya |
| ST-2 | Mana hue kaam aur security events (gine hue records, 1 saal)                    | 1      | M (2) | Ho gaya |
| ST-3 | Roz ki chain, uski jaanch, alerts aur din ka hash bahar                         | 1      | M (2) | Ho gaya |
| ST-4 | Purane din ke chunks aur TTL ka kram                                            | 1      | M (2) | Ho gaya |
| ST-5 | Audit padhne ka API                                                             | 1      | S (1) | Ho gaya |
|      | **Kul**                                                                         |        | **9** |         |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0           | 2026-11-22 | Module 05 ka pehla spec aur 5 subtasks (D-446); code abhi nahi.                                                                                                                                                                                                                                                                                                                                             |
| v1.1.1 se v1.1.6 | 2026-12-03 | Code ka roop (D-486, Q-398 se Q-407). ST-1 aur ST-2 ka code branch pe (§3 me code, §5 ke fields, owner ka kaam OT-22): 4 / 9. ST-1 aur ST-2 ho gaye: PR #134 merge (`e6241df`). ST-3 se ST-5 ka code ka roop (§3, D-486, D-487). ST-3 se ST-5 ka code branch pe (§3 niyam 6 me permission ka naam aur padhne ki entry, §5 ke fields): 9 / 9. ST-3 se ST-5 ho gaye: PR #135 merge (`c8fa141`); module poora. |
| v1.1.7 se v1.1.8 | 2026-12-10 | Entries ke page me `lostDays` (D-487 niyam 3) aur `/ready` me `schema:audit` (D-485), PR #169 se `prerelease` me (`d141829`). PR #169 merge (`d141829`).                                                                                                                                                                                                                                                    |
| v1.1.9           | 2026-12-12 | Release ke baad ki pehli schema jaanch `audit.schema.mismatch` ka khula alert band karti hai (§4 niyam 2, D-400).                                                                                                                                                                                                                                                                                           |
| v1.1.10 se v1.1.14 | 2026-12-24 | §3: chain ke jobs ka apna Mongo client (70 second ki seema). §4 niyam 2: boot pe database na mile to dhadkan dobara connect karti hai. §3 ST-3: aadhe surrogate pair wale text ka hash waisa jaisa database rakhta hai, aur purani aisi entries ki jaanch. Bhara hua cluster: event ka intezaar bina koshish gine, aur gambhirta 1 ka alert. Jo din kabhi band nahi hua wo bhi gayab; jaanch der se band hone wale din ka intezaar karti hai. §3 ST-3 niyam 2: jo alert notify na le, wo kho nahi jaata: job dobara chalta hai, ya agli dhadkan pe dobara. |
| v1.1.15 se v1.1.17 | 2026-12-25 | §3 ST-5: toote chunk ka din `lostDays` me ya entries se, baaki khidki padhi jaati hai. §3 ST-5: page ki chunks wali reads bhi request ke samay me. §3 ST-4: der wala din chunks me aate hi uska alert theek. |
| v1.1.18 | 2026-12-29 | §4 niyam 3: 2 saal purane `audit_chunks` hatane ka job baaki. |
