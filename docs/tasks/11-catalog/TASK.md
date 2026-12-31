# TASK 11: catalog (sellers, products, daam, search aur reviews)

> **Status:** v1.0.11 (2026-12-31). Halat: implementation; ST-1 ho gaya (PR #261 merge, `342269b6`; D-552), roop §3.7 me; ST-2 ho gaya (PR #264 merge, `590fdcb8`; D-553), roop §3.8 me; dono live nahi (ab release). Home ka carousel (D-496); categories teen level ki (D-542). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `11-catalog`; charan 4 se shuru (D-446). Progress: 5 / 33 points.

## 1. Lakshya

Sirf brand owner ya uske authorised distributor bechein (D-032), har product ki sachchi aur poori jaankari ho, daam niyam se badle, search bina kisi boost ke sahi kram de, aur reviews sirf asli kharidaar likhein ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2, §6).

## 2. Scope

**Andar:** catalog service (`backend/catalog`): sellers (KYC ke refs, GSTIN, seller ka block), brands, categories, products aur variants, listing versions, daam aur itihaas, HSN ki table, ingredients aur blocklist, claims aur saboot, search ka read model aur synonyms, reviews aur moderation.

**Bahar:**

- Stock, batch aur expiry: `13-commerce` (catalog unke events se copy rakhta hai).
- Files: `06-media`; catalog me sirf `assetId`.
- Seller ka bank aur hisaab: `14-finance`.
- Screens: Seller, Admin aur Customer apps ke modules.
- Beauty Pro buyers ka kaam, Q&A, brand ka jawab aur formula ka label: R2 (D-160, D-167, D-170, D-171 ka R2 hissa).

## 3. Functional requirements

### 3.1 Sellers (charan 4)

1. Ek brand ka poore platform pe ek hi seller, brand ko pehla haq; barcode se duplicate ki jaanch; do sellers ek saath wahi brand ya barcode daalein to sirf ek safal (D-075, AC-CATALOG-1).
2. Jis state ke warehouse me maal, us state ka GSTIN zaroori, onboarding me guide aur checklist (D-036); KYC dummy, dastavez sirf `assetId` (D-026, D-193).
3. Seller ka block (naam, pata, customer care, seller ka grievance officer) ke bina seller live nahi (D-238, AC-CATALOG-8).
4. Staff ki manzoori ke baad hi seller live; jisne reject kiya wo appeal tay nahi karta (D-084, SR-038); har badlav pe `catalog.seller.statusChanged`, jisse identity seller ka grant deti hai.
5. Apna brand (Unibelle) sirf apne seller account se, koi shortcut nahi (D-031, D-271).
6. Manzoori ke baad (D-552 niyam 11, D-554 niyam 1): customer care aur grievance officer ke contact Account Owner khud badle, turant, audit ke saath (`08` ST-7 ke PR me). Business naam, pata, brand, GSTIN aur dastavez ka badlav phir Seller Ops ki jaanch se (ST-13); jawab aane tak dukaan purane record se chalti hai.
7. Seller badalna (D-075 niyam 3, D-552 niyam 5, D-554 niyam 10): brand ka maalik khud aaye, ya dukaan ka maalik badle: notice, naye insaan ka agreement aur dastavez, aur Seller Ops ki haan (ST-14).
8. Dukaan band hona (D-554 niyam 13): brand aur GSTIN khaali, record me sirf business ka naam, states aur GSTIN; pata aur contacts rok wali copy me; dastavez kisi screen pe nahi, GST certificate 72 mahine aur baaki 3 saal baad delete (D-193, D-227).

### 3.2 Catalog (charan 5)

