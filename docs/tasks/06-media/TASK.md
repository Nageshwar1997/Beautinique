# TASK 06: media (photos, dastavez, video aur files)

> **Status:** v1.1.15 (2026-12-18). Halat: implementation; charan 1 ka roop tay (D-495); ST-1 aur ST-2 ho gaye (PR #167); ST-3 aur ST-4 ho gaye (PR #168 merge (`c892b0f`); live ke adapters, private images ka encode, media live ke bundle me); private image ki rakhi copy 3200 px tak (Q-435); Cloudinary pe images WebP me, aur Home carousel ka video naya ST-8 (charan 5, D-496); ST-5 ho gaya (PR #170 merge (`e35b993`); D-497: maalik service ki mitne ki tareekh, roz ka job aur hafte ka milaan); charan 1 poora. Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `06-media`; charan 1 se shuru (D-446). Progress: 11 / 16 points.

## 1. Lakshya

Har file ka ek record aur ek maalik, upload seedha provider pe, private file sirf chhote signed URL se, aur har file apne samay pe mite ([ARCHITECTURE.md](../../ARCHITECTURE.md) §7, D-284, D-296, D-420).

## 2. Scope

**Andar:** media service (`backend/media`); file ke records; public aur review images media provider (Cloudinary, D-420) pe; private files object storage (Backblaze B2, EU Central, D-456) pe; retention ke jobs; exports ki files; kanooni rok wali files.

**Bahar:**

- Ports aur fakes: `02-platform` ka `backend-media`.
- Kaunsi file kab judti hai aur kaun dekh sakta hai: maalik service (catalog, commerce, logistics, support, finance) ka faisla; media sirf unke kehne pe URL deta hai.
- PDF ka content (invoice, statements, labels): maalik service ke module me (`14-finance`, `13-commerce`); media unki file ka record aur raasta.
- Upload ki screens: apps ke modules me; components `03-frontend-kit` me.

## 3. Functional requirements

### 3.1 Upload aur record

1. Client maalik service se upload maangta hai (maqsad, type, size); maalik service authorize karke media se signed upload leti hai (misaal 10 minute, exact type aur size); file seedha provider pe; client `assetId` deta hai, aur media file ki asli halat dekh ke `ready` hone pe hi judne deta hai (§7 niyam 1, SR-061). Backend ke raaste file kabhi nahi.
2. Record: maalik service aur record, maqsad, public ya private, type, size, hash, halat (`uploaded`, `ready`, `attached`, `deleting`, `deleted`, `rejected`) aur retention ki tareekh (§7 niyam 2).
3. Type bytes se: JPEG, PNG, WebP; PDF jahan zaroori; video daawe me (private) aur Customer app ke Home carousel me (public, D-496). Size misaal: image 5 MB, PDF 10 MB, video 30 MB. SVG, HTML aur baaki types kabhi nahi. File ka naam kabhi istemaal nahi. Account ki din ki seema (SR-061, SR-008, D-495 niyam 4): aam account din me 30 files ya 100 MB, seller ke product images ke maqsad pe 300 files ya 500 MB (misaal, settings `media.dayLimit.*`, IST din); jo pehle bhare, us pe din poora. Ginti upload sign hote hi, file aaye ya na aaye.
4. Ek file ek maalik; wahi image doosri jagah chahiye to nayi copy (§7 niyam 6).
5. **Kill switch "Uploads" (SR-009, D-521, `20-app-master` ST-4 ke PR me):** switch `media.uploads` on ho to `signUpload` sabse pehle 503 `MEDIA_UPLOADS_PAUSED` ("Uploads are paused right now."): na record banta hai na din ki ginti; jo files pehle upload ho chuki wo jaise thi. Switch media ki `settings` collection me, `backend-events` ke `createKillSwitches` se (har request pe database se, cache nahi). Uska badlav audit me jaata hai, to media ab audit ka producer: outbox aur dispatcher (`MEDIA_SUBSCRIPTIONS`: `media.audit.recorded` audit ko), `/ready` me `dispatcher:media`, ops ke probe me outbox ki umar; facade `killSwitchesFacadeOf('media')` sirf gateway ke liye.
6. **Settings (D-522, `20-app-master` ST-5 ke PR me):** din ki seemaayein (`media.dayLimit.common.files` 30, `.common.bytes` 100 MB, `.sellerCatalog.files` 300, `.sellerCatalog.bytes` 500 MB) aur hafte ke milaan ki `media.match.unknownMax` (50) media ki `settings` collection me, `backend-events` ke `createSettings` se: boot pe aur har 60 second me padhi, Master ke badlav pe usi process me turant. Badalna `media.settings.change` (code ke saath, sub-role nahi) se, facade `settingsFacadeOf('media')`; badlav aur audit `media.setting.changed` (wajah, purani aur nayi value) ek transaction me.

### 3.2 Public aur review images (SR-096)

Upload sirf media ke signed params se; `public_id` random, folder, type, allowed formats, size ki seema aur `overwrite` band server tay karta hai; upload pe hi dobara encode aur EXIF hatana, aur Cloudinary har image WebP me rakhta hai (D-496); dikhana `f_auto` se; sirf naam wale transformations. Customer app ke Home carousel ka video bhi public, isi raaste (D-496, ST-8): MP4 aur HLS (m3u8), poster usi video se. Provider ki khabar (upload notification) ka route R1 me nahi (D-495 niyam 5): `ready` pushti pe, provider se poochh ke; khabar zaroorat pe judti hai, aur tab signature jaanch ke hi.

### 3.3 Private files (SR-062)

1. Object storage pe presigned PUT, exact `Content-Type` ke saath; upload ke baad asli size aur type ki jaanch.
2. Private images ka dobara encode aur EXIF hatana server pe, `sharp` (libvips) se (D-495 niyam 2): `heavy` queue, concurrency 1, pixels ki seema (misaal 24 MP) aur memory ka pehra; bani copy rakhi jaati hai, kachchi file turant mitti hai (§7 niyam 3).
3. Dekhna: maalik service authorize kare, phir chhota presigned URL (misaal 5 minute); PDF `attachment` ke roop me; app ke origin se kabhi nahi (§7 niyam 4).

### 3.4 Retention (D-497)

1. Har maqsad ka samay maalik service ke "maamla band" se: delivery ki photo (D-191), daawe ki photos aur video (D-192), seller ke dastavez (D-193, D-227). Maamla band hone pe maalik service facade ke `setDeleteAt` se mitne ki tareekh deti hai: record ki us maqsad ki saari judi files, ya unme se kuch `assetId`; din maalik service ki settings me. Aage ki tareekh record ke `deleteAt` me rehti hai; aaj ki ya beeti tareekh pe file turant `deleting` me; `null` matlab "abhi nahi" (maamla dobara khula). Aakhri di hui tareekh chalti hai.
2. **Roz ka job `media.retention.daily`** (misaal 03:00 IST, sirf aakhri poore IST din ke liye, to lambi neend ke baad ek hi baar): `deleteAt` beeti judi files, aur 24 ghante se bina badlav ki bina judi uploads (`uploaded`, `ready`), `deleting` me; `rejected` record 24 ghante baad `deleted` (file to wapas karte waqt hi hat chuki). Phir `deleting` files provider ya storage se mitti hain: ek run me misaal 500, baaki agle din. Provider ya storage band ho to run rukta hai, ab tak mitti files `deleted` likhi jaati hain, baaki `deleting` me rehti hain aur timer baad me dobara chalta hai. Log me sirf ginti (SR-065).
3. **Mitti file ka record (D-497 niyam 3):** file mitte hi `accountId` hat-ta hai aur `hash` `null`; `deleted` record (`deletedAt` ke saath) misaal 30 din, phir roz ka job use bhi delete karta hai. Tab tak `status` "deleted" batata hai.
4. **Hafte ka milaan `media.match.weekly`** (shanivar ke din ka, yaani ravivar misaal 04:00 IST): har maqsad ka Cloudinary folder ya B2 prefix list hota hai (ek page 500) aur `assets` se milta hai. Anjaan file (record nahi, ya record `rejected` ya `deleted`) pe pehli baar `unknown_files` me nishaan aur alert `media.match.unknown`; agle milaan me bhi anjaan ho to file mitti hai, aur jo nishaan ab anjaan nahi (file gayi ya record wapas aaya) wo hat-ta hai. Ek milaan me anjaan files setting `media.match.unknownMax` (misaal 50) se zyada hon to kuch nahi mitta, na nishaan lagta, sirf alert `media.match.tooMany`. `ready` ya `attached` record ki file list me na ho to alert `media.match.missing`, record waisa hi. Alerts notify ke `raiseAlert` se (ops box); notify na mile to error ki line, milaan chalta rehta hai. Maqsadon ke folders ke bahar ki files ye milaan nahi dekhta.
5. File badli to nayi `assetId`; purani file maalik service `setDeleteAt` se aaj ki tareekh deke turant `deleting` me bhejti hai, siwaye jis purani file ki kisi record ko zaroorat ho ([ARCHITECTURE.md](../../ARCHITECTURE.md) §7 niyam 10).
6. Kanooni rok (ST-7, D-262) ki band copy roz ke job me file mitne se pehle judti hai.

### 3.5 Exports ki files

Export maalik service DB cursor se stream karti hai, CSV seedha private file me; ek baar ka chhota link; file pehle download ke baad ya misaal 24 ghante me mite (§7 niyam 8, D-144, SR-075).

### 3.6 Kanooni rok

Lagbhag 13 May 2027 se delivery aur daawon ki photos aur video capture se 1 saal band encrypted jagah me (D-262, SR-097), aur rok wali files ek alag B2 bucket me Object Lock ke saath, rok ki muddat jitna (D-439, D-456).

### 3.7 Laptop, live aur adapters (D-495 niyam 1, 2, 3 aur 6)

1. Adapter env `MEDIA_PROVIDER` se: `local` laptop pe (local S3 container, `infra/compose.yaml` ka profile `media`), aur `live` me Cloudinary (public aur review images) aur B2 (private files). `local` ek fake hai (`fakes` me naam), to production ka boot ruk jaata hai (SR-102), aur production ka config `local` mana karta hai. `local` me Cloudinary ki teeno keys `local-` se shuru (laptop pe koi asli key nahi); `live` me har key apne roop me, aur B2 ka address `https`.
2. Private files dono jagah S3 API se: media ka apna Signature V4 code (Node ka `crypto` aur `fetch`), AWS ke test vectors aur local container pe tests ke saath; provider ka SDK nahi. Public images laptop pe media ke `local` provider se, Cloudinary jaise signed form ke saath, bina encode ke.
3. Media ke int tests asli MongoDB, Valkey aur `backend-media` ke fakes pe; adapters ke int tests local container pe; Cloudinary ka adapter docs ke signature vectors aur ek nakli HTTP server pe.
4. Local container Garage (`dxflrs/garage`, ek node, `http://127.0.0.1:3900`): wo pehli start pe apna bucket aur chaabi banata hai (`MEDIA_STORAGE_BUCKET`), aur media start pe do aur bucket banata hai: `<bucket>-hold` (kanooni rok; laptop pe retention file ke metadata me, B2 ka Object Lock ST-7 me) aur `<bucket>-public` (`local` provider ki public images). Browser private bucket pe seedha PUT karta hai, to us pe CORS media start pe lagata hai. Live pe media koi bucket, CORS ya listener nahi banata: B2 ki chaabi sirf ek bucket ki hai, to bucket, uski CORS aur lifecycle owner lagata hai (OT-26), aur kanooni rok ka bucket ST-7 tak nahi.
5. `local` provider ka route media ke process ka apna chhota listener hai, `http://127.0.0.1:8015` pe (`/upload` pe signed form, `/image/<transformation>/<id>` pe image): ye Cloudinary ke server ki jagah hai, app ka route nahi, to gateway aur contracts ke routes (CR-12) me nahi. Form media ke apne multipart parser se padha jaata hai, signature process ki random chaabi ki HMAC se; type bytes se, file kabhi badli nahi jaati.
6. Gateway media ko live ke bundle aur laptop ke split, dono me jodta hai. Media ki keys `render.yaml` aur OPERATIONS §4 ki table me, aur env ka pehra unhe baaki services jaisa jaanchta hai.
7. Naam wale transformations `shared-contracts` ke `MEDIA_TRANSFORMATIONS` me: `fit-160` se `fit-1920` tak aath (DS-7.4 ke sizes). Cloudinary pe har ek `c_limit` (lambi side us size tak, kabhi badi nahi) aur `f_auto,q_auto`; kisi aur naam pe `publicUrls` 400 deta hai.
8. **Cloudinary (ST-3):** upload ke params pe SHA-256 signature (1 ghante tak chalti), `overwrite=false`, maqsad ka `asset_folder`, aur upload pe hi transformation `c_limit,h_2048,w_2048,q_90,f_webp/fl_force_strip` (lambi side 2048 px tak, quality 90, WebP, metadata hata; D-496; upload ka `format` nahi, kyunki wo sirf `allowed_formats` ke bahar ka type badalta aur use andar aane deta). Pushti Admin API se (HTTP Basic): rakha type (`webp` hi; aane wale type ki jaanch Cloudinary `allowed_formats` se karta) aur bytes, phir media ki seema. Laptop ka `local` provider file waise hi rakhta, to wahan type maqsad se jaancha jaata. Dikhane ka URL signed (`s--SIG--`), to Strict Transformations chalu rehte hue bhi naam wale transformations chalte, aur console me kuch banana nahi padta. Hatana signed `destroy` se (cache bhi saaf); "not found" bhi safal. List `asset_folder` se, ek baar me 500 tak. Network, 5xx, 420 aur 429 (Admin API ki ghante ki seema; free plan pe 500 calls) par `unavailable` (503); 401 aur 403 par error, bina key ke.
9. **Private images ka encode (ST-4):** pushti pe private image `uploaded` hi rehti hai, us pe `encodeAt` lagta hai, aur `heavy` queue (concurrency 1) me job `media.asset.encode` jaata hai. Job file padhta hai, `sharp` se seedha karta hai (orientation), lambi side 3200 px tak chhoti karta hai (chhoti image badi nahi; Q-435), metadata hataata hai, apne hi type me dobara encode karta hai aur nayi key `<folder>/<asset id>.<suffix>` pe likhta hai (D-499), phir upload ki key hataata hai; record `ready`, nayi key, naye bytes aur naye SHA-256 ke saath. Do encode ek saath hon to haarne wala apni copy hataata hai. Type ya pixels ki seema (24 MP) pe file hat-ti hai aur record `rejected`. Job queue na ho paaye to agli pushti ya media ka ticker (`ticker:media`) use dobara queue karta hai (R-010). JPEG bina `mozjpeg` (wahi photo 1 CPU pe 9 second, bina uske 1 second). Pushti pe jaanche bytes apni nayi key pe likhe jaate hain, record ki `key` wahi, upload ki key hat-ti hai, aur job wahi copy padhta hai: upload URL se baad ka PUT encode tak nahi pahunchta (D-499, QA review Step 2).

## 4. Niyam

1. Provider ki chaabi sirf media ke config namespace me; business data me sirf `assetId` (D-284, SR-071, CR-21).
2. Private media kabhi service worker ke cache me nahi, page pe `no-referrer` (DS-7.7).
3. Har file ka record; koi file bina kisi record ke hamesha nahi rehti (§7 niyam 10).
4. Asli Cloudinary aur B2 ki jaanch ka tool `backend/media/bin/live-check.ts` aur `live-check.html` (`npm run live:check -w @beautinique/service-media`, sirf `live` env aur `-test` bucket pe): upload ke params badlein (jaise ST-8 ka video) to isse dobara jaancha jaata hai. Owner (2026-12-10): media ka poora kaam ho jaaye ya live pe sab theek chale, tab ye tool hatana.

## 5. Data model

| Collection    | Kaam                                                                           | Retention class | Samay                         |
| ------------- | ------------------------------------------------------------------------------ | --------------- | ----------------------------- |
| `assets`      | Har file ka record (maalik, maqsad, halat, hash, samay)                        | `case`          | Maqsad ke samay tak, phir rok |
| `upload_days` | Account ki din ki uploads ki ginti (files aur bytes, har din ki seema ki alag) | `tech`          | TTL: din ke 2 din baad        |
| `unknown_files` | Hafte ke milaan me mili anjaan files ke nishaan (D-497 niyam 2)              | `tech`          | Agle milaan tak               |

Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2).

