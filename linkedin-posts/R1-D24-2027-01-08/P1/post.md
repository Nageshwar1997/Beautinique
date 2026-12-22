---
date: 2027-01-08
day: R1-D24 # rebuild series ka Day 24 = 2026-12-10 ka kaam
post: P1
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #163, #164'
---

# Rebuild Day 24, P1 — API gate, session cache, rate limits

```text
Rebuild, Day 24: Every API request now passes one gate before it reaches any service.
Route, app, origin, version and session, always in the same order.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• The gate reads the shared contracts, then checks the route, the calling app, where the request comes from and the app's version.
• Checked sessions are cached for up to 60 seconds, and any change to a session or account shows on the very next request.
• Rate limits count by network and by account, with extra care for sign-in and codes.
• Each answer leaves one clean log line: the route's pattern, the status and the time, never the full address.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: put the common checks in one place, in one order. Services can then focus on their own work.

Carousel: the gate, the session cache, the rate limits, the log line and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #apigateway #ratelimiting #backend #websecurity #valkey
```