1. Category tree, teen level tak ek ke andar ek (misaal Lips > Lipsticks > Matte Lipstick; D-542 niyam 7), jisme har category ki ek line ka parichay menu ke liye; aur har category ke variants aur attributes; ek product pe zyada se zyada 2 variant axis (D-076); shade pe naam, swatch photo aur hex (D-085, AC-CATALOG-3).
2. Skin type, concern, hair type aur active % platform ki list se (D-137); HSN ki allowed list aur rate, rate badle to alert (D-086).
3. Listing ka content seller likhe; jokhim wale fields ke har badlav ki jaanch, baaki turant live aur spot check; live version badla nahi ja sakta, manzoori version id pe (D-098, SR-041, AC-CATALOG-2).
4. Submit tabhi jab licence ka type, imported ke fields, pack ki jaankari, allowed HSN aur chhote pack ka MRP sab ho (AC-CATALOG-6, D-127, D-128).
5. Ingredients: text aur label photo, INCI ki structured list staff ki jaanch ke baad, free-from filters aur allergen ki chetavni (D-099); blocklist ka ingredient ho to submit hi nahi; blocklist sirf Senior Catalog Reviewer badle, wajah ke saath (D-132, AC-CATALOG-7).
6. Claims sirf tay list se; test wale claim (SPF jaise) saboot ki file ke bina nahi (D-100, D-224, AC-CATALOG-9).
7. **Home ka carousel (D-496):** slides ka data aur Home ka public API catalog me. Slide: video ya image (media ka asset, storefront ka maqsad), alt text, link, kram, chalu ya band, kab se kab tak (IST). Link sirf app ke andar: ek product, ya products ki list (category, brand ya search); bahar ka koi URL nahi. Jis slide ka product hata ya band ho, wo API me nahi aati. Badlav R1 me Master app se, R2 me Growth Studio ke Storefront Merchandiser se bhi; har badlav audit me.

### 3.3 Daam (charan 5)

1. Selling price seller tay karta hai, platform ke niyamon ke saath: 0 nahi, batch ke MRP se upar nahi, bada badlav dobara confirm se; har badlav itihaas ke saath ek transaction me (D-061, D-087, AC-CATALOG-4).
2. Har kate MRP ya "% off" ke saath pichhle 30 din ka sabse kam daam, pehle se gina; "% off" neeche round (D-223).
3. Pro daam bina sign-in, normal customer ya search ke jawab me kabhi nahi (SR-042, AC-CATALOG-5).
4. `catalog.price.changed` aur `catalog.taxRate.changed`, jinse commerce apni copy rakhta hai.

### 3.4 Search (charan 5)

1. `search_documents` read model, catalog aur commerce ke events se; Atlas Search ka index code me, release step se ([ARCHITECTURE.md](../../ARCHITECTURE.md) §6 niyam 1 aur 2).
2. Filters aur sort (D-138); kram: text, phir rating (misaal 5 reviews se), phir 30 din ki bikri aur stock; stock khatam sabse neeche; kisi seller ke boost ka field hi nahi (D-139, D-153, AC-CATALOG-10).
3. "Bestseller" aur "kam stock" sirf niyam se, sirf sach aankde (D-154); synonyms aur zero result ki madad (D-152); search ka text 100 characters tak (SR-007).
4. Public cache sirf category tree, brand page, product ka content aur availability pe (§6 niyam 8); search ka jawab kabhi cache nahi.

### 3.5 Reviews (charan 11)

1. Haq sirf delivered line se: ek customer, ek product, ek review; cancel, RTO aur ₹0 line pe nahi; dobara kharid pe purana edit (D-135, AC-CATALOG-11).
2. Star turant, text apne aap ki jaanch, photo queue me (D-136, D-155); nakli review ke niyam (D-156) aur koi inaam nahi (D-158); har review pe us waqt ka listing version (D-171).
3. Rating ka jod review ke transaction me, aur raat ki jaanch (§10.7 niyam 6).
4. Reports: nagnata wali report pe review turant chhupe, ghadi ke saath; chhupana sirf tay list se; appeal doosra moderator tay kare (D-146, D-251, AC-CATALOG-12).
5. Seller apne products ke reviews dekhe, reviewer ka contact kahin nahi (D-160).

### 3.6 Seller ka udhaar (charan 12)

`finance.seller.duesStage` pe seller ke block ke kadam (D-103).

### 3.7 Application, seller aur brand: code ka roop (D-552), ST-1

