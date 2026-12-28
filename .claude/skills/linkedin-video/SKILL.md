---
name: linkedin-video
description: Make the finished 30-second video (one MP4, 1920x1080, or 1080x1920 for Shorts and stories, with soft sound) of a Beautinique LinkedIn post from its video.md, drawn and rendered with code on this computer, without a video AI or credits. Use when the user asks to make, render or change a post's video or runs /linkedin-video.
---

# LinkedIn video

One post becomes **one 30-second film**, never three 10-second clips. Its six scenes of 5 seconds come from the
post's `video.md`. The lines there about clips ("clip 1 of 3", "Start exactly from the given start frame") are for
video AI tools: ignore them here.

- **Text:** the tool reads every on-screen word from the `Text` lines of `video.md`, so never type it in `film.js`.
  Wrong text → fix `video.md` (its text must match `carousel.md`).
- **Pictures:** you draw scenes 1 to 5 in the post's `film.js`, from the `Scene` lines. Scene 6, the closing, is
  built in and the same in every film.
- **Needs:** Node and Chrome or Edge. No install, no `ffmpeg`, no network.

## Make a film

`<post>` is the post's own folder, with its `P<k>/` if it has one. Several posts that day and the user did not say
which → ask. The first series (`D1-2026-11-03` to `D7-2026-11-09`) has no video.

1. Read `<post>/video.md` (only the `Scene` and `Text` lines), `kit/parts.js`, and one finished film as the example:
   `linkedin-posts/R1-D1-2026-12-27/P2/film.js`.
2. Write `<post>/film.js`: its default export is five `{ art, sounds, move }`, one for each of scenes 1 to 5.
   - `art(t)` returns the SVG of that moment. `t` is the scene's own time in seconds; it runs to 6.1, because the
     picture stays while the camera leaves, so everything must be at rest by 4.5.
   - The canvas is 840 x 840, to the right of the text. Keep things at rest inside it.
   - Only `t` decides the frame: no clock, no random numbers.
   - `sounds` are `[name, second, length?]` from `kit/sound.js`: `glide`, `draw`, `shine`, `tap`, `chime`. Put each
     on the movement it belongs to. The camera's own sound is added for you.
   - `move` (optional) is how the camera leaves the scene: `up`, `down` or `zoom`. Without it they take turns.
3. Look before rendering, about 10 seconds a time:

   ```bash
   node .claude/skills/linkedin-video/scripts/film.mjs <post> --look
   node .claude/skills/linkedin-video/scripts/film.mjs <post> --look 4.8,9.6,13.4
   ```

   Read the `film-look.jpg` it names (in the temp folder, not in the post). The first form shows 24 moments, the second only yours; up to four are shown
   large. Look at every scene at rest once large, and at the moves between scenes (5.2 to 6, 10.2 to 11 and so on).
   Fix and look again until all of "What good looks like" holds.

4. Render, in the background (about a minute and a half):

   ```bash
   node .claude/skills/linkedin-video/scripts/film.mjs <post>
   ```

   It writes `horizontal-v.mp4` (the video) and `horizontal-c.jpg` (its cover: a full picture for LinkedIn's
   thumbnail, since the film opens on an empty background) into `<post>/video/` (not in git), over the ones
   there: a video that did not come from `film.js` cannot be made again, so keep a copy first. `film-sheet.jpg`, taken from the finished file, goes to the temp folder.

5. The tool itself plays the file back and stops if a picture is missing or is not the drawn one. Check its report:
   30 seconds, `1920x1080`, `peak` below 0.5, and `loudness` (dB, one number a second)
   quiet but not silent: about -25 to -60, lower only in a pause between two movements and at the very end. Read
   `film-sheet.jpg`. Then send the user `horizontal-v.mp4` and say plainly that you checked frames and sound
   levels, but did not hear it.

## The tall film (Shorts, Instagram story)

The same `film.js` also gives a 1080x1920 film: text above, picture below, the camera moves sideways. Only when the user
asks for it (YouTube Shorts, Instagram story or Reel, "khada"). Add `--tall` to both commands:

```bash
node .claude/skills/linkedin-video/scripts/film.mjs <post> --tall --look
node .claude/skills/linkedin-video/scripts/film.mjs <post> --tall
```

It writes `vertical-v.mp4` and `vertical-c.jpg` next to the wide film's files, and never touches those. Its sheets are
`film-look-tall.jpg` and `film-sheet-tall.jpg`. Look at every scene at rest: the picture's top (y = 0 of the canvas) is just
under the text, and what rises above it is hidden. The report must say `1080x1920`. The sizes are in `kit/size.js` and at
the end of `kit/film.css`.

## What good looks like

- **Style:** premium and calm, the product's light theme: flat ivory background, white rounded cards with thin beige
  borders and soft low shadows, rose first, plum second, touches of gold. No dark outlines, no real logos, no people.
  Rose is a colour, never a flower. Colours only from `C` and the fills in `kit/parts.js`; more only from
  `docs/DESIGN.md` §2.
- **Motion:** slow and soft, with `ease`, `arrive` and `pulse` from `kit/motion.js`. One idea a scene, one thing at a
  time: it arrives, does what the `Scene` line says, and rests. Nothing shakes, flickers or jumps.
- **Truth to the scene line:** right number of things, right object, right end position. Things that fit together
  are drawn from the same path, so they really fit.
- **No words in the picture:** the only text is the scene's own. Writing on paper is plain lines.
- **Room:** nothing at rest touches the text, the frame's edge or another thing by accident.

## Parts

Use what `kit/parts.js` has before drawing something new (`at`, `card`, `bar`, `drawn`, `along`, `tick`, `pen`,
`magnifier`, `seal`, `ribbon`, `bow`, `icon`, `shield`, `heart`, `star`, `flag`, `key`, `lock`, `phone`, `laptop`,
`calendar`, `lipstick`, `parcel`, `jigsaw`, `GLOW`). For things that stand, lie or turn in space: `box`, `tube`, `solid`,
`plain`, `onto` (a flat picture on a plane) and `ground` there, and the points and views of `kit/solid.js`. A new object that
another film could use goes to `kit/parts.js`, as a pure function around its own (0, 0), with one comment line. A one-off
stays in `film.js`. After changing a shared part or the kit, take one `--look` of an earlier film too.

A straight line has no height, so an SVG gradient fill does not show on it: use a plain colour or `url(#rose-wide)`.
An `id` that a scene defines itself (gradient, clip) works only while that scene is shown: give each scene its own.

## Commit

Only when the user says so. `film.js` is committed with the post; `slides/` and `video/` never are.
