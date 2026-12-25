# TASK 07: notify (emails, in-app inbox aur browser push)

> **Status:** v1.0.17 (2026-12-25). Halat: implementation; ST-1 aur ST-2 ho gaye (PR #129, D-482); ST-3 aur ST-4 ho gaye (PR #130, D-483). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `07-notify`; charan 1 se shuru (D-446). ST-5 ho gaya (D-541), `10` ST-5 ke saath: PR #240 merge (`57a5db31`), release PR #241 merge (`b8e856b2`), live jaanch baaki. Progress: 10 / 15 points.

## 1. Lakshya

Har khabar sahi raaste se: OTP aur zaroori kaam ki emails, baaki in-app aur browser push, sab din ki chhat ke andar aur bina personal data ke faaltu phailaav ke. Mobile pe koi message nahi: na SMS, na WhatsApp (CLAUDE.md).

## 2. Scope

**Andar:** notify service (`backend/notify`); templates; email ki lines aur din ki chhat (D-142); in-app inbox; browser push; sellers aur staff ka din ka saar (D-140); owner ke alerts ka raasta (SR-078, SR-101); har event pe kaun si khabar kis raaste se.

**Bahar:**

- Kaunsa event kab banta hai: maalik service ka module. Notify sirf sunta aur bhejta hai.
- Inbox aur notification ki screens: apps ke modules me; PWA aur push ki subscription ka client hissa `03-frontend-kit` ka `frontend-pwa`.
- Brevo ka account aur key: owner ka kaam ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 3. Functional requirements

### 3.1 Emails (D-287, D-419)

1. Brevo ke free plan se, HTTPS API pe; laptop aur tests me local inbox aur fake ([RULES.md](../../RULES.md) §4.2).
2. **Lines aur chhat (D-142):** OTP ki line (misaal 60 pakke), paise ki line, aur "baaki" line (misaal 120 tak); kul misaal 240. Chhat ek counter document pe conditional `$inc` se; chhat paar wale emails agle din ki line me; 80% pe chetavni ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.7 niyam 3).
3. **OTP:** identity sync facade se bulata hai aur code turant jaata hai; code notify ke database, outbox aur logs me kahin nahi (SR-015, §2.3).
4. **Order ki emails (D-126):** sirf confirmation (delivery code ke saath, paise ki line), invoice (saar, bina PDF aur link) aur refund; push band ho to delivery fail aur pick pe kami ka email bhi (D-131).
5. **Sellers aur staff (D-140):** account aur paise ki emails turant; kaam rokne wali khabrein din ke ek saar me (misaal 09:00 IST ke baad pehli jaag pe); baaki in-app aur push.
6. **Templates:** auto-escape, CRLF se header nahi juda (SR-073); kisi email me sign-in ya action ka link nahi, sirf code aur "app kholein"; har email me app ka naam (SR-012, D-419); poora address sirf invoice me (D-195).
7. Provider 429 ya 5xx de ya jawab na de to dobara koshish sirf queue se, aur wo job ki 5 koshish me se nahi: email tab tak rukta hai jab tak provider wapas na aaye (1, 2, 4, 8, phir har 15 minute). Use uski umar khatam karti hai (`maxAgeDays`, template ke saath): gambhir alert 3 din, security email 7 din, area khulne ka email 14 din; din ka saar (ST-6) agle saar ke samay, 09:00 IST, tak. Us ke baad `failed` (`late`) aur `events.jobFailed` alert. Codes queue me nahi jaate. Job id = record id, to ek email ke do record nahi (§5 niyam 12). Template ke params cap ki jagah se pehle jaanche jaate hain, aur pata dhoondhna fail ho to jagah wapas, phir queue dobara (QA review Step 3).
8. Bheje emails ka record, bina code ke; click tracking anonymous, aur uska record (D-419, D-404).
9. **Code ka roop (D-482, ST-1 aur ST-2):** workspace `@beautinique/service-notify`, gateway me split port 8002. Email ka raasta env se: live `NOTIFY_EMAIL_TRANSPORT=brevo` (key `xkeysib-` se), laptop aur tests pe `inbox` (Mailpit ka HTTP send API, `127.0.0.1:8025`, key `inbox-` se); `inbox` live pe boot rok deta hai, aur module apna fake `email:inbox` batata hai (SR-102). Brevo ko sirf ek URL (`https://api.brevo.com/v3/smtp/email`), redirect nahi, 10 second ki seema; galti ke sandesh me na key, na address. Jawab: 429 `rateLimited`, 402 `noCredit`, baaki 4xx `refused`, 5xx, timeout ya jawab na samjhe to `unavailable`. **Templates code me** (`<naam>@<version>`, jaise `code@1`): `html` tag har value escape karta hai, subject me line break aur kisi bhi hisse me link (`://`, `www.`, `<a`, `href=`) pe template hi nahi banta (SR-073, SR-012); har email me app ka naam, aur From ka naam app ka naam. **Codes ka email:** facade `notify.sendCode` (`to`, `app`, `purpose`: `signIn`, `signUp`, `passwordReset`, `stepUp` ya `invite`, 6 ank ka code ya invite ka 16 se 64 akshar, `validMinutes` 1 se 60, `requestedAt`, `browser` jaise "Chrome on Windows", jo link na ban sake); identity ki call me turant, code sirf body me (subject me nahi). Provider na le to us call me dobara koshish nahi: 429, 402, 5xx ya timeout pe identity ko 503 (`Retry-After` 30 second), baaki 4xx pe 500; din ki jagah sirf pakke 4xx inkaar pe wapas. Din bhar gaya to 503 aur agle IST din tak ka intezaar. Record me na code, na email. **Din ki chhat:** ek din ka ek document (`_id` IST din), conditional `$inc` se; lines `otp`, `alert`, `recall`, `money`, `other`; `otp` poore din (300) me se le sakta hai, `alert` OTP ke 60 ke andar din me 5 tak, baaki teen 240 ke andar aur `other` 120 tak (settings `notify.email.*`, abhi unke defaults). Din IST aadhi raat pe badalta hai. 80% paar karne wala email ek hi baar chetavni deta hai: ops box me `notify.emailCap.warning` alert, din ki key ke saath (D-483). **Queue wale emails:** pehle record (`pending`, line, rank, template, params bina personal data; recipient account ka `accountId`, ya owner ke gambhir alerts ka address `NOTIFY_ALERT_EMAIL`, D-483), phir job `notify.email.send.<recordId>`; bhejte waqt address resolver se (identity jab judega, D-478 kadam 5; tab tak `IDENTITY_NOT_JOINED`). Jagah na ho to record agle IST din pe, aur ticker har tick pe pending records line ke kram se (`otp`, `alert`, `recall`, `money`, `other`) queue me wapas daalta hai. 429, 5xx ya bina jawab pe sirf queue dobara (niyam 7), log me provider ka status; ek email din ki chhat ki ek hi jagah leta hai, chahe kitni koshish ho (`placeDay`; 429 pe jagah wapas); emails ek ghante se zyada ruke hon to ops box me `notify.emailProvider.away` (gambhirta 2), jo agla email jaate hi khud theek; provider haan kahe par jawab padha na jaaye to job ki 5 koshish, phir `failed`; 402 pe agle din; account na mile to jagah wapas aur `failed` (`gone`). Schema boot ke release step me release user se ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.4 niyam 5), phir wo client band.