1. **Service** (`backend/catalog`, `@beautinique/service-catalog`): apna database (`CATALOG_MONGO_URI`, `CATALOG_RELEASE_MONGO_URI`, `CATALOG_MONGO_DB`), boot pe apna schema release, outbox aur dispatcher (audit ko `catalog.audit.recorded`), ticker aur Ops ka facade; Atlas client ka pool 3. Gateway ke bundle me aakhri (identity, logistics aur media ke baad, kyunki inhe bulati hai), split me port 8007. Backup, restore ka smoke aur 512 MB ka naap ise registry aur `render.yaml` se jaante hain.
2. **Seedhi calls:** identity ka `sellerConsents` (agreement ka abhi ka version, kya maana gaya, notice maana ya nahi), logistics ka `states` (kis state me chalu warehouse hai) aur media (upload, pushti, jodna, link, mitne ki tareekh). Koi band ho to 503; catalog kuch adhoora nahi likhti.
3. **Application (`src/applications.ts`):** ek account ki ek (`accountId` unique), notice maanne ke baad hi shuru. Halatein `draft`, `submitted`, `approved`, `rejected`. Har hissa (`business`, `brand`, `gst`, `contacts`) apne `version` ke saath: purane form ka Save 409 `CONFLICT`; wahi value dobara (jawab kho gaya ho) kuch nahi badalta, siwaye us hisse ke jise reject ne naam se bataya (tab "sahi hai" ka matlab nishaan hatna). Poori application ka apna `version` bhi: "Send" aur faisla usi pe, jo padha gaya.
4. **Checklist (`sectionStates`):** har hissa `toDo`, `done` ya `fix`. Business: form aur PAN ki copy; Brand: form aur kam se kam ek saboot; GST: har chune state ka GSTIN aur certificate; Contacts: form; Agreement: abhi ka version maana hua. Naya version aaye to agreement phir `toDo`.
5. **Form ki jaanch (`src/checks.ts`):** state logistics ki list se; GSTIN sirf chalu warehouse wale state ka, us state ke GST code se shuru (LGD aur GST code teen states me alag: `src/gst-states.ts`). `GSTIN_CHECK = 'dummy'` (`src/settings.ts`, sirf release se badalta hai): saajhe `dummyGstinSchema` se, aur MSME aur EPR number bhi sirf `DUMMY` se shuru (CL-024). "Related party" na ho to platform ka hissa 0.
6. **Dastavez (`src/documents.ts`):** media ke teen private maqsad (contracts ke `catalogMediaPurposes`); catalog me sirf `assetId` (SR-062). Raasta: `upload` (signed `PUT`), browser file seedha bhejta hai, phir `add`: media jaanch chuka ho to file judti hai, warna jawab `added: false` aur app dobara poochhta hai. PAN aur har state ke certificate pe nayi file purani ki jagah; brand ke saboot 3 tak. Hatayi, badli ya kaam na aayi file turant media ko mitane ke liye; media us waqt na le to roz ka job leta hai. Signed par kabhi na judi file ka record 2 din baad jaata hai.
7. **Bhejna aur wapas lena:** "Send" pe sab dobara jaancha jaata hai: notice, agreement ka abhi ka version, har hissa `done`, kam se kam ek chune state me chalu warehouse, brand aur GSTIN ka kisi aur ke paas na hona. Kahin warehouse hi na ho to 409 `CATALOG_NO_WAREHOUSE`. Dobara bheja (jawab kho gaya ho) to wahi halat. "Take it back" se phir `draft`.
8. **Faisla (`src/sellers.ts`):** permission `catalog.seller.decide` (`national`), Seller Ops ke dono role ko (§3.8), Master ko nahi. Approve ek transaction me `sellers` aur `brands` banata hai; brand ka naam (`src/brand-name.ts`: case, space, nishaan aur ™, ®, © hata ke) aur GSTIN unique index se, to ek saath do approve me ek hi jeet-ta hai (AC-CATALOG-1). Brand owner ki application tab bhi jaati hai jab distributor uska seller ho; approve pe reviewer ko `CATALOG_BRAND_WITH_DISTRIBUTOR`. Apni application koi khud tay nahi karta, apne doosre account se bhi nahi (`personId`, SR-038). Reject: galat hisse, har ek ki tay wajah aur note. Wahi faisla dobara aaye to wahi jawab.
9. **Event aur audit:** bhejne, wapas lene aur faisle pe `catalog.seller.statusChanged` (application aur account ki id, halat, seller ki id), aur audit me `sent`, `takenBack`, `approved`, `rejected` (naam ya number nahi). Event identity (Account Owner ka role) aur notify (seller ki khabar) lete hain (§3.8 niyam 8).
10. **Kab tak (`src/retention.ts`):** roz ka job `catalog.applications.daily`, 02:45 IST (media ke 03:00 wale se pehle). Bina chhua draft `catalog.application.draftDays` (90, 7 se 365) baad files ke saath delete. Jis application pe faisla aa chuka tha, uski details usi samay ke baad saaf aur sirf faisla rehta hai. Reject hui ki files `catalog.application.rejectedDocumentDays` (30, 7 se 180) baad; dobara bhejne pe ginti ruk jaati hai. Dono settings Master ki Settings me, tab "Catalog".
11. **Tests:** unit: brand ka naam, GST ke state codes, collections, config, settings; memory wale MongoDB pe: applications, dastavez, faisle (ek saath do approve bhi), retention, har query index se, aur service gateway ki tarah khuli hui.

