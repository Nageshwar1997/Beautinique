# MANUAL: Master (Master app)

> **Status:** v1.1.3 (2026-12-15). Is role ke bane features ko kaise use karein.

## Role

Owner: system ki sehat, governance aur sabse bade faisle ([PRODUCT.md](../../PRODUCT.md) §3.2, "5. Master").

## Shuru kaise karein

- **App kahan khulta hai:** live `https://beautinique-master.vercel.app` (pehle deploy ke baad, [OWNER_TASKS.md](../../OWNER_TASKS.md) OT-27). Laptop pe `npm run dev -w @beautinique/app-master` se `http://127.0.0.1:3005`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`).
- **Pehla account:** laptop se `npm run identity:master -w @beautinique/service-identity -- setup <email>` (live ke liye aakhir me `--from <identity ki release env file>`, D-488). Terminal me ek baar "Setup code (shown once)" dikhta hai; wahi code app ke setup me lagta hai: [COMMON.md](../COMMON.md#pehli-baar-account-staff).
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code.

## Features

### Ops (pehla page)

- **Kab kaam aata hai:** sign-in ke baad pehla page (`/`): system ki sehat aur khule alerts ek nazar me. Roz subah ek baar, aur har alert ke baad.
- **Kadam:**
  1. Upar apna email aur session kab tak chalega. Daayein "As of" ka samay; naya haal "Refresh" (gol teer) se.
  2. **Open alerts:** Ops box ke wo alerts jo abhi theek nahi hue (5 tak), gambhirta ke badge ke saath; baaki "Open the Inbox" se. Roz ke saar jaise note (D-510) yahan nahi aate, sirf Inbox me.
  3. **Last backup:** aakhri backup ka din. 8 din se purana ho (ya koi din likha hi na ho) to laal. Neeche ka form: "Day of the backup" (aaj se pichhle 31 din ki list) aur chhota note (120 akshar tak), phir "Save the backup day". Aage ka din server nahi maanta. Har darj audit me.
  4. **Wakes of the last 24 hours:** server kab jaaga, us jaag me sab services ka pehla pass kab poora hua ("First pass not done" matlab abhi nahi), aur version (Render ka commit, laptop pe `laptop`).
  5. **Har service ka card:** ticker ka aakhri pass, roz ke kaam ("Running", "Stopped at a failed day", "Not started") aur har kaam ka aakhri poora din, dead letters (event, producer se subscriber, galti ka type aur code, koshishein, kab fail hua) aur failed timers. Jo service 5 second me jawab na de, us card pe "Not answering"; baaki page phir bhi dikhta hai.
  6. **Retry:** dead letter ya failed timer ki row pe "Retry", phir dialog me naam aur asar padh ke "Retry". Uski service agle pass me (ek minute ke andar) use ek baar aur chalati hai; kaam ek hi baar hota hai, chahe event kitni baar aaye. Har retry audit me aapke naam se. "Retry all" nahi hai.
- **Dhyaan rahe:** retry ke baad bhi wahi galti aaye to row phir dikhegi; wajah logs me dekhein. Galti ka message page pe nahi aata, sirf type aur code (values chhupi rehti hain).
- **Niyam:** D-505 niyam 1, D-508 niyam 1 se 3.

### Inbox aur is device ke alerts

- **Kab kaam aata hai:** system ke alerts padhne, aur phone ya laptop pe push alerts chalu ya band karne ke liye (`/inbox`). Header ki ghanti dono box ke unread ginti hai (har minute, sirf jab tab dikhe); us pe click se Inbox.
- **Kadam:**
  1. Tabs "Ops" aur "Security" (har tab pe unread ginti), aur "All" ya "Open" (jo abhi theek nahi hue; roz ke saar jaise note kabhi "Open" me nahi, D-510). Tab aur filter address me rehte hain, to link bhej ke wahi khulta hai aur Back pichhla dikhata hai.
  2. Har row: gambhirta ("Severity 1" laal, 2 peela, 3 neela), title, kitni baar aur aakhri baar kab, theek hua to "Resolved". Unread row ke aage gulabi bindu.
  3. Row pe click: side sheet me poori baat, pehli aur aakhri baar, kitni baar, aur kab theek hua ("Not yet"). Row tabhi "read" ho jaati hai.
  4. 50 se zyada hon to neeche "Load more".
  5. **Alerts on this device:** "Turn on" dabane pe browser ijazat maangta hai (sirf isi click pe); "Allow" ke baad ye device har gambhirta 1 ke alert pe notification paata hai, Master band ho tab bhi. Card pe halat (On ya Off), kaunse box, kab se, aur aakhri test push ka nateeja. "Send test push" (ghante me 6 tak) turant ek test notification bhejta hai; "Turn off" pehle poochhta hai.
  6. Notification pe click Master ka Inbox kholta hai.
- **Dhyaan rahe:**
  - **Android:** Chrome me Master kholein, menu (⋮), "Install app"; Home Screen pe "BQ Master" aata hai, aur wahan se Master apni window me khulta hai.
  - **iPhone ya iPad:** push sirf Home Screen wale app me aata hai. Safari me Master kholein, Share, "Add to Home Screen", phir Home Screen se Master khol ke "Turn on" (iOS 16.4 ya naya).
  - Browser me notifications block hon to card "Notifications are blocked" kehta hai: site settings me Master ke liye notifications allow karein, phir "Turn on".
  - Test push "did not go" kahe to us device pe alerts band karke dobara chalu karein.
  - Har din ek test push apne aap bhi aata hai (SR-101).
- **Niyam:** D-508 niyam 4 aur 5, D-483, SR-101.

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
| v1.1.1 se v1.1.2 | 2026-12-14 | Home ki jagah Ops page, aur Inbox ke saath is device ke alerts (D-508). Android pe Master ka install. |
| v1.1.3 | 2026-12-15 | Ops page aur Inbox ke "Open" me roz ke saar jaise note nahi (D-510). |