### 3.2 In-app inbox

Har app ke user ka inbox: order, invoice, refund, delivery, recall aur area khulne jaisi khabrein; padha ya nahi; cursor pages. Owner ke alerts kisi account ke inbox me nahi, do saajhe box `ops` aur `security` me; box wahi padhe jiske paas contracts ki permission ho, aur "padha" har padhne wale ka alag (D-483).

**Code ka roop (D-483, ST-3):** routes contracts me (`notifyRoutes`): har app me apna inbox `/api/v1/notify/inbox`, Master app me `/api/v1/notify/ops-inbox` aur `/api/v1/notify/security-inbox`. Har inbox ke chaar routes: list (cursor item ki id, naye pehle; `limit` 1 se 50, default 20), `unread-count`, `/:id/read` aur `/read-all` (dono 204). Permissions: `notify.inbox.read` (self), `notify.ops_inbox.read` aur `notify.security_inbox.read` (global, authenticator ke saath). Item me sirf template ki id aur chhote params; shabd padhte waqt template se banta hai (`alert@1`), sirf text (SR-099). Kisi aur ka item 404 (SR-033). Saajhe box ka "padha": har padhne wale ka ek `upTo` (yahan tak sab padha) aur uske baad padhe items ki alag entry; "sab padha" `upTo` aage karta hai aur purani entries hata deta hai. Account ka item `addToInbox` se (orders aur areas apne subtask me). Item ka samay settings se: apna inbox 90 din (`notify.inbox.accountDays`), box 365 din (`notify.inbox.boxDays`).

