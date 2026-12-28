---
date: 2026-12-27
day: R1-D1
work_date: '2026-11-17'
post: P2
status: posted # draft | ready | scheduled | posted (README §2)
posted_at: '2026-12-27 09:00 IST'
link: https://lnkd.in/p/divBkxrJ
covers: '17 Nov ke commits, PR #101 (54 faisle)'
---

# Rebuild Day 1, P2 — 54 faisle, har ek wajah ke saath

```text
Rebuild, Day 1: 54 decisions written down before the first line of new code.
Each one has a reason, the options I weighed, and when to look at it again.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝗱𝗲𝗰𝗶𝗱𝗲𝗱:
• Every backend service owns its own database, and services talk through events and signed calls.
• Finance runs on PostgreSQL, because ledgers and settlements need strict relational rules. Every other service runs on MongoDB.
• Each family of roles gets its own app: 11 apps on one design system.
• Payments are online or by UPI at the door, and new districts open by a setting, not by a code change.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: a decision is only useful later if its reason is written next to it. One short record saves the same discussion from happening twice.

Carousel: how a decision is recorded, the data split, the 11 apps and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #softwarearchitecture #systemdesign #postgresql #mongodb #microservices
```
