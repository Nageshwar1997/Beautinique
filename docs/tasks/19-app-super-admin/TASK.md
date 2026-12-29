# TASK 19: Super Admin app (state aur district)

> **Status:** v1.0.17 (2026-12-29). Halat: implementation; ST-1 aur ST-2 ho gaye (D-537): PR #231 merge (`0a9a03e7`), release PR #232 merge (`967e167d`); live smoke release PR #238 pe Pass, sign-in ke baad ki live jaanch baaki. Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `19-app-super-admin`; charan 2 se shuru (D-446). ST-3 aur ST-4 ho gaye (D-541), `10` ST-5 ke saath: PR #240 merge (`57a5db31`), release PR #241 merge (`b8e856b2`), live jaanch release #247 pe Pass (owner). ST-5 (appointments, D-547) ho gaya: PR #254 merge (`06b4e99f`), release PR #255 (`70153e80`) live aur jaancha. ST-6 ho gaya (D-548, D-549), `18` ST-3 ke saath: PR #256 merge, release PR #257 (`6ca49a83`) live aur jaancha. Progress: 11 / 11 points.

## 1. Lakshya

State aur district chalane wali team ka app: district ka switch aur live, district ke hubs aur Admins ki nigrani, area band karne ka surakshit kram, aur state ke level ki tayyari ([PRODUCT.md](../../PRODUCT.md) §3.2, D-015).

## 2. Scope

**Andar:** `frontend/super-admin` app (SPA, D-290; Vercel ka apna project, D-010): State Admin aur Super Admin ke roles ki screens.

**Bahar:**

- Switches, live aur area ka data: `10-logistics`. Grants aur appointments ka data: `08-identity`.
- State ka switch: Master (`20-app-master`). Sub-district aur hub ka switch: Admin (`18-app-admin`); upar wala role neeche ka switch chala sakta hai (D-015).

## 3. Functional requirements

1. **Dhaancha aur sign-in:** `frontend-app-shell` aur `frontend-auth-ui` se; staff ka sign-in authenticator ke saath; DESIGN ka staff data-dense parivaar (DS-5.6). Charan 2 me is app me owner ka Master account sign in karta hai; Super Admin aur State Admin ke roles aur area ka scope charan 3 me ([DECISIONS.md](../../DECISIONS.md) D-527). Sidebar me "District" aur Security, Help aur Credits account ke menu me; inbox ki ghanti Super Admin ki pehli khabar ke saath (D-537 niyam 2).
2. **District ka switch aur live:** sharten poori hon to live, bina deploy; adhoori hon to kaunsi shart baaki hai wo dikhe (AC-SUPER_ADMIN-1, D-037). Upar wala role neeche ka switch chala sake, audit ke saath (D-015). ST-2 me pincode ka "Change" dialog bhi, "Another sub-district" ke saath (D-534 niyam 4): Admin app wala hi, to saajha hissa tab package me (CR-25). Roop (D-537): `/` pe ek district ho to seedha uska page, kai hon to "Choose a district"; `/districts/<code>` pe "Warehouse" card (switch, live, kami, record aur roster) aur neeche sub-districts; "Turn off" se pehle asar; `/sub-districts/<code>` pe Admin wala hi page, hub sirf padhne ke liye. Warehouse ke pincode ki jaanch TASK 10 §3.3 niyam 9. Warehouse archive karne ka button "Warehouse" card me, sirf switch "Off" hone pe aur pehle pakka karke (D-548, ST-6 me).
3. **Nigrani:** district ke hubs, unki staff ki list ki halat ("Delivery Partner 1/2" jaisa nishaan, D-022), aur har switch ka aakhri badlav. Har sub-district ki row me uska Admin, kab se, aur "No Admin" ka nishaan (ST-5, D-537 niyam 4, D-547 niyam 3).
4. **Area band karna:** pehle checkout pe rok, phir band, aur khule orders pe asar ki saaf jaankari (AC-SUPER_ADMIN-4, D-300). Roop (D-541 niyam 5): "Turn off" ka dialog pehle asar batata hai (live sub-districts, state, aur kitne order aur return khule); phir "Closing" card, kab "Off" hoga, aur "Keep it open".
5. **State Admin:** state ke districts aur Super Admins ki nigrani, naye district kholne ki tayyari, state ke kanooni kaam ki checklist (sab dummy), aur escalations ([PRODUCT.md](../../PRODUCT.md) §3.2). Roop (D-541 niyam 7 aur 8): `/states/<code>`, tabs "Districts" aur "Legal checklist"; state ka switch sirf padhne ke liye. ST-5 se "Super Admins" ka column aur "Escalations" tab (D-547 niyam 3).
6. **Appointments:** State Admin apne state ke Super Admins, aur Super Admin apne district ke Admins appoint kare ([ARCHITECTURE.md](../../ARCHITECTURE.md) §11 niyam 5). Roop (D-547): sidebar me "Staff", tabs "People" aur "Invites"; allowlist aur authenticator ka reset Master ke paas.
7. **Staff kam ho jaaye:** Inbox aur email me khabar; hub ka faisla Admin ka (staff bhare ya hub OFF), warehouse ka Super Admin ka (D-022, D-549).

