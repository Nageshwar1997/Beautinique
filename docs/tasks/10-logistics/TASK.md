# TASK 10: logistics (location, area, hub aur delivery)

> **Status:** v1.0.35 (2026-12-27). Halat: implementation; ST-1 ho gaya (D-528); ST-3 ho gaya (D-529): PR #220 merge, release PR #221 (`d6ff828`) live, aur uska D-537 wala jod PR #231 (`0a9a03e7`) aur release PR #232 merge (`967e167d`) me; ST-4 ho gaya (D-538): PR #233 merge (`fa4eb648`), release PR #237 (`d83c7d08`) live; ST-2 ho gaya (D-531, D-534), `18` ST-2 ke saath: PR #226 merge (`78e94b0`), release PR #227 (`64ed2d0`) live. Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `10-logistics`; charan 2 se shuru (D-446). ST-5 ho gaya (D-541), `19` ST-3 aur ST-4 aur `07` ST-5 ke saath: PR #240 merge (`57a5db31`), release PR #241 merge (`b8e856b2`), live jaanch release #247 pe Pass (owner). Progress: 14 / 29 points.

## 1. Lakshya

Poore India ka location master, pincode se theek ek hub, area ke switches aur live, aur apne warehouse se apne partners tak delivery: trips, assignment, code ya photo ke saath delivery, fail aur RTO, aur return pickup (D-014, D-015, D-016, D-022).

## 2. Scope

**Andar:** logistics service (`backend/logistics`): location master, pincode → hub, hubs aur warehouses ki jagah, area ke switches aur live, area settings, waitlist, trips, partners, assignment, delivery attempts, delivery codes, saboot ke refs, RTO, return pickups, carrier port ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2).

**Bahar:**

- Stock, receiving, pick aur pack: `13-commerce`.
- Delivery pe UPI ka QR aur payment: `12-payments` (logistics facade se bulata hai).
- Photos ki file: `06-media`; logistics me sirf `assetId`.
- Screens: Super Admin, Admin, Master, Logistics Ops, Delivery aur Customer apps ke modules.
- Partner ki kamaai aur payout: R2 (D-104); R1 me sirf kaam ka record.

## 3. Functional requirements

### 3.1 Location master (charan 2)

1. Poore India ka ek saath: states, districts, sub-districts aur pincode → sub-district ki mapping; villages aur municipal bodies ki LGD files sirf laptop pe mapping nikaalne ke kaam aati hain, DB me kabhi nahi (D-022 ka jod).
2. Import Master app se (`20-app-master`): pehle dry run aur schema ki jaanch, galat file ka koi asar nahi, ek pincode ek record, audit me ginti (AC-MASTER-4, SR-043).
3. Shak wale pincodes (jaise shehri pincode jinka sub-district sirf municipal body ke level pe milta hai, [RISKS.md](../../RISKS.md) §2) ki jaanch sirf live hone wale district me; primary sub-district Admin badalta hai (D-016 niyam 1, D-022).
4. **Import ka roop (D-528):** laptop ka `npm run location:prepare -- <LGD ka folder>` LGD ki chhaon files se ek JSON file banata hai (git ke bahar); Master use 100 KB se chhote hisson me logistics ke import routes pe bhejta hai (hisse 24 ghante); dry run ka nateeja (ginti aur pehli 50 galtiyan, ek galti pe apply band), phir dobara authenticator code ke saath background job me apply (halat `checking`, `ready`, `applying`, `applied`, `failed`). Dobara import me LGD ke code se milaan: naam ka itihaas; Admin ka primary tab tak bachta hai jab tak file me wo sub-district usi state me hai (warna data ka primary aur "Needs a look"); data ke peeche chalne wala primary import se badle to bhi us state me "Needs a look" wapas; file me na mila record `retired`. Istemal me jo jagah file me nahi ya kahin aur hai, dry run uska naam pehle hi batata hai (§3.3 niyam 10). Primary sub-district sabse zyada gaon wala (shehar me municipal body ki coverage se, barabar pe chhota LGD code); kai sub-districts wale pincode pe "jaanch baaki" ka nishaan.
5. **LGD me jo pincodes nahi (D-540):** India Post ki list se, sirf apne state ke saath aur bina mapping; Admin unhe "No mapping" me map karta hai. List folder ki zaroori saatvin file (`7-post-pincodes.csv`), kyunki file me na mila pincode import me `retired` ho jaata hai. List me state `NA` ho to state sabse paas ke pincodes ka (D-540 niyam 3).

**Code ka roop (ST-1, D-528):**

