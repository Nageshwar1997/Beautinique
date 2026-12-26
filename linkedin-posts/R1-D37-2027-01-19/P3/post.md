---
date: 2027-01-19
day: R1-D37
work_date: '2026-12-23'
post: P3
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #245'
---

# Rebuild Day 37, P3 — encrypted backup aur jaancha hua restore

```text
Rebuild, Day 37: A backup is only as good as its restore.
So I built both, and the restore checks everything it opens.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• One command that reads every service's database with a read-only user and writes one encrypted backup.
• A new key for each backup, sealed with a public key. The private key that opens it is kept apart.
• Each document is compared byte for byte as it is written, and each file is read back from the disk before the backup counts as done.
• A restore into fresh containers that checks the counts, the content, the indexes and the audit chain. Then it starts the gateway on the restored data.

The full path, from the backup to a running gateway, is tested on development data.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: practise the way back. Confidence in a backup comes from watching it open.

Carousel: the backup, the two keys, the checks, the restore and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #mongodb #backup #disasterrecovery #encryption #devops
```
