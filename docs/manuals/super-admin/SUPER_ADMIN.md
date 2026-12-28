# MANUAL: Super Admin (Super Admin app)

> **Status:** v1.0.10 (2026-12-28). Is role ke bane features ko kaise use karein.

## Role

Ek district ka zimmedar: uska main warehouse, warehouse ka staff, district ka switch, uske Admins banana, aur district ke sub-districts aur hubs ki nigrani ([PRODUCT.md](../../PRODUCT.md) §3.2).

Is kaam ka ek hissa: Master aapko Super Admin ke neeche ka apna banaya role de sakta hai (D-546). Tab yahi app aur aapki apni jagah, par jo kaam aapka nahi uska button nahi dikhta. Master kaam badle to server pe turant asar; khule app ke button page dobara load karne pe, ya kaam karte hue 5 minute ke andar badalte hain.

## Shuru kaise karein

- **App kahan khulta hai:** laptop pe `npm run dev -w @beautinique/app-super-admin` se `http://127.0.0.1:3004`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`). Live address `https://beautinique-super-admin.vercel.app`.
- **Kaun sign in karta hai:** Super Admin ka apna account, State Admin ya Master ke invite se ([COMMON.md](../COMMON.md#pehli-baar-account-staff)); ek account sirf apne districts dekhta hai. Owner ka Master account bhi khulta hai (D-545). Role khatam hone se 30 din pehle email aata hai; aage badhane ke liye apne State Admin ya Master se kahein.
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code.

## Features

### District chunna

- **Kab kaam aata hai:** sign-in ke baad pehla page (`/`, sidebar me "District"). Jiska haq ek hi district pe ho, uska page seedha khulta hai; ye page usko nahi dikhta.
- **Kadam:**
  1. Kai districts ho to unki list, state ke saath. "Find a district" me naam ka hissa likhein.
  2. Poore state ya desh ka haq ho (jaise owner ka Master account) to pehle state, phir district. Upar "All states" se wapas.
- **Dhyaan rahe:** district ke page pe naam ke neeche "Change" se wapas isi chunaav pe. Back chalta hai aur link bheja ja sakta hai.
- **Niyam:** D-537 niyam 2.

### Warehouse aur district ka switch

- **Kab kaam aata hai:** naya district kholne, uske warehouse ka pata ya staff badalne, ya poora district band karne ke liye. District ke page pe upar "Warehouse" card.
- **Kadam:**
  1. **Warehouse banana:** "Set up the warehouse" se side sheet: naam, address (1 se 3 lines), pincode, phone (10 ya 11 ank), aur har role (Warehouse Manager, Receiving, Pick-Pack, Returns QC) ke logon ke email. "Add ..." se ek aur, cross se hatana; khaali line koi nahi ginti. "Save". Baad me "Edit". Beech me kisi aur ne badla ho to [COMMON.md](../COMMON.md#form-khula-tha-aur-kisi-aur-ne-badal-diya).
  2. **Kami dekhna:** card pe "Before it can be turned on:" ke neeche har kami, jaise "No main warehouse yet", "The warehouse's staff list is short: Pick-Pack 0/1" ya "No sub-district is on".
  3. **Chalu karna:** "Turn on", wajah (10 se 500 akshar), phir authenticator ka code. Kami bachi ho to "Not ready to turn on" aur uski list.
  4. **Band karna:** "Turn off". Dialog pehle "What it does now" me batata hai: kitne live sub-districts ke naye order rukenge, ye state ka aakhri chalu district ho to state bhi band hoga, aur yahan kitne order aur return khule hain. Phir wajah aur code. District turant "Closing" ho jaata hai: naya order nahi aata, jo khula hai wo chalta rehta hai.
  5. **Closing ke dauraan:** card pe "Closing: no new order comes in", kab band kiya, kya khula hai aur kab "Off" hoga. Kam se kam 30 minute baad, aur jab koi order ya return khula na ho, wo khud "Off" ho jaata hai; kuch dabana nahi.
  6. **Galti se band hua:** "Off" hone se pehle "Keep it open", wajah aur code. District pehle jaisa chalu; kami bachi ho to bhi, kyunki wo chal hi raha tha.
  7. **Warehouse hamesha ke liye hatana:** switch "Off" ho to card pe "Archive", phir dialog me "Archive". Warehouse dobara nahi khulta; uska record delete nahi hota, aur "Set up the warehouse" se naya ban sakta hai. Sirf pata ya staff badalna ho to archive nahi, "Edit".
- **Dhyaan rahe:**
  - "On" aur "Live" alag hain: live tabhi jab state bhi on ho (state ka switch Master ke paas).
  - District band karne pe sub-districts ke apne switch waise hi rehte hain; district wapas chalu hote hi wo phir live.
  - **Pincode:** kisi doosre state ka pincode save nahi hota. Doosre district ka, ya jo location data me nahi, us pe peeli chetavni aati hai; pata sahi ho to save kar sakte hain.
  - Chalu district ke warehouse ka staff kam ho jaaye to district chalta rehta hai, card pe "It stays on, but it falls short:" (D-022). Aadhe ghante baad bhi kami ho to khabar aati hai; staff bharna ya district band karna aapka faisla.
  - Kitne log chahiye, ye Master ki staff list se aata hai (Master ka "Areas", "Staff list").
- **Niyam:** D-015, D-022, D-529 niyam 1 se 3, D-537 niyam 2 aur 5, D-541 niyam 5 aur 6, D-548, D-549, AC-SUPER_ADMIN-1, AC-SUPER_ADMIN-4.

### Delivery ki settings dekhna

- **Kab kaam aata hai:** district me abhi delivery ki fee, cut-off, din, band din, chhuttiyan aur delivery pe UPI kya hai. District ke page pe "Warehouse" ke neeche "Delivery" card.
- **Kaise padhein:** upar ki patti abhi ke order ka din batati hai. Har value ke neeche likha hai wo kahan se aayi: "Set here" (isi district ki apni), "From Maharashtra" ya "From India".
- **Dhyaan rahe:** card sirf padhne ke liye. Badalna ho to Master se kahein: "The Master sets these, in the Master app." ([MASTER.md](../master/MASTER.md), "Areas: delivery ki settings").
- **Niyam:** D-538 niyam 1.

### Sub-districts aur hubs ki nigrani

- **Kab kaam aata hai:** district ke kaunse hub taiyaar hain aur kiska kya bacha hai. Page ke neeche "Sub-districts" ki list.
- **Kadam:**
  1. Har row: sub-district, "On" ya "Off", "Live" ya "Not live", "Still needs" (jaise "No hub yet", "Its hub's staff list is short: Delivery Partner 1/2", "12 pincodes need a look") aur switch ka aakhri badlav (kab, aur "You" ya "an account"). "Admin" column: kaun aur kab se, 30 din ya kam bache ho to aakhri din bhi; koi na ho to "No Admin" aur uske saath "Invite", jo form me sub-district pehle se chun deta hai.
  2. "Falls short" (ginti ke saath) sirf wo dikhata hai jinka kuch bacha hai; "All" sab.
  3. Naam pe click se us sub-district ka page.
- **Dhyaan rahe:** chalu sub-district ki kami peele nishaan ke saath hoti hai: hub chalta rehta hai, par staff bharna ya hub band karna Admin ka faisla hai (D-022). "No Admin" sirf nishaan hai: switch ko nahi rokta. Sub-district me sirf Master ke banaye role wala ho to bhi "No Admin". "Not known" dikhe to log abhi padhe nahi ja sake: upar "Try again".
- **Niyam:** D-022, D-537 niyam 2 aur 4, D-547 niyam 3.

### Inbox: staff kam hone ki khabar

- **Kab kaam aata hai:** aapke district ke warehouse ya kisi hub ka staff kam ho. Kadam: [COMMON.md](../COMMON.md#inbox-aur-ghanti).
- **Aapka farak:** warehouse ki khabar aapko aur State Admin ko; hub ki khabar uske Admin ko aur aapko. Hub ka faisla Admin ka hai. Sub-district ka koi Admin na ho to khabar sirf aapko aati hai: pehle Admin banayein.
- **Niyam:** D-022, D-549.

### Admins banana aur hatana

- **Kab kaam aata hai:** apne district ke kisi sub-district ka Admin banana, uska aakhri din badhana ya jagah hatana. Sidebar me "Staff". Kadam: [COMMON.md](../COMMON.md#staff-log-jagah-aur-invites).
- **Aapka farak:**
  - Sirf Admins (aur unke neeche ke Master ke banaye roles) aur sirf apne district ke sub-districts; Master ke lagaye hue Admin ko bhi aap badal ya hata sakte hain.
  - Email allowlist me na ho to "Ask the Master to add it.": form bhara rehta hai, Master ke jodne ke baad phir bhejein.
  - "This email is in use outside your area. Ask the Master about it.": is email ka account ya invite kisi doosri jagah ka hai; Master se kahein.
  - "Also works elsewhere": is insaan ki jagah aapke district ke bahar bhi hai. Aap sirf apne district wali hata sakte hain.
  - Phone kho gaya aur recovery code bhi nahi: authenticator ka reset sirf Master karta hai.
- **Niyam:** D-545, D-547, SR-035, SR-037, AC-MASTER-6.

### Sub-district ka page

- **Kab kaam aata hai:** kisi sub-district ko chalu ya band karne, ya uske pincodes dekhne ke liye. Admin app wala hi page: switch, "Pincodes" aur "No mapping" ke saare kadam [ADMIN.md](../admin/ADMIN.md) me.
- **Band karna:** district jaisa hi: pehle "Closing", 30 minute tak "Keep it open".
- **Yahan ka farak:**
  - Hub ka record aur staff sirf padhne ke liye: "Its Admin sets the hub up and keeps its record, in the Admin app."
  - "Change" me "Another sub-district" bhi: data galat ho to apne district ka koi aur sub-district. Live pincode bhi aap badal sakte hain.
  - Upar district ke naam pe click se wapas district ka page.
- **Niyam:** D-015, D-529 niyam 2, D-534 niyam 3 aur 4, D-537 niyam 3.

### Saajhe features

Inbox aur ghanti, Security page (sabse upar "My devices": account kahan-kahan khula hai aur wahan se sign-out), session aur idle, Help, Credits aur server jaagne ka parda: [COMMON.md](../COMMON.md#saajhe-features-ki-list).

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                 |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| v1.0.0 se v1.0.2 | 2026-12-22 | Super Admin ka pehla manual: district chunna, warehouse aur switch, sub-districts ki nigrani aur sub-district ka page (`19` ST-1 aur ST-2, D-537). "Delivery" card (D-538). Naya live address (OT-36). |
| v1.0.3 se v1.0.5 | 2026-12-23 | Super Admin ke criteria ke id `AC-SUPER_ADMIN-1` se `AC-SUPER_ADMIN-5` (owner). App ab live. District band karne ka kram: "Closing", "Keep it open" aur apne aap "Off" (`19` ST-3, D-541).             |
| v1.0.6           | 2026-12-24 | Warehouse ka form khula ho aur kisi aur ne warehouse badal diya ho: kya karein, ki link. |
| v1.0.7           | 2026-12-26 | Super Admin ka apna account, Master ke invite se (D-545).                                |
| v1.0.8 | 2026-12-27 | Super Admin ke neeche ka Master ka banaya role (D-546). |
| v1.0.9 se v1.0.10 | 2026-12-28 | Admins banana aur hatana ("Staff") aur sub-districts ki list me "Admin" ka column (D-547). Warehouse archive karna (D-548); staff kam hone ki khabar aur Inbox (D-549). |