**Code ka roop (ST-1 aur ST-2, D-537):**

- **App:** `frontend/super-admin` (`@beautinique/app-super-admin`, private), Admin ke dhaanche pe ([18-app-admin](../18-app-admin/TASK.md) ST-1): laptop pe `npm run dev -w @beautinique/app-super-admin` (`127.0.0.1:3004`). Routes: staff ke sign-in ke raaste, phir session me `/` (`Choose` district ke level pe), `/districts/:code`, `/sub-districts/:code`, Security, `/help`, `/credits` aur Not found. Client me staff auth, `AREA_ROUTES`, `districtSwitch`, `warehouseSave` aur `clientErrors`; `hubSave` jaanbujhkar nahi. Vercel ki file `npm run apps:vercel` se. Phone pe naam "BQ Super".
- **District ka page** (`district.tsx`, apna chunk): "Warehouse" card (kami, record, side sheet ka form, switch ka dialog `turnOffEffect` ke asar ke saath) aur "Sub-districts" ki DataTable (`?show=short` se "Falls short"). Haq ke bahar ka district aur galat code dono "Not found".
- **Delivery (D-538, `10` ST-4 ke PR me):** client me `DISTRICT_DELIVERY_ROUTES`; district ke page pe "Warehouse" ke neeche aur sub-district ke page pe "Hub" ke neeche "Delivery" card, sirf padhne ke liye.
- **Saajha package:** `packages/frontend/areas` (`@beautinique/frontend-areas` 1.0.0): chunna, sub-district ka page, pincodes, switch ka dialog, hub aur warehouse ka form aur pincode ka note. App ke client me `hubSave` ho tabhi hub ka "Edit". `unbundle` aur `sideEffects: false`, taaki pehle load me sirf routes aur provider aayein.
- **Tests:** Super Admin app ke Vitest (`app`, `district`: AC-SUPER_ADMIN-1, 2 aur 3), package ke Vitest (`choose`, `hub`, `pincodes`, `site`) aur playground pe axe; logistics ke int tests me district ka `state`, `short`, pincode ki jagah aur doosre state ki rok; E2E ka naya project `super-admin` (FL-3 poora, aur FL-6 me warehouse se district ke switch tak), CI me apni job.

**Code ka roop (ST-3 aur ST-4, D-541):**

- **Band karna** saajhe package me (`frontend-areas`: `SwitchDialog`, `ClosingNote`, `switchedWords`), taaki Super Admin, Admin aur Master me ek hi shabd aur ek hi kram ho; Master ka apna switch ka form hat gaya.
- **State ka page** (`state.tsx`, apna chunk): "Switch" card, "Districts" ki DataTable; filter `?show=on|ready|none` ("On", "Getting ready", "Not started"), "Waiting" me us district ke intezaar karne wale log. "Getting ready" = warehouse, koi hub ya koi chalu sub-district ho, ya switch pehle kabhi badla ho. `legal.tsx`: checklist, "Fill in", "Add an item", "Remove".
- **Nav:** "State" sirf `logistics.legal.manage` wale ko (state-level haq); haq ek hi state ka ho to `/states` seedha uske page pe. Naya icon `map`.
- **Client:** `legal`, `legalAdd`, `legalChange`, `legalRemove`; `waitlist` ka route jaanbujhkar nahi, ginti state ke jawab me hi aati hai.
- **Tests:** Super Admin ke Vitest me `state` aur `district` (47), package ka `hub`; FL-6 ke E2E me district aur sub-district ka "Closing" aur "Keep it open", aur state ka page aur checklist, axe ke saath.

