---
date: 2026-12-30
day: R1-D10 # rebuild series ka Day 10 = 2026-11-26 ka kaam
post: P2
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #111, #113'
---

# Rebuild Day 10, P2 — ek contract se teen cheezein, aur trie

```text
Rebuild, Day 10: Describe an API route once, and get the gateway map, the OpenAPI file and a typed client from it.
They always match, because they come from one place.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• shared-contracts: each route states its path, apps, permission, rate limit class, input, output and errors.
• The gateway's route list, an OpenAPI 3.1 document and the typed client are all made from that one contract.
• A call that the contract does not allow does not even compile, and unknown fields are refused.
• Route lookup uses a trie built at start. With 100,000 routes, one lookup takes about a microsecond.

Events have contracts too, and a secret or personal field cannot be part of an event.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: when one source makes every copy, the copies cannot drift apart. The right data structure then keeps it fast.

Carousel: one contract, three outputs, the trie and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #api #openapi #zod #datastructures #backend
```