- **Contracts** (`services/logistics.ts`): file ka roop `locationFileSchema` (`format` 1, `source` `lgd`, `downloadedOn`, states, districts, sub-districts aur pincodes; pincode ke states, sub-districts gaon ki ginti ke saath, aur primary), `splitLocationFile` (har hissa 90,000 bytes tak, 200 hisse tak) aur `locationDigest` (hisson ka SHA-256). Import ki halat `uploading`, `checking`, `ready`, `rejected`, `applying`, `applied`, `failed` aur `cancelled`; dry run har kind ke New, Changed, Same aur "Not in the file" ke saath, pehli 50 galtiyan, aur `primaryDiffers`, `unmapped`, `review`, `twoStates`. Permissions `logistics.location.read`, `logistics.location.import` aur `logistics.location.apply` (sirf apply pe taaza code), teeno Master ke grant me; audit ka kaam `location.imported`, audit ke producers me logistics. 7 routes, sirf Master ke: `GET /api/v1/logistics/location`, `GET` aur `POST /api/v1/logistics/location-imports`, `GET .../:importId`, `PUT .../:importId/parts/:part`, `POST .../:importId/check` aur `POST .../:importId/apply`. Errors: `LOGISTICS_IMPORT_CLOSED`, `LOGISTICS_PART_CHANGED`, `LOGISTICS_PARTS_MISSING`, `LOGISTICS_DIGEST_MISMATCH`, `LOGISTICS_NOT_READY`, `LOGISTICS_DRY_RUN_EXPIRED`, `LOGISTICS_IMPORT_RUNNING` (sab 409) aur `LOGISTICS_PART_OUT_OF_RANGE` (422). Ek pincode me 100 tak sub-districts (LGD me ek pincode ke 60).
- **Service** (`backend/logistics`, `@beautinique/service-logistics`): apna database (`LOGISTICS_MONGO_URI`, `LOGISTICS_RELEASE_MONGO_URI`, `LOGISTICS_MONGO_DB`), boot pe apna schema release, outbox aur dispatcher (audit ko `logistics.audit.recorded`), ticker aur Ops ka facade; gateway ke bundle me aakhri, split me port 8006. `create` (apply chal raha ho to 409; naya import bacha khula import band karta hai), hissa (wahi hissa dobara theek, alag rows pe 409), `check` (sab hisse aur digest, phir halka job dry run banata hai), `apply` (`ready` ya `failed`, wahi digest, dry run 24 ghante ke andar; bhaari job). Apply ka job pehle hisson ki ginti aur digest dobara jaanchta hai; sirf naye aur badle records likhta hai, 500 ke batch me aur 90 rows a second, pragati ke saath; naya naam aane pe purana `formerNames` me; pincode pe Admin ka primary bachta hai (file me us state me ho to) aur `review` tab dobara banta hai jab sub-districts badlen ya Admin ka primary hate; file me na mile records aakhir me `retired`; phir ek transaction me `applied`, areas, kanooni checklist aur waitlist ka milaan (§3.3 niyam 10, §3.5 niyam 1) aur audit ka event (pehle aur baad ki ginti, LGD ki tareekh aur digest; beech me ruka apply dobara chale to "pehle" ki ginti pehli koshish se pehle wali). Hisse 25 ghante me TTL se mit-te hain.
- **Laptop:** `npm run location:prepare -- <LGD ka folder YYYY-MM-DD> [--out <file>]` (`backend/logistics/bin/location-prepare.ts`): LGD ki chhaon HTML reports stream me padhta hai (`lgd.ts`), `prepare.ts` se file banata hai, schema, khaali master pe dry run aur hisson ki ginti jaanch ke likhta hai (default `<folder>/location-master-<date>.json`), aur ginti en-IN me dikhata hai. 2026-11-22 ke data pe: 36 states, 790 districts, 7,112 sub-districts, 17,869 pincodes (17,197 gaon wale, 672 sirf municipal body wale), 151 bina mapping, 9,713 "Needs a look", 29 do states me; file 2.59 MB, 32 hisse, 12 se 13 second. India Post ki list (`post.ts`: CSV ka stream, columns naam se; D-540) ke saath wahi data: 19,410 pincodes (1,541 sirf us list ke), 1,692 bina mapping, 30 do states me; file 2.70 MB, 33 hisse, 21 second. 2026-12-23 ka download: 19,616 pincodes (1,773 sirf us list ke, 97 ka state paas ke pincodes se), 1,924 bina mapping, 9,703 "Needs a look", 31 do states me; 2.71 MB, 33 hisse, 22 second.
- **App:** Master ka "Locations" page ([20-app-master](../20-app-master/TASK.md) ST-6).
- **Tests:** contracts (`services-logistics.test.ts`), logistics ke unit (`dry-run`, `apply-plan`, `lgd`, `post`, `prepare` CLI ke saath) aur Mongo pe `imports.int.test.ts`, `follow-master.int.test.ts` (jagah badalne wala import: switches, hubs, warehouses, checklist, waitlist, events aur dry run) aur `routes.int.test.ts` (poora flow, bina taaze code 403, bina actor 401, 404, galat hissa 400); gateway ka `events.test.ts` (logistics port 8006 pe, aakhri), identity ke grants, `memory-measure` aur production env ke tests; FL-3 ke E2E me Master ki Locations.

### 3.2 Pincode → hub (D-016)

1. Har pincode theek ek hub se, primary sub-district ke hub se, D-016 ke niyamon ke saath.
2. Do states wale pincode pe customer state chune, aur wo state live ho tabhi order (AC-LOGISTICS-1).
3. Bina mapping wale pincodes ki list Admin ke liye.
4. **Roop (D-531):** pincode ke har state ka apna primary sub-district (us state ke sub-districts me sabse zyada gaon wala); hub chune hue state ke primary ke hub se; jis state me pincode ka koi sub-district nahi, wahan wo us state ke liye bina mapping.
5. **Primary badalne ka haq (D-531):** Admin un pincodes ka jinke data me uska sub-district hai, naya primary usi state ke data wale sub-districts me se; bina mapping wale pincodes us state ke har Admin ki list me, Admin apne sub-district pe map kare; data se bahar ka sub-district Super Admin apne district me aur Master usi state me. Har badlav pe wajah, audit me purani aur nayi value (AC-ADMIN-5), aur dobara code (D-185); "Looks right" bina code, sirf audit. Badlav ya "Looks right" pe "Needs a look" hat-ta hai.
6. **Public pincode jaanch (D-531, FL-6):** har state ke liye primary ki jagah "Sub-District, District, State" aur "available" (us state ka primary live); master me na mila ya `retired` pincode ka alag jawab; bina mapping "unavailable"; hub ki koi jaankari nahi; gateway ki public IP seema. Screen `16` ST-2 me; vaada ST-4 aur waitlist ST-5 me judte hain.
7. **"Needs a look" ki shart (D-531):** sub-district ka switch ON tabhi jab uske data wale saare pincodes se "Needs a look" hat chuka ho (kami jaise "12 pincodes need a look"); live ke baad naya import nishaan lagaye to sirf chetavni.

8. **Chalu pincode aur data se bahar (D-534):** abhi ka primary live ho to use sirf us sub-district ka Admin, us district ka Super Admin aur Master badlein; data se bahar ka primary alag permission se.
9. **"Look again" (D-536):** jaanche hue pincode pe "Needs a look" wapas, us state me; haq "Looks right" wala, bina code, audit ke saath. Sirf jahan data me us state ke ek se zyada sub-district hon.

**Code ka roop (ST-2, D-531, D-534):**