**`assets` (pehla PR):** `_id` (asset id: 22 akshar base64url, random), `owner` (`service`, `recordId` judne pe), `purpose`, `visibility`, `accountId` (upload karne wala; account delete pe hat-ta hai), `dayLimit`, `type`, `bytes` (sign ka, phir rakhi file ka), `key` (public: asset id, maqsad ke folder me; private: upload ke waqt `<folder>/<asset id>`, jaanch ke baad `<folder>/<asset id>.<suffix>` (D-499): rakhi file ki apni key jiske liye koi upload URL sign nahi hua; document jaanche gaye bytes ke saath wahin likha jaata hai aur upload ki key hat-ti hai; weekly match key me dot se pehle ka hissa asset id maanta hai, to upload ki key pe baad ka PUT unknown hai), `hash` (private file ka SHA-256, pushti pe; public me `null`), `state`, `rejectReason` (`type` ya `size`), `uploadExpiresAt`, `createdAt`, `updatedAt`, `readyAt`, `attachedAt`. Index `accountId` (partial). Hatna ST-5 ke job `media.retention.daily` se (§3.4). ST-5 ke fields: `deleteAt` (maalik ki mitne ki tareekh) aur `deletedAt`; indexes `state_updatedAt` (roz ke job ki halatein), `deleteAt` (partial) aur `ownerRecordId_purpose` (partial, `setDeleteAt` ke liye).