**Code ka roop (ST-5, D-547):**

- **"Staff" page** saajhe package `packages/frontend/staff` (`@beautinique/frontend-staff` 1.0.0) me, Master aur Super Admin dono ke liye (CR-25): "People", "Invites", jagah chunne ke fields (state-level wale ko state se neeche, Super Admin ko seedha apne district) aur dialogs. Master apna "Roles" tab aur authenticator ka reset upar se jodta hai. App me sirf wiring: `staff.tsx`, `STAFF_ROUTES`, `StaffProvider`.
- **Nav:** "Staff" sirf `identity.staff.read` wale ko: State Admin, Super Admin aur Master; sub-role walon ko nahi.
- **District ka page:** "Admin" column; "No Admin" ke saath "Invite" sirf us ke paas jo Admin bana sakta hai, `/staff?view=invites&role=admin&state=..&district=..&sub=..` se form pehle se bhara. **State ka page:** "Super Admins" column aur "Escalations" tab (`?view=escalations`, ginti ke saath, `escalations.tsx`).
- **Identity soyi ho** to baaki page chalta hai: column me "Not known" aur upar "Try again"; "No Admin" tabhi jab jawab aaya ho.
- **Client:** `stateStaff` aur `districtStaff` bhi; kisi badlav ke baad ye dono dobara padhe jaate hain.
- **Tests:** package ke Vitest (52) aur playground pe axe; app ke `staff-watch.test.tsx`; server ke [08-identity](../08-identity/TASK.md) §3.19 niyam 8 me; E2E `fl-03-appoint.spec.ts` (State Admin, Super Admin ko; Super Admin, Admin ko; hatate hi bahar).

**Code ka roop (ST-6, D-548, D-549):**

- **Inbox aur ghanti** saajhe package `frontend-inbox` se, Admin app jaise ([18-app-admin](../18-app-admin/TASK.md) ST-3); State Admin aur Super Admin dono ko. Nav me "Inbox".
- **Archive:** `frontend-areas` ka `ArchiveSite` "Warehouse" card me, client me `warehouseArchive`. Hub ka archive Admin app me hi.
- **Tables:** naam ka shabd beech se nahi toot-ta; jagah kam ho to table ka dibba side me sarakta hai (D-549 niyam 6). "Give a place" ke field dialog me ek ke neeche ek.
- **Tests:** `district.test.tsx` me archive, naya `inbox.test.tsx`; E2E `fl-03-appoint.spec.ts` aur `fl-06-areas.spec.ts`.

## 4. Niyam

1. Ek district ka Super Admin doosre district ki cheez badle to 404 (AC-SUPER_ADMIN-2, SR-035).
2. D-185 ki list ka kaam StepUpDialog se; code sahi to wahi kaam chale, page na badle (AC-SUPER_ADMIN-3).
3. Har likhne wala kaam audit me, aur lists me customer ki jaankari chhupi (AC-SUPER_ADMIN-5, SR-039).

## 5. Data model aur API

App ka apna data nahi; sab maalik services ke routes se, `frontend-api-client` ke typed client ke saath (CR-27).

## 6. Security

SR-026 (step-up), SR-035 (area ka scope), SR-037 (kaun kise role de, khud ko nahi), SR-039 (chhupi jaankari), SR-076 (audit); staff app ke saajhe niyam (session 12 ghante, authenticator, SR-005 ke headers).

## 7. Dependencies

- **Tika hai:** `03-frontend-kit`, `08-identity`, `09-gateway`, `10-logistics`.
- **Owner ke kaam:** Super Admin ka Vercel project ([OWNER_TASKS.md](../../OWNER_TASKS.md) OT-36).