- **Contracts** (`services/logistics.ts`): 8 routes. Staff ke (Admin, Super Admin, Master): `GET .../areas/mine` (mere sub-districts; poore state ya desh ka haq ho to `wide`), `GET .../areas/sub-districts/:code/pincodes` aur `.../unmapped-pincodes`, `POST .../pincodes/:pincode/look` aur `.../look-again` (dono bina code), `PUT .../primary` (code, sub-district scope) aur `PUT .../primary-outside` (code, district scope). Public: `GET .../pincodes/:pincode` (sirf Customer app). Permissions `logistics.pincode.look`, `logistics.pincode.primary` aur `logistics.pincode.override`. Audit ke kaam `pincode.primaryChanged`, `pincode.lookedRight` aur `pincode.lookAgain`. Kami me `pincodesToLook`, sub-district ke jawab me uski ginti. Errors `LOGISTICS_PINCODE_STATE`, `LOGISTICS_PRIMARY_OUTSIDE_DATA`, `LOGISTICS_PRIMARY_LIVE_ELSEWHERE` aur `LOGISTICS_PINCODE_ONE_PLACE`.
- **Service:** `pincodes.ts` (list, bina mapping, look, primary, public jaanch), `pincode-reads.ts` (filters) aur `state-primaries.ts` (har state ka primary, pure). Teen rok: naya primary usi state ka ho, data me ho (ya `override` ka haq), aur abhi ka primary doosri jagah live ho to 409. Har badlav ek transaction me audit ke saath. Sub-district ka switch `pincodesToLook` 0 hone pe hi ON.
- **Import ke saath:** apply har pincode ko `updatedAt` ke pehre se likhta hai. Beech me Admin ne wahi pincode badla ho to plan dobara banta hai (5 baar tak), isliye Admin ka primary import se kabhi nahi mit-ta.
- **Migration `2026-12-pincode-states`:** do states wale purane records me `others` jodta hai; service ke start ke baad background me, rukne pe agle start pe wahin se. Tab tak purana roop bhi padha jaata hai. Purane roop ka padhna agli kisi release me hat-ta hai. Lease kisi doosre process ke paas ho (deploy ka purana, ya jo maara gaya) ya migration beech me ruke to log me warning, aur 60 second baad dobara, jab tak poori na ho; service ka start iska intezaar nahi karta aur stop use turant khatam karta hai.
- **Baad me:** pincode ke primary badalne ka event commerce ki copy ke liye charan 7 me; hub ka archive route hai, uski screen abhi nahi.
- **App:** Admin app ka sub-district page ([18-app-admin](../18-app-admin/TASK.md) ST-2).
- **Tests:** contracts; unit `state-primaries`, `apply-plan` aur `dry-run`; Mongo pe `pincodes.int.test.ts` (migration, query plans, list, haq, do states, chalu pincode, public jaanch), aur `areas`, `imports` aur `routes` ke int tests me jod.

### 3.3 Hubs, warehouses, switches aur live (D-015, D-022)

1. Seedhi India > State > District > Sub-District; district me ek main warehouse, har sub-district me theek ek hub (alag record).
2. Switch ka haq: Master state, Super Admin district, Admin sub-district aur hub; upar wala role neeche ka switch chala sakta hai, audit ke saath.
3. Live = apna switch ON + upar ke saare switch ON; live kahin save nahi hota. Sharten switch ON karte waqt, sirf neeche ki halat pe (D-529): sub-district = hub bana aur hub ki staff list poori (D-123); district = main warehouse bana, uski staff list poori aur kam se kam ek sub-district ON; state = kam se kam ek district ON. Admin ka ek hi switch, "sub-district aur uska hub".
4. Staff ki list data me, sab hubs ke liye ek; kam ho jaaye to chetavni, hub chalta rahe, faisla Admin ka (D-022). Ginti abhi hub aur warehouse ke staff roster se (har seat pe ek account ka email; hub ka Admin, warehouse ka Super Admin bhare); jis role ke asli grants aayein, us role ki ginti unse (D-529).
5. Naya sub-district ya district kholna sirf setting se, bina code aur deploy (D-037).
6. Har badlav pe `logistics.area.changed`, taaki commerce ki copy se order ke waqt serviceability jaanchi jaaye (§2.4 niyam 3).
7. **Area band karne ka kram (D-300, D-541 niyam 5 aur 6):** "Turn off" se area turant "Closing": naye order band, `logistics.area.changed` usi waqt, khula kaam chalta rehta hai. Kam se kam 30 minute baad, aur jab koi order ya return khula na ho, system use "Off" karta hai; khula ho to har 15 minute me dobara dekhta hai. "Off" hone se pehle "Keep it open" (wajah aur code): area pehle jaisa chalu, sharten dobara nahi poochhi jaati. Teeno levels pe; state apne aap "Off" tabhi jab uska aakhri district sach me "Off" ho. Parcel banate waqt band area ka order ruke, cancel aur refund (charan 9). **Khule kaam ki ginti** logistics me ek hi jagah; har naya kaam apna source usi PR me jode jisme uska pehla record bane: orders charan 8, parcels charan 9, return pickups charan 10.
8. Hub aur warehouse ke records charan 2 me hub Admin app se aur warehouse Super Admin app se; charan 6 me Logistics Head bhi, wahi routes se. Record me naam, address (lines aur pincode), contact phone aur `archived` (D-529).
9. **Pincode ki jagah (D-537):** hub ya warehouse ka pincode location master me sirf doosre state ka ho to save nahi (422 `LOGISTICS_SITE_PINCODE_STATE`, field pe galti). State sahi par district (hub ke liye sub-district) alag ho, ya pincode master me na mile ya `retired` ho, to form me chetavni aur save chalta hai.
10. **Import me jagah badle:** naye LGD me koi sub-district doosre district me, ya district doosre state me ho, to import ke aakhri transaction me uska switch, hub, warehouse aur kanooni checklist ke items bhi nayi jagah ke neeche aate hain; pehle ke import se chhoota hua bhi isi me theek hota hai. Import koi switch ON ya OFF nahi karta: ON sub-district naye district aur state ke ON hone tak live nahi. Jis state se ya jis state me koi ON switch gaya, us har state ka ek `logistics.area.changed`. Istemal me jagah (khula hub ya warehouse, ya ON ya "Closing" switch) file me na ho ya kahin aur ho to dry run me uska naam, abhi kahan hai aur kahan jaayegi (pehli 50, kul ginti ke saath); ye chetavni hai, apply nahi rukta.
11. **Khula form purana pad jaaye:** hub, warehouse, kanooni checklist ke item aur staff list ka save poora record likhta hai, isliye form save ke saath batata hai ki record ka kaunsa badlav dekh ke khula tha (`seen`: hub aur warehouse ka `updatedAt`, item aur staff list ka `changedAt`, naya ho ya list kabhi na badli ho to `null`). Beech me kisi aur ne badla ya archive kiya ho to 409 `CONFLICT`, kuch save nahi ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2 niyam 5); form me likha hua rehta hai aur "Load the new values" se nayi values. Wahi values dobara bheji hon to kuch nahi likha jaata aur jawab theek. `seen` ke bina hub, warehouse aur item ka save pehle jaisa, par staff list ka 400 `VALIDATION_FAILED`, kuch save nahi (D-544 niyam 11).

