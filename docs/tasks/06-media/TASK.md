# TASK 06: media (photos, dastavez, video aur files)

> **Status:** v1.1.2 (2026-12-10). Halat: implementation; charan 1 ka roop tay (D-495), pehla PR (ST-1 aur ST-2) branch `feat/media-assets` pe. Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `06-media`; charan 1 se shuru (D-446). Progress: 0 / 14 points.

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
3. Type bytes se: JPEG, PNG, WebP; PDF jahan zaroori; video sirf daawe me. Size misaal: image 5 MB, PDF 10 MB, video 30 MB. SVG, HTML aur baaki types kabhi nahi. File ka naam kabhi istemaal nahi. Account ki din ki seema (SR-061, SR-008, D-495 niyam 4): aam account din me 30 files ya 100 MB, seller ke product images ke maqsad pe 300 files ya 500 MB (misaal, settings `media.dayLimit.*`, IST din); jo pehle bhare, us pe din poora. Ginti upload sign hote hi, file aaye ya na aaye.
4. Ek file ek maalik; wahi image doosri jagah chahiye to nayi copy (§7 niyam 6).

### 3.2 Public aur review images (SR-096)

Upload sirf media ke signed params se; `public_id` random, folder, type, allowed formats, size ki seema aur `overwrite` band server tay karta hai; upload pe hi dobara encode aur EXIF hatana; sirf naam wale transformations. Provider ki khabar (upload notification) ka route R1 me nahi (D-495 niyam 5): `ready` pushti pe, provider se poochh ke; khabar zaroorat pe judti hai, aur tab signature jaanch ke hi.

### 3.3 Private files (SR-062)

1. Object storage pe presigned PUT, exact `Content-Type` ke saath; upload ke baad asli size aur type ki jaanch.
2. Private images ka dobara encode aur EXIF hatana server pe, `sharp` (libvips) se (D-495 niyam 2): `heavy` queue, concurrency 1, pixels ki seema (misaal 24 MP) aur memory ka pehra; bani copy rakhi jaati hai, kachchi file turant mitti hai (§7 niyam 3).
3. Dekhna: maalik service authorize kare, phir chhota presigned URL (misaal 5 minute); PDF `attachment` ke roop me; app ke origin se kabhi nahi (§7 niyam 4).

### 3.4 Retention

1. Har maqsad ka samay maalik service ke "maamla band" se: delivery ki photo (D-191), daawe ki photos aur video (D-192), seller ke dastavez (D-193, D-227); roz ka job mitata hai (SR-065).
2. Roz: 24 ghante se purane bina jude uploads aur atke deletes saaf; hafte: provider ki list se milaan (§7 niyam 9).
3. File badli to nayi `assetId`; purani turant `deleting` me, siwaye jis purani file ki kisi record ko zaroorat ho (§7 niyam 10).

### 3.5 Exports ki files

Export maalik service DB cursor se stream karti hai, CSV seedha private file me; ek baar ka chhota link; file pehle download ke baad ya misaal 24 ghante me mite (§7 niyam 8, D-144, SR-075).

### 3.6 Kanooni rok

Lagbhag 13 May 2027 se delivery aur daawon ki photos aur video capture se 1 saal band encrypted jagah me (D-262, SR-097), aur rok wali files ek alag B2 bucket me Object Lock ke saath, rok ki muddat jitna (D-439, D-456).

### 3.7 Laptop aur adapters (D-495 niyam 3 aur 6)

1. Adapter env `MEDIA_PROVIDER` se: `local` laptop pe (local S3 container, `infra/compose.yaml` ka profile `media`), aur Cloudinary aur B2 wala live ST-3 aur ST-4 ke saath. `local` ek fake hai (`fakes` me naam), to production ka boot ruk jaata hai (SR-102); pehle PR me media ka production boot hai hi nahi.
2. Private files dono jagah S3 API se: media ka apna Signature V4 code (Node ka `crypto` aur `fetch`), AWS ke test vectors aur local container pe tests ke saath; provider ka SDK nahi. Public images laptop pe media ke `local` provider se, Cloudinary jaise signed form ke saath, bina encode ke.
3. Media ke int tests asli MongoDB aur `backend-media` ke fakes pe; adapters ke int tests local container pe.
4. Local container Garage (`dxflrs/garage`, ek node, `http://127.0.0.1:3900`): wo pehli start pe apna bucket aur chaabi banata hai (`MEDIA_STORAGE_BUCKET`), aur media start pe do aur bucket banata hai: `<bucket>-hold` (kanooni rok; laptop pe retention file ke metadata me, B2 ka Object Lock ST-4 me) aur `<bucket>-public` (`local` provider ki public images). Browser private bucket pe seedha PUT karta hai, to us pe CORS media start pe lagata hai.
5. `local` provider ka route media ke process ka apna chhota listener hai, `http://127.0.0.1:8015` pe (`/upload` pe signed form, `/image/<transformation>/<id>` pe image): ye Cloudinary ke server ki jagah hai, app ka route nahi, to gateway aur contracts ke routes (CR-12) me nahi. Form media ke apne multipart parser se padha jaata hai, signature process ki random chaabi ki HMAC se; type bytes se, file kabhi badli nahi jaati.
6. Gateway media ko sirf split me jodta hai (`splitOnly`, port 8005); live ka bundle use nahi kholta. Isliye media ki keys `render.yaml` aur OPERATIONS §4 ki table me nahi, aur env ka pehra use `NOT_LIVE_YET` me chhodta hai. Doosra PR media ko bundle me laata hai, `splitOnly` aur `NOT_LIVE_YET` hataata hai, aur keys `render.yaml` aur table me jodta hai.
7. Naam wale transformations `shared-contracts` ke `MEDIA_TRANSFORMATIONS` me (abhi khaali, ST-3 me Cloudinary ke saath); kisi aur naam pe `publicUrls` 400 deta hai.

