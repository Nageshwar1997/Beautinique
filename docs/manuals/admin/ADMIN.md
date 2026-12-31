# MANUAL: Admin (Admin app)

> **Status:** v1.0.11 (2026-12-30). Is role ke bane features ko kaise use karein.

## Role

Ek sub-district ka zimmedar: uska hub, hub ka staff aur uske pincodes ([PRODUCT.md](../../PRODUCT.md) §3.2).

Is kaam ka ek hissa: Master aapko Admin ke neeche ka apna banaya role de sakta hai (D-546). Tab yahi app aur aapki apni jagah, par jo kaam aapka nahi uska button nahi dikhta. Master kaam badle to server pe turant asar; khule app ke button page dobara load karne pe, ya kaam karte hue 5 minute ke andar badalte hain.

## Shuru kaise karein

- **App kahan khulta hai:** live `https://beautinique-admin.vercel.app`. Laptop pe `npm run dev -w @beautinique/app-admin` se `http://127.0.0.1:3003`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`).
- **Kaun sign in karta hai:** Admin ka apna account, Master ke invite se ([COMMON.md](../COMMON.md#pehli-baar-account-staff)); ek account sirf apne sub-districts dekhta hai. Owner ka Master account bhi khulta hai (D-545). Kisi aur role ka account: "This account has no role in this app." Role khatam hone se 30 din pehle email aata hai; aage badhane ke liye Master se kahein.
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code.
- **Seller Ops:** isi app me sellers ki jaanch bhi hoti hai, par doosre role se: [SELLER_OPS_EXECUTIVE.md](SELLER_OPS_EXECUTIVE.md) aur [SELLER_OPS_LEAD.md](SELLER_OPS_LEAD.md). Admin ko "Sellers" nahi dikhta, aur Seller Ops ko sub-districts nahi.

## Features

### Sub-district chunna

- **Kab kaam aata hai:** sign-in ke baad pehla page (`/`, sidebar me "Sub-district"). Jiska haq ek hi sub-district pe ho, uska page seedha khulta hai; ye page usko nahi dikhta.
- **Kadam:**
  1. Kai sub-districts ho to unki list, district aur state ke saath. "Find a sub-district" me naam (ya district) ka hissa likhein.
  2. Poore state ya desh ka haq ho (jaise owner ka Master account) to pehle state, phir district, phir sub-district. Har list me search; upar "All states" aur state ke naam se wapas.
  3. District ke andar har sub-district pe "On" ya "Off", "Live" ya "Not live", kitne pincodes "need a look", aur kami (jaise "No hub yet").
- **Dhyaan rahe:** sub-district ke page pe naam ke neeche "Change" se wapas isi chunaav pe. Har kadam address me rehta hai, isliye Back chalta hai aur link bheja ja sakta hai.
- **Niyam:** D-534 niyam 1.

### Hub aur uska switch

- **Kab kaam aata hai:** naya sub-district kholne, uske hub ka staff badalne, ya hub band karne ke liye. Sub-district ke page pe upar "Hub" card.
- **Kadam:**
  1. **Hub banana:** "Set up the hub" se side sheet: naam, address (1 se 3 lines), pincode, phone (10 ya 11 ank), aur har role (Hub Manager, Hub Operations, Delivery Partner) ke logon ke email. "Add ..." se ek aur, cross se hatana; khaali line koi nahi ginti. "Save". Baad me "Edit". Beech me kisi aur ne badla ho to [COMMON.md](../COMMON.md#form-khula-tha-aur-kisi-aur-ne-badal-diya).
  2. **Kami dekhna:** card pe "Before it can be turned on:" ke neeche har kami, jaise "No hub yet", "Its hub's staff list is short: Hub Operations 0/1" ya "12 pincodes need a look" (is pe click se wahi pincodes).
  3. **Chalu karna:** "Turn on", wajah (10 se 500 akshar), phir authenticator ka code. Kami bachi ho to dialog me "Not ready to turn on" aur uski list.
  4. **Band karna:** "Turn off", wajah aur code. Dialog pehle batata hai ki yahan kitne order aur return khule hain. Sub-district turant "Closing" ho jaata hai: hub ke pincodes se naya order nahi aata, jo khula hai wo chalta rehta hai. Kam se kam 30 minute baad, aur jab kuch khula na ho, wo khud "Off".
  5. **Galti se band hua:** "Off" hone se pehle "Keep it open", wajah aur code. Sub-district pehle jaisa chalu.
  6. **Hub hamesha ke liye hatana:** switch "Off" ho to card pe "Archive", phir dialog me "Archive". Hub dobara nahi khulta; uska record delete nahi hota, aur "Set up the hub" se naya hub ban sakta hai. Sirf pata ya staff badalna ho to archive nahi, "Edit".
- **Dhyaan rahe:**
  - "On" aur "Live" alag hain: live tabhi jab district aur state bhi on hon.
  - Chalu hub ka staff kam ho jaaye to hub chalta rehta hai, card pe "It stays on, but it falls short:" (D-022). Staff bharna hai ya hub band karna, ye Admin ka faisla. Aadhe ghante baad bhi kami ho to khabar aati hai ([COMMON.md](../COMMON.md#inbox-aur-ghanti)).
  - **Pincode:** kisi doosre state ka pincode save nahi hota. Doosre sub-district ka, ya jo location data me nahi, us pe peeli chetavni aati hai; pata sahi ho to save kar sakte hain (D-537 niyam 5).
  - Kitne log chahiye, ye Master ki staff list se aata hai (Master ka "Areas", "Staff list").
- **Niyam:** D-022, D-529 niyam 1 se 3, D-534 niyam 2, D-541 niyam 5, D-548, D-549, AC-ADMIN-5.

### Delivery ki settings dekhna

- **Kab kaam aata hai:** sub-district me abhi delivery ki fee, cut-off, din, band din, chhuttiyan aur delivery pe UPI kya hai. Sub-district ke page pe "Hub" ke neeche "Delivery" card.
- **Kaise padhein:** upar ki patti abhi ke order ka din batati hai. Har value ke neeche likha hai wo kahan se aayi: "Set here" (isi sub-district ki apni), "From Pune", "From Maharashtra" ya "From India".
- **Dhyaan rahe:** card sirf padhne ke liye. Hub kisi din band rakhna ho (jaise sheher ki apni chhutti) to Master se us din ki chhutti jodne ko kahein ([MASTER.md](../master/MASTER.md), "Areas: delivery ki settings").
- **Niyam:** D-538 niyam 1.

### Pincodes

- **Kab kaam aata hai:** kaunsa pincode kis sub-district ke hub se jaaye. Page ke neeche tab "Pincodes": is sub-district ke data wale pincodes aur wo jinhe iska hub deta hai.
- **Kadam:**
  1. "All" ya "Needs a look" (ginti ke saath); "Find a pincode" me ank likhein.
  2. Har row: pincode, data ke sub-districts gaon ki ginti ke saath, "Its sub-district" (abhi ka primary, live ya nahi) aur "From the data" ya "Chosen by an Admin".
  3. **Looks right:** abhi ka primary sahi ho to ek click; code nahi maangta. "Needs a look" hat jaata hai. Location data ke naye import se pincode ka primary ya uske sub-districts badlein to nishaan wapas aata hai: naya primary dobara dekhein.
  4. **Look again:** "Looks right" galti se dab gaya, ya pincode dobara dekhna ho: "All" me wahi pincode dhoondh ke ek click; code nahi maangta. "Needs a look" wapas lag jaata hai, sub-district wahi rehta hai.
  5. **Change:** naya sub-district chunein, neeche asar padhein (jaise "It becomes unavailable: no one there can order until Mulshi is live."), wajah, "Change", phir code.
  6. **Another sub-district** (sirf Super Admin aur Master jaise upar ke roles ko): data galat ho to district, phir uska sub-district.
- **Dhyaan rahe:**
  - Switch chalu karne se pehle data wale saare pincodes "Looks right" ya "Change" se nikaalne hote hain.
  - "Look again" pincode ke data wale har sub-district ki ginti badhata hai. Unme se jo abhi band hai, uska switch tab tak chalu nahi hota jab tak pincode dobara na dekha jaaye; jo chalu hai, wo chalta rehta hai.
  - Jis pincode ke data me ek hi sub-district ho, us pe "Look again" nahi: chunne ko kuch nahi.
  - Pincode kisi doosre live sub-district ka ho to "Mulshi serves it now: its Admin can move it." aur "Change" nahi: use sirf wahan ka Admin, us district ka Super Admin ya Master badalta hai.
  - Do states wala pincode har state me alag hota hai; row pe "Also in ..." likha hota hai.
  - Naya location import Admin ka chuna primary nahi badalta.
- **Niyam:** D-016, D-531, D-534 niyam 3 aur 4, D-536, AC-ADMIN-5.

### No mapping

- **Kab kaam aata hai:** state ke wo pincodes jinka data me koi sub-district nahi; wahan se koi order nahi kar sakta. Page ka doosra tab.
- **Kadam:** 1. Pincode dhoondhein. 2. "Map here". 3. Asar padhein, wajah likhein, "Map here", phir code. Pincode ab "Pincodes" tab me, "Chosen by an Admin" ke saath.
- **Dhyaan rahe:** list poore state ki hai; wahi pincode lein jahan aapka hub pahunch sakta hai.
- **Niyam:** D-531 niyam 3 aur 4, D-534 niyam 2.

### Saajhe features

Inbox aur ghanti, Security page (sabse upar "My devices": account kahan-kahan khula hai aur wahan se sign-out), session aur idle, Help, Credits aur server jaagne ka parda: [COMMON.md](../COMMON.md#saajhe-features-ki-list).

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                       |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| v1.0.0 se v1.0.4 | 2026-12-22 | Admin ka pehla manual: sub-district chunna, hub aur uska switch, pincodes aur no mapping (`18` ST-2). "Look again" (D-536). "My devices" (D-535). Hub ke pincode ki jaanch (D-537). "Delivery" card (D-538). |
| v1.0.5           | 2026-12-23 | Sub-district band karne ka kram: "Closing" aur "Keep it open" (D-541).                                                                                                                                       |
| v1.0.6           | 2026-12-24 | Hub ka form khula ho aur kisi aur ne hub badal diya ho: kya karein, ki link. |
| v1.0.7 | 2026-12-25 | Pincodes: import se primary badle to "Needs a look" wapas. |
| v1.0.8 | 2026-12-26 | Admin ka apna account, Master ke invite se (D-545).        |
| v1.0.9 | 2026-12-27 | Admin ke neeche ka Master ka banaya role (D-546). |
| v1.0.10 | 2026-12-28 | Hub archive karna (D-548); staff kam hone ki khabar aur Inbox (D-549). |
| v1.0.11 | 2026-12-30 | Seller Ops ke do role isi app me, apne manual ke saath (D-553). |
