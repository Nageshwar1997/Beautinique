# TESTING: Admin app

> **Status:** v1.1.11 (2026-12-23). Owner ki haath ki testing: Admin app me kya test karna hai, aur har round ka record. Saajhe niyam [COMMON.md](COMMON.md) me. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

## 1. App

- **Kis ke liye:** Marketplace ki teams aur sub-district ke Admins; roles [PRODUCT.md](../PRODUCT.md) §3.2 me.
- **Kahan khulta hai:** live `https://beautinique-admin.vercel.app`. Laptop pe `npm run dev -w @beautinique/app-admin` (`http://127.0.0.1:3003`), saath me containers aur `npm run dev -w @beautinique/service-gateway`.
- **Kaun sign in karta hai:** charan 2 me owner ka Master account (wahi authenticator); Admin ke apne roles aur sub-district charan 3 me (D-527).
- **Manuals:** is app ke roles ke manuals [manuals/](../manuals/README.md) me.

## 2. Kya test karna hai

Halat: `Bana nahi`, `Test ke liye taiyar` (feature bana, round baaki), `Pass` (tareekh ke saath), ya `Fail` (bug ke saath).

| Flow                 | Kya dekhna                                                         | Release | Halat     |
| -------------------- | ------------------------------------------------------------------ | ------- | --------- |
| [FL-3](../FLOWS.md)  | Staff ka sign-in, authenticator, bada kaam pe dobara code          | R1      | Test ke liye taiyar |
| Master ke account se sign-in (D-527, D-505) | `/sign-in` pe "Sign in to Admin", badi screen pe baayein Admin ka panel ("Your sub-district, in one place.") aur form ke neeche "Beautinique Admin is only at beautinique-admin.vercel.app"; Master ka email, password aur authenticator ka code; galat password aur galat code pe sandesh; code ki jagah recovery code; sign-in ke baad tab ka naam "Choose a sub-district · Admin" | R1 | Test ke liye taiyar |
| Dhaancha (D-532, D-534) | Sidebar me sirf "Sub-district" aur Security, Help aur Credits Account menu me; inbox ki ghanti nahi; `/help` (Sub-district, Security, sign-in ki dikkat me "Ask the Master to reset your authenticator", app ka address), `/credits`, galat address pe "Not found"; 350 px se 1920 px tak aur dark theme me | R1 | Test ke liye taiyar |
| Session aur idle (D-181, D-507) | 28 minute 30 second bina kaam ke "Are you still there?", "Stay signed in" se session chale; Security pe naye recovery codes dobara code ke saath; Account menu se "Sign out" | R1 | Test ke liye taiyar |
| My devices (D-533, D-535) | Security pe sabse upar: Admin aur Master dono khule hon to dono alag rows me, yahi session "This device"; Master ki row ka "Sign out" Master ke tab ko agle kaam pe sign-in pe le jaaye, sandesh ke saath; baaki jaanch [MASTER.md](MASTER.md) ki "My devices" row jaisi | R1 | Test ke liye taiyar |
| Live ke headers aur address (SR-002, SR-005, SR-103) | Live pe `/.well-known/security.txt` (GitHub ki private report), CSP aur `frame-ancestors 'none'`, `/api` Admin ke raaste gateway tak; Render pe seedha `/api` 403; `npm run live:smoke` me Admin bhi | R1 | Pass (2026-12-22) |
| Phone pe install (D-042, DS-5.9) | Android ke Chrome me "Install app", iPhone ke Safari me "Add to Home Screen": ink tile pe "B", naam "BQ Admin", kholne pe browser ki patti nahi; browser tab me rose tile pe "B" | R1 | Test ke liye taiyar |
| Sub-district chunna (D-534 niyam 1) | `/` pe "Choose a sub-district": state, district, sub-district; har list me search; upar "All states" aur state ke naam se wapas; Back; sub-district ke page pe "Change" se wapas usi district pe; galat code wale address pe "Not found" | R1 | Test ke liye taiyar |
| [FL-6](../FLOWS.md) hub aur switch (D-529, D-534) | `/sub-districts/<code>` pe "Hub" card: bina hub ke "Turn on" pe "Not ready to turn on" aur har kami; "Set up the hub" me galat pincode, phone, email aur wahi email do baar pe galti; save ke baad record aur log; staff kam ho to "Hub Operations 0/1" jaisi kami; "Turn on" aur "Turn off" (wajah, phir code) aur "On" par "Not live" jab tak district aur state on nahi; "Turn off" pe "Closing" ("No open orders or returns here." aur kab "Off" hoga), "Keep it open" se wapas "On", aur 30 minute baad khud "Off" (D-541); code na dene pe form jaisa ka taisa; Master ke Audit me `logistics.area.switched`, `logistics.area.closed` aur `logistics.hub.saved` | R1 | Test ke liye taiyar |
| Hub ka pincode (D-537 niyam 5) | Hub ke form me: doosre state ka pincode likhte hi laal sandesh, aur "Save" pe field pe galti, save nahi; doosre sub-district ka, ya jo data me nahi, us pe peeli chetavni aur save chalta hai | R1 | Test ke liye taiyar |
| "Delivery" card (D-538 niyam 1) | `/sub-districts/<code>` pe "Hub" ke neeche: abhi ke order ka din, chhe settings, har value ke saath "From India", "From Maharashtra", "From Pune" ya "Set here"; koi button nahi; Master me fee badalne ke baad "Refresh" pe nayi value | R1 | Test ke liye taiyar |
| Pincodes (D-531, D-534 niyam 3 aur 4, D-536) | "Needs a look" ki ginti; "Looks right" ek click, bina code; "All" me usi row pe "Look again" se nishaan aur ginti wapas, bina code, aur ek hi sub-district wale pincode pe ye button nahi; Audit me `logistics.pincode.lookedRight` aur `logistics.pincode.lookAgain`; "Change" me naya sub-district chunte hi asar, phir wajah aur code; row pe "Chosen by an Admin"; doosre live sub-district ka pincode ho to "... serves it now: its Admin can move it." (owner ke Master account ko phir bhi "Change"); "Another sub-district" me district, phir sub-district; Audit me purani aur nayi value | R1 | Test ke liye taiyar |
| No mapping (D-531 niyam 3 aur 4) | Doosra tab: state ke bina mapping wale pincodes, "Map here" (wajah aur code), phir pincode "Pincodes" me. 2026-12-23 ke import (D-540) ke baad Maharashtra ki list me 95 pincodes hone chahiye (pehle ek bhi nahi tha), jinme Pune district ke 13: 413802 (Kurkumbh), 412410 (Belha), 410302 (Khandala), 410517 (Pargaon Tarfe Ala), 411071 (Bavdhan), 411081 (Charholi) aur 7 delivery centre 411074 se 411080. Kurkumbh, Belha aur Khandala ko Daund, Junnar aur Mawal pe map karke jaanch | R1 | Test ke liye taiyar |
| [FL-15](../FLOWS.md) | Seller ki manzoori (Seller Ops), reject aur appeal alag account se | R1      | Bana nahi |
| [FL-16](../FLOWS.md) | Listing ki jaanch (category ke hisaab se), INCI list               | R1      | Bana nahi |
| [FL-20](../FLOWS.md) | Review ki moderation ki queue: report, chhupana, wapas dikhana     | R1      | Bana nahi |

