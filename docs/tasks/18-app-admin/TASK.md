# TASK 18: Admin app (marketplace ki teams aur sub-district)

> **Status:** v1.0.24 (2026-12-31). Halat: implementation; ST-1 ho gaya: PR #223 merge, release PR #224 (`8d5d0c8`) live, owner ka live smoke 30 / 30 Pass (D-532); ST-2 ho gaya (D-534), `10` ST-2 ke saath: PR #226 merge (`78e94b0`), release PR #227 (`64ed2d0`) live; sub-district ke pages ab saajhe package me (D-537), PR #231 merge (`0a9a03e7`), release PR #232 merge (`967e167d`). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `18-app-admin`; charan 2 me dhaancha aur area ki screens (D-451), baaki apne charan me (D-446). ST-3 ho gaya (D-548, D-549), `19` ST-6 ke saath: PR #256 merge, release PR #257 (`6ca49a83`) live aur jaancha. ST-4 ho gaya (D-553), `11` ST-2 ke saath: PR #264 merge (`590fdcb8`), live nahi (ab release). Progress: 12 / 22 points.

## 1. Lakshya

Marketplace chalane wali andar ki teams aur sub-district ke Admins ka app: hub ka switch aur pincode ki jaanch, sellers aur listings ki manzoori, category aur search ke niyam, aur reviews ki moderation, sab "jisne reject kiya wo appeal tay nahi karta" jaise niyamon ke saath ([PRODUCT.md](../../PRODUCT.md) §3.2, D-084).

## 2. Scope

**Andar:** `frontend/admin` app (SPA, D-290; Vercel ka apna project, D-010): Admin, Seller Ops Executive aur Lead, Listing Reviewer, Senior Catalog Reviewer, Category Manager, Review Moderator, Cosmetics Regulatory & Product Safety, Brand Protection, Brand Partnerships, Fraud & Risk Analyst aur Trust & Safety Lead ke R1 wale kaam ki screens ([PRODUCT.md](../../PRODUCT.md) §3.2).

**Bahar:**

- Screens ke peeche ka data aur niyam: `10-logistics` (switch aur pincode), `11-catalog` (sellers, listings, categories, reviews), `15-support` aur baaki maalik services.
- R2 ke roles: Beauty Pro Verifier aur Shade Specialist, aur recall aur skin reaction (D-129, D-130); R2 ki planning me.

## 3. Functional requirements

