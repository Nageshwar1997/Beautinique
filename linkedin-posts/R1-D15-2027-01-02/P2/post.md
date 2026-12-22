---
date: 2027-01-02
day: R1-D15 # rebuild series ka Day 15 = 2026-12-01 ka kaam
post: P2
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #125'
---

# Rebuild Day 15, P2 — typed API client

```text
Rebuild, Day 15: One typed API client for all 11 apps.
It knows when to try again, when to refresh a session, and when to stay quiet.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• One method per route, made from the shared contracts, with ready options for TanStack Query.
• It tries again only where it is safe: a read, or a call with an idempotency key, at most twice and with a growing pause.
• When a session needs a refresh, all waiting calls share one refresh and then continue.
• Every error becomes one simple shape, so each screen can show a clear message.

A lint rule keeps other network calls out of the apps, so this behaviour is the same everywhere.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: a good client is polite. It waits, it shares work, and it never repeats something that could happen twice.

Carousel: the typed methods, safe retries, the shared refresh, clear errors and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #react #tanstackquery #axios #api #frontend
```
