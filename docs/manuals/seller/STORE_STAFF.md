# MANUAL: Seller ka staff (Seller app)

> **Status:** v1.0.0 (2026-12-31). Dukaan ke paanch staff roles ke bane features ko kaise use karein. Abhi app me account banana, sign-in, Home aur Security bane hain (D-554).

## Role

Dukaan ke paanch role, jo Account Owner deta hai: Grievance Officer, Catalog Manager, Dispatch & Inventory, Compliance & Quality aur Finance ([PRODUCT.md](../../PRODUCT.md) §3.2). Abhi paanchon ko app me sirf dukaan ka record dikhta hai, isliye manual bhi ek hi hai; jis role ka apna kaam banega, uski apni file banegi.

## Shuru kaise karein

- **App kahan khulta hai:** wahi app aur address jo Account Owner ka ([SELLER_ACCOUNT_OWNER.md](SELLER_ACCOUNT_OWNER.md#shuru-kaise-karein)).
- **Account:** khud nahi banta. Account Owner aapke email pe invite bhejta hai.
- **Ek account, ek dukaan:** jis email se kisi dukaan ka account hai, ya jisne khud bechne ka account banaya hai, uspe invite nahi aata. Doosra email dein.

## Features

### Invite se account banana

- **Kab kaam aata hai:** pehli baar, jab email me invite ka code aaye.
- **Kadam:**
  1. Seller app ke sign-in page se `/setup`. "Invite code or setup token" me code paste karein, "Continue".
  2. "You are joining a store as ..." me apna role dekh lein. Do tick: "I am 18 or older" aur "I have read the Data notice and agree to it". "New password", phir "Finish setup".
  3. **Dispatch & Inventory aur Finance** ke role me usi page pe authenticator bhi: QR scan karein (Google Authenticator jaisa app), aur uska pehla code. Phir 10 recovery codes rakhein, "I saved them". Baaki teen roles me ye kadam nahi aata.
  4. Sign-in page khulta hai: "Your account is ready."
- **Dhyaan rahe:**
  - Code ek hi baar aur 72 ghante chalta hai. "This code no longer works. Ask for a new one." dikhe to Account Owner se "Send again" karwayein.
  - "New sign-ups are paused." dikhe to Beautinique ne naye account abhi roke hain; baad me wahi code (72 ghante ke andar) chalega.
- **Niyam:** D-554 niyam 2, 3 aur 6.

### Sign-in

- **Kadam:** "Email" aur "Password". Aage kya aata hai, ye account pe hai:
  - **Authenticator nahi:** jaana hua browser ho to seedha andar. Naya browser ho to "This browser is new to your account": email me aaya 6 ank ka code. Code 10 minute chalta hai, sirf isi browser me; nahi aaya to "Resend code".
  - **Authenticator hai:** har baar uska code ([COMMON.md](../COMMON.md#sign-in-staff)).
  - **Role badal ke Dispatch & Inventory ya Finance hua:** agli baar sign-in pe hi "Your role now needs an authenticator app": QR, pehla code, "Set up and sign in", phir 10 recovery codes.
- **Password bhool gaye:** "Forgot password?": email ka code aur naya password. Account pe authenticator ho to app uska code ya recovery code bhi maangta hai. Reset ke baad har browser phir naya maana jaata hai.
- **Dhyaan rahe:**
  - Sign-in ka code bina maange aaye to kisi ke paas aapka password hai: "Forgot password?" se turant naya password.
  - Browser ka data saaf karne ya private window me har baar email ka code aata hai.
- **Niyam:** D-554 niyam 2 aur 7, D-184.

### Home

- **Kab kaam aata hai:** sign-in ke baad pehla page. "Your role: ..." card me aapka role aur uska aakhri din, neeche "Your store": business, brand aur har state ka GSTIN.
- **Dhyaan rahe:** "The work of this role is not in the app yet" likha hai to yahi sahi hai: us role ke kaam ke pages aage ki release me aayenge. Aakhri din Account Owner badalta hai; 30 din bache hon to aapko email aata hai.
- **Niyam:** D-554 niyam 4 aur 8.

### Authenticator khud jodna

- **Kab kaam aata hai:** role me zaroori nahi, phir bhi account aur surakshit karna ho.
- **Kadam:** 1. "Security" me "Authenticator app". "Your password", "Add an authenticator app". 2. QR scan karein, pehla code, "Turn it on". 3. 10 recovery codes rakhein, "I saved them", "Done".
- **Dhyaan rahe:** ek baar lagne ke baad band nahi hota; ab har sign-in pe code lagega. Phone aur recovery codes dono kho jaayein to [SELLER_ACCOUNT_OWNER.md](SELLER_ACCOUNT_OWNER.md#authenticator-aur-recovery-codes-dono-kho-gaye).
- **Niyam:** D-554 niyam 2.

### Role khatam hone pe

- Role hata, badla ya uska aakhri din nikal gaya to aap usi pal sab jagah se sign out. Badla ho to dobara sign-in karein.
- Khatam role pe sign-in nahi hota. 30 din tak Account Owner "Give a role again" kar sakta hai: tab purana password hi chalta hai. Uske baad account aur uska data delete, aur ek email.
- **Niyam:** D-554 niyam 9 aur 13.

### Saajhe hisse

- "My devices": [COMMON.md](../COMMON.md#my-devices). Help aur Credits: [COMMON.md](../COMMON.md#help-staff). Data notice: [SELLER_ACCOUNT_OWNER.md](SELLER_ACCOUNT_OWNER.md#data-notice).

## Change log

| Version | Date       | Badlav                                                                                  |
| ------- | ---------- | --------------------------------------------------------------------------------------- |
| v1.0.0  | 2026-12-31 | Nayi file, `08` ST-7 ke PR me: seller ke staff ka account, sign-in aur Home (D-554). |