1. **Dhaancha aur sign-in (charan 2):** `frontend-app-shell` aur `frontend-auth-ui` se; staff ka sign-in authenticator ke saath; DESIGN ka staff data-dense parivaar (DS-5.6); IdleWarning aur PermissionDenied (AC-ADMIN-6). Charan 2 me is app me owner ka Master account sign in karta hai; Admin ka role aur sub-district ka scope charan 3 me ([DECISIONS.md](../../DECISIONS.md) D-527). ST-1 me `/` pe chhota Home (naam, email, session kab tak, Security), sidebar me Home aur Security, Help aur Credits account ke menu me; ST-2 me `/` sub-district ka page. Inbox ki ghanti Admin ki pehli khabar (D-022) ke saath ST-3 me; push abhi nahi (D-532, D-549 niyam 4).
2. **Sub-district aur hub (charan 2):** hub ka switch aur live, staff ki list ki sharten ke saath (D-015, D-022); pincode ka primary sub-district badalna, "Needs a look" ki list aur bina mapping wale pincodes ki list (D-016 niyam 1, D-531: haq data wale sub-districts tak, dobara code, "Looks right" bina code, aur use wapas lene ka "Look again", D-536); har badlav sirf haq wala kare, audit me purani aur nayi value aur wajah, asar bina deploy (AC-ADMIN-5). Hub archive karne ka button "Hub" card me, sirf switch "Off" hone pe aur pehle pakka karke (D-548, ST-3 me).
3. **Staff kam hone ki khabar aur chhupi jaankari (charan 3):** hub ka staff kam ho to khabar Inbox aur email me, aur Admin ka faisla: staff bhare ya hub OFF (D-022, D-549). Customer ki jaankari chhupi, "Show details" pe wajah, phir dikhe aur audit me (AC-ADMIN-4, D-201, DS-10.5): server ka ye hissa pehli customer wali list ke PR me, criterion ST-8 ke saath; tab tak ek test pehra deta hai ki aisi koi field chupke se na aaye (D-549 niyam 5).
4. **Seller Ops (charan 4):** sellers ki manzoori, har warehouse state ke GSTIN ki jaanch, seller ke dastavez dekhna (D-193); reject ki appeal Seller Ops Lead tay kare, reject karne wala account nahi (AC-ADMIN-2, D-084). Seller Ops pehli national team hai: poore desh wala grant (`national`) aur invite bina jagah ke ([08-identity](../08-identity/TASK.md) §3.22), Master ke usi Staff page se; charan 8 aur 10 me Support Desk ke role bhi isi se aate hain (D-550 niyam 1). Poora roop D-553: queue ke tabs, har hisse ki jaanch, appeal, naye states aur kaun faisla nahi de sakta; code ka roop is §3 ke ant me.
5. **Category Manager (charan 5):** category tree (teen level tak, har category ki ek line ka parichay; D-542), har category ke variants aur attributes, HSN ki allowed list, aur search ke synonyms (D-076, D-086, D-152).
6. **Listing ki jaanch (charan 5):** listing aur INCI list ki jaanch category ke hisaab se; sirf jaancha hua version manzoor, beech me naya version aaye to "This changed" (AC-ADMIN-1, SR-041); live ke baad jokhim wale badlav dobara jaanch me (D-098, D-099); Senior Catalog Reviewer ki ingredient master list aur blocklist, wajah ke saath (D-132), aur reject ki appeal.
7. **Brand aur safety (charan 5):** Brand Protection ki brand authorisation ki chain aur takedown (D-032); licence ke type ke niyam (D-128).
8. **Fraud & Risk (charan 10):** return, daawe aur payment ke galat istemaal ke signals dekhna (SR-058).
9. **Review Moderator (charan 11):** reviews, photos aur reports ki queue; nagnata aur personal data wali reports sabse upar, har cheez ki ghadi, "Next item" aur ginti (AC-ADMIN-3, D-136, D-251); chhupana aur wapas dikhana wajah ke saath.

**Code ka roop (ST-1, D-505, D-532):** `frontend/admin` (`@beautinique/app-admin`, private), Master ke ST-1 ke roop pe: Vite 8 aur React 19; laptop pe `npm run dev -w @beautinique/app-admin` (`127.0.0.1:3003`, `/api` laptop ke gateway pe). Routes: root pe `AppRoot` (toasts, reporter, server ka samay); sign-in pages pe Admin ka pitch (D-516); staff ke sign-in ke raaste `frontend-auth-ui` se; session ke andar `DashboardSession` ka layout: `/` Home ("Welcome", email, session kab tak, Security ki link), `/account/security`, `/help` (`HelpPage`: recovery code, "Forgot password?" aur Master se authenticator reset), `/credits`, aur baaki pe Not found; nav me Home aur Security, Help aur Credits Account menu me, ghanti nahi. Session ke pages `lazy`. API client me staff auth ke routes aur `logs.clientErrors`. Build pe `/.well-known/security.txt`; Vercel ki file `frontend/admin/vercel.json` template se (`npm run apps:vercel`); install ki files (DS-5.9: staff ki ink tile, "BQ Admin"). Pehli load (D-506): JS 317.5 kB (350 tak), CSS 14.5 kB (30 tak). Tests: Vitest (routes, Home, nav, Help, pitch, Credits, lazy pages) aur E2E: `e2e/flows/fl-03-admin.setup.ts` (Master ka account Admin me, Master ke setup ke baad, usi authenticator se) aur FL-3 ki spec Admin ke project me (galat password aur code, recovery code, step-up se naye codes, idle warning, device ki ghadi aage, Vercel ke headers, `/wake`, axe); CI ke `e2e` job me `admin` bhi.

