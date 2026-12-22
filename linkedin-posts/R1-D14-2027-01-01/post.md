---
date: 2027-01-01
day: R1-D14 # rebuild series ka Day 14 = 2026-11-30 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #121'
---

# Rebuild Day 14 — mutation testing, 8 kernel packages

```text
Rebuild, Day 14: Who tests the tests? A tool that changes the code on purpose and waits for a test to notice.
Eight core packages, and no change goes undetected.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• Mutation testing with StrykerJS on the packages every service stands on: money, contracts, config, logging, server kit, database, events and encryption.
• Each run works on its own copy of the repository, with its own containers, so daily work is never touched.
• On a pull request, only the changed lines are tested this way, so the answer comes quickly.
• The CI gate needs this check to pass, just like lint and types.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: coverage says a line was run. Mutation testing says a test would notice if that line were different. For core code, the second answer is the one that counts.

Carousel: how it works, the eight packages, the CI gate and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #mutationtesting #testing #stryker #vitest #qualityassurance
```