### 3.8 Seller Ops ki queue, appeal, seller ka record aur naya state: code ka roop (D-553), ST-2

1. **Haq (contracts `catalog-access.ts`):** `catalog.seller.read` (list aur form; Master bhi), `catalog.document.open`, `catalog.seller.decide` (Executive aur Lead), `catalog.appeal.answer` (sirf Lead), sab `national`; `catalog.store.read` aur `catalog.store_state.add` (`seller`, Account Owner). Kaun sa role kya rakhta hai: [08-identity](../08-identity/TASK.md) §3.22.
2. **List (`src/review.ts`):** chaar queues (`toCheck` aur `appeals` sabse purani pehle, `sentBack` aur `approved` nayi pehle), cursor wale pages. Draft aur wapas li hui kabhi nahi (404). `counts` me teen ginti. "Late" `catalog.application.lateDays` (3, 1 se 30, Master ki Settings). Nishaan (`marks`): wahi brand ya GSTIN kisi aur application me ya kisi seller ke paas, brand ka distributor pehle se, aur "Related party" platform ke hisse ke saath; ek page ke saare nishaan ek hi baar me poochhe jaate hain.
3. **Dastavez kholna:** 5 minute ka link, pehle link banta hai, phir audit `catalog.document.opened` (application ya seller, dastavez ka kism), phir jawab: audit na likha jaaye to link bhi nahi.
4. **Faisla kaun nahi de sakta (`src/answerers.ts`):** apni application pe koi nahi; jis insaan ke kisi bhi account se application kabhi bheji gayi (`firstSentAt`), wo kisi seller ka faisla nahi (niyam 11); apne hi reject ki appeal nahi, doosre account se bhi nahi (`byPerson`). Teeno 403, wajah ke saath, aur audit me. Application padhte waqt `stop` pehle hi bata deta hai, isliye app button nahi dikhati.
5. **Appeal:** `appealSend` (10 se 500 akshar, link mana) sirf tab jab reject ke baad kuch badla na ho aur files hon; ek reject pe ek. Appeal ke saath form ke saare Save 409 `CATALOG_APPEAL_SENT`. Files ke mitne aur untouched wali ginti ruki rehti hai (`src/retention.ts`), aur jawab ke baad 30 din phir se. "Approve" wahi raasta hai jo seedhi manzoori ka; "Keep the answer" note ke saath.
6. **Seller ka record (`src/store.ts`):** `GET /store`: business, brands, manzoori ka din aur states. Seller hamesha us grant ka jisne call ko andar aane diya (SR-034): koi id bheji hi nahi jaati.
7. **Naya state (`src/store.ts`, `src/state-answers.ts`, `src/new-states.ts`):** collection `store_states`, ek seller aur state ka ek record: `toDo`, `submitted`, `rejected`, `approved`. Sirf chalu warehouse wala state jo seller ke paas nahi. Certificate usi `seller_documents` me, wahi media ka raasta. Approve pe GSTIN seller ke record me judta hai (unique index, isliye ek saath do me ek). Roz 09:00 IST ka job `catalog.storeStates.daily`: naye state ki khabar har seller ko ek hi baar (`statesTold`), aur jis adhoore state ko draft jitne din kisi ne nahi chhua wo file ke saath delete.
8. **Events:** `catalog.seller.statusChanged` me ab galat hisse aur `byAppeal` bhi; naye `catalog.appeal.kept`, `catalog.storeState.answered` aur `catalog.storeState.opened`. Identity pehla leti hai (Account Owner), notify chaaron ([07-notify](../07-notify/TASK.md) §3.8).
9. **Tests:** `decisions.int.test.ts`, `review.int.test.ts`, `appeals.int.test.ts`, `store.int.test.ts` jaisi asli MongoDB wali files, har query index se (`query-time.int.test.ts`), aur `scope-matrix.int.test.ts` me chhote scope wale naye routes (RT-35).