**Code ka roop (ST-2, D-534):** Home hat gaya. `/` pe `choose.tsx`: ek sub-district ho to seedha uska page, kai hon to list, poore state ya desh ka haq ho to state, district, sub-district (kadam address me, `/?state=27&district=490`). `/sub-districts/:code` pe `sub-district.tsx`: `hub.tsx` (kami, record, roster ki side sheet, switch) aur `pincodes.tsx` (tabs "Pincodes" aur "No mapping", `?view` aur `?show` address me; "Looks right" aur "Look again" (ek hi `LookButton`), "Change", "Map here"). Nav me "Sub-district" (dono pages pe chuna hua) aur Security. "Another sub-district" sirf `logistics.pincode.override` wale ko. `Card` aur `Choices` Master se `frontend-app-shell` me gaye, aur nav item me `under` juda. Hub ke archive ka button ST-3 me (D-548); route pehle se hai. Tests: Vitest (`choose`, `hub`, `pincodes`, `app`) aur E2E me FL-6 ka Admin wala hissa (`e2e/flows/fl-06-areas.spec.ts`, axe ke saath).

**Jod (D-537, `19` ST-2 ke PR me):** ye saare pages ab saajhe package `@beautinique/frontend-areas` me hain (Super Admin app bhi unhe dikhata hai) aur unke Vitest tests bhi wahin. Admin app me sirf wiring: `client.ts` me `AREA_ROUTES` aur `HUB_ROUTES` (hub ka record sirf isi app se), `admin.tsx` ke `AdminProvider` me `AreasProvider` aur `InboxProvider`, aur `sub-district.tsx` package ka page apne chunk me rakhta hai, taaki pehla load na badhe. Hub ke form me pincode ki jagah ki jaanch (TASK 10 §3.3 niyam 9). Sub-district ke page pe "Hub" ke neeche "Delivery" card, sirf padhne ke liye (D-538).

**Code ka roop (ST-3, D-548, D-549):**

- **Inbox aur ghanti:** saajha package `packages/frontend/inbox` (`@beautinique/frontend-inbox` 1.0.0): `OwnInbox` (`/inbox`), `OwnInboxBell` (header, har minute), `INBOX_ROUTES`. Master ke dono box (Ops aur Security) aur ghanti bhi isi ke hisson pe; `push.ts` aur `alert-device.tsx` Master me hi. Nav me "Inbox" sirf `notify.inbox.read` wale ko. Khabar server pe: [10-logistics](../10-logistics/TASK.md) §3.3 niyam 12, [07-notify](../07-notify/TASK.md) §3.7.
- **Archive:** `frontend-areas` ka `ArchiveSite`: button, pakka karna, jawab na aaye to page dobara padh ke bolna; server ko us hub ki id jaati hai, to beech me bana naya hub nahi chhoota, aur pehle se archive ho to "It was archived already". Hub ke card me sirf jab hub ho, switch "Off" ho aur sub-district import se hata na ho.
- **Chhupi jaankari ka pehra:** `packages/shared/contracts/test/staff-personal-data.test.ts`: Admin aur Super Admin app ke har route ke jawab ki naam, email, phone ya address jaisi har field tay list se milni chahiye. Aaj sirf jagahon, hub, warehouse aur staff ki jaankari jaati hai; customer ki kahin nahi.
- **Tests:** app ke Vitest, package ke Vitest aur playground pe axe; E2E: `fl-03-appoint.spec.ts` me kami se "Resolved" tak (Admin aur Super Admin), `fl-06-areas.spec.ts` me archive aur Inbox pe axe.

**Code ka roop (ST-4, D-553, `11` ST-2 ke saath):** pages saajhe package `packages/frontend/sellers` (`@beautinique/frontend-sellers` 1.0.0) me, kyunki Master bhi wahi list aur wahi application padhta hai; kya dikhe wo client aur permission se tay hota hai (`SellersProvider`).

