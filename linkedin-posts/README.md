# LinkedIn posts — Beautinique

> **Status:** v1.13.10 (2026-12-28). Project ke build-in-public LinkedIn posts: har post ka text, hashtags,
> PDF carousel ki slides ka image prompt aur 30 second ke video ka prompt yahan date ke folder me rehte hain. Post insaan khud
> LinkedIn pe karta hai; koi API ya browser automation nahi.

## 1. Dhaancha

```
linkedin-posts/
  README.md       ye file: niyam aur process
  HISTORY.md      kya post hua, kahan tak cover hua, kya baaki hai
  IMAGES.md       images banane ke common steps (har post ke liye same)
  VIDEO.md        30 second ka video banane ke common steps (har post ke liye same)
  pdf.mjs         slides folder ki images se carousel.pdf banata hai: `npm run linkedin:pdf` (§4)
  _template/      naye post ki khaali files
  R1-D<N>-YYYY-MM-DD/  ek din ka folder: rebuild series (R1) + Day number + us din ke pehle post ki date,
                  jaise R1-D1-2026-12-27 (owner, 2026-12-22). Number lagataar serial me, koi nahi
                  chhoot-ta (owner, 2026-12-27)
    post.md       status + post ka text (hashtags bhi isi me, aakhri line)
    carousel.md   PDF ka title aur saari slides ka ek image prompt
    video.md      30 second ke video ke 3 prompts (10-10 second ki clips)
    film.js       video ke scenes ki drawing (`/linkedin-video` banata hai; sirf jis post ka video ban chuka ho)
    slides/       images (1.jpg, 2.jpg ...) aur carousel.pdf — git me nahi (.gitignore)
    video/        horizontal-v.mp4 (video) aur horizontal-c.jpg (cover, LinkedIn pe thumbnail), aur khada version
                  vertical-v.mp4 aur vertical-c.jpg (sirf jab banaya ho) — git me nahi (.gitignore)
    P1/, P2/ ...  sirf jis din 2 ya zyada posts hon: tab upar ki chaaron cheezein har post ke apne P<k>/ me
  D<N>-YYYY-MM-DD/  pehli series (D1 se D7); isme video.md nahi
```

## 2. Status

| Status      | Matlab                                                        |
| ----------- | ------------------------------------------------------------- |
| `draft`     | Claude ne text aur prompts likhe; insaan ka review baaki      |
| `ready`     | Text review ho gaya, images bani, `carousel.pdf` taiyar       |
| `scheduled` | LinkedIn pe schedule ho gaya (`posted_at` = schedule ka time) |
| `posted`    | Live; `link` bhara hua                                        |

## 3. Post ke niyam

- Pehli 2 lines hook (LinkedIn "...see more" se pehle itna hi dikhata hai).
- Hook ke baad hamesha `𝗔𝗯𝗼𝘂𝘁 𝘁𝗵𝗲 𝗽𝗿𝗼𝗷𝗲𝗰𝘁:` wali ek line, har post me same ([_template/post.md](_template/post.md);
  owner, 2026-11-03), taaki naya reader samjhe Beautinique kya hai. Facts PRD §1 se.
- 120–220 words; 3–4 bullets saadi bhasha me (user/developer ab kya kar sakta hai), din ki ek seekh,
  end me repo link: https://github.com/Nageshwar1997/Beautinique. Limit 3000 characters.
- Koi secret, email, internal URL, personal data ya hype words nahi. Facts sirf PRs/commits se; jo bana
  nahi, wo mat likho.
- **Post me kaam ki taakat dikhe** (owner, 2026-12-22): kya bana, kyun, aur usse kya faayda. Owner ya project ki kami,
  adhoora kaam, galti, bug, der ya "ye nahi tha" jaisi baat post, slides, PDF title aur hashtags me nahi. Seekh bhi ek
  achhi practice ki tarah likho, galti ki kahani nahi. Fix wala kaam ho to nateeja likho (ab kya pakka hai). Par sach hi:
  jo achha na lage use chhod do, uski jagah jhoothi ya badha-chadha ke baat nahi.