### 3.9 Dukaan ka staff, contacts aur dukaan band hona: code ka roop (D-554), `08` ST-7 ke PR me

1. **Dukaan ka record:** `GET /store` ab dukaan ke har role ko (`catalog.store.read`, scope `seller`). Dukaan us grant ki, jisne call ko andar aane diya.
2. **Contacts (`src/store.ts`):** `GET` aur `PUT /store/contacts`, permission `catalog.store_contacts.change`, sirf Account Owner. Body me `version` (seller ke record ka) aur poora hissa; purana version 409. Wahi cheez dobara save karna kuch nahi badalta. Audit `catalog.storeContacts.changed` me sirf kaunsa hissa badla, koi naam, email ya number nahi. Taaza code nahi maanga jaata.
3. **Seller se jude log (D-553 niyam 11):** dukaan ka staff bhi (abhi ka ya pichhle 30 din ka) kisi seller ka faisla nahi de sakta: identity ke facade `isStoreStaff` se, `src/answerers.ts` me.
4. **Dukaan band hona (`src/closed.ts`):** catalog `identity.account.erased` leti hai (inbox).
   - Manzoor na hui application aur uski files hat-ti hain, jaanch me ho ya appeal chalu ho tab bhi.
   - Manzoor dukaan: brand aur GSTIN usi waqt khaali; seller, brand, states, application aur dastavez ke records ki rok wali copy, phir delete.
   - `closed_sellers` me sirf business ka naam, GSTIN aur states, manzoori aur band hone ka din, aur files ke pointers. Account ki id, pata aur contacts nahi.
   - Files dukaan band hone ke din se: GST certificate 72 mahine, PAN card aur brand ka saboot 3 saal. Sirf Seller Ops ki maani files; jaanch ke raaste wale naye state ki file turant delete.
   - Media ko tareekh raat ka wahi job batata hai jo applications ki safai karta hai (`catalog.applications.daily`, 02:45 IST), phir catalog us file ko bhool jaata hai.
   - Audit `catalog.store.closed`, karne wala system.
5. **Tests:** `closed.int.test.ts`, `store-people.int.test.ts`, `scope-matrix.int.test.ts` aur `query-time.int.test.ts`.

## 4. Niyam

1. Business ki cheez (product, variant, seller) kabhi delete nahi, `archived` ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.3 niyam 2).
2. Staff khud listing ka field nahi badalta (D-098).
3. Unibelle ka staff platform ki jaanch ka koi kaam nahi karta (§11 niyam 6.6).

## 5. Data model

| Collection                  | Kaam                                            | Retention class | Samay                |
| --------------------------- | ----------------------------------------------- | --------------- | -------------------- |
| `applications`              | Seller ki application: hisse, halat, faisla (§3.7) | `account`    | §3.7 niyam 10        |
| `seller_documents`          | Application ke dastavez, sirf media ke `assetId` | `account`      | File ke saath        |
| `sellers`                   | Manzoor seller: business, contacts (block), GSTIN (unique), agreement ka version | `book` | D-193, D-227 |
| `store_states`              | Manzoor seller ka ek aur state: GSTIN, halat, faisla (§3.8) | `account` | §3.8 niyam 7 |
| `closed_sellers`            | Band dukaan: business ka naam, GSTIN, states aur files ke pointers (§3.9) | `book` | Hamesha; files apne samay pe delete |
| `brands`                    | Brand (naam ki key unique), uska seller aur rishta | `ref`        | Hamesha (`archived`) |
| `categories`                | Tree, attributes, variant ki seema, HSN ki list | `ref`           | Hamesha              |
| `products`, `variants`      | Product, variants, barcode (unique)             | `ref`           | Hamesha (`archived`) |
| `listing_versions`          | Har version, manzoori ki halat (purane gzip)    | `book`          | Hamesha              |
| `prices`, `price_history`   | Abhi ka daam aur har badlav                     | `book`          | Hamesha              |
| `hsn_rates`                 | HSN aur GST rate                                | `ref`           | Hamesha              |
| `home_slides`               | Home carousel ki slides, link aur samay         | `ref`           | Hamesha (`archived`) |
| `ingredients`, `blocklist`  | Ingredient master aur blocklist, wajah ke saath | `ref`           | Hamesha              |
| `search_documents`          | Search ka read model                            | `ref`           | Events se dobara     |
| `synonyms`                  | Search ke synonyms                              | `ref`           | Hamesha              |
| `reviews`, `review_reports` | Reviews, photos ke refs, reports aur faisle     | `case`          | D-305 ke hisaab      |

