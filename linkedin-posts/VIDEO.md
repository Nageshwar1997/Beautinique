# 30 second ka video kaise banana hai

> **Status:** v1.0.0 (2026-12-26). Har post ke chhote video ke common steps. Prompts har post ke `video.md` me hain;
> niyam [README.md](README.md) §4.

1. Post ke `video.md` me **3 prompt blocks** hain, har ek 10 second ki ek clip: 3 × 10 = 30 second. Har block poora
   hai (style, motion, sound aur dono scenes): ek block copy karo (copy button, ek click) aur video tool me paste karo.
2. **Google Flow ki setting:** Video, model **Omni Flash**, ratio **9:16**, lambai **10 second**. Flow ek baar me isi
   model se 10 second bina subscription ke bhi banata hai; Veo 3.1 Lite sirf 8 second tak deta hai
   ([Flow help](https://support.google.com/flow/answer/16352836)). Video me 4:5 nahi milta, isliye 9:16.
3. **Teeno clips ek jaisi dikhein:** post ki slides ban chuki hon to `slides/1.jpg` ko har clip me reference
   (Ingredients) ki tarah do. Slides na bani hon to pehli clip ka ek saaf frame reference bana lo.
4. Har clip ke baad prompt ki `Text` line se spelling milao, aur dekho ki text hilta ya badalta nahi. Galat ho to
   wahi clip dobara banao.
5. Flow ke Scenebuilder me Clip 1, 2, 3 kram se jodo aur 30 second ka video download karo. Prompt me music nahi hai,
   taaki jod pe awaaz na toote; music chahiye to jodne ke baad poore video pe ek hi track lagao.
6. Video `linkedin-posts/<post folder>/slides/video.mp4` me rakho (ek din me kai posts hon to
   `<post folder>/P<k>/slides/video.mp4`). Ye folder git me nahi jaata.
7. LinkedIn pe video ka **alag post** banta hai: carousel ki PDF ke andar video nahi chalta, sirf ruki hui image dikhti
   hai ([LinkedIn help](https://www.linkedin.com/help/linkedin/answer/97459)).

## Change log

| Version | Date       | Badlav                                                                         |
| ------- | ---------- | ------------------------------------------------------------------------------ |
| v1.0.0  | 2026-12-26 | Pehla version: 30 second ka video 3 clips me, Flow ke steps (owner ka faisla). |
