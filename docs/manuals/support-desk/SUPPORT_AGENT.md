# MANUAL: Support Agent (Support Desk app)

> **Status:** v1.0.1 (2026-12-29). Is role ke bane features ko kaise use karein. Abhi app ka sirf dhaancha bana hai (D-550).

## Role

Return, "parcel nahi mila" ke daawe aur refund ke faisle, apni seema ke andar ([PRODUCT.md](../../PRODUCT.md) §3.2). Ye role aur iska kaam abhi app me nahi: aaj ye app sirf owner ka Master account kholta hai.

## Shuru kaise karein

- **App kahan khulta hai:** laptop pe `npm run dev -w @beautinique/app-support-desk` se `http://127.0.0.1:3006`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`). Live `https://beautinique-support-desk.vercel.app`, 2026-12-29 se.
- **Kaun sign in karta hai:** abhi sirf owner ka Master account, usi password aur authenticator se. Kisi aur role ke account pe "This account has no role in this app."
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code.

## Features

### Home

- **Kab kaam aata hai:** sign-in ke baad pehla page (`/`, sidebar me "Home").
- **Kadam:** 1. Upar "Signed in as" ke saath aapka email. 2. "Your session" card me session ki aakhri seema (India ka samay) aur "Security" ki link.
- **Dhyaan rahe:** kuch der kaam na karne pe session is seema se pehle bhi band hota hai ([COMMON.md](../COMMON.md#session-aur-idle-staff)).
- **Niyam:** D-550 niyam 2, D-181.

### Saajhe hisse

- Security page aur recovery codes: [COMMON.md](../COMMON.md#security-page-staff). "My devices": [COMMON.md](../COMMON.md#my-devices).
- Help: [COMMON.md](../COMMON.md#help-staff). Credits: [COMMON.md](../COMMON.md#credits).

## Change log

| Version | Date       | Badlav                                                    |
| ------- | ---------- | --------------------------------------------------------- |
| v1.0.0 se v1.0.1 | 2026-12-29 | Nayi file, `21` ST-1 ke PR me: sign-in aur Home (D-550). App live (release #259). |
