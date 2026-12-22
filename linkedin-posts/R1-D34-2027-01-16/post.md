---
date: 2027-01-16
day: R1-D34 # rebuild series ka Day 34 = 2026-12-20 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #210, #212, #213, #214'
---

# Rebuild Day 34 — memory ka naap, live smoke, weekly check

```text
Rebuild, Day 34: The backend runs in a 512 MB container, and its measured peak is 204 MB.
Real numbers, from a command anyone can run again.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• A memory test in a container set up like the live one: at rest, at cold start, under steady load and at its busiest moment.
• Under steady load, 95% of reads finish in about 58 ms. At the busiest moment, in about 114 ms.
• A live check after each release: open routes, security headers, caching and refusals, all from one command.
• A weekly check that compares every service with its limit, and a "last 7 days" card that shows the alerts themselves are awake.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: measure before you need to. A number taken on a calm day is the best guide for a busy one.

Carousel: the memory test, the live check, the weekly check and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #performance #nodejs #docker #sre #webperformance
```
