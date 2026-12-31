# MANUAL: Seller Ops Executive (Admin app)

> **Status:** v1.0.0 (2026-12-30). Is role ke bane features ko kaise use karein.

## Role

Poore desh ki ek team: jo bechna chahta hai uski application, dastavez aur har state ka GSTIN dekhna, aur jawab dena ([PRODUCT.md](../../PRODUCT.md) §3.2). Appeal ka jawab [Lead](SELLER_OPS_LEAD.md) deta hai.

## Shuru kaise karein

- **App kahan khulta hai:** laptop pe `npm run dev -w @beautinique/app-admin` se `http://127.0.0.1:3003`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`). Live pe ye role charan 4 ki pehli release ke baad.
- **Kaun sign in karta hai:** Master ke invite se bana account ([COMMON.md](../COMMON.md#pehli-baar-account-staff)). Role poore desh ka hai, isliye koi jagah nahi. Role khatam hone se 30 din pehle email aata hai; aage badhane ke liye Master se kahein.
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Sign-in ke baad seedha "Sellers" khulta hai.

## Features

### Sellers ki list

- **Kab kaam aata hai:** har roz ka pehla page (`/sellers`, sidebar me "Sellers", jawab ka intezaar karne walon ki ginti ke saath).
- **Kadam:**
  1. "To check": jo jaanch ka intezaar karti hain, sabse purani upar. Har row me business, brand (apna ya distributor), kab bheji aur kitne din se.
  2. "Late": 3 din se zyada intezaar (din Master badal sakta hai). Pehle inhe lein.
  3. "Appeals" (Lead ke liye), "Sent back", "Approved" aur "New states" baaki tabs.
- **Nishaan:** "Same brand" (wahi brand kisi aur application me), "Same GSTIN" (GSTIN kisi aur application me ya kisi seller ke paas), "Has a distributor" (us brand ka distributor pehle se hai), "Related party" (Beautinique se juda business, platform ke hisse ke saath). Nishaan rok nahi hai: dhyaan se dekhne ko kehta hai.
- **Dhyaan rahe:** jo seller abhi bhar raha hai, ya jisne wapas le li, wo yahan nahi dikhta. Naam se koi application kisi ek ki nahi hoti: do log ek saath kholein to pehla jawab chalta hai, doosre ko app bata deti hai.
- **Niyam:** D-553 niyam 5.

### Application jaanchna

- **Kab kaam aata hai:** list me naam dabane pe.
- **Kadam:**
  1. Upar "Look at this first" ho to pehle wo padhein.
  2. Har hissa apne dastavez ke saath: "Business" (PAN card), "Brand" (saboot), "GST" (har state ka certificate), "Contacts for customers", "Agreement". "Open" ya "Download" se dastavez.
  3. Har hisse pe "Looks right" ya "Needs a change". Badlaav chahiye to "What is wrong?" me wajah chunein aur "Note to the seller" likhein: seller ise padhta hai. Note me link nahi.
  4. Neeche "Your answer": saare hisse sahi hon to "Approve"; ek bhi galat ho to "Send it back". Dono pehle poochhte hain.
  5. "Your answer is given" card se "Next application".
- **Dhyaan rahe:**
  - Dastavez ka har khulna aapke naam ke saath audit me jaata hai. Link 5 minute chalti hai; phir se "Open".
  - "Approve" hote hi seller ki dukaan khul jaati hai aur use khabar jaati hai. Wapas lene ka button nahi.
  - Seller sirf wahi hisse aur note padhta hai jo aapne likhe, aapka naam nahi.
  - Bina jawab diye page chhodenge to app poochhti hai: hisson pe jo kaha wo rakha nahi jaata.
  - "This application is not here now": seller ne wapas le li, ya delete ho gayi. Dobara bhejega to list me aayegi.
  - "You cannot answer sellers": aapne khud kabhi (kisi bhi account se) bechne ki application bheji hai. Koi aur jawab dega.
- **Niyam:** D-552, D-553 niyam 3, 5 aur 11, SR-038.

### Naye states

- **Kab kaam aata hai:** manzoor seller kisi aur state se bechna chahe ("New states" tab).
- **Kadam:** 1. Card pe business, state, GSTIN aur uska certificate; kholke milayein. 2. "Approve": state usi waqt dukaan me jud jaata hai. Ya "Send it back", wajah aur note ke saath: seller theek karke dobara bhej sakta hai, jitni baar chahe.
- **Dhyaan rahe:** iski appeal nahi hoti.
- **Niyam:** D-553 niyam 10, D-193.

### Saajhe hisse

- Security page aur recovery codes: [COMMON.md](../COMMON.md#security-page-staff). "My devices": [COMMON.md](../COMMON.md#my-devices). Session aur idle: [COMMON.md](../COMMON.md#session-aur-idle-staff).
- Help: [COMMON.md](../COMMON.md#help-staff). Credits: [COMMON.md](../COMMON.md#credits).

## Change log

| Version | Date       | Badlav                                                                              |
| ------- | ---------- | ----------------------------------------------------------------------------------- |
| v1.0.0  | 2026-12-30 | Nayi file, `18` ST-4 ke PR me: list, application ki jaanch aur naye states (D-553). |