### 3.3 Browser push

1. Subscription user aur session se bandhi; sign-out aur account badalne pe hat-ti hai; 404 ya 410 pe delete; endpoint sirf `https` aur push services ki allowlist se (SR-072, SR-074).
2. Payload me sirf order number aur halat; product, rakam, address aur delivery code kabhi nahi (D-195).
3. Customer ki ijazat pehle order ke baad apne card se (D-346); area khulne ki khabar in-app aur push se, email sirf push band walon ko, "baaki" ki chhat ke andar (D-141).
4. **Owner ke alerts** (SR-101, D-401): subscription device se bandhi, session se nahi; payload me sirf gambhirta, "Master app kholein" aur ek opaque tag; subscription na bache to turant gambhir email; roz ek test push (har device ke pichhle 8 din ke roz ke test push bhi rakhe jaate hain, aur route `GET /api/v1/notify/alert-days` Ops box padhne wale ko pichhle 7 IST din ke roz ke saar aur test push deta hai, audit ka saar sirf Security box padhne wale ko; Ops page ka "Last 7 days", D-526). Gambhir email env ke address `NOTIFY_ALERT_EMAIL` pe, sirf gambhirta, tay title, IST samay aur "Master app kholein" ke saath. Alerts ki band list (kind se box, gambhirta, title); ek fingerprint ghante me ek baar, chalta rahe to din me har ghante dobara push (niyam 5), aur `resolveAlert` se "theek" (D-483). **Doosre devices (D-535):** khoya phone apne alerts khud band nahi kar sakta, isliye `GET /api/v1/notify/alert-devices` (`notify.alert_device.manage`) usi account ke baaki devices deta hai (browser ka chhota naam jo "Turn on" pe rakha gaya, kab se, aakhri test; endpoint aur keys kabhi nahi) aur `DELETE /api/v1/notify/alert-devices/:id` (`notify.alert_device.remove`, taaze code ke saath, sub-role nahi) ek ko hatata hai: hatana aur audit `notify.alertDevice.removed` ek transaction me; apna device, doosre account ka ya anjaan id 404; box ka aakhri device jaaye to `notify.alertPush.lost`. Code `src/push/other-devices.ts`; pehle se jude devices ka naam "A browser", jab tak unpe alerts dobara "Turn on" na hon.
5. **Code ka roop (D-483, ST-4):** web push `node:crypto` se, koi dependency nahi: message RFC 8291 (`aes128gcm`, ek record, body 4096 byte tak) se encrypted, request VAPID (RFC 8292, ES256, 12 ghante ka token, `aud` endpoint ka origin) se signed; RFC 8291 ka apna example test me. Push sirf allowlist ke hosts pe (FCM, Mozilla, Apple, Windows), `https`, bina port aur user ke, redirect nahi, 5 second ki seema; jawab 2xx `sent`, 404 ya 410 `gone` (subscription delete), 429 aur 5xx queue se dobara, baaki 4xx inkaar; browser ki key curve pe na ho to wo bhi inkaar, aur baaki devices ko push jaata rehta hai. Raasta env se: live `NOTIFY_PUSH_TRANSPORT=webpush` (asli VAPID jodi, private key public key se mel khaye), laptop aur tests pe `fake` (keys `fake-` se shuru, boot pe apni jodi; module apna fake `push:fake` batata hai aur live pe boot rukta hai, SR-102). Alert device ke routes Master app me `/api/v1/notify/alert-device` (GET: public key aur ye device; PUT: subscribe; DELETE: "alerts off"; permission `notify.alert_device.manage`): device session ke `deviceId` se, client ki di id kabhi nahi; device ko wahi box milte hain jinki permission account ke paas abhi hai, koi na ho to 403. Facade `raiseAlert` (`kind` band list se, `service`, `key` 1 se 120 akshar, `details` 8 tak, har ek 200 akshar tak ya poora ank, link nahi) aur `resolveAlert` (`kind`, `service`, `key`). Kinds abhi: `events.deadLetter`, `events.jobFailed`, `events.timerFailed`, `notify.emailCap.warning`, `notify.emailProvider.away` (ops, gambhirta 2) aur `notify.alertPush.lost` (security, gambhirta 1). Alert usi call me box me; ek process me ek fingerprint ki calls ek ke baad ek. Push job `notify.alert.push.<itemId>`: box ke har device ko ek baar (`pushedTo`), 5 koshish ke baad `failed`; jo devices bache unme se koi na le aur kam se kam ek mana kare to bhi `failed`, aur box ka `notify.alertPush.lost` (jab tak aisa chale, din me ek hi item aur ek email); payload me sirf gambhirta, "Beautinique Master", "Master app kholein" aur `tag` (gambhirta 1 pe fingerprint ka hash, 2 pe kind ka; "theek" ke push ka tag wahi, test push me tag nahi), jisse screen pe ek alert ka naya push sirf apne purane ki jagah le (gambhirta 1 pe 12 ghante ka TTL aur `high`, 2 pe 4 ghante). Raat 22:00 se 09:00 IST gambhirta 2 ka push nahi, sirf box (D-324). **Chalta alert:** gambhirta 1 aur 2 ka alert jab tak aata rahe aur theek na ho, din me (09:00 se 22:00 IST) har ghante dobara push (`pushedAt`), usi item pe; raat me koi dobara push nahi. Timer `notify.alertPush.morning` (roz 09:00 IST): jo alert raat me shuru hua aur abhi khula hai, uska ek push, chahe wo dobara na aaya ho (gambhirta 1 ka raat wala push ho chuka ho tab bhi). Theek hone ke baad koi dobara push nahi; din me ek alert ke do push me kam se kam ek ghanta, do process saath hon tab bhi. Subah 09:00 ka push is ghante se bahar hai: raat ka push 08:59 ka ho, ya dobara ka samay setting me 24 ghante ho, tab bhi jaata hai; use sirf usi din ka pehle hua push rokta hai. Email ek item pe ek hi rehta hai. "Theek" hone pe, pehle push hua ho to "theek" ka push. Gambhirta 1 ka email line `alert` pe, template `alert@1`, address `NOTIFY_ALERT_EMAIL` (identity ke bina bhi). Uska record sabse pehle banta hai (id wahi jo item ki), phir item, phir push ka job: Valkey band ho ya process beech me ruke to email nahi khota; email ka record na bane to `raiseAlert` mana karta hai, aur bulane wala dobara bulata hai ya log karta hai. Box ka aakhri device jaaye (`gone`, "alerts off" ya box hata) to `notify.alertPush.lost`. Roz ka test push 09:00 IST ke baad har device ko (`dailyJob` `notify.alertPush.test`; lambi neend ka chhoota din der se nahi), `lastTestAt` aur `lastTestOk` darj. Gateway: process ki queues, ticker aur dead letters ke ops alerts notify ke start ke baad `raiseAlert` se (bundle me function call, split me signed HTTP), notify na mile to error ki log line; routes ka actor gateway ke session check (09-gateway ST-3) tak nahi, isliye tab tak 401. Nayi VAPID jodi `npm run vapid:keys -w @beautinique/service-notify` (OT-21).