- **App me:** `/` ab `Start`: area ka haq ho to sub-district chunna, warna Seller Ops seedha `/sellers`; dono na ho to "PermissionDenied". Isliye `/` ke tab ka naam "Home". Nav me "Sellers" ginti ke saath (har minute), sirf `catalog.seller.read` wale ko. Routes `/sellers` (`?view=appeals`, `sentBack`, `approved`, `states`) aur `/sellers/:applicationId`, apne chunk me.
- **Application ka page:** paanch hisse apne dastavez ke saath; har hisse pe "Looks right" ya "Needs a change" (tay wajah, note). Saare hisse dekhe bina na "Approve", na "Send it back". Pakka karne ka dialog; Lead ko usme likha milta hai ki wo is reject ki appeal nahi dekh payega. Jawab ke baad "Your answer is given" card pe focus aur "Next application". Beech me kisi aur ne jawab de diya ho to server ke shabd, aur page naya.
- **Appeal:** Executive ko "The Seller Ops Lead answers this"; Lead ko "Approve" ya "Keep the answer" (note zaroori). Naye states: tab ke card pe hi GSTIN, certificate aur dono button.
- **Master:** wahi do page, bina button; dastavez ke sirf naam ("Only to read").
- **Tests:** package ke Vitest aur playground pe axe, phone aur keyboard; app aur Master ke wiring tests; E2E `fl-15-approval.spec.ts`: Master ke do invite se Seller ke naye state tak, asli raaste se.

## 4. Niyam

1. Unibelle ka staff (Own-Brand Manager samet) platform ki jaanch ka koi kaam nahi karta: listing ki jaanch, review ki moderation (D-031, D-271; [ARCHITECTURE.md](../../ARCHITECTURE.md) §11 niyam 6.6).
2. Jisne reject kiya, wo us appeal ka faisla nahi karta (§11 niyam 6.1).
3. Admin ka scope apna sub-district; marketplace ki teams `national` scope pe (§11 niyam 4).

## 5. Data model aur API

App ka apna data nahi; sab maalik services ke routes se, `frontend-api-client` ke typed client ke saath (CR-27).

## 6. Security

SR-035 (scope), SR-039 (chhupi jaankari), SR-041 (version pe manzoori), SR-043 (settings aur tables ke badlav audit me), SR-058 (fraud signals), SR-060 (moderation), SR-076 (audit); staff app ke saajhe niyam (session 12 ghante, authenticator, SR-005 ke headers).

## 7. Dependencies

- **Tika hai:** `03-frontend-kit`, `08-identity`, `09-gateway`, `10-logistics`; apne charan me `11-catalog`, `15-support`.
- **Owner ke kaam:** Admin ka Vercel project aur live ([OWNER_TASKS.md](../../OWNER_TASKS.md) OT-35).

## 8. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §2.3 `ADMIN` (`AC-ADMIN-1` se `AC-ADMIN-6`), aur apps ke saajhe criteria.
- **Manuals:** `manuals/admin/<ROLE_NAME>.md`, us role ke pehle feature ke PR me ([manuals/README.md](../../manuals/README.md), D-440).
- **Testing:** [testing/ADMIN.md](../../testing/ADMIN.md), har feature ke PR me (DD-13).

## 9. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446, D-451). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                           | Charan | Size   | Halat   |
| ---- | --------------------------------------------------------------------------------- | ------ | ------ | ------- |
| ST-1 | App ka dhaancha, staff ka sign-in, Vercel project, manual aur testing ki shuruaat | 2      | L (4)  | Ho gaya |
| ST-2 | Hub ka switch aur live, pincode ka primary sub-district aur bina mapping ki list  | 2      | M (2)  | Ho gaya |
| ST-3 | Staff kam hone ki khabar aur Inbox, chhupi jaankari ka pehra, aur hub ka archive button | 3      | M (2)  | Ho gaya |
| ST-4 | Seller Ops: manzoori, GSTIN, dastavez aur appeal                                  | 4      | L (4)  | Ho gaya |
| ST-5 | Category Manager: category tree, attributes, HSN aur synonyms                     | 5      | M (2)  | Baaki   |
| ST-6 | Listing ki jaanch, ingredients ki list, blocklist aur appeal                      | 5      | L (4)  | Baaki   |
| ST-7 | Brand Protection aur licence ke niyam                                             | 5      | S (1)  | Baaki   |
| ST-8 | Fraud & Risk ke signals                                                           | 10     | S (1)  | Baaki   |
| ST-9 | Review ki moderation                                                              | 11     | M (2)  | Baaki   |
|      | **Kul**                                                                           |        | **22** |         |

