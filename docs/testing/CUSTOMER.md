# TESTING: Customer app

> **Status:** v1.0.12 (2026-12-29). Owner ki haath ki testing: Customer app me kya test karna hai, aur har round ka record. Saajhe niyam [COMMON.md](COMMON.md) me. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

## 1. App

- **Kis ke liye:** Customers aur Beauty Pro Buyers; roles [PRODUCT.md](../PRODUCT.md) §3.2 me.
- **Kahan khulta hai:** `https://beautinique-customer.vercel.app` (2026-12-23 se live, release PR #243). Charan 2 me sirf pincode ki jaanch aur khaali tabs (D-542).
- **Manuals:** [manuals/customer/CUSTOMER.md](../manuals/customer/CUSTOMER.md).

## 2. Kya test karna hai

Halat: `Bana nahi`, `Test ke liye taiyar` (feature bana, round baaki), `Pass` (tareekh ke saath), ya `Fail` (bug ke saath).

| Flow                 | Kya dekhna                                                           | Release | Halat               |
| -------------------- | -------------------------------------------------------------------- | ------- | ------------------- |
| [FL-1](../FLOWS.md)  | Sign-up: allowlist, 18+ ki ghoshna, data notice, email code          | R1      | Bana nahi           |
| [FL-2](../FLOWS.md)  | Sign-in ke teen raaste: password, social, email code                 | R1      | Bana nahi           |
| [FL-6](../FLOWS.md)  | Pincode ki jaanch: neeche §2.1. Waitlist charan 7 me                 | R1      | Test ke liye taiyar |
| [FL-7](../FLOWS.md)  | Cart se prepaid order: address, payment (test mode), confirmation    | R1      | Bana nahi           |
| [FL-8](../FLOWS.md)  | Delivery pe UPI wala order                                           | R1      | Bana nahi           |
| [FL-11](../FLOWS.md) | Cancel: pack se pehle poora order, item ya quantity                  | R1      | Bana nahi           |
| [FL-12](../FLOWS.md) | Return se refund: wajah, photo, nateeja                              | R1      | Bana nahi           |
| [FL-13](../FLOWS.md) | "Parcel nahi mila" ka daawa                                          | R1      | Bana nahi           |
| [FL-14](../FLOWS.md) | Reject ke baad appeal                                                | R1      | Bana nahi           |
| [FL-19](../FLOWS.md) | Review likhna: star, text, photo                                     | R1      | Bana nahi           |
| [FL-20](../FLOWS.md) | Review ki report                                                     | R1      | Bana nahi           |
| [FL-5](../FLOWS.md)  | Account delete: kya hatega, "Also delete my reviews", 7 din me wapas | R1      | Bana nahi           |

### 2.1 FL-6 aur app ka dhaancha (charan 2)

Test tabhi poora hota hai jab koi sub-district live ho (state, district aur sub-district teeno "On"). Live pe koi switch sirf test ke liye mat badlein; tab tak "Unavailable" wale raaste dekhein.

1. App kholein: server soya ho to "Starting up", phir Home, "Do we deliver to you?".
2. Live pincode: "We deliver to ...", din, "For an order placed before ...", fee aur "Free on orders of ..."; Master ki Delivery settings se milayein.
3. Jo live nahi: "Unavailable" aur "We don't deliver to ... yet"; koi bekaar button nahi.
4. Do states wala pincode: pehle "Which state is your address in?", state badalne pe jawab bhi badle.
5. Galat raaste: 5 ank, `0` se shuru, `999999`, aur network band karke "Check" ("Try again" aaye). Jawab aane se pehle doosra pincode likhein: likha hua rahe, aur "Check" usi ko pooche.
6. Header ka button doosre page pe wahi pincode dikhaye; phone pe neeche ki sheet khule, keyboard field ko na dhake, aur sheet aur keyboard ke beech peeche ka page na dikhe (browser aur install kiya app dono me); keyboard ke "Go" se keyboard band ho aur poora jawab dikhe; reload pe pincode bhool jaaye.
7. Phone pe neeche 4 tabs (Home, Orders, Cart, Account), khule tab ka nishaan sarak ke jaaye; laptop pe wahi header me.
8. Dark aur light, aur phone ka "reduce motion" chalu karke (art aur nishaan ruke rahein).
9. App install karein (Android): naam "Beautinique", icon ivory tile pe.

Har flow ke "Fail ho to" wale raaste bhi [FLOWS.md](../FLOWS.md) me hain; har round me kam se kam ek galat raasta bhi dekhna.

## 3. Is app ki khaas baatein

- Checkout har release se pehle asli Android phone pe; R1 se pehle ek baar iPhone pe checkout, install aur push (D-375).
- Address screen: pehle form; Ola ka map sirf "Find on map" ya "Use my current location" dabane pe, Ola ki suchna ki line ke saath (D-437). Laptop pe kam accuracy wali location pe pin apne aap nahi lagta (D-423).
- Payment ka screen alag page hai; payment ke baad app me wapas aana dekhna (D-407).
- Screen reader: TalkBack har release se pehle; VoiceOver R1 se pehle ek baar (D-376).

## 4. Record

Record ka tareeka [COMMON.md](COMMON.md) §5 me.

| Tareekh    | Release ya commit           | Tester | Device aur browser                                                                                                    | Flow ya feature                                                                       | Nateeja                                                                                                                                                                                                                                                                             | Bug                                                                                                                                                     |
| ---------- | --------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-23 | Release PR #243, `6cc79124` | Owner  | Laptop ka terminal, `npm run live:smoke`                                                                              | Live ke headers aur address                                                           | Pass: 50 / 50, Customer ke 10 checks                                                                                                                                                                                                                                                | —                                                                                                                                                       |
| 2026-12-23 | Release PR #243, `6cc79124` | Claude | Laptop, app ka browser pane; 995 px, dark                                                                             | §2.1 ke 1, 3 aur 5 ka hissa, sirf padhna                                              | Home khula; 411001 pe "Unavailable" aur "We don't deliver to 411001 yet" (Pune City, Pune, Maharashtra), chip "411001, Pune"; 999999 pe "We don't know the pincode 999999". Nahi jaancha: live pincode (koi sub-district live nahi), do states, network band, phone, light, install | App har page kholne pe ek bekaar error report bhejta hai (zod ka `eval` aazmana); user pe asar nahi. Fix agle release me                                |
| 2026-12-23 | Release PR #243, `6cc79124` | Owner  | Owner ka phone, browser aur install kiya app                                                                          | §2.1: phone, light theme, do states wala pincode, network band karke "Check", install | Pass, ek bug chhod ke. Nahi jaancha: live pincode (koi sub-district live nahi)                                                                                                                                                                                                      | Phone ke browser me "Check delivery" ki sheet aur keyboard ke beech browser ke neeche wale bar jitna gap; install kiye app me nahi. Fix agle release me |
| 2026-12-23 | Release PR #244, `32860222` | Claude | Laptop ka Chromium, live address; laptop ki chaudai, aur Pixel 7 jaisi screen nakli keyboard ke saath, light aur dark | Release #243 ke dono bug, live smoke, 175002 (do states)                              | Pass: paanchon pages pe koi error report nahi; sheet aur keyboard ke beech page nahi dikhta; 175002 pe pehle state poochha; `npm run live:smoke` 50 / 50. Nahi jaancha: asli phone ke browser me sheet                                                                              | —                                                                                                                                                       |
| 2026-12-23 | Release PR #244, `32860222` | Owner  | Owner ka phone, browser                                                                                               | Sheet aur keyboard ke beech ka gap (release #243 ka bug)                              | Pass: gap nahi                                                                                                                                                                                                                                                                      | —                                                                                                                                                       |
| 2026-12-26 | Release PR #247, `96965e8b` | Claude | Laptop, app ka browser pane; 576 px aur pane ki chaudai, dark | Live smoke, paanchon pages, Home ka text 576 px pe | Pass: `npm run live:smoke` 50 / 50; Home pe koi text kata ya bahar nahi; Home, Orders, Cart, Account aur Credits pe koi error report nahi, console khaali. Nahi jaancha: pincode ka "Check", phone | — |
| 2026-12-26 | Release PR #247, `96965e8b` | Owner | Owner ka phone | Pincode ka "Check" | Pass (owner ne bataya). Nahi jaancha: live pincode (koi sub-district live nahi) | — |
| 2026-12-27 | Release PR #249, `3b4edc3f` | Claude | Laptop, app ka browser pane, dark | Live smoke, paanchon pages kholna | Pass: `npm run live:smoke` 50 / 50; Home, Orders, Cart, Account aur Credits khule, console khaali, koi error report nahi. Nahi jaancha: pincode ka "Check", phone | — |
| 2026-12-28 | Release PR #252, `7d359aeb` | Claude | Laptop, app ka browser pane, dark | Live smoke, paanchon pages kholna | Pass: Home, Orders, Cart, Account aur Credits khule, console khaali, koi error report nahi. Nahi jaancha: pincode ka "Check", phone | — |
| 2026-12-28 | Release PR #255, `70153e80` | Claude (smoke owner ka) | Laptop, app ka browser pane, dark | Live smoke, paanchon pages kholna | Pass: smoke me 0 fail; Home, Orders, Cart, Account aur Credits khule, console khaali, koi error report nahi. Nahi jaancha: pincode ka "Check", phone | — |
| 2026-12-29 | Release PR #257, `6ca49a83` | Claude | Laptop, Chrome aur app ka browser pane, dark | Live smoke, paanchon pages kholna, aur pincode ka "Check" | Pass: smoke 50 / 50; Home, Orders, Cart, Account aur Credits khule, console khaali, har page ne sirf `/wake` bulaya, koi error report nahi. 415501 pe "Unavailable" aur "We don't deliver to 415501 yet", jab Koregaon aur Satara "On" the par Maharashtra "Off". Nahi jaancha: live pincode, phone | — |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                      |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0           | 2026-11-22 | Nayi file (D-440): flows ki list, khaas baatein aur khaali record.                                                                                                                                                                                                                          |
| v1.0.1 se v1.0.5 | 2026-12-23 | FL-6 ki jaanch aur app ka dhaancha test ke liye taiyar: §2.1 (D-542). App live (release PR #243); live smoke aur pehla live round §4 me. Owner ka phone wala round, aur sheet aur keyboard ke beech ke gap ka bug. Release #244 pe dono bug ki dobara jaanch, owner ke phone pe bhi: theek. |
| v1.0.6           | 2026-12-24 | §2.1: jawab aane se pehle doosra pincode.                                                                                                                                                                                                                                                   |
| v1.0.7 se v1.0.8 | 2026-12-26 | Release #247 pe live ka round (record §4). Owner ke phone pe pincode ka "Check" Pass. |
| v1.0.9           | 2026-12-27 | Release #249 pe live ka round (record §4).                                            |
| v1.0.10 se v1.0.11 | 2026-12-28 | Release #252 pe live ka round (record §4). Release #255 pe bhi. |
| v1.0.12 | 2026-12-29 | Release #257 pe live ka round (record §4). |
