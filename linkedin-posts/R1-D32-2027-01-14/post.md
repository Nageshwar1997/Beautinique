---
date: 2027-01-14
day: R1-D32 # rebuild series ka Day 32 = 2026-12-18 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #202'
---

# Rebuild Day 32 — proxy ke peeche asli IP

```text
Rebuild, Day 32: Three proxies stand between a visitor and the server. The platform now knows exactly whose address is the real one.
Measured on the live system, then locked in with tests.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• The live path was measured step by step, and the gateway reads the visitor's address from that exact position.
• Extra addresses added by a sender are ignored, and tests send such forged entries to prove it.
• Rate limits, sign-in locks and the audit log all work from that one trusted address.
• Form fields in a row now line up perfectly, whatever the length of their labels or messages, using CSS subgrid.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: measure the real path before trusting it. One live measurement is worth more than ten diagrams.

Carousel: the measured path, the forged entries, the aligned fields and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #networking #websecurity #css #backend #nodejs
```
