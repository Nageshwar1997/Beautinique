---
date: 2027-01-15
day: R1-D33 # rebuild series ka Day 33 = 2026-12-19 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #204, #206, #208'
---

# Rebuild Day 33 — Settings, kill switches, Access

```text
Rebuild, Day 33: The owner can now change how the platform behaves in seconds, without a deploy.
Each change needs a fresh code and leaves a record.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• A Settings page for sign-in, notification and upload limits. Each value has a safe lowest and highest point, and each change asks for a reason.
• Kill switches: one switch can pause a part of the platform, starting with uploads, and people see a clear "Paused right now" message.
• An Access page to manage who may sign in, and one button that ends all other sessions.
• The change and its audit record are saved in one transaction.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: give power with rails. A setting is safe to change when its limits, its reason and its record come along with it.

Carousel: settings, kill switches, access control, the audit trail and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #featureflags #operations #react #appsec #backend
```