**Code ka roop (ST-3, D-529):**

- **Contracts** (`services/logistics.ts`): levels `state`, `district`, `subDistrict`; staff ke roles hub me Hub Manager, Hub Operations, Delivery Partner aur warehouse me Warehouse Manager, Receiving, Pick-Pack, Returns QC (D-123), shuruaat ki list hub 1, 1, 2 aur warehouse har role 1, har role 0 se 20. Hub aur warehouse ka body: naam, address ki 1 se 3 lines, pincode, phone (10 ya 11 ank) aur roster (har seat ek role aur ek email, wahi role aur email dobara nahi). Har jagah ki kami (`gaps`): `retired`, `noHub`, `hubStaffShort`, `noWarehouse`, `warehouseStaffShort`, `noSubDistrictOn`, `noDistrictOn`. Permissions: `logistics.area.read` (sub-district scope), switch ki teen (`logistics.state.switch`, `logistics.district.switch`, `logistics.sub_district.switch`, teeno taaze code ke saath), `logistics.hub.manage` aur `logistics.warehouse.manage` (bina code, sub-role ke liye), aur `logistics.staff_plan.change` (global, code ke saath). Audit ke kaam `area.switched`, `hub.saved`, `warehouse.saved` aur `staffPlan.changed` (roster, address aur phone sirf "badla" ke roop me, emails nahi; har role ki ginti dikhti hai). Event `logistics.area.changed` v1: level, code, on, stateCode aur state ke ON sub-districts, `live` aur `notLive` me bante. 13 routes `/api/v1/logistics/areas/...` aur `/api/v1/logistics/staff-plan` pe: state ki list, state, switch (Master); district aur uska switch (Super Admin, Master); main warehouse ka save aur archive (Super Admin); sub-district aur uska switch (Admin, Super Admin, Master); hub ka save aur archive (Admin); staff list padhna aur badalna (Master). Switch ka body `on` aur wajah (10 se 500 akshar). Errors: `LOGISTICS_AREA_NOT_READY`, `LOGISTICS_AREA_SWITCH_ON` aur `LOGISTICS_PLACE_RETIRED` (sab 409).
- **Service** (`areas.ts`): har switch ka badlav ek transaction me: wahi halat dobara pe kuch nahi likha jaata; ON pe pehle retired, phir neeche ki halat (nahi to 409, sandesh me har kami, jaise "Its hub's staff list is short: Hub Operations 0/1"); phir switch, audit, aur kisi state ka aakhri ON district band ho to state bhi OFF (doosra audit, apni wajah ke saath); phir state ka version badhakar outbox me `logistics.area.changed`, to ek state ke badlav kram se jaate hain. Live hamesha padhte waqt banta hai (apna aur upar ke switch, retired nahi). Grant ka scope `authorize` se: scope ke bahar 404, audit me us grant ka role. Hub ya warehouse ka switch ON ho to uska archive 409. Staff list ka page live hubs aur warehouses me kami bhi dikhata hai; list badalne se koi jagah band nahi hoti (D-022). Khule kaam ki jaanch ST-5 me (niyam 7, D-541).
- **Jod (D-537, `19` ST-2):** naya route `GET /api/v1/logistics/pincodes/:pincode/places` (Admin aur Super Admin): pincode ke states aur unke data wale sub-districts, ya `known: false`; form aur server ek hi `sitePincodeStand` se milaate hain. States aur ek state ke districts ki list ab Super Admin app ke liye bhi. Sub-district ke jawab me `short` (har role ki kami, "Delivery Partner 1/2"). District ke jawab me `state` (naam, switch, kitne districts ON): Super Admin ka haq district tak hai, isliye state ka apna route use 404 deta hai. Migration nahi.
- **App:** Master ka "Areas" page ([20-app-master](../20-app-master/TASK.md) ST-6). Hub ke screens Admin app ([18-app-admin](../18-app-admin/TASK.md) ST-2) aur warehouse ke Super Admin app ([19-app-super-admin](../19-app-super-admin/TASK.md) ST-2) me; routes aur service taiyar.
- **Tests:** contracts (routes ki table, code wale permissions, wajah ki seema audit ke barabar, LGD code ke params, hub ka body, `staffShortOf`, pages ke schema, audit aur event); Mongo pe `areas.int.test.ts` (neeche se upar poora kholna aur events ke version, audit me role aur wajah bina emails, scope ke 404, purana code 403, galat app 403, retired 409, ON pe archive 409, wahi halat pe koi likhai nahi, staff list ka badlav aur live hub ki chetavni, aakhri district band hone pe state band); FL-3 ke E2E me Master ka Areas.

### 3.4 Area settings

Delivery fee aur muft ki seema (D-107), cut-off, Sunday aur chhuttiyan (D-117), aur delivery pe UPI ki seema (D-109), area ke level pe; inse delivery ke vaade ki tareekh (AC-LOGISTICS-12). Roop (D-538):

