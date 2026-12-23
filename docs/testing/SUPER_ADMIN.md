# TESTING: Super Admin app

> **Status:** v1.1.8 (2026-12-23). Owner ki haath ki testing: Super Admin app me kya test karna hai, aur har round ka record. Saajhe niyam [COMMON.md](COMMON.md) me. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

## 1. App

- **Kis ke liye:** State Admins aur district ke Super Admins; roles [PRODUCT.md](../PRODUCT.md) §3.2 me.
- **Kahan khulta hai:** laptop pe `npm run dev -w @beautinique/app-super-admin` (`http://127.0.0.1:3004`), saath me containers aur `npm run dev -w @beautinique/service-gateway`. Live `https://beautinique-super-admin.vercel.app`.
- **Kaun sign in karta hai:** charan 2 me owner ka Master account (wahi authenticator); Super Admin ke apne roles aur district charan 3 me (D-527).
- **Manuals:** is app ke roles ke manuals [manuals/](../manuals/README.md) me.

## 2. Kya test karna hai

Halat: `Bana nahi`, `Test ke liye taiyar` (feature bana, round baaki), `Pass` (tareekh ke saath), ya `Fail` (bug ke saath).

| Flow                | Kya dekhna                     | Release | Halat     |
| ------------------- | ------------------------------ | ------- | --------- |
| [FL-3](../FLOWS.md) | Staff ka sign-in, authenticator, bada kaam pe dobara code | R1 | Test ke liye taiyar |
| Master ke account se sign-in (D-527, D-505) | `/sign-in` pe "Sign in to Super Admin", badi screen pe baayein panel ("Your district, in one place.") aur form ke neeche "Beautinique Super Admin is only at beautinique-super-admin.vercel.app"; galat password aur galat code pe sandesh; code ki jagah recovery code; sign-in ke baad tab ka naam "Choose a district · Super Admin" | R1 | Test ke liye taiyar |
| Dhaancha (D-537) | Sidebar me "District", "State" (sirf state-level haq walon ko) aur Security, Help aur Credits Account menu me; inbox ki ghanti nahi; `/help` (District, Sub-district, Turning a place off, State, Security, sign-in ki dikkat), `/credits`, galat address pe "Not found"; 350 px se 1920 px tak aur dark theme me | R1 | Pass (2026-12-23) |
| Session, idle aur "My devices" (D-181, D-535) | 28 minute 30 second bina kaam ke "Are you still there?"; Security pe Super Admin, Admin aur Master alag rows me, yahi session "This device"; baaki jaanch [MASTER.md](MASTER.md) ki "My devices" row jaisi | R1 | Test ke liye taiyar |
| Live ke headers aur address (SR-002, SR-005, SR-103) | `npm run live:smoke` me Super Admin ki saari rows; live pe `/.well-known/security.txt` | R1 | Pass (2026-12-23) |
| Phone pe install (D-042, DS-5.9) | "Install app" ya "Add to Home Screen": naam "BQ Super", kholne pe browser ki patti nahi | R1 | Test ke liye taiyar |
| District chunna (D-537 niyam 2) | `/` pe "Choose a district": state, phir district; har list me search; "All states" se wapas; Back; district ke page pe "Change" se wapas usi state pe; galat code wale address pe "Not found" | R1 | Pass (2026-12-23) |
| [FL-6](../FLOWS.md) warehouse aur district ka switch (D-529, D-537 niyam 2) | `/districts/<code>` pe "Warehouse" card: bina warehouse ke "Turn on" pe "Not ready to turn on" aur har kami; "Set up the warehouse" me galat pincode, phone, email aur wahi email do baar pe galti; save ke baad record aur log; "Turn on" (wajah, phir code) ke baad "On" par "Not live" jab tak state on nahi; "Turn off" pe "What it does now" (live sub-districts, aakhri district ho to state, aur khule order aur return); Master ke Audit me `logistics.area.switched` aur `logistics.warehouse.saved` | R1 | Test ke liye taiyar |
| Area band karna (D-541 niyam 5, AC-SUPER_ADMIN-4) | "Turn off" (wajah, code) pe "District is closing" aur card pe "Closing", "Closing: no new order comes in", "No open orders or returns here." aur "It goes off on ...". "Keep it open" (wajah, code) pe "District kept open" aur wapas "On". Dobara "Turn off" karke 30 minute chhodna: uske baad (server jaaga ho to ek-do minute me) Refresh pe "Off". Sub-district ke page pe bhi yahi. Master ke Audit me `logistics.area.switched` aur `logistics.area.closed` | R1 | Test ke liye taiyar |
| State ka page (D-541 niyam 7) | Sidebar me "State": ek hi state chalu data me ho to seedha uska page, kai ho to "Choose a state" aur "Change" se wapas. `/states/<code>` pe "Switch" card sirf padhne ke liye ("The Master turns a state on or off, in the Master app."), aur state "Closing" ho to "Keep it open" ka zikr nahi (wo Master ka kaam); "Districts" ki list: upar ginti ("1 of 4 districts on, 1 closing."), switch, live, "Sub-districts on", "Still needs", "Waiting" aur "Last change"; filter "On", "Getting ready" aur "Not started" ginti ke saath aur address me; naam pe click se district; galat code pe "Not found" | R1 | Test ke liye taiyar |
| Kanooni checklist (D-134, D-541 niyam 8) | State ke page pe "Legal checklist": state ke teen item (GST registration, TCS registration, Gig-worker rules), aur warehouse wale har district ke do (Shops and Establishments, Fire Safety approval); upar "0 of 5 done" jaisi ginti. "Fill in": status, number ("DUMMY" badge ke saath dikhe), "Valid until" aur note, bina code; "Add an item" state ya district ke liye, aur "Remove" sirf jode hue item pe. Koi switch isse na ruke. Audit me `logistics.legalItem.added`, `.changed` aur `.removed` | R1 | Test ke liye taiyar |
| Warehouse ka pincode (D-537 niyam 5) | Warehouse ke form me: Karnataka ka 562101 likhte hi "562101 is in Karnataka...", aur "Save" pe field pe galti, save nahi; doosre district ka pincode ya jo data me nahi, us pe peeli chetavni aur save chalta hai. Yahi Admin app ke hub ke form me | R1 | Test ke liye taiyar |
| "Delivery" card (D-538 niyam 1) | `/districts/<code>` pe "Warehouse" ke neeche aur sub-district ke page pe: abhi ke order ka din, chhe settings, har value kahan se aayi; koi button nahi; Master me district ki apni fee dene ke baad "Refresh" pe "Set here" | R1 | Test ke liye taiyar |
| Sub-districts ki nigrani (D-022, D-537 niyam 2 aur 4) | "Sub-districts" ki list: switch, live, "Still needs" me har kami ("Delivery Partner 1/2" jaisi) aur "Last change" ("You" ya "an account"); "Falls short" ki ginti aur filter; phone pe cards; naam pe click se sub-district | R1 | Test ke liye taiyar |
| Sub-district ka page (D-537 niyam 3) | `/sub-districts/<code>`: hub padhne ke liye, "Edit" aur "Set up the hub" nahi; switch, "Looks right", "Look again", "Change" ("Another sub-district" ke saath) aur "Map here" Admin app jaise ([ADMIN.md](ADMIN.md)); upar district ke naam se wapas | R1 | Test ke liye taiyar |

