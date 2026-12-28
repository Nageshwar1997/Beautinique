# 30 second ka video kaise banana hai

> **Status:** v1.0.5 (2026-12-28). Har post ke chhote video ke common steps. Prompts har post ke `video.md` me hain;
> niyam [README.md](README.md) §4.

## Ek hi file (`/linkedin-video` skill)

Claude ko `/linkedin-video` aur post ka folder do. Skill `video.md` ke 6 scenes se poora 30 second ka ek video banati hai:
1920 × 1080, 30 fps, halki awaaz ke saath. Text `video.md` se seedha aata hai, isliye spelling wahi rehti hai. Chrome ya Edge
chahiye; koi install, video AI ya credits nahi. Post ke `video/` me `horizontal-v.mp4` (video) aur
`horizontal-c.jpg` (cover, LinkedIn pe thumbnail) bante hain.
Phir neeche ka aakhri step.

**YouTube aur Instagram:** `horizontal-v.mp4` YouTube pe normal video ki tarah jaata hai. Shorts aur Instagram story ke liye khada
version chahiye: Claude ko `/linkedin-video`, post ka folder aur "khada version" bolo. Usi `video/` folder me `vertical-v.mp4`
(1080 × 1920) aur `vertical-c.jpg` bante hain; 16:9 wali files waise hi rehti hain.

## Google Flow se (3 clips)

1. Post ke `video.md` me **3 prompt blocks** hain, har ek 10 second ki ek clip: 3 × 10 = 30 second. Har block poora
   hai (style, motion, sound aur dono scenes): ek block copy karo (copy button, ek click) aur video tool me paste karo.
2. **Google Flow ki setting:** prompt box me Agent band karo, phir Video, model **Omni Flash**, ratio **16:9**, 720p,
   lambai **10 second**, aur **x1** (x4 pe chaar guna credits lagte hain). Aisi ek clip 30 credits ki hai, teeno 90
   (2026-12-26 ko dekha). Flow isi model se 10 second bina subscription ke bhi banata hai; Veo 3.1 Lite sirf 8 second
   tak deta hai ([Flow help](https://support.google.com/flow/answer/16352836)). Video me 4:5 nahi milta, isliye 16:9.
3. **Clip 1:** seedha prompt paste karke banao. Post ki slides ban chuki hon to `slides/1.jpg` ko **Ingredients** me
   reference ki tarah de sakte ho.
4. **Clip 2 aur 3 pichhli clip se jude rahen:** clip khol ke aakhir tak jao (Play ke daayi taraf ka button), video pe mouse
   le jao aur **Save frame** dabao. Phir project me **Frames** chuno, **Start** me wahi saved frame do, aur agli clip ka
   prompt paste karo. Clip upload nahi karni. Prompt ki pehli line isi start frame ke liye hai; start frame na do to wo
   line hata do.
5. Har clip ke baad prompt ki `Text` line se spelling milao: text ek hi baar aaye, hile ya badle nahi, aur koi faaltu
   shabd, color code ya font ka naam na chhape. Galat ho to wahi clip dobara banao, aur uske baad ki clip bhi naye
   aakhri frame se.
6. Clip pe right click, **Add to scene** se Clip 1, 2, 3 kram se ek scene me jodo aur 30 second ka video download karo.
   Prompt me music nahi hai, taaki jod pe awaaz na toote; music chahiye to jodne ke baad poore video pe ek hi track lagao.
7. Video `linkedin-posts/<post folder>/video/horizontal-v.mp4` me rakho (ek din me kai posts hon to
   `<post folder>/P<k>/video/horizontal-v.mp4`). Ye folder git me nahi jaata.
8. LinkedIn pe video ka **alag post** banta hai: carousel ki PDF ke andar video nahi chalta, sirf ruki hui image dikhti
   hai ([LinkedIn help](https://www.linkedin.com/help/linkedin/answer/97459)).

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                        |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0 se v1.0.1 | 2026-12-26 | Pehla version: 30 second ka video 3 clips me, Flow ke steps. Ratio 16:9; Clip 2 aur 3 pichhli clip ke aakhri frame se (owner ke faisle).                                                                      |
| v1.0.2 se v1.0.4 | 2026-12-27 | Naya tareeka: `/linkedin-video` skill se ek hi 30 second ki file, code se (owner ka faisla); Flow wala tareeka neeche rehta hai. Video aur cover post ke `video/` me. Shorts aur story ke liye khada version. |
| v1.0.5           | 2026-12-28 | Files ke naye naam: `horizontal-v.mp4`, `horizontal-c.jpg`, `vertical-v.mp4`, `vertical-c.jpg` (owner).                                                                                                       |