1. **Levels:** India, state, district aur sub-district; har setting alag se. India pe har value hamesha; neeche sirf wo jo alag ho; sabse paas wali value chalti hai, aur jawab har value ke saath batata hai ki wo kis level se aayi. Chhuttiyan saare levels ki judti hain.
2. **Settings:** delivery fee aur muft ki seema (0 fee yaani hamesha muft); cut-off aur trip ka samay (trip cut-off se pehle nahi); trip ke kitne kaam ke din baad delivery; hafte ke band din; chhuttiyan (naam, tareekh, aur har saal wali ka nishaan); delivery pe UPI chalu ya band, uski rakam ki seema aur naye customer ke pehle order ki kam seema.
3. **Vaada (AC-LOGISTICS-12):** IST me, kaam ke dino me. Cut-off se pehle ka order usi kaam ke din ki trip se, baad ka ya band din ka agle kaam ke din ki trip se; delivery trip ke itne kaam ke din baad. Band din pe trip aur delivery dono band. Diya hua vaada setting badalne se nahi badalta; "Delayed" aur khabar charan 9 me (ST-9).
4. **Badlav:** abhi sirf Master, charan 6 me Logistics Head bhi (wahi routes); wajah aur dobara code ke saath, ek hi account se; audit me purani aur nayi value. Admin aur Super Admin apne area ki settings sirf padhte hain.
5. **Shuruaati values:** D-538 niyam 4 wali; naya area bina kuch bhare inhi ke saath khulta hai (D-037).
6. **Public pincode jaanch:** sirf "available" state pe vaade ki tareekh, us din ka cut-off, fee aur muft ki seema, aur delivery pe UPI milta hai ya nahi; UPI ki rakam ki seemaayein nahi.

**Code ka roop (ST-4, D-538):**

- **Contracts** (`shared-contracts`, `services/delivery-settings.ts`): har setting ka schema, shuruaati values (`DEFAULT_DELIVERY_TERMS`, `DEFAULT_STATE_HOLIDAYS`), aur vaade ki ginti `deliveryPromise(terms, now)`, jo service aur screen dono chalate hain, taaki "Change" ka dialog wahi din dikhaye jo server dega. 60 din tak koi kaam ka din na mile to vaada `null`. Chhutti ka din 2000 se 2099 tak (saal "26" likhna galti hai), aur UPI chalu ho to uski seema ₹0 se zyada. Ek list ke saare naam milke 3,500 bytes tak, taaki poori list badalne ki audit entry bhi event ki 16 KB seema me aaye.
- **Routes:** `GET` aur `PUT` `/areas/india/delivery`, `/areas/states/:stateCode/delivery`, `/areas/districts/:districtCode/delivery` aur `/areas/sub-districts/:subDistrictCode/delivery`. Har `PUT` sirf Master app se, dobara code aur `logistics.delivery_settings.change` pe; ek baar me ek setting `{ change: { setting, value }, version, reason }`; `value: null` se apni value hatti hai aur upar wali chalti hai (India pe aur chhuttiyon pe nahi: chhuttiyon ki poori list jaati hai). Padhna: district Super Admin ko, sub-district Admin aur Super Admin ko, apne area ke andar hi (bahar 404). Hataye gaye (retired) jagah ki setting nahi badalti (409). `version` wahi jo screen ne kholte waqt padha: is beech kisi aur ne us area ki settings badli hon to 409 `LOGISTICS_DELIVERY_CHANGED`, taaki uski jodi chhutti purani list se na mite ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2 niyam 5).
- **Jawab:** har setting ki value, wo kahan se aayi (`from`), apni na ho to kya hoti (`above`), saare levels ki chhuttiyan, abhi ka vaada, aakhri badlav, aur andar ke wo areas jinki apni value hai (50 tak, kul ginti ke saath).
- **Audit:** `logistics.deliverySettings.changed`, badlav ke hi transaction me, purani aur nayi value ke saath; chhuttiyon me judi aur hati har chhutti ka naam aur din (`holidaysAdded`, `holidaysAdded02` ..., `holidaysRemoved` ...). Wahi value dobara bhejne pe na record na entry.
- **Public jaanch:** `available` state pe `delivery` (vaada, fee, muft ki seema, UPI haan ya nahi), warna `null`.

### 3.5 Waitlist (D-046, D-141)

Unserved pincode pe "unavailable" aur notify-me waitlist; area khulne pe khabar in-app aur push se, push band walon ko email; waitlist se agle area ka sujhaav, par kholne ka koi tay kram nahi. Roop (D-541):

1. **Judna:** entry account ki; ek pincode pe ek, ek account ke 5 pincodes tak. "Available" pincode pe judna nahi. Do states wale pincode pe chuni hui state bhi entry me. Import me pincode doosre state me chala jaaye to entry bhi saath jaati hai, jab pincode ab theek ek state me ho; kai me ho to entry waisi hi rehti hai, kyunki state insaan khud chunta hai (dobara jud ke).
2. **Khabar:** pincode lagataar 30 minute live rahe to us ki har entry ka ek `logistics.waitlist.opened`, aur entry khatam; insaan dobara jud sakta hai. Raaste aur samay notify ke ([07-notify](../07-notify/TASK.md) §3.4).
3. **Master ko sujhaav:** "Areas" ka tab "Waitlist": district ke hisaab se, zyada log upar, saath me pichhle 30 din ke naye, kya baaki, aur "No mapping" wale pincodes. Sirf ginti; kisi ka naam, email ya id kahin nahi. Faisla Master ka.
4. **Customer ka button** charan 7 me (`16` ST-6); routes abhi taiyar.

**Kanooni checklist (D-134, D-541 niyam 8):** state ke teen tay item (GST registration, TCS registration, Gig-worker rules) aur warehouse wale har district ke do (Shops and Establishments, Fire Safety approval), saath me jode hue item. Wahi item (naam aur jagah: state ya wahi district) dobara jodne se kuch nahi badalta. Har item: halat ("Not started", "Applied", "Done"), dummy number, kab tak valid (2000 se 2099 ka din; ye seema sirf badlav pe, pehle se rakha din jawab me aata rehta hai), note. Koi switch isse nahi rukta; badlav bina code, audit me.

**Code ka roop (ST-5, D-541):**

