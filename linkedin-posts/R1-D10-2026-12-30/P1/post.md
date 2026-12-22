---
date: 2026-12-30
day: R1-D10 # rebuild series ka Day 10 = 2026-11-26 ka kaam
post: P1
status: draft # draft | ready | scheduled | posted (README §2)
posted_at:
link:
covers: 'PR #109, #110'
---

# Rebuild Day 10, P1 — paisa, ghadi aur India ke validators

```text
Rebuild, Day 10: ₹49 at 5% GST is ₹46.66 + ₹1.17 + ₹1.17, exact to the last paisa, every time.
Money now has its own package.

𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁: Beautinique is a beauty-only e-commerce platform for India: brands sell on one storefront, all stock sits in one warehouse, in-house partners deliver, and every role has its own app. A portfolio project, built to production standards.

𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:
• shared-money: amounts in whole paise and BigInt maths, so no decimal is ever lost. Tax parts always add up to the price.
• Discounts are shared across items by the largest remainder, so the split is fair and always the same.
• shared-validators: GSTIN with its check character, PAN, IFSC, pincode, UPI ID, email and phone.
• shared-clock: one injected clock and the Indian calendar day, so time in tests is always under control.

Property tests try random amounts and check that the total still matches.

𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆: money, time and identity numbers look simple, and every feature depends on them. Build them once, and build them strictly.

Carousel: money in paise, India's validators, one clock and the lesson.

Code: https://github.com/Nageshwar1997/Beautinique

#buildinpublic #webdev #softwareengineering #typescript #fintech #gst #india #testing #opensource
```
