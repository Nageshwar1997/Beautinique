---
date: 2027-01-04
day: R1-D17 # rebuild series ka Day 17 = 2026-12-03 ka kaam
post: P2
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #134, #135'
---

# Rebuild Day 17, P2 — audit aur hash chain

```text
Rebuild, Day 17: Every important action now leaves a record that nobody can quietly change.
Not even the system that wrote it.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• An audit service that keeps who did what, and when, including requests that were refused.
• Its database user can only add and read. It has no right to change or delete.
• Each day is closed into a hash chain that is checked again daily, and the day's hash is also kept by a second service.
• Reading the audit log needs a reason and a fresh code, and that read is recorded too.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: trust is stronger when it can be checked. A hash chain turns "please believe the log" into simple maths.

Carousel: the records, the hash chain, the daily check and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #auditlog #appsec #cryptography #backend #dataintegrity
```
