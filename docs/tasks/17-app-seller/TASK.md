# TASK 17: Seller app (sellers ki team aur Unibelle)

> **Status:** v1.0.12 (2026-12-31). Halat: implementation; charan 4 ka kram aur ST-1 ka roop tay (D-551); ST-1 ka code PR #260 se merge (`49425541`), roop §3 ke neeche, release #266 se live (OT-48); ST-2 ho gaya (D-552): backend `11` ST-1 ke PR #261 se, screens PR #262 se merge (`33666567`), roop §3 ke neeche, release #266 se live, live jaanch Pass (chhoti bachi cheezein OT-50 me); ST-3 (D-554) branch `feat/seller-staff` pe, roop §3 ke neeche. Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `17-app-seller`; charan 4 se shuru (D-446). Progress: 8 / 25 points.

## 1. Lakshya

Seller ki team ka app: onboarding aur dastavez, apna staff, listings aur daam, maal bhejna, orders aur reviews dekhna, aur apna hisaab aur payouts, sab bina customer ki pehchaan ke (D-143) aur jokhim wale kaam authenticator ke saath (D-184).

## 2. Scope

**Andar:** `frontend/seller` app (SPA, D-290; Vercel ka apna project, D-010): Seller Account Owner, Seller Grievance Officer, Catalog Manager, Dispatch & Inventory, Finance, Compliance & Quality, aur Unibelle ka Own-Brand Manager ([PRODUCT.md](../../PRODUCT.md) §3.2). Layout DS-5.5 (partner dashboard: Home pe "kya karna baaki" ki checklist).

**Bahar:**

- Screens ke peeche ka data aur niyam: `11-catalog`, `13-commerce`, `14-finance`, `08-identity`.
- R2: Seller Marketing (store page, offers, reviews ka jawab, Q&A), aur Seller API Integration aur Own-Brand QA & Batch Release ke kaam jab unke module aayein.

## 3. Functional requirements

1. **Dhaancha aur sign-in (charan 4):** seller sign-up allowlist se (SR-018); authenticator Account Owner, Finance, aur daam, payout, bank, staff ya maal bhejne ke haq wale users pe (D-184). **ST-1 ka roop (D-551):** sign-up ek hi baar me ([08-identity](../08-identity/TASK.md) §3.7); form ke neeche demo ka sandesh (D-515); seller ka Data notice app ke apne page pe, version aur DUMMY badge ke saath; `/` pe Support Desk jaisa chhota Home, sidebar me Home aur Security, Help aur Credits account ke menu me. Checklist ST-2 ke saath, ghanti aur Inbox pehli khabar ke saath.
2. **Onboarding (charan 4):** brand ka saboot (D-032), dummy KYC aur dastavez (D-026, D-193), jis state ke warehouse me maal us state ka GSTIN ki guide aur checklist (D-036), seller agreement aur undertaking ka accept, version ke saath (DS-9.26), seller ka block aur grievance officer (D-238). Staff ki manzoori ki halat aur reject ki wajah. **Roop (D-552):** Home pe paanch hisson ki checklist (Business, Brand, GST, Contacts for customers, Agreement), har hissa apne page pe, sab "Done" pe "Review and send"; shuru me dastavez ka chhota notice; bhejne ke baad form band aur "Take it back". Routes [11-catalog](../11-catalog/TASK.md) §6 aur [08-identity](../08-identity/TASK.md) §3.21 me.
3. **Seller ka staff (charan 4):** roles sirf Account Owner de (AC-SELLER-1, SR-024); Unibelle ka Own-Brand Manager sirf seller ke haq se, apni listing khud manzoor nahi karta (D-031, D-271). **Roop (D-554):** "Staff" page sirf Account Owner ko: log aur invites, role badalna, aakhri din, hatana aur 30 din tak wapas dena. Staff ka Home: dukaan ka record, apna role, aur saaf line ki is role ka kaam abhi app me nahi. Customer care aur grievance officer ke contact Account Owner Home se badle. Niyam [08-identity](../08-identity/TASK.md) §3.7. Own-Brand Manager Unibelle ka Account Owner hi hai, alag role nahi.
4. **Listings (charan 5):** products aur variants likhna aur badalna; jokhim wale badlav jaanch me (D-098); daam ka bada badlav dobara confirm ke saath, MRP se upar ki galti field ke paas, bhara data saaf nahi (AC-SELLER-4, D-087).
5. **Compliance & Quality (charan 5):** licence ka type, claims ke saboot aur label ki jaankari (D-128, D-224).
6. **Maal bhejna (charan 6):** shipment ki pehle se suchna (ASN), maal bhejna, receiving ke farak ka jawab photo ke saath (D-096).
7. **Orders (charan 8):** apne orders aur unki halat, sirf order number, shehar aur pincode; customer se seedha sampark nahi (D-143).
8. **Reviews (charan 11):** apne products ke reviews padhna, reviewer ka contact kahin nahi, R1 me jawab ka raasta nahi (AC-SELLER-6, D-160).
9. **Finance (charan 12):** statements, har bikri ki line kab payable aur kis payout me (AC-SELLER-5, D-081); reports aur CSV sirf apne rows, customer ke fields hi nahi, formula wale cells ka bachav (AC-SELLER-3, D-143, D-144, SR-075); bank badalna dobara code ke saath, khabar aur sirf aakhri 4 ank (AC-SELLER-2, D-190, SR-052).

