# MANUAL: Master (Master app)

> **Status:** v1.0.0 (2026-12-13). Is role ke bane features ko kaise use karein.

## Role

Owner: system ki sehat, governance aur sabse bade faisle ([PRODUCT.md](../../PRODUCT.md) §3.2, "5. Master").

## Shuru kaise karein

- **App kahan khulta hai:** live `https://beautinique-master.vercel.app` (pehle deploy ke baad, [OWNER_TASKS.md](../../OWNER_TASKS.md) OT-27). Laptop pe `npm run dev -w @beautinique/app-master` se `http://127.0.0.1:3005`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`).
- **Pehla account:** laptop se `npm run identity:master -w @beautinique/service-identity -- setup <email>` (live ke liye aakhir me `--from <identity ki release env file>`, D-488). Terminal me ek baar "Setup code (shown once)" dikhta hai; wahi code app ke setup me lagta hai: [COMMON.md](../COMMON.md#pehli-baar-account-staff).
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code.

## Features

### Home

- **Kab kaam aata hai:** sign-in ke baad pehla page.
- **Kadam:** 1. Sign-in karein. 2. "Welcome" ke neeche "Signed in as" ke saath apna email, aur session kis waqt tak chalega ("It ends by ... at the latest"). 3. Recovery codes aur authenticator ke liye "Security" ki link.
- **Dhyaan rahe:** abhi Home pe sirf ye; Ops page (system ki sehat aur khule alerts) apne kaam ke saath yahi page banega (D-505 niyam 1).
- **Niyam:** D-505.

### Security, Help, Credits, session aur idle

Saajhe hain: [COMMON.md](../COMMON.md#security-page-staff), [COMMON.md](../COMMON.md#help-staff), [COMMON.md](../COMMON.md#credits) aur [COMMON.md](../COMMON.md#session-aur-idle-staff).

Master ka farak, Help me "Signing in" ke neeche:

- Authenticator paas na ho: sign-in pe "Use a recovery code", phir Security page pe naye codes.
- Password bhool gaye: sign-in pe "Forgot password?" (email pe code, saath me authenticator ka code ya recovery code).
- Authenticator aur recovery codes dono kho gaye: koi doosra account Master ka authenticator reset nahi kar sakta. Laptop se break-glass `npm run identity:master -w @beautinique/service-identity -- reset` (live ke liye `--from <identity ki release env file>`): purana authenticator hat-ta hai aur ek naya setup code milta hai; phir `/setup` pe naya password, authenticator aur naye recovery codes (D-488).

## Change log

| Version | Date       | Badlav                                                                                   |
| ------- | ---------- | ---------------------------------------------------------------------------------------- |
| v1.0.0  | 2026-12-13 | Nayi file (D-440): Master app ka pehla feature (Home), sign-in ki links aur break-glass. |