- **Kaam ki date** (owner, 2026-12-22): post kis din ke kaam pe bani, ye `post.md` ke `work_date` aur HISTORY ke "Kaam ki date" me
  (PRs ke commits ki tareekh, IST). Sirf owner ke reference ke liye: post ke text ya slides me nahi.
- Post ka text `post.md` me ` ```text ` block me (prettier nahi chhedta, copy aasaan).
- **Hashtags usi block ki aakhri line me** (owner, 2026-11-14): alag file nahi, poora post ek copy-paste me.
  8–10 hashtags: pehle common (`#buildinpublic`, stack wale), phir us din ke topic ke. Ye bhi 3000 characters
  me gine jaate hain.
- Carousel ke saath text me slides ka chhota saar bhi ho (PDF me alt text nahi jaata).
- **Alt text sirf akeli image wale post me** (owner, 2026-11-03): carousel (PDF) ke saath LinkedIn alt text nahi
  leta, isliye `carousel.md` me alt text nahi. Post me ek hi image ho to `post.md` me uska ek line alt text, jo
  LinkedIn pe image upload karte waqt "Alt text" me jaata hai.
- **Bold sirf section titles** (jaise `𝗪𝗵𝗮𝘁 𝗜 𝘀𝗵𝗶𝗽𝗽𝗲𝗱:`, `𝗟𝗲𝘀𝘀𝗼𝗻 𝗼𝗳 𝘁𝗵𝗲 𝗱𝗮𝘆:`; owner, 2026-11-03). LinkedIn me bold
  ka option nahi, isliye Claude `post.md` me Unicode sans-serif bold akshar likhta hai aur insaan waise hi copy
  karta hai. Keywords, hashtags, links aur poore vaakya bold nahi: screen reader inhe theek nahi padhte aur
  LinkedIn search me ye nahi milte.

## 4. Carousel (PDF)

- LinkedIn pe swipe carousel = PDF document post; har page ek slide. Upload pe PDF ka title maanga jaata hai:
  zyada se zyada **58 characters**, khaali jagah bhi gin ke (owner, 2026-12-27). `video.md` me bhi wahi title.
- PDF ka har page **1280 × 1600 px (4:5 portrait)** (owner, 2026-12-26). Pehli series (D1 se D7) jaisi bani thi
  waisi hi rehti hai. 6–10 slides, is order me:
  1. Cover: hook + "Day N"
  2. Problem / kyun banaya
  3. 2–4 slides: kya bana (har slide ek baat)
  4. Din ki seekh
  5. Aakhri: repo link + follow
- **Prompt:** `carousel.md` me saari slides ka **ek hi** ` ```text ` block (copy button, ek click; owner, 2026-11-03):
  tool har slide ki alag image ek saath banata hai. Upar 5 common lines, saare posts me same
  ([_template/carousel.md](_template/carousel.md)): kitni images (har slide ki ek, variants nahi), size (portrait
  4:5), style line, layout niyam (text upar, picture neeche, bada headline: phone pe page ~400 px ooncha
  dikhta hai) aur saari images ek set jaisi. **Theme project ka apna** (owner,
  2026-12-22): Customer app ka light theme, [DESIGN.md](../docs/DESIGN.md) §2 aur §4 se: ivory background `#FDF8F5`, rose
  `#D6336C`, plum `#792B5E`, thoda gold `#B88931`, headings Fraunces, baaki text Plus Jakarta Sans, safed gol cards aur
  halke shadow. DESIGN badle to template ki style line bhi. Phir har
  slide ka `Slide N`, `Layout:` aur `Text:` (exact text; spelling check isi se).
- Images insaan doosre AI tool se banata hai. Slide pe text ho to prompt me exact text quotes me, kam words;
  image banne ke baad spelling check. Images banane ke common steps: [IMAGES.md](IMAGES.md) (har
  `carousel.md` me sirf uska link).
- Images `slides/1.jpg`, `2.jpg` ... (slide number = naam; jpg/jpeg/png/webp) me rakho. 4:5 image PDF ke 1280 × 1600
  page ko poora bharti hai. Landscape, chaukor ya 9:16 image nahi chalegi: safed khaali jagah banti hai,
  dobara banao.