**Code ka roop (ST-1, D-551):** `frontend/seller` (`@beautinique/app-seller`, private); laptop pe `npm run dev -w @beautinique/app-seller` (`127.0.0.1:3002`, `/api` laptop ke gateway pe). Shuruaat, sign-in ke raaste, session ka layout, Security, Help, Credits aur Not found saajhe hisson se ([03-frontend-kit](../03-frontend-kit/TASK.md) §3.9); sign-up `@beautinique/frontend-auth-ui/sign-up` se. App ka apna:

- `/sign-up` (`sign-up.tsx`) aur `/data-notice` (`data-notice.tsx`): dono session ke bahar, apne-apne chunk me.
- **Data notice:** seller ke liye 17 hisse (kya data, business aur uske dastavez, kyun, kab tak, kaun dekhta hai, haq, shikayat), DUMMY badge, tareekh, aur version contracts ke `DATA_NOTICE_VERSIONS.seller` se (v1.0.1). Upar likha hai ki kisi licensed lawyer ne ise abhi nahi dekha. Text badle to version bhi usi PR me.
- `pages.tsx`: nav (Home, Security), Home ("Welcome", email, "Your session" card: aakhri seema aur 7 din wali baat) aur Help (Home, Security, "Your data").
- `pitch.tsx` (sign-in ka panel), `client.ts` (routes ki list me `SIGN_UP_ROUTES` bhi), install ke icons aur manifest ("BQ Seller"), `vercel.json` template se.

Tests: auth-ui me sign-up ke, identity me [08-identity](../08-identity/TASK.md) §3.20 ke, aur E2E `fl-15-sign-up.spec.ts` aur FL-3 ka project `seller`.

**Code ka roop (ST-2, D-552):** sab `src/onboarding/` me; routes `/application/{business,brand,gst,contacts,agreement,review}`, har page apne chunk me, Home pe `home.tsx`.

- **Home (`home.tsx`, `notice.tsx`):** notice (ek khaali tick) jab tak maana nahi; phir halat ke hisaab se ek card: draft ki checklist, "Seller Ops" ke paas ("Take it back"), wapas aayi (sirf galat hisse, wajah, note, tareekh) ya manzoor. Notice maana par "start" na hua ho to "Start" ka alag button. Notice ka text `BusinessNotice` hai, wahi Data notice ke page pe bhi. Server ka version app se alag ho to tick nahi, "Load the app again".
- **Hissa ka page (`section-page.tsx`):** application na ho ya notice na maana ho to Home pe. Bheji ya manzoor application pe form ki jagah sirf padhne ka hissa (`details.tsx`).
- **Form (`section-form.tsx`):** har form ki jaanch contract ka apna schema hi karta hai (`partSchema`), app sirf shabd deta hai, isliye jo server mana karega wo form bhi mana karta hai. Save us version ke saath jispe form khula tha (`useOpened`); peeche reh gaya tab server ke shabd aur "Load the new values" dekhta hai. Save ke baad page khula rehta hai.
- **Page chhodna (`hold.tsx`):** ek page pe ek hi sawal: file ja rahi ho, ya form me bina Save ka badlav.
- **Dastavez (`documents.tsx`):** `documentUpload`, phir `sendFile` (file seedhe storage pe), phir `documentAdd`; tasveer taiyar hone tak wahi call dobara. "Try again" usi kadam se jahan ruka tha: gayi hui file dobara nahi jaati, par address ka samay nikal jaaye to shuru se. 503 pe ulti ginti; uploads band hon to button band aur wajah (DS-6.7). Dekhna `documentLink` ki 5 minute wali link se: tasveer naye tab me, PDF download. Chuni hui file ka card hi judne ke baad dastavez ka card banta hai (2026-12-31): pehle dono ek pal saath dikhte the.
- **GST (`gst.tsx`):** sirf chalu warehouse wale states; jiska GSTIN pehle se hai par warehouse band ho gaya wo bhi dikhta hai, hatane ke liye. Tick hatake Save se us state ka certificate delete, isliye pehle chetavni.
- **CSP:** sirf Seller ki `connect-src` me B2 ka bucket ([27-operations](../27-operations/TASK.md)).

