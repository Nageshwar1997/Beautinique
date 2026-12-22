---
date: 2027-01-03
day: R1-D16 # rebuild series ka Day 16 = 2026-12-02 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #126, #128'
---

# Rebuild Day 16 — gateway aur edge guard

```text
Rebuild, Day 16: The front door of the platform is up: one gateway that starts every service and checks every visitor.
The same code runs as one process or as many.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• Two ways to run: all services in one process, or each one in its own.
• At start, the gateway checks how services depend on each other, and stops if something does not fit.
• The edge guard answers only requests that come through a known app. Everything else gets a short, empty refusal.
• A clean shutdown: running requests finish first, then services close in order, and the logs close last.

The logs service is the first to join, with request logs kept in compressed chunks.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: build a thin version of the whole path early. One real request teaches more than ten finished parts on a shelf.

Carousel: the two ways to run, the edge guard, the clean shutdown and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #apigateway #backend #nodejs #microservices #security
```
