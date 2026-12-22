---
date: 2027-01-05
day: R1-D18 # rebuild series ka Day 18 = 2026-12-04 ka kaam
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #137, release PR #140'
---

# Rebuild Day 18 — pehla live deploy aur identity

```text
Rebuild, Day 18: The new Beautinique backend is live.
A gateway and its first services are running, with accounts built to protect the person signing in.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• The first live deploy: the gateway, logs, notifications, audit and identity, running together on Render.
• Separate accounts for each family of apps, so a customer account and a staff account never mix.
• Passwords hashed with argon2id, and checked against known leaked passwords.
• Locks that slow down guessing, and sign-in answers that look alike and take the same time.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: go live while the system is still small. From then on, every step is a small release and never a big one.

Carousel: the first live deploy, the accounts, the sign-in protection and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #identity #authentication #appsec #deployment #render
```