### 3.4 Khabar ka faisla

Har event ke liye ek hi jagah tay: kaunsa template, kaunsa raasta (inbox, push, email), kaunsi line. Recipient ka email aur delivery code bhejte waqt resolver se (identity, logistics); notify me unki copy nahi (§2.3).

### 3.5 Settings (D-522), `20-app-master` ST-5 ke PR me

1. Notify ki settings uski `settings` collection me, `backend-events` ke `createSettings` se (`src/settings.ts`: `capsOf`, `inboxDaysOf`): boot pe aur har 60 second me padhi, Master ke badlav pe usi process me turant. Email ki din ki chhat (`notify.email.dayTotal`, `.otpReserved`, `.otherMax`, `.alertMax`, `.warnPercent`), inbox ke din (`notify.inbox.accountDays`, `.boxDays`) aur ek alert ki dobara ginti aur dobara push ka antar (`notify.alert.repeatMinutes`; 60 se kam bhi 60 hi chalta hai). Badalna `notify.settings.change` (code ke saath, sub-role nahi) se, facade `settingsFacadeOf('notify')`. Do settings saath me jaanchi jaati hain (`checkNotifySettings`, `createSettings` ka `check`, badlav ki transaction me; default pe wapas jaane pe bhi): din ke emails me se codes ki jagah nikaal ke baaki lines (recall, paise, baaki) ke liye kam se kam 1 jagah bachni chahiye, warna 422.
2. Notify ab audit ka producer: apna outbox aur dispatcher, event `notify.audit.recorded` audit ke inbox me (`NOTIFY_SUBSCRIPTIONS`; gateway ki registry entry `delivery` deti hai); badlav aur audit `notify.setting.changed` ek transaction me. `/ready` me `dispatcher:notify`, probe me `outboxAgeSeconds`.