Pehli load JS 343.2 kB (350 tak, D-506). Tests: app ke 73 (Vitest: pages ke raaste, forms contract jitne sakht, dastavez ke har kadam ki galti), aur E2E `fl-15-onboarding.spec.ts` (asli upload Garage pe, reload, do tab, bhejna, wapas lena, bina warehouse, storage band, galat file, har page pe axe). Wapas aayi aur manzoor halat asli raaste se `fl-15-approval.spec.ts` me.

**Jod (D-553, `18` ST-4 ke PR me):**

- **Appeal (`onboarding/appeal.tsx`):** wapas aayi application ke card pe "Appeal", jab tak kuch badla na ho; dialog me "Why the answer is wrong". Bhejne ke baad apna card ("Take the appeal back") aur saare hisse sirf padhne ke. Lead ne jawab rakha to uska note usi card pe.
- **Dukaan (`src/store/`):** manzoori ke baad Home pe "Your store" (business, brand, manzoori ka din, har state ka GSTIN). Account Owner ka role event se aata hai, isliye pehle pal "It is being opened" aur page khud dobara poochhta hai. "Sell from more states" sirf tab jab koi aur state khula ho; `/states/:stateCode` pe GSTIN aur certificate ka form.
- **Inbox:** saajhe package se page aur ghanti (`notify.inbox.read`); push nahi.
- **Saajhe hisse:** application ka padhne wala roop, dastavez ki list aur hisson ke naam ab `@beautinique/frontend-sellers` se, jo Seller Ops bhi dekhta hai; GSTIN ka field (`gstin.tsx`) aur file ka field (`FileField`) dono jagah ek.
- **Notice `v1.0.1`:** "Who sees it" me ab ye bhi ki Beautinique ka owner form padh sakta hai, dastavez khole bina. Purana version maana hua ho to naya dobara maanna padta hai.

**Code ka roop (ST-3, D-554), `08` ST-7 ke PR me:** `src/staff/` aur `src/store/`; `/staff` aur `/store/contacts`, dono apne chunk me.

- **Staff page (`staff/`):** nav me "Staff", permission `identity.store_staff.read`. Dhaancha, dialogs, invites ki list aur fields `@beautinique/frontend-staff` se, jo Master ke Staff page ke bhi hain; yahan jagah ki jagah paanch role. Do tab, ek hi call:
  - **People:** har insaan ka role, email, kab se, aakhri din, "Ends soon", aur wo sign-in kaise karta hai. "Change the role or last day" aur "Take away". Khatam role wale aakhir me, "Role ended" aur "Give a role again" ke saath. Upar "4 of 10 people".
  - **Invites:** form (naam, email, role, aakhri din), aaj kitne invite bache hain, aur khule invites. Log poore ya aaj ke invites khatam hon to form ki jagah wajah. Upar saaf line ki abhi har role sirf dukaan ka record dekhta hai.
  - Form list ka taaza record padhta hai: kisi aur ne beech me badla ho to "Load the new values".
- **Who customers reach (`store/contacts.tsx`):** customer care aur grievance officer, onboarding wale hi fields (`ContactsFields`, `ValueForm`), version ke saath, turant. Home ke card se aur manzoor application ke Contacts page se link.
- **Staff ka Home (`store/staff-home.tsx`):** session me `storeRole` ho to application ka hissa nahi khulta. Role, aakhri din, "The work of this role is not in the app yet", aur dukaan ka record; contacts aur naye state ke card sirf maalik ko.
- **Manzoori ke turant baad:** app khuli ho to session ek baar dobara padha jaata hai, taaki "Staff" bina reload ke aa jaye.
- **Data notice `v1.0.2`:** naya hissa "The staff of a store" (Account Owner kya dekhta hai, staff kya dekhta hai), sign-in bina authenticator ka, invite, aur kab tak; ab 18 hisse.
- **Saajha page ka dhaancha:** `page.tsx` ka `SubPage` (Home ki link, title, parichay) onboarding, state aur contacts ke pages me.

