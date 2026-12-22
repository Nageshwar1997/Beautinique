---
date: 2027-01-08
day: R1-D24 # rebuild series ka Day 24 = 2026-12-10 ka kaam
post: P3
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #167, #168, #170'
---

# Rebuild Day 24, P3 — media service

```text
Rebuild, Day 24: Uploads now go straight to storage, and every file is checked by its bytes before anyone can use it.
Images arrive ready for the screen.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• A media service that keeps a record of each file: who added it, what it is for, and how long it stays.
• The type is read from the file's own bytes, together with its size, before the file is accepted.
• Public images are served as WebP in eight named sizes. Private images are resized and cleaned of hidden data on the server.
• Files leave on their set date, and a weekly match keeps storage and records the same.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: give each file a purpose and an end date when it arrives. Storage then stays tidy by itself.

Carousel: direct uploads, the byte check, the image sizes, private files and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #cloudinary #webperformance #imageoptimization #nodejs #backend
```