## 8. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §2.4 `SUPER ADMIN` (`AC-SUPER_ADMIN-1` se `AC-SUPER_ADMIN-5`), aur apps ke saajhe criteria.
- **Manuals:** `manuals/super-admin/<ROLE_NAME>.md`, us role ke pehle feature ke PR me ([manuals/README.md](../../manuals/README.md), D-440).
- **Testing:** [testing/SUPER_ADMIN.md](../../testing/SUPER_ADMIN.md), har feature ke PR me (DD-13).

## 9. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #    | Subtask                                                                           | Charan | Size   | Halat   |
| ---- | --------------------------------------------------------------------------------- | ------ | ------ | ------- |
| ST-1 | App ka dhaancha, staff ka sign-in, Vercel project, manual aur testing ki shuruaat | 2      | L (4)  | Ho gaya |
| ST-2 | District ka switch aur live, sharten, hubs ki nigrani                             | 2      | M (2)  | Ho gaya |
| ST-3 | Area band karne ka kram                                                           | 2      | S (1)  | Ho gaya |
| ST-4 | State Admin: nigrani, naye district ki tayyari aur kanooni checklist              | 2      | M (2)  | Ho gaya |
| ST-5 | Appointments: Super Admins aur Admins, aur Admins ki nigrani (D-537, D-547)       | 3      | S (1)  | Ho gaya |
| ST-6 | Staff kam hone ki khabar aur Inbox, aur main warehouse ka archive button          | 3      | S (1)  | Ho gaya |
|      | **Kul**                                                                           |        | **11** |         |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| v1.0.0           | 2026-11-22 | Module 19 ka pehla spec aur 6 subtasks (D-446); code abhi nahi.                                                                                                                                                                                                                                                                      |
| v1.0.1           | 2026-12-20 | Charan 2 me sign-in owner ke Master account se (D-527).                                                                                                                                                                                                                                                                              |
| v1.0.2 se v1.0.5 | 2026-12-22 | ST-2 me pincode ka "Change" dialog, data se bahar ke primary ke saath (D-534). ST-1 aur ST-2 ka roop aur code (D-537): district ka page, saajha package `frontend-areas`, Admins ki nigrani ST-5 me. ST-1 aur ST-2 ho gaye: PR #231 merge (`0a9a03e7`), release PR #232 merge (`967e167d`); 6 / 11.                                  |
| v1.0.6 se v1.0.9 | 2026-12-23 | Super Admin ke criteria ke id `AC-SUPER_ADMIN-1` se `AC-SUPER_ADMIN-5` (owner). Release #238 pe live smoke Pass. ST-3 aur ST-4 ka roop aur code (D-541): "Closing" aur "Keep it open", State ka page aur kanooni checklist. Dono ho gaye: PR #240 merge (`57a5db31`), release PR #241 merge (`b8e856b2`), live jaanch baaki; 9 / 11. |
| v1.0.10 se v1.0.11          | 2026-12-26 | Super Admin aur State Admin ke apne account Master ke invite se (D-545). ST-5 me: accept pe invite bhejne wale ka haq dobara dekhna ([08-identity](../08-identity/TASK.md) §3.17). ST-3 aur ST-4 ki live jaanch release #247 pe Pass (owner): kanooni checklist aur "Turn off" ka dialog.                                                                                                                                                   |
| v1.0.12 se v1.0.15 | 2026-12-28 | ST-5 ka roop aur code (D-547): "Staff" page saajhe package `frontend-staff` me, "Admin" aur "Super Admins" ke columns, "Escalations" tab. Branch pe. ST-5 ho gaya: PR #254 merge (`06b4e99f`), release PR #255 (`70153e80`) live; 10 / 11. ST-6 me main warehouse ka archive button bhi (D-548). ST-6 ka roop aur code (D-548, D-549), `18` ST-3 ke saath ek hi PR me. Branch `feat/staff-short-notices` pe. |
| v1.0.16 se v1.0.17 | 2026-12-29 | ST-6 ho gaya: PR #256 merge, release PR #257 (`6ca49a83`) live, live jaanch Pass; 11 / 11, module poora. App ki shuruaat ab saajhe hisson se (D-550). |