## 4. Niyam

1. Provider ki chaabi sirf media ke config namespace me; business data me sirf `assetId` (D-284, SR-071, CR-21).
2. Private media kabhi service worker ke cache me nahi, page pe `no-referrer` (DS-7.7).
3. Har file ka record; koi file bina kisi record ke hamesha nahi rehti (§7 niyam 10).

## 5. Data model

| Collection    | Kaam                                                                           | Retention class | Samay                         |
| ------------- | ------------------------------------------------------------------------------ | --------------- | ----------------------------- |
| `assets`      | Har file ka record (maalik, maqsad, halat, hash, samay)                        | `case`          | Maqsad ke samay tak, phir rok |
| `upload_days` | Account ki din ki uploads ki ginti (files aur bytes, har din ki seema ki alag) | `tech`          | TTL: din ke 2 din baad        |

Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2).

**`assets` (pehla PR):** `_id` (asset id: 22 akshar base64url, random), `owner` (`service`, `recordId` judne pe), `purpose`, `visibility`, `accountId` (upload karne wala; account delete pe hat-ta hai), `dayLimit`, `type`, `bytes` (sign ka, phir rakhi file ka), `key` (public: asset id, maqsad ke folder me; private: `<folder>/<asset id>`), `hash` (private file ka SHA-256, pushti pe; public me `null`), `state`, `rejectReason` (`type` ya `size`), `uploadExpiresAt`, `createdAt`, `updatedAt`, `readyAt`, `attachedAt`. Index `accountId` (partial). Hatna ST-5 ke job `media.retention` se.

**`upload_days`:** `_id` `<account id>:<IST din>:<seema>`, `accountId`, `files`, `bytes`, `expireAt`. Ek hi update (shart ke saath upsert) se ginti, to ek saath aaye do uploads aakhri jagah pe dono nahi nikalte. Indexes `accountId` aur `expireAt_ttl`.

## 6. API

Facade (sync, §2.3; [`backend/media/src/facade.ts`](../../../backend/media/src/facade.ts)): `signUpload` (maqsad, account, type aur size se asset id aur upload: public ke liye form `POST`, private ke liye `PUT`, 10 minute), `confirmUpload` (file provider se dekh ke `ready`, ya `rejected` aur file hati), `status`, `attach` (sirf `ready` file, sirf upload karne wale account ki, ek hi record se), `privateUrl` (sirf judi private file, usi record ke liye, 5 minute; PDF `attachment`) aur `publicUrls` (ek naam wale transformation se, ek baar me 100 tak). Har call maqsad ke saath; doosre maqsad ya account ki file "nahi mili" (404), kuch nahi batata (AC-MEDIA-3). Maqsad ki table `shared-contracts` ke `MEDIA_PURPOSES` me, har maalik module apne PR me apna maqsad jodta hai (abhi koi nahi). Errors: `MEDIA_TYPE_NOT_ALLOWED` 422, `MEDIA_TOO_LARGE` 413, `MEDIA_DAY_LIMIT` 429 (`Retry-After` agle IST din tak), `MEDIA_NOT_READY` 409, `MEDIA_UPLOAD_EXPIRED` 409; provider band ho to 503. Catalog, commerce, logistics, support aur finance bulaate hain. Bhejta hai: `media.asset.ready`, `media.asset.rejected`. Leta hai: maalik services ke "maamla band" events, ya unki facade call ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2).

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

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446): exports charan 12 me (seller ki reports), kanooni rok charan 13 me; baaki charan 1 me. Charan 1 teen PR me (D-495 niyam 1): ST-1 aur ST-2 (laptop ke split me); ST-3 aur ST-4 (media isi se live me); ST-5. Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                 | Charan | Size   | Halat |
| ---- | ----------------------------------------------------------------------- | ------ | ------ | ----- |
| ST-1 | Service ka dhaancha, file ka record, `ready` pe judna aur facade        | 1      | M (2)  | Baaki |
| ST-2 | Type bytes se, size aur din ki seemaayein                               | 1      | S (1)  | Baaki |
| ST-3 | Public aur review images: provider ke signed params (khabar R1 me nahi) | 1      | M (2)  | Baaki |
| ST-4 | Private files: presigned PUT aur GET, server pe encode aur EXIF hatana  | 1      | L (4)  | Baaki |
| ST-5 | Retention ke roz aur hafte ke jobs                                      | 1      | M (2)  | Baaki |
| ST-6 | Exports ki files aur ek baar ka link                                    | 12     | S (1)  | Baaki |
| ST-7 | Kanooni rok: band jagah aur lock wala folder                            | 13     | M (2)  | Baaki |
|      | **Kul**                                                                 |        | **14** |       |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0           | 2026-11-22 | Module 06 ka pehla spec aur 7 subtasks (D-446); code abhi nahi.                                                                                                                                                                                                                                                                                                            |
| v1.0.1 se v1.0.3 | 2026-11-23 | Object storage Backblaze B2 (EU Central), rok wali files alag bucket me (D-456); OT-3 ho gaya.                                                                                                                                                                                                                                                                             |
| v1.1.1 se v1.1.2 | 2026-12-10 | Charan 1 ka roop (D-495): teen PR, `sharp`, laptop ke adapters, din ki do seemaayein, khabar R1 me nahi, apna S3 code. Pehle PR ka `assets` aur `upload_days`, facade aur maqsad ki table. Laptop ke adapters (Garage, teen bucket, `local` provider ka listener 8015, apna SigV4 aur multipart), gateway me media sirf split me, `NOT_LIVE_YET`, `MEDIA_TRANSFORMATIONS`. |
