# TESTING: Master app

> **Status:** v1.0.11 (2026-12-14). Owner ki haath ki testing: Master app me kya test karna hai, aur har round ka record. Saajhe niyam [COMMON.md](COMMON.md) me. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

## 1. App

- **Kis ke liye:** Owner aur governance; roles [PRODUCT.md](../PRODUCT.md) §3.2 me.
- **Kahan khulta hai:** live `https://beautinique-master.vercel.app` pehle deploy ke baad ([OWNER_TASKS.md](../OWNER_TASKS.md) OT-27). Laptop pe `npm run dev -w @beautinique/app-master` (`http://127.0.0.1:3005`), saath me containers aur `npm run dev -w @beautinique/service-gateway`.
- **Manuals:** is app ke roles ke manuals [manuals/](../manuals/README.md) me.

## 2. Kya test karna hai

Halat: `Bana nahi`, `Test ke liye taiyar` (feature bana, round baaki), `Pass` (tareekh ke saath), ya `Fail` (bug ke saath).

| Flow                 | Kya dekhna                                   | Release | Halat     |
| -------------------- | -------------------------------------------- | ------- | --------- |
| [FL-3](../FLOWS.md)  | Staff ka sign-in aur bada kaam               | R1      | Test ke liye taiyar (sign-in, setup, recovery codes, idle; laptop ki ghadi 40 minute aage karke sign-in: session bana rahe aur chetavni 28 minute pe, D-507; bada kaam apne features ke saath). E2E `e2e/flows/fl-03-staff-sign-in.spec.ts`, laptop pe hara (10 / 10, ghadi 40 minute aage wala case bhi, 2026-12-13; sign-in ke baad Ops page ke saath bhi 10 / 10, 2026-12-14) |
| Pehla Master aur authenticator (D-488, D-491) | Laptop ka `npm run identity:master -w @beautinique/service-identity -- setup <email>` (setup code sirf terminal me), setup code se password, authenticator app ka QR aur 10 recovery codes; sign-in ka doosra kadam; wahi code dobara nahi chalta; recovery code ek baar; step-up (5 minute) ke bina bada kaam 403; sign-in ki rok ke dauran step-up aur naye recovery codes sahi code pe bhi mana (D-182); naye recovery codes; password reset (email code aur authenticator); doosre staff ka authenticator reset (apna nahi) aur uske setup code se naya; `renew` aur break-glass `reset`. Screens par saajhi jaanch [COMMON.md](COMMON.md) §3 niyam 8 | R1 | Test ke liye taiyar (Master app me juda, D-505) |
| [FL-6](../FLOWS.md)  | State ka switch aur live                     | R1      | Bana nahi |
| [FL-18](../FLOWS.md) | Payout batch ki manzoori (doosre account se) | R1      | Bana nahi |
| Ops page (D-508) | `/` pe khule alerts, aaj ke jaag (boot aur pehla pass, version), aakhri backup ka din (8 din se purana laal) aur uska form (aage ka din 422, har darj audit me), har service ka card (ticker, roz ke kaam aur unka aakhri din, dead letters, failed timers); ek service band ho to us card pe "Not answering" aur baaki page chale; "Retry" sirf ConfirmDialog ke baad, audit me naam ke saath, dobara pe "nothing to retry"; Head of Operations jaisa bina backup permission wala form nahi dekhe | R1 | Test ke liye taiyar (unit aur integration tests hare; live baaki) |
| Owner ke alerts (D-483, D-508) | Inbox: Ops aur Security tabs aur "All" ya "Open" address me, row khulte hi "read" aur ghanti ki ginti ghate, "Load more"; ghanti har minute sirf dikhte tab me; "Alerts on this device": "Turn on" pe hi browser ki ijazat, "Send test push" (ghante me 6), "Turn off" pehle poochhe; push me sirf gambhirta aur "Master app kholein", notification pe click Inbox khole; iPhone pe Home Screen se; gambhirta 1 pe email (link aur detail nahi), roz ka test push, raat me gambhirta 2 ka push nahi | R1 | Test ke liye taiyar (unit tests hare; asli phone aur laptop ke browser pe push baaki) |
| Phone pe install (D-042, DS-5.9) | Android ke Chrome me "Install app", iPhone ke Safari me Share aur "Add to Home Screen": icon ink tile pe "B" (Android ke gol ya chaukor aakaar me bhi poora dikhe), naam "BQ Master", kholne pe ink rang aur browser ki patti nahi; browser tab me rose tile pe "B"; push ke notification me app ka icon aur Android ke status bar me "B" ka aakaar | R1 | Test ke liye taiyar (files aur unka test bane; asli phone pe baaki) |
| Audit ki entries (D-486) | Filters (kaun, kya, kab), page dar page, din ki khidki, chunk me gaye purane din bhi milte hain; bina permission 403 | R1 | Bana nahi (backend bana, screen baaki) |
| Security events (D-487) | Apni list, filters aur page; bina permission 403 | R1 | Bana nahi (backend bana, screen baaki) |
| Request logs (D-493) | Filters, page, din ki khidki; bina permission 403 | R1 | Bana nahi (backend bana, screen baaki) |

Har flow ke "Fail ho to" wale raaste bhi [FLOWS.md](../FLOWS.md) me hain; har round me kam se kam ek galat raasta bhi dekhna.

## 3. Is app ki khaas baatein

- Kill switches (sign-up, sign-in, checkout, uploads, payouts, sab sessions band): har ek dobara code ke saath aur app me saaf sandesh (SR-009).
- Authenticator reset (D-200) aur grants ka har badlav dobara code ke saath.
- Master ke paas koi "decide" permission nahi; approvals ka koi bypass nahi dikhna chahiye (SR-037).

## 4. Record

Record ka tareeka [COMMON.md](COMMON.md) §5 me.

| Tareekh | Release ya commit | Tester | Device aur browser | Flow ya feature | Nateeja | Bug |
| ------- | ----------------- | ------ | ------------------ | --------------- | ------- | --- |

## Change log

| Version | Date       | Badlav                                                             |
| ------- | ---------- | ------------------------------------------------------------------ |
| v1.0.0  | 2026-11-22 | Nayi file (D-440): flows ki list, khaas baatein aur khaali record. |
| v1.0.1 | 2026-12-03 | Owner ke alerts ki row: kya dekhna, backend bana, screen baaki (D-483). |
| v1.0.2 | 2026-12-09 | Pehla Master aur authenticator ki row: kya dekhna, backend bana, screen baaki (D-491). |
| v1.0.3 | 2026-12-11 | Pehla Master aur authenticator ki row me rok ke dauran step-up aur naye recovery codes (QA review, D-182). |
| v1.0.4 se v1.0.5 | 2026-12-12 | Audit entries, security events aur request logs ke read ki rows; pehle Master ki poori command (QA review Step 3). Pehla Master aur authenticator: screens bani (D-504), app me judna baaki. |
| v1.0.6 se v1.0.9 | 2026-12-13 | App ka URL aur laptop pe kholna; FL-3 aur pehla Master test ke liye taiyar (Master app, D-505). FL-3 ka E2E laptop pe hara. FL-3 me device ki aage chalti ghadi ki jaanch, haath se aur E2E me (D-507). FL-3 ka E2E laptop pe 10 / 10. |
| v1.0.10 se v1.0.11 | 2026-12-14 | Ops page ki nayi row, aur owner ke alerts ki row me Inbox aur is device ke alerts; dono test ke liye taiyar (D-508). FL-3 ka E2E Ops page ke saath 10 / 10. Phone pe install ki row (DS-5.9). |