- **Files** (`backend/logistics/src`): `waitlist-store.ts` (collection, ginti, timer lagana), `waitlist.ts` (judna, hatna, meri list, Master ki ginti, khabar ka timer), `live.ts` (sub-district kab se lagataar live), `open-work.ts` (khule kaam ke sources ek roop me; abhi koi nahi, to 0), `legal.ts` (checklist), aur `areas.ts` me "Closing".
- **Band karna:** switch ke record me `closing: { since, offFrom } | null`; naye order ke liye area "Closing" ke pal se hi band (`on: false`). Timer `logistics.area.close` (ref switch ki id) OFF karte waqt usi transaction me ginti dekhta hai; audit me do entries: `logistics.area.switched` (insaan, wajah ke saath) aur `logistics.area.closed` (system). `logistics.area.changed` sirf pehle pal pe, kyunki live usi pal badalta hai. "Closing" area ka hub ya warehouse archive nahi hota.
- **Khabar:** jo badlav pincode khol sakta hai (switch ON, primary ka badlav, import ka apply) wo apne transaction me timer `logistics.waitlist.open` lagata hai, har badlav ka apna `ref`, taaki baad ka badlav pehle wale ki khabar aage na khiskaye. Ek baari me 200 entries tak, baaki agle tick pe; 30 minute poore na hue hon to timer wahi samay ka phir lagta hai.
- **5 ki seema** entry ke `slot` (1 se 5) ki unique index se: ek saath bheje do join bhi seema paar nahi karte.
- **Ginti database me:** ek insaan ek jagah (sub-district, district, state) me ek baar, chahe do pincodes pe ho; koi account id database se bahar nahi aati.
- **Haq:** customer ka `logistics.waitlist.manage` (`self`, account ke parivaar se, koi grant record nahi: [08-identity](../08-identity/TASK.md) §3.16); Master ka `logistics.waitlist.read`; state ka `logistics.legal.manage` (bina code).
- **Screens:** [19-app-super-admin](../19-app-super-admin/TASK.md) ST-3 aur ST-4, Master ka "Waitlist" tab ([20-app-master](../20-app-master/TASK.md)), Admin me "Closing" ([18-app-admin](../18-app-admin/TASK.md)).
- **Tests:** Mongo pe `waitlist`, `closing`, `legal` ke int tests aur `routes` me jod; FL-6 ke E2E me teeno apps.

### 3.6 Trips aur hub (charan 9)

Warehouse se hub tak kiraye ke transporter ki har trip ka record, manifest aur seal number; hub pe receive scan me ginti kam ho to nishaan aur audit; har scan me kaun, kis device se aur kab (D-027, SR-057).

### 3.7 Delivery (charan 9)

1. Parcel me sirf pincode; naam, address aur phone commerce ke resolver se, logistics me save nahi ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.7 niyam 8).
2. Partner ka grant `logistics.partner.activated` se; assignment Hub Manager karta hai.
3. Delivery app ka sync batch (misaal 50 kaam): har kaam ka client ka UUIDv7 id idempotency key, alag nateeja, `deviceAt` aur `serverAt`; code wali delivery offline me nahi (§5 niyam 6, D-301).
4. Code ka milaan sirf online, conditional update se (`outForDelivery`, usi partner, 5 se kam galat koshish); partner ke app ko code kabhi nahi (SR-054).
5. Code ke bina photo wali delivery pe photo, hash aur location ki jaanch (SR-055); location sirf delivered, fail aur pickup ke pal (SR-056).
6. Delivery pe UPI: payments se exact rakam ka QR; payment fail pe misaal 10 minute, phir "attempt fail" (D-109, SR-050).
7. Fail: wajah aur location ke saath; do koshish (misaal), hub pe misaal 3 din, phir RTO; saaf mana pe seedha RTO; RTO ke hub scan pe prepaid refund ka event ek hi baar (D-108).
8. Vaada toote to "Delayed" aur khabar (D-117, D-222).
9. Carrier port: bahar ke courier ka dhaancha (D-014), R1 me apne partners hi.

### 3.8 Return pickup (charan 10)

Pickup pe batch aur seal ki jaanch; label ka batch order se na mile ya man badla me seal toota ho to pickup nahi, wajah ke saath khabar; item ki photo; `logistics.pickup.completed` (D-113).

## 4. Niyam

1. Photo aur location apne samay pe roz ke job se mitti hain (D-191, §10.7 niyam 9).
2. Partner sirf apne assigned parcels; hub ka staff sirf apne hub ki cheezein; baaki pe 404 (SR-035, SR-039).
3. Delivery code encrypted, milaan server pe ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.3 niyam 7).

## 5. Data model

| Collection                             | Kaam                                               | Retention class | Samay                                         |
| -------------------------------------- | -------------------------------------------------- | --------------- | --------------------------------------------- |
| `states`, `districts`, `sub_districts` | Location master                                    | `ref`           | Hamesha                                       |
| `pincodes`                             | Pincode → primary sub-district aur hub             | `ref`           | Hamesha                                       |
| `location_imports`                     | Location ke import, halat, dry run aur pragati     | `ref`           | Hamesha                                       |
| `location_import_parts`                | Import ke hisse                                    | `tech`          | 25 ghante (TTL)                               |
| `area_switches`                        | Har state, district aur sub-district ka switch     | `ref`           | Hamesha                                       |
| `hubs`, `warehouses`                   | Jagah, sub-district ya district se jude            | `ref`           | Hamesha (`archived`)                          |
| `area_settings`                        | Fee, cut-off, chhuttiyan, UPI ki seema             | `ref`           | Hamesha                                       |
| `staff_plans`                          | Har hub aur warehouse ke roles ki list             | `ref`           | Hamesha                                       |
| `waitlist`                             | Kaun kis pincode ka intezaar karta hai             | `account`       | Khabar jaane, khud hatne ya account delete pe |
| `legal_checklists`                     | State ki kanooni checklist, dummy (D-541)          | `ref`           | Hamesha                                       |
| `trips`                                | Trip, manifest, seal, scans                        | `case`          | Setting se                                    |
| `partners`                             | Delivery partner ka record aur halat               | `account`       | Rok ke niyam se                               |
| `parcels`                              | Parcel ki halat, pincode, hub, partner, koshishein | `case`          | Archive ke niyam se                           |
| `delivery_codes`                       | Code encrypted, galat koshish ki ginti             | `case`          | Delivery ke baad apne samay                   |
| `pickups`                              | Return pickup ki halat aur saboot ke refs          | `case`          | Setting se                                    |

