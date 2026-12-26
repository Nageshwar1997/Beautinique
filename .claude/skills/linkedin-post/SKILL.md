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
5. Copy `_template/` to `linkedin-posts/R1-D<N>-<YYYY-MM-DD>/`: one folder per day (R1 = the rebuild series, N = its day number, date = that day's first post, e.g. `R1-D1-2026-12-22`). HISTORY plans two or more posts for that day → each post in its own `P<k>/` inside it (`P1/`, `P2/`), with the `IMAGES.md` and `VIDEO.md` links as `../../IMAGES.md` and `../../VIDEO.md`; one post → files directly in the day's folder. A second post added later → first move the existing files into `P1/`. Fill `post.md`
   (8–10 hashtags as the last line of its text block, no separate file) and `carousel.md` per README §3–4. Facts only from PR bodies/commits. Next day number from HISTORY.
   Slides are 4:5 portrait (README §4): write each slide's Layout as `top: <text>. Bottom: <picture>.`, never left/right.
   Carousel theme: the project's own (README §4). Keep the template's style line; more colours only from `docs/DESIGN.md` §2.
   **Always fill `video.md` too (owner, README §4 "Video"):** three 10-second 16:9 clips of two scenes each, from this post's slides:
   cover, hook, the two strongest "what was built" slides, lesson, closing. Copy each `Text` from `carousel.md` exactly; write
   each picture as one or two sentences of slow movement. Keep the template's lines above Scene 1 in every clip and the closing scene.
   No colour codes (`#...`) or font names in `video.md`: Flow prints them as text, so describe both in words. Describe an object that must fit or
   connect exactly (shape, size, where it ends up), and call it plain when it must carry no picture.
   **Strengths only (owner, README §3):** before showing the draft, reread the text, slides, video, PDF title and hashtags, and drop
   every line that shows a weakness, mistake, bug, delay or missing piece of the owner or the project. Leave it out or tell the
   true result ("what now holds"); never replace it with something untrue. Nothing strong and true left → tell the user.
6. Add a `draft` row to HISTORY.md (Kya cover hua = PR numbers; Kaam ki date = first to last commit day of those PRs in IST, same as `work_date` in `post.md`; for the owner only, never in the post text or slides), bump its status and change log.
7. `npx prettier --write linkedin-posts`, then show the user the post text, the slide list and one line per video scene.

## Make the PDF

When images are in `<folder>/slides/` (`<folder>` = the post's own folder, with its `P<k>/` if it has one; 1.jpg, 2.jpg ... named by slide number; jpg/jpeg/png/webp), run from the repo root (uses the
repo's Playwright; module resolution needs the repo root as cwd):

```bash
node --input-type=module - linkedin-posts/<folder>/slides <<'EOF'
const { chromium } = await import('playwright');
const fs = await import('node:fs');
const path = await import('node:path');
const dir = process.argv.at(-1);
const files = fs.readdirSync(dir).filter((f) => /^\d+\.(png|jpe?g|webp)$/i.test(f)).sort((a, b) => parseInt(a) - parseInt(b));
if (files.length === 0) throw new Error(`No slides (1.jpg, 2.jpg ...) in ${dir}`);
if (new Set(files.map((f) => parseInt(f))).size !== files.length) throw new Error(`Two files share a slide number: ${files.join(', ')}`);
const type = (f) => ({ jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp' })[f.split('.').pop().toLowerCase()];
const pages = files.map((f) => `<div class="p"><img src="data:image/${type(f)};base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}"></div>`).join('');
const html = `<style>@page{size:1280px 1600px;margin:0}body{margin:0}.p{width:1280px;height:1600px;background:#fff;break-after:page}.p:last-child{break-after:auto}img{width:100%;height:100%;object-fit:contain;display:block}</style>${pages}`;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html);
// 1280 x 1600 is a 4:5 size that Chromium does not round (1080 x 1350 leaves a thin white line at the bottom).
// Close to 4:5: fill the page, so no thin white edge. Any other shape: fitted whole, with white bars, and reported.
const shapes = await page.$$eval('img', (imgs) => Promise.all(imgs.map(async (img) => {
  await img.decode();
  const near = Math.abs(img.naturalWidth / img.naturalHeight / 0.8 - 1) <= 0.04;
  if (near) img.style.objectFit = 'cover';
  return { near, size: `${img.naturalWidth} x ${img.naturalHeight}` };
})));
shapes.forEach(({ near, size }, i) => near || console.warn(`NOT 4:5: ${files[i]} (${size})`));
await page.pdf({ path: path.join(dir, 'carousel.pdf'), width: '1280px', height: '1600px', printBackground: true });
await browser.close();
console.log(`${files.length} slides -> ${path.join(dir, 'carousel.pdf')}`);
EOF
```

Check the printed slide count matches `carousel.md`. A `NOT 4:5` line means that slide gets white bars: tell the
user to make that image again in 4:5. If Chromium is missing: `npx playwright install chromium`. Then set `status: ready`.

## Mark as scheduled / posted

When the user says it is scheduled (time) or posted (link): set `status`, `posted_at`, `link` in `post.md`,
update the HISTORY row, move the marker to the last covered `prerelease` commit + PR, add a change log line.

## Commit

Only when the user says so. Everything under `linkedin-posts/` (posts, HISTORY, README, `IMAGES.md`, `VIDEO.md`,
`_template/`) and this skill go straight to `prerelease`, no branch or PR (owner, README §6): from a
`prerelease` checkout, `git pull --rebase`, `npx prettier --check linkedin-posts`, commit only `linkedin-posts/` and
`.claude/skills/linkedin-post/` paths, `git push`. Never force push, never commit `slides/`.

## Never

Post to LinkedIn yourself or open LinkedIn in a browser.
