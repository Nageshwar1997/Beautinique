# MUTATION TIMEOUTS: Beautinique

> **Status:** v1.0.9 (2026-12-08). Kernel packages ke hafte ke poore mutation run ke timeouts ka record aur unke fix ka plan (D-472).

## 1. Kaise chalta hai

1. **Run:** [mutation-full.yml](../.github/workflows/mutation-full.yml) har ravivar 02:00 IST pe `prerelease` ka code jaanchta hai, aur owner jab chahe haath se bhi ([OPERATIONS.md](OPERATIONS.md) §2 niyam 13), har package apni job me saath-saath. Aakhri job `reports` ka step `Timeouts` har poore hue package ki report se timeouts nikaalta hai: `timeouts.json` artifact `mutation-reports-<attempt>` me (14 din), aur run ke Summary page pe package-wise ginti aur har timeout ki jagah. Wo job na chale (jaise cancel hua run) to har package ki report apne artifact `mutation-report-<package>` me.
2. **Plan:** owner Monday ko (ya run ke baad jab bhi) `/mutation-timeouts` chalata hai; Claude Monday ko Beautinique ke kaam pe ye yaad dilata hai (CLAUDE.md). Skill aakhri run ka `timeouts.json` laati hai, pichhle record se milati hai, har timeout ki kism tay karti hai aur §2 aur §3 me likhti hai. Code ka fix sirf owner ki haan ke baad, apni branch aur PR me.
3. **Timeout ka matlab:** timeout wala mutant "pakda gaya" gina jaata hai, to run laal nahi hota. Par owner ko koi timeout nahi chahiye (2026-12-08, D-472 (18)): har kism ka fix hai. Teen kism:
   - **Loop:** mutant ne loop, retry ya intezaar ko kabhi khatam na hone diya. Fix: uski seema, taaki test khud fail ho (Killed). Code me loop ginti ka (jaise `TICK_READS`, `BEGIN_TRIES`), ya agla try agli call jo database ka intezaar karti hai; test me har intezaar 5 s tak (`within`, `createWaits`, `fetchWithin`), retry ki ginti pe fail, aur bade input ke loop pe CPU ka budget (`cpuBudget`). Ek synchronous loop ke beech koi test fail nahi ho sakta, to wahan code hi aisa likha jaata hai ki mutant ant-heen na ho (jaise `Reflect.get` text pe turant TypeError deta hai).
   - **Static:** module load ya `beforeAll` me chalne wala code (report me `static`); Stryker uske liye poora suite chalata hai, jo 10 second ki seema paar karta hai. Plan: code load se bahar, ya test halka, ya lambe timeout se alag se jaanch.
   - **Dheema test:** test mutant tak pahunchta hai par 10 second se lamba chalta hai; yahan bacha mutant chhup sakta hai. Plan: test tez (nakli ghadi, chhota input), aur jaanch ki mutant sach me maara gaya.
4. **60 second se dobara:** kism saaf na ho, ya fix ke baad jaanch, to timeouts unki jagah pe dobara: `npm run mutation -- --timeouts <reports> [<package|file|file:line>...]`, jahan `<reports>` run ka utra folder hai (`<reports>/<package>/mutation.json`, jaise `mutation-reports-1`). Har timeout sirf apni jagah pe mutate hota hai (block ke andar ke mutants nahi), 60 second ki seema, ek waqt me ek mutant; har jagah ka apna Stryker run, aur int tests wale package me har jagah ke naye containers, taaki ek mutant ka chhoda hua (jaise test ka fail point lock) agli jagah tak na pahunche. Har timeout ka natija: `Killed`, `Survived` (bacha, test chahiye), `Timeout again` (Loop) ya `NotFound` (run ke baad code badla). Report har jagah ke apne folder `reports/mutation-rerun/<package>/<jagah>/` me.

## 2. Hafte ka record

Har run ki ek row, naya upar.

