# TESTING: Seller app

> **Status:** v1.0.1 (2026-12-29). Owner ki haath ki testing: Seller app me kya test karna hai, aur har round ka record. Saajhe niyam [COMMON.md](COMMON.md) me. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

## 1. App

- **Kis ke liye:** Sellers ki team aur Unibelle ki team; roles [PRODUCT.md](../PRODUCT.md) §3.2 me.
- **Kahan khulta hai:** laptop pe `npm run dev -w @beautinique/app-seller` (`http://127.0.0.1:3002`), saath me containers aur `npm run dev -w @beautinique/service-gateway`. Live abhi nahi (OT-48); address `https://beautinique-seller.vercel.app` hoga.
- **Kaun sign in karta hai:** jo seller khud account banaye, allowlist ke email se (D-551). Staff ka account yahan nahi chalta. Test ke liye apna `+seller` jaisa email.
- **Manuals:** is app ke roles ke manuals [manuals/](../manuals/README.md) me.

## 2. Kya test karna hai

Halat: `Bana nahi`, `Test ke liye taiyar` (feature bana, round baaki), `Pass` (tareekh ke saath), ya `Fail` (bug ke saath).

| Flow                 | Kya dekhna                                                                     | Release | Halat     |
| -------------------- | ------------------------------------------------------------------------------ | ------- | --------- |
| Sign-up (FL-15 kadam 1, D-551, AC-IDENTITY-11) | `/sign-in` se "Create your account": bina tick ke galti dono tick pe; "Data notice" naye tab me khule aur us pe click se tick na lage; allowlist se bahar ka email pe "This is a demo store..."; code email me, galat code pe galti, sahi pe QR; "Create my account", 10 recovery codes, phir sign-in email bhare hue. Doosre browser me wahi code na chale. "Resend code" pe purana code band. Form ke neeche demo ki line | R1 | Test ke liye taiyar |
| Pehle se bana account (SR-019) | Usi email se dobara sign-up: page bilkul wahi, par email me code ki jagah "You already have a Seller account"; kuch badle nahi, purana sign-in chale | R1 | Test ke liye taiyar |
| Din ki seema (SR-092) | Ek inbox (`+` wale saare naam milake) pe din me 3 codes: chauthe pe button pe ulti ginti; "Forgot password?" ka code phir bhi aaye | R1 | Test ke liye taiyar |
| Kill switch "Sign-ups" (SR-009) | Master me "Pause sign-ups": `/sign-up` pe form ki jagah "New sign-ups are paused.", beech ke kadam pe bhi; sign-in chalta rahe; "Resume" ke baad form wapas | R1 | Test ke liye taiyar |
| Sign-in (FL-3 jaisa, D-184) | "Email" (na ki "Work email"), password, authenticator ka code; recovery code; reset. Staff ka account yahan aur seller ka staff app me: wahi "galat" jawab | R1 | Test ke liye taiyar |
| Home aur dhaancha (D-551 niyam 6) | "Welcome", email, "Your session" card (30 din tak, "7 days" wali baat); sidebar me sirf "Home" aur "Security", Help aur Credits Account menu me; `/help` me "Your data" se Data notice; galat address pe "Not found"; 350 px se 1920 px, dark theme | R1 | Test ke liye taiyar |
| Data notice (D-255) | `/data-notice` bina sign-in khule: "DUMMY", version aur tareekh, "No licensed lawyer has checked this text yet.", 16 hisse, upar ki list se har hisse pe pahunche | R1 | Test ke liye taiyar |
| Khoya authenticator (D-551 niyam 5) | Master ke Staff ke "Sellers" se reset, phir `/setup` pe token se naya password aur authenticator; purana session band, purana authenticator na chale | R1 | Test ke liye taiyar |
| Live ke headers aur address (SR-002, SR-005, SR-103) | `npm run live:smoke` me Seller ki saari rows; live pe `/.well-known/security.txt` | R1 | Test ke liye taiyar |
| Phone pe install (D-042, DS-5.9) | "Install app" ya "Add to Home Screen": naam "BQ Seller", kholne pe browser ki patti nahi | R1 | Test ke liye taiyar |
| [FL-15](../FLOWS.md) | Seller onboarding (account ke baad): brand ka saboot, dastavez, seller ka block, agreement, bank | R1      | Bana nahi |
| [FL-16](../FLOWS.md) | Listing se live: variants, shade, HSN, MRP aur daam, ingredients, claims       | R1      | Bana nahi |
| [FL-17](../FLOWS.md) | Maal warehouse me: maal bhejne ki suchna, receiving ka farak                   | R1      | Bana nahi |
| [FL-18](../FLOWS.md) | Payout: har line ki halat, statement aur CSV                                   | R1      | Bana nahi |

Har flow ke "Fail ho to" wale raaste bhi [FLOWS.md](../FLOWS.md) me hain; har round me kam se kam ek galat raasta bhi dekhna.

## 3. Is app ki khaas baatein

- Account Owner, Finance aur maal, daam ya bank ke haq wale users pe authenticator zaroori (D-184).
- Bank khaata badalne pe dobara code, aur naye khaate pe misaal 72 ghante payout nahi (D-190).
- Unibelle ka account bhi baaki sellers jaisa; uski listing ki jaanch Unibelle ka staff nahi karta (D-031, D-271).

## 4. Record

Record ka tareeka [COMMON.md](COMMON.md) §5 me.

| Tareekh | Release ya commit | Tester | Device aur browser | Flow ya feature | Nateeja | Bug |
| ------- | ----------------- | ------ | ------------------ | --------------- | ------- | --- |

## Change log

| Version | Date       | Badlav                                                             |
| ------- | ---------- | ------------------------------------------------------------------ |
| v1.0.0  | 2026-11-22 | Nayi file (D-440): flows ki list, khaas baatein aur khaali record. |
| v1.0.1  | 2026-12-29 | `17` ST-1 (D-551): kahan khulta hai, aur sign-up, sign-in, Home, Data notice, khoya authenticator, live headers aur install ki rows. |