Har flow ke "Fail ho to" wale raaste bhi [FLOWS.md](../FLOWS.md) me hain; har round me kam se kam ek galat raasta bhi dekhna.

## 3. Is app ki khaas baatein

- Staff session 30 minute bina kaam pe band; 28 minute pe chetavni (D-181, AC-ADMIN-6).
- Customer ki jaankari chhupi; "Show details" pe wajah aur audit (AC-ADMIN-4).
- Synonyms, HSN table aur hub ka switch sirf haq wala badle, bina deploy (AC-ADMIN-5).

## 4. Record

Record ka tareeka [COMMON.md](COMMON.md) §5 me.

| Tareekh | Release ya commit | Tester | Device aur browser | Flow ya feature | Nateeja | Bug |
| ------- | ----------------- | ------ | ------------------ | --------------- | ------- | --- |
| 2026-12-22 | Release PR #227, `64ed2d0` | Claude (sign-in owner ka) | Laptop, app ka browser; 1128 px aur 375 px, dark | Sign-in, sub-district chunna, Hub card, Pincodes aur No mapping, sirf padhna | Pass: Maharashtra, Pune, Haveli (`4193`, 64 pincodes, 28 "Needs a look"); "Not ready to turn on"; "Change" ka dialog khula aur bina save band; phone ki chaudai pe cards, koi aada scroll nahi. Hub banana, "Looks right", "Change" ka save, "Map here" aur switch live pe nahi chalaye (asli data badalta) | — |
| 2026-12-22 | Release PR #230, `febdc839` | Claude aur owner | Laptop, app ka browser pane, dark | "Look again" aur "My devices" | Pass (jitna jaancha): owner ne 431806 pe "Look again" dabaya, "Needs a look" wapas aur ginti 3. "My devices" me Admin aur Master alag rows me; Master ki row ka "Sign out" ek click me, row turant hati, aur page dobara kholne pe bhi nahi. Nahi jaancha: "Sign out of all other devices", phone, aur Audit ki entries | — |

## Change log

| Version | Date       | Badlav                                                             |
| ------- | ---------- | ------------------------------------------------------------------ |
| v1.0.0  | 2026-11-22 | Nayi file (D-440): flows ki list, khaas baatein aur khaali record. |
| v1.1.1 | 2026-12-21 | Admin app bana (`18-app-admin` ST-1, D-532): Master ke account se sign-in, Home aur dhaancha, session, live ke headers aur phone pe install ki rows; laptop ka address. |
| v1.1.2 se v1.1.8 | 2026-12-22 | `18` ST-2 (D-534): sub-district chunna, hub aur switch, pincodes aur no mapping ki rows; Home ki row hati. Release #227 pe live ka pehla round: padhne wale hisse aur headers Pass. Pincodes ki row me "Look again" (D-536). "My devices" ki row (D-535). Release #230 pe "Look again" aur "My devices" live (record §4). Hub ke pincode ki jaanch ki row (D-537 niyam 5). "Delivery" card ki row (D-538). |
| v1.1.9 se v1.1.11 | 2026-12-23 | "No mapping" ki row me Pune district ke 13 pincodes jo naye import se aaye (D-540, OT-38). Hub ke switch ki row me "Closing" aur "Keep it open" (D-541). |