### 3.6 Customer ki push aur area khulne ki khabar (ST-5, D-541)

1. **Push subscription:** customer ke browser ki, uske account aur session se bandhi. Routes Customer app me `/api/v1/notify/push` (GET: public key aur ye browser chalu hai ya nahi; PUT: chalu; DELETE: band), permission `notify.push.manage` (`self`). Session aur device ki id session se, client ki di hui kabhi nahi. Ek browser ek waqt me ek hi insaan ka: doosra account chalu kare to pehle wale ki subscription hat jaati hai.
2. **Session ke saath khatam (SR-074):** sign-out pe identity facade `forgetPush` bulata hai; aur har push se pehle notify identity se poochhta hai ki kaun se sessions abhi chalu hain, baaki ki subscriptions wahin hat jaati hain. Isliye "End all sessions" ya kisi aur raaste se band hue session pe bhi khabar nahi jaati. Aakhri seema 90 din ka TTL (customer ke session jitna, D-181).
3. **Payload ki seema (D-195):** `personPush` se hi: title 60 aur body 120 akshar tak, poora JSON 512 bytes tak, koi link, rakam ya line break nahi; tag se ek khabar ek hi baar dikhe.
4. **Area khulne ki khabar:** `logistics.waitlist.opened` notify ke inbox me (`processedEvents` se ek hi baar). In-app item turant, event ke hi transaction me; push aur email 9:00 am se 9:00 pm IST, warna agli subah. Push ke shabd me pincode nahi (band screen pe dikhta hai), app ke andar pincode. Koi browser push na le to email, "baaki" ki line me.
5. **Kuch khota nahi:** jo baaki hai wo inbox item pe likha hai (`notice`), aur ticker wahi dekh ke job banata hai; queue khaali ho jaaye to bhi khabar jaati hai. Email ke record ki id item ki id hai: beech me crash ho to do emails nahi. Email ka template `areaOpened@1`.
6. **Code:** `src/notices/` (`notices.ts`, `hours.ts`), `src/push/person-devices.ts`, `src/push/template.ts`, `src/templates/area-opened.ts`. Nayi khabar jodni ho to `NOTICE_KINDS` me ek entry: push ke shabd aur email ka template.

## 4. Niyam

1. Mobile pe koi message nahi: na SMS, na WhatsApp; har OTP sirf email se (CLAUDE.md).
2. OTP ka code kabhi DB, outbox ya log me nahi (SR-015, CR-22).
3. Marketing ki khabar sirf opt-in se, push ki ijazat marketing se alag (D-141, DS-9.20).
4. Account delete pe inbox, push subscriptions, digest aur email jobs delete ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.3 ki table).

## 5. Data model

| Collection           | Kaam                                             | Retention class | Samay                            |
| -------------------- | ------------------------------------------------ | --------------- | -------------------------------- |
| `templates`          | Templates, version ke saath                      | `ref`           | Hamesha                          |
| `inbox`              | In-app khabrein                                  | `account`       | Setting se; account delete pe    |
| `inbox_reads`        | Saajhe box me har padhne wale ka "padha" (D-483) | `account`       | Item ke saath; account delete pe |
| `push_subscriptions` | Browser push (user, session ya owner ka device)  | `account`       | Sign-out, 404/410 ya delete pe   |
| `email_jobs`         | Email ka kaam (job id = record id), bina code    | `tech`          | Setting se                       |
| `email_day_counts`   | Har line ki din ki ginti                         | `tech`          | Setting se                       |
| `digests`            | Sellers aur staff ke din ke saar ki line         | `account`       | Bhejne ke baad                   |

Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2). Fields aur indexes code ke saath is file me judte hain.