Saath me platform collections ([ARCHITECTURE.md](../../ARCHITECTURE.md) §10.2). Fields aur indexes code ke saath is file me judte hain.

**ST-1 ke fields aur indexes (D-528):** `states`, `districts` aur `sub_districts` ka `_id` LGD ka code, saath me `name`, `formerNames` (purana naam aur kab tak), `retired`, `importId` aur `updatedAt`; district me `stateCode`, sub-district me `districtCode` aur `stateCode`. `pincodes` ka `_id` pincode: `states`, `subDistricts` (code aur gaon ki ginti), `dataPrimary` (data ka primary), `primary` aur `primaryBy` (`data` ya `admin`), `review` aur `retired`. `location_imports`: halat, `downloadedOn`, digest, hisse aur mile hisse, ginti, dry run (istemal wali jagahein uske saath alag field `inUse` me, taaki pichhle release ka server bhi record padh sake), apply ki pragati aur pehle ki ginti, kisne aur kab; indexes `status_1_created_1` aur `created_desc`. `location_import_parts`: import aur hissa (`import_1_part_1`) aur `expireAt` ka TTL (`expireAt_ttl`).

**ST-3 ke fields aur indexes (D-529):** `area_switches` ka `_id` `<level>:<code>`, saath me `level`, `code`, `stateCode`, `districtCode`, `on`, `changedAt`, `changedBy` aur state ke record pe events ka `version`; switch location ke records se alag, taaki import unhe ON ya OFF na kare; import sirf `districtCode` aur `stateCode` ko master se milata hai (hubs aur warehouses me bhi). Indexes `state_1_level_1` aur `on_1_level_1`. `hubs`: `subDistrictCode`, `districtCode`, `stateCode`, naam, address ki lines, pincode, phone, roster, `archived`, kab aur kisne; ek sub-district me ek hi khula hub (`subDistrict_1_open`, unique, sirf `archived: false` pe) aur `district_1`. `warehouses` waise hi district pe (`district_1_open` aur `state_1`). `staff_plans` ka ek hi record (`_id` `plan`): har role ki ginti, kab aur kisne.

**ST-2 ke fields aur indexes (D-531):** `pincodes` me pehle state ka primary upar ke fields me, aur baaki states ka `others` me (har ek: `state`, `dataPrimary`, `primary`, `primaryBy`, `review`), sirf ek se zyada states wale pincode pe. Indexes `primary_1`, `subDistricts_1` aur `others_state_1`.

**ST-4 ke fields aur indexes (D-538):** `area_settings` ka `_id` `india` ya `<level>:<code>`, saath me `level`, `code`, `settings` (sirf area ki apni values, aur `holidays` hamesha), `version` (har badlav pe 1 zyada), `changedAt` aur `changedBy`. Upar ke state aur district record me nahi: wo master se aate hain, isliye import kisi sub-district ko doosre district me le jaaye to bhi sahi. Record tabhi banta hai jab kuch badle; tab tak India aur Maharashtra ki shuruaati values code se aati hain. Index `level_1_code_1`.

**ST-5 ke fields aur indexes (D-541):** `waitlist`: `accountId`, `pincode`, `stateCode`, `slot` (1 se 5), `joinedAt`; indexes `accountId_pincode` (unique), `accountId_slot` (unique), `stateCode_pincode`. `legal_checklists` ka `_id` state ka LGD code, `items` (id, `districtCode` ya `null`, jode hue item ka naam, halat, number, kab tak valid, note, kab aur kisne) aur `updatedAt`; tay item contracts me, record sirf bhare hue ka. `area_switches` me `closing` (`since`, `offFrom`) ya `null`; purane record jisme field nahi, wo "Closing" nahi. Saath me `timers` ke do naye kind.

## 6. API

Routes contracts me ([tasks/README.md](../README.md)): location ka import, pincode ki jaanch (public), switches, area settings, waitlist, trips, assignment, Delivery ka sync, delivery attempt, pickup. Bhejta hai: `logistics.area.changed`; `logistics.waitlist.opened` (sirf notify ko; account ki id, pincode aur state); `logistics.parcel.planned`, `.dispatched`, `.atHub`, `.outForDelivery`, `.delivered`, `.attemptFailed`, `.rtoReceived`; `logistics.pickup.completed`; `logistics.partner.activated`. Leta hai: `commerce.order.confirmed`, `commerce.parcel.packed`, `support.return.decided`, `payments.payment.captured` ([ARCHITECTURE.md](../../ARCHITECTURE.md) §2.2). Sync calls: payments (UPI ka QR), commerce (parcel ka naam, address aur phone) (§2.3).

## 7. Security

SR-023 (Delivery ka offline data), SR-035 aur SR-039 (scope aur chhupi jaankari), SR-050 (UPI ka QR), SR-054 (delivery code), SR-055 (photo wali delivery), SR-056 (location), SR-057 (trip ke scans).

## 8. Dependencies

- **Tika hai:** `02-platform`, `06-media`; charan 9 me `12-payments` (UPI) aur `13-commerce` (parcel ka resolver).
- **Is pe tike:** `13-commerce` (area ki copy), `16-app-customer`, `18-app-admin`, `19-app-super-admin`, `20-app-master`, `23-app-logistics-ops`, `24-app-delivery`.
- **Owner ke kaam:** OT-1 ho gaya (LGD ka data, [OWNER_TASKS.md](../../OWNER_TASKS.md) §2); laptop ki env files OT-33, aur logistics ka Atlas cluster aur Render ka env group OT-34, is code ke release se pehle (§1).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.8 `LOGISTICS` (`AC-LOGISTICS-1` se `AC-LOGISTICS-13`; 13 waitlist ka, D-452).
- **Manuals aur testing:** jis app me screen judti hai, uske manual aur testing file usi app ke module me (D-440).

