# MANUAL: Seller Account Owner (Seller app)

> **Status:** v1.0.1 (2026-12-30). Is role ke bane features ko kaise use karein. Abhi app me account, sign-in, Home aur bechne ki application bani hai (D-551, D-552).

## Role

Apne brand ka maalik account: onboarding, listings, maal, payout aur apna staff ([PRODUCT.md](../../PRODUCT.md) §3.2). Abhi har seller account sirf apna hi kaam kar sakta hai: sign-in, devices, recovery codes aur bechne ki apni application. Dukaan ka role manzoori ke baad judega.

## Shuru kaise karein

- **App kahan khulta hai:** laptop pe `npm run dev -w @beautinique/app-seller` se `http://127.0.0.1:3002`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`). Live abhi nahi.
- **Kaun account bana sakta hai:** jiska email Master ki allowlist me ho. Baaki ko "This is a demo store: only invited emails can have an account."
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code.

## Features

### Account banana (sign-up)

- **Kab kaam aata hai:** pehli baar. Sign-in page pe "New here? Create your account" (`/sign-up`). Phone paas rakhein: authenticator app (jaise Google Authenticator) chahiye.
- **Kadam:**
  1. "Your full name", "Email", aur do tick: "I am 18 or older" aur "I have read the Data notice and agree to it". "Data notice" naye tab me khulta hai, form waisa hi rehta hai. "Email me a code".
  2. Email me aaya 6 ank ka code "Code from the email" me. Code 10 minute chalta hai, sirf isi browser me. Nahi aaya to "Resend code".
  3. QR ko authenticator app se scan karein (ya "Copy key"), phir "Password" aur authenticator ka code, "Create my account". Iske liye 30 minute hain.
  4. 10 recovery codes "Copy all", "Download" ya "Print" se rakhein, "I saved them", phir "Continue to sign in".
- **Dhyaan rahe:**
  - Account aakhri kadam pe hi banta hai. Beech me page chhoda to kuch nahi bana: shuru se karein.
  - Code ki jagah email me "You already have a Seller account" aaye to us email ka account pehle se hai: sign-in karein, ya "Forgot password?".
  - "This sign-up ran out of time, or a code was wrong too many times." dikhe to pehla kadam phir khulta hai, naam aur email bhare hue: "Email me a code" se naya code.
  - Ek email pe din me 3 hi codes jaate hain (`+` wale naam bhi usi me gine jaate hain). Seema poori ho to button pe ulti ginti.
  - "New sign-ups are paused." dikhe to Beautinique ne naye account abhi roke hain; purane account ka sign-in chalta hai.
- **Niyam:** D-551, AC-IDENTITY-11, SR-018, SR-019, SR-092.

### Home

- **Kab kaam aata hai:** sign-in ke baad pehla page (`/`, sidebar me "Home").
- **Kadam:** 1. Upar "Signed in as" ke saath aapka email. 2. Bechne ki application kahan tak pahunchi (neeche). 3. "Your session" card me session ki aakhri seema (India ka samay) aur "Security" ki link.
- **Dhyaan rahe:** session 30 din tak chalta hai, aur 7 din app na kholne pe pehle hi band.
- **Niyam:** D-551 niyam 6, D-181.

### Bechne ki application

- **Kab kaam aata hai:** Beautinique pe bechne se pehle. Home pe hi shuru hoti hai, aur wahin dikhta hai ki kahan tak pahunchi.
- **Bahut zaroori:** Beautinique demo hai. **Sirf nakli jaankari aur nakli dastavez** daalein, kisi asli vyapaar ya insaan ke kabhi nahi. GSTIN "Make a dummy GSTIN" se; MSME aur EPR number `DUMMY` se shuru.
- **Kadam:**
  1. "Before you start" padhein (kya lete hain, kyun, kab tak), "I have read this notice and agree to it", "Agree and start".
  2. Paanch hisse, kisi bhi kram me, har ek apne page pe apne "Save" ke saath: "Business" (naam, pata, EPR; PAN card ki copy), "Brand" (naam aur haq; 1 se 3 saboot), "GST" (jis state ke warehouse me maal, us state ka GSTIN aur certificate), "Contacts for customers" (customer care aur grievance officer), "Agreement" (do tick).
  3. Dastavez: "Choose a file" ya file ko us jagah chhod dein. PDF (10 MB tak), JPEG, PNG ya WebP (5 MB tak). Pura hone tak page khula rakhein. "Try again" se wahi file phir se.
  4. Paanchon "Done" hone pe Home pe "Review and send", ek baar poora padhein, "Send my application".
  5. Bhejne ke baad kuch nahi badalta. Badalna ho to Home pe "Take it back": sab bhara hua wapas draft.
- **Jawab:** isi page pe aata hai. Wapas aayi to sirf galat hissa "Fix this" ke saath, wajah aur note; theek karke "Review and send again". Manzoor pe "You are approved".
- **Dhyaan rahe:**
  - Bina chhue draft Home pe likhi tareekh ko dastavez ke saath delete ho jaati hai. Wapas aayi application ke dastavez bhi likhi tareekh ko.
  - "Load the new values" dikhe to ye hissa doosre tab ya phone pe badla hai: pehle naya dekhein, phir badlein.
  - GST me kisi state ka tick hatake Save karne se uska certificate delete hota hai.
  - "Beautinique has no warehouse open yet." dikhe to GST abhi nahi bhara ja sakta; baaki hisse bhar sakte hain.
  - Dastavez ki link 5 minute chalti hai; phir se "Download" ya "Open" dabayein.
- **Niyam:** D-552, D-193, SR-034.

### Data notice

- **Kab kaam aata hai:** app aapka kya data rakhta hai, kyun, kab tak, aur aapke haq (`/data-notice`; sign-up se, aur Help ke "Your data" se).
- **Dhyaan rahe:** ye demo ka draft hai ("DUMMY"): kisi licensed lawyer ne abhi nahi dekha. Aapne jis version pe haan ki, wo account ke saath likha rehta hai.
- **Niyam:** D-255, D-551 niyam 4.

### Authenticator aur recovery codes dono kho gaye

- **Kadam:** 1. Beautinique ko batayein. Wo pehle pakka karega ki aap hi hain, phir ek setup token dega. 2. Sign-in page pe "Set up your account again" (`/setup`), "Setup token" me wo token. 3. Naya QR, naya password aur code, phir naye recovery codes.
- **Dhyaan rahe:** token ek hi baar aur 72 ghante chalta hai. Reset hote hi aap sab jagah se sign out, aur purana authenticator band.
- **Niyam:** D-200, D-551 niyam 5.

### Saajhe hisse

- Security page aur recovery codes: [COMMON.md](../COMMON.md#security-page-staff). "My devices": [COMMON.md](../COMMON.md#my-devices).
- Help: [COMMON.md](../COMMON.md#help-staff). Credits: [COMMON.md](../COMMON.md#credits).

## Change log

| Version | Date       | Badlav                                                                                       |
| ------- | ---------- | -------------------------------------------------------------------------------------------- |
| v1.0.0  | 2026-12-29 | Nayi file, `17` ST-1 ke PR me: sign-up, Home, Data notice aur khoya authenticator (D-551). |
| v1.0.1  | 2026-12-30 | `17` ST-2: bechne ki application (D-552). |