**ST-1 aur ST-2 ke fields (D-482):** templates code me hain, isliye `templates` collection nahi. `email_jobs`: `kind` (`direct` code ka, `queued`), `line`, `rank`, `template`, `app`, `status` (`pending`, `sent`, `failed`), `sendDay` (IST din), `recipient.accountId` (sirf queue wale), `params` (bina personal data), `purpose` (sirf code ka), `tries`, `awayAt` (provider ne pehli baar kab lautaya), `placeDay` (jis din ki chhat me jagah li hai), `providerMessageId`, `failure`, `createdAt`, `updatedAt`, `sentAt`, `expireAt` (30 din, TTL); indexes `status_rank_createdAt_sendDay`, `recipientAccountId` (partial) aur `expireAt_ttl`; account delete pe `recipient.accountId` se delete. `email_day_counts`: `_id` IST din, `total`, `nonOtp`, har line ki ginti, `warnedAt`, `expireAt` (30 din, TTL). Saath me `timers`, `leases` aur `migrations`.

**ST-3 aur ST-4 ke fields (D-483):** `inbox`: `box` (`account`, `ops`, `security`), `accountId` aur `app` (sirf apne inbox ka), `template`, `params`, `read` (sirf apne inbox ka), `alert` (sirf box ka: `kind`, `severity`, `service`, `fingerprint`, `count`, `lastAt`, `resolvedAt`, `push` aur `resolvedPush` (`none`, `night`, `pending`, `sent`, `failed`), `pushedAt` (push aakhri baar kab maanga gaya), `pushDue`, `pushedTo`, `pushTries`), `createdAt`, `expireAt` (TTL); indexes `accountId_id`, `accountId_read` (partial), `box_id`, `alertFingerprint_id` (partial), `alertPushDue_id` (partial) aur `expireAt_ttl`. `inbox_reads`: `box`, `accountId`, `item` ya `upTo`, `expireAt` (item ka, TTL); unique `box_accountId_item`. `push_subscriptions`: `kind` (`alert`), `accountId`, `deviceId`, `boxes`, `endpoint`, `p256dh`, `auth`, `browser` (chhota naam, D-535), `createdAt`, `updatedAt`, `lastTestAt`, `lastTestOk`; unique `kind_accountId_deviceId` aur `kind_boxes`; TTL nahi (`gone`, "alerts off" ya account delete pe jaati hai). Teeno account delete pe `accountId` se delete. `email_jobs` ka `recipient` ab `{ accountId }` ya `{ alerts: true }`.

**ST-5 ke fields (D-541):** `push_subscriptions` me doosra `kind` `session`: `accountId`, `deviceId`, `sessionId`, `endpoint`, `p256dh`, `auth`, `createdAt`, `updatedAt`, `expireAt` (90 din, TTL). `inbox` ke item me `notice` (`due`, `pushedTo`, `tries`, `sentBy`, `sentAt`), sirf unpe jinki push ya email bhi jaani ho. `email_jobs` me `dayOnly`: sirf din me jaane wali email. Saath me `processed_events` aur `dead_letters`, kyunki notify ab doosron ke events leta hai.

## 6. API

Facade (sync): identity ka OTP aur codes ka email; har service ka `raiseAlert` aur `resolveAlert` (D-483). Routes contracts me (`notifyRoutes`, [tasks/README.md](../README.md)): inbox ki list aur "padha", owner ke boxes, alert device jodna aur hatana; customers ki push subscription `/push` (§3.6). Leta hai: har woh event jispe khabar jaati hai, aur `identity.account.erased`; abhi `logistics.waitlist.opened` (D-541). Bhejta hai: koi event nahi; emails ki 80% wali chetavni bhi `raiseAlert` se (D-483) ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2).

## 7. Security

SR-012 (emails me link nahi, app ka naam), SR-015 (code kahin save nahi), SR-072 (sirf tay hosts), SR-073 (templates), SR-074 (push), SR-078 aur SR-101 (owner ke alerts), SR-092 (codes wale emails ki seemaayein).

## 8. Dependencies

- **Tika hai:** `02-platform`; recipient aur delivery code ke resolver ke ports (implementation jodne ki jagah pe, §2.4 niyam 9).
- **Is pe tike:** `08-identity` (OTP), `04-logs` aur `05-audit` (alerts), aur saari services ki khabrein.
- **Owner ke kaam:** Brevo ka account aur API key; push ki VAPID jodi aur alerts ka email address ([OWNER_TASKS.md](../../OWNER_TASKS.md) OT-20 aur OT-21).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.4 `NOTIFY` (`AC-NOTIFY-1` se `AC-NOTIFY-9`).
- **Manuals aur testing:** khabrein jis app me dikhti hain, uske manual aur testing file usi app ke module me (D-440). Owner ke alerts (ST-3, ST-4) ka manual Master app ki screen aur gateway ke session check ke saath; tab tak [testing/MASTER.md](../../testing/MASTER.md) me flow `Bana nahi`.

