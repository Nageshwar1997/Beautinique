---
date: 2027-01-11
day: R1-D27 # rebuild series ka Day 27 = 2026-12-13 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #179'
---

# Rebuild Day 27 — Master app aur pehla E2E

```text
Rebuild, Day 27: The first app is here: Master, the owner's control room.
Its sign-in is tested in a real browser against the real services.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• The Master app with sign-in, first setup, password reset, a security page and help.
• One hosting template for all apps, with strict security headers and no unsafe script rules.
• A size budget in CI. Staff apps may load 350 kB of JavaScript before the first paint, and Master uses 305 kB.
• The first end-to-end flow in Playwright: it builds the app and the gateway, starts real containers and signs in like a person.

Every app after this one uses the same template, the same budget and the same test setup.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: make the first app the pattern for the rest. The care goes in once and is used eleven times.

Carousel: the Master app, the hosting template, the size budget, the browser test and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #react #vite #playwright #webperformance #vercel
```
