# TESTING: Support Desk app

> **Status:** v1.0.1 (2026-12-29). Owner ki haath ki testing: Support Desk app me kya test karna hai, aur har round ka record. Saajhe niyam [COMMON.md](COMMON.md) me. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

## 1. App

- **Kis ke liye:** Support, grievance aur salah ki team; roles [PRODUCT.md](../PRODUCT.md) §3.2 me.
- **Kahan khulta hai:** laptop pe `npm run dev -w @beautinique/app-support-desk` (`http://127.0.0.1:3006`), saath me containers aur `npm run dev -w @beautinique/service-gateway`. Live `https://beautinique-support-desk.vercel.app`, `21` ST-1 ki release ke baad ([OWNER_TASKS.md](../OWNER_TASKS.md) OT-47).
- **Kaun sign in karta hai:** abhi sirf owner ka Master account (D-550); support ke apne role charan 8 aur 10 me.
- **Manuals:** is app ke roles ke manuals [manuals/](../manuals/README.md) me.

## 2. Kya test karna hai

Halat: `Bana nahi`, `Test ke liye taiyar` (feature bana, round baaki), `Pass` (tareekh ke saath), ya `Fail` (bug ke saath).

| Flow                 | Kya dekhna                                              | Release | Halat     |
| -------------------- | ------------------------------------------------------- | ------- | --------- |
| [FL-3](../FLOWS.md)  | Staff ka sign-in, authenticator, naye recovery codes pe dobara code | R1      | Test ke liye taiyar |
| Master ke account se sign-in (D-550, D-505) | `/sign-in` pe "Sign in to Support Desk", badi screen pe baayein panel ("Every complaint gets an answer.") aur form ke neeche "Beautinique Support Desk is only at beautinique-support-desk.vercel.app"; galat password aur galat code pe sandesh; code ki jagah recovery code; sign-in ke baad tab ka naam "Home · Support Desk" | R1 | Test ke liye taiyar |
| Doosre role ka account (D-545 niyam 5) | Admin, Super Admin ya State Admin ke apne account se: sahi password aur code ke baad "This account has no role in this app.", koi page nahi khulta | R1 | Test ke liye taiyar |
| Home (D-550 niyam 2) | "Welcome", aapka email, aur "Your session" card: session kab tak (India ka samay) aur "Security" ki link; 350 px se 1920 px, dark theme | R1 | Test ke liye taiyar |
| Dhaancha (D-550) | Sidebar me sirf "Home" aur "Security", Help aur Credits Account menu me; Inbox aur ghanti nahi; `/help` (Home, Security, sign-in ki dikkat me "Ask the Master to reset your authenticator"), `/credits`, galat address pe "Not found" | R1 | Test ke liye taiyar |
| Session, idle aur "My devices" (D-181, D-535) | 28 minute 30 second bina kaam ke "Are you still there?"; Security pe Support Desk apni alag row me; baaki jaanch [MASTER.md](MASTER.md) ki "My devices" row jaisi | R1 | Test ke liye taiyar |
| Live ke headers aur address (SR-002, SR-005, SR-103) | `npm run live:smoke` me Support Desk ki saari rows; live pe `/.well-known/security.txt` | R1 | Test ke liye taiyar |
| Phone pe install (D-042, DS-5.9) | "Install app" ya "Add to Home Screen": naam "BQ Support", kholne pe browser ki patti nahi | R1 | Test ke liye taiyar |
| [FL-12](../FLOWS.md) | Return ki manzoori ya reject, seema ke andar            | R1      | Bana nahi |
| [FL-13](../FLOWS.md) | "Parcel nahi mila" ke daawe ka faisla                   | R1      | Bana nahi |
| [FL-14](../FLOWS.md) | Appeal ka faisla (Support Lead, jisne reject nahi kiya) | R1      | Bana nahi |

Har flow ke "Fail ho to" wale raaste bhi [FLOWS.md](../FLOWS.md) me hain; har round me kam se kam ek galat raasta bhi dekhna.

## 3. Is app ki khaas baatein

- Support Agent ki seema misaal ₹2,000 ek maamla aur ₹10,000 din; upar Support Lead (D-188).
- Wahi faisla do baar submit ho to ek hi refund (AC-SUPPORT-8).

## 4. Record

Record ka tareeka [COMMON.md](COMMON.md) §5 me.

| Tareekh | Release ya commit | Tester | Device aur browser | Flow ya feature | Nateeja | Bug |
| ------- | ----------------- | ------ | ------------------ | --------------- | ------- | --- |

## Change log

| Version | Date       | Badlav                                                             |
| ------- | ---------- | ------------------------------------------------------------------ |
| v1.0.0  | 2026-11-22 | Nayi file (D-440): flows ki list, khaas baatein aur khaali record. |
| v1.0.1  | 2026-12-29 | `21` ST-1 (D-550): kahan khulta hai, kaun sign in karta hai, aur sign-in, Home, dhaancha, session, live headers aur install ki rows. |
