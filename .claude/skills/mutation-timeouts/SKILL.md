---
name: mutation-timeouts
description: Read the timed-out mutants of the latest full mutation run (the mutation-full.yml workflow) and write the plan to fix them into docs/MUTATION_TIMEOUTS.md, without changing any code. Use only when the user runs /mutation-timeouts or explicitly asks for the mutation timeouts plan.
argument-hint: '[run id]'
disable-model-invocation: true
---

# /mutation-timeouts

Arguments: `$ARGUMENTS` (optional: the GitHub Actions run id; default: the latest finished run).

The weekly plan for the full mutation run's timeouts (D-472; `docs/MUTATION_TIMEOUTS.md` §1 says why a
timeout can hide a surviving mutant). Chat in Hinglish, the doc in Hinglish (like every doc), code and
commands in English. Read only what is needed; no agents. This skill changes no code and never commits:
a fix starts only on the owner's yes, on its own branch and PR (`CLAUDE.md` git flow).

## 1. The run

1. `gh run list --workflow mutation-full.yml --status completed --limit 5 --json databaseId,event,headBranch,headSha,conclusion,createdAt,url`.
   Take the run in the arguments, else the newest. None → say the workflow has not run yet (it needs the
   file on `release`, D-024) and stop.
2. Its row already in `docs/MUTATION_TIMEOUTS.md` §2 → say it was planned already and stop, unless the
   owner asked for this run again.
3. `conclusion` not `success`: say so (failed, timed out or cancelled) and go on with the packages that
   have a report.

## 2. The timeouts

1. Download into a new folder in the scratchpad (never into the repository):
   `gh run download <id> --pattern 'mutation-reports-*' --dir <scratch>/run-<id>` (the reports job
   gathers every package's report there). None (the reports job did not run, such as in a cancelled
   run) → `--pattern 'mutation-report-*'`, a report per package's job. Gone (kept 14 days) → say so and
   stop.
2. Read `timeouts.json` (`reported`, `missing`, `timeouts`: package, file, line, column, mutator,
   replacement, static, tests). No `timeouts.json` → take the mutants with `status: "Timeout"` from
   each `<package>/mutation.json` there.
3. Compare with §3 of the doc by file, mutator and replacement (a line number moves when code above it
   changes): **naye** (not in §3), **hate** (in §3, gone now), **wahi** (still there).

## 3. The kind of each timeout

Group by file and nearby lines; for each group read only the mutated lines and the code around them
(`sed -n`), at the run's commit (`git show <headSha>:<file>`) when it differs from the checkout, and the
test that reaches it when needed. Decide one kind (the doc's §1):

- **Loop:** the change keeps a loop, retry or wait from ever ending (a guard `<` to `<=`, a `while`
  condition to `true`, a backoff to 0). The owner wants no timeout left (D-472 (18)), so it gets a
  plan too: a bound that makes the test fail by itself (Killed) before Stryker's limit. In the code a
  counted loop, or the next try as the next call; in the test a wait of at most 5 s (`within`,
  `createWaits`, `fetchWithin`), a count of tries, or a CPU budget (`cpuBudget`). A synchronous loop
  (Stryker's "Hit limit reached") cannot be broken by a test: write the code so that the mutant
  cannot loop, or throws at once (the doc's §1 step 3).
- **Static** (`static: true`): runs as a module loads or in a `beforeAll`. Plan: move the work out of
  module load into a test or a `beforeEach`, a set-up in `setUpOnce` (`test/utils/hooks.ts`), or make
  the suite that reaches it lighter; check it with the rerun below.
- **Slow test:** a test reaches it but runs past 10 seconds. Plan: speed the test up (fake clock,
  smaller input, no real sleep), then a local `npm run mutation -- <package>` shows it killed.

A group whose kind is unclear stays `Khula` with what to check next; never guess `Theek`.

The check for a `Khula` or static one is the rerun (the doc's §1 step 4):
`npm run mutation -- --timeouts <scratch>/run-<id>/<reports folder> <file:line>...`, each timeout at
its own place only, each place in its own run, 60 s each, one at a time. It runs Stryker (and a
package's containers) for minutes, so only on the owner's yes, in the background. Each timeout's line says what it found:
`Killed` → `Theek`; `Timeout again` → a Loop: the bound to add (the plan); `Survived` → a test to write (the plan);
`NotFound` → the code changed since the run, so read the place again.

## 4. The doc

`docs/MUTATION_TIMEOUTS.md`, by hand (Prettier does not check `docs/`):

1. §2: a new top row: run time in IST, branch and short commit, timeouts, static, naye, hate, and the
   run link.
2. §3: the open list by file: place (`file:line`, mutator), kind, plan, halat. Drop the `hate` ones,
   keep the `wahi` ones (update the line if it moved), add the `naye` ones.
3. The version (Z + 1) and the day's change log line (D-442).
4. HANDOFF §3 gets one line: the run, the counts and the doc link.

## 5. Report

In chat, short: the run (date, branch, result), counts per package, naye and hate, the two or three
plans worth doing first, and the doc link. End with one question: which fix to start (or the rerun of
the `Khula` ones), if any.
