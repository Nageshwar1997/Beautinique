# TESTING: Seller app

> **Status:** v1.0.3 (2026-12-30). Owner ki haath ki testing: Seller app me kya test karna hai, aur har round ka record. Saajhe niyam [COMMON.md](COMMON.md) me. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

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
| Home aur dhaancha (D-551 niyam 6) | "Welcome", email, "Your session" card (30 din tak, "7 days" wali baat); sidebar me "Home", "Inbox" aur "Security", header me ghanti, Help aur Credits Account menu me; `/help` me "Your data" se Data notice; galat address pe "Not found"; 350 px se 1920 px, dark theme | R1 | Test ke liye taiyar |
| Data notice (D-255) | `/data-notice` bina sign-in khule: "DUMMY", version aur tareekh, "No licensed lawyer has checked this text yet.", 17 hisse ("Your business and its documents" bhi), upar ki list se har hisse pe pahunche | R1 | Test ke liye taiyar |
| Khoya authenticator (D-551 niyam 5) | Master ke Staff ke "Sellers" se reset, phir `/setup` pe token se naya password aur authenticator; purana session band, purana authenticator na chale | R1 | Test ke liye taiyar |
| Live ke headers aur address (SR-002, SR-005, SR-103) | `npm run live:smoke` me Seller ki saari rows; live pe `/.well-known/security.txt` | R1 | Test ke liye taiyar |
| Phone pe install (D-042, DS-5.9) | "Install app" ya "Add to Home Screen": naam "BQ Seller", kholne pe browser ki patti nahi | R1 | Test ke liye taiyar |
| Onboarding ki shuruaat (FL-15, D-552 niyam 3 aur 7) | Pehle sign-in pe Home pe "Before you start": notice, "Beautinique is a demo", khaali tick; bina tick ke "Tick this to go on."; "Agree and start" ke baad "Your application to sell": paanch hisse "To do", "0 of 5 parts done", aur wo tareekh jab bina chhue delete hogi | R1 | Test ke liye taiyar |
| Hisson ke pages (D-552 niyam 3 se 5) | Har hissa apne page pe, kisi bhi kram me, apne "Save" ke saath; khaali Save pe har field ke paas wajah; reload pe sab wahi. GST: sirf khule warehouse wale states, "Make a dummy GSTIN", asli jaisa GSTIN mana; koi warehouse khula na ho to "Beautinique has no warehouse open yet.". Bina Save ke page chhodne pe sawal | R1 | Test ke liye taiyar |
| Dastavez (D-552 niyam 8, D-193) | PDF (10 MB tak), JPEG, PNG ya WebP (5 MB tak): progress, "Cancel", "Try again", "Remove" pe sawal; galat type aur bada file turant mana; internet band karke "Try again"; "Download"/"Open" ki link 5 minute baad band. Master me "Pause uploads" pe button band aur wajah. **Sirf nakli dastavez** | R1 | Test ke liye taiyar |
| Do tab (D-552 niyam 3) | Ek hissa do tab me: pehle me Save, phir doosre me: "This was changed..." aur "Load the new values"; doosre tab ka likha hua Save nahi hota | R1 | Test ke liye taiyar |
| Agreement (D-552 niyam 6) | Text, version, "DUMMY"; do khaali tick (agreement aur undertaking), dono zaroori; baad me "You agreed to version ..." | R1 | Test ke liye taiyar |
| Bhejna aur wapas lena (D-552 niyam 3) | Paanchon "Done" pe "Review and send": poori application ek page pe, "Send my application"; phir har hissa sirf padhne ka; Home pe "Take it back" se phir draft, sab bhara hua | R1 | Test ke liye taiyar |
| Wapas aayi aur manzoor (D-552 niyam 11) | Sirf galat hissa, wajah, note aur tareekh; jaanchne wale ka naam kahin nahi; theek karke phir bhejna; manzoor pe "You are approved". Jawab Admin app me Seller Ops ke account se | R1 | Test ke liye taiyar |
| Appeal (D-553 niyam 6) | Wapas aayi application pe "Appeal": 10 akshar se kam ya link pe galti; bhejne ke baad "Your appeal is with Seller Ops", form ke hisse sirf padhne ke; "Take the appeal back" ke baad form khule par "Appeal" dobara nahi; Lead ne jawab rakha to "The answer stays after your appeal" aur note; kuch badalne ke baad "Appeal" na dikhe | R1 | Test ke liye taiyar |
| Dukaan (D-553 niyam 7) | Manzoori ke baad Home pe "Your store": business, brand, tareekh aur har state ka GSTIN; pehle "It is being opened" dikhe to page khud badle, bina dobara sign-in | R1 | Test ke liye taiyar |
| Naya state (D-553 niyam 10) | Doosre state me warehouse chalu ho: Home pe "Sell from more states" turant, aur Inbox me khabar agli subah 9 ke baad, ek hi baar. State ka page: GSTIN aur certificate, "Send to Seller Ops", "Take it back"; wapas aaye to wajah aur dobara bhejna; approve pe dukaan me | R1 | Test ke liye taiyar |
| Inbox aur emails (D-553 niyam 8 aur 9) | Application ka jawab, appeal ka jawab aur naye state ka jawab: Inbox me turant, ghanti pe ginti, padhne pe ghate; email 9:00 am se 9:00 pm ke beech, usme sirf nateeja aur hisson ke naam, note aur link nahi | R1 | Test ke liye taiyar |
| [FL-15](../FLOWS.md) ka bacha hissa | Seller ka staff (charan 4), bank (charan 12) | R1      | Bana nahi |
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
| v1.0.2 se v1.0.3 | 2026-12-30 | `17` ST-2 (D-552): onboarding ki rows; Data notice ke 17 hisse. Appeal, dukaan, naya state, Inbox aur emails ki rows (D-553); wapas aayi aur manzoor ab haath se. |