## 10. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446). Order ki khabrein apne charan me judti hain. Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                     | Charan | Size   | Halat   |
| ---- | --------------------------------------------------------------------------- | ------ | ------ | ------- |
| ST-1 | Service ka dhaancha, templates, Brevo adapter aur local inbox ka fake       | 1      | M (2)  | Ho gaya |
| ST-2 | Lines aur din ki chhat, OTP ka facade (code kahin save nahi)                | 1      | M (2)  | Ho gaya |
| ST-3 | In-app inbox                                                                | 1      | M (2)  | Ho gaya |
| ST-4 | Owner ke alerts: device wali push, gambhir email aur roz ka test push       | 1      | M (2)  | Ho gaya |
| ST-5 | Browser push: subscriptions, payload ki seema, area khulne ki khabar        | 2      | M (2)  | Ho gaya |
| ST-6 | Sellers aur staff ka din ka saar                                            | 4      | S (1)  | Baaki   |
| ST-7 | Order ki emails aur khabrein (confirmation, invoice, refund, delivery fail) | 8      | L (4)  | Baaki   |
|      | **Kul**                                                                     |        | **15** |         |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                             |
| ---------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0           | 2026-11-22 | Module 07 ka pehla spec aur 7 subtasks (D-446); code abhi nahi.                                                                                                                                                                                    |
| v1.0.1           | 2026-12-02 | ST-1 aur ST-2 ka roop (D-482, §3.1 niyam 9, §5 ke fields) aur code branch pe: 4 / 15.                                                                                                                                                              |
| v1.0.2 se v1.0.4 | 2026-12-03 | ST-1 aur ST-2 ho gaye: PR #129 merge (`453a712`). ST-3 aur ST-4 ka roop (D-483: saajhe box, alerts ka email, band list, contracts me service ki file; §3.2, §3.3 niyam 5, §5 ke fields); ST-3 aur ST-4 ho gaye: PR #130 merge (`46d34ad`), 8 / 15. |
| v1.0.5           | 2026-12-12 | Queued email: params cap se pehle, pata na mile to jagah wapas (QA review Step 3).                                                                                                                                                                 |
| v1.0.6           | 2026-12-18 | §3.5: email ki chhat, inbox ke din aur alert ki dobara ginti Master ki settings me, aur notify audit ka producer (D-522).                                                                                                                          |

| v1.0.7 | 2026-12-20 | §3 niyam 4: har device ke pichhle 8 din ke roz ke test push aur `alert-days` route, Ops page ke "Last 7 days" ke liye (D-526). |
| v1.0.8 | 2026-12-22 | §3.3 niyam 4: owner ke doosre alert devices ki list aur unhe code ke saath band karna (D-535), `08` ST-12 ke PR me; `push_subscriptions` me `browser`, AC-NOTIFY-9. |
| v1.0.9 se v1.0.10 | 2026-12-23 | §3.6: customer ki push subscription, payload ki seema, area khulne ki khabar aur uske ghante (D-541), §5 ke fields. ST-5 ho gaya: PR #240 merge (`57a5db31`), release PR #241 merge (`b8e856b2`), live jaanch baaki; 10 / 15. |
| v1.0.11 se v1.0.16 | 2026-12-24 | §3.3 niyam 5: gambhir alert ka email item aur push se pehle. §3.1 niyam 7 aur 9: provider band ho to email uski umar tak rukta hai, ek jagah me, aur ek ghante baad `notify.emailProvider.away` alert. §3.3 niyam 5: chalta alert din me har ghante dobara push, aur subah 09:00 ka timer. §3.3 niyam 4 aur 5: alert ke push me opaque tag. §3.3 niyam 5: har device push mana kare to `notify.alertPush.lost`. §3.5: codes ki jagah din ke emails se kam hi (422). |
| v1.0.17            | 2026-12-25 | §3.3 niyam 5: subah 09:00 ka push do push ke beech ke ghante se bahar.                                                                                                                                                                                                                                                                                                                                                                                              |