Pehli load JS 337.2 kB (350 tak). Tests: app ke 106 (Vitest), aur E2E `fl-15-store-staff.spec.ts` (invite, bina authenticator ke judna, naye browser ka email code, role badalna aur authenticator, role hatte hi bahar, dukaan ke contacts, har page pe axe). Ye spec abhi chali nahi: hold keys ki env lines (OT-53) ke bina TEST ka gateway shuru nahi hota.

## 4. Niyam

1. Seller ki har query seller ke filter ke saath; doosre seller ka data kabhi nahi (SR-034).
2. Seller Finance bank details nahi badal sakta ([PRODUCT.md](../../PRODUCT.md) §3.2).
3. Session 7 din aage, max 30 din (D-181).

## 5. Data model aur API

App ka apna data nahi; sab maalik services ke routes se, `frontend-api-client` ke typed client ke saath (CR-27).

## 6. Security

SR-018 (allowlist), SR-024 (seller ke roles), SR-034 (seller ki deewar), SR-052 (bank), SR-075 (exports), SR-088 (seller ka data); saajhe niyam (authenticator, SR-005 ke headers).

## 7. Dependencies

- **Tika hai:** `03-frontend-kit`, `08-identity`, `09-gateway`, `11-catalog`, `06-media`; apne charan me `13-commerce` aur `14-finance`.
- **Owner ke kaam:** Seller ka Vercel project ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 8. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §2.2 `SELLER` (`AC-SELLER-1` se `AC-SELLER-6`), aur apps ke saajhe criteria.
- **Manuals:** `manuals/seller/<ROLE_NAME>.md`, us role ke pehle feature ke PR me ([manuals/README.md](../../manuals/README.md), D-440).
- **Testing:** [testing/SELLER.md](../../testing/SELLER.md), har feature ke PR me (DD-13).

## 9. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                  | Charan | Size   | Halat |
| ---- | ------------------------------------------------------------------------ | ------ | ------ | ----- |
| ST-1 | App ka dhaancha, sign-up aur sign-in, Vercel project, manual aur testing | 4      | L (4)  | Ho gaya |
| ST-2 | Onboarding: brand ka saboot, KYC, GSTIN, agreement aur seller ka block   | 4      | L (4)  | Ho gaya |
| ST-3 | Seller ka staff aur Own-Brand Manager                                    | 4      | M (2)  | Baaki |
| ST-4 | Listings, variants aur daam                                              | 5      | L (4)  | Baaki |
| ST-5 | Compliance & Quality: licence, claims ke saboot aur label                | 5      | M (2)  | Baaki |
| ST-6 | Maal bhejna aur receiving ke farak                                       | 6      | M (2)  | Baaki |
| ST-7 | Orders, bina customer ki pehchaan                                        | 8      | M (2)  | Baaki |
| ST-8 | Reviews dekhna                                                           | 11     | S (1)  | Baaki |
| ST-9 | Finance: statements, payouts, CSV aur bank                               | 12     | L (4)  | Baaki |
|      | **Kul**                                                                  |        | **25** |       |

## Change log

| Version | Date       | Badlav                                                          |
| ------- | ---------- | --------------------------------------------------------------- |
| v1.0.0  | 2026-11-22 | Module 17 ka pehla spec aur 9 subtasks (D-446); code abhi nahi. |
| v1.0.1 se v1.0.2 | 2026-12-29 | §3 niyam 1: ST-1 ka roop (D-551), aur uske code ka roop. |
| v1.0.3 se v1.0.8 | 2026-12-30 | ST-1 ka code PR #260 se merge. ST-2 ke sawal (G82) aur unka faisla (D-552): §3 niyam 2; uska code ka roop §3 ke neeche. ST-2 ho gaya: PR #262 merge (`33666567`), live nahi; 4 / 25. §3: appeal, dukaan, naya state aur Inbox (D-553), `18` ST-4 ke PR #264 me (merge).  |
| v1.0.9 se v1.0.12 | 2026-12-31 | ST-1 ho gaya: Vercel project aur release #266 pe live (OT-48); 8 / 25. §3: file judte waqt ek hi card (`documents.tsx`), live ke round me mila. §3 niyam 3: ST-3 ka roop (D-554), aur uska code ka roop §3 ke neeche. |
