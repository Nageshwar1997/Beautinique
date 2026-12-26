# Carousel images kaise banane hain

> **Status:** v1.6.2 (2026-12-27). Har post ke carousel ki images banane ke common steps. Prompts har post ke
> `carousel.md` me hain; niyam [README.md](README.md) §4.

1. Post ke `carousel.md` me **ek hi** prompt block hai jisme saari slides hain: copy karo (copy button, ek click)
   aur image tool me paste karo. Size, style, layout aur har slide ka text sab usi me hai; alag se kuch nahi jodna.
2. **Har slide ki ek image**, ek slide ke variants nahi. Tool me images ki ginti ki setting ho to slides jitni rakho
   (ya jitni sabse zyada ho). Tool kam images de, ya sab ek image/grid me jod de, to bachi slides ke liye prompt ki
   pehli 5 lines aur un slides ke `Slide N` hisse dobara bhejo (pehli line me ginti badal ke). Har slide ki sirf
   ek final image rakho.
3. **Size: portrait 4:5** (lambi). Flow me aspect ratio **4:5** chuno. 16:9, 1:1 ya 9:16 mat lo: PDF ke
   1280 × 1600 page me safed khaali jagah banti hai. Galat shape aaye to naye chat me dobara banao.
4. Galat shape wali image ko reference bana ke 4:5 mat maango: tool aksar reference wala shape hi rakhta hai.
5. Image banne ke baad prompt me us slide ki `Text:` line se spelling milao (URL wali slide khaas dhyaan se). Phone pe
   page sirf ~400 px ooncha dikhta hai, to sabse chhota text bhi aaram se padha jaye. Galat ho to dobara banao.
6. Images `linkedin-posts/<post folder>/slides/` (ek din me kai posts hon to `<post folder>/P<k>/slides/`) me slide number ke naam se rakho: `1.jpg`, `2.jpg` ... (jpg/jpeg; png/webp bhi chalega).
   Phir `npm run linkedin:pdf "<slides folder ka path>"`: size check karke usi folder me `carousel.pdf`.

## Change log

| Version | Date       | Badlav                                                             |
| ------- | ---------- | ------------------------------------------------------------------ |
| v1      | 2026-11-03 | Steps har `carousel.md` se nikaal ke yahan ek jagah rakhe.         |
| v1.1    | 2026-11-03 | Common prompt alag block me; size 3:4 (Flow me 4:5 nahi).          |
| v1.2    | 2026-11-03 | Slide files `1.jpg`, `2.jpg` ... (Flow jpg deta hai).              |
| v1.3    | 2026-11-03 | Size 16:9 (mobile feed me poori chaudai), text size check.         |
| v1.4    | 2026-11-03 | Har slide ka block poora (common + layout + text), ek click copy.  |
| v1.5    | 2026-11-03 | Saari slides ek prompt me, ek saath; kam images aayen to fallback. |
| v1.5.1  | 2026-12-22 | Ek din me kai posts hon to images `P<k>/slides/` me.               |
| v1.6.1  | 2026-12-26 | Size 4:5 portrait (owner ka faisla).                               |
| v1.6.2  | 2026-12-27 | `carousel.pdf` ab `npm run linkedin:pdf` se (owner).               |