| Run (IST) | Branch aur commit | Timeouts | Static | Naye | Hate | Run |
| --------- | ----------------- | -------- | ------ | ---- | ---- | --- |
| 2026-12-08 19:43 (haath ka) | `fix/mutation-ignored-and-load-errors`, `bdffb0a` | 0 | 0 | 0 | 1 | [48078917653](https://github.com/Nageshwar1997/Beautinique/actions/runs/48078917653) |
| 2026-12-08 18:39 (haath ka) | `fix/mutation-ignored-and-load-errors`, `480637e` | 1 | 0 | 0 | 19 | [48067094245](https://github.com/Nageshwar1997/Beautinique/actions/runs/48067094245) |
| 2026-12-08 17:29 (haath ka) | `fix/mutation-ignored-and-load-errors`, `3273d0e` | 20 | 2 | 0 | 14 | [48055049113](https://github.com/Nageshwar1997/Beautinique/actions/runs/48055049113) |
| 2026-12-08 14:19 (haath ka) | `fix/mutation-ignored-and-load-errors`, `89a1d58` | 34 | 4 | 1 | 143 | [48023274146](https://github.com/Nageshwar1997/Beautinique/actions/runs/48023274146) |
| 2026-12-08 09:37 (haath ka) | `prerelease`, `eb8ec67` | 176 | 19 | 0 | 35 | [47984155143](https://github.com/Nageshwar1997/Beautinique/actions/runs/47984155143) |
| 2026-12-07 10:40 (haath ka) | `fix/mutation-full-parallel`, `8260233` | 211 | 23 | 211 | 0 | [47754329787](https://github.com/Nageshwar1997/Beautinique/actions/runs/47754329787) |

## 3. Khule timeouts aur plan

File-wise: jagah (`file:line`, mutator), kism, plan aur halat (`Khula`, `Fix PR me`, `Theek`). Ek row ek file ki paas ki lines ka group; jagah me `line:column Mutator`, aur khule mutants ke saath unka badla hua code.

Aakhri run (2026-12-08 19:43, [48078917653](https://github.com/Nageshwar1997/Beautinique/actions/runs/48078917653), `fix/mutation-ignored-and-load-errors`, `bdffb0a`) me 0 timeouts: aathon kernel packages ke 6424 mutants sab Killed (0 Survived, 0 Ignored, 0 RuntimeError). Abhi koi timeout khula nahi.

Run 47984155143 ke 176 timeouts is branch ke fix se chaar runs me khatam hue (§2: 34, 20, 1, 0). Beech me ek naya aaya (`transaction.ts` ka static StringLiteral `""`), wo bhi agle run me hata. Har group ki seema §1 kadam 3 jaisi (ginti ka loop, test ka har intezaar 5 s tak, koshishon ki ginti pe fail); bache teen ki baat [LESSONS.md](LESSONS.md) §6 ("Poore run ko saaf karne ke sabak"): khuli transaction ka `dropDatabase` ko rokna, 60 s ke rerun ka Killed jo poore run me Timeout tha, aur mutant pe pass par dheema test (`inbox.ts:288`). Har group ka purana plan git ke itihaas me.

| Jagah | Kism | Plan | Halat |
| ----- | ---- | ---- | ----- |

## Change log

| Version | Date       | Badlav                                                                                                 |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| v1.0.0  | 2026-12-04 | Nayi file: hafte ke poore run ke timeouts ka record aur plan, `/mutation-timeouts` ka tareeka (D-472). |
| v1.0.1 se v1.0.7 | 2026-12-07 | §1: har package ki apni job, `reports` job ka `Timeouts`, aur uske na chalne pe har package ka artifact (D-472 (15)). Pehla `/mutation-timeouts`: run 47754329787 ke 211 timeouts §2 aur §3 me (173 Theek, 38 Khula). §1 kadam 4: timeouts ka 60 second ka rerun `npm run mutation -- --timeouts` (D-472 (17)); 38 khule ka 60 s rerun: 25 Killed, 13 phir Timeout, 0 bache, to saare 211 `Theek`. §1 kadam 4 me har jagah ka apna run; teen fix ke baad 36 ka dobara rerun: 32 Killed, 4 phir Timeout (Loop), `money.ts:16` timeout ke peeche bacha tha (test me fix); `repository.ts:196` test ke loop ki seema se Killed; ticker me ek timer ek tick me ek baar, to `ticker.ts:124-142` Killed; `decode.ts:79-81` sirf dheemapan, Timeout hi theek. |
| v1.0.8 se v1.0.9 | 2026-12-08 | Run 47984155143 §2 me (176 timeouts, naye 0, hate 35). Owner ne kaha koi timeout nahi chhodna (D-472 (18)): §1 me Loop ka bhi fix (seema), §3 naye sire se, logger ke 7, contracts ke 6 aur server-kit ke 21 local run me Killed (`Theek`), baaki 142 `Fix PR me` (containers wale packages, CI ke run se jaanch). Branch ke chaar poore runs §2 me (34, 20, 1, 0 timeouts); aakhri run 48078917653 me 6424 me sab Killed, to §3 khaali. |