## Change log

| Version            | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0             | 2026-11-22 | Module 18 ka pehla spec aur 9 subtasks (D-446, D-451); code abhi nahi.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| v1.0.1             | 2026-12-20 | Charan 2 me sign-in owner ke Master account se (D-527).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| v1.0.2 se v1.0.4   | 2026-12-21 | ST-1 pehle, phir ST-2 `10` ST-2 ke saath ek PR me; ST-2 me pincode ke primary ka haq aur "Needs a look" (D-531). ST-1 ka Home aur ghanti (D-532); ST-1 ka code aur uska roop.                                                                                                                                                                                                                                                                                                                                                                                        |
| v1.0.5 se v1.0.14  | 2026-12-22 | ST-1 ho gaya: PR #223 merge, release PR #224 (`8d5d0c8`) live, smoke 30 / 30 Pass; 4 / 22 points. ST-2 ke code ka roop (D-534); ST-2 ho gaya: PR #226 merge (`78e94b0`), release PR #227 (`64ed2d0`) live; 6 / 22. "Look again" button (D-536): PR #228 merge (`8f202fa`), release PR #230 (`febdc839`). Security page pe "My devices" ka saajha card, `08` ST-12 ke PR me (D-535). "Look again" aur "My devices" release PR #230 (`febdc839`) me live. Sub-district ke pages saajhe package `frontend-areas` me (D-537): PR #231 merge (`0a9a03e7`), release baaki. |
| v1.0.15 se v1.0.16 | 2026-12-23 | §3 niyam 5: category tree teen level ka (D-542). Sub-district ka "Turn off" ab pehle "Closing", 30 minute tak "Keep it open" (D-541): saajhe package se, `10` ST-5 ke PR me; app me sirf Help ke shabd.                                                                                                                                                                                                                                                                                                                                                              |
| v1.0.17            | 2026-12-26 | Admin ka apna account Master ke invite se (D-545); app me koi badlav nahi: ek jagah wala seedha apne page pe.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| v1.0.18 se v1.0.19 | 2026-12-28 | ST-3 me hub ka archive button bhi (D-548). ST-3 ka roop aur code (D-549): Inbox aur ghanti saajhe package `frontend-inbox` me, archive, pehra-test; §3 niyam 3 aur 1. Branch `feat/staff-short-notices` pe. |
| v1.0.20 se v1.0.21 | 2026-12-29 | ST-3 ho gaya: PR #256 merge, release PR #257 (`6ca49a83`) live, live jaanch Pass; 8 / 22. §3 niyam 4: poore desh wala grant aur invite ST-4 me; app ki shuruaat ab saajhe hisson se ([03-frontend-kit](../03-frontend-kit/TASK.md) §3.9; D-550). |
| v1.0.22 se v1.0.23 | 2026-12-30 | §3 niyam 4 aur ST-4 ke code ka roop (D-553): saajha package `frontend-sellers`, `/` ab role ke hisaab se. ST-4 ho gaya: PR #264 merge (`590fdcb8`), live nahi; 12 / 22. |
| v1.0.24 | 2026-12-31 | ST-4: appeal pe Executive ko ek hi note, "The Seller Ops Lead answers this", apni wapas bheji hui pe bhi (`packages/frontend/sellers/src/application-page.tsx`), live ke round me mila. |