- **PDF banane ki command** (owner khud chalata hai, 2026-12-27):

  ```bash
  npm run linkedin:pdf "<slides folder ka path>"
  ```

  Images number ke order me lagti hain aur `carousel.pdf` usi folder me banta hai (purana ho to badal jaata hai). Koi slide
  kam ho, do images ka number ek ho ya image 4:5 na ho, to PDF nahi banta aur command bata deti hai kaunsi image.

### Video (30 second)

- **Har post ka apna 30 second ka video** (owner, 2026-12-26): prompt post ke folder ki alag file `video.md` me
  ([_template/video.md](_template/video.md)). Pehli series (D1 se D7) ka video nahi.
- 3 clips, har ek 10 second ki, landscape 16:9 (owner, 2026-12-26): text baayi taraf, picture daayi taraf. Har clip ka
  ek poora ` ```text ` block (copy button, ek click), har block me 5-5 second ke 2 scenes: Clip 1 = cover aur hook,
  Clip 2 = jo bana uski do sabse achhi slides, Clip 3 = seekh aur "Follow".
- **Theme wahi jo carousel ka hai:** wahi rang, fonts aur cards. DESIGN badle to carousel ke saath video ki `Style:` line bhi.
- **Video prompt me color code (`#...`) ya font ka naam nahi, dono shabdon me:** Flow inhe video me text bana ke
  chhaap deta hai. "rose" sirf rang hai, phool nahi (ye bhi `Style:` line me hai). Clip 2 aur 3 pichhli clip ke aakhri
  frame se shuru hoti hain.
- Video ka text us post ki slides se hi, akshar-dar-akshar; naya daava nahi. Scene me kya hilta hai, ye saaf likho;
  log, asli logo, music aur awaaz nahi.
- **Poora video ek hi file me `/linkedin-video` skill banata hai** (owner, 2026-12-27): `video.md` ka text aur scenes
  lekar code se 30 second ka ek MP4, bina video AI aur bina credits ke. Post ke `video/` me
  `horizontal-v.mp4` (video) aur `horizontal-c.jpg` (cover) bante hain (owner, 2026-12-28). 10-10 second ki clips jodni nahi padti.
- **Khada version (1080 × 1920)** YouTube Shorts aur Instagram story ke liye, usi `film.js` se: text upar, picture neeche
  (owner, 2026-12-27); files `vertical-v.mp4` aur `vertical-c.jpg`. LinkedIn pe 16:9 wala hi jaata hai.
- Banane aur LinkedIn pe daalne ke steps: [VIDEO.md](VIDEO.md).

## 5. Process (`/linkedin-post` skill)

Naye Claude Code session me (worktree me, taaki chal rahi feature branch pe asar na pade) `/linkedin-post`:

1. Claude ye README aur [HISTORY.md](HISTORY.md) padhta hai.
2. "Kahan tak cover hua" commit ke baad ke merged PRs/commits dekhta hai (`linkedin-posts/` ke commits chhod ke).
   Pehli baar: purane PRs ki phase-wise catch-up list HISTORY ke "Baaki" me banti hai.
3. `_template/` se post ka folder banata hai (§1), HISTORY me `draft` line jodta hai.
4. Insaan text review karta hai, images banata hai, phir `npm run linkedin:pdf` se PDF (§4; `ready`).
5. Insaan LinkedIn pe post/schedule karta hai → Claude ko batata hai → `scheduled` / `posted`, link, aur
   "kahan tak cover hua" aage.
6. Commit: post ki files seedha `prerelease` pe push (§6).

## 6. Commit ka faisla (owner, 2026-11-03)

- `linkedin-posts/` ki **saari** files (post, carousel, video, HISTORY, README, `IMAGES.md`, `VIDEO.md`, `_template/`) aur
  `/linkedin-post` skill **seedha `prerelease` pe push**, bina branch/PR (owner, 2026-11-03: chhote badlav ke liye
  PR aur CI ka intezaar nahi). Pehle `git pull --rebase` aur `npx prettier --check linkedin-posts`; force push nahi, `slides/` aur `video/`
  kabhi nahi ([CLAUDE.md](../CLAUDE.md) git flow).

