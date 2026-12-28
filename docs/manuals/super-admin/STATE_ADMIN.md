# MANUAL: State Admin (Super Admin app)

> **Status:** v1.0.5 (2026-12-28). Is role ke bane features ko kaise use karein.

## Role

Ek poore state ka zimmedar: uske districts ki nigrani, naye district ki tayyari, aur state ke kanooni kaam ki checklist, jo sab dummy hai ([PRODUCT.md](../../PRODUCT.md) §3.2).

Is kaam ka ek hissa: Master aapko State Admin ke neeche ka apna banaya role de sakta hai (D-546). Tab yahi app aur aapka apna state, par jo kaam aapka nahi uska button nahi dikhta. Kanooni checklist aapke role me na ho to State ka page nahi khulta, sirf districts aur sub-districts. Master kaam badle to server pe turant asar; khule app ke button page dobara load karne pe, ya kaam karte hue 5 minute ke andar badalte hain.

## Shuru kaise karein

- **App kahan khulta hai:** Super Admin wala hi app: live `https://beautinique-super-admin.vercel.app`, laptop pe `http://127.0.0.1:3004` ([SUPER_ADMIN.md](SUPER_ADMIN.md)).
- **Kaun sign in karta hai:** State Admin ka apna account, Master ke invite se ([COMMON.md](../COMMON.md#pehli-baar-account-staff)); ek account sirf apne states dekhta hai. Owner ka Master account bhi khulta hai (D-545). Role khatam hone se 30 din pehle email aata hai; aage badhane ke liye Master se kahein.
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code. Pehla page aapke state ke districts ki list hai; ek se zyada states ho to pehle state chunein ([SUPER_ADMIN.md](SUPER_ADMIN.md#district-chunna)).

## Features

### State ka page

- **Kab kaam aata hai:** state ke kaunse district chalu hain, kaunse taiyaar ho rahe hain, aur kahan log intezaar kar rahe hain (sidebar me "State"). "State" sirf unhe dikhta hai jinka haq poore state ka ho; ek district ke Super Admin ko nahi.
- **Kadam:**
  1. Haq ek hi state ka ho to seedha uska page (`/states/<code>`); kai ho to "Choose a state", aur page pe "Change" se wapas.
  2. **Switch card:** state "On", "Closing" ya "Off", "Live" ya "Not live", aur kya baaki hai. Sirf padhne ke liye: "The Master turns a state on or off, in the Master app."
  3. **Districts:** har district ka switch, live, kitne sub-districts chalu, "Still needs" (kya baaki), "Waiting" (us ke pincodes ka intezaar karne wale log) aur "Last change".
  4. Filter: "On" (chalu ya band ho rahe), "Getting ready" (warehouse, koi hub ya koi sub-district ho chuka, ya district pehle chal chuka) aur "Not started".
  5. **Naye district ki tayyari:** naam pe click se district ka page: warehouse, staff, sub-districts aur switch, sab wahin ([SUPER_ADMIN.md](SUPER_ADMIN.md)).
- **Dhyaan rahe:** "Waiting" me sirf ginti hai, kisi customer ka naam nahi. Super Admins ka column aur unki appointment charan 3 me.
- **Niyam:** D-541 niyam 7, D-426.

### Kanooni checklist

- **Kab kaam aata hai:** state asli kaam kare to pehle kya kya chahiye, uska record. Sab dummy: kahin kuch file nahi hota. State ke page pe "Legal checklist".
- **Kadam:**
  1. Upar ginti: "3 of 5 done". State ke item: GST registration, TCS registration, Gig-worker rules. Jis district me warehouse ho, uske do: Shops and Establishments, Fire Safety approval.
  2. **Fill in:** "Not started", "Applied" ya "Done", number, "Valid until" (saal poora likhein, jaise 2027; 2000 se 2099 tak) aur note. "Save". Code nahi maangta. Beech me kisi aur ne wahi item badla ho to [COMMON.md](../COMMON.md#form-khula-tha-aur-kisi-aur-ne-badal-diya).
  3. **Add an item:** apna item, poore state ke liye ya warehouse wale kisi district ke liye. Wahi naam usi jagah dobara jode to list me ek hi rehta hai. Jode hue item pe hi "Remove".
- **Dhyaan rahe:**
  - Number hamesha dummy likhein, kisi asli registration ka nahi; page pe uske saath "DUMMY" ka nishaan dikhta hai.
  - Adhoora item kisi switch ko nahi rokta: sirf ginti me dikhta hai.
  - Har badlav aapke naam ke saath audit me.
- **Niyam:** D-134, D-145, D-541 niyam 8.

### Saajhe features

Security page, session aur idle, Help, Credits aur server jaagne ka parda: [COMMON.md](../COMMON.md#saajhe-features-ki-list).

## Change log

| Version | Date       | Badlav                                                                               |
| ------- | ---------- | ------------------------------------------------------------------------------------ |
| v1.0.0  | 2026-12-23 | State Admin ka pehla manual: state ka page aur kanooni checklist (`19` ST-4, D-541). |
| v1.0.1  | 2026-12-24 | Checklist: "Valid until" me poora saal, aur beech me badle item ka form.               |
| v1.0.2 | 2026-12-25 | Kanooni checklist: wahi item dobara jode to ek hi rehta hai. |
| v1.0.3 | 2026-12-26 | State Admin ka apna account, Master ke invite se (D-545).    |
| v1.0.4 | 2026-12-27 | State Admin ke neeche ka Master ka banaya role (D-546). |
| v1.0.5 | 2026-12-28 | Sign-in ke baad seedha apne state ke districts (D-537). |