## 10. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446): area charan 2 me, delivery charan 9 me, return pickup charan 10 me. Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #     | Subtask                                                                      | Charan | Size   | Halat   |
| ----- | ---------------------------------------------------------------------------- | ------ | ------ | ------- |
| ST-1  | Service ka dhaancha, location master aur uska import                         | 2      | L (4)  | Ho gaya |
| ST-2  | Pincode → hub, do states wale pincode, bina mapping ki list                  | 2      | M (2)  | Ho gaya |
| ST-3  | Hubs, warehouses, staff ki list, switches aur live, `logistics.area.changed` | 2      | L (4)  | Ho gaya |
| ST-4  | Area settings aur vaade ki tareekh                                           | 2      | M (2)  | Ho gaya |
| ST-5  | Waitlist, area khulne ki khabar aur area band karne ka kram                  | 2      | M (2)  | Ho gaya |
| ST-6  | Trips aur hub pe receive                                                     | 9      | M (2)  | Baaki   |
| ST-7  | Partners, assignment aur Delivery ka sync batch                              | 9      | L (4)  | Baaki   |
| ST-8  | Delivery attempt: code, photo, location aur UPI ka QR                        | 9      | L (4)  | Baaki   |
| ST-9  | Fail, doosri koshish, RTO aur "Delayed"                                      | 9      | M (2)  | Baaki   |
| ST-10 | Photo aur location ke retention jobs, carrier port ka dhaancha               | 9      | S (1)  | Baaki   |
| ST-11 | Return pickup                                                                | 10     | M (2)  | Baaki   |
|       | **Kul**                                                                      |        | **29** |         |

## Change log

| Version            | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0 se v1.0.1   | 2026-11-22 | Module 10 ka pehla spec, 11 subtasks (D-446) aur waitlist ka criterion (D-452); code abhi nahi.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| v1.0.2 se v1.0.3   | 2026-12-20 | §3.1 me import ka roop (D-528). ST-1 ke code ka roop: service `backend/logistics`, contracts, import ke routes aur jobs, laptop ka `location:prepare` aur Master ka Locations page; §5 me import ki collections aur fields; code branch `feat/logistics-location` pe.                                                                                                                                                                                                                                                                                                                                     |
| v1.0.4             | 2026-12-21 | ST-1 ho gaya: PR #217 merge (`10d44b7`), release #218 (`9771b16`) live, LGD ka pehla import live pe apply; 4 / 29.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| v1.0.5 se v1.0.7   | 2026-12-21 | §3.3 me ST-3 ka roop (D-529): sharten switch ON pe sirf neeche ki halat pe, Admin ka ek switch, staff ka roster aur hub aur warehouse ke records. ST-3 ke code ka roop: contracts, switches, hub aur warehouse, staff list, `logistics.area.changed`; §5 me `area_switches` aur fields; code branch `feat/logistics-areas` pe. §3.2 me ST-2 ka roop (D-531): har state ka primary, primary ka haq, dobara code, public pincode jaanch aur "Needs a look" ki shart; code `18` ST-2 ke saath ek PR me.                                                                                                      |
| v1.0.8 se v1.0.18  | 2026-12-22 | §3.2 me ST-2 ke code ka roop aur niyam 8 (D-534), §5 me `pincodes` ke naye fields aur indexes; ST-2 ho gaya: PR #226 merge (`78e94b0`), release PR #227 (`64ed2d0`) live; 6 / 29. §3.2 niyam 9: "Look again" (D-536): PR #228 merge (`8f202fa`), release PR #230 (`febdc839`) live. ST-3 ho gaya: PR #220 merge, release PR #221 (`d6ff828`) live; 10 / 29. §3.3 niyam 9 aur ST-3 ke code me jod (D-537): PR #231 merge (`0a9a03e7`), release PR #232 merge (`967e167d`). §3.4 me ST-4 ka roop aur code (D-538), §5 me `area_settings`; ST-4 ho gaya: PR #233 merge (`fa4eb648`), release baaki; 12 / 29. |
| v1.0.19 se v1.0.22 | 2026-12-23 | §3.1 me niyam 5: LGD me jo pincodes nahi wo India Post ki list se, state `NA` wale bhi (D-540); 2026-12-23 ke download ki ginti. §3.3 niyam 7 aur §3.5: ST-5 ka roop aur code (D-541): "Closing", khule kaam ki ginti, waitlist, khabar ka event, kanooni checklist; §5 me `waitlist` aur `legal_checklists`. ST-5 ho gaya: PR #240 merge (`57a5db31`), release PR #241 merge (`b8e856b2`), live jaanch baaki; 14 / 29.                                                                                                                                                                                   |
| v1.0.23 se v1.0.26 | 2026-12-24 | §3.2: data migration ka lease kisi aur ke paas ho to 60 second baad dobara, log me warning ke saath. §3.1 aur §3.3 niyam 10: import me jagah badle to uska switch, hub, warehouse aur checklist saath, aur dry run me istemal wali jagahon ke naam; dobara koshish ki audit ginti. §3.3 niyam 11: purane pade form ka save 409. |
| v1.0.27 se v1.0.32 | 2026-12-25 | §5: import ke record me istemal wali jagahein dry run ke saath alag field `inUse` me. §3.3 niyam 11: pichhle release ke server pe save bina `seen` ke dobara. §3.3 niyam 11: staff list ka khula form bhi (409). §3.5 niyam 1: import me pincode ka state badle to waitlist ki entry bhi saath. §3.1 niyam 4: data wala primary import se badle to "Needs a look" wapas (D-528, D-531). §3.5: kanooni checklist me wahi item dobara jodne se kuch nahi badalta. |
| v1.0.33 se v1.0.34 | 2026-12-26 | Facade `logistics` (`placesOf`: jagahon ke naam aur maujoodgi) identity ke liye, aur bina staff list ke `logistics.staff_plan.get` pe 404 (D-545). `seen` ke bina dobara bhejna (`saveWith`) hata. ST-5 ki live jaanch release #247 pe Pass (owner): "Waitlist" tab, kanooni checklist, "Turn off" ka dialog.                                                                                                                                                                                                                                                              |
| v1.0.35 | 2026-12-27 | §3.3 niyam 11: staff list ke save me `seen` ab zaroori (D-544 niyam 11). Lambe LGD code ke address pe apps me "Not found": page aur contract ek hi seema se (`LGD_CODE`). |
