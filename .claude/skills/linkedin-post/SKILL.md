---
name: linkedin-post
description: Draft the next Beautinique LinkedIn post (text, hashtags, one image prompt for all carousel slides and the prompts of a 30-second video) in linkedin-posts/, turn slide images into carousel.pdf, or mark a post as scheduled/posted. Use when the user asks for a LinkedIn post or runs /linkedin-post.
---

# LinkedIn post

Rules, statuses and folder layout: `linkedin-posts/README.md`. History: `linkedin-posts/HISTORY.md`.
Read both first, nothing else unless needed (keep tokens low). Ask the user which step they want if unclear.

## Draft a new post

1. `git fetch origin prerelease`. Read the "Kahan tak cover hua" marker (`commit <sha> (PR #N)`) in HISTORY.md.
2. Find new work after the marker, excluding this folder:
   - `git log --oneline <sha>..origin/prerelease -- . ':!linkedin-posts' ':!.claude/skills/linkedin-post'`
   - `gh pr list --base prerelease --state merged --search "merged:>=<marker commit date>" --json number,title,body,mergedAt`
3. No marker yet (first run): build the phase-wise catch-up list in HISTORY "Baaki" from
   `gh pr list --base prerelease --state merged --limit 200 --json number,title,mergedAt` (titles only; group
   by phase, ~1 post per phase), then draft the first item. Later runs take the next "Baaki" item before new work.
4. If nothing worth showing, tell the user and stop.
5. Copy `_template/` to `linkedin-posts/R1-D<N>-<YYYY-MM-DD>/`: one folder per day (R1 = the rebuild series, N = its day number, date = that day's first post, e.g. `R1-D1-2026-12-27`). HISTORY plans two or more posts for that day → each post in its own `P<k>/` inside it (`P1/`, `P2/`), with the `IMAGES.md` and `VIDEO.md` links as `../../IMAGES.md` and `../../VIDEO.md`; one post → files directly in the day's folder. A second post added later → first move the existing files into `P1/`. Fill `post.md`
   (8–10 hashtags as the last line of its text block, no separate file) and `carousel.md` per README §3–4. Facts only from PR bodies/commits. Next day number = the last one in HISTORY plus one, never a gap, also when days without work lie between (owner, README §1).
   Slides are 4:5 portrait (README §4): write each slide's Layout as `top: <text>. Bottom: <picture>.`, never left/right.
   Carousel theme: the project's own (README §4). Keep the template's style line; more colours only from `docs/DESIGN.md` §2.
   **Always fill `video.md` too (owner, README §4 "Video"):** three 10-second 16:9 clips of two scenes each, from this post's slides:
   cover, hook, the two strongest "what was built" slides, lesson, closing. Copy each `Text` from `carousel.md` exactly; write
   each picture as one or two sentences of slow movement. Keep the template's lines above Scene 1 in every clip and the closing scene.
   No colour codes (`#...`) or font names in `video.md`: Flow prints them as text, so describe both in words. Describe an object that must fit or
   connect exactly (shape, size, where it ends up), and call it plain when it must carry no picture.
   **PDF title (owner, README §4):** at most 58 characters, spaces included; count it. `video.md` has the same title.
   **Strengths only (owner, README §3):** before showing the draft, reread the text, slides, video, PDF title and hashtags, and drop
   every line that shows a weakness, mistake, bug, delay or missing piece of the owner or the project. Leave it out or tell the
   true result ("what now holds"); never replace it with something untrue. Nothing strong and true left → tell the user.
6. Add a `draft` row to HISTORY.md (Kya cover hua = PR numbers; Kaam ki date = first to last commit day of those PRs in IST, same as `work_date` in `post.md`; for the owner only, never in the post text or slides), bump its status and change log.
7. `npx prettier --write linkedin-posts`, then show the user the post text, the slide list and one line per video scene.

## Make the PDF

The owner runs this without you, so do it only when asked. The images are in `<folder>/slides/` (`<folder>` = the
post's own folder, with its `P<k>/` if it has one), named by slide number: 1.png, 2.png ... (jpg/jpeg/png/webp).

```bash
npm run linkedin:pdf "linkedin-posts/<folder>/slides"
```

It writes `carousel.pdf` next to the images. It stops, and writes nothing, when a slide of `carousel.md` is missing,
two images have the same number or an image is not 4:5: tell the user which image to make again. Then set `status: ready`.

## Mark as scheduled / posted

When the user says it is scheduled (time) or posted (link): set `status`, `posted_at`, `link` in `post.md`,
update the HISTORY row, move the marker to the last covered `prerelease` commit + PR, add a change log line.

## Commit

Only when the user says so. Everything under `linkedin-posts/` (posts, HISTORY, README, `IMAGES.md`, `VIDEO.md`,
`_template/`) and this skill go straight to `prerelease`, no branch or PR (owner, README §6): from a
`prerelease` checkout, `git pull --rebase`, `npx prettier --check linkedin-posts`, commit only `linkedin-posts/` and
`.claude/skills/linkedin-post/` paths, `git push`. Never force push, never commit `slides/` or `video/`.

## Never

Post to LinkedIn yourself or open LinkedIn in a browser.