ST-1 aur ST-2 me upar ki pehli paanch bani hain (`src/records.ts`), baaki apne subtask me. Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2) aur event ki copies (`copy_<cheez>`). Fields aur indexes code ke saath is file me judte hain.

## 6. API

**ST-1 ke routes** (contracts `src/services/catalog.ts`, sab `/api/v1/catalog` ke neeche). Seller app, permission `catalog.application.manage` (`self`, har seller account ko):

- `GET /application` (apni application, checklist aur notice), `GET /application/options` (states aur GSTIN ki jaanch), `POST /application` (shuru).
- `PUT /application/business`, `/brand`, `/gst`, `/contacts`: ek hissa save.
- `POST /application/documents` (signed upload), `PUT /application/documents/:documentId` (jodna), `DELETE` (hatana), `POST .../link` (5 minute ka link).
- `POST /application/send` aur `/application/take-back`.

Faisla, permission `catalog.seller.decide`: `POST /applications/:applicationId/approve` aur `/reject`.

**ST-2 ke routes** (D-553, §3.8):

- Seller app, apni application pe: `POST /application/appeal` aur `/application/appeal/take-back`.
- Seller app, apne seller pe: `GET /store`; `GET` aur `PUT /store/contacts` (D-554, §3.9); `POST /store/states/:stateCode/document`, `PUT .../document/:documentId`, `POST .../send` aur `.../take-back`.
- Admin aur Master, padhna: `GET /applications` (queue), `/applications/counts`, `/applications/:applicationId` aur `GET /store-states`.
- Admin, Seller Ops: `POST /applications/:applicationId/documents/:documentId/link`, `POST /applications/:applicationId/appeal/approve` aur `/appeal/keep` (Lead), `POST /store-states/:requestId/document/link`, `/approve` aur `/reject`.

**Aage ke routes** contracts me ([tasks/README.md](../README.md)): categories, listings aur versions, daam, ingredients, search (public), product page (public cache), Home ka carousel (public) aur uski slides (Master), reviews aur reports. Bhejta hai: `catalog.seller.statusChanged`, `catalog.listing.published`, `catalog.price.changed`, `catalog.taxRate.changed`, `catalog.review.published`, `.hidden`. Leta hai: `commerce.stock.changed`, `commerce.nextBatch.changed`, `commerce.orderLine.delivered`, `commerce.sales.rolledUp`, `finance.seller.duesStage` ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2).

## 7. Security

SR-034 (seller ki deewar: application aur dastavez hamesha maangne wale account ke), SR-038 (apni application pe khud faisla nahi; reject aur appeal alag; jisne khud application bheji wo kisi seller ka faisla nahi, D-553 niyam 11), SR-061 aur SR-062 (dastavez private, sirf `assetId`), SR-065 (log me sirf ginti), SR-040 (user ka content sirf text), SR-041 (listing version), SR-042 (Pro daam), SR-059 aur SR-060 (reviews aur moderation), SR-069 (search ka input). Doosre seller ki application aur dastavez har route pe band: `scope-matrix.int.test.ts` (RT-35).

## 8. Dependencies