## Change log

| Version            | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                     |
| ------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1                 | 2026-11-03 | Pehla version: dhaancha, post/carousel ke niyam, skill process.                                                                                                                                                                                                                                                                                            |
| v1.1               | 2026-11-03 | Status table, repo link, slide order, style line, PDF fit, folder naam, commit ka tareeka.                                                                                                                                                                                                                                                                 |
| v1.2               | 2026-11-03 | §6: post ki files seedha `prerelease` pe push (owner ka faisla).                                                                                                                                                                                                                                                                                           |
| v1.3               | 2026-11-03 | §4: common + slide prompt blocks, ek prompt = ek image, images 3:4 (Flow), files `1.jpg` ...; steps `IMAGES.md` me.                                                                                                                                                                                                                                        |
| v1.4               | 2026-11-03 | §4: carousel 16:9 (1920 × 1080), mobile feed me poori chaudai; layout niyam (owner ka faisla).                                                                                                                                                                                                                                                             |
| v1.5               | 2026-11-03 | §3: section titles Unicode bold me, baaki text normal (owner ka faisla).                                                                                                                                                                                                                                                                                   |
| v1.6               | 2026-11-03 | §4: har slide ka prompt block poora (common + layout + text), ek click copy (owner ka faisla).                                                                                                                                                                                                                                                             |
| v1.7               | 2026-11-03 | §3: har post me hook ke baad "About the project" line (owner ka faisla).                                                                                                                                                                                                                                                                                   |
| v1.8               | 2026-11-03 | §4: saari slides ek prompt block me, ek saath generate (owner ka faisla).                                                                                                                                                                                                                                                                                  |
| v1.9               | 2026-11-03 | §6: README, IMAGES.md, template aur skill bhi seedha `prerelease` pe, PR nahi (owner ka faisla).                                                                                                                                                                                                                                                           |
| v1.10              | 2026-11-03 | §3: alt text sirf akeli image wale post me; carousel me nahi (owner ka faisla).                                                                                                                                                                                                                                                                            |
| v1.11              | 2026-11-03 | §1: post folder ka naam `D<N>-YYYY-MM-DD` (Day number + date; owner ka faisla).                                                                                                                                                                                                                                                                            |
| v1.12              | 2026-11-14 | §1, §3: `hashtags.md` hata, hashtags `post.md` ke text block ki aakhri line me; 8–10 hashtags (owner ka faisla).                                                                                                                                                                                                                                           |
| v1.12.1            | 2026-11-22 | §4, §6: brand rang ka source `docs/DESIGN.md` §2, aur push se pehle `npx prettier --check linkedin-posts`.                                                                                                                                                                                                                                                 |
| v1.12.2 se v1.12.4 | 2026-12-22 | §1: ek din = ek folder `R1-D<N>-YYYY-MM-DD`, 2+ posts hon tabhi `P1/`, `P2/`. §3: post me kaam ki taakat. §4: carousel ka theme project ke DESIGN se. §3: `work_date` (owner ke faisle).                                                                                                                                                                   |
| v1.13.1 se v1.13.3 | 2026-12-26 | §4: carousel ab 4:5 portrait (1280 × 1600), text upar, picture neeche; har post ka 30 second ka 16:9 video, prompt `video.md` me; D1 se D7 waise hi (owner ke faisle).                                                                                                                                                                                     |
| v1.13.4 se v1.13.9 | 2026-12-27 | §1, §4: poora video ek hi file me `/linkedin-video` skill banata hai, `film.js` post ke saath (owner ka faisla). §1: folder ka udaharan nayi date se; din ka number lagataar serial me (owner). §4: `carousel.pdf` ab `npm run linkedin:pdf` se; PDF title 58 characters tak; video aur cover `video/` me; Shorts aur story ke liye khada version (owner). |
| v1.13.10           | 2026-12-28 | §1, §4: video ki files ke naye naam: `horizontal-v.mp4`, `horizontal-c.jpg`, `vertical-v.mp4`, `vertical-c.jpg` (`v` = video, `c` = cover; owner).                                                                                                                                                                                                         |