**`unknown_files`:** `_id` `<public ya private>/<key>`, `place`, `folder`, `key`, `seenOn` (pehle milaan ka IST din), `seenAt`. Hafte ka milaan hi inhe banata aur hatata hai.

**`upload_days`:** `_id` `<account id>:<IST din>:<seema>`, `accountId`, `files`, `bytes`, `expireAt`. Ek hi update (shart ke saath upsert) se ginti, to ek saath aaye do uploads aakhri jagah pe dono nahi nikalte. Indexes `accountId` aur `expireAt_ttl`.

## 6. API

Facade (sync, §2.3; [`backend/media/src/facade.ts`](../../../backend/media/src/facade.ts)): `signUpload` (maqsad, account, type aur size se asset id aur upload: public ke liye form `POST`, private ke liye `PUT`, 10 minute), `confirmUpload` (file provider se dekh ke `ready`, ya `rejected` aur file hati), `status`, `attach` (sirf `ready` file, sirf upload karne wale account ki, ek hi record se), `privateUrl` (sirf judi private file, usi record ke liye, 5 minute; PDF `attachment`) aur `publicUrls` (ek naam wale transformation se, ek baar me 100 tak), aur `setDeleteAt` (record ki maqsad wali judi files, ya 100 tak `assetId`, pe mitne ki tareekh ya `null`; jawab me mili judi files ki ginti; D-497). Har call maqsad ke saath; doosre maqsad ya account ki file "nahi mili" (404), kuch nahi batata (AC-MEDIA-3). Maqsad ki table `shared-contracts` ke `MEDIA_PURPOSES` me, har maalik module apne PR me apna maqsad jodta hai (abhi koi nahi). Errors: `MEDIA_TYPE_NOT_ALLOWED` 422, `MEDIA_TOO_LARGE` 413, `MEDIA_DAY_LIMIT` 429 (`Retry-After` agle IST din tak), `MEDIA_NOT_READY` 409, `MEDIA_UPLOAD_EXPIRED` 409; provider band ho to 503. Catalog, commerce, logistics, support aur finance bulaate hain. Bhejta hai: `media.asset.ready`, `media.asset.rejected`. Leta hai: maalik services ke "maamla band" events, ya unki facade call ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2).

