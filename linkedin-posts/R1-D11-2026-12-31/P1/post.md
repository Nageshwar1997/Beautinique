---
date: 2026-12-31
day: R1-D11 # rebuild series ka Day 11 = 2026-11-27 ka kaam
post: P1
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #116'
---

# Rebuild Day 11, P1 — outbox, inbox, dispatcher aur timers

```text
Rebuild, Day 11: A saved change and its event now travel together, or not at all.
That is the base of reliable work between services.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• Outbox: an event is written in the same transaction as the change it describes.
• Inbox: the effect and its record are saved together, so an event that arrives twice acts once.
• Dispatcher: events of one record arrive in order, with eight tries spread over time, then an alert to the owner.
• Timers and daily jobs: they catch up in order after a restart, and queues put lost work back without duplicates.

It runs the same way in one process or across separate services.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: plan for the message that arrives late, twice or after a restart. Then each of those is just a normal day.

Carousel: the outbox, the inbox, ordered delivery, timers and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #eventdriven #distributedsystems #backend #mongodb #bullmq
```