- **Tika hai:** `02-platform`, `06-media`, `08-identity`; charan 5 se `13-commerce` ke events (stock aur bikri).
- **Is pe tike:** `13-commerce` (daam ki copy), `16-app-customer`, `17-app-seller`, `18-app-admin`.
- **Owner ke kaam:** `.env.example`, Atlas cluster, env keys aur backup ka user ([OWNER_TASKS.md](../../OWNER_TASKS.md) OT-49); Search index charan 5 me.

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.6 `CATALOG` (`AC-CATALOG-1` se `AC-CATALOG-12`).
- **Manuals aur testing:** jis app me screen judti hai, uske manual aur testing file usi app ke module me (D-440).

## 10. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #     | Subtask                                                                        | Charan | Size   | Halat |
| ----- | ------------------------------------------------------------------------------ | ------ | ------ | ----- |
| ST-1  | Service ka dhaancha aur sellers: ek brand ek seller, GSTIN, block, manzoori    | 4      | L (4)  | Ho gaya |
| ST-2  | Seller ki appeal aur Unibelle ke niyam                                         | 4      | S (1)  | Ho gaya |
| ST-3  | Categories, attributes, variants, shades, HSN aur skin ke fields               | 5      | M (2)  | Baaki |
| ST-4  | Products aur listing versions, jokhim wale fields ki jaanch, submit ki sharten | 5      | L (4)  | Baaki |
| ST-5  | Ingredients, INCI list, blocklist, claims aur saboot                           | 5      | M (2)  | Baaki |
| ST-6  | Daam, itihaas, 30 din ka sabse kam daam aur Pro daam ka pehra                  | 5      | M (2)  | Baaki |
| ST-7  | Search: read model, index, filters, kram, synonyms aur zero result             | 5      | L (4)  | Baaki |
| ST-8  | Public cache wale routes                                                       | 5      | S (1)  | Baaki |
| ST-9  | Reviews: haq, likhna, photo, listing version aur rating ka jod                 | 11     | L (4)  | Baaki |
| ST-10 | Moderation, reports aur seller ka reviews dekhna                               | 11     | M (2)  | Baaki |
| ST-11 | Seller ke udhaar pe block ke kadam                                             | 12     | S (1)  | Baaki |
| ST-12 | Home carousel ki slides: data, Home ka API, link ki jaanch (D-496)             | 5      | M (2)  | Baaki |
| ST-13 | Manzoori ke baad business, brand, GSTIN aur dastavez ka badlav, phir jaanch se | 4      | M (2)  | Baaki |
| ST-14 | Seller badalna: brand ka maalik ya dukaan ka maalik, Seller Ops ki haan se     | 6      | M (2)  | Baaki |
|       | **Kul**                                                                        |        | **33** |       |

## Change log

| Version | Date       | Badlav                                                                                                          |
| ------- | ---------- | --------------------------------------------------------------------------------------------------------------- |
| v1.0.0  | 2026-11-22 | Module 11 ka pehla spec aur 11 subtasks (D-446); code abhi nahi.                                                |
| v1.0.1  | 2026-12-10 | Home ka carousel (D-496): §3.2 niyam 7, §5 me `home_slides`, §6 me routes, naya ST-12 (charan 5, M); 29 points. |
| v1.0.2  | 2026-12-23 | §3.2 niyam 1: categories teen level ki, ek line ke parichay ke saath, Customer ke menu ke liye (D-542).         |
| v1.0.3 se v1.0.9 | 2026-12-30 | ST-1 ke design ke sawal (G82) aur unka faisla (D-552). ST-1 ka code: naya §3.7; §5 me `applications` aur `seller_documents`; §6 me 15 routes. ST-1 ho gaya: PR #261 merge. §3.7: purane form ka code `CONFLICT`. `documentAdd` ki rate class `write` (`17` ST-2 ke PR me). §7: scope ka matrix (RT-35). ST-2 ka roop aur code: naya §3.8 (D-553), §5 me `store_states`, §6 me naye routes. §3.7 ke niyam 8 aur 9: haq kiske paas, aur event kaun leta hai. ST-2 ho gaya: PR #264 merge (`590fdcb8`), live nahi; 5 / 29. |
| v1.0.10 se v1.0.11 | 2026-12-31 | §3.1 niyam 6 se 8 (D-554): manzoori ke baad ke badlav, seller badalna aur dukaan band hona; code ka roop naye §3.9 me. Naye ST-13 (charan 4) aur ST-14 (charan 6), dono M; 33 points. |
