---
date: 2027-01-07
day: R1-D23 # rebuild series ka Day 23 = 2026-12-09 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #138, #161'
---

# Rebuild Day 23 — staff sign-in, authenticator, step-up

```text
Rebuild, Day 23: Staff sign-in is ready: a password, then an authenticator code, then a fresh code for every sensitive action.
Three layers, one smooth path.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• A right password gives a short one-time ticket, and only the authenticator code turns it into a session.
• Sessions live in host-only, HttpOnly cookies, and the refresh token changes at each use. If an old one appears, the session ends and the person is told.
• Step-up: a sensitive action asks for a new code, and that approval lasts five minutes.
• Ten recovery codes that work once each, and an authenticator secret that is stored encrypted.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: ask for more proof only when more is at stake. Security feels light when it matches the moment.

Carousel: the two steps, the session, step-up, recovery codes and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #authentication #mfa #appsec #websecurity #nodejs
```
