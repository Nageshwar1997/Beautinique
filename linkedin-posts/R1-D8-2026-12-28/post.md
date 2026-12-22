---
date: 2026-12-28
day: R1-D8 # rebuild series ka Day 8 = 2026-11-24 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #104, #105'
---

# Rebuild Day 8 — packages ka CLI aur publish

```text
Rebuild, Day 8: Seven commands now run the whole life of a package.
From the first file to a safe publish.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• create and build: a new package starts from a template, and builds run in dependency order.
• verify: types, lint, tests, exports, the packed files and a secret check, on every pull request.
• status and publish: a clear plan first, then a confirmation. A stopped run can be started again safely.
• republish and update-deps: versions, changelogs and the lockfile move together, or go back together.

The tests use a fake npm registry in its own process, so they never touch the real one. The GitHub workflow uses short-lived identity and signed provenance, not stored tokens.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: show the plan before the action. A tool that says what it will do is a tool you can trust.

Carousel: the commands, the fake registry, the publish plan and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #npm #opensource #cli #devtools #supplychainsecurity
```
