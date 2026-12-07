# MUTATION TIMEOUTS: Beautinique

> **Status:** v1.0.1 (2026-12-07). Kernel packages ke hafte ke poore mutation run ke timeouts ka record aur unke fix ka plan (D-472). Abhi §2 me koi run darj nahi.

## 1. Kaise chalta hai

1. **Run:** [mutation-full.yml](../.github/workflows/mutation-full.yml) har ravivar 02:00 IST pe `prerelease` ka code jaanchta hai, aur owner jab chahe haath se bhi ([OPERATIONS.md](OPERATIONS.md) §2 niyam 13), har package apni job me saath-saath. Aakhri job `reports` ka step `Timeouts` har poore hue package ki report se timeouts nikaalta hai: `timeouts.json` artifact `mutation-reports-<attempt>` me (14 din), aur run ke Summary page pe package-wise ginti aur har timeout ki jagah. Wo job na chale (jaise cancel hua run) to har package ki report apne artifact `mutation-report-<package>` me.
2. **Plan:** owner Monday ko (ya run ke baad jab bhi) `/mutation-timeouts` chalata hai; Claude Monday ko Beautinique ke kaam pe ye yaad dilata hai (CLAUDE.md). Skill aakhri run ka `timeouts.json` laati hai, pichhle record se milati hai, har timeout ki kism tay karti hai aur §2 aur §3 me likhti hai. Code ka fix sirf owner ki haan ke baad, apni branch aur PR me.
3. **Timeout ka matlab:** timeout wala mutant "pakda gaya" gina jaata hai, to run laal nahi hota. Teen kism:
   - **Loop:** mutant ne loop, retry ya intezaar ko kabhi khatam na hone diya; test ne sahi pakda. Fix nahi.
   - **Static:** module load ya `beforeAll` me chalne wala code (report me `static`); Stryker uske liye poora suite chalata hai, jo 10 second ki seema paar karta hai. Plan: code load se bahar, ya test halka, ya lambe timeout se alag se jaanch.
   - **Dheema test:** test mutant tak pahunchta hai par 10 second se lamba chalta hai; yahan bacha mutant chhup sakta hai. Plan: test tez (nakli ghadi, chhota input), aur jaanch ki mutant sach me maara gaya.

## 2. Hafte ka record

Har run ki ek row, naya upar.

| Run (IST) | Branch aur commit | Timeouts | Static | Naye | Hate | Run |
| --------- | ----------------- | -------- | ------ | ---- | ---- | --- |

## 3. Khule timeouts aur plan

File-wise: jagah (`file:line`, mutator), kism, plan aur halat (`Khula`, `Fix PR me`, `Theek`). Abhi khaali.

## Change log

| Version | Date       | Badlav                                                                                                 |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| v1.0.0  | 2026-12-04 | Nayi file: hafte ke poore run ke timeouts ka record aur plan, `/mutation-timeouts` ka tareeka (D-472). |
| v1.0.1  | 2026-12-07 | §1: har package ki apni job, `reports` job ka `Timeouts`, aur uske na chalne pe har package ka artifact (D-472 (15)). |