## 7. Security

SR-061 (uploads), SR-062 (private media), SR-065 (samay pe mitna), SR-096 (media provider), SR-097 (rok ki band copy), SR-071 (provider ki chaabi sirf yahan).

## 8. Dependencies

- **Tika hai:** `02-platform` (`backend-media`, `backend-crypto`, `backend-events`).
- **Is pe tike:** `10-logistics`, `11-catalog`, `13-commerce`, `14-finance`, `15-support`, aur upload wale apps.
- **Owner ke kaam:** OT-3 (Backblaze B2 ka account, region EU Central, D-456) 2026-11-23 ko ho gaya; Cloudinary ka account abhi baaki ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.12 `MEDIA` (`AC-MEDIA-1` se `AC-MEDIA-7`).
- **Manuals aur testing:** media kisi role ka feature nahi; upload aur dekhne ke kaam jis app me judte hain, uske manual aur testing file usi app ke module me (D-440).

## 10. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446): exports charan 12 me (seller ki reports), kanooni rok charan 13 me, Home carousel ka video (ST-8, D-496) charan 5 me; baaki charan 1 me. Charan 1 teen PR me (D-495 niyam 1): ST-1 aur ST-2 (laptop ke split me); ST-3 aur ST-4 (media isi se live me); ST-5. Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                 | Charan | Size   | Halat |
| ---- | ----------------------------------------------------------------------- | ------ | ------ | ----- |
| ST-1 | Service ka dhaancha, file ka record, `ready` pe judna aur facade        | 1      | M (2)  | Ho gaya |
| ST-2 | Type bytes se, size aur din ki seemaayein                               | 1      | S (1)  | Ho gaya |
| ST-3 | Public aur review images: provider ke signed params (khabar R1 me nahi) | 1      | M (2)  | Ho gaya |
| ST-4 | Private files: presigned PUT aur GET, server pe encode aur EXIF hatana  | 1      | L (4)  | Ho gaya |
| ST-5 | Retention ke roz aur hafte ke jobs                                      | 1      | M (2)  | Ho gaya |
| ST-6 | Exports ki files aur ek baar ka link                                    | 12     | S (1)  | Baaki |
| ST-7 | Kanooni rok: band jagah aur lock wala folder                            | 13     | M (2)  | Baaki |
| ST-8 | Home carousel ka public video: MP4 aur HLS (m3u8), poster (D-496)       | 5      | M (2)  | Baaki |
|      | **Kul**                                                                 |        | **16** |       |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0           | 2026-11-22 | Module 06 ka pehla spec aur 7 subtasks (D-446); code abhi nahi.                                                                                                                                                                                                                                                                                                            |
| v1.0.1 se v1.0.3 | 2026-11-23 | Object storage Backblaze B2 (EU Central), rok wali files alag bucket me (D-456); OT-3 ho gaya.                                                                                                                                                                                                                                                                             |
| v1.1.1 se v1.1.9 | 2026-12-10 | Charan 1 ka roop (D-495): teen PR, `sharp`, laptop ke adapters, din ki do seemaayein, khabar R1 me nahi, apna S3 code. Pehle PR ka `assets` aur `upload_days`, facade aur maqsad ki table. Laptop ke adapters (Garage, teen bucket, `local` provider ka listener 8015, apna SigV4 aur multipart), gateway me media sirf split me, `NOT_LIVE_YET`, `MEDIA_TRANSFORMATIONS`. PR #167 merge: ST-1 aur ST-2 ho gaye (3 / 14). ST-3 aur ST-4 ka code branch pe: §3.7 me live ke adapters, B2 pe media kya nahi banata, aath naam wale transformations, Cloudinary aur private images ka encode (niyam 8 aur 9); rakhi copy ka size Q-435 pe khula. Q-435 ka jawab: niyam 9 me rakhi copy 3200 px tak. D-496: §3.1 aur §3.2 me Home carousel ka public video aur images WebP me, §3.7 niyam 8, naya ST-8 (charan 5, M); 16 points. §3.2 niyam 8: WebP `f_webp` se (test mode ka din). §4 niyam 4: `live:check` tool rehta, media poora ya live theek hone pe hatana (owner). PR #168 merge (`c892b0f`): ST-3 aur ST-4 ho gaye, 9 / 16. |
| v1.1.10 se v1.1.12 | 2026-12-11 | ST-5 ho gaya (D-497): facade ka `setDeleteAt`, roz ka job `media.retention.daily` aur hafte ka milaan `media.match.weekly`, `unknown_files`, setting `media.match.unknownMax` aur teen naye alerts; 11 / 16. PR #170 merge (`e35b993`). QA review: rakhi private file ki apni key, upload ki key hat-ti hai, aur match dot se pehle ka hissa asset id maanta hai (D-499). |
| v1.1.13 | 2026-12-12 | Niyam 9: private image ka encode jaanchi copy se (D-499, QA review Step 2). |
| v1.1.14 se v1.1.15 | 2026-12-18 | Kill switch "Uploads" aur media audit ka producer (§3.1 niyam 5, D-521). Din ki seemaayein aur milaan ki seema Master ki settings me (§3.1 niyam 6, D-522).                                                                                                                                                                                                                                                                                                   |
