# MANUAL: Customer (Customer app)

> **Status:** v1.0.2 (2026-12-25). Is role ke bane features ko kaise use karein.

## Role

Jo Beautinique se kharidta hai ([PRODUCT.md](../../PRODUCT.md) §3.2). Abhi app me sirf ek kaam chalta hai: ye dekhna ki aapke pincode pe delivery hoti hai ya nahi. Products, sign-in, cart aur orders aage ke charan me aate hain.

## Shuru kaise karein

- **App kahan khulta hai:** live address `https://beautinique-customer.vercel.app` (pehle release ke baad). Laptop pe `npm run dev -w @beautinique/app-customer` se `http://127.0.0.1:3001`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`).
- **Sign-in:** abhi nahi, aur zaroorat bhi nahi.
- **Pehli baar khulne me der:** server soya ho to "Starting up. This can take up to a minute." dikhta hai; app khud khul jaata hai.
- **Theme:** header ke chaand ya sooraj wale button se dark ya light.

## Features

### Pincode pe delivery dekhna

- **Kab kaam aata hai:** ye jaanne ke liye ki order aapke pate pe aayega ya nahi, kab tak, aur kitni fee pe.
- **Kadam:**
  1. Home pe "Pincode" me 6 ank likhein aur "Check" dabayein. Kisi aur page pe ho to header ka "Check delivery" dabayein: phone pe neeche se sheet khulti hai, laptop pe dialog.
  2. **Delivery hoti hai:** "We deliver to 411001", jagah ka naam, aur teen baatein: kis din tak ("Delivery by Sat, 26 Dec") aur uske liye order kab tak dena hai; delivery ki fee aur kitne ke order pe wo muft hai; aur darwaze pe UPI se paise de sakte hain ya nahi.
  3. **Delivery nahi hoti:** "Unavailable" aur "We don't deliver to 403512 yet". Doosra pata ho to uska pincode bhi dekhein.
  4. **Pincode do states me ho:** "Which state is your address in?" me apna state chunein; jawab usi state ka aata hai.
- **Dhyaan rahe:**
  - Jaanch ke baad header me har page pe "411001, Pune" jaisa button rehta hai. Dabane pe wahi jawab, aur wahin doosra pincode bhi.
  - Pincode sirf isi khule tab me yaad rehta hai: page dobara load karne ya tab band karne pe phir se likhna hota hai.
  - "Enter all 6 digits of the pincode, like 411001." ya "A pincode does not start with 0." aaye to number poora ya sahi karein.
  - Galat pincode chala gaya to jawab ka intezaar zaroori nahi: sahi likh ke "Check" dabayein, jawab usi ka aayega.
  - "We don't know the pincode ..." ka matlab wo pincode hai hi nahi: number jaanchein. "... is not in use any more" ka matlab wo band ho chuka: us jagah ka naya pincode likhein.
  - Page der tak khula rahe aur order ka samay ya aadhi raat nikal jaaye to "The delivery day may have changed" aata hai: "Check again" se abhi ka din.
  - "We could not check ..." pe "Try again". Bahut baar poochhne pe button thodi der ulti ginti dikhata hai.
- **Niyam:** D-015, D-016, D-538 niyam 6, D-542 niyam 3; AC-CUSTOMER-5, AC-LOGISTICS-1, AC-LOGISTICS-12.

### Baaki tabs

- **Kahan:** phone pe neeche ki bar, laptop pe header me: Home, Orders, Cart, Account.
- **Abhi kya hai:** Orders, Cart aur Account sirf ye batate hain ki wo abhi kyun khaali hain, aur "Check your pincode" se pincode ki jaanch kholte hain. Neeche footer me "Credits".
- **Niyam:** D-542 niyam 2.

## Change log

| Version | Date       | Badlav                                                                          |
| ------- | ---------- | ------------------------------------------------------------------------------- |
| v1.0.0  | 2026-12-23 | Nayi file: pincode ki jaanch aur tabs (`16-app-customer` ST-1 aur ST-2, D-542). |
| v1.0.1  | 2026-12-24 | Jawab aane se pehle doosra pincode poochna.                                     |
| v1.0.2 | 2026-12-25 | Pincode jaanch: purane jawab ke naye shabd. |