Har flow ke "Fail ho to" wale raaste bhi [FLOWS.md](../FLOWS.md) me hain; har round me kam se kam ek galat raasta bhi dekhna.

## 3. Is app ki khaas baatein

- Apne district ya state ke bahar ki cheez pe 404 (AC-SUPER_ADMIN-2).
- State Admin: districts aur Super Admins ki nigrani aur appointment; state ka switch Master ke paas (D-426).

## 4. Record

Record ka tareeka [COMMON.md](COMMON.md) §5 me.

| Tareekh | Release ya commit | Tester | Device aur browser | Flow ya feature | Nateeja | Bug |
| ------- | ----------------- | ------ | ------------------ | --------------- | ------- | --- |
| 2026-12-23 | Release PR #238, `472b6948` | Owner | Laptop ka terminal, `npm run live:smoke` | Live ke headers aur address | Pass: 40 / 40, Super Admin ke 10 checks. Nahi jaancha: sign-in, uske baad ke pages, aur browser ka console | — |
| 2026-12-23 | Release PR #238, `472b6948` | Claude (sign-in owner ka) | Laptop, app ka browser pane; 350 px, 898 px, 1280 px aur 1920 px, dark aur light | Sign-in, dhaancha, district, warehouse, "Delivery" card, sub-districts aur Security, sirf padhna | Pass (jitna jaancha): Maharashtra, Pune (`490`, 14 sub-districts, sab "Falls short"), Haveli (`4193`, 64 pincodes, 28 "Needs a look"). "Turn on" pe "Not ready to turn on" dono kami ke saath. Warehouse ke form me 562101 pe laal galti, 413512 (Latur) aur 560001 (data me nahi) pe peeli chetavni, 411001 pe kuch nahi; khaali form ka "Save" kuch nahi bhejta. "Change" me "Another sub-district"; hub ke card pe "Set up the hub" nahi. `/me` 200, `private, no-store`, Vercel pe `MISS`. Console me CSP ki koi rok nahi, koi aada scroll nahi. Nahi jaancha: warehouse ka save, district ka switch, "Looks right", "Change" ka save, galat password aur code, recovery code, idle ka sandesh, "Sign out", phone pe install, aur Audit ki entries | — |

## Change log

| Version | Date       | Badlav                                                             |
| ------- | ---------- | ------------------------------------------------------------------ |
| v1.0.0  | 2026-11-22 | Nayi file (D-440): flows ki list, khaas baatein aur khaali record. |
| v1.1.1 se v1.1.3 | 2026-12-22 | Super Admin app bana (`19` ST-1 aur ST-2, D-537): sign-in, dhaancha, district, warehouse, switch, sub-districts aur pincode ki jaanch ki rows; laptop ka address. "Delivery" card ki row (D-538). Naya live address (OT-36). |
| v1.1.4 se v1.1.8 | 2026-12-23 | Super Admin ke criteria ke id `AC-SUPER_ADMIN-1` se `AC-SUPER_ADMIN-5` (owner). Release #238 pe live smoke aur sign-in ke baad ka pehla round (record §4); pincode ki misaal ab data me maujood 562101. Area band karna, state ka page aur kanooni checklist ki rows (`19` ST-3 aur ST-4, D-541). |
