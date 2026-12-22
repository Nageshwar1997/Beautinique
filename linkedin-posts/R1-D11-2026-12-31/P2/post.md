---
date: 2026-12-31
day: R1-D11 # rebuild series ka Day 11 = 2026-11-27 ka kaam
post: P2
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #117, #118, #120'
---

# Rebuild Day 11, P2 — field encryption aur media ports

```text
Rebuild, Day 11: Private fields now have strong encryption ready, with each value tied to the exact record it belongs to.
All of it with Node's own crypto and no extra library.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• Field encryption with AES-256-GCM, a new IV for each value, and key rotation built in.
• Blind indexes: a record can be found by an encrypted value without opening it.
• Sealed copies: the live server can lock held data, and only an offline key can open it.
• Media ports: file types are read from the bytes, not from the name, with fakes that keep tests fast.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: design keys to change from the first day. Rotation is easy when every value carries the id of its key.

Carousel: field encryption, blind indexes, sealed copies, media ports and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #cryptography #appsec #nodejs #privacy #encryption
```
