# DECISIONS: Beautinique

> **Status:** v1.14.212 (2026-12-18). Har faisla ek jagah. Sirf wahi "Tay" jo owner ne khud kaha; Claude ki salah faisla nahi. Cheezein ek-ek karke judti hain.

## 0. Kaise likhein

- **§1 Ek nazar me:** har faisla ek line me (Id, faisla, tag, kab).
- **§2 Record:** har faisle ke liye: **Faisla**, **Wajah**, **Chhode vikalp**, **Kab dobara khulega**, **Kisne, kab**, **Nishaan** (`Owner` / `Salah maani` / `Salah nahi maani`), aur zaroorat ho to **Asar (Claude)**.
- **Tag:** `Business`, `Architecture`, `Security` ya `Process`.
- Faisla badle to purani line mitti nahi: nayi line "badla" ke saath judti hai.
- **"Kanooni detail jaanchi nahi":** lawyer se jaancha nahi (R-004). Public source se milaan, jaise-jaise aaye, [COMPLIANCE.md](COMPLIANCE.md) me (D-220).
- **Number:** D-001, D-002 ... kram se. Ek baar diya number kabhi badalta nahi aur dobara use nahi hota.

## 1. Ek nazar me

| Id    | Faisla                                                                                                                                                                                                                                                                                  | Tag          | Kab        |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------- |
| D-001 | Tech stack tay; finance service ka database PostgreSQL, baaki saari services MongoDB pe.                                                                                                                                                                                                | Architecture | 2026-11-17 |
| D-002 | Ek monorepo, tay folder dhaancha; tools aur conventions RULES me.                                                                                                                                                                                                                       | Architecture | 2026-11-17 |
| D-003 | Docs aur code naye sire se; pehle ka kaam sirf seekhne ka reference, naye me uska zikr ya link nahi.                                                                                                                                                                                    | Process      | 2026-11-17 |
| D-004 | Abhi sirf discovery; plan, task files aur code owner ke agla stage kholne pe.                                                                                                                                                                                                           | Process      | 2026-11-17 |
| D-005 | Agents ek ke baad ek; 5-hour limit ~80% pe naya agent nahi.                                                                                                                                                                                                                             | Process      | 2026-11-17 |
| D-006 | Docs kai files me: PROJECT_PLAN, har module ka folder `tasks/NN-<module>/`, FLOWS; dhaancha docs index me.                                                                                                                                                                              | Process      | 2026-11-17 |
| D-007 | Security Architect zaroori, alag role; security ki do files, faisle aur risks tag ke saath.                                                                                                                                                                                             | Security     | 2026-11-17 |
| D-008 | Design aur task files poore ecosystem ki pehle din; banana releases me (R1 = patla par poora order flow); koi feature kata nahi.                                                                                                                                                        | Process      | 2026-11-17 |
| D-009 | Capacity: ek insaan, 2 Claude accounts, 30 ghante/hafta, koi deadline nahi.                                                                                                                                                                                                             | Process      | 2026-11-17 |
| D-010 | 11 alag apps, har role parivaar ka ek; screens module ke saath judti hain.                                                                                                                                                                                                              | Architecture | 2026-11-17 |
| D-011 | Sabki alag services, har service ka apna database aur apna cluster; seema transaction se.                                                                                                                                                                                               | Architecture | 2026-11-17 |
| D-012 | Design aur code asli users maan ke (production-grade), halaanki live system sirf owner chalata hai.                                                                                                                                                                                     | Architecture | 2026-11-17 |
| D-013 | Backup: ek command se saare databases ka data download aur restore command; files repo ke folder me par git se bahar (4 pehre).                                                                                                                                                         | Architecture | 2026-11-17 |
| D-014 | Fulfilment: maal sirf apne warehouse me, delivery sirf apne partners; carrier port; seller khud nahi bhejta; pehle din 1 warehouse + 1 hub.                                                                                                                                             | Business     | 2026-11-17 |
| D-015 | Location: India > State > District > Sub-District; har level ka switch; switch aur live alag; sharten sirf live karte waqt.                                                                                                                                                             | Business     | 2026-11-17 |
| D-016 | Pincode → theek ek hub (primary sub-district se), 10 cases ke niyam ke saath.                                                                                                                                                                                                           | Business     | 2026-11-17 |
| D-017 | Roles ki poori list design me, har role apne module ke saath chalu; ginti fix nahi; owner ke har role ka alag account.                                                                                                                                                                  | Business     | 2026-11-17 |
| D-018 | Faislon ka record is file ke format me; badalne pe "badla" line; sawal-jawab files me sirf aakhri faisla.                                                                                                                                                                               | Process      | 2026-11-17 |
| D-019 | Docs chhote, har baat ek jagah, "bana hai" sirf code ya test ki link se; CI me docs ke paths ka check.                                                                                                                                                                                  | Process      | 2026-11-17 |
| D-020 | Guest cart aur guest wishlist nahi; bina sign-in sirf dekhna, search, reviews padhna, pincode check.                                                                                                                                                                                    | Business     | 2026-11-17 |
| D-021 | Customer ke sign-in ke teen raaste: password, social (Google, LinkedIn, GitHub), email code.                                                                                                                                                                                            | Security     | 2026-11-17 |
| D-022 | Location ka kaam sirf utna jitna D-015 ko chahiye; pehle location, phir products; staff ki list data me (sirf Master badle).                                                                                                                                                            | Business     | 2026-11-17 |
| D-023 | Package CLI ka kaam wahi (create, publish, republish, verify, update-deps); naya kaam publish ke plan pe; teen chhote niyam.                                                                                                                                                            | Process      | 2026-11-17 |
| D-024 | `main` branch hategi; flow `prerelease` → `release`; GitHub default branch `release`.                                                                                                                                                                                                   | Process      | 2026-11-17 |
| D-025 | Skin & Hair Expert aur Beauty Advisor asli staff roles; video ke liye Google Meet ka dummy link; Beauty Advisor ka message thread (live chat nahi).                                                                                                                                     | Business     | 2026-11-17 |
| D-026 | Lakshya: portfolio project, par aisa bane ki kal asli business ban sake; design asli jaisa, registrations aur kanooni details dummy.                                                                                                                                                    | Business     | 2026-11-17 |
| D-027 | Warehouse aur hub ke beech maal kiraye ke transporter se; har trip ka record aur transporter ka bill finance me.                                                                                                                                                                        | Business     | 2026-11-17 |
| D-028 | Kharcha ₹0, domain nahi; server baar-baar jagaya jayega; production-grade = code + chalne ki quality, ₹0 me jitni ho sake.                                                                                                                                                              | Business     | 2026-11-17 |
| D-029 | Sirf beauty aur personal care; koi aur category nahi.                                                                                                                                                                                                                                   | Business     | 2026-11-17 |
| D-030 | Business model: apna brand + doosre beauty brands seller ban ke, sab ek hi storefront pe.                                                                                                                                                                                               | Business     | 2026-11-17 |
| D-031 | Apna brand ek alag (dummy) company ke naam se, seller app ke "house brand" seller account se; koi shortcut nahi.                                                                                                                                                                        | Business     | 2026-11-17 |
| D-032 | Sirf brand owners aur authorised distributors bech sakte hain; baaki Beauty Pro Buyer ban ke kharidte hain.                                                                                                                                                                             | Business     | 2026-11-17 |
| D-033 | Delivery partners gig partners, apni gaadi ke saath.                                                                                                                                                                                                                                    | Business     | 2026-11-17 |
| D-034 | Payments: prepaid online (Razorpay) ya delivery pe UPI QR; cash bilkul nahi.                                                                                                                                                                                                            | Business     | 2026-11-17 |
| D-035 | Launch phases me: Pune district → Maharashtra ke baaki districts → baaki states; poora India dekh sake, order sirf served pincodes se.                                                                                                                                                  | Business     | 2026-11-17 |
| D-036 | Sellers poore India se; jis state ke warehouse me maal, us state ka GSTIN zaroori; onboarding me guide aur checklist.                                                                                                                                                                   | Business     | 2026-11-17 |
| D-037 | Naya district ya state kholna sirf setting aur operations ka kaam: na code change, na deploy.                                                                                                                                                                                           | Architecture | 2026-11-17 |
| D-038 | Customers sirf 18+; sign-up pe age declaration.                                                                                                                                                                                                                                         | Business     | 2026-11-17 |
| D-039 | Ratings aur reviews R1 me.                                                                                                                                                                                                                                                              | Business     | 2026-11-17 |
| D-040 | Foreign investment ka koi plan nahi.                                                                                                                                                                                                                                                    | Business     | 2026-11-17 |
| D-041 | Sirf India, prices INR me; har order ka GST-compliant invoice.                                                                                                                                                                                                                          | Business     | 2026-11-17 |
| D-042 | Saare apps fully responsive web; Delivery mobile-first PWA (offline); baaki apps phone pe install ho sakein; native apps nahi.                                                                                                                                                          | Architecture | 2026-11-17 |
| D-043 | Drug-classified items kabhi nahi; isliye drug licence ya pharmacist ki zaroorat nahi.                                                                                                                                                                                                   | Business     | 2026-11-17 |
| D-044 | Head of Operations: Support, Logistics aur Seller Ops ke upar.                                                                                                                                                                                                                          | Business     | 2026-11-17 |
| D-045 | Plastic EPR laagu (Beautinique micro ya small enterprise nahi maana; registration dummy).                                                                                                                                                                                               | Business     | 2026-11-17 |
| D-046 | Notify-me waitlist rahega; usse agla area kholne ka suggestion, par kholne ka koi fixed order nahi.                                                                                                                                                                                     | Business     | 2026-11-17 |
| D-047 | Master ke doosre roles (Trust & Safety Lead, Marketing Head) usi insaan ke alag staff account pe.                                                                                                                                                                                       | Security     | 2026-11-17 |
| D-048 | Hosting ₹0: backend Render free, apps Vercel Hobby, MongoDB Atlas M0 (har service ka apna), Redis Render Key Value free.                                                                                                                                                                | Architecture | 2026-11-17 |
| D-049 | Render pe bundle mode (saari backend services ek web service me); laptop pe Docker split mode.                                                                                                                                                                                          | Architecture | 2026-11-17 |
| D-050 | Har service ka apna database aur DB user; service ke andar modules ki collections module ke prefix ke saath.                                                                                                                                                                            | Architecture | 2026-11-17 |
| D-051 | Redis: laptop pe local Valkey, production me Render Key Value sirf internal URL se; laptop, tests aur CI kabhi production Redis se nahi.                                                                                                                                                | Architecture | 2026-11-17 |
| D-052 | Har Vercel app `/api/*` ko gateway pe rewrite karti hai (same-origin).                                                                                                                                                                                                                  | Architecture | 2026-11-17 |
| D-053 | Performance targets sirf tab laagu jab server jaaga ho.                                                                                                                                                                                                                                 | Architecture | 2026-11-17 |
| D-054 | Roles ka timing: design me saare roles, poore launch tak sab system me; banate waqt har role apne module ke saath chalu.                                                                                                                                                                | Business     | 2026-11-17 |
| D-055 | R1 ka scope: ek patla par poora order flow (2 sellers, 1 warehouse + 1 hub, test mode payments, simple return, review, seller ka hisaab); detail PROJECT_PLAN §1 me.                                                                                                                    | Business     | 2026-11-17 |
| D-056 | Render pe sirf ek free web service (saara backend) aur ek free Key Value; koi doosri web service nahi, preview bhi nahi.                                                                                                                                                                | Architecture | 2026-11-18 |
| D-057 | Finance ka PostgreSQL Neon ke free plan pe (expire nahi hota, pause nahi hota).                                                                                                                                                                                                         | Architecture | 2026-11-18 |
| D-058 | Saari hosting Singapore region me: Render ki web service, finance ka Neon project aur saare Atlas clusters (AWS Singapore).                                                                                                                                                             | Architecture | 2026-11-18 |
| D-059 | Pehle ke system me diye gaye roles ki jaanch nahi; naya system naye sire se (D-003).                                                                                                                                                                                                    | Process      | 2026-11-18 |
| D-060 | Warehouse me rakhe maal ka maalik bikne tak brand (seller); hum rakhte, pack karte aur pahunchate hain, aur fees lete hain.                                                                                                                                                             | Business     | 2026-11-18 |
| D-061 | Selling price brand (seller) tay karta hai, platform ke 4 niyam ke saath (MRP ki seema, itihaas, bade badlav pe confirm, platform daam nahi badalta).                                                                                                                                   | Business     | 2026-11-18 |
| D-062 | Expire hone wala, expire hua ya na bika maal: nuksaan brand ka; platform ke 6 niyam (receiving ki seema, bikri band, alert, brand ka chunaav, wapsi, record).                                                                                                                           | Business     | 2026-11-18 |
| D-063 | Hamare haath se hue nuksaan ki bharpai: jitna brand ko bikne pe milta (selling price, 30 din ka sabse kam, commission aur fees ghata ke), 5 niyam ke saath.                                                                                                                             | Business     | 2026-11-18 |
| D-064 | Alag batches ka alag MRP: site pe agle bhejne wale batch ka MRP, order usi batch se reserve; seller ka ek daam har bikne layak batch ke MRP ke andar (5 niyam).                                                                                                                         | Business     | 2026-11-18 |
| D-065 | Seller chahe to alag Pro daam rakhe, sirf jaanche hue Beauty Pro buyers ko dikhe; normal daam se zyada nahi; Pro buyer ko GSTIN wala invoice.                                                                                                                                           | Business     | 2026-11-18 |
| D-066 | Na bike maal pe storage fee: har batch receiving ke baad tay din muft, phir har mahine fee (4 niyam); expiry se bikri band batch pe ye fee nahi.                                                                                                                                        | Business     | 2026-11-18 |
| D-067 | Customer ko agle bhejne wale batch ki exact expiry (mahina aur saal) product page, cart, checkout, order aur invoice pe dikhti hai.                                                                                                                                                     | Business     | 2026-11-18 |
| D-068 | Transporter ya delivery partner se nuksaan ki vasooli sirf saboot ke saath: transporter ke bill se; delivery partner se jaanch ke baad, seema ke andar, unki baat sun ke.                                                                                                               | Business     | 2026-11-18 |
| D-069 | Beauty Pro banne ke liye ek saboot (GSTIN, business registration ya freelancer certificate) aur staff ki jaanch; darja tay muddat ke liye, staff hata sake.                                                                                                                             | Business     | 2026-11-18 |
| D-070 | Pro daam ki quantity seema seller chahe to rakhe (har order, har mahine, har Pro buyer); seema se upar normal daam; staff ko mahine ka report.                                                                                                                                          | Business     | 2026-11-18 |
| D-071 | Seller pe bachi fee (udhaar) agle payouts se kat-ti hai; seema paar ho to alert aur payment link, phir listings rokna, aakhir me account band (5 niyam).                                                                                                                                | Business     | 2026-11-18 |
| D-072 | "Parcel nahi mila" ka jhagda saboot se: delivery pe code (customer ke app aur email me), code na mile to photo aur location; daawe ka faisla saboot se (4 niyam).                                                                                                                       | Business     | 2026-11-18 |
| D-073 | Pehle ka kaam do kadam me hatega: git tag ke baad, purane docs discovery khatam hone pe, purana code naya root setup banne ke saath; dono baar owner ki haan se.                                                                                                                        | Process      | 2026-11-18 |
| D-074 | Pehle ke kaam se lene layak cheezon ki chalti list discovery ke saath: har agent ki report me hissa, kasauti, owner ki haan, discovery ke aakhir me jaanch (5 niyam).                                                                                                                   | Process      | 2026-11-18 |
| D-075 | Ek brand ka poore platform pe ek hi seller (brand khud ya uska ek authorised distributor); brand ko pehla haq; barcode se duplicate check (5 niyam).                                                                                                                                    | Business     | 2026-11-18 |
| D-076 | Variants category ke hisaab se platform tay kare (zyada se zyada 2 per product); formula badalne wala farak alag product; reviews product pe, variant ke saath (6 niyam).                                                                                                               | Business     | 2026-11-18 |
| D-077 | Kai sellers wala order: normal ek parcel (andar har seller ka invoice), majboori me alag; seller ke hisse aur parcel alag; code har parcel ka (5 niyam).                                                                                                                                | Business     | 2026-11-18 |
| D-078 | Seller ki fees: category ka % commission (GST ke bina wali rakam pe) + har unit pe tay fulfilment fee + pehle tay fees; aage ki fees shuru me ₹0 (5 niyam).                                                                                                                             | Business     | 2026-11-18 |
| D-079 | Return: hamari ya brand ki galti ki saari wajahein; "man badla" sirf band maal pe (factory seal salamat); seal na aane wale product pe man badla return nahi (5 niyam).                                                                                                                 | Business     | 2026-11-18 |
| D-080 | Return ki samay-seema wajah ke hisaab se: dikhne wali galti 48 ghante, baaki wajahein 7 din (dono misaal); uske baad batch ki dikkat recall ke raaste (5 niyam).                                                                                                                        | Business     | 2026-11-18 |
| D-081 | Seller ka paisa return ki samay-seema ke baad payable; hafte me ek payout; pehle udhaar aur fees katein, bharpai jude; kam se kam payout rakam (5 niyam).                                                                                                                               | Business     | 2026-11-18 |
| D-082 | Expiry ki seemaayein: ek default (misaal 6 mahine receiving pe, 3 mahine pe bikri band) + category ka override setting se; brand ka jawab sab pe ek (4 niyam).                                                                                                                          | Business     | 2026-11-18 |
| D-083 | Expiry pack ki chhapi date se, ya mfg date + chhapi shelf life se; sirf PAO wala maal receiving pe wapas; PAO alag field (4 niyam).                                                                                                                                                     | Business     | 2026-11-18 |
| D-084 | Seller aur listing ki jaanch poore desh ki ek-ek team kare; jisne reject kiya wo appeal tay nahi karta (3 niyam).                                                                                                                                                                       | Business     | 2026-11-18 |
| D-085 | Shade pe naam, swatch photo aur hex zaroori; complexion products pe undertone aur depth, lip aur eye pe shade family (5 niyam).                                                                                                                                                         | Business     | 2026-11-18 |
| D-086 | HSN aur GST rate platform ki tareekh wali table se; seller allowed HSN chune, staff jaanche; rate badle to alert (5 niyam).                                                                                                                                                             | Business     | 2026-11-18 |
| D-087 | Daam ke bade badlav pe dobara confirm: neeche 30% ya upar 50% se zyada, ya MRP ke 20% se kam (misaal); Pro daam pe bhi (3 niyam).                                                                                                                                                       | Business     | 2026-11-18 |
| D-088 | Brand ka pack kiya kit normal product (R1); usi seller ka combo R2 se; alag sellers ka combo nahi (5 niyam).                                                                                                                                                                            | Business     | 2026-11-18 |
| D-089 | Kam expiry wale batch pe apne aap "short expiry" label; brand chahe to clearance section; R2 se (4 niyam).                                                                                                                                                                              | Business     | 2026-11-18 |
| D-090 | Pick pe maal toota ya kam: barabar batch ho to badal do, warna customer se poochho, jawab na aaye to line cancel aur refund (4 niyam).                                                                                                                                                  | Business     | 2026-11-18 |
| D-091 | Normal customer ki quantity seema: platform ki default (misaal 10 per variant per order), seller usse kam rakh sake.                                                                                                                                                                    | Business     | 2026-11-18 |
| D-092 | Normal customer bhi GSTIN daal ke business invoice le sake (format check, Pro daam nahi); R2 se.                                                                                                                                                                                        | Business     | 2026-11-18 |
| D-093 | Customer ka saara paisa platform ke ek payment gateway account me; har seller ka hisaab finance me; baad me raasta badle to hisaab wahi.                                                                                                                                                | Business     | 2026-11-18 |
| D-094 | Fees ki shuruaati rakam (dummy): sab categories pe ek commission (misaal 10%), fulfilment ₹25, storage 90 din muft phir fee, disposal ₹10 (misaal).                                                                                                                                     | Business     | 2026-11-18 |
| D-095 | Chargeback ka nuksaan wajah ke hisaab se: product ki galti seller ki, delivery ya fraud platform ka; saboot mazboot ho to platform lade; R2 se (3 niyam).                                                                                                                               | Business     | 2026-11-18 |
| D-096 | Brand maal shipment ki pehle se suchna ke saath bheje; receiving pe farak photo ke saath seller ko; "accept" scan se zimmedari aur storage fee shuru (5 niyam).                                                                                                                         | Business     | 2026-11-18 |
| D-097 | Variant pe brand ka barcode ho to wahi, na ho to receiving pe platform ka label; warehouse me ek bin me ek variant ka ek hi batch (2 niyam).                                                                                                                                            | Business     | 2026-11-18 |
| D-098 | Listing content seller likhe; jokhim wale fields pe har badlav ki jaanch, baaki turant live aur spot check; staff khud field nahi badalta (4 niyam).                                                                                                                                    | Business     | 2026-11-18 |
| D-099 | Ingredients: text + label photo, poori list page pe; text se INCI structured list, staff jaanche; free-from filters aur allergen ki chetavni; teeno R1 me (owner).                                                                                                                      | Business     | 2026-11-18 |
| D-100 | Claims sirf platform ki tay list se; SPF/PA, organic, cruelty-free, dermatologically tested pe saboot, baaki ghoshna; R1 me saboot sirf SPF (5 niyam).                                                                                                                                  | Business     | 2026-11-18 |
| D-101 | Offer ka paisa brand, platform ya dono (hissa % aur budget); R2 ki shuruaat brand ya platform ke offer se; R1 ki order line me "discount, kisne diya" ke khane (4 niyam).                                                                                                               | Business     | 2026-11-18 |
| D-102 | Offers ka mel (R2): ek order pe ek coupon; sale daam + coupon chale; Pro daam pe coupon nahi; har offer ki setting baad me.                                                                                                                                                             | Business     | 2026-11-18 |
| D-103 | Seller udhaar: ₹5,000 ya 60 din pe alert, 30 din baad naya maal aur listings band, 90 din baad account band; partner ki kaat ₹500 ek maamle me, mahine me ₹1,500 ya kamaai ka 10% (misaal) (5 niyam).                                                                                   | Business     | 2026-11-18 |
| D-104 | Partner ki kamaai har kaam pe (misaal delivered ₹30, return pickup ₹25, fail koshish ₹10), hafte me payout; R2 se, R1 me sirf kaam ka record (3 niyam).                                                                                                                                 | Business     | 2026-11-18 |
| D-105 | R1 me Support Desk app ka patla hissa: Support Agent role return, daawe aur refund ka faisla kare; poore saboot wala return apne aap manzoor; R1 me jod (4 niyam).                                                                                                                      | Business     | 2026-11-18 |
| D-106 | Toote, galat ya kam item ke daawe me photo zaroori (item, batch label, damage; kam item pe parcel aur packing); video optional; warehouse pe pack ki photo (4 niyam).                                                                                                                   | Business     | 2026-11-18 |
| D-107 | Delivery fee seema ke neeche (misaal ₹499 se kam pe ₹49, area setting, 0 bhi); order pe ek hi fee; "₹X se upar muft" pehle se dikhe; koi platform ya packing fee nahi (4 niyam).                                                                                                        | Business     | 2026-11-18 |
| D-108 | Delivery fail: do koshish (misaal), har fail pe wajah aur khabar; hub pe zyada se zyada 3 din, phir RTO; saaf mana pe seedha RTO; prepaid refund RTO ke hub scan pe (6 niyam).                                                                                                          | Business     | 2026-11-18 |
| D-109 | Delivery pe UPI: order ki seema (misaal ₹3,000; naye customer ke pehle order pe ₹1,500); 2 baar mana pe band, staff khol sake; payment fail pe 10 minute; code payment ke baad (4 niyam).                                                                                               | Business     | 2026-11-18 |
| D-110 | Customer pack hone se pehle poora order ya ek-ek item ya quantity cancel kar sake; cancel fee nahi; baad me delivery fee nahi; prepaid refund turant (4 niyam).                                                                                                                         | Business     | 2026-11-18 |
| D-111 | Refund hamesha original raaste; cancel pe turant, RTO pe hub scan pe, return pe warehouse jaanch ke baad; fail ho to staff ka raasta; halat in-app aur email me (4 niyam).                                                                                                              | Business     | 2026-11-18 |
| D-112 | Lauta maal wajah ke hisaab se: band aur bikne layak to wapas stock; transit ka nuksaan aur galat pick hamara; brand ki galti ka kharcha seller ka; return pickup se receiving tak hamari zimmedari (7 niyam).                                                                           | Business     | 2026-11-18 |
| D-113 | Return pickup pe partner item ki photo le, label ka batch order ke batch se milaye, man badla me seal dekhe; mel na khaye to pickup nahi (3 niyam).                                                                                                                                     | Business     | 2026-11-18 |
| D-114 | Return ka kharcha: hamari ya brand ki galti pe muft aur delivery fee wapas; man badla pe refund se return fee (misaal ₹49), delivery fee wapas nahi (2 niyam).                                                                                                                          | Business     | 2026-11-18 |
| D-115 | Return refund R1 me warehouse jaanch ke baad; R2 se chhoti rakam (misaal ₹1,000 tak) pe pickup jaanch paas ho to pickup scan pe (3 niyam).                                                                                                                                              | Business     | 2026-11-18 |
| D-116 | Baar-baar return ya daawa: seema (misaal 90 din me 5, ya delivered ka 40%) paar to man badla return, delivery pe UPI aur pickup pe refund band; staff khol sake; R2 se (4 niyam).                                                                                                       | Business     | 2026-11-18 |
| D-117 | Delivery ka vaada tareekh se, cut-off ke saath (misaal 2 baje tak order to kal); roz ek trip; Sunday aur chhuttiyan area setting me; vaada toote to "der" aur khabar (4 niyam).                                                                                                         | Business     | 2026-11-18 |
| D-118 | Stock "place order" pe ruke, online payment ke liye 15 minute (misaal); der se payment pe stock ho to order, warna apne aap refund; cart me stock nahi rukta (4 niyam).                                                                                                                 | Business     | 2026-11-18 |
| D-119 | Order ke baad: R1 me koi badlav nahi (item cancel aur naya order); R2 se pack se pehle address badle, agar usi hub aur state ka ho; item jodna nahi.                                                                                                                                    | Business     | 2026-11-18 |
| D-120 | Discount: kata hua MRP + daam + "% off"; % hamesha neeche round, batch ke MRP ke saath badle; sale label pe 30 din ka sabse kam daam (R2) (3 niyam).                                                                                                                                    | Business     | 2026-11-18 |
| D-121 | Free samples aur gifts sirf brand ke (stock brand ka, invoice pe ₹0 line, batch aur expiry); return pe gift lautana zaroori nahi; R2 se (4 niyam).                                                                                                                                      | Business     | 2026-11-18 |
| D-122 | Return pe refund, ya hamari ya brand ki galti pe wahi variant dobara (ek trip me naya do, purana lo); exchange nahi; R1 me sirf refund (3 niyam).                                                                                                                                       | Business     | 2026-11-18 |
| D-123 | Shuruaati staff list: hub me 1 Hub Manager, 1 Hub Operations, 2 Delivery Partners; warehouse me 1 Warehouse Manager, 1 Receiving, 1 Pick-Pack, 1 Returns QC.                                                                                                                            | Business     | 2026-11-18 |
| D-124 | Agla bhejne wala batch = bikne layak batches me sabse pehle expire hone wala; ruka batch ginti me nahi, uska alert seller ko (3 niyam; D-064 me jod).                                                                                                                                   | Business     | 2026-11-18 |
| D-125 | D-063 ki bharpai me sirf normal daam ka itihaas; Pro daam ginti me nahi (D-063 me jod).                                                                                                                                                                                                 | Business     | 2026-11-18 |
| D-126 | Har order pe sirf zaroori emails: confirmation (delivery code ke saath), invoice, refund; baaki haalat in-app aur push, push band ho to delivery fail ka email; line: OTP, paisa, baaki (5 niyam).                                                                                      | Business     | 2026-11-18 |
| D-127 | Imported cosmetics bik sakein: importer, country of origin aur import registration (dummy) zaroori, staff jaanche; fields R1 se (2 niyam).                                                                                                                                              | Business     | 2026-11-18 |
| D-128 | Listing pe licence ka type zaroori; drug aur AYUSH drug wale product list nahi; ingredients ki blocklist; cosmetic licence wale herbal products bik sakein (4 niyam; D-043 me jod).                                                                                                     | Business     | 2026-11-18 |
| D-129 | Batch recall: bikri band, quarantine, customers ko khabar aur refund, kharcha brand ka; platform bhi jaanch tak batch rok sake; R2 se, data R1 se (6 niyam).                                                                                                                            | Business     | 2026-11-18 |
| D-130 | Skin reaction: case record (consent ke saath photo), brand ko khabar, goodwill refund seema tak, Skin & Hair Expert ki salah; ek batch pe 3 (misaal) shikayatein to bikri ruke; R2 se (7 niyam).                                                                                        | Business     | 2026-11-18 |
| D-131 | Push band customer ko bhi email: jis khabar pe jawab chahiye aur jawab na aane pe order badalta hai (D-090); recall ki khabar har customer ko email se bhi; D-126 me jod (3 niyam).                                                                                                     | Business     | 2026-11-18 |
| D-132 | Ingredient master list R1 me badhti list (anjaana naam staff jode), public database ka import license jaanch ke baad; blocklist sirf senior catalog role badle, wajah ke saath (4 niyam).                                                                                               | Business     | 2026-11-18 |
| D-133 | Live site pe dekhna sab ke liye; sign-up, sign-in aur order sirf allowlist ke emails se (setting se, bina deploy); asli business pe allowlist band (6 niyam).                                                                                                                           | Business     | 2026-11-19 |
| D-134 | Kanooni area ke hisaab se system ki gehrai: L1 field, L2 workflow ki rok, L3 register aur report; har area ka level aur release ek table me.                                                                                                                                            | Business     | 2026-11-19 |
| D-135 | Review: ek customer, ek product, ek review; lauta item bhi, cancel aur RTO nahi; dobara kharid pe edit; window misaal 365 din (5 niyam).                                                                                                                                                | Business     | 2026-11-19 |
| D-136 | Review moderation mila-jula: star turant, text apne aap ki jaanch se, photo aur atke review staff ki queue me; Review Moderator role (7 niyam).                                                                                                                                         | Business     | 2026-11-19 |
| D-137 | Skin type, concern, hair type aur active % alag catalog fields, platform ki list se; concern me sirf cosmetic shabd; R1 me jod (5 niyam).                                                                                                                                               | Business     | 2026-11-19 |
| D-138 | R1 ke filters: category, brand, daam, shade family, free-from, skin type, concern, claims, rating, discount, country of origin, size; sort me rating aur discount bhi.                                                                                                                  | Business     | 2026-11-19 |
| D-139 | Search ka kram: relevance, phir rating, bikri aur stock; kisi seller (apna brand bhi) ka boost nahi; sponsored R2 ke baad, label aur seema ke saath (5 niyam).                                                                                                                          | Business     | 2026-11-19 |
| D-140 | Sellers aur staff ko sirf zaroori emails: account aur paisa apni line me, kaam rokne wali khabrein din ke ek saar me, baaki in-app aur push (5 niyam).                                                                                                                                  | Business     | 2026-11-19 |
| D-141 | Order ke alawa khabrein in-app aur push se, marketing sirf opt-in se; area khulne ka email sirf push band walon ko, "baaki" ki chhat ke andar (5 niyam).                                                                                                                                | Business     | 2026-11-19 |
| D-142 | Emails ki har line ki din ki chhat: misaal 60 OTP ke liye pakke, baaki lines 240 tak, "baaki" 120 tak; chhat paar to agle din; 80% pe chetavni (6 niyam).                                                                                                                               | Business     | 2026-11-19 |
| D-143 | Seller ki reports kaam ki, par customer ki pehchaan ke bina (sirf order number, shehar, pincode); seller customer se seedha sampark nahi (4 niyam).                                                                                                                                     | Business     | 2026-11-19 |
| D-144 | Data export seemit: seller ka CSV uski reports jitna, finance ke registers R2 se, staff ki list me personal data chhupa; har export audit me (4 niyam).                                                                                                                                 | Security     | 2026-11-19 |
| D-145 | Demo aur dummy ka nishaan har jagah jahan dhokha ho sake: site ki patti, PDF pe SPECIMEN, dummy numbers pe badge, demo reviews (7 niyam).                                                                                                                                               | Business     | 2026-11-19 |
| D-146 | Review chhupane ki tay list; negative raay, reaction, ilaaj ka daawa aur delivery ki shikayat kabhi wajah nahi; appeal doosra moderator tay kare (6 niyam).                                                                                                                             | Business     | 2026-11-19 |
| D-147 | Return ya daawa reject pe customer ki ek appeal (misaal 7 din me); faisla Support Lead role kare, jisne reject nahi kiya; R1 me jod.                                                                                                                                                    | Business     | 2026-11-19 |
| D-148 | "Parcel nahi mila" ka daawa: code se delivered pe 48 ghante, sirf photo aur location wali delivery pe 7 din (misaal), "delivered" scan se (D-072 me jod).                                                                                                                               | Business     | 2026-11-19 |
| D-149 | R1 me owner ko aankdon ka chhota set (orders, cancel, RTO, delivery, returns, refund, stock, waitlist, zero result); target aur alert R2 se.                                                                                                                                            | Business     | 2026-11-19 |
| D-150 | Legal pages tay faislon se asli jaisa draft, DUMMY badge aur version ke saath; bade badlav pe naya consent; number policy ki settings se (4 niyam).                                                                                                                                     | Business     | 2026-11-19 |
| D-151 | Data ke haq: R1 me profile sudhaar, marketing consent band aur account delete (records me pehchaan hata ke); data download aur request R2 se.                                                                                                                                           | Security     | 2026-11-19 |
| D-152 | Zero result pe sujhaav aur milte-julte products; synonyms staff setting se; zero result ki hafte ki report; product ki request R2 se (5 niyam).                                                                                                                                         | Business     | 2026-11-19 |
| D-153 | Stock khatam product "Out of stock" ke saath kram me neeche dikhe; "stock aane pe batao" in-app aur push se, R2 se (5 niyam).                                                                                                                                                           | Business     | 2026-11-19 |
| D-154 | Customer ko sirf sach aankde: "Bestseller" aur "kam stock" tay niyam se R1 me; "X ne kharida" nahi; countdown sirf asli offer pe (5 niyam).                                                                                                                                             | Business     | 2026-11-19 |
| D-155 | Review me photo R1 se: misaal 3 tak, har photo staff ki jaanch ke baad, chehre pe ijazat ka tick, video nahi; R1 me jod.                                                                                                                                                                | Business     | 2026-11-19 |
| D-156 | Nakli review pe seedhi karwai (customer aur seller); brand ka staff apne product pe review nahi likh sakta; niyam 1 aur 5 R1 me (5 niyam).                                                                                                                                              | Business     | 2026-11-19 |
| D-157 | Customer ke behaviour ka data: R1 me sirf server ke business events; bina pehchaan ka halka page data R2 se; bahar koi analytics service nahi.                                                                                                                                          | Business     | 2026-11-19 |
| D-158 | Muft mile product ya inaam wala review nahi: ₹0 line pe review ka haq nahi, review ke badle koi inaam nahi; niyam R1 se code me.                                                                                                                                                        | Business     | 2026-11-19 |
| D-159 | Allergen ki chetavni R1 me sabke liye ek jaisi (jaane-maane allergens); customer ki apni allergy ke hisaab se baad me (D-099 me jod).                                                                                                                                                   | Business     | 2026-11-19 |
| D-160 | Brand har review pe ek public jawab de sake, moderation ke saath; reviewer ka contact kabhi nahi; review hata nahi sakta; reviews dekhna R1, jawab R2 se (4 niyam).                                                                                                                     | Business     | 2026-11-19 |
| D-161 | Support tickets: customer, seller, delivery partner aur bina sign-in form; platform ki tay categories; baat-cheet in-app; R2 se (4 niyam).                                                                                                                                              | Business     | 2026-11-19 |
| D-162 | Ticket ka SLA category ke hisaab se (paisa aur skin reaction pehle), kaam ke ghanton me; jawab ke intezaar me timer ruke; R2 se (5 niyam).                                                                                                                                              | Business     | 2026-11-19 |
| D-163 | Shikayat ki seedhi: Support Agent, Support Lead, Grievance Officer; alag grievance form, timers aur register; page R1, raasta R2 (5 niyam).                                                                                                                                             | Business     | 2026-11-19 |
| D-164 | Seller ya delivery partner ka dispute alag kaam: tay din me saboot, naya senior faisla kare, rakam pe rok, record; R2 se (5 niyam).                                                                                                                                                     | Business     | 2026-11-19 |
| D-165 | Optional beauty profile, allergy wale ingredients samet, alag consent se; personal allergen chetavni; seller ko kabhi nahi; R2 se (5 niyam; D-159 me jod).                                                                                                                              | Business     | 2026-11-19 |
| D-166 | Sujhaav product data, sab ki kharid ke jod, staff ki routines aur (consent se) customer ki profile se; kisi seller ka boost nahi; R2 se (4 niyam).                                                                                                                                      | Business     | 2026-11-19 |
| D-167 | Review ke saath optional skin type, depth, undertone aur umar ka group, inse filter; skin ki bimari ka field nahi; R2 se.                                                                                                                                                               | Business     | 2026-11-19 |
| D-168 | Shade finder: depth, undertone aur pasand ke sawal + customer ka abhi ka shade; camera se skin tone nahi; R2 se.                                                                                                                                                                        | Business     | 2026-11-19 |
| D-169 | Virtual try-on browser me, device pe hi, sirf lip, blush aur eye products; koi photo server pe nahi; pehle consent; R2 se (6 niyam).                                                                                                                                                    | Business     | 2026-11-19 |
| D-170 | Product pe public Q&A: brand aur verified buyers jawab dein, moderation ke saath; ilaaj ke sawal pe Expert ki salah; R2 se.                                                                                                                                                             | Business     | 2026-11-19 |
| D-171 | Formula badle to purane reviews pe label aur rating do roop me (R2 se); R1 me har review pe us waqt ka listing version.                                                                                                                                                                 | Business     | 2026-11-19 |
| D-172 | Consultation muft, seema ke saath (misaal mahine me 2 booking, no-show pe rok, Advisor ke din me 5 sawal); R2 se.                                                                                                                                                                       | Business     | 2026-11-19 |
| D-173 | Loyalty points (misaal ₹100 pe 1 point, 1 point = ₹1), sirf platform pe kharch, cash ya transfer nahi; tiers baad me; R2 se.                                                                                                                                                            | Business     | 2026-11-19 |
| D-174 | Points ke niyam: diye paise pe, return window ke baad pakke, misaal 12 mahine me expire, order ka misaal 20% tak; review pe points nahi (6 niyam).                                                                                                                                      | Business     | 2026-11-19 |
| D-175 | Points ki chhoot ka paisa shuru me sirf platform ka; brand ke bonus points baad me.                                                                                                                                                                                                     | Business     | 2026-11-19 |
| D-176 | Referral rok ke saath: dono ko inaam pehle order ke return window ke baad, saal me seema, ek address, device ya payment pe nahi; R2 ke baad (3 niyam).                                                                                                                                  | Business     | 2026-11-19 |
| D-177 | Store credit nahi; goodwill sirf ek customer ke ek baar ke coupon se.                                                                                                                                                                                                                   | Business     | 2026-11-19 |
| D-178 | Dobara kharid: "dobara order" aur in-app ya push yaad R2 se, bina pehle ke payment; subscription baad me, kanooni aur payment jaanch ke baad.                                                                                                                                           | Business     | 2026-11-19 |
| D-179 | Gift cards ka design abhi, banana kanooni jaanch (R-004) ke baad; tay rakam, paane wale ke email pe, cash nahi.                                                                                                                                                                         | Business     | 2026-11-19 |
| D-180 | Customer app ka sign-in har istemaal pe 30 din aage, zyada se zyada 90 din; security badlav pe dobara pehchaan; "My devices" se session band.                                                                                                                                           | Security     | 2026-11-19 |
| D-181 | Staff apps ka session 12 ghante (30 minute bina kaam pe band); Seller 7 din aage, max 30 din; Creator 30 din aage, max 90 din.                                                                                                                                                          | Security     | 2026-11-19 |
| D-182 | Galat password ya code pe rok IP aur account mila ke (misaal 10 galat pe us IP ki 1 ghante rok, sab IPs ke 50 pe account 15 minute); reset chalta rahe.                                                                                                                                 | Security     | 2026-11-19 |
| D-183 | Delivery app: email aur password, Hub Manager ka manzoor ek phone, session usi phone pe misaal 14 din; Hub Manager session band kar sake.                                                                                                                                               | Security     | 2026-11-19 |
| D-184 | Seller app me authenticator jokhim ke hisaab se: Account Owner, Finance, aur daam, payout, bank, staff ya maal bhejne ke haq wale users.                                                                                                                                                | Security     | 2026-11-19 |
| D-185 | Bade kaamon ki tay list pe dobara authenticator code (misaal 5 minute ki khidki); authenticator band aur naye recovery codes pe har baar code.                                                                                                                                          | Security     | 2026-11-19 |
| D-186 | Har app ka apna sign-in aur apni cookies; central sign-in nahi.                                                                                                                                                                                                                         | Security     | 2026-11-19 |
| D-187 | Code wale emails ki seema: ek email ko ghante me 5 (ek IP se 3), sab mila ke ghante me 30, sign-up din me 20 (misaal); allowlist band karte waqt dobara.                                                                                                                                | Security     | 2026-11-19 |
| D-188 | Support Agent ki manzoori ki seema (misaal ₹2,000 ek maamla, ₹10,000 din); upar Support Lead; fail refund ka staff raasta Support Lead + Finance.                                                                                                                                       | Security     | 2026-11-19 |
| D-189 | Payout "paid" do haath se: Finance batch banaye, Master ka doosra account manzoor kare; ek account dono kaam nahi.                                                                                                                                                                      | Security     | 2026-11-19 |
| D-190 | Seller ka bank badle to dobara code, khabar, aur naye khaate pe misaal 72 ghante payout nahi; Account Owner rok sake; asli business pe staff jaanch bhi.                                                                                                                                | Security     | 2026-11-19 |
| D-191 | Delivery ki photo aur location misaal 180 din ya khule maamle band hone tak; sirf maamle ka Support, apne hub ka Hub Manager aur customer dekhe.                                                                                                                                        | Security     | 2026-11-19 |
| D-192 | Daawe ki photos maamla band hone ke misaal 180 din, video 90 din, pack ki photo delivered ke 90 din (daawa ho to uske saath); sirf us maamle ka staff dekhe.                                                                                                                            | Security     | 2026-11-19 |
| D-193 | Seller aur Beauty Pro ke dastavez: reject pe 30 din, manzoor seller ke account band hone ke misaal 3 saal tak; sirf jaanch wali team aur Trust & Safety dekhe.                                                                                                                          | Security     | 2026-11-19 |
| D-194 | Audit log misaal 2 saal, sign-in aur security events 1 saal, delete account ke bina pehchaan records kanooni samay tak.                                                                                                                                                                 | Security     | 2026-11-19 |
| D-195 | Push me sirf order number aur haalat; product, rakam, address aur delivery code push me kabhi nahi; poora address sirf invoice me.                                                                                                                                                      | Security     | 2026-11-19 |
| D-196 | Backup files ek key se encrypted (key password manager me); restore key maange; laptop pe aakhri 3 backups (misaal).                                                                                                                                                                    | Security     | 2026-11-19 |
| D-197 | Secrets shak ya incident pe turant, baaki saal me ek baar; token sign karne wali keys apne aap (misaal 30 din); staff ke jaane pe turant.                                                                                                                                               | Security     | 2026-11-19 |
| D-198 | Data leak pakka ho to asar wale users ko email aur in-app (misaal 72 ghante me), site pe patti; R1 me likha hua kram.                                                                                                                                                                   | Security     | 2026-11-19 |
| D-199 | Staff ka doosra factor R1 me authenticator app; passkey R2 me ek aur raasta; asli business pe Master aur Finance pe passkey owner tab tay kare.                                                                                                                                         | Security     | 2026-11-19 |
| D-200 | Authenticator kho jaaye: pehle recovery codes, phir Master se reset (code, audit, sessions band, email); Master ka reset recovery codes ya laptop ka break-glass command.                                                                                                               | Security     | 2026-11-19 |
| D-201 | Staff ki lists me customer ki jaankari chhupi; poori sirf maamla kholne pe wajah ke saath, audit me; partner ko sirf active parcel ki.                                                                                                                                                  | Security     | 2026-11-19 |
| D-202 | Support customer ki nazar se ya uske naam se kabhi nahi; support ki apni screens.                                                                                                                                                                                                       | Security     | 2026-11-19 |
| D-203 | `+` alias wale accounts alag, par per-customer seemaon ke liye address, payment aur device ka jod gina jaaye; R1 me D-109 wala jod.                                                                                                                                                     | Security     | 2026-11-19 |
| D-204 | Ek customer (D-203 ke jod ke saath) ke ek waqt me misaal 2 khule delivery-pe-UPI orders, kul rakam D-109 ki seema tak.                                                                                                                                                                  | Security     | 2026-11-19 |
| D-205 | Goodwill coupon ki seedhi: Support Agent misaal ₹200 tak (ek customer ko saal me 2), Support Lead ₹1,000 tak, upar Head of Operations; mahine ka kul budget; R2 se.                                                                                                                     | Security     | 2026-11-19 |
| D-206 | Bina sign-in forms pe CAPTCHA nahi: email pe code se pakka, chhupa honeypot field, IP aur email pe rate limit; asli business pe dobara; R2 se.                                                                                                                                          | Security     | 2026-11-19 |
| D-207 | Sehat ka data maamle ke hisaab se: notes sirf us maamle ka Skin & Hair Expert (Support Lead wajah ke saath), skin reaction case Support Lead + Expert, allergy profile sirf customer; R2 se.                                                                                            | Security     | 2026-11-19 |
| D-208 | Sehat ke data ka samay: notes aakhri consult ke misaal 2 saal, skin reaction case band hone ke 3 saal, allergy profile customer ke mitane ya account delete tak; R2 se.                                                                                                                 | Security     | 2026-11-19 |
| D-209 | Security report ke niyam, threats aur risks area ke hisaab se lagbhag 9 batches me; har batch faislon se mila ke ek sawal me, owner ki haan ke baad hi docs me (4 niyam).                                                                                                               | Process      | 2026-11-19 |
| D-210 | Security batch 1 (edge aur hosting) maana: niyam SR-002 se SR-010, 7 threats, risks R-015 aur R-016 `Maana`; numbers misaal, settings me.                                                                                                                                               | Security     | 2026-11-19 |
| D-211 | Security batch 2 (sign-in) maana: niyam SR-011 se SR-026, 15 threats, risks R-017 aur R-018 `Maana`; D-021 ka email code ke baad authenticator pakka.                                                                                                                                   | Security     | 2026-11-19 |
| D-212 | Security batch 3 (sessions aur tokens) maana: niyam SR-027 se SR-031, 6 threats, R-010 me sessions ka sach database me; numbers misaal, settings me.                                                                                                                                    | Security     | 2026-11-19 |
| D-213 | Security batch 4 (authorization aur sellers ki deewar) maana: niyam SR-032 se SR-039 aur 7 threats; naya risk nahi.                                                                                                                                                                     | Security     | 2026-11-19 |
| D-214 | Security batch 5 (catalog, checkout aur paisa) maana: niyam SR-040 se SR-053 aur 14 threats; naya risk nahi; numbers misaal, settings me.                                                                                                                                               | Security     | 2026-11-19 |
| D-215 | Security batch 6 (delivery, daawe aur reviews) maana: niyam SR-054 se SR-060, 9 threats, risk R-019 bachav ke saath `Khula`; numbers misaal, settings me.                                                                                                                               | Security     | 2026-11-19 |
| D-216 | Security batch 7 (files aur personal data) maana: niyam SR-061 se SR-067, 8 threats, risk R-020 `Maana`; numbers misaal, settings me.                                                                                                                                                   | Security     | 2026-11-19 |
| D-217 | Security batch 8 (data stores, services aur khabrein) maana: niyam SR-068 se SR-074, 9 threats, risks R-021 aur R-022 `Maana`.                                                                                                                                                          | Security     | 2026-11-19 |
| D-218 | Security batch 9 (export, audit, logs aur DevOps) maana: niyam SR-075 se SR-084, 10 threats; R-023 se R-025 `Maana`, R-026 aur R-027 `Khula`; numbers misaal, settings me.                                                                                                              | Security     | 2026-11-19 |
| D-219 | Security batch 10 maana: R2 ke niyam SR-085 se SR-087 aur R1 ka SR-088 (seller ko invoice ki copy ek-ek karke, bulk export me nahi); 5 threats. Security report ki saari batches poori.                                                                                                 | Security     | 2026-11-19 |
| D-220 | Kanooni jaanch ke nateeje: pehle tay faislon pe asar ke sawal, phir baaki nateeje COMPLIANCE me 4 area batches (CL-001 se); "jaanchi nahi" lines waisi hi, §0 me ek line.                                                                                                               | Process      | 2026-11-19 |
| D-221 | Return ki muddatein invoice, order page aur policy page pe likhi; kharab, nakli aur galat item ya shade pe 30 din (misaal); 48 ghante sirf saboot ka niyam; D-080 badla.                                                                                                                | Business     | 2026-11-19 |
| D-222 | "Der se pahuncha" return ki wajah: door pe mana to poora refund, baad me 7 din (misaal) bina kharche; force majeure ka staff flag; kharcha platform ka; D-117 badla.                                                                                                                    | Business     | 2026-11-19 |
| D-223 | "Pichhle 30 din ka sabse kam daam" R1 se har discount (kata MRP ya "% off") ke saath; D-120 badla.                                                                                                                                                                                      | Business     | 2026-11-19 |
| D-224 | Test ya asar wale claims (dermatologically tested, clinically proven, non-comedogenic, hypoallergenic, SPF, PA) R1 se saboot ke saath hi; D-100 badla.                                                                                                                                  | Business     | 2026-11-19 |
| D-225 | Account delete pe jaari invoice aur credit note ki asli copy alag tax archive me 72 mahine (misaal), sirf finance dekhe; baaki jagah pehchaan hatti hai; D-151 badla.                                                                                                                   | Security     | 2026-11-19 |
| D-226 | Invoice pe customer ka naam aur pata rakam se: ₹50,000 se kam pe state (aur shehar ya pincode), ₹50,000 ya zyada pe naam aur pata, seller ki copy me bhi; D-143 me jod.                                                                                                                 | Business     | 2026-11-19 |
| D-227 | Seller ke tax wale dastavez (GSTIN certificate, TCS statements, invoices) 72 mahine (misaal), baaki KYC 3 saal; D-193 badla.                                                                                                                                                            | Security     | 2026-11-19 |
| D-228 | Brand ke kit pe kit ki cheezon ka sabse zyada GST rate default; combo (R2) ka tax CA ki salah ke baad; D-088 badla.                                                                                                                                                                     | Business     | 2026-11-19 |
| D-229 | Bina shart ka sample tax invoice ke bahar ("free sample, not for sale"); kharid ki shart wala gift R2 me bhi CA ki salah tak nahi; D-121 badla.                                                                                                                                         | Business     | 2026-11-19 |
| D-230 | Platform ka barcode label sirf pack ki khaali jagah ya bahar ke polybag pe, kabhi likhawat pe nahi; receiving pe photo.                                                                                                                                                                 | Business     | 2026-11-19 |
| D-231 | Tax ghatne pe batch pe "revised MRP" saboot ke saath; site ka MRP, daam ki seema, "% off" aur invoice usi se.                                                                                                                                                                           | Business     | 2026-11-19 |
| D-232 | Batch pe expiry ka roop ("Use before" ya "Expiry"); system ka aakhri din usi se, seemaayein usi se.                                                                                                                                                                                     | Business     | 2026-11-19 |
| D-233 | Apne brand aur uski dummy company ka naam platform ke naam se alag.                                                                                                                                                                                                                     | Business     | 2026-11-19 |
| D-234 | Chhote pack ya soap pe batch na ho to platform ka batch id; daawe aur pickup me pack ki photo.                                                                                                                                                                                          | Business     | 2026-11-19 |
| D-235 | Chhote pack ke label pe ingredients na hon to carton ki photo ya brand ki specification se milaan.                                                                                                                                                                                      | Business     | 2026-11-19 |
| D-236 | 10 g ya 10 ml tak ke packs tabhi list hon jab pack pe MRP chhapa ho.                                                                                                                                                                                                                    | Business     | 2026-11-19 |
| D-237 | Grievance Officer aur nodal person apne staff ke roles; unki jaankari dummy nahi; D-145 niyam 4 badla.                                                                                                                                                                                  | Business     | 2026-11-19 |
| D-238 | Product page pe seller ka block (naam, pata, customer care, seller ka grievance officer), iske bina seller live nahi; seller pe shikayat bhi platform ki seedhi me; receipt me shikayat ka text.                                                                                        | Business     | 2026-11-19 |
| D-239 | Tax ke chhote sudhaar: HSN + description ki row, invoice pack ya dispatch pe, delivery fee aur TDS ka pal CA se, doosre state ke GSTIN pe chetavni, e-invoice aur TCS registration ke fields.                                                                                           | Business     | 2026-11-19 |
| D-240 | Listing aur pages ke chhote sudhaar: country of origin ka sort, blocklist me "cosmetic me mana", seller ka undertaking, Payments aur "Kram kaise" pages, recall emails pehle, dark patterns ka saal ka audit.                                                                           | Business     | 2026-11-19 |
| D-241 | Jahan kaam apna role karta hai, wahan dummy naam nahi: staff role banta hai aur jaankari usi account se; dummy sirf registrations aur bahar ki companies ke liye.                                                                                                                       | Business     | 2026-11-19 |
| D-242 | Naam: storefront "Beautinique", platform company "Beautinique Pvt Ltd", apne brand ki seller company "Beautinique Brands Pvt Ltd", brand "Beautinique" (dummy companies); D-233 badla.                                                                                                  | Business     | 2026-11-19 |
| D-243 | Apna brand "Unibelle", seller company "Unibelle Cosmetics Pvt Ltd" (dummy); platform "Beautinique" hi; naam platform se alag, to D-233 phir laagu; D-242 badla.                                                                                                                         | Business     | 2026-11-19 |
| D-244 | COMPLIANCE batch 1 maana: tax (GST, TCS, TDS) ki 24 rows, CL-001 se CL-024, source aur tareekh ke saath.                                                                                                                                                                                | Business     | 2026-11-19 |
| D-245 | COMPLIANCE batch 2 maana: Legal Metrology ki 14 rows, CL-025 se CL-038, source aur tareekh ke saath.                                                                                                                                                                                    | Business     | 2026-11-19 |
| D-246 | COMPLIANCE batch 3 maana: cosmetics kanoon ki 20 rows, CL-039 se CL-058, source aur tareekh ke saath.                                                                                                                                                                                   | Business     | 2026-11-19 |
| D-247 | COMPLIANCE batch 4 maana: e-commerce aur consumer kanoon ki 29 rows, CL-059 se CL-087; kanooni jaanch ka pehla run docs me poora.                                                                                                                                                       | Business     | 2026-11-19 |
| D-248 | Data leak pe teen ghadiyaan: CERT-In ko 6 ghante, Board ko bina der aur 72 ghante me poori report, users ko pakka hote hi bina der; D-198 badla.                                                                                                                                        | Security     | 2026-11-20 |
| D-249 | Gift card sirf RBI-authorised PPI issuer ke zariye, checkout pe payment ka tareeka; validity kam se kam 1 saal, expiry dikhe; R2 ke baad; D-179 badla.                                                                                                                                  | Business     | 2026-11-20 |
| D-250 | Kanooni rok: delete ya samay pe data app se turant hate, band encrypted store me 180 din ya 1 saal, phir erase; photos aur video ka sirf record; logs apne store me 180 din, 2027 se 1 saal.                                                                                            | Security     | 2026-11-20 |
| D-251 | Content ki shikayat ke naye samay: receipt 24 ghante, nagnata wali report pe turant chhupna aur 2 ghante, baaki 36 ghante, hal 7 din, sarkari order 3 ghante; D-136, D-163 badla.                                                                                                       | Business     | 2026-11-20 |
| D-252 | Skin & Hair Expert ki seva beauty aur skincare salah, medical consultation nahi: nidaan ya dawa nahi, "medical consultation nahi" ki line, ilaaj pe "doctor se milein".                                                                                                                 | Business     | 2026-11-20 |
| D-253 | Personal data ke sawalon ka sampark Grievance Officer; CERT-In ka Point of Contact naya "Security Contact" role, owner ke paas.                                                                                                                                                         | Security     | 2026-11-20 |
| D-254 | Delivery partners: Social Security Code ke aggregator kaam, payouts pe TDS, partner ka data notice aur location sirf delivery ke pal pe.                                                                                                                                                | Business     | 2026-11-20 |
| D-255 | Personal data ke 8 chhote sudhaar: alag Data notice, Privacy aur Terms ke hisse, nomination aur data kin ke saath, kai accounts ka maqsad, 18+ ka record, Aadhaar ki copy nahi, processors ki list.                                                                                     | Security     | 2026-11-20 |
| D-256 | Seller, warehouse aur payment ke 7 chhote sudhaar: seller ka EPR number, DMR ke mana shabd, payment data ki jagah, sellers ka paisa liability, "paisa kata, order nahi bana", nasht karna, D-134 ki nayi rows.                                                                          | Business     | 2026-11-20 |
| D-257 | Do naye AI agents, Lawyer aur CA, COMPLIANCE ki batches ke baad aur Architect se pehle (pehle Lawyer, phir CA); agents ka poora kram 12 kadam; hobby project, koi licensed lawyer ya CA nahi: yahi AI agents project ke lawyer aur CA, unki raay hi lawyer aur CA ki raay; R-004 Maana. | Process      | 2026-11-20 |
| D-258 | COMPLIANCE batch 5 maana: personal data ki 17 rows, CL-088 se CL-104.                                                                                                                                                                                                                   | Business     | 2026-11-20 |
| D-259 | COMPLIANCE batch 6 maana: IT Rules, CERT-In aur payments ki 7 rows, CL-105 se CL-111.                                                                                                                                                                                                   | Business     | 2026-11-20 |
| D-260 | COMPLIANCE batch 7 maana: gig partners, warehouse aur environment ki 9 rows, CL-112 se CL-120.                                                                                                                                                                                          | Business     | 2026-11-20 |
| D-261 | COMPLIANCE batch 8 maana: sehat, AYUSH, IP aur contracts ki 8 rows, CL-121 se CL-128, aur "Nazar" ka hissa; kanooni jaanch ke dono run docs me poore.                                                                                                                                   | Business     | 2026-11-20 |
| D-262 | Delivery aur daawon ki photos aur video lagbhag 13 May 2027 se kanooni rok me: capture se 1 saal band encrypted store me, app se apne samay pe hi hatein; D-250 niyam 4 badla.                                                                                                          | Security     | 2026-11-20 |
| D-263 | Drugs and Magic Remedies Act ki Schedule wale ilaaj ke daawe wale reviews chhupte hain ("kanoon ke khilaaf daawa"); baaki ilaaj jaise anubhav note ke saath; D-146 niyam 4 badla.                                                                                                       | Business     | 2026-11-20 |
| D-264 | Legal pages ka badge hamesha "DUMMY: kisi licensed lawyer ne nahi dekha"; AI Lawyer ka nishaan sirf docs me; D-150 niyam 2 badla.                                                                                                                                                       | Business     | 2026-11-20 |
| D-265 | Skin & Hair Expert aur Beauty Advisor ke liye beauty ya cosmetology ka certificate zaroori, staff jaanche, profile pe dikhe (dummy).                                                                                                                                                    | Business     | 2026-11-20 |
| D-266 | Delivery partner offer bina saza chhod sake, availability khud chune, koi fixed shift nahi, doosre platforms pe kaam ki rok nahi.                                                                                                                                                       | Business     | 2026-11-20 |
| D-267 | Delivery ke istemaal ka insurance abhi partner ki zimmedari (licence, RC, insurance ka saboot aur expiry, dummy); asli business pe platform ka group accident cover bhi.                                                                                                                | Business     | 2026-11-20 |
| D-268 | Jhagde ka aakhri raasta: sellers ke liye pehle mediation, phir ek arbitrator ka arbitration; partners ke liye court (shahar dummy).                                                                                                                                                     | Business     | 2026-11-20 |
| D-269 | Sellers ka paisa alag "seller settlement" khaate me, payout usi se; design me abhi se (test mode me dummy).                                                                                                                                                                             | Business     | 2026-11-20 |
| D-270 | Seller agreement me platform ki zimmedari ki chhat: pichhle 12 mahine me us seller se mili fees; D-063 ki bharpai, dhokha aur kanooni zimmedari bahar.                                                                                                                                  | Business     | 2026-11-20 |
| D-271 | Lawyer (AI) ki report ke 8 chhote sudhaar: related brand ka label, appliances ka E-waste EPR, Unibelle sirf apne seller account se, sellers ki list, collection agent, returns me storage check, gift card ki yaad, FDI ki nazar.                                                       | Business     | 2026-11-20 |
| D-272 | COMPLIANCE ki 18 rows pe Lawyer (AI) ka nishaan: 4 jaancha, 11 aadha jaancha, 3 hisse nahi; har row me raay ki ek line.                                                                                                                                                                 | Process      | 2026-11-20 |
| D-273 | Lawyer (AI) ka documents ka dhaancha COMPLIANCE ke naye §14 me: har document ke clauses ki table, ek batch me owner ki haan se.                                                                                                                                                         | Process      | 2026-11-20 |
| D-274 | COMPLIANCE batch 9 maana: 6 documents ka dhaancha (108 clauses) §14 me, D-262 se D-272 ke saath; Lawyer (AI) ki report docs me poori.                                                                                                                                                   | Business     | 2026-11-20 |
| D-275 | Fulfilment fee fees invoice pe do lines me: handling 18%, delivery 5% bina ITC; jod wahi.                                                                                                                                                                                               | Business     | 2026-11-20 |
| D-276 | D-063 ki bharpai GST ke bina wali value pe, fees ghata ke; seller ke statement me ek net line, fees ka alag invoice nahi.                                                                                                                                                               | Business     | 2026-11-20 |
| D-277 | Return pe fees wajah ke hisaab se: hamari galti aur der se delivery pe dono wapas, brand ki galti pe koi nahi, man badla to sirf commission.                                                                                                                                            | Business     | 2026-11-20 |
| D-278 | Combo aur shart wala gift: har cheez apne daam aur rate pe, chhoot anupaat me, agar har cheez alag se bhi bikti ho; warna mixed supply.                                                                                                                                                 | Business     | 2026-11-20 |
| D-279 | GSTIN wale orders pe platform ke offers aur points nahi; sirf brand ke offers.                                                                                                                                                                                                          | Business     | 2026-11-20 |
| D-280 | CA (AI) ke 9 jod tay faislon me: delivery fee, sellers aur partners ka TDS, replacement, records ka samay, books ka backup, chargeback, settlement khaata, doosre state ka stock.                                                                                                       | Business     | 2026-11-20 |
| D-281 | COMPLIANCE pe CA (AI) ke nishaan (8 jaancha, 22 aadha, 2 nahi), 20 rows me badlav, nayi rows CL-129 se CL-136, Nazar aur documents ke tax hisse.                                                                                                                                        | Business     | 2026-11-20 |
| D-282 | CA (AI) ke finance ke accounting niyam (ledger, documents, numbering, rounding, statements, milaan) ARCHITECTURE §1 me.                                                                                                                                                                 | Architecture | 2026-11-20 |
| D-283 | Design ka scale target madhyam: 1 lakh customers, 1,000 orders/din (sale ke din 5 guna), 500 sellers, 50,000 variants, 100 staff, 50 delivery partners; sirf code aur tests ke liye.                                                                                                    | Architecture | 2026-11-20 |
| D-284 | Photos, dastavez aur video managed media service pe (misaal Cloudinary free), shart ke saath (private URL, EXIF, rok); shart fail ho to public images wahan aur private files object storage pe.                                                                                        | Architecture | 2026-11-20 |
| D-285 | 180 din ke request logs alag chhoti logs service me, apne Atlas cluster me gzip chunks.                                                                                                                                                                                                 | Architecture | 2026-11-20 |
| D-286 | Errors ka apna chhota intezaam: logs me fingerprint, apps ki errors rate-limited route pe, Master ke ops inbox me khabar aur roz ka saar; bahar ki error service nahi.                                                                                                                  | Architecture | 2026-11-20 |
| D-287 | Emails Brevo ke free plan se, HTTPS API pe.                                                                                                                                                                                                                                             | Architecture | 2026-11-20 |
| D-288 | Payment, return aur refund ke events finance me har 15 minute ke batch se (sirf jab pending); pack pe invoice turant.                                                                                                                                                                   | Architecture | 2026-11-20 |
| D-289 | Invoice ke email me sirf saar (number, tareekh, seller aur GSTIN, rakam) aur app me download ki baat; PDF aur link nahi.                                                                                                                                                                | Architecture | 2026-11-20 |
| D-290 | R1 me saare apps SPA; server-side rendering nahi, asli business ke waqt dobara.                                                                                                                                                                                                         | Architecture | 2026-11-20 |
| D-291 | ARCHITECTURE batch 1: gateway aur 11 data wali services, har data ka ek maalik, copy sirf events se, turant jawab wale kaam sirf tay sync list se (ARCHITECTURE §2).                                                                                                                    | Architecture | 2026-11-20 |
| D-292 | ARCHITECTURE batch 2: outbox se seedhi delivery, inbox se dedupe, aggregate ka kram, retry aur dead letter, envelope, outbox se audit (ARCHITECTURE §3).                                                                                                                                | Architecture | 2026-11-20 |
| D-293 | ARCHITECTURE batch 3: samay wale kaam DB me, ticker aur lease, BullMQ sirf kaam chalane ko, finance ka batch, turant wale kaam job nahi, R1 ki jobs (ARCHITECTURE §4).                                                                                                                  | Architecture | 2026-11-20 |
| D-294 | ARCHITECTURE batch 4: REST aur ek contract, versioning, app ka version, Delivery sync, polling, error ka roop, idempotency, retries, `/wake` (ARCHITECTURE §5).                                                                                                                         | Architecture | 2026-11-20 |
| D-295 | ARCHITECTURE batch 5: Atlas Search catalog ke cluster pe, kram aur synonyms, CDN pe sirf public cache, personal jawab cache nahi, Redis me data nahi (ARCHITECTURE §6).                                                                                                                 | Architecture | 2026-11-20 |
| D-296 | ARCHITECTURE batch 6: upload seedha provider pe, media me har file ka record, private file ka chhota URL, retention, PDF aur export (ARCHITECTURE §7).                                                                                                                                  | Architecture | 2026-11-20 |
| D-297 | ARCHITECTURE batch 7: structured logs, 180 din ke logs, audit ke compressed chunks, ops snapshot, health aur ready, alerts (ARCHITECTURE §8).                                                                                                                                           | Architecture | 2026-11-20 |
| D-298 | ARCHITECTURE batch 8: ₹0 ki seema, ek order ka data, memory budget, performance targets, memory ke pehre aur R1 se pehle 512 MB pe naap (ARCHITECTURE §9).                                                                                                                              | Architecture | 2026-11-20 |
| D-299 | Architect ke 8 naye risks R-028 se R-035 (R-030 Maana, baaki bachav ke saath khula); R-002, R-007, R-010, R-014, R-024 me jod.                                                                                                                                                          | Architecture | 2026-11-20 |
| D-300 | Area band karne ka kram: pehle checkout pe rok ka event, phir band; parcel banate waqt logistics band area ka order roke, cancel aur refund.                                                                                                                                            | Architecture | 2026-11-20 |
| D-301 | Code wali delivery sirf online; offline me list, scans aur photo line me; network na ho to partner intezaar kare ya Hub Manager se baat kare.                                                                                                                                           | Business     | 2026-11-20 |
| D-302 | Order confirmation ka email paise ki line me (D-126 niyam 4).                                                                                                                                                                                                                           | Business     | 2026-11-20 |
| D-303 | Media provider ki files ka backup nahi; product images seller se dobara; OPERATIONS me ek line.                                                                                                                                                                                         | Architecture | 2026-11-20 |
| D-304 | Har app parivaar (customer, seller, partner, Creator, staff) ka alag account; email wahi ho sakta hai, unique (email, parivaar).                                                                                                                                                        | Architecture | 2026-11-21 |
| D-305 | Account delete pe review ke star aur text rahein, naam "Deleted customer", "Verified purchase" rahe; photos hatein.                                                                                                                                                                     | Business     | 2026-11-21 |
| D-306 | Band order ki poori detail misaal 13 mahine live, phir mahine ka compressed archive; list me saar, invoice hamesha finance se.                                                                                                                                                          | Architecture | 2026-11-21 |
| D-307 | Jin cheezon ka samay tay nahi tha unke rakhne ke samay (inbox, emails ka record, cart, wishlist, waitlist, sessions, daam ka itihaas, zero result, fraud signals, aankde), settings me.                                                                                                 | Architecture | 2026-11-21 |
| D-308 | Order number 10 ank ka random jaisa, aakhri ank check digit (jaise `4827-1930-56`).                                                                                                                                                                                                     | Business     | 2026-11-21 |
| D-309 | Finance ke band FY ka data encrypted, hash se band export file me private storage pe; Neon me closing balances, documents ki list aur hash.                                                                                                                                             | Architecture | 2026-11-21 |
| D-310 | Data batch 1: ids, numbers, integer paise, UTC aur `istDay`, seller code 3 characters (ARCHITECTURE §10.1).                                                                                                                                                                             | Architecture | 2026-11-21 |
| D-311 | Data batch 2: transaction helper, versions, conditional updates, unique indexes, copies ka `srcVersion`, platform collections (ARCHITECTURE §10.2).                                                                                                                                     | Architecture | 2026-11-21 |
| D-312 | Data batch 3: retention classes, erase aur rok ki copy, field encryption, codes ka hash, delivery code encrypted, tax archive, delete pe har service (ARCHITECTURE §10.3).                                                                                                              | Architecture | 2026-11-21 |
| D-313 | Data batch 4: release step, expand aur contract, migrations, validators, cursor lists, seeds aur backup ka roop (ARCHITECTURE §10.4).                                                                                                                                                   | Architecture | 2026-11-21 |
| D-314 | Data batch 5: order ka dhaancha, batch ke level pe stock, place order ek transaction, FEFO, pack ke teen kadam, recall ki list (ARCHITECTURE §10.5).                                                                                                                                    | Architecture | 2026-11-21 |
| D-315 | Data batch 6: finance ka PostgreSQL: schemas, journal ka barabar hona, sirf insert, bina gap number, tax archive, Neon ko na jagaana (ARCHITECTURE §10.6).                                                                                                                              | Architecture | 2026-11-21 |
| D-316 | Data batch 7: identity, notify, payments, catalog, logistics aur support ke data niyam (ARCHITECTURE §10.7).                                                                                                                                                                            | Architecture | 2026-11-21 |
| D-317 | Data batch 8: audit ke chunks aur sirf insert user, media aur logs, band records ka archive, jagah ka naap (ARCHITECTURE §10.8).                                                                                                                                                        | Architecture | 2026-11-21 |
| D-318 | Database Architect ke 7 naye risks R-036 se R-042, sab bachav ke saath khula.                                                                                                                                                                                                           | Architecture | 2026-11-21 |
| D-319 | Data ke 5 sudhaar: logistics → commerce address resolver, finance ko delivered ka event, `commerce.parcel.packVoided`, SR-063 me delivery code ka apvaad, §9 me Neon ki jagah.                                                                                                          | Architecture | 2026-11-21 |
| D-320 | Account delete ke baad bhi seller ₹50,000 se upar ke invoice ki copy finance ke tax archive se ek-ek karke le sake, har download audit me.                                                                                                                                              | Business     | 2026-11-21 |
| D-321 | Kanooni rok (D-250) me retention class `tech` ke chhote technical records nahi aate.                                                                                                                                                                                                    | Security     | 2026-11-21 |
| D-322 | Pinger live server ko ghante me ek baar, 09:00 se 22:00 IST jagaaye; raat ko server soya, raat ke samay wale kaam subah.                                                                                                                                                                | Architecture | 2026-11-21 |
| D-323 | Databases ka backup har release se pehle aur hafte me ek baar; aakhri backup 8 din se purana ho to hafte ki jaanch me laal nishaan.                                                                                                                                                     | Architecture | 2026-11-21 |
| D-324 | Ops inbox din ke tay samay pe; gambhirta 1 ka browser push raat me bhi, gambhirta 2 aur 3 subah.                                                                                                                                                                                        | Security     | 2026-11-21 |
| D-325 | Abhi koi package npm pe publish nahi: har package `private: true`, CI me pehra; R1 ke baad owner dobara dekhe.                                                                                                                                                                          | Process      | 2026-11-21 |
| D-326 | OPERATIONS batch 1 (environments aur laptop ka setup) maana: 10 niyam [OPERATIONS.md](OPERATIONS.md) §1 me.                                                                                                                                                                             | Architecture | 2026-11-21 |
| D-327 | OPERATIONS batch 2 (CI aur branch ke pehre) maana: 12 niyam [OPERATIONS.md](OPERATIONS.md) §2 me.                                                                                                                                                                                       | Process      | 2026-11-21 |
| D-328 | OPERATIONS batch 3 (release, deploy, migrations aur rollback) maana: 12 niyam [OPERATIONS.md](OPERATIONS.md) §3 me.                                                                                                                                                                     | Process      | 2026-11-21 |
| D-329 | OPERATIONS batch 4 (secrets aur config) maana: 10 niyam [OPERATIONS.md](OPERATIONS.md) §4 me.                                                                                                                                                                                           | Security     | 2026-11-21 |
| D-330 | OPERATIONS batch 5 (soya server, jagana aur samay wale kaam) maana: 12 niyam [OPERATIONS.md](OPERATIONS.md) §5 me.                                                                                                                                                                      | Architecture | 2026-11-21 |
| D-331 | OPERATIONS batch 6 (backup aur restore) maana: 12 niyam [OPERATIONS.md](OPERATIONS.md) §6 me.                                                                                                                                                                                           | Architecture | 2026-11-21 |
| D-332 | OPERATIONS batch 7 (monitoring, health aur alerts) maana: 9 niyam [OPERATIONS.md](OPERATIONS.md) §7 me.                                                                                                                                                                                 | Architecture | 2026-11-21 |
| D-333 | OPERATIONS batch 8 (incident ke runbooks) maana: 12 niyam [OPERATIONS.md](OPERATIONS.md) §8 me.                                                                                                                                                                                         | Security     | 2026-11-21 |
| D-334 | OPERATIONS batch 9 (capacity aur free tier ki nigrani) maana: 7 niyam [OPERATIONS.md](OPERATIONS.md) §9 me.                                                                                                                                                                             | Architecture | 2026-11-21 |
| D-335 | OPERATIONS batch 10 (512 MB pe memory ka naap) maana: 7 niyam [OPERATIONS.md](OPERATIONS.md) §10 me.                                                                                                                                                                                    | Architecture | 2026-11-21 |
| D-336 | OPERATIONS batch 11 (dependencies aur packages ka publish) maana: 8 niyam [OPERATIONS.md](OPERATIONS.md) §11 me.                                                                                                                                                                        | Security     | 2026-11-21 |
| D-337 | DevOps / SRE ke 12 naye risks R-043 se R-054, sab bachav ke saath khula.                                                                                                                                                                                                                | Architecture | 2026-11-21 |
| D-338 | Operations ke 6 sudhaar: release step ka samay, UptimeRobot ka samay, CI ka secret scan asli pehra, seekh fix ke baad, default branch se pehle schedule, 10 Atlas projects.                                                                                                             | Architecture | 2026-11-21 |
| D-339 | Stack me jod: frontend me state management ke liye Zustand; backend ka logger pino, saath me pino-pretty.                                                                                                                                                                               | Architecture | 2026-11-21 |
| D-340 | Brand ke rang: garam rose, gehra plum, champagne gold accent aur garam neutrals; hover aur pressed roop hamesha gehre.                                                                                                                                                                  | Architecture | 2026-11-21 |
| D-341 | Fonts: Plus Jakarta Sans (body aur UI) aur Fraunces (Customer app ki headings), self-hosted; daam me `tabular-nums`; staff apps me sirf sans.                                                                                                                                           | Architecture | 2026-11-21 |
| D-342 | R1 se saare apps me light aur dark theme; default system ki setting, har app me toggle; print, PDF aur labels hamesha light.                                                                                                                                                            | Architecture | 2026-11-21 |
| D-343 | Customer app ki neeche ki bar: Home, Categories, Orders, Cart, Account; search aur wishlist header me; Orders me delivery code sabse upar.                                                                                                                                              | Business     | 2026-11-21 |
| D-344 | Search ke sujhaav categories, brands aur concerns ki public list se browser me hi; products ka search Enter pe.                                                                                                                                                                         | Architecture | 2026-11-21 |
| D-345 | Checkout do screens me: "Checkout" pe poora order aur "Place order", phir online payment ke liye alag "Payment" screen.                                                                                                                                                                 | Business     | 2026-11-21 |
| D-346 | Browser push ki ijazat pehle order ke baad apne card se; "Not now" ke baad misaal 30 din card nahi; Account me hamesha.                                                                                                                                                                 | Business     | 2026-11-21 |
| D-347 | Address do raaston se (owner): form, aur Ola Maps ka search jo form aur lat/lng apne aap bhare; map pe pin aur "Use my current location" bhi; free seema kaafi maani.                                                                                                                   | Business     | 2026-11-21 |
| D-348 | R1 ka Customer Home sirf data se bane hisson se (pincode card, categories, Bestseller, naye, top rated); koi banner nahi.                                                                                                                                                               | Business     | 2026-11-21 |
| D-349 | Server jaagne ka parda sirf jaagne tak, tab tak app band; jaagne ke baad app use hote tak har misaal 10 minute background ping, bina loading (owner).                                                                                                                                   | Architecture | 2026-11-21 |
| D-350 | Icons icones.js.org se copy karke apna package (owner); mukhya set Solar, phir Lucide, phir baaki; ek saajha Credits page, har package ka credit component; copy ki script aur test.                                                                                                    | Architecture | 2026-11-21 |
| D-351 | Location na mile to bhi photo wali delivery "No location" nishaan ke saath, partner pe mahine ki seema (misaal 3); seema ke baad band.                                                                                                                                                  | Business     | 2026-11-21 |
| D-352 | DESIGN batch 1 (design ke siddhaant) maana: [DESIGN.md](DESIGN.md) §1.                                                                                                                                                                                                                  | Architecture | 2026-11-21 |
| D-353 | DESIGN batch 2 (rang ke tokens aur light theme) maana: [DESIGN.md](DESIGN.md) §2.                                                                                                                                                                                                       | Architecture | 2026-11-21 |
| D-354 | DESIGN batch 3 (dark theme aur high contrast) maana: [DESIGN.md](DESIGN.md) §3.                                                                                                                                                                                                         | Architecture | 2026-11-21 |
| D-355 | DESIGN batch 4 (typography, spacing, radius, shadow, layers aur motion) maana: [DESIGN.md](DESIGN.md) §4.                                                                                                                                                                               | Architecture | 2026-11-21 |
| D-356 | DESIGN batch 5 (breakpoints, layout aur app parivaar) maana: [DESIGN.md](DESIGN.md) §5.                                                                                                                                                                                                 | Architecture | 2026-11-21 |
| D-357 | DESIGN batch 6 (components aur screen ki halatein) maana: [DESIGN.md](DESIGN.md) §6.                                                                                                                                                                                                    | Architecture | 2026-11-21 |
| D-358 | DESIGN batch 7 (icons, logo, images aur media) maana: [DESIGN.md](DESIGN.md) §7.                                                                                                                                                                                                        | Architecture | 2026-11-21 |
| D-359 | DESIGN batch 8 (accessibility (WCAG 2.2 AA)) maana: [DESIGN.md](DESIGN.md) §8.                                                                                                                                                                                                          | Architecture | 2026-11-21 |
| D-360 | DESIGN batch 9 (kanooni aur bharose ki jaankari UI me kahan) maana: [DESIGN.md](DESIGN.md) §9.                                                                                                                                                                                          | Architecture | 2026-11-21 |
| D-361 | DESIGN batch 10 (security aur performance ke UI niyam) maana: [DESIGN.md](DESIGN.md) §10.                                                                                                                                                                                               | Architecture | 2026-11-21 |
| D-362 | FLOWS batch 1 (account aur sign-in) maana: [FLOWS.md](FLOWS.md) §1.                                                                                                                                                                                                                     | Architecture | 2026-11-21 |
| D-363 | FLOWS batch 2 (browse se order aur payment) maana: [FLOWS.md](FLOWS.md) §2.                                                                                                                                                                                                             | Architecture | 2026-11-21 |
| D-364 | FLOWS batch 3 (order se delivery) maana: [FLOWS.md](FLOWS.md) §3.                                                                                                                                                                                                                       | Architecture | 2026-11-21 |
| D-365 | FLOWS batch 4 (cancel, return, daawa aur refund) maana: [FLOWS.md](FLOWS.md) §4.                                                                                                                                                                                                        | Architecture | 2026-11-21 |
| D-366 | FLOWS batch 5 (seller: onboarding, listing, maal aur payout) maana: [FLOWS.md](FLOWS.md) §5.                                                                                                                                                                                            | Architecture | 2026-11-21 |
| D-367 | FLOWS batch 6 (reviews) maana: [FLOWS.md](FLOWS.md) §6.                                                                                                                                                                                                                                 | Architecture | 2026-11-21 |
| D-368 | UX ke 9 naye risks (R-055 se R-063) bachav ke saath khule: jaagne ka parda, rose ka contrast, visual tests ka bojh, polling, lamba product page, idle logout, offline data, iPhone push, warehouse ka network.                                                                          | Architecture | 2026-11-21 |
| D-369 | Seller ka payable man badle wali return muddat (misaal 7 din) ke baad; kharab maal ki lambi muddat me baad ki return D-071 ke udhaar se.                                                                                                                                                | Business     | 2026-11-21 |
| D-370 | UX ke chhote sudhaar: D-072 me jod (location na mile to D-351; R1 me sirf refund, D-122) aur SR-055 me jod (pin D-347 se, "No pin").                                                                                                                                                    | Architecture | 2026-11-21 |
| D-371 | Coverage ka gate: kernel packages aur paisa, stock aur permissions ke code me seema se neeche PR rukta hai; baaki areas me sirf report aur release se pehle jaanch.                                                                                                                     | Process      | 2026-11-21 |
| D-372 | Mutation testing: CI me PR pe alag job sirf badli lines pe (kernel aur paisa, stock, permissions); bina wajah ka bacha mutant PR roke; kernel ka pehla poora run laptop pe copy me.                                                                                                     | Process      | 2026-11-21 |
| D-373 | Flaky tests: sirf E2E pe ek retry, pass pe bhi "flaky" aur issue; paisa, stock, permissions, idempotency aur events ke tests pe kabhi retry nahi.                                                                                                                                       | Process      | 2026-11-21 |
| D-374 | Nightly me WebKit pe Customer app ke 6 mukhya flows; PR pe E2E Chromium pe hi.                                                                                                                                                                                                          | Process      | 2026-11-21 |
| D-375 | Asli phone: har release se pehle Android pe Delivery app ka ek din aur Customer checkout; R1 se pehle ek baar iPhone pe checkout, install aur push.                                                                                                                                     | Process      | 2026-11-21 |
| D-376 | Screen reader: har release NVDA (desktop apps) aur TalkBack (Customer, Delivery); R1 se pehle ek baar VoiceOver pe Customer app.                                                                                                                                                        | Process      | 2026-11-21 |
| D-377 | Khoj wala testing: har release pe owner misaal 2 ghante; R1 se pehle allowlist ke 1-2 testers; har haath ke check ka record, "verified" usi se.                                                                                                                                         | Process      | 2026-11-21 |
| D-378 | Bug ki gambhirta P0 se P3; khula P0 ya P1 release roke, P2 release note me.                                                                                                                                                                                                             | Process      | 2026-11-21 |
| D-379 | Load test R1 se pehle ek baar, phir sirf load wale raaste badalne ya nayi service pe.                                                                                                                                                                                                   | Process      | 2026-11-21 |
| D-380 | Live smoke order: pack se pehle cancel, "smoke" nishaan se bikri, Bestseller, search aur aankdon se bahar; finance aur audit me kuch nahi mitta.                                                                                                                                        | Process      | 2026-11-21 |
| D-381 | QA batch 1 (testing ke siddhaant, levels, kab kya chalta hai, RT-1 se RT-8) maana: [RULES.md](RULES.md) §4.1.                                                                                                                                                                           | Process      | 2026-11-21 |
| D-382 | QA batch 2 (test data, fakes aur ghadi, RT-9 se RT-16) maana: [RULES.md](RULES.md) §4.2.                                                                                                                                                                                                | Process      | 2026-11-21 |
| D-383 | QA batch 3 (paisa, stock aur permissions ke tests, RT-17 se RT-20) maana: [RULES.md](RULES.md) §4.3.                                                                                                                                                                                    | Process      | 2026-11-21 |
| D-384 | QA batch 4 (mutation, kernel packages ki list, coverage, flaky aur ginti, RT-21 se RT-26) maana: [RULES.md](RULES.md) §4.4.                                                                                                                                                             | Process      | 2026-11-21 |
| D-385 | QA batch 5 (E2E, accessibility, visual aur performance, RT-27 se RT-33) maana: [RULES.md](RULES.md) §4.5; D-342 ke Asar me sudhaar.                                                                                                                                                     | Process      | 2026-11-21 |
| D-386 | QA batch 6 (security, migrations, backup, COMPLIANCE checks aur bugs, RT-34 se RT-42) maana: [RULES.md](RULES.md) §4.6.                                                                                                                                                                 | Process      | 2026-11-21 |
| D-387 | QA batch 7 (Definition of Done DD-1 se DD-12, R1 release gate RG-1 se RG-14) maana: [RULES.md](RULES.md) §1 aur §2.1.                                                                                                                                                                   | Process      | 2026-11-21 |
| D-388 | Acceptance criteria naye doc [ACCEPTANCE.md](ACCEPTANCE.md) me hamesha ke liye; planning me `TASK.md` uske hisse ki link de, copy nahi.                                                                                                                                                 | Process      | 2026-11-21 |
| D-389 | QA batch 8 (PLATFORM, GATEWAY, AUDIT, LOGS ke 32 criteria) maana: [ACCEPTANCE.md](ACCEPTANCE.md) §1.1, §1.2, §1.11, §1.13.                                                                                                                                                              | Process      | 2026-11-21 |
| D-390 | QA batch 9 (IDENTITY, NOTIFY, MEDIA ke 27 criteria) maana: [ACCEPTANCE.md](ACCEPTANCE.md) §1.3, §1.4, §1.12.                                                                                                                                                                            | Process      | 2026-11-21 |
| D-391 | QA batch 10 (CATALOG, COMMERCE ke 24 criteria) maana: [ACCEPTANCE.md](ACCEPTANCE.md) §1.6, §1.7.                                                                                                                                                                                        | Process      | 2026-11-21 |
| D-392 | QA batch 11 (PAYMENTS, FINANCE ke 22 criteria) maana: [ACCEPTANCE.md](ACCEPTANCE.md) §1.5, §1.9.                                                                                                                                                                                        | Process      | 2026-11-21 |
| D-393 | QA batch 12 (LOGISTICS, SUPPORT ke 20 criteria) maana: [ACCEPTANCE.md](ACCEPTANCE.md) §1.8, §1.10.                                                                                                                                                                                      | Process      | 2026-11-21 |
| D-394 | QA batch 13 (Customer, Seller, Delivery apps ke 26 criteria) maana: [ACCEPTANCE.md](ACCEPTANCE.md) §2.1, §2.2, §2.9.                                                                                                                                                                    | Process      | 2026-11-21 |
| D-395 | QA batch 14 (6 staff apps ke 33 criteria) maana: [ACCEPTANCE.md](ACCEPTANCE.md) §2.3 se §2.8.                                                                                                                                                                                           | Process      | 2026-11-21 |
| D-396 | QA ke 12 naye risks (R-065 se R-076) bachav ke saath khule: fakes, containers ka farak, lamba CI, flaky, samay, laptop pe bojh, screenshots, personal data, ek tester, ek haath, smoke ka kharcha, replica set.                                                                         | Operations   | 2026-11-21 |
| D-397 | QA ke 5 chhote sudhaar: p95 ka pass live jaisi CPU seema pe (RT-31), SR-019 ka naap laptop pe, flow ka DB budget `TASK.md` me (RT-19), OPERATIONS me WebKit aur smoke order, DS-8.1 me screen readers.                                                                                  | Process      | 2026-11-21 |
| D-398 | QA ke 5 lene layak niyam [RULES.md](RULES.md) §4.7 me (RT-43 se RT-47): scan ki chhoot likhi wajah se, ids ka pehra, CI config ka test, release ka test report, 4 regression tests.                                                                                                     | Process      | 2026-11-21 |
| D-399 | Kanooni rok aur band FY ki file: server pe sirf band karne wali (public) chaabi; kholne wali chaabi password manager aur ek offline copy me, kholna sirf laptop se.                                                                                                                     | Security     | 2026-11-21 |
| D-400 | Audit aur logs ke clusters ka dhaancha sirf laptop ke release command se; boot pe sirf fingerprint ki jaanch aur alert; audit chain ka hash bahar.                                                                                                                                      | Security     | 2026-11-21 |
| D-401 | Owner ke alerts ki push subscription device ke saath (session se nahi); khatam hone pe gambhir email, aur roz ek test push.                                                                                                                                                             | Security     | 2026-11-21 |
| D-402 | Request logs sirf owner Master app me padhe (`logs.read`, dobara code, wajah, har padhna audit me); bulk export nahi.                                                                                                                                                                   | Security     | 2026-11-21 |
| D-403 | Security bug ka private record GitHub ki private security advisory me, agar public repo pe muft chale; warna alag private repo.                                                                                                                                                         | Security     | 2026-11-21 |
| D-404 | Record wale security niyamon ka saboot OPERATIONS ke naye hisse "Security ke record" me (sirf `Pass`/`Baaki`); detail private record me.                                                                                                                                                | Security     | 2026-11-21 |
| D-405 | Testers ki allowlist entry sirf exact email se mel khaye, `+` alias se nahi.                                                                                                                                                                                                            | Security     | 2026-11-21 |
| D-406 | Render host pe rejected requests aur `/wake` pings: aam din har line, ek IP ki seema (misaal 100/minute) ke upar sirf ginti.                                                                                                                                                            | Security     | 2026-11-21 |
| D-407 | Payment screen ek alag HTML document; gateway ki script aur uski CSP sirf wahan; checkout ka roop (D-345) waisa hi.                                                                                                                                                                     | Security     | 2026-11-21 |
| D-408 | Security review batch 1 (edge aur hosting) maana: SR-089, SR-090, SR-105 naye; SR-005, SR-006 badle; §1.1 me 4 threats; RULES, OPERATIONS, ARCHITECTURE, DESIGN, FLOWS, ACCEPTANCE aur RISKS me badlav.                                                                                 | Security     | 2026-11-21 |
| D-409 | Security review batch 2 (sign-in aur sessions) maana: SR-092 se SR-095 naye; SR-012, SR-020 badle; §1.2 aur §1.3 me 5 threats; ARCHITECTURE, DESIGN aur ACCEPTANCE me badlav.                                                                                                           | Security     | 2026-11-22 |
| D-410 | Security review batch 3 (authorization aur paisa) maana: SR-032, SR-033, SR-043, SR-059, SR-075 badle; §1.4 aur §1.5 me 5 threats; RT-35 aur ARCHITECTURE §7 niyam 8 me badlav.                                                                                                         | Security     | 2026-11-22 |
| D-411 | Security review batch 4 (delivery, reviews aur content ki ghadiyaan) maana: SR-060 aur SR-078 badle; §1.6 me 3 threats; OPERATIONS §7 niyam 3 me gambhirta ki list.                                                                                                                     | Security     | 2026-11-22 |
| D-412 | Security review batch 5 (files, media, map aur band data) maana: SR-091, SR-096, SR-097 naye; SR-006, SR-062, SR-065, SR-066 badle; §1.7 me 5 aur §1.10 me 1 threat; OPERATIONS, ARCHITECTURE, DESIGN aur RULES me badlav.                                                              | Security     | 2026-11-22 |
| D-413 | Security review batch 6 (logs, audit, errors aur alerts) maana: SR-098 se SR-101 naye; SR-005, SR-072, SR-074 badle; §1.8 me 7 threats; ARCHITECTURE, OPERATIONS aur ACCEPTANCE me badlav.                                                                                              | Security     | 2026-11-22 |
| D-414 | Security review batch 7 (DevOps, testing aur security bugs) maana: SR-102 se SR-104 naye; SR-081, SR-084 badle; §1.9 me 6 threats; RULES (RT-48), OPERATIONS (§12), COMPLIANCE aur RISKS me badlav.                                                                                     | Security     | 2026-11-22 |
| D-415 | Security review batch 8: 7 naye risks R-077 se R-083 (tag Security), bachav ke saath Khula.                                                                                                                                                                                             | Security     | 2026-11-22 |
| D-416 | Security review batch 9: SECURITY_REQUIREMENTS me Release column, Kahan se ASVS 5.0.0 ke chapter, OWASP Top 10:2025 aur API Top 10 2023 ka naksha; RULES RG-2 Release column se.                                                                                                        | Security     | 2026-11-22 |
| D-417 | Security review ke baaki hisse: OPEN_QUESTIONS §2 me 11 nayi jaanch aur 4 rows zyada zaroori, 2 lene layak cheezein, aur dhyaan ke 17 points ka hisaab.                                                                                                                                 | Security     | 2026-11-22 |
| D-418 | Delivery pe UPI test mode me: partner ke app ka QR hamare Payment page ka link, us parcel ke Razorpay order ke saath; live mode me isi jagah Razorpay ka QR.                                                                                                                            | Architecture | 2026-11-22 |
| D-419 | Brevo hi, bina apne domain ke: kisi email me link nahi, sirf code aur "app kholein"; click tracking anonymous, aur uska record.                                                                                                                                                         | Security     | 2026-11-22 |
| D-420 | Public aur review images Cloudinary pe; private files S3 jaise object storage pe chhote presigned URL se (D-284 ka doosra raasta).                                                                                                                                                      | Architecture | 2026-11-22 |
| D-421 | Atlas ki IP list me Render Singapore ke outbound ranges, aur laptop ka IP sirf backup ya release ke kaam tak; Neon pe password, TLS `verify-full` aur `channel_binding=require`.                                                                                                        | Security     | 2026-11-22 |
| D-422 | Search ke tests laptop aur CI pe MongoDB ke local Atlas container pe; text index wala adapter nahi.                                                                                                                                                                                     | Architecture | 2026-11-22 |
| D-423 | "Use my current location": accuracy misaal 100 m se zyada ho to pin apne aap nahi; map paas khule, sandesh "Move the pin to your door".                                                                                                                                                 | Business     | 2026-11-22 |
| D-424 | cron-job.org ka har jagana do ping se: pehla jagaaye, doosra kuch minute baad jaage server pe, taaki lagataar fail se job band na ho.                                                                                                                                                   | Operations   | 2026-11-22 |
| D-425 | §2 ki jaanch se 13 chhote sudhaar: Neon ka seedha connection, release user ka role, Key Value ki seema, MongoDB ka pin, rollback, ₹ ka font, axe, zrok, service worker tests, Lighthouse, private fork, PgBouncer, aur Ola ka data.                                                     | Process      | 2026-11-22 |
| D-426 | PRODUCT.md ke saare hisse aur roles ki poori list naye faislon se (State Admin har state ka area aur operations ka head; city ke roles nahi; area settings Logistics Head, ingredient master Senior Catalog Reviewer).                                                                  | Business     | 2026-11-22 |
| D-427 | Roles aur permissions ka model ARCHITECTURE §11 me: permission ka naam, scope ke type, grant, appointment ki table, kaam ka bantwara.                                                                                                                                                   | Security     | 2026-11-22 |
| D-428 | Saajhe packages ka naksha ARCHITECTURE §12 me, misaal naam; pakki list planning me.                                                                                                                                                                                                     | Architecture | 2026-11-22 |
| D-429 | Code ke niyam RULES §3 (CR-1 se CR-36) aur testing ke jaal §4.8 (RT-49 se RT-55); commits Conventional Commits me.                                                                                                                                                                      | Process      | 2026-11-22 |
| D-430 | RULES §5 se §7 me links aur bache niyam; nayi env key tabhi jab code padhe (OPERATIONS §4).                                                                                                                                                                                             | Process      | 2026-11-22 |
| D-431 | GLOSSARY me docs ke 51 shabd, matlab aur link ke saath.                                                                                                                                                                                                                                 | Process      | 2026-11-22 |
| D-432 | GIT_SKILLS ka poora manual.                                                                                                                                                                                                                                                             | Process      | 2026-11-22 |
| D-433 | Progress % size ke points se (S 1, M 2, L 4), sirf Definition of Done poori hone pe; R1 ka aur ecosystem ka % alag (PROJECT_PLAN §2).                                                                                                                                                   | Process      | 2026-11-22 |
| D-434 | Purane docs ab hatein: pehle commit, phir git tag, phir alag commit me hatana; commit, hatana aur push owner ki haan se.                                                                                                                                                                | Process      | 2026-11-22 |
| D-435 | Lawyer (AI) ka chhota doosra run, 18 faislon pe; report alag file me, nateeje sawalon ke roop me.                                                                                                                                                                                       | Process      | 2026-11-22 |
| D-436 | Lawyer (AI) ke chhote run ke 14 sudhaar: data ki jagah aur DPA, Ola ki bhoomika, fonts aur icons ke license, invoice email, breach ki paribhasha, CERT-In ki ghadi, testers ka alias.                                                                                                   | Security     | 2026-11-22 |
| D-437 | Address screen pe pehle form; Ola ka map aur search sirf customer ke dabane pe, Ola ki suchna ke saath.                                                                                                                                                                                 | Business     | 2026-11-22 |
| D-438 | Account delete pe "Also delete my reviews" ka vikalp, pehle se tick nahi; default me reviews bina naam ke.                                                                                                                                                                              | Business     | 2026-11-22 |
| D-439 | Kanooni rok wali private files pe object storage ka lock, lagbhag 13 May 2027 se.                                                                                                                                                                                                       | Security     | 2026-11-22 |
| D-440 | Owner ke bahar ke kaam OWNER_TASKS.md me, har role ka manual manuals/ me, har app ki testing testing/ me; Claude apne aap update kare (CLAUDE.md, DD-13, /pr, RT-56).                                                                                                                   | Process      | 2026-11-22 |
| D-441 | Env ki chaar files: `.env.development`, `.env.test` (folder me, git se bahar), `.env.production` (repo ke bahar), `.env.example` me teeno hisse; har key required, koi default nahi.                                                                                                    | Security     | 2026-11-22 |
| D-442 | Change log chhota: 2026-11-22 tak ki lines har file me ek line me; aage se ek din ki ek hi line; purana itihaas git me.                                                                                                                                                                 | Process      | 2026-11-22 |
| D-443 | Discovery poori, planning stage khula: PROJECT_PLAN me modules, dependencies aur progress ki table, phir har module ki TASK.md; code aur PR implementation stage me, owner ke kholne pe.                                                                                                | Process      | 2026-11-22 |
| D-444 | Modules service aur app ke hisaab se: saajhe kaam ke 5, har backend service ka ek (12), har app ka ek (11); list aur dependencies PROJECT_PLAN §3 me.                                                                                                                                   | Process      | 2026-11-22 |
| D-445 | Packages ka poora flow R1 se pehle, module `28-packages` me; saare packages public npm pe (publish owner karta hai), README me "asal me private ya public" ka note; tests me fake registry; 12 acceptance criteria; D-325 badla.                                                        | Process      | 2026-11-22 |
| D-446 | Banane ka kram charan wise: charan 0 neev, charan 1 chalta dhaancha aur pehla deploy, charan 2 se 13 R1 ke hisse; kram PROJECT_PLAN §5 me.                                                                                                                                              | Process      | 2026-11-22 |
| D-447 | Foundation (`01-foundation`) ke 11 acceptance criteria ACCEPTANCE §1.15 me.                                                                                                                                                                                                             | Process      | 2026-11-22 |
| D-448 | Platform ke 4 naye acceptance criteria (validators, logs ki redaction, contracts, PostgreSQL) ACCEPTANCE §1.1 me.                                                                                                                                                                       | Process      | 2026-11-22 |
| D-449 | Frontend kit (`03-frontend-kit`) ke 10 acceptance criteria ACCEPTANCE §1.16 me.                                                                                                                                                                                                         | Process      | 2026-11-22 |
| D-450 | Operations (`27-operations`) ke 6 acceptance criteria ACCEPTANCE §1.17 me.                                                                                                                                                                                                              | Process      | 2026-11-22 |
| D-451 | Admin app ka dhaancha aur area ki screens (hub ka switch, pincode ka primary sub-district) charan 2 me; D-446 badla.                                                                                                                                                                    | Process      | 2026-11-22 |
| D-452 | Waitlist ka acceptance criterion `AC-LOGISTICS-13` ACCEPTANCE §1.8 me.                                                                                                                                                                                                                  | Process      | 2026-11-22 |
| D-453 | Finance app ka dhaancha aur fail refund ka raasta charan 10 me; D-446 badla.                                                                                                                                                                                                            | Process      | 2026-11-22 |
| D-454 | R2 ke `25` aur `26` ki TASK.md abhi, draft ke roop me; R2 ki planning me badal sakti hain.                                                                                                                                                                                              | Process      | 2026-11-22 |
| D-455 | Implementation stage khula (2026-11-23); pehla kaam `01-foundation` ST-1; purana code tabhi hate jab kahin use na ho; code ke saath PR.                                                                                                                                                 | Process      | 2026-11-23 |
| D-456 | Private files Backblaze B2 (EU Central) pe, bina card; kanooni rok wali files alag bucket me Object Lock ke saath (D-439 badla).                                                                                                                                                        | Architecture | 2026-11-23 |
| D-457 | Purane code ki local files bhi hatin, siwaye do `.env.production` (OT-7); `external.command` hati, secret scan `npm run secrets:scan` se (D-455 badla).                                                                                                                                 | Process      | 2026-11-23 |
| D-458 | Node aur npm ek major ke andar range pe pin, neeche ki seema sabse naya security release (abhi `>=24.22.3 <25` aur `>=12.2.3 <13`), ek hi jagah root `package.json` me.                                                                                                                                                                    | Architecture | 2026-11-23 |
| D-459 | Aam helpers `utils/` me; module ka apna logic, type aur constant module me; `types/` aur `constants/` sirf kai modules ke saajhe ke liye.                                                                                                                                               | Process      | 2026-11-23 |
| D-460 | Backup command ki files repo ke root ke `backups/` folder me, D-013 ke chaar pehron ke saath.                                                                                                                                                                                           | Operations   | 2026-11-23 |
| D-461 | Dependency updates: GitHub ke security PR band aur alert ka fix `prerelease` se; images ke sirf patch; har naye version pe 7 din ka cooldown.                                                                                                                                           | Security     | 2026-11-23 |
| D-462 | Do machine: primary laptop pe code, secondary pe roz ke containers (Docker context over SSH); live data wala kaam sirf primary pe; development data sirf primary ki taraf.                                                                                                              | Operations   | 2026-11-23 |
| D-463 | Secondary laptop ka purana data nahi mitna: usi HDD ke partition 3 pe Ubuntu Server (dual boot), D: ka data pehle copy.                                                                                                                                                                 | Operations   | 2026-11-24 |
| D-464 | Code me sahi data structure aur algorithm (DSA): `Set` aur `Map` se milan, bhaari O(n²) sirf seema ke saath, sort ek baar, lookup boot pe ek baar, bade input ka test.                                                                                                                  | Process      | 2026-11-26 |
| D-465 | `02-platform` ke design: ST-3 (contracts) ke 5 aur ST-4 (config, logger) ke baaki faisle maane, log me key rahe aur value `[redacted]`, pino-pretty development me, aur phone sirf Indian mobile `+91XXXXXXXXXX`.                                                                       | Tech         | 2026-11-26 |
| D-466 | `02-platform` ST-5 (`backend-server-kit`) ke 11 design faisle maane, aur `IdempotencyStore` ke port me claim: `complete` aur `release` sirf usi request ka record badlein ya hatayein.                                                                                                  | Tech         | 2026-11-26 |
| D-467 | `02-platform` ST-6 (`backend-mongo`) ke 12 design faisle maane: transaction ka apna loop aur 10 second, database na mile to 503, leases ek owner ki, release aur data migration, registry me `expiry`, aur test mongod me test commands.                                                | Tech         | 2026-11-27 |
| D-468 | `02-platform` ST-7 (`backend-events`) ke 12 design faisle maane: outbox ka roop, kram, retry, dead letter, split mode, leases, timers, daily job, job id, Valkey connections, naye dependencies aur tests ka fail point lock.                                                           | Tech         | 2026-11-27 |
| D-469 | `02-platform` ST-8 (`backend-crypto`) ke 11 design faisle maane: band copy X25519 + AES-256-GCM, codes ka hash `blind` key ke HMAC se, naya dependency nahi, field aur blind index ka roop, keyring, re-encrypt, `sealed_records` aur break-glass ki alag entry.                        | Tech         | 2026-11-27 |
| D-470 | RT-13 ka lint: `Date.now`, bina argument ka `new Date()` aur `Date()` mana; `packages/*/*/src`, `backend/*/src` aur `frontend/*/src` pe, clock package, tests aur `scripts/` bahar.                                                                                                     | Tech         | 2026-11-27 |
| D-471 | `02-platform` ST-9 (`backend-media`) ke 9 design faisle maane: do ports, fakes alag `testing` entry me, fake upload provider jaisa (size upload ke baad), type bytes se (MOV samet), seemaayein, errors, hold bucket, naya dependency nahi, contract.                                   | Tech         | 2026-11-27 |
| D-472 | `02-platform` ST-10 (mutation) ke faisle maane: StrykerJS 10.1.1, 8 kernel packages, repo ke bahar copy, alag containers, `scripts/mutation`, bache mutant ki wajah code me, CI ka gate, raftaar, trial; audit ka raasta; saare bache mutants ka ilaaj ST-10 ke PR me.                  | Tech         | 2026-11-29 |
| D-473 | Frontend ka UI premium, poori tarah animated aur optimized: Tailwind, `motion`, react-aria-components shadcn jaise tareeke se; motion ka darja app parivaar se; screens 350 se 1920 px (320 pe reflow), `3xl` 1920. | Architecture | 2026-12-01 |
| D-474 | `03-frontend-kit` ST-1 (`frontend-styles`) ke faisle maane: tokens ka TypeScript source, teen themes, contrast ka test, rang aur z-index ka lint, motion ke presets; bade sizes sirf Customer; fonts google/fonts se, build pe subset; har bhare rang ka hover, subtle roop, `neutral` tone, brand gradient aur `overlay`; palette ke shades ki Tailwind classes nahi. | Tech         | 2026-12-01 |
| D-475 | `03-frontend-kit` ST-3 (`frontend-test-utils`, playground ka dhaancha aur axe) ka roop maana; showcase me Customer home ka mock; jaanch Playwright ke apne Chromium pe. | Tech         | 2026-12-01 |
| D-476 | `03-frontend-kit` ST-2 (`frontend-icons`) ka roop maana: matlab wale naam, Iconify ke JSON se copy ki script aur allowlist, commit hui files, Lucide ka stroke 1.5 px, credits aur license, CR-26 ka lint. | Tech         | 2026-12-01 |
| D-477 | `03-frontend-kit` ST-4 (`frontend-api-client`) ka roop maana: axios ka ek transport, headers ke naam contracts me, retry sirf transport me, 401 pe ek refresh, errors ka ek roop, CR-27 ka lint. | Tech | 2026-12-01 |
| D-478 | Charan 1 ke andar ka kram: chalta dhaancha pehle (composition root aur pehli service, phir pehla Render deploy), uske baad baaki services, frontend kit aur Master app. | Plan | 2026-12-01 |
| D-479 | Backend service ka saajha dhaancha, gateway ka composition root, logs service ke chunks aur `/health`, `/ready` ka roop maana; har workspace ka tsdown build, Render pe ek deploy; `/ready` sirf secret header ke saath. | Tech | 2026-12-01 |
| D-480 | Doosra kadam: edge ka ek pehra (secret ke bina sirf tay routes), asli IP Render ke proxy ke hops se, `/wake` ki CORS aur seema, 30 s pe 503, SR-102 ka boot pehra, `render.yaml` Blueprint aur live env keys ki table, dono CI ke test ke saath. | Tech | 2026-12-02 |
| D-481 | Purane project ke live deploy band (Vercel ke 11 projects pause, Render ki web service suspend); naya project wahi Render service, Key Value aur Vercel projects (aur unke address) apnata hai, aur har hissa D-478 ke apne kadam pe chalu hota hai. | Ops | 2026-12-02 |
| D-482 | `07-notify` charan 1 ka roop: fake env key se aur local inbox Mailpit, templates code me, OTP request ke andar bina dobara koshish, lines aur din ki chhat IST din se, owner ke alerts facade se, actor me session aur device, apna web push, inbox me sirf template key aur params, notify abhi gateway me, do PR. | Tech | 2026-12-02 |
| D-483 | `07-notify` ST-3 aur ST-4 ka baaki roop: owner ke alerts saajhe box `ops` aur `security` me, gambhir email env ke address pe sirf tay title ke saath, alerts ki band list aur ghante ki rok, aur services ke routes contracts ki service-wise file me. | Tech | 2026-12-03 |
| D-484 | `08-identity` se pehle ka QA audit: scope deploy ka raasta aur uske jude kernel hisse, report usi file ka naya version, Docker secondary pe tests aur asli process, live ko koi request nahi, naya mutation run nahi, kram GW, NTF, LOGS, OPS+CI; audit me code nahi badalta, fix baad me ek-ek karke apne PR me. | Process | 2026-12-03 |
| D-485 | QA audit (D-484) ke nateejon pe faisle: `render.yaml` me live ke naam `bq-live` aur `bq-live-kv` (Render pe naam nahi badlenge), `HEAD /health` bhi khula, live pe sirf `https:` origins, aur logs ke schema ki halat `/ready` me. Audit ka `/ready` bhi (2026-12-10). | Architecture | 2026-12-03 |
| D-486 | `05-audit` ka roop: app user ka collection wala custom role, events ki delivery audit ke pehle PR me, actor me insaan aur grant me role, pehle aur baad ki allowlist, 403 aur security events audit ke facade se, chain ka din audit ke likhne ka IST din, roz chain poori aur purane chunks hafte me, din ka hash logs aur security saar me abhi, padhne ka API step-up ke saath abhi, do PR. | Security | 2026-12-03 |
| D-487 | `05-audit` ka doosra PR: chunk ki umar code ka constant (30 din, TTL 45 din, badlav release se), audit padhne pe wajah aur samay ki khidki ya request id, page 50. Khoya din page ke `lostDays` me (2026-12-10). | Security | 2026-12-03 |
| D-488 | `08-identity` charan 1 ka roop: pehla Master laptop ke command aur ek baar ke setup token se, staff ka password reset email code aur authenticator dono se, teen PR (ST-1 aur ST-2; ST-3; ST-4) aur identity live me pehle PR se. | Security | 2026-12-03 |
| D-489 | `08-identity` ST-3 ka roop: staff ke sign-in ka pehla kadam ek baar ke ticket tak, har request pe session ki jaanch identity ke database se abhi ke liye (Redis `09-gateway` ST-3 me), signing keys sirf identity ke process ki memory me; refresh me khoye ya der se pahunche jawab ka niyam (owner ka jod). | Security | 2026-12-04 |
| D-490 | Dependency updates: jo major abhi liya nahi ja sakta, wo `.github/dependabot.yml` me naam aur version se ignore, wajah ke saath; abhi TypeScript 7 aur `@types/node` 25 ya upar. | Process | 2026-12-04 |
| D-491 | `08-identity` ST-4 ka roop: authenticator ka secret nayi key `IDENTITY_FIELD_KEYS` se, ST-4 me sirf routes, command aur tests (asli Master account screens ke saath), Master ka doosre staff ka authenticator reset ST-4 me, aur reset ke baad naya authenticator ek baar ke setup token se. | Security | 2026-12-09 |
| D-492 | `09-gateway` ST-3 se ST-5 ka roop: session ka 60 second ka Valkey cache identity ke andar (facade ke peeche, badlav pe mitana, fail hua mitana pakda jaata hai), rate limit bina session IP pe aur signed-in account pe upar se IP ki kul seema ke saath, aur do PR (ST-3; ST-4 aur ST-5). | Security | 2026-12-09 |
| D-493 | `04-logs` ST-2, ST-3 aur ST-5 ka roop: logs padhne ka route audit me (audit → logs `requestLines`, 24 ghante ki khidki), server ki errors logger ke hook aur har process ki tally se 60 second pe, apps ki errors ek public route se (4 KB, page load se 10, ghante me 20 fingerprint), aur ops snapshot ke ghante ke records, ek baar ke alert aur roz ka saar. | Architecture | 2026-12-10 |
| D-494 | `04-logs` ST-3 ke bache probes: har service ya queue ka alag alert aur process ka ek record; pool ka minute ka sabse lamba intezaar (seema 1,000 ms) aur queue ke khatam na hue jobs (seema 100). | Architecture | 2026-12-10 |
| D-495 | `06-media` charan 1 ka roop: teen PR (live doosre se), private images ka encode `sharp` se, laptop pe local S3 container aur `local` adapters, seller ke product images ki alag din ki seema, R1 me Cloudinary ki khabar nahi, adapters apne code se; private image ki rakhi copy 3200 px tak (Q-435). | Architecture | 2026-12-10 |
| D-496 | Cloudinary pe public images WebP me; Customer app ke Home pe video aur images ka carousel: video Cloudinary pe (MP4 aur HLS), apne aap aage pause ke saath, data API se, har slide products ki list ya product detail pe; R1 me slides Master app se, data catalog me. | Architecture | 2026-12-10 |
| D-497 | `06-media` ST-5 ka roop: maalik service maamla band hone pe media ko mitne ki tareekh deti hai aur media ka roz ka job mitata hai; hafte ke milaan me anjaan file do kadam me (seema ke saath) mitti hai; mitti file ka chhota record 30 din. | Architecture | 2026-12-10 |
| D-498 | `03-frontend-kit` ST-5 se ST-9 ka roop: teen PR (components aur forms; app-shell aur authz; auth-ui), ST-5 me sirf sign-in aur dhaanche ke 18 components mock screens ke saath, `tailwind-variants` aur `tailwind-merge`, identity ka session route, ST-8 me sirf staff ke raaste (naye ST-17, ST-18), QR `qrcode.react` se; owner ke jod: premium components, gradient Button, `ThemeToggle`, aur saat aur components (Checkbox, Radio, Select, ComboBox, DatePicker, ColorPicker, HierarchySelect) isi pehle PR me. | Architecture | 2026-12-11 |
| D-499 | Senior QA review (Step 1) ke do faisle: private file jaanch ke baad apni nayi key pe (upload URL wahan kabhi nahi); staff reset ke code ka email D-482 jaisa request ke andar hi (D-502 ne badla). | Security | 2026-12-11 |
| D-500 | Senior QA review (Step 2) ke do faisle: keyboard focus pe poora 2 px focus ring (click pe halka ring wahi), aur 44 px se chhote control ka chhoone ka hissa 44 px (dikhne ka size wahi). | Design | 2026-12-12 |
| D-501 | Senior QA review (Step 3) ke chaar faisle: identity ke permissions code pe 85% branch ki rok aur badli lines ka mutation; bina containers int tests laal (`BQ_SKIP_INTEGRATION=1` se jaanbujh ke chhoot); CI ke verify me typecheck aur lint nahi; IST ke din ke helpers `shared-clock` me, `backend-events` bhi inhi se. | Technical | 2026-12-12 |
| D-502 | Staff password reset ke pehle kadam me code ka email jawab ke baad (D-499 niyam 2 badla): registered aur anjaan email ka jawab ek jaisa aur 400 ms me, email ki galti identity ke log me. | Security | 2026-12-12 |
| D-503 | `03-frontend-kit` ST-7 aur ST-9 ka roop: abhi sirf staff ka layout (naye ST-19 se ST-21, module 47 points), `frontend-app-shell` React Router 8.5.3 pe, staff ke idle me screen ka kaam bhi gina jaata hai (kaam ho to har 5 minute ek chhoti call); authz fail closed aur buttons chhupte hain. | Architecture | 2026-12-12 |
| D-504 | `03-frontend-kit` ST-8 ka roop: setup token screen ke field me (URL me kabhi nahi), setup ke baad sign-in, recovery codes ke save ke teen raaste aur kam bachne pe chetavni, StepUpDialog pehle se aur 403 pe bhi, 12 ghante ki seema se 10 minute pehle chetavni, sign-out pe baaki tabs turant sign-in pe, reset me 60 second baad dobara code, auth-ui React Router pe `StaffSession` ke saath. | Security | 2026-12-12 |
| D-505 | `20-app-master` ST-1 aur `27-operations` ST-2 ka roop: ST-2 se `/` hi Ops page, staff apps me app-shell ka `HelpPage`, app-shell me errors aur CSP ka reporter (naya `03` ST-22), root pe `e2e/` workspace, Vercel ki Deployment Checks (Hobby pe na mile to ruleset hi), `security.txt` me GitHub ki private reporting. | Architecture | 2026-12-12 |
| D-506 | Staff aur partner apps ki pehli load ke JS ka budget 350 KB gzip (Customer ka 170 KB aur CSS ka 30 KB waise hi); "pehli load" build ki `index.html` jo pehle paint se pehle maangti hai; CI ki jaanch `20-app-master` ST-1 ke PR se, budget se upar laal. | Design | 2026-12-13 |
| D-507 | Device ki ghadi server se aage ya peeche ho to bhi staff ke samay sahi: api-client har jawab ke HTTP `Date` header se device aur server ki ghadi ka farak rakhta hai aur app ko server ka clock deta hai; auth-ui (step-up, aakhri seema) aur app-shell (IdleWatcher) usi clock se chalte hain; contracts aur `/me` nahi badle. | Security | 2026-12-13 |
| D-508 | `20-app-master` ST-2 ka roop: ops ka status gateway ke ek route se (har service ka facade apna hissa, har jaag ka record logs me); dead letter ka retry owner aur Head of Operations ek-ek, bina dobara code, audit me; aakhri backup ki tareekh owner ops page pe darj kare; ek Inbox page (Ops aur Security ke tabs, "Open" filter, header me ghanti); haath ka chhota service worker aur manifest, "Send test push" ke saath; ST-2 L (4). | Architecture | 2026-12-14 |
| D-509 | Render ka build aur start repo ki files se: `scripts/render/build.sh` aur `scripts/render/start.sh`; dashboard sirf unka naam leta hai. | Operations | 2026-12-14 |
| D-510 | Live ke pehle Master ke baad: audit apne bina session wale kadam (setup, reset) ko maanta hai; roz ke saar "note", "Open" me nahi; "put right" har khuli row band; Vercel Toolbar band. | Operations | 2026-12-15 |
| D-511 | Jaagne ka parda, poore page ka "Not found" aur load na hua page: powder compact wali art, CSS se, reduced motion pe ruki. | Design | 2026-12-15 |
| D-512 | Ops ka alert har naye process ki pehli nazar pe "put right", taaki server ke sone ke baad atka na rahe. | Operations | 2026-12-15 |
| D-513 | Staff sign-in ke code step pe focus code (ya recovery code) ke field pe. | Design | 2026-12-15 |
| D-514 | Har scrollbar 6 px, gol, theme ke rang ka; Firefox me `thin`. | Design | 2026-12-15 |
| D-515 | Demo ki patti kisi app me nahi; demo ka sandesh sign-up form ke neeche (D-145 niyam 1 hata). | Design | 2026-12-15 |
| D-516 | Sign-in, setup, reset aur sign-up: 1024 px se baayein brand ka panel (art, app ka headline aur baatein, Beautinique ki marketing), daayein scroll hone wala form. | Design | 2026-12-15 |
| D-517 | `20-app-master` ST-3 ka roop: ek "Audit" page, teen tabs (entries, security events, request logs); ek jaanch ki ek wajah, sirf app ki memory me, aur apne aap dobara padhna nahi; taiyaar khidkiyan aur DateRangePicker `frontend-components` ki alag entry se; `frontend-data-table` (03 ST-11) abhi; "kaun" account id se ("You", "Only this account"). | Architecture | 2026-12-15 |
| D-518 | Live pe client ka IP: `GATEWAY_PROXY_HOPS` 3 (Cloudflare, Render ka edge aur andar ka proxy), app ke raaste 4; live smoke ka SR-003 check "Network me apna hi pata" (D-480 niyam 2 badla). | Security | 2026-12-18 |
| D-519 | Saath rakhe fields ke box hamesha ek line me (`FieldRow`, CSS subgrid), aur "Confirm it's you" khulte hi focus code (ya recovery code) ke field pe. | Design | 2026-12-18 |

## 2. Record

### D-001. Tech stack

- **Faisla:**
  - **Backend:** Node.js 24, TypeScript (strict, sirf ESM), Express; validation zod se; HTTP calls axios se; logger pino, saath me pino-pretty (D-339).
  - **Data:** MongoDB (native driver) saari services ke liye, **siwaye finance service ke, jiska database PostgreSQL hoga**. Redis-compatible store (Valkey) aur BullMQ background kaam aur queues ke liye.
  - **Frontend:** React, React Router, TanStack Query, react-hook-form, react-aria-components; state management Zustand se (D-339); build Vite se, styling Tailwind CSS se.
  - **Tooling:** npm workspaces ka monorepo, Turborepo, tsdown (packages ka build), Vitest aur Testing Library, Playwright (E2E), ESLint, Prettier, GitHub Actions (CI).
  - **Finance ke niyam:** har niyam ki saaf list (unique index, conditional update, ya code + raat ki jaanch se pakka), aur har niyam ka test, ek saath chalne wale requests ke tests samet.
- **Wajah:** stack owner ne shuru me hi tay kiya. Finance ke liye PostgreSQL Claude ki daleel se aaya: finance ka poora scope (ledger, settlement, TCS / TDS, GST registers) rahe to uske niyam aur reports relational database me zyada mazboot rehte hain. Owner ne yahi chuna.
- **Chhode vikalp:** naya stack; finance bhi MongoDB pe; finance ka scope chhota karna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (stack); Salah maani (finance ke liye PostgreSQL).
- **Asar (Claude):** finance service ke liye transaction, events, release steps aur idempotency ka PostgreSQL wala roop banana hoga; laptop ka Docker infra, CI aur backup me PostgreSQL judega; provider Neon ka free plan (D-057). Jod (2026-12-01, D-473): frontend me animation `motion` se (pehle naam Framer Motion).

### D-002. Repo aur folders ka dhaancha

- **Faisla:** ek monorepo (npm workspaces). Folders:
  - `packages/<shared|frontend|backend>/<name>`: saajhe packages, naam `@beautinique/<category>-<name>`.
  - `frontend/<app>`: har app ka apna folder.
  - `backend/<service>`: har service ka apna folder.
  - `infra/` (laptop ka Docker infra), `scripts/` (repo ke tools), `configs/` (lint aur TypeScript ke saajhe config), `docs/`.
  - Tools aur kaam ke conventions tay hain; unki poori list [RULES.md](RULES.md) me ek-ek karke aayegi.
- **Wajah:** owner ne shuru me hi tay kiya.
- **Chhode vikalp:** koi charcha nahi hui.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.
- **Jod (owner, 2026-11-22, D-429):** kaam ke conventions [RULES.md](RULES.md) §3 me (CR-1 se CR-36), aur saajhe packages ka naksha [ARCHITECTURE.md](ARCHITECTURE.md) §12 me (D-428).

### D-003. Sab naye sire se

- **Faisla:** docs aur code dono naye sire se banenge. Pehle bana kaam sirf seekhne ka reference hai: usme jo theek tha wo owner ki haan se naye me aata hai, aur jo sawal uthane layak tha wo discovery me uthaya jaata hai. Naye docs aur naye code me pehle ke kaam ka koi zikr ya link nahi, kyunki wo aage hat jayega.
- **Wajah:** owner: pehle ka kaam apne asli naam se pada rahe to owner aur Claude dono ke liye confusion hota; aur har cheez firse banani hai.
- **Chhode vikalp:** bana hua code rakh ke uske upar banana (Claude ki salah); naya code shuru hone tak pehle ka code apne naam se rehne dena (Claude ki salah).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (reference); Salah nahi maani (code naye sire se, aur abhi se naam badalna).
- **Asar (Claude):** naya root setup (`package.json`, lint, CI) aur naya code implementation stage me banenge. Tab tak koi npm command nahi chalta, aur pull request pe CI fail hoga.

### D-004. Abhi sirf discovery

- **Faisla:** abhi sirf discovery: sawal-jawab. Plan, task files aur code tab tak nahi jab tak owner agla stage na khole.
- **Wajah:** owner: jaldbaazi nahi; khoob sawal-jawab karke har cheez achhe se tay karni hai.
- **Chhode vikalp:** pehle repo dekh ke seedha poora plan banana.
- **Kab dobara khulega:** jab owner agla stage khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-005. Agents ek ke baad ek

- **Faisla:** agents ek ke baad ek, kabhi saath nahi; agla tabhi jab pichhla poora ho jaye. 5-hour limit ~80% pe ho to naya agent nahi; jo chal raha ho use poora hone do.
- **Wajah:** owner ki 5 ghante ki usage seema; jaldi ke liye kaam ki quality nahi girni chahiye.
- **Chhode vikalp:** kai agents saath (parallel) chalana.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-006. Docs aur tasks ka dhaancha

- **Faisla:** tasks ek file me nahi.
  - Ek main plan file: [PROJECT_PLAN.md](PROJECT_PLAN.md).
  - Har bade module ka apna folder `tasks/NN-<module>/` (jaise auth, product management, audit log, order management): usme `TASK.md` (module ka spec aur subtasks ki list), aur bade kaam ke liye `subtasks/` ([tasks/README.md](tasks/README.md)).
  - Jo flows kai modules me chalte hain, wo [FLOWS.md](FLOWS.md) me.
  - Faisle ek file me tag ke saath (ye file), risks ek file me ([RISKS.md](RISKS.md)). Docs ki poori list [README.md](README.md) me.
- **Wajah:** owner: ek badi file ki jagah alag files, taaki har flow ki baat alag aur saaf rahe.
- **Chhode vikalp:** sab tasks ek file me; business aur architecture faislon ki alag files.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (kai files); Salah maani (exact dhaancha).

### D-007. Security Architect

- **Faisla:** Security Architect ek zaroori, alag role hai, jo baaki roles ke kamzor faislon ko challenge karta hai. Har bade module aur har bade architecture faisle se pehle security review (STRIDE, OWASP ASVS, OWASP Top 10, OWASP API Security Top 10). Security ki do files: [security/THREAT_MODEL.md](security/THREAT_MODEL.md) aur [security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md); security ke faisle is file me (tag `Security`), security ke risks [RISKS.md](RISKS.md) me (tag `Security`).
- **Wajah:** owner: security baad ki soch nahi, shuru se har faisle me.
- **Chhode vikalp:** security ki chaar alag files.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (role); Salah maani (do files aur tags).

### D-008. Releases me banana

- **Faisla:** design aur task files poore ecosystem ki pehle din. Banana releases me: R1 = ek patla par poora order flow. Koi feature kata nahi. R1 me exactly kya aayega, ye alag se tay hoga.
- **Wajah:** owner ne Claude ki salah maani.
- **Chhode vikalp:** sirf patla flow aur baaki kaatna (scope chhota hota); sab ek saath launch pe (bahut der tak kuch chalta nahi dikhta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.
- **Asar:** root `CLAUDE.md` ka production-grade niyam isi ke saath likha hai.

### D-009. Capacity

- **Faisla:** kaam karne wala ek hi insaan (owner), 2 Claude accounts se baari-baari (usage limit ki wajah se). Din me 5 ghante, hafte me 6 din (30 ghante), 2026-11-17 se. Koi deadline nahi.
- **Wajah:** owner ki batayi haalat.
- **Chhode vikalp:** koi nahi (ye haalat hai, chunaav nahi).
- **Kab dobara khulega:** jab haalat badle.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-010. 11 alag apps

- **Faisla:** har role parivaar ka alag app; 11 apps: Customer, Seller, Admin, Super Admin, Master, Support Desk, Finance, Logistics Ops, Delivery, Growth Studio, Creator. Jaise-jaise module bane, uski screens apne app me judti jayengi.
- **Wajah:** owner: alag rakhne se kai projects bante hain.
- **Chhode vikalp:** internal apps ko 4 se 5 apps me milana (Claude ki salah).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah nahi maani.
- **Aage:** ek insaan ke kai roles hon to kai jagah sign-in ka bojh: security review me.

### D-011. Alag services, alag clusters

- **Faisla:** sabki alag services, har service ka apna database aur apna cluster. MongoDB wali har service ka alag Atlas cluster (alag Atlas project, alag DB user); finance PostgreSQL pe (D-001), alag DB user ke saath. Kam storage wale modules ek service me reh sakte hain. Seema: jo ek saath pakka hona chahiye wo ek service me; services ke beech data sirf events se. Pehla draft (module design me pakka hoga): identity, notify, payments, catalog, commerce, logistics, finance, support, audit.
- **Wajah:** owner: Atlas ka free (M0) cluster 512 MB deta hai, jo poore project ke liye kaafi nahi hoga; aur security bhi zaroori wajah hai.
- **Chhode vikalp:** ek service me modules (modular monolith); kuch hi services alag (Claude ki salah); ek environment ka ek hi cluster, har service ka sirf alag database (owner ne 2026-11-17 ko saaf chhoda: har service ka apna cluster).
- **Kab dobara khulega:** Atlas free tier ka niyam (ek project me ek free cluster) ya ek 512 MB process 9 services na sambhal sake (Claude; dono ki jaanch baaki).
- **Kisne, kab:** owner, 2026-11-17; seema Claude ki salah, owner ne maani. **Nishaan:** Salah nahi maani (services), Salah maani (seema).
- **Note (Claude):** alag cluster aur alag DB user se data ki security abhi se milti hai; process ki security tab milegi jab services alag servers pe chalein. Design aisa rahe ki wo kadam baad me bina rewrite ke ho.
- **Asar (Claude):** naya service banane wala generator har service me uska apna MongoDB URI jode, aur finance ke liye PostgreSQL ka option de (D-001). Jod (2026-11-20, D-291): "data sirf events se" ka matlab: data ki copy sirf events se aur doosri service ka database koi nahi padhta; jo kaam usi pal jawab maangte hain wo sirf [ARCHITECTURE.md](ARCHITECTURE.md) §2.3 ki tay sync list se. Services ki list §2.4 me (media aur logs judi).

### D-012. Asli users maan ke design

- **Faisla:** live system sirf owner chalayega, par design aur code ye maan ke ki asli users use kar rahe hain: concurrency, abuse aur scale ki soch, aur unke tests.
- **Wajah:** owner: code sirf owner ke liye nahi likhna, ekdum production-grade banana hai.
- **Chhode vikalp:** "sirf ek user hai" maan ke load aur abuse ki chinta chhodna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.
- **Kahan laagu nahi:** sirf chhote operations ke faisle (jaise backup ke waqt system khaali hai, emails ki ginti).

### D-013. Backup command

- **Faisla:** ek command, jo production me jaane se pehle owner chalayega, aur saare databases ka data download kare.
  - MongoDB clusters: Extended JSON (har collection ki ek file, ek line me ek document).
  - Finance ka PostgreSQL (D-001) bhi isi command me; uska format technical charcha me tay hoga.
  - Restore command bhi, jo ek baar local pe jaanchi jaye.
  - Files isi repo ke ek folder me, git se bahar. 4 pehre: `.gitignore`; CI ka pehra jo us folder ki koi file git me dikhe to fail kare; Prettier, ESLint aur tests se bahar; Claude us folder ko `.env` ki tarah kabhi na khole.
- **Wajah:** owner: production me jaane se pehle ek command chala ke saare clusters ka data JSON me mil jaye; files repo me rahein par GitHub pe na jayein.
- **Chhode vikalp:** repo ke bahar ka folder (Claude ki salah).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (command, jagah); Salah maani (format, restore, pehre).
- **Jod (owner, 2026-11-23, D-460):** folder ka naam `backups/` (repo ke root pe).

### D-014. Fulfilment model

- **Faisla:** har brand ka saara maal sirf apne warehouse (Chakan) me; customer tak sirf apne delivery partners, koi courier nahi.
  - Raasta: brand → warehouse → hub → delivery partner → customer.
  - Ilaake ke bahar delivery unavailable.
  - Delivery ka code ek carrier port ke peeche; aaj uske peeche sirf apni fleet.
  - Seller khud nahi bhejta. Brand maal warehouse bhejta hai; batch aur expiry ki jaanch ek hi jagah: warehouse me receiving pe.
  - Return pickup bhi apne delivery partners karte hain.
  - Pehle din 1 warehouse + **sirf 1 hub** (warehouse wale sub-district me, warehouse ke paas); delivery usi sub-district ke saare pincodes tak; baaki hubs baad me ek click se.
- **Wajah:** owner: pehle din poora district nahi, ek-ek hub se shuru.
- **Chhode vikalp:** pehle din poora district (21 hubs); pehle din 2 hub (warehouse wala aur ek alag sub-district ka); seller khud bheje.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner; Salah maani (carrier port).

### D-015. Location, switches aur live

- **Faisla:**
  - **Seedhi:** India > State > District > Sub-District. District me ek main warehouse; har sub-district me theek ek hub (alag record, sub-district se juda). Hub sirf parcel aage badhata hai, stock nahi. Warehouse se seedha customer ko kuch nahi; main city me bhi warehouse ke paas hub.
  - **Switch ka haq:** Master = State, Super Admin = District, Admin = Sub-District; Admin hub live karta hai. Upar wala role neeche ka switch chala sakta hai, audit ke saath.
  - **Switch aur live alag:** switch = kisi ne ON dabaya; live = apna switch ON + upar wala level live. Live kahin save nahi hota. Upar OFF to neeche sab OFF.
  - **Sharten sirf live karte waqt:** hub = staff ki list poori; district = warehouse + hub tayyar; state = kam se kam ek district. Live ke baad kami pe sirf chetavni (D-022), apne aap band nahi.
  - **OFF:** naye order turant band; jab tak orders ya returns raaste me hain, wo poore hote hain. Aakhri district OFF ho aur kuch pending na ho to state bhi OFF. Order user ke district ke warehouse se.
- **Wajah:** owner: hub tabhi live jab uska poora staff ready ho; state tab tak live nahi jab tak uska koi district live na ho.
- **Chhode vikalp:** live ki haalat store karna; sharat tootte hi apne aap band (D-022).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (seedhi, haq, sharten); Salah maani (switch aur live alag, sharten sirf live karte waqt, hub alag record).

### D-016. Pincode ke niyam

- **Faisla:**
  1. **Buniyadi niyam:** delivery ka faisla naam ya seedhi se nahi, **pincode → theek ek hub** ki mapping se. Har pincode ka ek primary sub-district (data se aaye, Admin badal sake).
  2. Pincode number poore India me ek hi ilaake ka hota hai; asli case ye hai ki ek pincode ka ilaaka do sub-districts, do districts ya kabhi do states me phaila ho.
  3. **Do sub-districts ya districts me phaila:** primary sub-district ka hub aur us district ka warehouse serve kare; address me likha district alag ho to bhi order na ruke.
  4. **Do states me phaila:** data me nishaan; customer state chune; chuna hua state live ho tabhi order; GST usi state ke hisaab se.
  5. **Ek jaise naam:** hamesha id aur sarkari code se, naam se kabhi nahi; screen pe "Sub-District, District, State" saath dikhe.
  6. **Source data me ek pincode ki kai lines:** import pe ek pincode = ek record, unique.
  7. **Naam ya seema badle:** code wahi, naam ka itihaas rahe; purane orders me address waisa hi jaisa order ke waqt tha.
  8. **Bina mapping wala pincode:** unavailable, aur Admin ko "bina mapping wale pincodes" ki list.
  9. **Jaanch kab:** serviceability ki jaanch order banate waqt usi transaction me, sirf cart dikhate waqt nahi.
  10. **Pending me returns bhi:** return pickup aur refund poore hone tak jagah poori OFF na ho.
- **Wajah:** owner ne cases poochhe aur niyam Claude pe chhode.
- **Chhode vikalp:** naam se mapping; ek pincode ke kai hub.
- **Kab dobara khulega:** asli location data dekh ke (kitne pincodes phaile hain), ya owner khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.

### D-017. Roles

- **Faisla:** roles ki poori list design me; system me har role tab chalu jab uska module bane, usi badlav me uski permissions. Ginti fix nahi (abhi ki soch ~80), zaroorat pe badh sakti hai; Master bina deploy ke sub-role jod sakta hai.
  - **Owner ke accounts:** har role ka alag account, 2 base emails ke `+` alias se: ek authenticator wale 7 apps ke roles ke liye, ek baaki (Customer, Seller, Delivery, Creator) ke liye. Bantwara sirf suvidha, niyam nahi: jahan zaroori ho authenticator lagega (jaise Seller Account Owner, Seller Finance).
  - **`+` alias:** normalise nahi hoga; email validation pe code comment ki kyun, aur ki owner ke accounts isi pe tike hain.
- **Jod (owner, 2026-11-19, D-237, D-241):** Nodal Officer ka role judta hai (Grievance Officer pehle se, D-163). Jahan kisi kaam ke liye insaan ki jaankari chahiye aur wo kaam apna hai, uska role banta hai, dummy naam nahi (D-241).
- **Wajah:** owner: jinko authenticator ki zaroorat nahi, unhe har login pe authenticator na chalana pade; roles 80 hi honge, ye fix nahi.
- **Chhode vikalp:** saare roles abhi system me; roles kam karna (12 se 15).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani (roles); Owner (accounts, alias).
- **Jod (owner, 2026-11-20, D-253):** naya staff role "Security Contact" (CERT-In ka Point of Contact), owner ke paas.
- **Jod (owner, 2026-11-22, D-426, D-427):** roles ki poori list [PRODUCT.md](PRODUCT.md) §3 me; permissions, scope aur appointment ka model [ARCHITECTURE.md](ARCHITECTURE.md) §11 me.

### D-018. Faislon ki process

- **Faisla:** har bada faisla is file ke format me (§0). Is file me purana faisla mitta nahi, "badla" line judti hai. Sawal-jawab ki files (jaise [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md)) me sirf aakhri faisla.
- **Wajah:** owner ne Claude ki salah maani: faisle soch-samajh ke, saboot aur vikalpon ke saath.
- **Chhode vikalp:** faisle bina wajah aur vikalp ke likhna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.

### D-019. Docs ka tareeka

- **Faisla:** docs chhote aur faislon ke record ke saath; har baat sirf ek jagah, baaki jagah link; "bana hai" sirf code ya test ki link se; ek index file ([README.md](README.md)). CI me ek check jo docs me likhe file paths repo me hon ye dekhe.
- **Wajah:** owner ne Claude ki salah maani: bade docs code se alag ho jaate hain aur ek baat kai jagah likhi hoti hai.
- **Chhode vikalp:** bade docs hi update karte rehna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.

### D-020. Guest cart nahi

- **Faisla:** cart aur wishlist ke liye sign-in zaroori.
  - Bina sign-in: products aur product page, search aur filter, reviews padhna, pincode pe delivery check.
  - Sign-in zaroori: cart, wishlist, checkout aur payment, review likhna, orders aur account.
- **Wajah:** owner: storage aur kaam kam karne ke liye.
- **Chhode vikalp:** server pe anonymous cart (Claude ki salah).
- **Kab dobara khulega:** sirf owner khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah nahi maani (guest cart); Salah maani (bina sign-in ki list).

### D-021. Customer sign-in

- **Faisla:** customer app me teen raaste, customer khud chune: password, social (Google, LinkedIn, GitHub), aur email code. Email code se sign-in sirf customer app me; authenticator laga ho to email code ke baad bhi maanga jaye (security review me pakka).
- **Wajah:** owner ne Claude ki salah maani: consumer storefront pe lamba password rukawat hai.
- **Chhode vikalp:** sirf password + social; sirf email code + social.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.

### D-022. Location ka kaam kitna aur kis order me

- **Faisla:**
  - Poore India ka location data import; shak wale pincodes ki jaanch sirf live hone wale district ki.
  - D-015 ke switches aur live; teen sharten code ke niyam (generic checklist engine baad me).
  - Area settings sirf checkout aur delivery promise ki keys (sub-district level samet).
  - Network: 1 warehouse, hub, pincode → hub, delivery promise.
  - **Order:** pehle location, phir products. Expand karna (naya hub, warehouse, district, switch, staff, live, sarkari data) app ya import se, code se nahi.
  - **Staff ki list:** kaunse roles kitne, data me, app ke ek page pe, sab hubs ke liye ek; sirf Master badle, audit ke saath.
  - **Staff kam ho jaye to:** Master ko save se pehle dikhe kitne live hubs pe asar; hub chalta rahe, "Delivery Partner 1/2" jaisa nishaan, Admin aur Super Admin ko in-app + email; faisla Admin ka (staff bhare ya hub OFF); OFF hua hub dobara tabhi live jab list poori. District aur state pe bhi yahi.
- **Wajah:** owner ne Claude ki salah maani: ek warehouse aur kuch hubs ke liye poore engine se pehle utna hi jitna zaroori.
- **Chhode vikalp:** sirf pincode → hub table; location ka bada poora engine pehle; staff kam hote hi turant band; purane hubs pe naya niyam na lagana.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.
- **Jod (owner, 2026-11-22, Q-389):** location master poore India ka ek saath, jaisa tay tha; zaroorat pe state ke hisaab se jodna nahi. DB me sirf states, districts, sub-districts aur pincode → sub-district ki mapping (lagbhag 7,112 sub-districts aur 17,869 pincodes, RISKS §2); villages aur municipal bodies ki LGD files sirf laptop pe mapping nikaalne ke kaam aati hain, DB me kabhi nahi. Wajah: Claude ki salah, owner ne maani: poore India ka data chhota hai, aur waitlist, do states wale pincode aur GST ke niyam poore India pe chalte rehte hain.

### D-023. Package CLI

- **Faisla:** packages ka CLI wahi kaam karega: create, publish, republish, verify, update-deps. Is pe naya kaam tabhi jab packages publish karne ka plan bane. Teen niyam:
  1. Release ke baad ka sandesh `release` branch ka naam bataye.
  2. Packages ke docs me back-merge `release` → `prerelease` likha ho.
  3. Docs me likha ho ki CLI ke tests (`test:scripts`) ke liye local infra chalu chahiye.
- **Wajah:** owner ne Claude ki salah maani: publish ka plan na ho to CLI pe aur nivesh nahi.
- **Chhode vikalp:** CLI hatana; CLI ko aage badhana.
- **Kab dobara khulega:** jab packages publish karne ka plan bane.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.
- **Badla (owner, 2026-11-22, D-445):** publish ka plan ab ban raha hai; CLI ka poora kaam R1 se pehle.

### D-024. Branches

- **Faisla:** `main` branch hategi. Flow: feature branch → `prerelease` (development) → `release` (production); back-merge `release` → `prerelease` waise hi. GitHub default branch `release`.
- **Kram:** pehle saari jagah `main` ka zikr badle (CI, git skills, `CLAUDE.md`), phir default branch, aakhir me delete; sirf implementation me, owner ke kehne pe. Tab tak `CLAUDE.md` ka git flow hi laagu.
- **Jod (D-338, 2026-11-21):** default branch badalne se pehle scheduled workflows (jaise server jagane wala, D-322) nayi default branch pe hon; GitHub ka schedule sirf default branch pe chalta hai.
- **Amal (owner ke kehne pe, 2026-11-22):** `main` ka zikr CI, git skills, `CLAUDE.md` aur docs se hata; GitHub ki default branch `release` (`release` pe pehle se `wake.yml` tha); ruleset `protected-branches` me ab sirf `release`; phir `main` GitHub se delete (aakhri commit `cdcd570`, content `release` jaisa, sirf 3 merge commits zyada). Vercel aur Render production ke liye `release` pe (owner). Nayi branch phir bhi `origin/prerelease` se.
- **Wajah:** owner: `main` branch delete karni hai; ek insaan ke liye teen lambi branches bhaari.
- **Chhode vikalp:** teeno branches rakhna; sirf `main` + feature branches.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-025. Consultation aur Beauty Advisor

- **Faisla:**
  - Skin & Hair Expert aur Beauty Advisor asli staff roles (Support Desk, Support Lead ke neeche).
  - Apna video system nahi: customer ko Google Meet ka dummy link. Link staff daale (sirf `https://meet.google.com/...`); system nakli link nahi banata; demo me DUMMY nishaan. Link email aur in-app se.
  - Flow: request → time tay aur link bheja → consult hua → resolve (cancel aur no-show bhi); har badlav audit me; customer ko haalat dikhe. Dono roles ka ek hi flow.
  - Skin & Hair Expert ke notes health data hain: sirf expert aur zaroori support roles dekhein, pehle customer ki consent (security review me pakka).
  - [COMPLIANCE.md](COMPLIANCE.md) me telemedicine ki ek dummy row.
  - Beauty Advisor ka chat live nahi, message thread: customer sawal bheje, advisor shade aur product links ke saath jawab de.
- **Wajah:** owner: ye ek poora plan hoga; telecommunication ki jhanjhat nahi chahiye.
- **Chhode vikalp:** apna video system; live chat; roles hatana.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (roles, Meet link); Salah maani (flow ke niyam, message thread).
- **Jod (owner, 2026-11-20, D-252):** Skin & Hair Expert ki consultation beauty aur skincare salah hai, medical consultation nahi: nidaan ya dawa nahi; booking, Meet ke email aur notes pe "Ye medical consultation nahi hai"; ilaaj ya dawa ke sawal pe "doctor se milein"; profile pe "doctor" ya "dermatologist" jaise shabd nahi.

### D-026. Project ka lakshya

- **Faisla:** portfolio aur practice project, par aisa bane ki kal asli business ban sake. Design asli jaisa (data model, compliance ke fields, security); registrations aur kanooni details dummy; scope ka paimana "poora order flow chalta dikhe".
- **Wajah:** owner ne vikalp (b) chuna. Owner pehle hi project ko practice hobby project keh chuke the; (b) usme ye jodta hai ki design asli business jaisa rahe, taaki aage jaana pade to code dobara na likhna pade.
- **Chhode vikalp:** sirf seekhna aur portfolio; asli business launch.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah maani.
- **Asar (Claude):** D-012 (asli users maan ke code) isi ke saath chalta hai. Asli business pe jaana = operations, kanooni registration aur paid plans ka kaam, code rewrite nahi. Iske liye dummy kanooni details (GSTIN, licence numbers, contacts) data ya config me rahen, code me nahi.
- **Jod (owner, 2026-11-19, D-241):** dummy sirf registrations, licence numbers aur bahar ki (dummy) companies ki jaankari; jis kaam ka role apna hai (jaise Grievance Officer, nodal person, customer care), uski jaankari dummy nahi, role wale staff account se.

### D-027. Stock transport (warehouse aur hub ke beech)

- **Faisla:** warehouse aur hub ke beech maal (dono taraf, returns samet) **kiraye ke transporter** se. Driver ka system me account ya role nahi. Har trip ka record: transporter, gaadi number, driver ka naam aur phone (sirf contact ke liye), seal number, manifest (kaunse bags aur parcels), warehouse pe dispatch scan aur hub pe receive scan (kis staff ne kiya). Transporter ka bill finance me kharche ki entry, trip records se mila ke. Brands apna maal bhejne aur wapas le jaane ke liye apna transport ya courier le sakte hain.
- **Wajah:** owner ne do vikalp diye (apna local staff jiska system me record nahi, ya kiraye ka), saath me kaha ki kharche ka bill banega, aur chunna Claude pe chhoda. Claude ne kiraye ka chuna: (1) bina record ke maal gum ya toot jaaye to zimmedari kisi pe nahi banti, jo D-012 ke khilaaf hai; (2) bill kiraye wale ke saath seedha baithta hai, apne staff ka kharcha salary hota hai; (3) naya role ya app nahi chahiye.
- **Chhode vikalp:** apna local staff, bina record ke.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17 (chunna Claude pe chhoda). **Nishaan:** Salah maani.
- **Aage (Claude):** e-way bill ki zaroorat aur seema jaanchi nahi (compliance ki charcha me).

### D-028. ₹0 aur domain nahi

- **Faisla:** kharcha ₹0, domain nahi.
  - Soye server pe pehle customer ka ~1 minute intezaar chalega.
  - Server GitHub Actions, cron-job aur UptimeRobot se din me baar-baar jagaya jayega, aur apps khule hon tab har kuch minute me.
  - Din ke 300 emails kaafi.
  - Free tier ki seemaon ki handling banti rahegi.
  - Production-grade = code ki quality + chalne ki quality, ₹0 me jitni ho sake (D-012).
- **Wajah:** owner: hobby project hai, to din ke 300 emails kaafi hain; domain nahi chahiye.
- **Chhode vikalp:** kam se kam ek domain (Claude ki salah); mahine ka budget.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Salah nahi maani.
- **Jokhim (owner ne maana):** domain ke bina emails spam me ja sakte hain, aur har OTP email se hi jaata hai.

### D-029. Product category

- **Faisla:** sirf beauty aur personal care. Koi aur category nahi aayegi.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** doosri categories.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-030. Business model

- **Faisla:** Beautinique apne brand ke products bechega, aur doosre beauty brands seller ban ke bechenge. Sab kuch ek hi storefront pe. Har product ka ek seller, aur customer invoice us seller ke GSTIN se.
- **Jod (owner, 2026-11-19, D-243):** "Beautinique" storefront aur platform ka naam hai, product brand nahi. Apne products ka brand "Unibelle" hai, jo seller company "Unibelle Cosmetics Pvt Ltd" (D-031) bechti hai.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** sirf apna maal (1P inventory); sirf doosre brands (pure marketplace).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-031. Apna brand

- **Faisla:** apna brand ek **alag (dummy) company ke naam se** seller banega. Wo seller app me ek "house brand" seller account se chalega, jise Own-Brand Manager sambhalega. Iske products bhi baaki brands ki tarah hi check honge. Koi shortcut nahi, Master ke liye bhi nahi.
- **Jod (owner, 2026-11-19, D-233, D-241):** brand aur dummy company ka naam platform ke naam se alag (D-233). Company dummy hai, par use chalane wale apne roles (jaise Own-Brand Manager) asli staff roles hain (D-241).
- **Badla (owner, 2026-11-19, D-243):** seller company "Unibelle Cosmetics Pvt Ltd", brand "Unibelle"; platform company "Beautinique Pvt Ltd".
- **Wajah:** owner ne alag company chuni (2026-11-17). Claude ki daleel: platform company khud seller ho to har jagah special case banta (khud pe TCS nahi, settlement ki jagah andar ka transfer, apne brand ko aage dikhane ke sawal); alag company ke saath apna brand bhi baaki sellers jaisa ek hi raasta.
- **Chhode vikalp:** platform company khud apne brand ki seller.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (house brand account, koi shortcut nahi); Salah maani (alag company).

### D-032. Kaun bech sakta hai

- **Faisla:** sirf brand owners aur authorised distributors. Clinic, salon, spa, freelancer, home-based aur individual bech nahi sakte; wo Beauty Pro Buyer ban ke kharid sakte hain.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** koi bhi seller ban sake.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-033. Delivery partners

- **Faisla:** delivery partners gig partners honge (payroll employee nahi), aur apni gaadi chalayenge.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** payroll employees; company ki gaadiyan.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-034. Payments

- **Faisla:** prepaid online (Razorpay), ya delivery ke waqt UPI QR. Cash bilkul nahi.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** cash on delivery.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-035. Launch coverage

- **Faisla:** launch phases me:
  1. Pune district, Maharashtra.
  2. Maharashtra ke baaki districts, ek-ek karke.
  3. Phir baaki states isi tarah: pehle sabse bada district, phir baaki.
  - Poore India ke customers products dekh sakte hain, par order sirf served pincodes se hoga.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** pehle din poora India.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-036. Sellers ki location

- **Faisla:** poore India ke brands jud sakte hain, kyunki unka stock hamare warehouse me aata hai. Shart: jis state ke warehouse me unka stock rahega, us state ka GST registration unke paas hona chahiye; Pune launch ke liye Maharashtra GSTIN. Jinke paas nahi, wo registration lenge, aur seller onboarding me iski step-by-step guide aur checklist milegi.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** sirf usi state ke sellers jahan warehouse hai.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.
- **Asar (Claude):** naya state khulne pe (D-015) us state ke warehouse me sirf unhi brands ka maal jaa sakta hai jinke paas us state ka GSTIN ho; yaani ek product kisi state me mile aur kisi me nahi. Ye data aur jaanch ka niyam hai; registrations dummy.

### D-037. Expansion sirf configuration se

- **Faisla:** naya district ya state jodna ekdum simple: sirf admin setting aur operations ka kaam (warehouse ya hub, delivery partners, GST registration). Na code change, na deploy.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** har naye area ke liye code ya deploy.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-038. Customers ki umar

- **Faisla:** launch pe sirf 18+ customers. Sign-up pe age declaration lenge.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** umar ki koi shart nahi.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.
- **Jod (owner, 2026-11-20, D-255):** 18+ ki ghoshna ka tick consent record me; bachcha pata chale to account band aur data erase.

### D-039. Reviews

- **Faisla:** ratings aur reviews pehli release (R1, D-008) me honge.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** reviews baad ki release me.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-040. Foreign investment

- **Faisla:** foreign investment ka koi plan nahi.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** foreign investment lena.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-041. Market aur tax

- **Faisla:** sirf India, prices INR me. Har order ka GST-compliant invoice.
- **Jod (owner, 2026-11-19, D-239):** invoice pack ya dispatch ke scan pe; pack se pehle cancel pe invoice nahi; baad me credit note.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** India ke bahar bechna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-042. Platform type

- **Faisla:** fully responsive web apps (mobile, tablet, desktop). Delivery app mobile-first PWA: phone pe install ho sake aur kamzor network me bhi chale. Baaki saare apps bhi phone pe app ki tarah install ho sakein (home screen icon, browser bar ke bina); offline sirf Delivery. Native mobile apps scope me nahi.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** native mobile apps.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-043. Drug items

- **Faisla:** drug-classified items kabhi nahi bechenge (jaise minoxidil, medicated creams). Isliye drug licence ya pharmacist ki zaroorat nahi.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** drug licence ke saath aise items bechna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.
- **Jod (owner, 2026-11-18, D-128):** listing pe licence ka type zaroori; drug aur AYUSH drug type wale product list nahi hote, aur ingredients ki blocklist se rok.

### D-044. Head of Operations

- **Faisla:** Support, Logistics aur Seller Ops ke upar ek Head of Operations hoga (Master app me).
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** teeno seedhe Master ko report karein.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-045. Plastic EPR

- **Faisla:** maan ke chalenge ki Beautinique micro ya small enterprise nahi hai, isliye plastic EPR laagu (dummy registration).
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** micro ya small enterprise maan ke EPR chhodna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.
- **Jod (owner, 2026-11-20, D-256):** seller onboarding pe seller ka plastic EPR number, ya micro/small enterprise hone ki ghoshna; packaging ka master (shreni I se IV, wazan) aur har dispatch ka record; saal ka return (dummy).

### D-046. Notify-me waitlist

- **Faisla:** jis pincode pe delivery nahi, wahan ka customer notify-me waitlist me jud sakta hai. Waitlist se agla district ya state kholne ka suggestion milta hai, par kholne ka koi fixed order nahi: D-015 ke haq wala level use kabhi bhi khol sakta hai (Master kisi bhi district ya state ko seedha bhi). Kholne ki sharten D-015 wali hi.
- **Wajah:** owner ne rakha (2026-11-17).
- **Chhode vikalp:** waitlist nahi.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-047. Master ke doosre roles

- **Faisla:** Master ke doosre launch roles (Trust & Safety Lead, Marketing Head) ek alag staff account pe, usi insaan ke liye.
- **Wajah:** Master ke paas kisi kaam ka faisla lene ka haq nahi (seller, listing, appeal, ban appeal, risk rules), wo sirf doosra signature deta hai. Trust & Safety Lead ban appeals tay karta aur risk rules approve karta hai, isliye ye kaam alag account pe. Audit me owner aur operator alag dikhte hain.
- **Chhode vikalp:** Master ke account pe hi ye roles.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-048. Hosting (₹0)

- **Faisla:** kharcha ₹0 (D-028):
  - Backend: Render ki free web service.
  - Apps: Vercel Hobby.
  - MongoDB: Atlas M0, har MongoDB service ka apna cluster (D-011).
  - Redis: Render Key Value free (D-051).
  - Finance ka PostgreSQL (D-001): Neon ka free plan (D-057, 2026-11-18).
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** paid plans.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-049. Render pe bundle mode

- **Faisla:** Render pe bundle mode: saari backend services ek free web service me chalti hain. Laptop pe Docker split mode (har service alag).
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** har service ki alag web service (₹0 me nahi hota).
- **Kab dobara khulega:** owner khud khole, ya ek 512 MB process saari services na sambhal sake (D-011).
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-050. Database aur collections

- **Faisla:** har service ka apna database aur apna DB user (D-011). Ek service ke andar kai modules hon to unki collections module ke prefix ke saath.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** saari services ka ek database.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-051. Redis

- **Faisla:** development me local Redis (Docker Valkey, Render jaisi limits ke saath). Production me Render Key Value (Redis-compatible; free: 25 MB, 50 connections, disk pe save nahi). Sab `REDIS_URL` setting se. Production Redis sirf internal URL se (bahar se band); laptop, tests aur CI kabhi production Redis se nahi judte.
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** paid Redis.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-052. Apps se backend tak

- **Faisla:** har Vercel app `/api/*` ko Render pe chal rahe gateway pe rewrite karti hai, taaki app aur API ek hi origin pe dikhein (domain nahi, D-028).
- **Wajah:** owner ka faisla, 2026-11-17 ko dobara dekh ke waise hi rakha.
- **Chhode vikalp:** browser seedha backend ko bulaye (alag origin).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-053. Performance targets

- **Faisla:** performance targets sirf tab laagu jab server jaaga ho.
- **Wajah:** free tier me CPU aur RAM kam hai, aur soya server pehli request pe der se uthta hai (D-028).
- **Chhode vikalp:** har haal me targets.
- **Kab dobara khulega:** jab paid hosting aaye, ya owner khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner.

### D-054. Roles ka timing

- **Faisla:** design me saare roles. Poore launch tak saare roles system me honge; koi role "baad me" ke liye nahi chhoda. Banate waqt har role apne module ke saath chalu hota hai, usi badlav me uski permissions (D-017). Shuru me ek insaan kai roles sambhal sakta hai (har role ka alag account, D-017).
- **Wajah:** owner ne 2026-11-17 ko pakka kiya ki "saare roles launch tak" aur "har role apne module ke saath" dono ek saath sahi hain.
- **Chhode vikalp:** saare roles abhi, module ke bina, system me; kuch roles launch ke baad.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-17. **Nishaan:** Owner (saare roles launch tak); Salah maani (dono ka mel).

### D-055. R1 ka scope

- **Faisla:** R1 = pehla poora order: area khulna → seller → product → maal warehouse me → order → payment → delivery → return aur refund → review → seller ka hisaab. Andar aur bahar ki poori list [PROJECT_PLAN.md](PROJECT_PLAN.md) §1 me (ek hi jagah). Saar: 2 sellers (apna brand aur ek dummy brand), 1 warehouse + 1 hub, Razorpay test mode aur UPI QR, simple return, verified review, finance me seller ka hisaab aur haath se payout. Promotions, loyalty, try-on, support desk aur baaki R2 aur aage.
- **Wajah:** owner ne R1 ka scope Claude pe chhoda. Claude ki daleel: R1 me marketplace ka har zaroori hissa ek baar shuru se aakhir tak chalna chahiye, khaas kar do sellers se ek order ke do invoice aur seller ka hisaab; warna business model (D-030, D-031) parkha hi nahi jaata. Baaki features bina iske bhi baad me jud sakte hain.
- **Chhode vikalp:** sirf apna brand (ek seller); seller ka hisaab R2 me; promotions R1 me.
- **Kab dobara khulega:** domain charcha (agent 2) ke baad (Claude), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-17 (chunna Claude pe chhoda; owner ne list dekh ke pakki ki). **Nishaan:** Salah maani.
- **Jod (owner, 2026-11-18, D-099, D-105):** R1 me do cheezein judin: ingredients ki structured list, free-from filters aur allergen ki chetavni (D-099); aur Support Desk app ka patla hissa, Support Agent role ke saath (D-105). [PROJECT_PLAN.md](PROJECT_PLAN.md) §1 me bhi.
- **Jod (owner, 2026-11-19, D-137, D-147, D-155):** R1 me teen chhote jod: skin type, concern aur active % ke catalog fields (D-137); customer ki appeal ke liye Support Lead role (D-147); review me photo (D-155). D-133 se D-159 ke baaki R1 wale niyam R1 ke apne hisson me. [PROJECT_PLAN.md](PROJECT_PLAN.md) §1 me bhi.
- **Jod (owner, 2026-11-19, D-222 se D-225):** kanooni jaanch se R1 me chaar jod: "der se pahuncha" return (D-222), har discount ke saath pichhle 30 din ka sabse kam daam (D-223), test wale claims ka saboot (D-224), aur invoices ka tax archive (D-225).
- **Jod (owner, 2026-11-20, D-250, D-253):** R1 me kanooni rok ki class aur apne store me kam se kam 180 din ke request logs aur security events (D-250), aur Security Contact role (D-253).

### D-056. Render pe sirf ek web service

- **Faisla:** Render pe sirf do cheezein: ek free web service, jisme saara backend bundle mode me chalta hai (D-049), aur ek free Key Value (D-051). Koi doosri web service nahi, preview ya test ke liye bhi nahi.
- **Wajah:** owner (2026-11-18): koi doosri service nahi aayegi. Isse 750 free ghante sirf ek service me jaate hain, aur wo 24 ghante jaagi rahe to bhi mahine me fit (R-008).
- **Chhode vikalp:** har service ya preview ki alag free web service.
- **Kab dobara khulega:** owner khud khole, ya paid hosting aaye.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Owner.

### D-057. Finance ka PostgreSQL: Neon

- **Faisla:** finance service ka PostgreSQL (D-001) Neon ke free plan pe, ek Neon project me.
- **Wajah:** Neon ka free plan expire nahi hota, aur kaam na ho to bhi project na pause hota na delete; soya compute agli query pe khud jaagta hai. Owner (2026-11-18): use kam hoga (project banate waqt, aur baad me kabhi-kabhi interviews me dikhane ke liye), isliye mahine ke 100 CU-ghante kaafi.
- **Chhode vikalp:** Render ka free PostgreSQL (30 din me expire); Supabase (7 din bina kaam ke pause, haath se kholna); Aiven (idle pe band); finance bhi MongoDB pe.
- **Kab dobara khulega:** Neon ke free niyam badlein, use badhe, ya owner khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** code asli users maan ke banega (D-012), isliye design me finance database se sirf kaam aane pe baat ho; server jagane ke ping aur health check finance database tak na pahunchein; compute ka size 0.25 CU pe roka jaye. Ye niyam finance ki technical charcha me pakke honge. Neon ka Singapore region (`aws-ap-southeast-1`) hai (jaancha 2026-11-18); project usi me banana, kyunki region baad me nahi badalta, aur backend bhi Render ke Singapore region me (R-012).

### D-058. Hosting ka region: Singapore

- **Faisla:** Render ki web service (D-056), finance ka Neon project (D-057) aur MongoDB ke saare Atlas clusters (D-011) AWS Singapore region me banenge.
- **Wajah:** Render me India ka region nahi; Singapore sabse paas hai. Database server ke paas hona chahiye, user ke paas nahi, kyunki database se sirf server baat karta hai; teeno ek region me to har query tez. Render, Neon aur Atlas teeno me Singapore jaancha (RISKS §2.4). Owner ne Singapore chuna (2026-11-18).
- **Chhode vikalp:** Atlas Mumbai me (server se door, har query Singapore se Mumbai aur wapas); Render ka koi aur region.
- **Kab dobara khulega:** Render ya kisi provider me India ka region aaye, ya owner khole. Teeno ka region banne ke baad nahi badalta, isliye badalna = naya banana aur data le jaana.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** apps Vercel pe hain (D-048); customer app ke server-side hisse ka Vercel region (backend ke paas Singapore, ya users ke paas) technical charcha me tay hoga. Jod (2026-11-20): R1 me server-side rendering nahi (D-290), to R1 me region ka sawal nahi.
- **Jod (owner, 2026-11-20, D-256):** card aur UPI ka data sirf gateway ke paas, hamare paas sirf ids, rakam aur status; gateway se likhit pakka ki payment data India me rehta hai; asli business se pehle region dobara dekhne ki yaad COMPLIANCE me. Faisla waisa hi.

### D-059. Pehle diye gaye roles ki jaanch nahi

- **Faisla:** pehle ke system me jo roles diye ja chuke the, unki jaanch nahi hogi.
- **Wajah:** Claude ki salah: naya system naye sire se banega (D-003), isliye pehle diye gaye roles ka uspe koi asar nahi; naye system me har role apne module ke saath chalu hoga (D-017, D-054). Owner ne maani.
- **Chhode vikalp:** roles chalu karne se pehle, pehle ke system me diye gaye roles dekhna.
- **Kab dobara khulega:** pehle ke system se koi data naye system me laana tay ho, ya owner khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.

### D-060. Warehouse me rakhe maal ka maalik

- **Faisla:** brands ka jo maal hamare warehouse me rakha hai (D-014), bikne tak uska maalik wahi brand (seller) hai. Beautinique maal nahi khareedta: hum sirf rakhte, pack karte aur customer tak pahunchate hain, aur iske liye fees lete hain. Apna brand bhi isi tarah, kyunki wo alag company ka seller hai (D-031).
- **Wajah:** Claude ki salah, owner ne maani: customer ka invoice seller ke GSTIN se banta hai (D-030), aur jo maal ka maalik nahi wo uska invoice nahi kaat sakta; warehouse wale state ka GSTIN brand ke paas hone ki shart (D-036) bhi isi pe tiki hai. Har cheez ka ek hi raasta: har batch pe uske seller ka record, har bikri ka invoice usi seller ka.
- **Chhode vikalp:** Beautinique maal khareed le (customer invoice Beautinique ka, D-030 se takrav); dono tarah (kuch brands ka maal hamara, kuch ka unka).
- **Kab dobara khulega:** Beautinique khud maal khareed ke bechna chahe, ya owner khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** stock ke har batch pe uske seller ka record; seller ko apne maal ki ginti dikhe; warehouse me hamare haath se hua nuksaan (toot-foot, chori, galat dispatch) hamari zimmedari; bharpai ka daam D-063 me. Kanooni detail jaanchi nahi (R-004).

### D-061. Selling price kaun tay kare

- **Faisla:** customer ko dikhne wala selling price brand (seller) tay karta hai. Platform ye 4 niyam laagu karta hai:
  1. Daam 0 se zyada, aur pack pe chhape MRP (saare tax samet) se zyada nahi.
  2. Har badlav ka itihaas: kisne, kab, purana daam, naya daam.
  3. Ek baar me bada badlav (jaise 50% se zyada upar ya neeche) pe seller se dobara confirm, taaki ₹1,999 ki jagah ₹199 jaisi galti pakdi jaye.
  4. Platform seller ka daam kabhi nahi badalta; platform ka diya discount (R2, D-055) alag dikhta hai.
- **Jod (owner, 2026-11-19, D-231, D-236):** batch pe revised MRP ho to niyam 1 ki seema usi se (D-231); 10 g ya 10 ml tak ke packs tabhi list jab pack pe MRP chhapa ho (D-236).
- **Wajah:** Claude ki salah, owner ne maani: maal aur invoice dono brand ke (D-060, D-030), isliye daam bhi bechne wale ka; niyam 1 se 3 customer aur seller dono ko galti se bachate hain.
- **Chhode vikalp:** brand poori tarah azaad (sirf MRP ki seema, koi itihaas ya confirm nahi); Beautinique daam tay kare (invoice brand ka par daam hamara).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** bade badlav ka asli number pricing ki charcha (B4) me tay hoga. Alag batches ka MRP D-064 me, aur Beauty Pro buyers ka daam D-065 me. Kanooni detail jaanchi nahi (R-004).

### D-062. Expire hone wala ya na bika maal

- **Faisla:** warehouse me brand ka jo maal expire hone wala hai, expire ho gaya, ya nahi bik raha, uska nuksaan brand ka hai. Platform ye 6 niyam laagu karta hai:
  1. **Receiving pe:** batch ki bachi expiry ek kam se kam seema se kam ho to maal wapas.
  2. **Bikri band:** bachi expiry ek seema se kam hote hi wo batch bikna band, taaki customer ko kam se kam itni expiry mile. Pick me sabse pehle expire hone wala batch pehle jaata hai.
  3. **Khabar:** brand ko bikri band hone se pehle alert, aur band hone pe dobara.
  4. **Brand ka chunaav:** bikri band hone ke baad brand tay din me chune: maal apne kharche pe wapas le jaaye, ya hum nasht karein aur disposal fee lein. Tay din me jawab na aaye to hum nasht karte hain aur fee lagti hai.
  5. **Na bika maal (expire nahi):** brand kabhi bhi apne kharche pe wapas maang sakta hai.
  6. **Record:** har wapsi aur har disposal ka record (batch, ginti, tareekh, kisne kiya); disposal kanoon ke hisaab se (dummy, D-026).
- **Jod (owner, 2026-11-19, D-232):** seemaayein batch ke expiry ke roop ("Use before" ya "Expiry") se bane aakhri din se.
- **Wajah:** Claude ki salah, owner ne maani: maal brand ka (D-060), isliye nuksaan bhi; niyam warehouse ko saaf aur customer ko surakshit rakhte hain. Brand chahe to bikri band hone se pehle khud daam ghata sakta hai (D-061 ke niyam ke andar).
- **Chhode vikalp:** brand khud sambhale, platform ke koi niyam nahi (sirf report); nuksaan baant lena (platform kuch hissa uthaye ya khareed le).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** teeno numbers (receiving ki seema, bikri band ki seema, brand ke jawab ke din; misaal 6 mahine, 3 mahine, 15 din) B3 ki charcha me tay honge, category ke hisaab se alag ho sakte hain. Disposal fee aur wapsi ka kharcha seller ke hisaab (B6) me. Storage fee D-066 me, product page pe expiry D-067 me, aur teeno numbers D-082 me. Kanooni detail jaanchi nahi (R-004): label pe expiry ke niyam aur cosmetics nasht karne ke niyam.
- **Jod (owner, 2026-11-20, D-256):** nasht sirf authorised handler se; certificate of destruction batch ke record me; jalne wala maal alag.

### D-063. Hamare haath se hue nuksaan ki bharpai

- **Faisla:** brand ka maal hamari zimmedari me toot jaaye, kho jaaye ya chori ho, to brand ko utni bharpai milti hai jitna use bikne pe milta. Zimmedari receiving pe maal accept hone se customer ko delivery (ya brand ko wapsi) tak: warehouse, warehouse aur hub ke beech ka safar, hub aur delivery partner. Receiving se pehle ka nuksaan aur expiry ka nuksaan (D-062) brand ka. Niyam:
  1. **Daam:** nuksaan ke din ka selling price aur pichhle 30 din ka sabse kam selling price (D-061 ke itihaas se), dono me jo kam ho; usme se hamara commission aur fees ghata ke.
  2. **Record:** har nuksaan ka record: kab, kahan (warehouse, safar, hub, delivery), kisne pakda, batch, ginti; seller ko apne panel me dikhe.
  3. **Bharpai:** seller ke hisaab me credit, record banne ke baad agle payout me. Toota maal nasht, D-062 ke record ke saath.
  4. **Baad me mil gaya:** gum hua maal baad me mile aur bikne layak ho, to bharpai wapas kat-ti hai aur maal phir stock me.
  5. **Seller ka daawa:** seller ki ginti hamari ginti se na mile to wo support se daawa kar sakta hai (B11).
- **Wajah:** Claude ki salah, owner ne maani: brand ki haalat waisi hi jaisi bikne pe hoti; zaroori data pehle se hai (D-061); 30 din ke sabse kam daam se nuksaan se theek pehle daam badha ke zyada bharpai lena kaam nahi karta.
- **Chhode vikalp:** MRP pe (brand ko bikne se bhi zyada, hamara nuksaan bada); brand ka bataya cost (jaanchna mushkil, har batch pe ek aur field).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** 30 din ki khidki aur payout ka cycle settlement ki charcha (B6) me pakke honge. Transporter ya delivery partner se vasooli D-068 me, aur payout ka cycle D-081 me. Kanooni detail jaanchi nahi (R-004): bharpai pe GST, aur kho gaye maal ka brand ke tax me hisaab.
- **Jod (owner, 2026-11-18, D-112):** return pickup ke scan se warehouse ki receiving tak bhi maal hamari zimmedari hai.
- **Jod (owner, 2026-11-18, D-125):** niyam 1 ka "selling price" sirf normal daam ka itihaas hai; Pro daam (D-065) ginti me nahi.
- **Jod (D-276, 2026-11-20):** niyam 1 ka "bikne wala daam" GST ke bina wali value hai, commission aur fees ghata ke; bharpai seller ke statement me ek net line, uspe fees ka alag invoice nahi.

### D-064. Alag batches ka alag MRP

- **Faisla:** ek product ke alag batches ke pack pe alag MRP ho, to site pe usi batch ka MRP dikhta hai jo agla bhejna hai (D-062 ka kram: sabse pehle expire hone wala pehle), aur order usi batch se reserve hota hai. Niyam:
  1. Seller ka ek hi daam (D-061), jo kisi bhi bikne layak batch ke MRP se zyada nahi ho sakta.
  2. Naya batch aaye aur uska MRP seller ke daam se kam ho, to wo batch tab tak nahi bikta jab tak seller daam na ghataye; seller ko alert. Platform daam khud nahi badalta (D-061 niyam 4).
  3. Customer ne jo MRP dekha, wahi batch jaata hai.
  4. Ek line ki quantity do batches me bate aur MRP alag ho, to checkout pe line do hisson me dikhti hai, har hissa apne MRP ke saath (daam wahi).
  5. Invoice me har line ka batch aur MRP.
- **Jod (owner, 2026-11-19, D-231, D-234):** batch ka revised MRP (D-231); chhote pack ya soap pe batch na ho to platform ka batch id (D-234).
- **Wajah:** Claude ki salah, owner ne maani: site pe dikha MRP aur customer ke haath me aaya pack hamesha same, jo online pe pack ki jaankari dikhane ke kanoon ki maang hai; batch ka record (D-062) pehle se ban raha hai, to reservation ko batch tak le jaana chhota kaam hai.
- **Chhode vikalp:** ek MRP, saare batches me sabse kam wala (site aur pack ka MRP kabhi alag); har MRP ki alag listing (customer ke liye confusing, search aur reviews do jagah).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** stock aur reservation batch ke level pe; batch badalte hi site ka MRP badalta hai; cart aur checkout me line ka batch-wise hissa (B5). Kanooni detail jaanchi nahi (R-004): online pe pack ki jaankari dikhane ke niyam.
- **Jod (owner, 2026-11-18, D-124):** "agla bhejne wala batch" = bikne layak batches me sabse pehle expire hone wala; niyam 2 me ruka batch ginti me nahi.

### D-065. Beauty Pro buyers ka daam

- **Faisla:** seller chahe to kisi product pe ek alag Pro daam rakh sakta hai, jo sirf jaanche hue (verified) Beauty Pro buyers (D-032) ko dikhta hai. Niyam:
  1. Pro daam normal daam se zyada nahi, aur D-061 ke saare niyam (MRP ki seema, itihaas, bade badlav pe confirm) is pe bhi.
  2. D-064 ka batch wala MRP niyam is pe bhi.
  3. Seller Pro daam na rakhe to Pro buyer ko normal daam.
  4. Pro buyer ko uske GSTIN wala invoice, taaki wo tax credit le sake.
- **Wajah:** Claude ki salah, owner ne maani: daam bechne wale ka hi rehta hai (D-061), platform pe koi kharcha nahi, aur seller apne trade price ke hisaab se khud tay karta hai.
- **Chhode vikalp:** sabke liye ek daam (farak sirf GSTIN wala invoice); platform ka tay % Pro discount (platform ka kharcha, har brand pe ek jaisa).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** Beauty Pro ke kaam R2 se (D-055), par catalog aur cart ka design pehle din se do daam sambhale: product page aur cart me daam kharidaar ke hisaab se. Kam daam pe khareed ke aage bechne ka khatra: Pro buyer ki jaanch D-069 me, aur quantity ki seema D-070 me. Kanooni detail jaanchi nahi (R-004): kharidaar ke hisaab se alag daam ke niyam.

### D-066. Na bike maal pe storage fee

- **Faisla:** brand ka jo maal (expire nahi hua) warehouse me pada hai, uska har batch receiving ke baad tay din tak muft rehta hai (misaal 90 din). Uske baad har mahine storage fee lagti hai, jo jitna purana maal utni zyada ho sakti hai. Niyam:
  1. Fee shuru hone se pehle brand ko alert, taaki wo chahe to maal wapas le jaaye (D-062 niyam 5).
  2. D-062 me expiry ki wajah se bikri band hue batch pe ye fee nahi; us pe D-062 ke niyam.
  3. Fee seller ke hisaab me kat-ti hai (B6), har batch ke hisaab ke saath.
  4. Muft din aur fee ki rakam settlement ki charcha (B6) me tay.
- **Wajah:** Claude ki salah, owner ne maani: theek se bikne wale maal pe koi kharcha nahi, aur dead stock pe wajah banti hai ki brand utna hi bheje jitna bikta hai.
- **Chhode vikalp:** koi storage fee nahi (warehouse dead stock se bhar sakta hai, kharcha hamara); pehle din se har maal pe har mahine fee (chhote brands ke liye bhaari).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** har batch ki umar (receiving ki tareekh se) ka hisaab aur mahine ki fee ka calculation. Bachi fee (udhaar) D-071 me.

### D-067. Product page pe expiry

- **Faisla:** customer ko kharidne se pehle us batch ki expiry (mahina aur saal, jaise pack pe hota hai) dikhti hai jo use bheja jayega: product page, cart aur checkout pe. Niyam:
  1. D-064 ki tarah: agla batch badle to dikhi expiry bhi badalti hai.
  2. Ek line do batches me bate to har hissa apni expiry ke saath (D-064 niyam 4 jaisa).
  3. Order ki detail aur invoice me har line ka batch aur expiry.
- **Wajah:** Claude ki salah, owner ne maani: customer ko wahi dikhe jo use milega; D-064 ke saath data wahi, sirf ek aur field.
- **Chhode vikalp:** exact expiry nahi, sirf "kam se kam X mahine" ka vaada (D-062 ki seema); dono (product page pe vaada, cart aur order me exact).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** jis batch ki expiry kareeb ho (bikri band ki seema ke upar par kam), use customer chhod sakte hain; wo dheere bikega aur brand ke liye D-062 ki wapsi ya disposal badh sakti hai. Brand chahe to aise batch pe daam ghata sakta hai (D-061). Kanooni detail jaanchi nahi (R-004): online pe expiry dikhane ke niyam.

### D-068. Transporter ya delivery partner se nuksaan ki vasooli

- **Faisla:** jo nuksaan transporter (D-027) ya delivery partner (D-033) ke paas hua, aur jiski bharpai hum brand ko dete hain (D-063), uski vasooli sirf saboot ke saath hoti hai. Niyam:
  1. **Transporter:** seal toota ho, ya hub pe manifest se kam maal mile, to nuksaan transporter ke bill se kat-ta hai (contract ka niyam).
  2. **Delivery partner:** kaat sirf jaanch ke baad, jab saboot ho ki galti unki hai (jaise parcel unhe scan karke diya gaya, aur na delivery ka saboot, na wapsi). Ek baar me aur mahine me kaat ki seema. Partner ko apna paksh rakhne ka mauka, aur faisla staff ka, apne aap nahi.
  3. Baar-baar aisa ho to kaat badhane ki jagah partner ka account rokna (staff ke faisle se).
  4. Har maamle ka record: kya hua, saboot, faisla, kisne kiya.
- **Wajah:** Claude ki salah, owner ne maani: transporter ek business hai aur saboot pehle se hai (D-027 ka trip record); delivery partner gig partner hain, isliye sakhti sirf saboot pe, seema ke andar, aur unki baat sun ke.
- **Chhode vikalp:** koi vasooli nahi (nuksaan aur dhokha dono hamare sir); hamesha poori vasooli (galat kaat ka khatra, partners chhod sakte hain).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** kaat ki seema (ek baar aur mahine me) D-103 me, aur partner ki kamaai D-104 me; jaanch ka tareeka logistics (B1) ki charcha me. Transporter ke contract me ye niyam. "Parcel nahi mila" ka jhagda D-072 me. Kanooni detail jaanchi nahi (R-004): gig partners ki kamaai se kaat ke niyam.

### D-069. Beauty Pro buyer ki jaanch

- **Faisla:** koi customer Beauty Pro (D-032; jise Pro daam dikhta hai, D-065) tab banta hai jab wo ek saboot de aur staff use jaanch ke manzoor kare. Niyam:
  1. **Saboot (koi ek):** GSTIN, ya business ka registration (jaise Udyam, dukaan ka licence), ya freelancer ke liye beauty course ka certificate. Sab dummy (D-026).
  2. **GSTIN alag:** GSTIN ho to GSTIN wala invoice (D-065 niyam 4); na ho to Pro daam milta hai par normal invoice.
  3. **Muddat:** Pro darja ek tay muddat (misaal 1 saal) ke liye; phir dobara saboot.
  4. **Staff hata sake:** galat istemaal (jaise bahut zyada maal le ke aage bechna) pe staff Pro darja hata sakta hai, wajah ke record ke saath.
  5. **Dastavez private:** saboot sirf jaanch karne wale staff ko dikhta hai, kisi public link se nahi.
- **Wajah:** Claude ki salah, owner ne maani: D-032 ke saare professional (GSTIN ke bina wale freelancer aur home-based bhi) aa sakte hain, aur jaanch staff ke haath me rehti hai, to Pro daam ka galat istemaal kam hota hai.
- **Chhode vikalp:** sirf GSTIN (freelancer aur home-based bahar; kisi bhi business ka GSTIN chal jaata); koi jaanch nahi (Pro daam sabke liye khul jaata, D-065 ka matlab khatam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** jaanch kaunsa staff role karega, wo roles ki list (D-017) me; muddat ka asli number Beauty Pro ki charcha me. Dastavez kaise rakhein aur kaun dekhe, ye Security Architect ke saath (B14). Beauty Pro ke kaam R2 se (D-055). Kanooni detail jaanchi nahi (R-004): dastavez rakhne aur personal data ke niyam.

### D-070. Pro daam ki quantity seema

- **Faisla:** seller chahe to kisi product pe Pro daam (D-065) ki seema rakh sakta hai: ek order me, aur mahine me, har Pro buyer ke liye. Niyam:
  1. Seema seller ki marzi: na rakhe to koi seema nahi.
  2. Seema se upar ki quantity normal daam pe milti hai (rokte nahi). Cart me line do hisson me dikhti hai: Pro daam wala hissa aur normal daam wala (D-064 ke batch wale hisson jaisa).
  3. Staff ko report: har Pro buyer ka mahine ka total, product ke hisaab se, taaki D-069 niyam 4 ke liye saboot rahe.
- **Wajah:** Claude ki salah, owner ne maani: seller apne product aur trade ki zaroorat jaanta hai, aur seema se upar rok ki jagah normal daam se kharidaar ka kaam bhi nahi rukta.
- **Chhode vikalp:** koi seema nahi (aage bechna tab pakda jaata jab nuksaan ho chuka); platform ki ek seema saare products pe (kahin bahut kam, kahin bahut zyada).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** cart me ek line ke hisse do wajah se ban sakte hain (batch, D-064, aur Pro ya normal daam); dono saath sambhalne ka design cart ki charcha (B5) me. Beauty Pro ke kaam R2 se (D-055).

### D-071. Seller pe bachi fee (udhaar)

- **Faisla:** kisi seller ki fees (commission, storage fee D-066, disposal fee D-062, wapsi ka kharcha) uski bikri se zyada hon, to bachi fee seller pe udhaar ki tarah aage chalti hai. Niyam:
  1. Udhaar agle payout se pehle kat-ta hai.
  2. Udhaar tay rakam ya tay din (misaal ₹5,000 ya 60 din) se zyada ho to seller ko alert, aur payment link se chukane ka mauka (test mode, D-026).
  3. Phir bhi na chukaye to notice ke baad naya maal bhejna band aur seller ki listings ruk jaati hain.
  4. Lambe samay tak na chukaye to account band, aur maal brand ke kharche pe wapas (D-062 jaisa); wapsi ka kharcha bhi udhaar me.
  5. Har kadam ka record aur seller ko notice.
- **Wajah:** Claude ki salah, owner ne maani: chhote brand pe pehle din se bojh nahi (deposit nahi), aur udhaar ek seema se aage nahi badhta.
- **Chhode vikalp:** udhaar bas aage chale, aur kuch nahi (udhaar badhta reh sakta); security deposit (judne me rukawat, deposit ka paisa sambhalna).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** rakam, din aur "lambe samay" ke number D-103 me. Seller ke hisaab me minus balance ka design finance me. Kanooni detail jaanchi nahi (R-004): seller pe udhaar ki vasooli ke niyam.

### D-072. "Parcel nahi mila" par "delivered"

- **Faisla:** delivery ke waqt saboot banta hai, aur customer ke "parcel nahi mila" ke daawe ka faisla usi saboot se hota hai. Niyam:
  1. **Delivery code:** har order ka ek code customer ke app aur email me. Delivery pe partner wo code Delivery app me daalta hai; sahi code = delivery pakki.
  2. **Code na mile** (customer ghar pe nahi, koi aur le raha): parcel ki photo aur delivery ke waqt partner ki location ka record.
  3. **Daawa:** customer tay samay me (misaal 48 ghante) daawa kare. Code se delivered: daawa nahi maana jaata. Sirf photo aur location: staff jaanch karta hai. Koi saboot nahi: customer ko refund ya dobara maal, aur D-068 ke hisaab se partner ki jaanch.
  4. **Record:** baar-baar daawa karne wale customer aur baar-baar aise maamle wale partner, dono ka record aur staff ko report.
- **Wajah:** Claude ki salah, owner ne maani: saboot delivery ke waqt hi ban jaata hai, to jhagde me faisla andaaze se nahi, saboot se hota hai, aur D-068 ki vasooli bhi saboot pe tik paati hai.
- **Chhode vikalp:** partner ka "delivered" hi sach (faisla andaaze pe); customer hamesha sahi (daawa aate hi refund; jhooth bol ke refund aasaan).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** Delivery app me code daalne, photo aur location ka kadam (R1 ka delivery saboot, [PROJECT_PLAN.md](PROJECT_PLAN.md) §1). Photo aur location personal data hain: kitne din rakhein aur kaun dekhe, Security Architect ke saath (B14). Daawe ka samay D-148 me. Kanooni detail jaanchi nahi (R-004): photo aur location jaise personal data rakhne ke niyam. Jod (2026-11-20, D-301): "network nahi" is faisle ka "code na mile" wala raasta nahi; code wali delivery sirf online.
- **Jod (owner, 2026-11-18, D-077):** order alag parcels me jaaye to delivery code har parcel ka apna hota hai; tab niyam 1 ka "order ka code" parcel ka code hai.
- **Jod (owner, 2026-11-18, D-126):** niyam 1 ka email order confirmation ka email hi hai; delivery code usi me jaata hai.
- **Jod (owner, 2026-11-19, D-148):** niyam 3 ka samay: code se delivered pe 48 ghante, sirf photo aur location wali delivery pe misaal 7 din, dono "delivered" scan se.
- **Jod (owner, 2026-11-20, D-254):** partner ki location sirf "delivered" aur "fail" ke pal pe, lagatar tracking nahi; partner ke liye Delivery app me data notice aur consent.
- **Jod (owner, 2026-11-21, D-370):** niyam 2 me location na mile to D-351 ka apvaad; niyam 3 ka "refund ya dobara maal" R1 me sirf refund (D-122).

### D-073. Pehle ka kaam kab aur kaise hatega

- **Faisla:** pehle ka kaam (purana code aur purane docs, D-003) do kadam me hatega:
  1. Hatane se pehle ek git tag, taaki pura purana kaam ek command se mil sake.
  2. Purane docs: discovery khatam hone pe (Agent 2 aur Security Architect ke baad, planning stage shuru hone se pehle).
  3. Purana code: naya root setup (`package.json`, lint, CI) banne ke saath, implementation stage ka pehla kaam.
  4. Dono baar hatana owner ki haan se (destructive kaam), aur naye docs me iska koi zikr nahi (D-003).
- **Wajah:** Claude ki salah, owner ne maani: har hissa tab hatta hai jab uski zaroorat khatam hoti hai. Purane docs discovery tak agents ke kaam aate hain, aur purana code naye root setup tak hi rukawat hai; tag se kuch khota nahi.
- **Chhode vikalp:** abhi sab hatao (agents ko purana analysis git history se nikaalna padta); kabhi na hatao (confusion aur bhaari repo, D-003 ke khilaaf).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** pehle ke kaam se kya naye me aaye, wo D-074 me.

### D-074. Pehle ke kaam se kya naye me aaye

- **Faisla:** pehle ke kaam se lene layak cheezon ki ek chalti list discovery ke saath banti hai. Niyam:
  1. **Shuruaat:** repo analysis (pehla agent) ki shuruaati list.
  2. **Har agent (2 se 10):** apni report me ek hissa: apne area me pehle ke kaam se kya lene layak, kyun, aur naye docs me kahan jayega.
  3. **Kasauti:** cheez kisi pakki zaroorat ko hal kare, kisi tay faisle se na takraye, aur naye doc me naye vakya me likhi ja sake.
  4. **Owner ki haan:** har cheez apne area ke sawalon ke saath, ek-ek karke. Haan ho to sahi naye doc me naye vakya me (zaroorat ho to naya D-xxx), bina pehle ke kaam ke zikr ke (D-003); design tokens jaise values bhi poori naye doc me. Naya code naye doc se banta hai, pehle ke code se copy nahi.
  5. **Aakhri jaanch:** discovery ke aakhir me, purane docs hatne se pehle (D-073 niyam 2), Claude dekhe ki list ki har cheez ya to naye doc me hai ya chhodi gayi; kuch bacha ho to owner se.
- **Wajah:** Claude ki salah, owner ne maani: har cheez tab parkhi jaati hai jab uska area tay ho raha ho (jaise transactions database ke saath, tokens design ke saath), alag agent ka kharcha nahi, aur aakhri jaanch se kuch chhootta nahi.
- **Chhode vikalp:** koi list nahi (kya dekha aur kya chhoda, iska record nahi); alag agent abhi, poori list ek baar me (ek aur agent run, aur architecture aur database ke faislon se pehle parakh); planning stage me ek baar (tab tak purane docs hat chuke hote, cheezein der se aur git tag se aatin).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** Agent 2 se 10 ke prompt me "pehle ke kaam se lene layak" ka hissa zaroori. Lene layak cheezon ki list naye docs me nahi rehti (D-003): wo agents ki reports ke saath rehti hai, aur naye docs me sirf maani hui cheez naye roop me aati hai. Kanooni detail jaanchi nahi (R-004): pehle ke kaam ka koi bahar ka asset (font, icon, image) naye me aaye to uska license.

### D-075. Ek brand, ek seller

- **Faisla:** poore platform pe ek brand ka ek hi seller hota hai, aur brand ko pehla haq hai. Niyam:
  1. Ek brand ka ek hi seller: brand khud, ya brand ka ek authorised distributor (D-032).
  2. Distributor ke liye brand ka authorisation letter (dummy, D-026) aur staff ki jaanch.
  3. Brand khud aana chahe aur distributor pehle se ho: distributor ko notice, aur tay din (misaal 30 din) baad brand seller ban jaata hai. Product page aur reviews wahi rehte hain, sirf seller badalta hai. Distributor ka bacha maal uske kharche pe wapas (D-062 niyam 5 jaisa).
  4. Jaanch pe barcode se duplicate check: wahi barcode kisi aur seller ke paas ho to nayi listing rukti hai.
  5. Apna brand (D-031) bhi isi niyam me.
- **Wajah:** Claude ki salah, owner ne maani: brand ki authorisation ek hi baar jaanchni padti hai, brand ka saara maal aur reviews ek seller ke paas rehte hain, aur "kis seller ka kaunsa maal" ka jhagda nahi hota. Pehla haq brand ko, kyunki maal aur naam brand ka hai.
- **Chhode vikalp:** ek product ka ek seller, jo pehle aaye (ek brand ke products alag sellers me bat jaate, brand ka control kam); har product ka seller brand tay kare (staff ka kaam zyada, aur brand platform pe na ho to kaun tay kare, ye saaf nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** seller onboarding me brand authorisation ki jaanch ka kadam (staff role ki list, D-017, me). Product ka seller badalne ka flow chahiye, jisme product page aur reviews na toote. Notice ke din ka asli number seller ki charcha me. Naya state khulne pe (D-037) kisi brand ka wahan ka distributor alag ho to wo nahi aa sakta; tab ye niyam D-030 ke saath dobara dekhna padega. Kanooni detail jaanchi nahi (R-004): brand authorisation aur trademark ke niyam.

### D-076. Variants kin cheezon se

- **Faisla:** ek product ke variants kin cheezon se banenge, ye category ke hisaab se platform tay karta hai. Niyam:
  1. Har category ki variant wali cheezein platform tay kare (misaal: makeup me shade aur size; skincare me size; fragrance me size; hair colour me shade; bath & body me scent aur size).
  2. Seller sirf us category ki di hui cheezein chune; ek product pe zyada se zyada 2.
  3. Nayi cheez staff setting se jode, bina code change ya deploy.
  4. Jo farak formula badalta hai (jaise matte ya dewy finish, SPF 30 ya SPF 50, EDT ya EDP) wo alag product hai, variant nahi.
  5. Rating aur reviews product pe (saare variants ke saath), par har review pe uska variant (jaise shade) dikhe.
  6. "Pack of 2" jaisa variant nahi: wo bundle (promotions ki charcha, B4) ya brand ka alag product.
- **Wajah:** Claude ki salah, owner ne maani: har category ke products sahi dhang se fit hote hain, filters aur search ek jaise naam se chalte hain, aur formula ka farak alag product banne se ingredients aur claims sahi product pe rehte hain.
- **Chhode vikalp:** do tay cheezein (shade aur size) sab products pe (bath & body aur tools jaise products fit nahi hote); seller apni marzi ki cheezein banaye (filters aur search bigadte, staff ki jaanch mushkil).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** har variant ka apna MRP, batch, stock aur expiry (D-064, D-067). Category ki variant list kaunsa staff role sambhale, wo roles ki list (D-017) me; categories ki shuruaati list catalog ki charcha me. Reviews pe variant dikhana reviews ki charcha (B8) me; bundles promotions ke saath R2 se (D-055).

### D-077. Kai sellers wala order aur parcel

- **Faisla:** ek order me kai sellers ka maal ho to normal ek parcel jaata hai, aur alag parcel sirf majboori me. Niyam:
  1. Customer ko ek order number. Order ke andar do alag cheezein: seller ke hisse (invoice ke liye) aur parcel (delivery ke liye); dono ek doosre se bandhe nahi.
  2. Normal: poora order ek parcel me, andar har seller ka invoice.
  3. Alag parcel sirf majboori me: size ya wazan ki seema (misaal 5 kg) paar ho, ya koi item baaki ke saath tayyar na ho, taaki baaki maal na ruke.
  4. Har parcel ka apna delivery code (D-072 me jod).
  5. Customer ko order page pe dikhe: kitne parcel, aur kaunsa item kis parcel me.
- **Wajah:** Claude ki salah, owner ne maani: customer ko aam taur pe ek hi delivery milti hai, delivery ka kharcha kam rehta hai, aur bhaari ya adhoora order bhi sambhal jaata hai. Invoice aur parcel alag rakhne se ek ki wajah se doosra nahi badalna padta.
- **Chhode vikalp:** hamesha ek parcel (bhaari order nahi samata, ek item ruke to poora order rukta); har seller ka alag parcel (delivery ka kharcha aur partners ka kaam badhta, customer ko kai baar ghar pe rehna).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** saara maal ek warehouse me (D-014), isliye kai sellers ka maal ek saath pack hota hai. Wazan aur size ki asli seema delivery ki charcha (B1) me, delivery partner ki gaadi ke hisaab se. Wapsi aur return parcel ke hisaab se (B1, B7). Order, seller ke hisse aur parcel ka data model Database Architect ke saath. Kanooni detail jaanchi nahi (R-004): ek parcel me kai sellers ke invoices bhejne ke niyam.

### D-078. Seller ki fees aur commission ka aadhaar

- **Faisla:** seller se commission aur fulfilment fee li jaati hai, aur commission GST ke bina wali rakam (taxable value) pe lagta hai. Niyam:
  1. Category ke hisaab se % commission, item ki taxable value (GST ke bina) pe.
  2. Har unit pe tay fulfilment fee (misaal ₹25): rakhne, pack aur delivery ka kharcha.
  3. Saath me storage fee (D-066), disposal fee (D-062) aur wapsi ka kharcha, jaise pehle tay.
  4. Aage ki fees (jaise labelling ya return handling) ka dhaancha bane, par shuru me ₹0.
  5. Platform ki fees pe platform ka GST alag line me.
- **Wajah:** Claude ki salah, owner ne maani: fulfilment fee asli kaam ka kharcha dikhati hai (sasta product bhi utna hi pack hota hai), aur GST ke bina aadhaar seller ke liye seedha hai: GST rate badle to commission nahi badalta.
- **Chhode vikalp:** sirf commission (sasta product platform ke liye nuksaan ka); shuru se aur fees, jaise labelling, return handling aur suchna se farak pe penalty (chhote brand pe shuru me bojh); commission GST samet daam pe (GST pe bhi commission, aur rate badle to commission bhi badle).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** fees ki rakam (dummy) abhi tay nahi. Seller ke hisaab (finance, D-001) me har fee ki alag line, aur D-063 ki bharpai aur D-071 ke udhaar me yahi fees. Kanooni detail jaanchi nahi (R-004): commission aur fees pe GST, platform ka seller ko fees ka invoice.
- **Jod (D-275, D-277, 2026-11-20):** fulfilment fee fees invoice pe do lines me: handling 18%, delivery 5% bina ITC (D-275). Return pe fees wajah ke hisaab se wapas (D-277).

### D-079. Return ki wajahein aur "band" maal

- **Faisla:** hamari ya brand ki galti pe return hota hai, aur "man badla" sirf band maal pe. Niyam:
  1. Galti wali wajahein: transit me toota ya leak, pighla, galat item ya galat shade ya size, item kam, dikhayi gayi se pehle ki expiry (D-067), kharab (jaise pump nahi chalta), ya nakli hone ka shak (staff jaanch).
  2. "Band" = factory seal ya shrink wrap salamat, aur maal istemaal nahi hua.
  3. Listing pe seller batata hai ki product pe aisa seal aata hai ya nahi; staff listing ki jaanch me ise dekhta hai.
  4. Jis product pe seal aata hi nahi, us pe "man badla" return nahi (hygiene); galti wali wajahein phir bhi chalti hain.
  5. Khula maal jisme koi galti nahi: return nahi. Skin reaction ki shikayat ka raasta alag sawal hai.
- **Jod (owner, 2026-11-19, D-222):** "der se pahuncha" bhi return ki wajah hai.
- **Wajah:** Claude ki salah, owner ne maani: R1 ka "band ya kharab" isi ka saaf roop hai, aur listing ka seal wala field ek hi baar me hygiene ka sawal hal karta hai.
- **Chhode vikalp:** sirf galti pe return, man badla bilkul nahi (customer ke liye kadi); kuch khula maal bhi wapas, jaise "shade guarantee" (khula maal nasht, nuksaan bada, galat istemaal aasaan).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ka return niyam ([PROJECT_PLAN.md](PROJECT_PLAN.md) §1) ab isi se. Listing me "seal aata hai ya nahi" ka field (catalog). Pickup aur warehouse pe seal ki jaanch, aur lauta maal kahan jaaye, abhi tay nahi. "Nakli ka shak" ki jaanch kaunsa staff role kare, wo roles ki list (D-017) me. Kanooni detail jaanchi nahi (R-004): return policy dikhane ke niyam, aur khule cosmetics pe "no return" ki shartein.

### D-080. Return ki samay-seema

- **Faisla:** return ki samay-seema wajah (D-079) ke hisaab se alag hai. Niyam:
  1. Dikhne wali galti (toota, leak, pighla, item kam, galat item ya shade ya size): delivery ke 48 ghante tak (misaal), D-072 ke daawe jaisa.
  2. Kharab maal (jaise pump nahi chalta) aur dikhayi gayi se pehle ki expiry: 7 din tak (misaal).
  3. Man badla (sirf band maal, D-079): 7 din tak (misaal).
  4. Nakli hone ka shak: 7 din tak (misaal), staff ki jaanch ke saath.
  5. Samay-seema ke baad kisi batch me dikkat nikle to recall ka raasta (D-129).
- **Wajah:** Claude ki salah, owner ne maani: dikhne wali galti jaldi pakdi jaati hai, to saboot sach rehta hai; baaki wajahon me customer ko poora mauka milta hai, aur seller ka paisa bahut der nahi rukta.
- **Chhode vikalp:** sab wajahon pe ek hi samay, 7 din (transit ki galti ka daawa der se, saboot kamzor); sab pe 15 din (seller ka paisa der tak ruka, saboot kamzor).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Badla (owner, 2026-11-19, D-221):** muddatein invoice, order page aur policy page pe likhi; kharab maal, nakli ka shak aur galat item, shade ya size pe 30 din (misaal); niyam 1 ke 48 ghante sirf saboot ka niyam, baad ka daawa zyada jaanch ke saath.
- **Asar (Claude):** samay product page aur order page pe saaf dikhe (UX). Asli number abhi misaal hain; settings se badal sakein. Seller ka payable isi pe tika (D-081). Kanooni detail jaanchi nahi (R-004): return ki kam se kam samay-seema ke niyam (agar koi ho), aur kharab maal pe customer ke haq.

### D-081. Seller ka paisa kab payable, aur payout

- **Faisla:** bikri ka paisa seller ke liye return ki samay-seema ke baad payable hota hai, aur payout hafte me ek baar. Niyam:
  1. Ek line tab payable hoti hai jab uski sabse lambi return samay-seema (D-080, misaal 7 din) khatam ho aur us pe koi return khula na ho.
  2. Payout hafte me ek baar (misaal har Monday), pichhle hafte tak jo payable hua.
  3. Payout me se pehle udhaar (D-071) aur fees (D-078) kat-ti hain, aur bharpai (D-063) judti hai.
  4. Kam se kam payout rakam (misaal ₹100); usse kam ho to agle hafte me judti hai.
  5. Seller ko har line ki halat dikhe: kab payable hogi, aur kis payout me gayi.
- **Jod (owner, 2026-11-19, D-239):** income-tax TDS seller ke ledger me pehle credit pe (ya payment pe, jo pehle), payable ke din nahi; return pe ulat CA se.
- **Jod (owner, 2026-11-21, D-369):** niyam 1 ki muddat man badle wali return muddat (D-221 niyam 4, misaal 7 din); kharab maal ki lambi muddat me payable ke baad aayi return D-071 ke udhaar ke raaste.
- **Wajah:** Claude ki salah, owner ne maani: return ka khatra khatam hone ke baad hi paisa jaata hai, to returns se udhaar kam banta hai, aur hafte ka payout chhote brand ke liye bahut lamba intezaar nahi.
- **Chhode vikalp:** delivery ke din se payable (har return pe udhaar ka khatra); mahine me do baar payout (chhote brand ke liye lamba intezaar).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** finance (D-001) me har line ki halat: payable hone ka intezaar, payable, paid. R1 me payout haath se "paid" mark hota hai (D-055). Din aur rakam abhi misaal hain; settings se badal sakein. Payable ke baad koi daawa ya bharpai ulti pade to wo D-071 ke udhaar ke raaste. D-063 ka payout cycle ab yahi. Kanooni detail jaanchi nahi (R-004): marketplace pe seller ko payment ki samay-seema ke niyam (agar koi ho), aur payout pe GST TCS aur income-tax TDS kaatne ka samay.
- **Jod (D-280, 2026-11-20):** sellers ka TDS GST ke bina rakam pe, pehle credit (invoice) ke pal; return pe usi seller ki usi financial year ki agli bikri me adjust, saal badle to nahi; replacement pe nahi.

### D-082. Expiry ki seemaon ke number

- **Faisla:** D-062 ki expiry wali seemaayein ek default se chalti hain, aur category ke hisaab se badal sakti hain. Niyam:
  1. Default: receiving pe kam se kam 6 mahine bachi, aur bikri band jab 3 mahine se kam (misaal).
  2. Category ka override setting se, bina code change ya deploy (misaal: sunscreen aur actives jaise vitamin C serum 9 / 4 mahine; chhoti shelf life wale natural products 4 / 2 mahine).
  3. Brand ke jawab ke din sab pe ek (misaal 15 din).
  4. R1 me sirf default bhi chal sakta hai, par override ki setting pehle din se.
- **Jod (owner, 2026-11-19, D-232):** mahine expiry ke roop se bane aakhri din se gine jaate hain.
- **Wajah:** Claude ki salah, owner ne maani: samajhna aasaan hai, aur categories ka farak sambhal jaata hai.
- **Chhode vikalp:** sab pe ek seema (chhoti shelf life wale products ke liye kadi); shelf life ke % se (har batch pe kul shelf life chahiye, jo pack pe hamesha saaf nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** receiving ki jaanch (D-014) aur bikri band (D-062) inhi settings se. Customer ko kam se kam bikri band ki seema jitni expiry milti hai, aur product page pe exact expiry (D-067). Setting kaunsa staff role badle, wo roles ki list (D-017) me. Number abhi misaal hain. Kanooni detail jaanchi nahi (R-004): expiry ke kareeb ya expired cosmetics bechne ke niyam.

### D-083. Pack pe expiry date na ho to

- **Faisla:** batch ki expiry hamesha pack ki chhapi jaankari se aati hai. Niyam:
  1. Pack pe expiry ho to wahi.
  2. Expiry na ho par mfg date aur shelf life (mahine) chhapi ho, to system expiry nikale (mfg date + shelf life); staff receiving pe pack se jaanche.
  3. Sirf PAO wala (na expiry, na shelf life): receiving pe wapas.
  4. PAO ek alag field: product page pe customer ki jaankari ke liye, par expiry ka badal nahi.
- **Wajah:** Claude ki salah, owner ne maani: expiry andaaze se nahi, pack ki chhapi jaankari se aati hai, aur sahi products (mfg date + shelf life wale) bahar nahi hote.
- **Chhode vikalp:** sirf chhapi expiry (kuch sahi products bhi bahar); sirf PAO bhi chale, expiry andaaze se (andaaze ki expiry customer ko "exact" dikhti, D-067 ke khilaaf).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** receiving (D-014) pe batch ke fields: expiry, ya mfg date + shelf life, aur PAO. Nikali hui expiry pe bhi D-062, D-064, D-067 aur D-082 waise hi laagu. Kanooni detail jaanchi nahi (R-004): label pe expiry ya "use before" date ke niyam.

### D-084. Seller aur listing ki jaanch ka daayra

- **Faisla:** seller ki manzoori aur listing ki jaanch poore desh ki team karti hai, state ke hisaab se nahi. Niyam:
  1. Seller Ops (D-044) ki ek team saare sellers manzoor kare; har naye warehouse state ke GSTIN ki jaanch usi queue me alag kaam.
  2. Listing ki jaanch bhi ek team, kaam category ke hisaab se bata hua.
  3. Appeal: jisne reject kiya, wo us appeal ka faisla nahi karta.
- **Wajah:** Claude ki salah, owner ne maani: abhi ek hi warehouse state hai, aur ek product ek hi baar jaanchna chahiye, chahe wo kitne bhi states me bike.
- **Chhode vikalp:** seller state ke hisaab se aur listing poore desh ki (ek seller ko alag-alag log jaanchte); dono state ke hisaab se (ek product kai baar jaanchna).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** staff permissions ka daayra poora desh, category ke hisaab se queue; roles ki list (D-017) me. States badhne pe team pe bojh badhega; tab ye faisla dobara dekh sakte hain.

### D-085. Shade ki jaankari

- **Faisla:** shade wale variant (D-076) pe seller ko ye jaankari deni hoti hai. Niyam:
  1. Har shade pe naam + swatch photo + hex colour.
  2. Complexion products (foundation, concealer, compact, tinted moisturiser) pe undertone (warm, cool, neutral, olive) aur depth (misaal 6 star: fair, light, medium, tan, deep, very deep) bhi zaroori.
  3. Lip aur eye products pe shade family (jaise nude, pink, red, berry, brown).
  4. Finish, coverage aur alag skin tones pe photo optional.
  5. Staff jaanch me swatch aur hex ka mel moota-moota dekhe.
- **Wajah:** Claude ki salah, owner ne maani: filter aur aage ka shade finder sahi data pe chalte hain, aur chhote brand pe bojh bahut zyada nahi.
- **Chhode vikalp:** sirf naam aur swatch photo (filter aur shade finder kamzor); finish, coverage aur skin tones ki photo bhi zaroori (chhote brands ke liye rukawat).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** fields R1 me; shade finder aur try-on R2 se (D-055). Shade family ka filter R1 ke basic filter me.

### D-086. HSN aur GST rate

- **Faisla:** HSN aur GST rate platform ki ek tareekh wali table se aate hain. Niyam:
  1. Table me har HSN ka rate tareekh ke saath (kis din se kaunsa rate).
  2. Seller category ke allowed HSN me se chune; rate table se aaye; staff jaanche.
  3. Rate badle to table me nayi line nayi tareekh se; us din se naye invoices naye rate pe.
  4. Rate badalne pe sellers ko alert ki apna daam dekh lein (daam platform nahi badalta, D-061).
  5. Sahi HSN ki zimmedari seller ki, kyunki supplier wahi hai (D-030).
- **Jod (owner, 2026-11-19, D-239):** table ki row = HSN + description ki shart + rate + tareekh; seller row chune.
- **Wajah:** Claude ki salah, owner ne maani: typo se galat tax nahi lagta, rate badalne ka hisaab ek hi jagah rehta hai, aur zimmedari seller pe rehti hai.
- **Chhode vikalp:** seller dono bhare (typo se galat tax aur invoice); platform category se HSN khud lagaye (alag HSN wala product atak jaata).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** rate se GST ke bina wali rakam nikalti hai, jis pe commission (D-078). Table kaunsa staff role sambhale, wo roles ki list (D-017) me. Kanooni detail jaanchi nahi (R-004): cosmetics ke HSN aur rates, aur rate badalne pe MRP aur purane stock ke niyam.

### D-087. Daam ke bade badlav ki seema

- **Faisla:** D-061 niyam 3 ka "bada badlav" ye hai. Niyam:
  1. Daam neeche 30% se zyada, ya upar 50% se zyada badle (misaal), to seller se dobara confirm.
  2. Naya daam MRP ke 20% (misaal) se kam ho to hamesha confirm, chahe pichhla daam kuch bhi ho.
  3. Pro daam (D-065) pe bhi yahi niyam.
- **Wajah:** Claude ki salah, owner ne maani: neeche ki galti zyada nuksaan wali hai, aur MRP wala check tab bhi pakadta hai jab pichhla daam bhi galat tha.
- **Chhode vikalp:** 50% dono taraf (neeche ki galti der se pakdi jaati); sirf alag-alag seema, MRP check ke bina.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** number abhi misaal hain; settings se badal sakein. Sach me bahut saste product pe seller ko har baar confirm karna padega.

### D-088. Kits aur combos

- **Faisla:** kits aur combos is roop me bikte hain. Niyam:
  1. Brand ka pack kiya kit R1 se hi, normal product ki tarah: ek barcode, ek MRP. Kit ki expiry = sabse pehle expire hone wali cheez ki; kit ki cheezon ki list product page pe.
  2. Combo: "A + B saath me ₹X", sirf ek hi seller ke products ka.
  3. Combo me stock har cheez se ghatta hai; combo ka daam cheezon me baanta jaata hai, aur invoice me har cheez ki line apne batch aur expiry ke saath.
  4. Combo poora lautta hai; ek cheez kharab nikle to sirf usi ka badla ya refund.
  5. Combo R2 se (promotions ke saath, D-055).
- **Badla (owner, 2026-11-19, D-228):** niyam 3 ka "daam baantna" combo pe abhi laagu nahi; combo ka tax CA ki salah ke baad. Brand ke kit pe kit ki cheezon ka sabse zyada rate default.
- **Wajah:** Claude ki salah, owner ne maani: brand ka kit R1 me bina naye kaam ke chal jaata hai, aur combo ek seller tak rehne se ek daam do invoices me nahi baantna padta.
- **Chhode vikalp:** sirf brand ka kit (combo ke liye seller ko naya barcode banana padta); alag sellers ke products ka combo (ek daam do invoices pe, aur return pe jhagda).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-076 niyam 6 ka "bundle" yahi combo hai. Combo ke return ke niyam returns ke baaki sawalon ke saath. Kanooni detail jaanchi nahi (R-004): kai cheezon ke set pe GST (mixed ya composite supply).

### D-089. Kam expiry wale batch ka label

- **Faisla:** jis batch ki expiry kareeb hai, us pe customer ko saaf label dikhta hai. Niyam:
  1. Bachi expiry ek seema (misaal 6 mahine) se kam ho to apne aap "short expiry" label.
  2. Brand chahe to apne ghataye daam ke saath use "clearance" section me daale.
  3. Ek waqt me ek hi batch dikhta hai (D-064), to label tabhi aata hai jab wahi batch agla bhejne wala ho.
  4. R2 se (promotions ke saath, D-055).
- **Wajah:** Claude ki salah, owner ne maani: customer ko saaf pata rehta hai, brand ko maal nikaalne ka raasta milta hai, aur daam phir bhi brand ka hi rehta hai (D-061 niyam 4).
- **Chhode vikalp:** kuch nahi, brand khud daam ghataye (nuksaan aur disposal zyada); platform apne aap discount de (D-061 niyam 4 se takrav).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** label ki seema D-082 ki bikri band wali seema se upar honi chahiye; dono settings me.

### D-090. Pick pe reserved maal toota ya kam

- **Faisla:** order ke baad reserved unit toota ya kam nikle to ye hota hai. Niyam:
  1. Usi variant ka doosra batch ho jiska MRP wahi ho aur expiry dikhayi gayi se barabar ya baad ki, to bina pooche badal do.
  2. Warna customer se poochho (in-app, email aur browser push), jawab ke liye tay samay (misaal 12 ghante).
  3. Jawab na aaye to wo line cancel aur refund.
  4. Toote maal ki bharpai seller ko D-063 se apne aap.
- **Wajah:** Claude ki salah, owner ne maani: customer ka order bina zaroorat nahi toot-ta, aur jo use dikha tha (MRP D-064, expiry D-067) usse kam kabhi nahi milta.
- **Chhode vikalp:** seedha line cancel (order bina zaroorat toot-ta); hamesha poochho (har baar der).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** pick ke waqt "badlo ya poochho" ka kadam warehouse app me. Refund ka raasta aur samay D-111 me.
- **Jod (owner, 2026-11-18, D-131):** niyam 2 ka email D-126 ke andar: browser push band ho to sawal email se bhi jaata hai.

### D-091. Normal customer ki quantity seema

- **Faisla:** normal customer (Beauty Pro nahi) ek order me ek variant ki platform ki default seema tak le sakta hai (misaal 10); seller chahe to apne product pe usse kam rakhe.
- **Wajah:** Claude ki salah, owner ne maani: har product pe ek seema rehti hai, aur seller apne product ke hisaab se use kam kar sakta hai.
- **Chhode vikalp:** koi seema nahi (ek order se stock khatam ho sakta); seller tay kare, default koi nahi (zyada products pe seema nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me ek saral check cart aur checkout pe. Bade kharidaar ke liye Beauty Pro (D-069, D-070) ka raasta.

### D-092. Bina Pro bane GSTIN wala invoice

- **Faisla:** normal customer bhi checkout pe apna GSTIN daal ke business invoice le sakta hai: GSTIN ka format check aur naam; Pro daam nahi; har seller ka invoice customer ke GSTIN ke saath. R2 se (Beauty Pro ke kaam bhi R2, D-055).
- **Jod (owner, 2026-11-19, D-239):** checkout pe GSTIN ke state code ka milaan aur chetavni ki doosre state ke GSTIN pe tax credit shayad na mile.
- **Wajah:** Claude ki salah, owner ne maani: business customer bina Pro bane sahi invoice le paata hai, aur format check se galat GSTIN ka jokhim kam rehta hai.
- **Chhode vikalp:** sirf Pro buyer ko (business customers bahar); staff ki jaanch ke baad (staff ka kaam aur der).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** invoice me customer ka GSTIN ek optional field; R1 ke invoice ka dhaancha ise pehle din se sambhale. Kanooni detail jaanchi nahi (R-004): B2B invoice aur us pe tax credit ke niyam.

### D-093. Customer ka paisa kis khaate me

- **Faisla:** customer ka saara payment (prepaid aur delivery pe UPI, D-034) platform ke ek payment gateway (Razorpay) account me aata hai. Finance me har seller ka hisaab, aur payout platform karta hai (R1 me haath se "paid", D-055). Design aisa ki baad me payment pe hi baantne (seller ke linked account) pe jaana pade to sirf payout ka tareeka badle, hisaab nahi.
- **Wajah:** Claude ki salah, owner ne maani: R1 ke liye saral, aur baad me raasta badalna pade to hisaab wahi rehta hai.
- **Chhode vikalp:** payment pe hi har seller ke linked account me baantna (linked accounts ka setup aur har seller ke bank ki jaanch); har seller ka apna gateway (ek checkout me sambhav nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** platform ke paas sellers ka paisa rehta hai (zimmedari); finance ke ledger aur milaan ka design Database Architect ke saath. Kanooni detail jaanchi nahi (R-004): marketplace ke liye payment aggregator aur sellers ka paisa rakhne ke niyam.
- **Jod (owner, 2026-11-20, D-256):** ledger me sellers ka paisa liability ki tarah alag dikhe; seller agreement me payout ke din.

### D-094. Fees ki shuruaati rakam (dummy)

- **Faisla:** fees ki shuruaati rakam (dummy, baad me setting se badle):
  1. Commission ka dhaancha category ka (D-078), par shuru me sab categories pe ek rakam (misaal 10%).
  2. Fulfilment fee ₹25 per unit (misaal).
  3. Storage: receiving ke 90 din muft, phir ₹2 per unit per mahina, 180 din ke baad ₹4 (misaal).
  4. Disposal fee ₹10 per unit (misaal); wapsi ka kharcha asli.
  5. Storage fee per unit; volume ke hisaab se baad me.
- **Wajah:** Claude ki salah, owner ne maani: R1 me setup saral, aur category ki alag rakam baad me bina code change ke.
- **Chhode vikalp:** shuru se category ke hisaab se alag commission (R1 me zyada setup); owner apni rakam de (owner ka samay).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-066 ke muft din aur fee, aur D-062 ki disposal fee ab yahi. Saari rakam settings me.

### D-095. Chargeback ka nuksaan

- **Faisla:** customer chargeback jeete to nuksaan wajah ke hisaab se. Niyam:
  1. Product ki shikayat (galat ya kharab maal, brand ki galti): seller.
  2. Delivery ya fraud ka maamla: platform.
  3. Delivery ka saboot mazboot ho (D-072 ka code), to platform dispute lade.
- **Wajah:** Claude ki salah, owner ne maani: nuksaan usi pe jiski galti, aur delivery ke saboot se jhoothe dispute ka mukabla ho sakta hai.
- **Chhode vikalp:** hamesha platform (galti brand ki ho tab bhi nuksaan platform ka); hamesha seller (galti delivery ki ho tab seller ke saath anyay).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se, kyunki test mode me chargebacks nahi aate (D-055). Seller ka hissa D-071 ke udhaar ke raaste.
- **Jod (D-280, 2026-11-20):** seller ki galti wale chargeback pe seller ka credit note; platform wale (fraud, delivery) pe credit note nahi, nuksaan platform ka kharcha; gateway ki kati rakam usi din Operating khaate se top-up.

### D-096. Maal aane ki pehle se suchna aur receiving

- **Faisla:** brand maal bhejne se pehle seller app me shipment ki suchna banata hai: variant, batch, expiry (ya mfg date + shelf life, D-083), har batch ka MRP aur ginti. Niyam:
  1. Receiving pe maal ka suchna se milan. Farak (kam, zyada, galat batch, toota aaya) seller ko photo ke saath report; seller tay din (misaal 7) me aitraaz kar sake.
  2. Jo maal accept nahi hua (toota aaya, ya expiry receiving ki seema se kam, D-082), wo brand ke kharche pe wapas, ya brand kahe to nasht aur fee (D-062 jaisa).
  3. Bina suchna aaya maal alag rakha jaata hai (hold), aur seller ko alert; tay din me suchna na bane to maal wapas.
  4. "Accept" = ginti aur jaanch poori hone pe staff ka accept scan. Hamari zimmedari (D-063) aur storage fee ki ghadi (D-066) isi pal se.
  5. Suchna me har batch ka MRP pehle se hota hai, to D-064 niyam 2 ka alert maal pahunchne se pehle hi seller ko mil jaata hai.
- **Wajah:** Claude ki salah, owner ne maani: farak pe jhagda nahi hota (dono ke paas ek hi suchna), aur har zimmedari ka shuruaati pal ek hi hai.
- **Chhode vikalp:** bina suchna (staff ki ginti hi record; farak pe jhagda); suchna + aane ka slot (warehouse ki capacity ke hisaab se booking; abhi scheduling ka bojh).
- **Kab dobara khulega:** sellers badhein aur slot chahiye ho, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke "maal warehouse me" ([PROJECT_PLAN.md](PROJECT_PLAN.md) §1) me seller app ka shipment form aur Warehouse app me suchna se milan. Aitraaz aur hold ke din settings me.
- **Jod (D-280, 2026-11-20):** doosre state se aaye stock ke liye ASN me seller ka IGST invoice ya delivery challan aur e-way bill ka number; receiving pe ye document.

### D-097. Barcode ya platform ka label

- **Faisla:** variant pe brand ka barcode (EAN) ho to wahi chalta hai; barcode na ho to bhi product list ho sakta hai. Niyam:
  1. Barcode na ho to receiving pe har unit pe platform ka barcode label lagta hai (labelling fee, D-078 niyam 4; shuru me ₹0).
  2. Warehouse me ek bin me ek variant ka ek hi batch, taaki scan karke pick pe wahi batch jaaye jiska MRP aur expiry customer ne dekhi (D-064, D-067).
- **Jod (owner, 2026-11-19, D-230):** label sirf pack ki khaali jagah ya bahar ke polybag pe, kabhi likhawat pe nahi; receiving pe photo.
- **Wajah:** Claude ki salah, owner ne maani: ek warehouse aur kam sellers ke saath "ek bin, ek batch" sasta hai, aur bina barcode wale chhote brands bhi aa paate hain.
- **Chhode vikalp:** barcode zaroori (chhote brands ke liye rukawat); har unit pe platform ka label, variant aur batch ke saath (sabse pakka, par har unit pe mehnat).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** duplicate listing ki jaanch (D-075 niyam 4) barcode wale products pe barcode se, aur bina barcode wale pe staff ki jaanch se. Warehouse app me bin pe doosra batch rakhne se pehle scan pe rok.

### D-098. Listing ka content aur badlav ki jaanch

- **Faisla:** listing ka content (naam, description, images, ingredients, claims, declarations, net quantity) seller likhta hai. Niyam:
  1. Ingredients, claims, declarations, net quantity, category, images aur shade swatch ke har badlav pe dobara jaanch; jaanch tak purana version live.
  2. Baaki (description ke shabd, istemaal ka tareeka) turant live, baad me staff ka spot check.
  3. Staff khud koi field nahi badalta; sirf "ye badlo" wajah ke saath bhejta hai.
  4. Har version ka record: kisne, kab, kya badla.
- **Jod (owner, 2026-11-19, D-240):** seller agreement me content sahi hone ka undertaking, aur har listing submit pe checkbox, pehle se tick nahi.
- **Wajah:** Claude ki salah, owner ne maani: jokhim wale fields hamesha jaanch se guzarte hain, aur chhote badlav pe staff ka bojh nahi banta.
- **Chhode vikalp:** har badlav pe jaanch (staff pe bojh, seller ka intezaar); platform ki content team (content aur galti ki zimmedari hamari).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** jaanch D-084 ki team karti hai. Kanooni detail jaanchi nahi (R-004): listing ke galat claim ya jaankari ki zimmedari (seller ya platform).

### D-099. Ingredients aur allergens

- **Faisla:** ingredients aur allergens is tarah, aur teeno kadam R1 me. Niyam:
  1. Seller pack jaisi poori ingredients list text me de, aur pack ke label ki photo zaroori; staff photo se milaye. Product page pe poori list, chhupi hui nahi.
  2. Text se platform ki ingredient master list (INCI naam) ke hisaab se structured list semi-auto bane; staff jaanche.
  3. Structured list se free-from filters (jaise paraben-free, fragrance-free) aur allergen ki chetavni.
- **Jod (owner, 2026-11-19, D-235):** chhote pack ke label pe ingredients na hon to carton ki photo ya brand ki specification se milaan.
- **Wajah:** Claude ki salah (pehle text aur photo, structured list aur filters baad me) owner ne maani, aur kaha ki teeno kadam R1 me hon. Label ki photo se ingredients, declarations aur batch ka format ek saath jaanch hota hai, aur structured list se filters aur chetavni pehle din se data pe chalte hain.
- **Chhode vikalp:** sirf text + label photo (filters nahi); sirf structured list, seller har ingredient chune; structured list aur filters R2 me.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani; R1 me teeno kadam owner ka faisla.
- **Asar (Claude):** R1 ke catalog me INCI master list, text se milan aur filters ka kaam judta hai (D-055 me jod, [PROJECT_PLAN.md](PROJECT_PLAN.md) §1). Master list ka shuruaati data aur staff role D-132 me. Kanooni detail jaanchi nahi (R-004): label aur online page pe ingredients aur allergens dikhane ke niyam.
- **Jod (owner, 2026-11-19, D-159):** niyam 3 ki allergen chetavni R1 me sab customers ko ek jaisi (product ke jaane-maane allergens); customer ki apni allergy ke hisaab se chetavni baad me.

### D-100. Product claims

- **Faisla:** claims ("vegan", "cruelty-free", "SPF 50 PA++++" jaise) platform ki tay list se. Niyam:
  1. Claims sirf platform ki tay list se; filters bhi sirf isi list se.
  2. SPF aur PA pe test report, organic pe certificate, cruelty-free pe certification, dermatologically tested pe test report (sab dummy, D-026); baaki claims seller ki khud ki ghoshna.
  3. Staff saboot jaanche; saboot ki expiry ho to reminder.
  4. Description ke free text me claim jaise shabd staff ki jaanch me.
  5. R1 me tay list + ghoshna, aur saboot sirf SPF ke liye; baaki saboot R2 se.
- **Wajah:** Claude ki salah, owner ne maani: filters sach pe chalte hain, aur sehat se jude claim (SPF) pe R1 se hi saboot.
- **Chhode vikalp:** free text, koi jaanch nahi (galat claims); tay list, par koi saboot nahi (sach ki jaanch nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** "paraben-free" jaisa claim D-099 ke ingredients se bane free-from filter se takraye (claim hai, par list me paraben), to staff ki jaanch me pakda jaaye. Saboot ke dastavez rakhne ki zimmedari Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): cosmetics claims aur galat vigyapan ke niyam.
- **Badla (owner, 2026-11-19, D-224):** niyam 5 badla: test ya asar wale claims (dermatologically tested, clinically proven, non-comedogenic, hypoallergenic, SPF aur PA) R1 se hi saboot ke saath; ghoshna wale claims jaise the.

### D-101. Offers ka paisa kaun de

- **Faisla:** offers aur coupons (R2, D-055) brand ke, platform ke, ya dono ke baante hue ho sakte hain. Niyam:
  1. Har offer pe brand aur platform ka hissa (%) tay. Platform ke hisse me seller ko poora daam milta hai, farak platform deta hai.
  2. Har offer ka budget; budget khatam hote hi offer apne aap band.
  3. R2 ki shuruaat brand ke aur platform ke offer se; baanta hua offer uske baad.
  4. R1 ki order line me "discount, kisne diya" ke khane, chahe khaali rahein.
- **Wajah:** Claude ki salah, owner ne maani: brand aur platform dono apne offer chala sakte hain, aur hisaab har line pe saaf rehta hai.
- **Chhode vikalp:** sirf brand (platform apni marzi ka offer nahi chala sakta); brand ya platform, baanta hua nahi.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** platform ka discount alag dikhta hai (D-061 niyam 4); invoice, commission (D-078) aur bharpai (D-063) ka hisaab niyam 4 ke khanon se. Kanooni detail jaanchi nahi (R-004): discount pe GST (bikri se pehle ya baad ka), aur platform ke diye discount ka invoice pe asar.

### D-102. Offers ka mel

- **Faisla:** R2 ke offers (D-055) me default: ek order pe ek coupon; sale daam + coupon chal sakta hai; Pro daam (D-065) pe coupon nahi. Har offer pe "kis ke saath chale" ki setting baad me.
- **Wajah:** Claude ki salah, owner ne maani: offers ka kharcha behisaab nahi badhta, aur Pro daam pe coupon na hone se aage bechne ka lalach kam rehta hai.
- **Chhode vikalp:** koi mel nahi, sirf sabse achha ek fayda (sale ke dino me coupon bekaar); shuru se har offer pe setting (staff ko har offer pe sochna).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.

### D-103. Udhaar aur kaat ki seemaayein

- **Faisla:** D-071 ke udhaar aur D-068 ki kaat ke numbers. Niyam:
  1. Seller ka udhaar ₹5,000 ya 60 din paar: alert + payment link.
  2. Uske 30 din baad (notice ke saath): naya maal aur listings band.
  3. Uske 90 din baad: account band.
  4. Delivery partner se kaat: ek maamle me zyada se zyada ₹500, mahine me ₹1,500 ya mahine ki kamaai ka 10%, jo kam ho.
  5. Saare number misaal; setting se badal sakein.
- **Wajah:** Claude ki salah, owner ne maani: chhote brand pe shuru me bojh nahi, aur udhaar ek seema se aage nahi badhta.
- **Chhode vikalp:** kadi (₹2,000 ya 30 din, phir 15 din, phir 45 din; chhote brand ke liye bhaari); narm (₹10,000 ya 90 din, phir 60 din, phir 180 din; udhaar bada hota jaata).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-071 ka "lambe samay" ab niyam 2 aur 3. Partner ki kamaai D-104 me. Kanooni detail jaanchi nahi (R-004): gig partner ki kamaai se kaat ke niyam.

### D-104. Delivery partner ki kamaai

- **Faisla:** gig delivery partner (D-033) ki kamaai har kaam pe. Niyam:
  1. Har delivered parcel pe tay rakam (misaal ₹30), har return pickup pe (misaal ₹25), aur fail koshish pe kam (misaal ₹10).
  2. Hafte me ek payout.
  3. R2 se; R1 me sirf record: kaunsa parcel kis partner ne, taaki baad me hisaab ban sake.
- **Wajah:** Claude ki salah, owner ne maani: saral hisaab, aur gig partners (D-033) ke saath mel.
- **Chhode vikalp:** har kaam + doori ka extra (doori ka hisaab; hubs ka ilaaka bade tab); ghante (shift) ke hisaab se (payroll jaisa, D-033 ke khilaaf).
- **Kab dobara khulega:** hubs ka ilaaka bada ho aur door ke pincode pe partner ka nuksaan dikhe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-068 ki kaat isi kamaai se, D-103 ki seema ke andar. Partners ka payout finance me. Kanooni detail jaanchi nahi (R-004): gig partners ke niyam, unke payout pe TDS, aur aggregator ka contribution.
- **Jod (owner, 2026-11-20, D-254):** Social Security Code ke aggregator kaam: har partner pe portal ka number (dummy), roz ke kaam ka export (DUMMY), saal ke kaam ke din ki ginti, contribution ki provision (dar setting me, shuru hone ki tareekh notify hone tak band); payouts pe TDS (PAN encrypted, saal ka jod, seema paar pe kaat, statement me TDS).

### D-105. R1 me customer ke maamle

- **Faisla:** R1 me return ki manzoori, "parcel nahi mila" ka daawa (D-072) aur refund ki manzoori Support Desk app ke ek patle hisse me. Niyam:
  1. Ek role (misaal "Support Agent") sirf order dekhe, return manzoor ya reject kare, daawe ka faisla kare, aur refund shuru kare.
  2. Return request apne aap manzoor, jab wajah aur saboot poore hon; aakhri faisla warehouse ki jaanch pe.
  3. Tickets, SLA aur baaki support desk R2 me.
  4. R1 ke scope me ye chhota jod, owner ki haan se (D-055 me jod).
- **Wajah:** Claude ki salah, owner ne maani: kaam shuru se sahi app me hota hai (D-010), R2 me usi app me tickets judte hain, aur apne aap manzoori se staff ka kaam kam rehta hai.
- **Chhode vikalp:** Logistics Ops app me hub manager hi ye kaam karein (kaam galat app me, baad me hatana); kam se kam staff, daawe me sirf "bina code" wale maamle hub manager dekhe (galat daawe pe rok kam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** Support Agent role R1 me chalu (D-017, D-054); [PROJECT_PLAN.md](PROJECT_PLAN.md) §1 me jod.
- **Jod (owner, 2026-11-19, D-147):** niyam 1 ke reject ke baad customer ek appeal kar sakta hai; faisla Support Lead role karta hai (jisne reject nahi kiya), jo R1 me chalu hai.

### D-106. Daawe ka saboot

- **Faisla:** toota, galat ya kam item ke daawe (D-079) me customer se photo zaroori. Niyam:
  1. Item ki, label pe batch number ki, aur damage ki photo.
  2. "Item kam" pe parcel aur packing ki photo.
  3. Unboxing video optional; staff maang sake.
  4. Hamari taraf ka saboot: warehouse pe pack ki photo.
- **Jod (owner, 2026-11-19, D-234):** jis pack pe batch nahi hota, us pe batch ki jagah pack aur label ki photo.
- **Wajah:** Claude ki salah, owner ne maani: saboot ka ek aasaan kadam, aur hamari pack ki photo se dono taraf ka saboot rehta hai.
- **Chhode vikalp:** koi saboot nahi (jhooth aasaan); ek rakam (misaal ₹1,500) se upar unboxing video zaroori (video sabko nahi aata, aur privacy ka sawal).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** customer ki photo aur video kitne din rakhein aur kaun dekhe, Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): customer ki photo aur video (ghar ya chehra aa sakta hai) rakhne ke niyam.

### D-107. Customer se delivery fee

- **Faisla:** order ki rakam ek seema se kam ho to delivery fee. Niyam:
  1. Seema se kam pe tay fee (misaal ₹499 se kam pe ₹49), area setting se; 0 bhi rakhi ja sake.
  2. Kai sellers ya kai parcel wale order (D-077) pe bhi ek hi fee, order pe.
  3. Product page aur cart pe pehle se "₹X se upar muft delivery" dikhe.
  4. Koi "platform fee" ya "packing fee" nahi.
- **Jod (owner, 2026-11-19, D-239):** fee ka SAC aur GST rate CA se tay; rate table me tareekh ke saath.
- **Wajah:** Claude ki salah, owner ne maani: asli jaisa (D-026), aur cancel, RTO aur return ke niyam isi pe saaf bante hain; seema 0 rakh ke muft bhi chala sakte hain.
- **Chhode vikalp:** hamesha muft (kharcha poora hamara, niyam baad me jodne padte); doori ya wazan ke hisaab se (customer ke liye samajhna mushkil).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** delivery platform ki seva hai, to fee ka invoice platform ka ho sakta hai (seller ke invoice se alag). Kanooni detail jaanchi nahi (R-004): delivery fee pe GST aur kiska invoice.
- **Jod (D-280, 2026-11-20):** delivery fee ka platform ka apna B2C invoice, SAC 996813, 1 Nov 2026 se 5% bina ITC; delivery ke kharchon ka ITC ulatna; prepaid order pe fee ka invoice payment capture ke pal.

### D-108. Delivery na ho paaye (RTO)

- **Faisla:** delivery fail ho to do koshish (misaal), phir parcel wapas warehouse (RTO). Niyam:
  1. Har fail pe wajah (ghar band, address galat, customer ne mana kiya), aur customer ko in-app, email aur browser push se khabar, agla din chunne ka option.
  2. Parcel hub pe zyada se zyada 3 din (misaal), phir RTO.
  3. Customer ne saaf mana kiya to doosri koshish nahi, seedha RTO.
  4. Prepaid ka poora refund RTO ka hub pe scan hote hi shuru (parcel tab bhi hamari zimmedari me, D-063).
  5. RTO maal warehouse me receiving jaisi jaanch ke baad stock me.
  6. Customer ki galti wale RTO pe delivery fee (D-107) wapas nahi.
- **Wajah:** Claude ki salah, owner ne maani: customer ko doosra mauka milta hai, aur refund warehouse pahunchne tak nahi rukta, kyunki parcel hamari zimmedari me hai.
- **Chhode vikalp:** ek koshish (chhoti galti pe order khatam); teen koshish, customer kabhi bhi din badle (kharcha aur hub ka bojh zyada).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** RTO ki jaanch D-096 jaisi. Refund ka raasta D-111 me. Hub pe parcel rakhne ki jagah aur din ki ginti Logistics Ops app me.
- **Jod (owner, 2026-11-18, D-126):** niyam 1 ki khabar in-app aur browser push se; email sirf tab jab customer ne browser push band rakha ho.

### D-109. Delivery pe UPI ke niyam

- **Faisla:** delivery pe UPI QR (D-034) seema ke saath. Niyam:
  1. Order ki zyada se zyada rakam (misaal ₹3,000); naye customer ke pehle order pe kam (misaal ₹1,500); area setting se on ya off.
  2. Jo customer aise order pe 2 baar (misaal) mana kare ya payment na kare, uske liye delivery pe UPI band; staff wajah ke saath khol sake.
  3. Door pe payment fail ho (network) to partner 10 minute (misaal) tak QR dobara dikhaye, phir "koshish fail" (D-108).
  4. Delivery code (D-072) payment ke baad hi.
- **Wajah:** Claude ki salah, owner ne maani: naye customer ko bhi raasta milta hai, aur mana karne ka nuksaan ek seema me rehta hai.
- **Chhode vikalp:** sab customers, koi seema nahi (mana karne ka nuksaan); sirf purane customers (naye customer ke liye rukawat).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Jod (owner, 2026-11-22, D-418):** test mode me QR me hamare Payment page ka link, us parcel ke Razorpay order ke saath; live mode me isi jagah Razorpay ka QR.

### D-110. Customer cancel

- **Faisla:** customer pack hone se pehle poora order, ya ek-ek item ya quantity, cancel kar sakta hai. Niyam:
  1. Pack ke baad cancel nahi, sirf door pe mana (RTO, D-108).
  2. Koi cancel fee nahi.
  3. Cancel ke baad order muft delivery ki seema (D-107) se neeche aaye, to bhi baad me delivery fee nahi lagti.
  4. Prepaid ka refund turant; delivery pe UPI wale order me paisa liya hi nahi.
- **Wajah:** Claude ki salah, owner ne maani: customer ko poora order nahi todna padta, aur niyam saral aur saaf rehte hain.
- **Chhode vikalp:** sirf poora order, pack se pehle (customer ko poora order todna padta); ek-ek item, warehouse se nikalne tak (pack hua parcel kholna, galti ka mauka).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** refund aur stock wapas line ke hisaab se.

### D-111. Refund ka raasta aur samay

- **Faisla:** refund hamesha usi raaste jisse paisa aaya. Niyam:
  1. Razorpay refund; delivery pe UPI QR wala payment bhi usi raaste.
  2. Shuru hone ka samay: cancel pe turant (D-110), RTO pe hub scan pe (D-108), return pe warehouse jaanch ke baad (D-115).
  3. Refund fail ho (jaise account band) to staff ka haath ka raasta, aur customer ko khabar.
  4. Customer ko refund ki halat in-app aur email me dikhe.
- **Wajah:** Claude ki salah, owner ne maani: customer ka paisa usi raaste wapas jaata hai jisse aaya, aur bank details rakhne ka jokhim nahi.
- **Chhode vikalp:** original ya bank account (bank details jaisa sensitive data rakhna); default store credit (customer ka paisa platform pe atka; gift card aur store credit R2 me, D-055).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** saara paisa platform ke ek gateway account me (D-093), to refund bhi wahin se. Kanooni detail jaanchi nahi (R-004): refund ka samay (RBI ke niyam) aur store credit ke niyam.
- **Jod (owner, 2026-11-20, D-256):** "paisa kata, order nahi bana" ki screen aur email (bank ka samay, jaise UPI pe T+5); der se "captured" aaye to apne aap refund, sirf ek baar.

### D-112. Lauta maal kahan jaaye, aur nuksaan kiska

- **Faisla:** warehouse ki jaanch ke baad lauta maal wajah ke hisaab se jaata hai. Niyam:
  1. Band, seal salamat (D-079), batch wahi jo bheja tha, aur expiry bikri band ki seema (D-082) se upar: wapas bikne layak stock, usi batch me.
  2. Transit me toota ya leak (hamari zimmedari): nasht (D-062 ka record), brand ko D-063 se bharpai, customer ko refund.
  3. Galat item bheja (hamari pick ki galti): hamari zimmedari; lauta item jaanch ke baad stock me.
  4. Brand ki galti (defect, galat batch label, nakli ka shak sahi nikla): refund ka paisa aur wapsi ka kharcha seller ke hisaab se; maal brand ko wapas, ya brand ke kharche pe nasht (D-062 jaisa).
  5. Customer ki baat jaanch me galat nikle (khula maal "band" bata ke, ya batch alag): refund nahi; maal customer ko wapas (misaal ek baar hamare kharche pe).
  6. Return pickup ke scan se warehouse receiving tak maal hamari zimmedari (D-063 me jod).
  7. Seller ke panel me har return ka nateeja aur wajah; seller ko aitraaz ka raasta.
- **Wajah:** Claude ki salah, owner ne maani: har maamle me nuksaan usi ka jiski galti, band maal bekaar nasht nahi hota, aur return ke raaste me bhi zimmedari saaf rehti hai.
- **Chhode vikalp:** kabhi dobara stock nahi, har lauta maal brand ko ya nasht (brand ka nuksaan bada); dobara stock sirf brand ki haan se (brand ke jawab tak maal ruka).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ki warehouse jaanch ([PROJECT_PLAN.md](PROJECT_PLAN.md) §1) ka nateeja inhi saat raaston me se ek. Kanooni detail jaanchi nahi (R-004): lautaye band cosmetics ko dobara bechne ke niyam.

### D-113. Return pickup pe jaanch

- **Faisla:** return pickup ke waqt delivery partner jaanch karta hai. Niyam:
  1. Item ki photo le, aur label pe batch number ko order wale batch (D-064) se milaye.
  2. "Man badla" wale return me seal dekhe (D-079).
  3. Mel na khaye to pickup na le (wajah + photo), aur customer ko in-app, email aur browser push se khabar.
- **Jod (owner, 2026-11-19, D-234):** jis pack pe batch nahi hota, us pe platform ke batch id aur pack ki photo se milaan.
- **Wajah:** Claude ki salah, owner ne maani: galat maal warehouse tak nahi aata, aur Delivery app me photo ka kadam pehle se hai (D-072).
- **Chhode vikalp:** door pe kuch nahi, sab warehouse me (galat maal warehouse tak, aur ek aur trip); partner hi refund manzoor kare (partner pe paise ka faisla).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.

### D-114. Return ka kharcha

- **Faisla:** return pickup ka kharcha galti ke hisaab se. Niyam:
  1. Hamari ya brand ki galti: return muft, aur delivery fee (D-107) bhi wapas.
  2. Man badla: refund me se return fee kat-ti hai (misaal ₹49), aur delivery fee wapas nahi.
- **Wajah:** Claude ki salah, owner ne maani: galti wale customer ka koi kharcha nahi, aur man badla wale return ka galat istemaal kam hota hai.
- **Chhode vikalp:** hamesha muft (kharcha hamara, galat istemaal); man badla ka kharcha seller pe (galti seller ki nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** brand ki galti wale return me delivery fee aur wapsi ka kharcha seller ke hisaab se (D-112 niyam 4).

### D-115. Return ka refund kab

- **Faisla:** R1 me return ka refund warehouse jaanch ke baad ([PROJECT_PLAN.md](PROJECT_PLAN.md) §1). R2 se chhoti rakam pe pickup pe hi. Niyam:
  1. Misaal ₹1,000 tak, aur pickup ki jaanch (D-113) paas ho, to pickup scan pe refund; baaki warehouse jaanch ke baad.
  2. Baar-baar galat return karne wale customer (D-116) ko ye suvidha nahi.
  3. R2 se; R1 me hamesha warehouse jaanch ke baad.
- **Wajah:** Claude ki salah, owner ne maani: zyadatar customers ka paisa jaldi wapas aata hai, aur jokhim chhoti rakam tak simit rehta hai.
- **Chhode vikalp:** hamesha warehouse jaanch ke baad (customer ka intezaar); request pe turant (fraud aasaan).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.

### D-116. Baar-baar return ya daawa

- **Faisla:** jo customer seema se zyada return ya daawe kare, uski kuch suvidhayein band. Niyam:
  1. Seema misaal: 90 din me 5 returns, ya delivered orders ka 40% se zyada.
  2. Seema paar: man badla wala return band, delivery pe UPI band (D-109), aur pickup pe refund (D-115) band.
  3. Staff wajah ke saath khol sake; customer ko wajah dikhe.
  4. R2 se; record R1 se.
- **Wajah:** Claude ki salah, owner ne maani: nuksaan rukta hai, aur galti se pakde gaye sahi customer ke liye staff ka raasta khula rehta hai.
- **Chhode vikalp:** sirf record aur staff ko report (nuksaan chalta rehta); account band (bahut kada, galat faisle ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-072 niyam 4 ka record bhi isi record me judta hai.

### D-117. Delivery ka vaada aur cut-off

- **Faisla:** customer ko delivery ka vaada tareekh me dikhta hai (product page ke pincode check, cart aur checkout pe), warehouse ke cut-off ke saath. Niyam:
  1. "Aaj 2 baje (misaal) tak order to kal delivery."
  2. Warehouse se hub ka roz ek trip (misaal shaam 4 baje, D-027).
  3. Sunday aur chhuttiyan area setting me.
  4. Vaada toote to order pe "der" ki haalat aur customer ko khabar (D-126); R1 me koi muavza nahi.
- **Wajah:** Claude ki salah, owner ne maani: ek warehouse aur ek hub ke saath tareekh ka vaada sach rakha ja sakta hai, aur customer ko range se zyada bharosa milta hai.
- **Chhode vikalp:** din ki range, jaise "2 se 4 din" (kam bharosa); time slot (har hub ki capacity ka hisaab, ek insaan ke liye bhaari).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** cut-off, trip aur chhuttiyon ki settings area ke saath (D-022). Delivery fail ke niyam D-108 me.
- **Badla (owner, 2026-11-19, D-222):** niyam 4 me jod: vaada toote to customer ko return ya refund ka haq (door pe mana to poora refund; baad me 7 din, misaal, bina kharche); force majeure ka staff flag.

### D-118. Stock kab ruke aur payment ka samay

- **Faisla:** stock "place order" pe rukta hai, aur online payment ke liye 15 minute (misaal). Niyam:
  1. Prepaid me itne samay me payment.
  2. Der se payment aaye aur stock ho to order pakka; warna apne aap poora refund (original raaste, D-111) aur customer ko khabar.
  3. Cart me stock nahi rukta; cart sirf "kam stock" dikhata hai, aur checkout pe dobara jaanch.
  4. Delivery pe UPI wale order (D-034) me stock order pe ruka rehta hai, kyunki payment delivery pe hai.
- **Wajah:** Claude ki salah, owner ne maani: stock sirf asli kharidari pe rukta hai, aur der se aaye payment ka paisa apne aap wapas jaata hai.
- **Chhode vikalp:** cart me daalte hi rokna (stock bina kharidari ke ruka); 30 minute (stock zyada der ruka).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** reservation batch ke level pe (D-064). UPI app me der karne wale customer ko kabhi refund ka intezaar.

### D-119. Order ke baad badlav

- **Faisla:** R1 me order ke baad koi badlav nahi: quantity ghatani ho to item cancel (D-110), aur kuch jodna ho to naya order. R2 se customer pack hone se pehle address badal sakta hai, agar naya pincode usi hub aur usi state ka ho. Item jodna nahi.
- **Wajah:** Claude ki salah, owner ne maani: address badalna aam zaroorat hai, aur shart se hub (D-016) aur invoice ka state nahi badalte.
- **Chhode vikalp:** kabhi koi badlav nahi (customer ke liye kam suvidha); item jodna bhi (invoice aur reservation dobara).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.

### D-120. Discount kaise dikhe

- **Faisla:** product page, cart aur checkout pe kata hua MRP, daam aur "% off" (MRP se). Niyam:
  1. % hamesha neeche round ho, kabhi badha ke nahi.
  2. Batch badle aur MRP badle (D-064) to % bhi badle.
  3. "Sale" ya "deal" jaisa label lage tab "pichhle 30 din ka sabse kam daam" bhi dikhe (D-061 ka itihaas); ye hissa sale labels ke saath R2 se.
- **Wajah:** Claude ki salah, owner ne maani: customer ko sach dikhta hai, aur "sale" ka daawa itihaas se jaancha ja sakta hai.
- **Chhode vikalp:** sirf kata MRP + daam + % ("sale" ka sach nahi dikhta); sirf MRP aur daam (customer ko farak khud nikalna).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** platform ka discount alag dikhta hai (D-061 niyam 4, D-101). Kanooni detail jaanchi nahi (R-004): discount aur "pehle ka daam" dikhane ke niyam.
- **Badla (owner, 2026-11-19, D-223):** niyam 3 badla: "pichhle 30 din ka sabse kam daam" R1 se, har kate MRP ya "% off" ke saath, sirf "sale" label pe nahi.

### D-121. Free samples aur gifts

- **Faisla:** R2 se (D-055), sirf brand ke samples aur gifts. Niyam:
  1. Brand apne products ke saath apne samples de; stock brand ka.
  2. Invoice pe ₹0 ki line, "not for sale" nishaan.
  3. Samples pe bhi batch aur expiry (D-062).
  4. Return pe gift lautana zaroori nahi; jis offer se gift mila uski shart return ke baad toote, to bhi gift ka paisa nahi kat-ta.
- **Badla (owner, 2026-11-19, D-229):** niyam 2 badla: bina shart ka sample tax invoice ke bahar ("free sample, not for sale"); kharid ki shart wala gift CA ki salah tak nahi.
- **Wajah:** Claude ki salah, owner ne maani: beauty ka aam tareeka milta hai, kharcha brand ka rehta hai, aur return ke niyam saral rehte hain.
- **Chhode vikalp:** samples nahi (beauty ka aam tareeka chhoot-ta); platform ke gifts aur customer ke chune samples (platform ka kharcha aur gifts ka stock).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** Kanooni detail jaanchi nahi (R-004): free maal pe GST aur sample ke label ke niyam.

### D-122. Return pe refund ya replacement

- **Faisla:** return pe refund (D-111), ya hamari ya brand ki galti me wahi variant dobara. Exchange (doosra shade ya size) nahi: customer refund le ke naya order kare. Niyam:
  1. Replacement sirf hamari ya brand ki galti wale maamlon me, stock ho to.
  2. Naya parcel aur purana pickup ek hi trip me.
  3. R1 me sirf refund; replacement R2 se.
- **Wajah:** Claude ki salah, owner ne maani: galti wale customer ko do kadam nahi lene padte, aur exchange ki jagah refund + naya order se hisaab saaf rehta hai.
- **Chhode vikalp:** hamesha sirf refund (customer ke do kadam); exchange bhi (invoice, credit note aur daam ka farak).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** Kanooni detail jaanchi nahi (R-004): replacement pe invoice aur credit note ke niyam.
- **Jod (D-280, 2026-11-20):** replacement bina keemat ka, delivery challan ke saath.

### D-123. Hub aur warehouse ki shuruaati staff list

- **Faisla:** D-015 ki shart "staff ki list poori" ke liye shuruaati list:
  1. Hub: 1 Hub Manager, 1 Hub Operations (scan aur sort), 2 Delivery Partners.
  2. Warehouse: 1 Warehouse Manager, 1 Receiving, 1 Pick-Pack, 1 Returns QC.
- **Wajah:** Claude ki salah, owner ne maani: owner ke alag accounts (D-017) se list poori ho jaati hai, aur ek insaan kai roles rakh sakta hai (D-054). Asli launch pe zyada (jaise har kaam ke 2) sirf setting badal ke (D-022).
- **Chhode vikalp:** backup ke saath, har kaam ke 2 aur hub me 5 Delivery Partners (R1 ke liye zyada accounts); bahut kam, 1 Hub Manager + 1 Delivery Partner ("list poori" ka matlab kamzor).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** ek role ka account band ho to list adhoori ho jaati hai. Support Agent (D-105) is list me nahi, kyunki wo hub ya warehouse ka role nahi.

### D-124. Agla bhejne wala batch

- **Faisla:** D-064 ka "agla bhejne wala batch" = bikne layak batches me sabse pehle expire hone wala (D-062 ka kram). Niyam:
  1. Ruka batch (D-064 niyam 2, ya kisi aur wajah se hold) ginti me nahi; site pe agle bikne layak batch ka MRP aur expiry.
  2. Ruka batch bikri band ki seema (D-082) ke paas aaye to seller ko alert (D-062 niyam 3 jaisa), saath me "daam ghatao to ye batch bikega".
  3. Ye spashtikaran D-064 me jod ke roop me.
- **Wajah:** Claude ki salah, owner ne maani: product bikta rehta hai, customer ko wahi dikhta hai jo jaayega, aur ruke batch ka jokhim seller ko pehle se pata hota hai.
- **Chhode vikalp:** hamesha sabse pehle expire hone wala, chahe ruka ho (poora product ruk jaata); koi jod nahi (code me dono matlab ban sakte).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.

### D-125. Bharpai ka daam aur Pro daam

- **Faisla:** D-063 niyam 1 ki bharpai me "selling price" sirf normal daam ka itihaas hai; Pro daam (D-065) ginti me nahi (D-063 me jod).
- **Wajah:** Claude ki salah, owner ne maani: hisaab saral rehta hai, aur brand ko utna milta hai jitna normal bikri pe milta.
- **Chhode vikalp:** unit jis order ke liye reserved tha usi ka daam (sabse sahi, par do raaste); Pro aur normal dono itihaas me (bharpai bina wajah kam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** Pro order ke reserved unit pe brand ko thoda zyada milta hai.

### D-126. Har order pe sirf zaroori emails

- **Faisla:** din ke 300 emails ki seema (D-028, R-013) me har order pe sirf zaroori emails. Niyam:
  1. Order confirmation, aur usi me delivery code (D-072).
  2. Invoice aur refund ka email (paise ka record).
  3. Baaki haalat (dispatch, der, delivery fail, delivered) in-app aur browser push se. Customer ne browser push band rakha ho to inme se sirf delivery fail ka email.
  4. Din ki seema ke paas emails ki line: pehle OTP, phir paise ke emails, phir baaki.
  5. D-108 aur doosre faislon me "email se khabar" isi niyam ke andar.
- **Wajah:** Claude ki salah, owner ne maani: OTP kabhi nahi rukta, paise ka record email me rehta hai, aur baaki khabar muft raaston se jaati hai.
- **Chhode vikalp:** har haalat pe email (bhaari din pe emails ruk sakte); customer khud chune (settings ka kaam, aur zyada emails ka jokhim).
- **Kab dobara khulega:** emails ki seema badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-072 aur D-108 me jod. Browser push band rakhne wale customer ko kam khabar milti hai. Push band wale customer ko D-090 ke sawal aur recall (D-129) ka email D-131 me. Kai parcels wale order (D-077, D-072 ka jod) me har parcel ka code confirmation email me tabhi jaa sakta hai jab parcels order ke waqt tay hon; ye order ke design me. Jod (2026-11-20, D-302): order confirmation niyam 4 ki paise wali line me.
- **Jod (owner, 2026-11-18, D-131):** niyam 3 me: push band ho to jawab maangne wali khabar (jaise D-090) ka email, aur recall ki khabar (D-129) har customer ko email se bhi; dono emails ki line me OTP ke baad, paise ke emails ke saath.
- **Jod (owner, 2026-11-19, D-142):** niyam 4 ki har line ki apni din ki chhat; OTP ke liye misaal 60 emails hamesha pakke.

### D-127. Imported cosmetics

- **Faisla:** videshi brands ke products (India me importer ya distributor ke through) bik sakte hain. Niyam:
  1. Listing pe importer ka naam-pata, country of origin aur import registration number (dummy, D-026) zaroori; staff jaanche.
  2. Fields R1 se; bikri jab aisa seller aaye. R1 ke dono sellers India ke.
- **Wajah:** Claude ki salah, owner ne maani: market ka bada hissa andar aata hai, aur fields pehle din se hone se baad me data nahi badalna padta.
- **Chhode vikalp:** sirf India me bane products (market ka bada hissa bahar); imported sirf brand ki apni Indian company se (distributors, D-032, ke saath mel kam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** licence ka type D-128 me. Kanooni detail jaanchi nahi (R-004): imported cosmetics ka registration aur label ke niyam.

### D-128. Drug aur AYUSH drug products ki rok

- **Faisla:** drug items kabhi nahi (D-043), aur ye listing pe hi pakka hota hai. Niyam:
  1. Listing pe licence ka type zaroori: cosmetic manufacturing, cosmetic import registration (D-127), drug, ya AYUSH drug; number dummy (D-026).
  2. Drug aur AYUSH drug type wale product list hi nahi hote.
  3. Ingredients ki blocklist (jaise ketoconazole, benzoyl peroxide, adapalene, hydroquinone, minoxidil): D-099 ki structured list me aisa ingredient mile to listing ruk ke staff ke paas.
  4. Herbal ya Ayurvedic naam wale products jo cosmetic licence pe bane hain, bik sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: D-043 listing pe hi pakka hota hai, aur cosmetic licence wale herbal products bahar nahi hote.
- **Chhode vikalp:** sirf seller ki ghoshna aur staff ka andaaza (galti se drug bik sakta); herbal ya Ayurvedic naam wale saare products bahar (bada hissa bahar, jabki wo cosmetic hain).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** blocklist D-099 ki structured list pe chalti hai, jo R1 me hai. Blocklist ka shuruaati data aur staff role D-132 me. Kanooni detail jaanchi nahi (R-004): cosmetic aur drug (AYUSH samet) ki seema, aur kaunse ingredients cosmetic me mana hain.

### D-129. Batch recall

- **Faisla:** brand ya regulator kisi batch ko wapas bulaye (recall), to poora recall hota hai, aur platform khud bhi jaanch tak batch rok sakta hai. Niyam:
  1. Bikri band, aur warehouse me batch alag (quarantine).
  2. Us batch ke customers ko khabar; customer chahe to refund (pickup se wapsi, ya bina wapsi).
  3. Saara kharcha (refund, pickup, nasht) brand ka, seller ke hisaab se; kam pade to D-071 ka udhaar.
  4. Recall brand (seller app se) ya staff shuru kare; har recall ka record (batch, kitne customers, kitne lautaye).
  5. Platform khud bhi batch rok sake (jaise D-130 ki shikayatein) jab tak jaanch ho; rokne ki wajah ka record.
  6. Data R1 se (har order line ka batch, D-064, D-067); recall ka flow R2 se.
- **Wajah:** Claude ki salah, owner ne maani: customer ki sehat pehle, platform jaanch tak batch rok sakta hai, aur kharcha usi ka jiska maal.
- **Chhode vikalp:** sirf bikri band, customers ko kuch nahi (sehat ka jokhim); recall, par platform ka apna rok nahi (shikayaton pe jaanch tak rokne ka raasta nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-080 niyam 5 ka recall ka raasta yahi. Platform ke rokne pe brand se jhagda ho sakta hai, isliye wajah ka record. Kanooni detail jaanchi nahi (R-004): cosmetics recall ki zimmedari aur regulator ko suchna.
- **Jod (owner, 2026-11-18, D-131):** niyam 2 ki khabar har customer ko email se bhi jaati hai, push ho ya na ho.

### D-130. Skin reaction ki shikayat

- **Faisla:** customer kahe khula product lagane se reaction (allergy) hua, to case record aur batch pe nazar. Niyam:
  1. Case record: product, batch, kya hua, aur photo (customer ki consent ke saath).
  2. Brand ko khabar.
  3. Staff ke faisle se bina wapsi refund (goodwill, ek seema tak).
  4. Skin & Hair Expert (D-025) se salah ka offer.
  5. Ek batch pe tay ginti (misaal 3) shikayatein hon to batch ki bikri ruke aur staff jaanch kare (D-129).
  6. Batch me dikkat sabit ho to refund ka kharcha brand ka; warna platform ka goodwill, seema ke saath.
  7. R2 se, support desk ke saath (D-055); R1 ke Support Desk hisse (D-105) me nahi.
- **Wajah:** Claude ki salah, owner ne maani: customer ka bharosa bana rehta hai, aur batch ki dikkat chhupti nahi.
- **Chhode vikalp:** normal shikayat, koi refund nahi (bharosa toot-ta, batch ki dikkat chhupti); case record, par batch pe nazar nahi (kai shikayaton pe bhi batch chalta rehta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** ek galat shikayat se bhi batch ruk sakta hai, isliye staff ki jaanch. Sehat ka data kitne din rakhein aur kaun dekhe, Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): cosmetics ke side-effect (adverse event) ki report ke niyam, aur sehat ke data ki consent.

### D-131. Push band ho to kin khabaron ka email

- **Faisla:** browser push band rakhne wale customer ko bhi do tarah ki khabar email se jaati hai (D-126 niyam 3 me jod). Niyam:
  1. Jis khabar pe customer ka jawab chahiye, aur jawab na aane pe order badalta hai (abhi D-090), push band ho to uska email.
  2. Recall ki khabar (D-129) har customer ko email se bhi, push ho ya na ho.
  3. Emails ki line (D-126 niyam 4) me inki jagah OTP ke baad, paise ke emails ke saath.
- **Wajah:** Claude ki salah, owner ne maani: customer ka item bina jaane cancel nahi hota, sehat ki khabar har customer tak pahunchti hai, aur emails bahut kam badhte hain.
- **Chhode vikalp:** sirf D-090 ka sawal (recall ki khabar push band customer tak nahi pahunchti); koi jod nahi (push band customer ka item chupchaap cancel ho sakta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** D-090, D-126 aur D-129 me jod. Kanooni detail jaanchi nahi (R-004): recall pe customer ko suchna dene ke niyam.

### D-132. Ingredient master list aur blocklist ka data aur role

- **Faisla:** D-099 ki INCI master list aur D-128 ki blocklist R1 me badhti list se shuru hoti hain, aur blocklist ka badlav ek senior role ke haath me. Niyam:
  1. Master list R1 ke products ke ingredients se shuru. Seller ke text me anjaana naam staff ki jaanch me "naya ingredient" ban ke aata hai, aur staff use jodta hai. Blocklist ek chhoti tay list se shuru (D-128 ke naam, misaal).
  2. Public database (jaise EU ka CosIng) ka import tab, jab Claude uska license aur format jaanch le aur products badhein.
  3. Master list me naya naam catalog ki jaanch wali team (D-084) jodti hai.
  4. Blocklist sirf ek senior catalog role badle, wajah ke saath; har badlav audit log me.
- **Jod (owner, 2026-11-19, D-240):** blocklist ke do hisse: drug ingredients aur "cosmetic me mana" ingredients (IS 4707 Part 2 ki list); har entry pe source.
- **Wajah:** Claude ki salah, owner ne maani: R1 ke 2 sellers ke kam products ke liye badhti list kaafi hai, aur blocklist pe jokhim zyada hai (galat naam hata to drug bik sakta, galat juda to sahi products ruk jaate), isliye uska badlav senior role ke haath me.
- **Chhode vikalp:** badhti list, aur blocklist bhi aam jaanch team badle (zyada jokhim wala badlav aam haath me); shuru se public database ka import aur alag data role (R1 me import, safai aur license ka kaam).
- **Kab dobara khulega:** products badhein aur import ka license jaancha jaaye, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-18. **Nishaan:** Salah maani.
- **Asar (Claude):** shuru me staff ko naye naam haath se jodne padte hain. Senior catalog role ka naam roles ki list (D-017) me. License ki jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 me. Kanooni detail jaanchi nahi (R-004): kaunse ingredients cosmetic me mana hain, aur public database ke data ka license.

### D-133. Live site pe anjaan log

- **Faisla:** live site pe dekhna sab ke liye, par account sirf allowlist ke emails se. Niyam:
  1. Dekhna, search, reviews padhna aur pincode check (D-020) sab ke liye.
  2. Sign-up aur sign-in (teeno raaste, D-021) sirf allowlist ke emails se: owner ke base emails aur unke `+` alias, aur jinhe owner jode (testers).
  3. Allowlist ek setting me, bina deploy.
  4. Baaki ko saaf sandesh: "Ye demo store hai."
  5. Seller, delivery partner aur Creator ke sign-up bhi isi niyam se; waitlist (D-046) me judna bhi account se, to wo bhi allowlist tak.
  6. Asli business pe jaane pe (D-026) allowlist ek setting se band.
- **Wajah:** Claude ki salah, owner ne maani: code waisa hi production-grade rehta hai (D-012), par anjaan logon ka data aur emails ka bojh nahi aata, aur koi dhokha nahi khaata.
- **Chhode vikalp:** sab ke liye khula, demo ki patti ke saath (anjaan ka data, emails ka bojh, dhokhe ka jokhim); sign-up khula aur checkout sirf allowlist (anjaan ka data aur sign-up codes phir bhi).
- **Kab dobara khulega:** asli business pe jaate waqt (D-026), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** allowlist aur "demo store" ka sandesh R1 ke sign-up me ([PROJECT_PLAN.md](PROJECT_PLAN.md) §1). Portfolio dekhne wala sign-up nahi kar sakta, jab tak owner use allowlist me na jode. Bina sign-in codes ki ginti ki seema Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): test mode me bikri dikhane wali site, aur anjaan logon ka personal data.

### D-134. Har kanooni area me system ki gehrai

- **Faisla:** har kanooni area me system utna banta hai jitna is table me. **L1** = field, dummy value aur dikhana. **L2** = L1 + workflow me rok ya jaanch (iske bina aage nahi). **L3** = L2 + register, report, export aur yaad (filing jaisa nateeja; asli filing nahi).

  | Area                                                                                                                  | Level                                           | Kab                               |
  | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------- |
  | GST invoice, credit note, bina gap ka invoice number (D-041)                                                          | L3                                              | R1 invoice; registers R2          |
  | Seller pe GST TCS aur income-tax TDS                                                                                  | L3                                              | R1 hisaab; register aur export R2 |
  | HSN aur GST rate ki table (D-086)                                                                                     | L2                                              | R1                                |
  | Seller KYC aur warehouse state ka GSTIN (D-036)                                                                       | L2                                              | R1                                |
  | Licence ka type, import registration (D-127, D-128)                                                                   | L2                                              | R1                                |
  | Product page ki declarations (net quantity, MRP, mfg aur expiry, maker ya importer, country of origin, customer care) | L2 (inke bina listing live nahi)                | R1                                |
  | Claims ke saboot (D-100)                                                                                              | L2; saboot ki expiry ki yaad L3                 | SPF R1; baaki R2                  |
  | Reviews jaise user content: report aur chhupana                                                                       | L2; register L3                                 | R1; register R2                   |
  | Grievance Officer aur shikayatein                                                                                     | L3                                              | R2 (page R1)                      |
  | Privacy aur data ke haq                                                                                               | L2                                              | R1 kuch, R2 baaki                 |
  | Dark patterns se bachav                                                                                               | L2 (UX aur code ke niyam)                       | R1                                |
  | E-way bill (warehouse aur hub ka trip, D-027)                                                                         | L1 (trip pe dummy number)                       | R2                                |
  | Plastic EPR (D-045)                                                                                                   | L1 (registration); packaging ka data L3 baad me | R1 field                          |
  | Gig delivery partners ka registration                                                                                 | L1                                              | R2                                |
  | Site ke registrations (Shops & Establishments, jalne wale maal ke liye fire NOC)                                      | L1 (field aur expiry ki yaad)                   | R2                                |
  | Telemedicine (D-025)                                                                                                  | L1                                              | R2                                |

- **Jod (owner, 2026-11-19, D-237 se D-240):** naye rows: Grievance Officer aur nodal person ki asli staff jaankari page pe (D-237); seller ka block L2, iske bina seller live nahi (D-238); e-invoice ka field L1 aur har warehouse state me TCS registration L1 (D-239); dark patterns ka saal ka self-audit aur certificate ka record L3 jaisa, 2027 se pehle (D-240).
- **Wajah:** Claude ki salah, owner ne maani: jo paise, tax aur customer ki suraksha se juda hai wo gehra, baaki sirf field, taaki asli business pe jaane pe jagah ho, aur ek insaan (D-009) ka kaam seemit rahe.
- **Chhode vikalp:** sab L1 (design asli nahi rehta, D-026 ke khilaaf); sab L3 (ek insaan ke liye bahut bada kaam).
- **Kab dobara khulega:** kanooni jaanch (R-004) kisi area me zyada maange, ya owner khud khole.
- **Jod (owner, 2026-11-19, D-224):** claims ke saboot me test wale claims (sirf SPF nahi) R1 se.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** [COMPLIANCE.md](COMPLIANCE.md) ki har row ka "System me kya chahiye" khana is level se bharega. Kanooni detail jaanchi nahi (R-004): table ki har row; ye sirf "system kya banaye" ki baat hai, kanoon kya maangta hai ye kanooni jaanch batayegi.
- **Jod (owner, 2026-11-20, D-253, D-254, D-256):** naye rows: CERT-In ka Point of Contact (D-253); Gig workers (D-254); seller ka EPR number, Fire Safety (provisional, final, renewal aur saal ka certificate), Shops and Establishments aur e-way bill ka number (D-256); sab dummy.

### D-135. Review ka haq

- **Faisla:** ek customer, ek product, ek review. Niyam:
  1. Haq kisi bhi delivered line se, lauta hua item bhi (return ke baad bhi raay de sake). Cancel (D-110) aur RTO (D-108) line pe nahi.
  2. Pro daam wali line (D-065) pe bhi review.
  3. Review pe us line ka variant (D-076 niyam 5) aur "Verified purchase" ka nishaan. Dobara kharid pe naya review nahi: purana review edit ho (variant nayi line ka chun sake), aur "kai baar kharida" ka nishaan.
  4. Window delivery se misaal 365 din.
  5. Customer kabhi bhi edit ya delete kare; edit dobara moderation se (D-136); har version ka record.
- **Wajah:** Claude ki salah, owner ne maani: ek insaan ki ek awaaz, to baar-baar kharidne wala rating ko jhuka nahi sakta, aur dobara kharid pe customer apni raay taaza kar sakta hai. Lautaye item pe review rokna negative raay dabane jaisa lagta.
- **Chhode vikalp:** har line, har baar (zyada kharidne wale ka asar zyada); har line pe review par rating me sirf aakhri (do tarah ki ginti samjhana mushkil).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke review ka data model customer + product se bandha, har version ke saath. Lautaye item ke negative reviews aayenge (jo sach hain). Kanooni detail jaanchi nahi (R-004): verified review aur negative review na dabane ke niyam.

### D-136. Review ki moderation

- **Faisla:** review ki moderation mila-jula. Niyam:
  1. Sirf star rating (bina text) turant live.
  2. Text wala review apne aap ki jaanch se guzre (gaali ke shabdon ki list; phone, email ya link jaisa pattern; lambai): paas to turant live, atka to staff ki queue.
  3. Photo wala review hamesha queue me (D-155).
  4. Report hua review live rahe jab tak faisla na ho; sirf personal data ya intimate content ki report pe faisle tak chhupe, aur aisi report queue me sabse pehle.
  5. Queue ka faisla misaal 2 kaam ke din me.
  6. Har chhupana aur wapas dikhana wajah ke saath, audit me, aur wapas ho sake.
  7. Role "Review Moderator": poore desh ki ek team (D-084 jaisa), Admin app me.
- **Wajah:** Claude ki salah, owner ne maani: zyadatar reviews bina staff ke live, aur jokhim wale (photo, atke, report hue) hi staff tak, to ek insaan (D-009) ka bojh kam rehta hai.
- **Chhode vikalp:** sab pehle jaanch (ek insaan pe bojh aur customer ka intezaar); sab turant live, jaanch sirf report pe (galat content der tak live).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** Review Moderator role roles ki list (D-017) me, R1 me chalu (D-054). Shabdon ki list aur apne aap ki jaanch ka kaam; kuch galat review thodi der live reh sakte hain. Chhupane ke niyam D-146 me. Kanooni detail jaanchi nahi (R-004): reviews jaise user content pe platform ki zimmedari aur hatane ke samay.
- **Badla (owner, 2026-11-20, D-251):** niyam 5 ki jagah naye samay: nagnata ya kisi aur ban ke dikhane wale content ki report pe content turant apne aap chhupe aur faisla 2 ghante me; baaki content ki report pe faisla 36 ghante me.

### D-137. Skin type, concern aur active ingredient ka data

- **Faisla:** skin type, concern aur active ingredient ka % alag catalog fields me, platform ki list se. Niyam:
  1. Category ke hisaab se fields (D-076 jaisa): skin type (kai chune ja sakein), concern, hair type.
  2. Seller platform ki list se chune; ye jokhim wale fields me (D-098 niyam 1), badlav pe jaanch.
  3. Concern ki list me sirf cosmetic shabd ("acne-prone skin", "dull skin"); "treat", "cure" jaise shabd list me nahi.
  4. Active ingredient ka % alag field, sirf tab jab pack pe chhapa ho; staff label ki photo (D-099 niyam 1) se milaye.
  5. Filters inhi fields se (D-138).
- **Wajah:** Claude ki salah, owner ne maani: skin type aur concern lagbhag har skincare product pe hote hain; claims ki list (D-100) saboot wale daawon ke liye hai, unme milane se list bhaari aur filters ulajhte.
- **Chhode vikalp:** claims ki list me hi jodna (list lambi, saboot ke niyam ka sawal); R1 me kuch nahi (filter kamzor, baad me sab listings dobara).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke catalog me chhota jod (D-055 me jod, [PROJECT_PLAN.md](PROJECT_PLAN.md) §1). Seller aur staff ka thoda aur kaam; skin type, concern aur hair type ki shuruaati list catalog team (D-084) sambhale. Kanooni detail jaanchi nahi (R-004): cosmetic aur drug ke daawe ke shabd.

### D-138. R1 ke filters aur sort

- **Faisla:** R1 ke basic search aur filter me ye filters: category, brand, daam ki range, shade family (D-085), free-from (D-099), skin type aur concern (D-137), claims (D-100), rating, discount %, country of origin (D-127), size. Sort: relevance, daam (kam se zyada, zyada se kam), naya, rating, discount.
- **Jod (owner, 2026-11-19, D-240):** sort me bhi country of origin, aur search me country ka naam.
- **Wajah:** Claude ki salah, owner ne maani: data R1 me ban hi raha hai, aur filter usi ka seedha fayda hai.
- **Chhode vikalp:** kam filters (data hote hue bhi filter nahi); Pro daam se sort bhi (har dekhne wale ke liye alag daam ka sort; baad me).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** filter ki screen aur search index ka kaam (Architect). Pro daam ka sort baad me. Kanooni detail jaanchi nahi (R-004): imported products ke liye country of origin ka filter zaroori hai ya nahi.

### D-139. Search aur listing ka kram

- **Faisla:** relevance aur gun se kram, kisi seller ka boost nahi. Niyam:
  1. Relevance ke baad: rating (kam se kam misaal 5 reviews pe), pichhle 30 din ki bikri, stock me hona.
  2. Out-of-stock sabse neeche (D-153).
  3. Apne brand (D-031) ko koi boost nahi; code me kisi seller ke hisaab se boost ka raasta hi nahi.
  4. Sponsored sirf R2 ke baad, hamesha "Sponsored" label ke saath, aur ginti ki seema (misaal har 10 me 2 tak).
  5. Kram ke mukhya gun customer ke liye ek page pe likhe.
- **Wajah:** Claude ki salah, owner ne maani: customer ko kaam ka kram, aur sab sellers ke saath ek niyam.
- **Chhode vikalp:** sirf relevance (achhe aur bikne wale products neeche reh sakte); apne brand ko boost (sellers ka bharosa aur kanooni jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** rating aur bikri ki ginti ka kaam; ranking ki technique Architect ke saath. Kanooni detail jaanchi nahi (R-004): kram ke gun batana, apne brand ko aage rakhna, sponsored ka label.

### D-140. Sellers aur staff ke emails

- **Faisla:** din ke 300 emails (D-028) me sellers aur staff ko sirf zaroori emails. Niyam:
  1. Account aur security (invite, password reset, sign-in code): OTP wali line me.
  2. Paisa (payout statement, udhaar ka alert aur payment link, fee ka invoice): paise wali line me.
  3. Jinpe seller ka kaam ruke ya tay samay me jawab chahiye (receiving ka farak, listing "ye badlo", recall, batch rokna): din ka ek saar wala email (misaal subah 9 baje), har khabar alag nahi.
  4. Baaki (listing manzoor, stock ki ginti, reviews) sirf in-app aur push.
  5. Staff ko sirf account aur security ke emails; kaam ki khabar app ki queue me.
- **Wajah:** Claude ki salah, owner ne maani: ek seller ko din me 1 se 2 emails, aur zaroori baat chhootti nahi.
- **Chhode vikalp:** har khabar ka email (sellers badhte hi seema khatam); seller khud chune (settings ka kaam aur zyada emails ka jokhim).
- **Kab dobara khulega:** emails ki seema badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** saar wale email ka kaam, aur khabar thodi der se. Line ki chhat D-142 me.

### D-141. Order ke alawa customer ki khabrein

- **Faisla:** order ke alawa khabrein muft raaston se, email seemit. Niyam:
  1. Offers aur marketing sirf in-app aur push, sirf alag opt-in se (sign-up pe pehle se tick nahi), kabhi bhi band.
  2. Review ki yaad, points ki expiry aur cart ki yaad: in-app aur push; cart ki yaad ek baar (misaal 24 ghante baad), opt-in se.
  3. Area khulne ki khabar (D-046): in-app aur push; email sirf unhe jinke paas push nahi, "baaki" line ki din ki chhat (D-142) ke andar, baaki agle dinon me.
  4. Har khabar me "ye kyun mila" aur band karne ka raasta.
  5. Ek customer ko hafte me misaal 3 marketing push tak.
- **Wajah:** Claude ki salah, owner ne maani: OTP kabhi nahi rukta, aur khabrein consent ke andar.
- **Chhode vikalp:** sab email se (bade din pe OTP ruk sakta, consent ka jokhim); koi marketing khabar nahi (growth ka raasta band).
- **Kab dobara khulega:** emails ki seema badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** area khulne ki khabar R1 me; baaki R2 se. Push band wale customer tak kam pahunch, aur area khulne ki khabar kuch logon ko der se. Kanooni detail jaanchi nahi (R-004): marketing khabron ki consent aur band karne ke niyam.

### D-142. Emails ki har line ki din ki chhat

- **Faisla:** din ke 300 emails me har line (D-126 niyam 4) ki apni din ki chhat. Niyam:
  1. Din ke 300 me se misaal 60 sirf OTP ke liye; baaki lines milake 240 tak.
  2. "Baaki" line misaal 120 tak; paise ke emails aur D-131 wali khabar bachi jagah me.
  3. OTP apni 60 ke baad bhi koi bhi bachi jagah le sake.
  4. Chhat paar ho to wo email agle din ki line me; in-app aur push usi din.
  5. Bade burst (area khulna, recall) apne aap kai dinon me bant-te hain, chhat ke andar.
  6. Din ka 80% (misaal 240) hone pe Master aur Head of Operations ko in-app chetavni.
- **Jod (owner, 2026-11-19, D-240):** recall ki email line OTP ke baad sabse pehle, paise ke emails se bhi pehle.
- **Wajah:** Claude ki salah, owner ne maani: OTP kabhi nahi rukta, aur paise ke emails "baaki" ke burst me nahi dabte. Sirf line ka kram kaafi nahi, kyunki subah ka burst shaam ke OTP ki jagah kha sakta hai.
- **Chhode vikalp:** koi chhat nahi, sirf D-126 ka kram (bade din pe OTP aur sign-in ruk sakta); sirf OTP ki pakki jagah ("baaki" ka burst paise ke emails ko agle din dhakel sakta).
- **Kab dobara khulega:** emails ki seema badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-126 me jod. Number misaal hain; asli number Architect aur DevOps ke saath. Bade recall ke emails kuch dinon me bant sakte hain (in-app aur push usi din). Kanooni detail jaanchi nahi (R-004): recall pe customer ko suchna dene ke samay ke niyam.
- **Jod (owner, 2026-11-20, D-248):** data leak ke emails OTP aur recall ke saath sabse aage; chhat paar ho to in-app aur push usi din.

### D-143. Seller ki reports aur customer ki jaankari

- **Faisla:** seller ko kaam ki reports milti hain, par customer ki pehchaan ke bina. Niyam:
  1. Orders aur lines (variant, batch, daam, "discount kisne diya", D-101), returns wajah ke saath (D-079) aur jaanch ka nateeja (D-112), stock batch ke hisaab se umar aur expiry (D-062, D-066), settlement statement (D-081), reviews ka saar.
  2. Customer ki pehchaan: sirf order number, shehar ya district, aur pincode; naam, phone, email, address nahi.
  3. Invoice ki copy me sirf wo jo invoice pe zaroori hai.
  4. Customer ki koi list nahi; seller customer se seedha sampark nahi kar sakta.
- **Wajah:** Claude ki salah, owner ne maani: fulfilment platform karta hai (D-014), to brand ko kaam ka data milta hai aur customer ka personal data kam haathon me rehta hai.
- **Chhode vikalp:** sab, naam, phone aur address samet (personal data bahut haathon me); sirf jod (brand apne returns aur stock samajh nahi pata).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me seller app ki reports (reviews ka saar R2 se). Invoice ki copy ke niyam ki jaanch. Kanooni detail jaanchi nahi (R-004): seller ko customer ka data dena, aur invoice pe customer ki zaroori jaankari.
- **Jod (owner, 2026-11-19, D-226):** niyam 3 ka saaf roop: ₹50,000 ya zyada ke invoice pe customer ka naam aur pata, aur seller ki copy me bhi; kam ke invoice pe state (aur shehar ya pincode).

### D-144. Data export

- **Faisla:** data export seemit. Niyam:
  1. Seller: apne orders, settlement aur stock ka CSV, utni hi jaankari jitni seller ki reports me (D-143); customer ki pehchaan nahi.
  2. Finance staff: ledger aur tax registers (R2 se; accounting software ka format baad me).
  3. Baaki staff: sirf apne kaam ki list, personal data chhupa ke.
  4. Har export audit me; ek export me misaal 50,000 rows tak, zyada pe saaf mana (aadhi kati file nahi).
- **Wajah:** Claude ki salah, owner ne maani: seller aur finance ka kaam chalta hai, aur data ke leak ka raasta seemit rehta hai.
- **Chhode vikalp:** koi export nahi (seller aur finance ka haath ka kaam); sab ko sab (data ke leak ka bada raasta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** seller ka settlement CSV R1 me; baaki R2 se. Export ki suraksha (file me formula jaise cell, scope) Security Architect ke saath (B14).

### D-145. Demo aur dummy ka nishaan

- **Faisla:** har jagah jahan dhokha ho sake, demo ya dummy ka nishaan. Niyam:
  1. Har app ke upar patli patti: "Demo store: koi asli bikri, payment ya delivery nahi."
  2. Invoice, credit note aur payout statement ke PDF pe "SPECIMEN / DEMO: not a tax document" watermark.
  3. Har dummy registration number (GSTIN, licence, import registration, EPR) ke saath "DUMMY" badge, jahan bhi dikhe.
  4. Grievance Officer jaise officers ke liye sirf role ka naam aur `example` domain ka email; kisi insaan ka banawati naam nahi.
  5. Dummy numbers aise ki kisi asli company ke number se na milein.
  6. Demo ke reviews pe "Demo review" ka nishaan.
  7. Saare dummy values ek jagah (data ya config) ki list me (D-026).
- **Badla (owner, 2026-11-19, D-237, D-241):** niyam 4 badla: Grievance Officer aur nodal person apne staff ke roles hain; unki jaankari dummy nahi, role wale staff account se. Aam niyam: jahan kaam apna role karta hai, wahan dummy naam nahi (D-241).
- **Badla (owner, 2026-12-15, D-515):** niyam 1 hata: upar ki patti kisi app me nahi; demo hone ki baat sign-up form ke neeche ek line me.
- **Wajah:** Claude ki salah, owner ne maani: koi bhi page ya file bahar jaaye to bhi asli na lage.
- **Chhode vikalp:** kahin nahi (nakli invoice aur dhokhe ka jokhim); sirf site ki patti (download hui file asli lagti).
- **Kab dobara khulega:** asli business pe jaate waqt (D-026), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se; har PDF aur number ke saath kaam. Owner ke accounts ke reviews (D-017, D-039) niyam 6 se demo dikhte hain. Kanooni detail jaanchi nahi (R-004): demo site pe dummy registration numbers aur invoice jaise documents.

### D-146. Review chhupane ke niyam

- **Faisla:** review chhupane ki tay list, aur negative raay kabhi wajah nahi. Niyam:
  1. Chhupane ki wajahein sirf: gaali, nafrat ya dhamki; kisi ka personal data (phone, email, address, order number); spam, link ya doosre product ya site ka prachaar; product se bilkul alag baat; nakli ya khel wala review; intimate ya kisi aur ki photo; kanooni order.
  2. Kabhi wajah nahi: kam rating, kadwi raay, brand ki aalochna, "mujhe reaction hua".
  3. Skin reaction wala review rahe, aur customer ko support ka raasta dikhe (D-130).
  4. Ilaaj jaise daawe wale review rahein; saare reviews ke upar ek tay note: "Reviews customers ki apni raay hain, ilaaj ka daawa nahi."
  5. Delivery ya packaging ki shikayat review me rahe (customer ka asli anubhav).
  6. Customer ko chhupane ki wajah dikhe; wo badal ke dobara bhej sake; ek appeal, jiska faisla doosra moderator kare (D-084 niyam 3 jaisa).
- **Wajah:** Claude ki salah, owner ne maani: ek jaisa faisla, aur negative raay ki suraksha saaf. Review ko hatana ya doosri jagah bhejna customer ki raay se chhed jaisa hai.
- **Chhode vikalp:** delivery ki shikayat wale review rating se bahar (customer ka review uski marzi ke bina doosri jagah); staff ki samajh, koi tay list nahi (har moderator ka alag faisla).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Brand ki rating pe hamari delivery ka asar dikhega. Appeal ke liye doosra moderator account (D-017). Kanooni detail jaanchi nahi (R-004): negative review chhupane ke niyam, review me ilaaj ke daawe, aur user content hatane ke niyam.
- **Badla (owner, 2026-11-20, D-263):** niyam 4 badla: Drugs and Magic Remedies Act ki Schedule wale ilaaj ke daawe wale reviews chhupte hain (wajah "kanoon ke khilaaf daawa"); baaki ilaaj jaise anubhav note ke saath.

### D-147. Return ya daawa reject pe customer ki appeal

- **Faisla:** R1 me Support Agent ke reject (D-105) ke baad customer ek appeal kar sakta hai: reject ke misaal 7 din me, naye saboot ke saath. Faisla Support Lead role kare (wo account jisne reject nahi kiya), misaal 3 kaam ke din me; uske baad faisla aakhri.
- **Wajah:** Claude ki salah, owner ne maani: galat reject ka sudhaar hota hai, aur bojh seemit rehta hai.
- **Chhode vikalp:** R1 me appeal nahi (galat reject ka koi raasta nahi); kitni bhi appeals (ek hi maamla baar-baar).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me chhota jod: Support Lead role R1 me chalu (D-017, D-054); D-105 me jod, [PROJECT_PLAN.md](PROJECT_PLAN.md) §1.

### D-148. "Parcel nahi mila" ke daawe ki samay-seema

- **Faisla:** "parcel nahi mila" ke daawe (D-072) ki samay-seema saboot ke hisaab se: code se delivered pe 48 ghante (daawa darj hota hai, par D-072 ke niyam se maana nahi jaata); sirf photo aur location wali delivery pe misaal 7 din. Dono "delivered" scan se gine jaate hain.
- **Wajah:** Claude ki salah, owner ne maani: jahan saboot kamzor hai wahan customer ko poora samay, aur code wali delivery pe lambe samay ka koi fayda nahi.
- **Chhode vikalp:** sab pe 48 ghante (ghar se bahar gaya customer chhoot sakta); sab pe 7 din (code wali delivery pe bhi lamba khula maamla).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-072 niyam 3 ka number yahan; D-072 me jod. R1 me (D-105).

### D-149. R1 ke aankde

- **Faisla:** R1 me owner ko (Master aur Head of Operations ke accounts pe) din, hafte aur mahine ke ye aankde:
  1. Orders, GMV (MRP aur diya hua daam dono), average order value.
  2. Cancel % (wajah se), RTO % (D-108), pehli koshish me delivery %, vaade pe delivery % (D-117).
  3. Return % (wajah aur category se, D-079), refund ka samay (D-111), daawon ki ginti (D-072).
  4. Stock: bikne layak, ruka hua aur near-expiry ki rakam (D-062, D-089); storage fee wala maal (D-066).
  5. Waitlist ki ginti district se (D-046); zero result wali searches (D-152).
- **Wajah:** Claude ki salah, owner ne maani: R1 ka lakshya poora flow parkhna hai (D-055), aur bina aankdon ke pata nahi chalta flow kahan tootta.
- **Chhode vikalp:** kuch nahi, sirf orders ki list (flow ki kamzori chhupi); target aur alert bhi R1 me (targets aur alerts ka kaam; R2 me).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** har aankde ka data R1 ke events me pehle din se (D-157); roz ke jod ka kaam, sote server (R-002) ke saath Architect. Target aur alert R2 se.

### D-150. Legal pages ka content

- **Faisla:** Terms, Privacy, Return, Shipping, Grievance aur Seller agreement jaise pages tay faislon se asli jaisa draft. Niyam:
  1. Claude tay faislon se pages likhe.
  2. Har page pe "DUMMY: lawyer se jaancha nahi" badge aur version.
  3. Terms ya Privacy ka bada badlav ho to agle sign-in pe naya consent.
  4. Return aur Shipping pages ke number policy ki settings se aayein (ek baat ek jagah).
- **Jod (owner, 2026-11-19, D-240):** "Payments" aur "Kram kaise" pages bhi.
- **Wajah:** Claude ki salah, owner ne maani: customer ko site ke asli niyam dikhte hain, aur design asli rehta hai (D-026).
- **Chhode vikalp:** placeholder (consent ka koi matlab nahi, niyam kahin likhe nahi); kisi template site se copy (copyright aur galat niyam ka jokhim).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me (sign-up ka consent version ke saath). Pages likhne aur version rakhne ka kaam. Kanooni detail jaanchi nahi (R-004): in pages ke zaroori hisse.
- **Jod (owner, 2026-11-20, D-255):** sign-up pe alag "Data notice" (har maqsad, data, consent wapas lene ka link, haq, Board ke paas shikayat); Privacy page pe data ka desh, processors ki shreniyan aur rakhne ka samay; Terms me mana content ki list, har 3 mahine ki in-app suchna, aur shikayat ke jawab me Grievance Appellate Committee ka raasta.
- **Badla (owner, 2026-11-20, D-264):** niyam 2 badla: badge hamesha "DUMMY: kisi licensed lawyer ne nahi dekha"; AI Lawyer ka nishaan sirf docs me.

### D-151. Customer ke data ke haq

- **Faisla:** zaroori haq R1 me, baaki R2 se. Niyam:
  1. R1: profile sudhaar; marketing consent band; account delete (chalte orders, returns aur refunds ke baad; misaal 7 din ka wapas lene ka samay; invoice aur ledger me naam, pata aur email hata ke ek code).
  2. R2: poore data ka download (file, app se; email attachment nahi), consent ka itihaas, data request ka ticket aur tay samay.
- **Wajah:** Claude ki salah, owner ne maani: asli personal data (owner aur testers ka) pe zaroori haq pehle din se, aur bada kaam support desk ke saath.
- **Chhode vikalp:** koi self-service nahi, sab support se (R1 me koi haq nahi); sab R1 me (R1 bhaari).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** delete ke saath pehchaan hatane ka kaam R1 me; records kitne din rakhein, Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): data ke haq, jawab ka samay, aur records rakhne ka samay.
- **Badla (owner, 2026-11-19, D-225):** niyam 1 badla: jaari invoice aur credit note nahi badalte; unki asli copy alag tax archive me 72 mahine (misaal), sirf finance dekhe; app ki baaki jagah se pehchaan hatti hai.
- **Jod (owner, 2026-11-20, D-250, D-255):** delete pe data app se turant hat-ta hai, phir kanooni rok ke niyam se (D-250); R2 ke data haq me nomination ka form aur record, aur data ke saar me kin ke saath data baanta (D-255).

### D-152. Zero result aur synonyms

- **Faisla:** search me kuch na mile to madad, aur shabdon ki report. Niyam:
  1. Spelling ki galti pe "kya aapka matlab ..." ka sujhaav, milte-julte products, popular categories.
  2. Synonyms ki list staff setting se, bina deploy (D-037 ki soch).
  3. Zero result wale shabd har hafte ki report me.
  4. R1 me ye kaam catalog ki jaanch wali team (D-084, Admin app) kare; Growth Studio (D-010) bane to wahan.
  5. Customer "ye brand ya product chahiye" ki request de sake (sign-in se): R2 se.
- **Wajah:** Claude ki salah, owner ne maani: kam kaam me customer rukta hai, aur demand ka data milta hai.
- **Chhode vikalp:** saada "kuch nahi mila" (customer khota); apne aap seekhne wale synonyms (technique ka bojh aur galat synonyms ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** niyam 1 se 4 R1 me. Synonyms ki list ka haath ka kaam.

### D-153. Stock khatam product

- **Faisla:** stock khatam product dikhe, khabar ke saath. Niyam:
  1. "Out of stock" ke saath dikhe, kram me neeche (D-139).
  2. Product page pe "stock aane pe batao" (sign-in se).
  3. Khabar sirf in-app aur browser push se, email nahi.
  4. Request misaal 90 din me khatam.
  5. Seller ko "kitne log ruke hain" ki ginti.
- **Wajah:** Claude ki salah, owner ne maani: customer ka intent nahi khota, seller ko maal bhejne ka signal milta hai, aur email ka bojh nahi.
- **Chhode vikalp:** chhupe (customer aur demand ka signal dono khote); dikhe par bina khabar (customer ko baar-baar dekhna padta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** dikhana R1 me; "stock aane pe batao" ki khabar R2 se.

### D-154. Customer ko dikhne wale aankde

- **Faisla:** customer ko sirf sach aankde, tay niyam se. Niyam:
  1. "Bestseller": category me pichhle 30 din ki bikri ke top 10 me (misaal).
  2. "Kam stock": sirf jab bikne layak stock misaal 5 se kam ho, asli ginti ke saath.
  3. "X ne kharida" nahi (chhoti ginti pe gumraah karta hai).
  4. Countdown timer sirf jab offer ka asli khatam hone ka samay ho (offers R2 se).
  5. Har niyam ek policy page pe.
- **Wajah:** Claude ki salah, owner ne maani: sach aankde customer ke kaam ke hain, aur niyam se bana aankda jhooth nahi ban sakta. Apne brand (D-031) pe bhi wahi niyam.
- **Chhode vikalp:** koi aisa aankda nahi (sach aankdon ka fayda bhi nahi); marketing ki marzi se (dark pattern ka seedha jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** "Bestseller" aur "kam stock" R1 me; countdown R2 se. Kanooni detail jaanchi nahi (R-004): jhoothi jaldi aur kam stock dikhane ke niyam.

### D-155. Review me customer ki photo

- **Faisla:** review me photo R1 se, har photo jaanch ke baad: ek review me zyada se zyada misaal 3 photos; har photo staff ki jaanch (D-136) ke baad live; chehra dikhe to customer ka "ye meri photo hai aur dikhane ki ijazat hai" tick zaroori; address label, doosre insaan ya intimate photo pe reject; video nahi.
- **Wajah:** Claude ki salah, owner ne maani: photo upload ka kaam R1 me daawe ke liye pehle se hai (D-106), har photo jaanch se guzarti hai to jokhim kam, aur R1 me do sellers ke saath photos kam hongi. Video nahi: jagah, data aur jaanch ka bojh.
- **Chhode vikalp:** photo R2 se (R1 ke reviews kam kaam ke); photo aur video R1 se (video ki jagah aur jaanch ₹0, D-028, pe bhaari).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me chhota jod (D-055 me jod, [PROJECT_PLAN.md](PROJECT_PLAN.md) §1). Har photo ek insaan ki queue me. Photos database me nahi (R-006); media ki jagah Architect ke saath. Kanooni detail jaanchi nahi (R-004): customer ki photo (chehra) rakhne aur dikhane ki consent.

### D-156. Nakli review pe karwai

- **Faisla:** nakli review ya rating ke saath khel pakda jaaye to seedhi karwai. Niyam:
  1. Review hatao, wajah ke record ke saath.
  2. Customer: pehli baar chetavni; dobara to review likhna band (misaal 6 mahine); staff wajah ke saath khol sake.
  3. Seller: brand ke staff ya brand ke kahe pe review sabit ho to chetavni; dobara to us brand ki listings rokna, aur aage account band, Trust & Safety ke faisle se (D-047).
  4. Kisi product ke bahut reviews hatein to uski rating dobara gini jaaye, aur seller ko wajah dikhe.
  5. Seller app ke users (brand ka staff) apne brand ke product pe review nahi likh sakte (system ki rok).
- **Wajah:** Claude ki salah, owner ne maani: saza galti ke hisaab se, galat pakde gaye ke liye raasta khula, aur brand ke apne staff pe system ki rok. Apna brand (D-031) bhi isi niyam me.
- **Chhode vikalp:** sirf review hatao (khel karne wale pe koi rok nahi); account turant band (galat faisle ka bada jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** niyam 1 aur 5 R1 me; baaki R2 se, Trust & Safety ke saath. `+` alias (D-017) se kai accounts ki pehchaan address, device aur payment ke jod se, Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): nakli reviews pe platform ki zimmedari.

### D-157. Customer ke behaviour ka data

- **Faisla:** R1 me sirf server ke business events (order, cancel, return, search ke shabdon ki ginti); koi page-level tracking nahi. R2 se bina personal pehchaan ka halka page data: din ki ginti (kis product ka page kitni baar khula, kitne cart me gaye); kachcha data misaal 30 din, phir sirf din ka jod. Bahar koi analytics service nahi.
- **Wajah:** Claude ki salah, owner ne maani: funnel ka moota roop milta hai, data bahar nahi jaata, aur Atlas ki 0.5 GB (R-006) me jagah seemit rehti hai.
- **Chhode vikalp:** sirf business events, hamesha (funnel nahi); bahar ki free analytics service, cookie consent ke saath (consent ka banner, data bahar, page pe bahar ki script).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke aankde (D-149) inhi events se. Apna halka tracking aur jod ka kaam R2 me. Kanooni detail jaanchi nahi (R-004): tracking aur cookies ki consent.

### D-158. Muft mile product ya inaam wale review

- **Faisla:** koi inaam nahi: ₹0 wali line (sample ya gift, D-121) pe review ka haq nahi; review ke badle koi points, coupon ya inaam nahi (na platform, na brand); brand customer se review ke liye seedha sampark nahi kar sakta.
- **Wajah:** Claude ki salah, owner ne maani: sabse saaf aur sabse zyada bharosa. Baad me review ke badle inaam chahiye ho to label wala raasta khula hai.
- **Chhode vikalp:** label ke saath ("Muft mila product", "Inaam mila"; label, alag ginti aur inaam ke niyam ka kaam); inaam bina label (bharosa aur kanoon dono ka jokhim).
- **Kab dobara khulega:** loyalty ki charcha (B10) me review ke points chahiye hon, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** niyam R1 se code me (R1 me ₹0 line nahi aati, par rok code me). Reviews kam aa sakte hain. Kanooni detail jaanchi nahi (R-004): inaam ya muft product wale review aur endorsement ke label ke niyam.

### D-159. Allergen ki chetavni ka roop

- **Faisla:** D-099 ki allergen ki chetavni R1 me sab customers ko ek jaisi: product page pe jaane-maane allergens (jaise fragrance ke allergens) ki chetavni, structured list (D-099 niyam 2) se; customer ka koi data nahi. Customer ki apni allergy ke hisaab se chetavni baad me, jab customer ki allergy ka data aur uski consent tay ho.
- **Wajah:** Claude ki salah, owner ne maani: R1 me koi sehat ka data nahi chahiye, chetavni har customer ko dikhti hai, aur personal chetavni ka raasta khula rehta hai.
- **Chhode vikalp:** hamesha sabke liye ek jaisi (customer ko apni allergy ke hisaab se madad kabhi nahi); customer ke hisaab se R1 se (R1 me sehat ke data ka kaam aur consent).
- **Kab dobara khulega:** customer ki allergy ka data tay hone pe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-099 me jod. Allergy ka data sehat ke paas ka data hai: consent aur suraksha Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): allergens dikhane ke niyam, aur sehat ke data ki consent.
- **Jod (owner, 2026-11-19, D-165):** customer ki apni allergy ke hisaab se chetavni beauty profile (D-165) se, R2 se.

### D-160. Brand ka review pe jawab

- **Faisla:** brand (seller) har review pe ek public jawab de sakta hai, niyam ke saath. Niyam:
  1. Har review pe ek jawab (edit ho sake), reviews wale moderation niyam (D-136, D-146) se.
  2. Seller ko reviewer ka sirf chhota naam dikhe, koi contact detail kabhi nahi (D-143).
  3. Seller report kare (wajah ke saath), faisla moderator ka; seller review hata ya badal nahi sakta.
  4. Jawab me coupon, offer ya bahar sampark ka raasta nahi.
- **Wajah:** Claude ki salah, owner ne maani: brand ki baat customer tak pahunchti hai aur customer ki suraksha bhi rehti hai. Apna brand (D-031) bhi isi niyam me.
- **Chhode vikalp:** jawab nahi, sirf dekhna aur report (brand ki baat nahi pahunchti); jawab bina moderation (bina jaanch live).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** apne products ke reviews dekhna R1 me (seller app); jawab aur report R2 se. Jawab bhi moderation ki queue me.

### D-161. Support tickets ke raaste aur categories

- **Faisla:** support tickets kai log bana sakte hain, platform ki tay categories me. Niyam:
  1. Signed-in customer aur seller apne app se (order, parcel ya line chun ke); bina sign-in "Contact us" form (email zaroori; jab tak D-133 ki allowlist hai, sirf allowlist ke emails se); delivery partner Delivery app se apne maamle (kamaai, kaat).
  2. Categories platform ki list se, har ek ka tay raasta: order ki haalat; cancel, return, refund; parcel nahi mila (D-072); toota ya galat item (D-106); payment kata par order nahi; account aur sign-in; product ya shade ka sawal (Beauty Advisor, D-025); skin reaction (D-130); review ya content ki shikayat; privacy ya data ki request (D-151); delivery partner ka vyavhaar; seller ke maamle.
  3. Ticket ki baat-cheet in-app; jawab aane pe push; push band ho to email sirf tab jab customer ka jawab chahiye (D-131 jaisa), emails ki chhat (D-142) ke andar.
  4. Band hone pe ek sawal ka chhota survey (in-app).
- **Wajah:** Claude ki salah, owner ne maani: sab paksh ek hi desk pe, aur email ki seema pe bojh nahi.
- **Chhode vikalp:** sirf signed-in customer (seller, partner aur bina sign-in wale ke liye raasta nahi); live chat bhi (ek insaan ko screen pe baithe rehna, aur server so jaata, D-028).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se (D-105 niyam 3). Categories aur raaston ki setting ka kaam. SLA D-162 me.

### D-162. Ticket ka SLA aur kaam ke ghante

- **Faisla:** ticket ka SLA category (D-161) ke hisaab se, kaam ke ghanton me. Niyam:
  1. Paisa (kata par order nahi, refund nahi aaya) aur skin reaction: pehla jawab 4 kaam ke ghante, hal 1 kaam ka din (misaal).
  2. Baaki: 24 kaam ke ghante aur 3 kaam ke din; Beauty Advisor ka sawal 1 kaam ka din (misaal).
  3. Kaam ke ghante misaal Monday se Saturday 10:00 se 18:00 IST; chhuttiyan setting me (D-117 jaisa).
  4. Customer ke jawab ke intezaar me timer ruke; misaal 7 din jawab na aaye to ticket band (dobara khul sake).
  5. SLA tootne pe Support Lead ko in-app alert.
- **Wajah:** Claude ki salah, owner ne maani: zaroori maamle pehle, aur ek insaan (D-009) ke liye sach vaada.
- **Chhode vikalp:** ek SLA sab pe (paise wala maamla bhi dheema); koi SLA nahi (customer ko koi umeed nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Timers aur kaam ke ghanton ke calendar ka kaam; sote server (R-002) pe timers late ho sakte hain (Architect).

### D-163. Shikayat ki seedhi aur Grievance Officer

- **Faisla:** support ke faisle ke baad shikayat ki seedhi aur grievance register. Niyam:
  1. Support Agent, phir Support Lead (appeal, D-147), phir Grievance Officer.
  2. "Grievance" ka alag form (bina sign-in bhi), ticket number turant.
  3. Receipt aur hal ke timers (misaal 48 ghante aur 30 din); review ya content ki shikayat ka chhota timer (misaal 24 ghante me receipt).
  4. Grievance register: har shikayat, faisla aur samay; mahine ki report Head of Operations ko (D-044).
  5. Grievance Officer ka role alag account pe (D-017).
- **Badla (owner, 2026-11-19, D-237, D-238):** Grievance Officer ki jaankari dummy nahi, role wale staff account se (D-237). Seller ke products ki shikayat bhi isi seedhi me, seller ticket pe jawab de; receipt me shikayat ka poora text (D-238).
- **Wajah:** Claude ki salah, owner ne maani: gambhir shikayat aam queue me nahi dabti, aur har shikayat ka record rehta hai.
- **Chhode vikalp:** alag raasta nahi, sab ek queue me (gambhir shikayat dab jaati); seedhi bina register (shikayaton ka record nahi).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** site pe Grievance Officer ka saada page R1 se (D-134, officer ki jaankari dummy D-145 niyam 4 se); poora raasta R2 se. Register aur timers ka kaam. Kanooni detail jaanchi nahi (R-004): grievance officer, receipt aur hal ke samay, aur user content ki shikayat ke samay.
- **Badla (owner, 2026-11-20, D-251):** niyam 3 me: content ki shikayat ka hal 7 din me (receipt 24 ghante, jaisa tha); court ya sarkari order ka alag raasta 3 ghante, Master ko alert; baaki shikayat ke timers jaise the.

### D-164. Seller aur delivery partner ke dispute

- **Faisla:** seller ya delivery partner platform ke faisle (receiving ka farak D-096, "brand ki galti" D-112, bharpai D-063, kaat D-068 aur D-103, payout D-081) se asehmat ho to "dispute" ek alag kaam. Niyam:
  1. Faisle ke misaal 7 din (seller) ya 3 din (partner) me, saboot ke saath.
  2. Faisla us team ka senior kare jo pehle faisle me nahi tha (D-084 niyam 3 jaisa).
  3. Faisla misaal 5 kaam ke din me.
  4. Dispute chalte us rakam pe rok (payout ki hold, ya kaat ruki).
  5. Har dispute ka record; seller ke payout statement me dispute ki line.
- **Wajah:** Claude ki salah, owner ne maani: saaf samay, nishpaksh faisla, aur jhagde ki rakam ka hisaab saaf.
- **Chhode vikalp:** sirf ticket, koi tay samay nahi (maamle latakte); sirf Finance tay kare (operations ke maamle Finance ke paas).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Dispute ka naya kaam, aur finance me rakam ki hold.

### D-165. Customer ki beauty profile

- **Faisla:** customer optional beauty profile save kar sakta hai, allergens samet. Niyam:
  1. Fields: skin type, depth aur undertone (D-085 ki list), concerns (D-137 ki list), allergy wale ingredients (ingredient master list, D-132, se chune).
  2. Istemaal: product page aur cart pe personal allergen chetavni, search me "meri skin ke liye" ka switch, shade finder (D-168).
  3. Chetavni ke saath hamesha "pack ki list se mila ke dekhein" (master list se milan galat ho sakta hai).
  4. Alag consent ("is jaankari se mujhe salah do"); customer kabhi bhi badle ya mitaye.
  5. Seller ko kabhi nahi; staff sirf tab jab customer khud support me bataye.
- **Wajah:** Claude ki salah, owner ne maani: cosmetics me personal allergen chetavni sabse bada suraksha fayda hai.
- **Chhode vikalp:** profile nahi, chetavni sabke liye ek jaisi hi (personal suraksha nahi); profile bina allergens (suraksha wala hissa chhoot-ta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se; D-159 me jod. Allergy aur skin concerns sehat ke paas ka data: consent, kaun dekhe aur kitne din, Security Architect ke saath (B14). Kanooni detail jaanchi nahi (R-004): sehat ke paas ke data ki consent aur rakhna.
- **Jod (owner, 2026-11-22, D-436):** sehat ki consent me line ki ye data India ke bahar hamare storage provider ke paas reh sakta hai (SPDI rules ka rule 7, lagbhag 13 May 2027 tak).

### D-166. Product sujhaav

- **Faisla:** sujhaav product data aur (consent se) customer ki kharid aur profile se. Niyam:
  1. Sab customers ki kharid ke jod se "saath me kharide gaye" (kisi ek customer ki baat nahi).
  2. Staff ki banayi routine templates se "routine poora karo".
  3. Sign-in customer ko uski profile (D-165) aur pichhli kharid se, sirf consent ho to.
  4. Kram ki wahi niti jo search me: kisi seller ko boost nahi (D-139 niyam 3).
- **Wajah:** Claude ki salah, owner ne maani: kaam ke sujhaav, consent ke andar, aur sab sellers ke saath ek niyam.
- **Chhode vikalp:** sirf product data se (personal madad nahi); bahar ki recommendation service (₹0 me nahi, data bahar).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Routine templates ka staff kaam aur consent ka hisaab. Kanooni detail jaanchi nahi (R-004): personal data se sujhaav ki consent, aur apne brand ke prachaar me customer data.

### D-167. Reviewer ki skin jaankari

- **Faisla:** review ke saath customer optional fields bata sakta hai, platform ki list se: skin type (oily, dry, combination, normal, sensitive), depth aur undertone (D-085 ki list), umar ka group (misaal 18 se 24, 25 se 34, 35 se 44, 45+). Ye review pe dikhte hain aur inse reviews filter hote hain. Skin ki bimari ka koi field nahi.
- **Wajah:** Claude ki salah, owner ne maani: "meri jaisi skin wale ko kaisa laga" ka sabse kaam ka filter, aur sehat wala data bahar.
- **Chhode vikalp:** sirf variant (shade ke alawa koi madad nahi); concerns bhi (sehat ke paas ka data public review pe).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se (R1 me sirf variant, D-076 niyam 5). Thoda aur personal data aur uski consent. Kanooni detail jaanchi nahi (R-004): review ke saath dikhne wala personal data.

### D-168. Shade finder

- **Faisla:** shade finder (D-085) do tareekon se shade sujhata hai: depth, undertone (aasaan pehchaan: nas ka rang, sone ya chandi ka gehna kis pe achha lagta), finish aur coverage ki pasand ke sawal; aur "jo shade abhi lagate ho": customer platform pe listed kisi brand ka apna abhi ka product aur shade chune, usi ki depth aur undertone se doosre brands ke milte shades. Data sirf listed products ka.
- **Wajah:** Claude ki salah, owner ne maani: customer ka asli anubhav (jo shade use pehle se jachta hai) sabse achha aadhaar hai.
- **Chhode vikalp:** sirf sawal-jawab (customer ki apni pehchaan galat ho sakti); camera se skin tone padhna (roshni aur camera se galat nateeje, aur chehre ki photo ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Brands ke beech mel sirf D-085 ke moote data se.

### D-169. Virtual try-on

- **Faisla:** virtual try-on browser me, device pe hi. Niyam:
  1. Camera live (ya ek photo jo device se bahar na jaaye).
  2. Sirf lipstick, lip gloss, blush, eyeshadow aur eyeliner; baaki baad me.
  3. Rang D-085 ke hex se; screen pe note "rang asli se alag dikh sakta hai".
  4. Koi photo ya video server pe nahi jaata, save nahi hota.
  5. Pehli baar camera se pehle saaf consent.
  6. Shade ke rang (hex) ki jaanch ek staff role kare (misaal "Shade Specialist", D-085 niyam 5 ke saath).
- **Wajah:** Claude ki salah, owner ne maani: ₹0 (D-028) me ho sakta hai, chehre ka data device se bahar nahi jaata, aur sabse zyada fayde wali categories me hai.
- **Chhode vikalp:** try-on nahi, alag skin tones pe photos (try-on ka fayda nahi); foundation bhi aur photo server pe (galat nateeje aur chehre ka data server pe).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se (D-055). Camera ka niyam SR-001. Purane phones pe dheema ho sakta; browser me chehre ki pehchaan ki free library ka license aur speed Architect ke saath. Shade Specialist role roles ki list (D-017) me. Kanooni detail jaanchi nahi (R-004): chehre ki photo ya video ki consent.

### D-170. Product pe public Q&A

- **Faisla:** product page pe public sawal-jawab: sawal sign-in se; jawab brand (seller) aur us product ke verified buyers de sakein; brand ke jawab pe "Brand" label; har sawal aur jawab reviews wale moderation niyam (D-136, D-146) se; ilaaj ya dawa jaise sawal pe tay jawab "Skin & Hair Expert se salah lein" (D-025).
- **Wajah:** Claude ki salah, owner ne maani: ek jawab bahut logon ke kaam aata hai, aur Beauty Advisor pe bojh kam hota hai.
- **Chhode vikalp:** public Q&A nahi, sirf Advisor ka thread (har customer ko alag poochhna); sirf brand jawab de (der aur ek-tarfa jaankari).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Moderation ka aur kaam.

### D-171. Formula badle to purane reviews

- **Faisla:** listing ki jaanch (D-098) me staff ingredients ke bade badlav ko "formula badla" mark kare; us tareekh se pehle ke reviews pe "pehle ke formula pe" label; rating do roop me dikhe (misaal "naya formula: 4.2 (12)", "kul: 4.0 (340)"). Ye R2 se; R1 me har review pe us waqt ka listing version save hota hai (data).
- **Wajah:** Claude ki salah, owner ne maani: purani jaankari khoti nahi, aur naya customer naye formula ki asli tasveer dekhta hai.
- **Chhode vikalp:** kuch nahi (galat tasveer); naya product, reviews zero se (brand ke saalon ke reviews khatam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke review data me listing version ([PROJECT_PLAN.md](PROJECT_PLAN.md) §1). "Bada badlav" kya hai, ye staff ki samajh (misaal: naya ya hata hua ingredient upar ke 10 me).

### D-172. Consultation ka daam aur seema

- **Faisla:** Beauty Advisor aur Skin & Hair Expert ki consultation (D-025) muft, seema ke saath: ek customer mahine me misaal 2 booking; 2 baar no-show to 30 din booking band; Advisor ka message thread muft (din me misaal 5 sawal).
- **Wajah:** Claude ki salah, owner ne maani: payment aur seva ke invoice ka naya kaam nahi, aur seema se ek insaan ka bojh seemit.
- **Chhode vikalp:** Advisor muft aur Expert paid (payment, refund aur invoice ka kaam); dono muft bina seema (samay pe koi rok nahi).
- **Kab dobara khulega:** asli business pe jaate waqt, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Expert ke samay ki keemat nahi. Kanooni detail jaanchi nahi (R-004): dermatologist jaise expert ki online consultation ke niyam (D-025 ki dummy row), aur seva pe GST.

### D-173. Loyalty program

- **Faisla:** loyalty points: har delivered order pe points (misaal har ₹100 pe 1 point, 1 point = ₹1 ki chhoot); points sirf platform pe kharch, cash ya bank me nahi badalte, transfer nahi; program ek staff role sambhale (misaal "Loyalty Manager", Growth Studio me). Tiers baad me, data me jagah rahe.
- **Wajah:** Claude ki salah, owner ne maani: beauty me dobara kharid ka karan banta hai, aur tiers ke niyam aur delivery fee ka hisaab baad tak tal jaata hai.
- **Chhode vikalp:** loyalty nahi, sirf offers (dobara kharid ka khaas karan nahi); tiers + points abhi (tiers ke niyam aur delivery fee, D-107, ka hisaab).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se (D-055). Points ka khaata aur liability finance me. Loyalty Manager role roles ki list (D-017) me. Kanooni detail jaanchi nahi (R-004): points prepaid instrument bante hain ya nahi, aur points pe GST.

### D-174. Points ke niyam

- **Faisla:** points (D-173) ke niyam:
  1. Aadhaar: customer ne jo paisa diya, delivery fee aur Pro daam wali lines ke bina.
  2. Points "pending" jab tak return window (D-080) na nikle; phir pakke. Return ya cancel pe us line ke pending points hatein.
  3. Expiry misaal 12 mahine (har point apni tareekh se); expiry se 30 din pehle in-app aur push se yaad.
  4. Kharch: ek order pe zyada se zyada misaal 20% rakam tak; ek coupon (D-102) ke saath chal sake.
  5. Points se kharida item return ho to points wapas (agar expire nahi hue); paise wala hissa original raaste (D-111).
  6. Review ke badle points nahi (D-158).
- **Wajah:** Claude ki salah, owner ne maani: liability seemit, khel ke raaste band, aur hisaab return ke niyam se mel khata hai.
- **Chhode vikalp:** saada, delivery pe pakke aur expiry nahi (liability behisaab, return pe khel); points se poora order (platform ka kharcha bada).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Pending aur expiry ka hisaab finance me. Kanooni detail jaanchi nahi (R-004): points ki expiry aur suchna ke niyam.

### D-175. Points ki chhoot ka paisa

- **Faisla:** points se mili chhoot shuru me sirf platform ka discount: seller ko poora daam (D-101 niyam 1 jaisa), aur finance me points ki liability ka khaata. Baad me brand apne products pe bonus points de sake (brand ka kharcha, budget ke saath, D-101 niyam 2 jaisa).
- **Wajah:** Claude ki salah, owner ne maani: seller ka hisaab saaf rehta hai.
- **Chhode vikalp:** brand ka % har order pe (sellers pe bina poochhe kharcha).
- **Kab dobara khulega:** brand ke bonus points shuru karte waqt, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Shuru me saara kharcha platform ka. Kanooni detail jaanchi nahi (R-004): points ki chhoot ka invoice aur GST pe asar.

### D-176. Referral

- **Faisla:** "dost ko bulao" (referral) rok ke saath. Niyam:
  1. Dono ko points (D-173) ka inaam, sirf jab naye customer ka pehla order deliver ho aur return window (D-080) paar ho.
  2. Ek customer ke saal me misaal 10 referrals tak.
  3. Ek hi address, device ya payment wale referral pe inaam nahi.
- **Wajah:** Claude ki salah, owner ne maani: naye customer laane ka sasta raasta, aur fraud ke raaste band.
- **Chhode vikalp:** referral nahi (growth ka ek raasta kam); sirf bulaane wale ko inaam (naye customer ko khaas karan nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 ke baad. `+` alias (D-017) se kai accounts ki pehchaan address, device aur payment ke jod se, Security Architect ke saath (B14).

### D-177. Store credit

- **Faisla:** store credit nahi. Goodwill sirf ek customer ke liye ek baar ke coupon (platform ka offer, D-101) se.
- **Wajah:** Claude ki salah, owner ne maani: naya balance aur khaata nahi chahiye, aur coupon ka raasta R2 me ban hi raha hai. Refund pehle se original raaste hai (D-111).
- **Chhode vikalp:** promo credit (naya balance, khaata aur expiry); wallet (prepaid ke niyam ka seedha jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se. Goodwill coupon ke saath customer ka us order pe doosra coupon nahi chalta (D-102). Support role ki goodwill ki rakam seema Security Architect ke saath (B14).

### D-178. Dobara kharid

- **Faisla:** rozana khatam hone wale products ke liye "dobara order" button aur yaad. Niyam:
  1. Size aur category se andaaza (misaal 100 ml face wash lagbhag 60 din; staff setting).
  2. Customer chahe to yaad chalu kare; yaad in-app aur push se, email nahi (D-141).
  3. Ek tap pe cart me, us din ke daam aur expiry ke saath; koi pehle se payment nahi.
- **Wajah:** Claude ki salah, owner ne maani: dobara kharid ka aasaan raasta, bina mandate aur subscription ke bade kaam ke.
- **Chhode vikalp:** sirf "dobara order" button (customer ko khud yaad rakhna); subscription abhi (mandate, daam ki haan aur stock ke niyam ka bada kaam).
- **Kab dobara khulega:** subscription baad me, kanooni aur payment ki jaanch ke baad.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se; subscription baad me. Kanooni detail jaanchi nahi (R-004): recurring payment mandate ke RBI niyam.

### D-179. Gift cards

- **Faisla:** gift cards ka design abhi, banana kanooni jaanch (R-004) ke baad. Design ke niyam (misaal): tay rakam (₹500, ₹1,000, ₹2,000); code paane wale ke email pe; thoda-thoda kharch; balance dikhe; cash me nahi; gift card se kharida item return ho to rakam gift card me wapas (D-111 ka "original raasta"); khareeda gift card sirf bina istemaal ke cancel.
- **Wajah:** Claude ki salah, owner ne maani: design asli rahe, par paise jaisi cheez kanoon dekhe bina na bane.
- **Chhode vikalp:** gift cards nahi (gifting ka raasta nahi); R2 me test mode me dummy kanooni details ke saath (galat design ka jokhim).
- **Kab dobara khulega:** kanooni jaanch ke baad.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** data aur finance ke khaate design me; banana R2 ke baad. Gift card ka email D-142 ki chhat me. Kanooni detail jaanchi nahi (R-004): prepaid instrument (closed ya semi-closed) ke niyam, gift card ki kam se kam muddat aur KYC, gift voucher pe GST, aur bina kharch ke balance ka hisaab; jawab kanooni jaanch ke baad badal sakta hai.
- **Badla (owner, 2026-11-20, D-249):** gift card sirf RBI-authorised PPI issuer ke zariye, checkout pe payment ke ek tareeke ki tarah; validity kam se kam 1 saal, expiry issue pe dikhe; banana R2 ke baad.

### D-180. Customer app ke sign-in ki umar

- **Faisla:** customer app ka sign-in har istemaal pe 30 din aage badhta hai, zyada se zyada 90 din; phir dobara sign-in. Saath me account ki security badalne pe dobara pehchaan, aur "My devices" se customer kisi bhi session ko band kar sake.
- **Wajah:** Claude ki salah, owner ne maani: guest cart nahi (D-020) aur har sign-in email code (D-021) se hai jo emails ki chhat (D-142) khaata hai; dobara pehchaan aur "My devices" lambe session ka jokhim kam karte hain.
- **Chhode vikalp:** 7 din aage, max 30 din (har hafte sign-in, zyada codes); 90 din aage, max 1 saal (chori ka asar sabse lamba).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Chori hua session 90 din tak chal sakta hai jab tak customer band na kare.

### D-181. Staff, seller aur creator apps ke session

- **Faisla:** staff ke 7 apps (Admin, Super Admin, Master, Support Desk, Finance, Logistics Ops, Growth Studio) me session 12 ghante, aur 30 minute bina kaam pe band. Seller app me har istemaal pe 7 din aage, zyada se zyada 30 din. Creator app (R2) me 30 din aage, zyada se zyada 90 din.
- **Wajah:** Claude ki salah, owner ne maani: staff ke liye ek kaam ka din, seller ke liye hafte me ek sign-in, Creator customer jaisa; owner ke ~80 accounts (D-017) pe isse kada bojh bhaari padta.
- **Chhode vikalp:** kada (staff 8 ghante aur 15 minute, seller 1 din aage, max 7 din); dheela (staff 24 ghante aur 2 ghante, seller aur creator 90 din tak).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se (Creator R2). Numbers settings me rahein.

### D-182. Galat password ya code pe rok

- **Faisla:** baar-baar galat password ya code pe rok IP aur account mila ke. Niyam (numbers misaal):
  1. Ek IP se 15 minute me 10 galat koshish: us IP se us account pe 1 ghante ki rok.
  2. Saare IPs mila ke 15 minute me 50 galat: poore account pe 15 minute ki rok.
  3. Rok ke dauraan "password bhool gaye" chalta rahe, aur rok ke dauraan ki koshishein gini na jaayein.
- **Wajah:** Claude ki salah, owner ne maani: andaaza rukta hai, aur koi galat password daal ke asli user (jaise owner ke staff accounts) ko band nahi kar sakta.
- **Chhode vikalp:** sirf account pe rok (rok khud hamle ka hathiyar); account pe koi rok nahi (andaaze pe kam rok).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Bahut IPs wala hamlavar 15 minute ki poori rok tak pahunch sakta hai; ginti Redis me ho to restart pe thodi der shuru se (R-010).

### D-183. Delivery app ka sign-in aur phone

- **Faisla:** delivery partner email aur password se sign-in kare. Partner ka ek manzoor phone (Hub Manager manzoor kare; naya phone = nayi manzoori); session usi phone pe misaal 14 din; authenticator optional; Hub Manager kabhi bhi session band kar sake.
- **Wajah:** Claude ki salah, owner ne maani: offline app (D-042) ke saath chalta hai, phone khone pe Hub Manager turant band kar sakta hai, aur gig partner (D-033) pe roz ka bojh nahi.
- **Chhode vikalp:** har shift authenticator (phone chori = dono factor gaye); bina bandish 30 din ka session (chori ka asar lamba).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Phone ki pehchaan browser me rakhi key se; browser ka data saaf hone pe dobara manzoori. Hub Manager ke kaam me naya phone manzoor karna.

### D-184. Seller app me authenticator kin users pe

- **Faisla:** seller app me authenticator jokhim ke hisaab se zaroori: Account Owner, Finance, aur jis bhi user ko daam, payout ya bank, seller ke staff, ya maal bhejne ka haq ho. Sirf listing content ya reports wale users bina authenticator.
- **Wajah:** Claude ki salah, owner ne maani: jahan seller ka seedha nuksaan ho sakta hai wahan doosra factor, aur content likhne walon pe bojh nahi.
- **Chhode vikalp:** sirf Account Owner aur Finance (daam aur maal bina doosre factor); saare seller users (chhote brand pe bojh).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. D-017 ki misaal (Account Owner, Seller Finance) isse badi list me aati hai. Kisi user ko naya haq milte hi authenticator zaroori ho jaaye.

### D-185. Bade kaamon pe dobara authenticator code

- **Faisla:** sign-in ke baad bhi in kaamon se theek pehle dobara authenticator code (misaal 5 minute ki khidki): role ya grant dena aur hatana; authenticator reset; allowlist badalna (D-133); area ke switches aur live karna; fees, policy ke numbers, HSN table, blocklist aur emails ki chhat badalna; payout "paid"; seema se upar refund ya daawe ki manzoori; data export; seller ka bank badalna; kill switches. Authenticator band karna aur naye recovery codes banana har baar apna alag code maangein.
- **Wajah:** Claude ki salah, owner ne maani: khula chhoda session ya chori hui cookie se sabse bade kaam na hon, aur roz ka kaam na ruke.
- **Chhode vikalp:** staff ke har likhne wale kaam pe (kaam bahut dheema); sirf Master ke kaamon pe (Finance aur Admin ke bade kaam bina code).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Naye bade kaam aane pe list badhani hogi; list ek jagah (code me ek list) rahe.

### D-186. Har app ka apna sign-in

- **Faisla:** har app ka apna sign-in aur apni cookies; ek central sign-in app nahi.
- **Wajah:** Claude ki salah, owner ne maani: owner ke har role ka alag account hai (D-017), to zyadatar ek account ek hi app me jaata hai; central sign-in se bojh kam nahi hota, aur redirect aur code se hamle ke naye raaste khulte.
- **Chhode vikalp:** ek central sign-in app (ek jagah chori = saare apps, banane ka kaam bada); abhi alag aur asli business pe central (baad me badlav ka kaam).
- **Kab dobara khulega:** owner khud khole, jaise asli business pe kai apps wale staff aayen.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. 11 apps alag hosts pe (D-048), to cookies har host ki alag. Password manager se sign-in aasaan.

### D-187. Code wale emails ki seema

- **Faisla:** bina sign-in maange jaane wale code ke emails (sign-in, sign-up, password reset) ki seema (numbers misaal): ek email ko ghante me 5 code (ek IP se unme 3 tak); saare emails mila ke ghante me 30; sign-up ke codes din me 20. Allowlist (D-133) band karte waqt numbers dobara dekhe jaayein.
- **Wajah:** Claude ki salah, owner ne maani: codes maang-maang ke din ki OTP ki jagah (D-142) koi kha na sake, aur sign-up ki baadh me bhi password reset, invite aur security codes ke liye jagah bache.
- **Chhode vikalp:** kada (ek email 3, sab 15, sign-up 10); dheela (ek email 10, sab 60, sign-up 60; ek ghante me OTP ki din ki jagah khatam ho sakti).
- **Kab dobara khulega:** allowlist band karte waqt (asli business).
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Bhaari ghante me asli user ko "thodi der baad koshish karein" ka sandesh. Numbers settings me.

### D-188. Support Agent ki manzoori ki seema

- **Faisla:** Support Agent ek maamle me misaal ₹2,000 tak aur din me kul misaal ₹10,000 tak refund ya daawa khud manzoor kare; usse upar Support Lead (doosra account). Fail hue refund ka staff wala raasta (D-111) hamesha Support Lead aur Finance ki manzoori se.
- **Wajah:** Claude ki salah, owner ne maani: chori hua account ya mili-bhagat ek account se bada nuksaan na kar sake, aur chhote maamle ek hi account se chalein.
- **Chhode vikalp:** koi seema nahi, sirf audit (ek account se bada nuksaan); har insaani faisle pe doosre account ki haan (har chhote maamle pe do accounts ka bojh).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se (Support Desk ka patla hissa, D-105). Bade maamle thodi der se. Goodwill coupon ki seema isi dhaanche pe alag sawal.

### D-189. Payout "paid" do haath se

- **Faisla:** Finance role payout batch banaye, aur Master ka doosra account (D-047) use manzoor kare; ek hi account batch banana aur "paid" mark karna, dono kaam nahi kar sakta.
- **Wajah:** Claude ki salah, owner ne maani: chori hua ek account seller ka paisa "paid" nahi dikha sakta, aur Master ke paas roz ke kaam ka haq nahi aata.
- **Chhode vikalp:** Finance role akela (ek account ka jokhim); sirf Master (D-047 ki soch ke khilaaf).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se (R1 me payout haath se "paid", [PROJECT_PLAN.md](PROJECT_PLAN.md) §1). Owner ke liye har hafte do accounts se kaam. Dono kadam audit me.

### D-190. Seller ka bank khaata badle to

- **Faisla:** seller apna bank ya payout ka khaata badle to dobara authenticator code, purane email aur in-app pe khabar, aur naye khaate pe misaal 72 ghante tak payout nahi; us dauraan Account Owner "ye maine nahi kiya" daba ke badlav rok sake. Asli business pe naye khaate ka pehla payout Seller Ops ki jaanch ke baad bhi.
- **Wajah:** Claude ki salah, owner ne maani: sellers ka paisa platform ke paas rehta hai (D-093); account chori karke bank badalna sabse seedha nuksaan hai, aur rok usse bachati hai.
- **Chhode vikalp:** sirf staff ki jaanch, abhi se (staff ka kaam); koi rok nahi, sirf khabar (chori ka seedha raasta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me design; bank badalne ke baad payout 3 din der se. Staff ki jaanch wala hissa asli business pe.

### D-191. Delivery ke saboot ka samay aur pahunch

- **Faisla:** delivery ki photo aur partner ki location (D-072) delivered se misaal 180 din tak, ya khula daawa, dispute ya chargeback band hone tak (jo baad me ho). Dekhe: daawe pe Support Agent aur Support Lead, aur apne hub ka Hub Manager; partner submit ke baad nahi; customer apni delivery ki photo dekh sake.
- **Wajah:** Claude ki salah, owner ne maani: saboot daawe (D-148), partner ke dispute (D-164) aur chargeback (D-095) tak bachta hai, aur ghar ki photo aur location kam haathon me.
- **Chhode vikalp:** 30 din (baad ka dispute ya chargeback bina saboot); 1 saal (zyada data zyada der).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se; samay ke baad apne aap delete. Chargeback ki asli samay-seema payment gateway ke niyam se pakki karni hai (tathya ki jaanch). Kanooni detail jaanchi nahi (R-004): photo aur location jaise personal data rakhne ka samay.
- **Jod (owner, 2026-11-20, D-250):** samay ke baad photo aur location mitti hain; kanooni rok me sirf unka record (kab, kisne, kis maamle me, hash).

### D-192. Daawe, pickup aur pack ki photos ka samay

- **Faisla:** customer ke daawe ki photos (D-106) aur return pickup ki photo (D-113) maamla band hone ke misaal 180 din baad delete; video misaal 90 din; warehouse pe pack ki photo delivered ke misaal 90 din, ya daawa ho to daawe ke saath. Dekhe: us maamle ka Support staff aur warehouse ka jaanch wala staff.
- **Wajah:** Claude ki salah, owner ne maani: jhagde ke liye saboot bachta hai, aur ghar ya chehre wali photos bina zaroorat lambi nahi rehti.
- **Chhode vikalp:** sab 90 din (lamba jhagda bina saboot); sab 1 saal (zyada storage aur personal data).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se; alag-alag samay ka delete job. Kanooni detail jaanchi nahi (R-004): customer ki photo aur video rakhne ke niyam.
- **Jod (owner, 2026-11-20, D-250):** photos aur video apne samay pe mitein; kanooni rok me sirf unka record (kab, kisne, kis maamle me, hash).

### D-193. Seller aur Beauty Pro ke dastavez

- **Faisla:** pehchaan ke dastavez ka samay aur pahunch. Niyam (numbers misaal):
  1. Reject hui application ke dastavez 30 din baad delete; sirf faisla aur wajah rahe.
  2. Manzoor seller ke KYC dastavez (PAN, GSTIN ka certificate, brand authorisation) account chalne tak, aur band hone ke 3 saal baad delete (kanooni jaanch ke baad number badal sakta hai).
  3. Claims ke saboot (D-100) unki expiry ke 1 saal baad; Beauty Pro ke dastavez (D-069) darje ki muddat ke 1 saal baad.
  4. Dekhe: sirf jaanch wali team (Seller Ops, catalog ki jaanch, Pro ki jaanch) aur Trust & Safety; seller apne dastavez.
- **Wajah:** Claude ki salah, owner ne maani: jaanch, dobara jaanch aur jhagde ke liye dastavez rehte hain, par leak ka bada bhandaar nahi banta.
- **Chhode vikalp:** sab hamesha (leak ka bada bhandaar); jaanch ke baad turant delete (jhagde ya dobara jaanch pe dastavez nahi).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** seller ke liye R1 se, Beauty Pro ke liye R2 se (D-055). Kanooni detail jaanchi nahi (R-004): KYC aur tax ke records kitne din rakhne zaroori hain.
- **Badla (owner, 2026-11-19, D-227):** niyam 2 badla: tax records wale dastavez (GSTIN certificate, TCS ke statements, invoices) 72 mahine (misaal); baaki KYC 3 saal.

### D-194. Audit log aur records ka samay

- **Faisla:** audit log misaal 2 saal (paise ke kaamon ka audit kanooni jaanch ke baad lamba ho sakta hai); sign-in aur security events misaal 1 saal; delete hue account ke bina pehchaan records (invoice, ledger) kanooni samay tak; backups me purana data backup ki umar tak.
- **Wajah:** Claude ki salah, owner ne maani: jaanch ke liye audit bachta hai, par jagah (R-006) aur IP jaisa personal data bina hadd nahi badhta. D-151 ne records ka samay yahin chhoda tha.
- **Chhode vikalp:** sab 400 din (saal bhar baad ki jaanch me kami); audit hamesha (jagah aur personal data badhte rehte).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Audit ke cluster ki 0.5 GB jagah (R-006) ka hisaab architecture me. Kanooni detail jaanchi nahi (R-004): logs rakhne ka samay (CERT-In ke niyam) aur tax records ka samay.
- **Jod (owner, 2026-11-20, D-250):** request logs aur security events apne store me kam se kam 180 din, aur 13 May 2027 (lagbhag) se 1 saal; delete hue data ki kanooni rok D-250 ke niyam se.

### D-195. Push aur email me kitni jaankari

- **Faisla:** browser push me sirf order number aur haalat (misaal "Order 1234: out for delivery"); product ka naam, rakam, address aur delivery code push me kabhi nahi. Email me order ki detail (D-126), par poora address sirf invoice me.
- **Wajah:** Claude ki salah, owner ne maani: push lock screen pe koi bhi dekh sakta hai, kuch beauty aur personal care products niji hote hain, aur delivery code (D-072) saboot hai.
- **Chhode vikalp:** push me product ka naam bhi (niji product lock screen pe); push aur email me poori detail (sabse zyada leak).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Detail ke liye customer ko app kholna padta hai.

### D-196. Backup files encrypted

- **Faisla:** backup command (D-013) apni files ek key se encrypt kare; key password manager me, repo me kabhi nahi; restore command key maange; laptop pe misaal sirf aakhri 3 backups, purane apne aap delete.
- **Wajah:** Claude ki salah, owner ne maani: backup me saara data hai, aur D-013 ke 4 pehre git se bachate hain, laptop chori, malware ya Desktop ke cloud sync se nahi.
- **Chhode vikalp:** bina encryption, sirf disk encryption (laptop pe khula data); encrypted copy alag device pe bhi (owner ne abhi nahi chuni).
- **Kab dobara khulega:** owner khud khole (jaise alag device pe copy chahiye ho).
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se, backup command ke saath. Key kho jaaye to backup bekaar: key ka bachav password manager ke saath. Laptop kharab ho to backup bhi jaata hai.

### D-197. Secrets badalne ka samay

- **Faisla:** secrets (databases ke passwords, payment gateway ki keys, apps se backend ka secret, email ki key, sign-in providers ke secrets, encryption keys) shak ya incident pe turant, tay kram se; baaki saal me ek baar sab; token sign karne wali keys apne aap (misaal har 30 din); asli business pe kisi staff ke jaane pe turant.
- **Wajah:** Claude ki salah, owner ne maani: leak hua secret badalna hi ilaaj hai, par ek insaan ke liye ~20 secrets baar-baar badalna galti ka mauka bhi hai.
- **Chhode vikalp:** har 90 din sab (bahut kaam aur galti ka mauka); sirf incident pe (chupchaap leak kabhi theek nahi hota).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Secrets ki list aur badalne ka kram operations ke doc me (DevOps ke saath). Keys apne aap badlein to purani key thodi der tak jaanch ke liye chalti rahe.

### D-198. Data leak pe users ko khabar

- **Faisla:** personal data ka leak pakka ho to asar wale users ko email aur in-app, misaal 72 ghante ke andar: kya hua, kaunsa data, unhe kya karna hai; site pe ek patti; aur jo sarkari report kanooni jaanch bataye. R1 me iska likha hua kram (runbook).
- **Wajah:** Claude ki salah, owner ne maani: registrations dummy hain par system me asli personal data (owner aur testers ka) hai, aur design asli business jaisa (D-026).
- **Chhode vikalp:** sirf gambhir leak pe khabar (chhota leak chhup jaata); koi khabar nahi (asli business ke liye galat aadat).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se (runbook operations ke doc me). Emails ki chhat (D-142) me jagah chahiye. Kanooni detail jaanchi nahi (R-004): data leak pe users aur sarkari sanstha ko suchna ka samay aur tareeka.
- **Badla (owner, 2026-11-20, D-248):** "72 ghante" ki jagah teen ghadiyaan: users ko leak pakka hote hi bina der; Data Protection Board ko bina der aur 72 ghante me poori report; CERT-In ko 6 ghante me.

### D-199. Staff ka doosra factor

- **Faisla:** R1 me har staff account (staff ke 7 apps) pe password ke saath authenticator app (6 digit code); passkey R2 me ek aur raasta. Asli business pe Master aur Finance pe passkey zaroori karna owner tab tay kare.
- **Wajah:** Claude ki salah, owner ne maani: R1 me kaam kam; domain nahi (D-028) to nakli sign-in page ka jokhim hai, jisse passkey R2 me bachati hai.
- **Chhode vikalp:** R1 se passkey pehla raasta (har app ke alag host pe passkey banane ka kaam zyada); hamesha sirf authenticator (phishing ka jokhim hamesha).
- **Kab dobara khulega:** asli business pe (Master aur Finance pe passkey), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Authenticator app me 50 se zyada entries. Authenticator ke secrets aur passwords ek hi password manager me hon to dono factor ek jaise ho jaate hain: owner ke liye saavdhani.

### D-200. Authenticator kho jaaye to

- **Faisla:** staff ka authenticator kho jaaye to reset ka raasta:
  1. Pehle recovery codes (10, har code ek baar).
  2. Staff account ka reset Master account kare: dobara authenticator code, audit, us account ke saare sessions band, aur user ko email.
  3. Master ka apna reset sirf recovery codes se; wo bhi na hon to owner ke laptop se ek "break-glass" command jo seedha database pe reset kare aur audit me likhe.
- **Wajah:** Claude ki salah, owner ne maani: owner ka phone kho jaaye to bhi accounts wapas milte hain, aur reset ka raasta kabze ka aasaan raasta nahi banta.
- **Chhode vikalp:** ek alag security role sabka reset kare (ek role ke paas sabki chaabi); email code se reset (inbox hi authenticator ban jaata).
- **Kab dobara khulega:** passkey aane pe (D-199), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Recovery codes offline sambhalne hain. Break-glass command ke liye production database ki pahunch laptop pe chahiye (backup command ke liye pehle se, D-013).

### D-201. Staff ko customer ki jaankari

- **Faisla:** staff ko customer ki jaankari kam se kam. Niyam:
  1. Lists me naam ka pehla hissa aur shehar, aadha email, phone ke aakhri 4 ank.
  2. Poori jaankari sirf maamla kholne pe, wajah chun ke; har baar dekhna audit me.
  3. Delivery partner ko sirf apne active parcel ka naam, address aur phone; delivered ke misaal 24 ghante baad chhupa.
  4. Warehouse aur hub ko sirf order number aur label.
- **Wajah:** Claude ki salah, owner ne maani: staff ki lists se customers ka data bahar jaana sabse aasaan raasta hai; sellers ke liye D-143 pehle se tay tha.
- **Chhode vikalp:** support ko hamesha poori (list se poora data bahar ja sakta); jise kaam ho use poori (sabse zyada leak).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Support ko ek click zyada aur audit ka kaam. Kanooni detail jaanchi nahi (R-004): staff ke paas personal data ki pahunch ke niyam.

### D-202. Support customer ban ke nahi

- **Faisla:** support staff customer ka account usi ki nazar se nahi dekhta, aur uske naam se kaam nahi karta; support ki apni screens (order, return aur refund ki haalat) customer jaisa dikhati hain.
- **Wajah:** Claude ki salah, owner ne maani: "customer ki nazar" se staff ke haq aur chhupi jaankari (D-201) dono ka bypass ho jaata.
- **Chhode vikalp:** sirf dekhne wala mode, audit aur khabar ke saath (sirf dekhne me bhi poora data); customer ban ke poora kaam (sabse bada jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me Support Desk ke patle hisse (D-105) me support ki screens.

### D-203. Ek insaan ke kai accounts aur per-customer seemaayein

- **Faisla:** email ke `+` alias wale accounts alag hi rehte hain (D-017), par per-customer seemaon (D-109, D-116, D-156, D-176) ke liye ek jod bhi gina jaata hai. Niyam:
  1. Jod: wahi address (ek roop me karke), wahi payment ki pehchaan (gateway de to), aur wahi browser ki device cookie.
  2. Email ka bina `+` wala roop sirf ek ishara, faisla nahi.
  3. Jod pe apne aap rok sirf tay seemaon (jaise D-109) pe; baaki staff ki review queue me.
- **Wajah:** Claude ki salah, owner ne maani: naye alias se naya account bana ke koi per-customer seema dobara shuru na kar sake, aur owner ke alag accounts (D-017) bhi bane rahein.
- **Chhode vikalp:** email ka ek roop hi ek insaan (owner ke saare customer aliases ek gine jaate); koi jod nahi (har per-customer seema bekaar).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 me D-109 wala jod; baaki seemaon ke saath R2 se. Jod ka data bhi personal data hai. Owner ke apne customer aliases ek hi address pe hon to "pehle order" wali seema saath lagegi: testing me dhyaan. Kanooni detail jaanchi nahi (R-004): device ki pehchaan aur accounts ka jod rakhne ke niyam.
- **Jod (owner, 2026-11-20, D-255):** notice aur Terms me "per-customer seemaayein aur galat istemaal ki rok" ek maqsad ki tarah; device cookie sirf isi kaam ke liye.

### D-204. Khule delivery-pe-UPI orders ki seema

- **Faisla:** ek customer (D-203 ke jod ke saath) ke ek waqt me misaal 2 khule delivery-pe-UPI orders, aur unki kul rakam D-109 ki seema tak.
- **Wajah:** Claude ki salah, owner ne maani: delivery pe UPI me stock delivery tak ruka rehta hai (D-118), to bina payment kai orders se stock roka na ja sake; D-109 sirf rakam aur mana karne ki ginti dekhta tha.
- **Chhode vikalp:** ek waqt me 1 khula order (aur kada); koi alag seema nahi (stock rokne ka raasta khula).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Kabhi asli customer ka teesra order prepaid hi hoga.

### D-205. Goodwill coupon ki seema

- **Faisla:** support ke goodwill coupon (D-177) ki seedhi (numbers misaal): Support Agent ek coupon ₹200 tak, ek customer ko saal me 2 tak; Support Lead ₹1,000 tak; usse upar Head of Operations (D-044); platform ka mahine ka kul goodwill budget ₹10,000.
- **Wajah:** Claude ki salah, owner ne maani: coupon paise jaisa hai, to chori hua account ya mili-bhagat bina seema nuksaan na kare; dhaancha refund ki seema (D-188) jaisa.
- **Chhode vikalp:** koi seema nahi, sirf audit (bada nuksaan ho sakta); sirf Support Lead de (chhote goodwill pe bhi Lead).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se (D-177). Seema aur budget settings me; har coupon audit me.

### D-206. Bina sign-in forms pe bots ki rok

- **Faisla:** "Contact us" (D-161) aur grievance (D-163) jaise bina sign-in wale forms pe CAPTCHA nahi. Rok: pehle form me diye email pe code se pakka karna, ek chhupa "honeypot" field, aur IP aur email pe rate limit. Asli business pe (allowlist band hone pe, D-133) dobara dekhna.
- **Wajah:** Claude ki salah, owner ne maani: allowlist ke rehte itna kaafi hai, aur bahar ki CAPTCHA script se visitors ka data bahar nahi jaata (D-157 ki soch).
- **Chhode vikalp:** free CAPTCHA service (bahar ki script aur data); dono saath (dono ka kaam).
- **Kab dobara khulega:** allowlist band karte waqt (asli business).
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se (grievance ka page R1 me sirf jaankari, D-163). Code ka email D-142 ki chhat me.

### D-207. Sehat ke data ki pahunch

- **Faisla:** sehat se jude data ki pahunch maamle ke hisaab se. Niyam:
  1. Consultation notes (D-025): sirf wo Skin & Hair Expert jisne consult kiya ya jise maamla diya gaya; Support Lead sirf maamla khulne pe, wajah ke saath, audit me; customer apne notes dekhe.
  2. Skin reaction case (D-130): Support Lead aur Skin & Hair Expert; brand ko sirf batch aur bina pehchaan ka saar.
  3. Allergy wali beauty profile (D-165): sirf customer; staff tabhi jab customer khud support me bataye.
- **Wajah:** Claude ki salah, owner ne maani: ye privacy ka sabse gambhir data hai, to kam se kam haath, par customer ki shikayat pe Support kuch dekh sake.
- **Chhode vikalp:** saare Experts aur Support roles (bahut haathon me data); sirf Expert, Support kabhi nahi (shikayat pe Support andha).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se (D-055). D-025 ke "zaroori support roles" ab saaf. Kanooni detail jaanchi nahi (R-004): sehat ke data ki consent aur pahunch ke niyam.

### D-208. Sehat ke data ka samay

- **Faisla:** consultation notes aakhri consult ke misaal 2 saal baad delete; skin reaction case band hone ke misaal 3 saal baad (batch aur recall ka itihaas, D-129); allergy profile jab tak customer na mitaye, aur account delete pe turant.
- **Wajah:** Claude ki salah, owner ne maani: data bina zaroorat lamba nahi rehta, par batch ki dikkat aur recall ka itihaas bachta hai.
- **Chhode vikalp:** sab 1 saal (batch ka itihaas kho sakta); sab account delete tak (bina zaroorat lamba).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R2 se; alag-alag samay ka delete job. Kanooni detail jaanchi nahi (R-004): cosmetics ke side-effect ke records aur sehat ke data rakhne ka samay.
- **Jod (owner, 2026-11-20, D-250):** delete pe data app se turant hat-ta hai, phir kanooni rok ke niyam se.

### D-209. Security report docs me kaise aaye

- **Faisla:** Security Architect ki report ke niyam, threats aur risks area ke hisaab se batches me aate hain. Niyam:
  1. Claude har area (edge aur hosting, sign-in, sessions, authorization aur sellers ki deewar, checkout aur paisa, files aur personal data, data stores aur services, export, audit, logs aur DevOps, R2 ke hisse) ke niyam tay faislon se mila ke SR-002 se aage, us area ke threats aur risks ke saath, ek sawal me rakhe.
  2. Owner har batch pe haan ya badlav de; haan ke baad hi [security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md), [security/THREAT_MODEL.md](security/THREAT_MODEL.md) aur [RISKS.md](RISKS.md) me.
  3. Tay faislon pe dhyaan ke points apne area ke batch me; jo pehle se kisi faisle me sambhal gaye, unka sirf hawala.
  4. Report ki "sirf jaanch" wali technical cheezein Claude khud saboot ke saath jaanche ([RISKS.md](RISKS.md) §2 jaisa); kanooni wali kanooni jaanch (R-004) ke liye.
- **Wajah:** Claude ki salah, owner ne maani: har batch itni chhoti ki padhi ja sake, aur har niyam faislon se mila hua rahe.
- **Chhode vikalp:** ek badi batch (padhna mushkil, galti chhoot sakti); har niyam alag sawal (bahut lamba); pehle se haan aur seedha docs me (galat niyam docs me aa sakta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** lagbhag 9 batches. Report ke IDs (threats, niyam, risks) naye docs me nahi jaate; har cheez naye number (SR-xxx, R-xxx) aur naye vakya me.

### D-210. Security batch 1: edge aur hosting

- **Faisla:** edge aur hosting ke niyam SR-002 se SR-010 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)), unke 7 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.1), aur risks R-015 (alag WAF ya DDoS ki suraksha nahi) aur R-016 (payment page ki bahar ki script) `Maana` ([RISKS.md](RISKS.md)). Niyamon ke numbers misaal hain aur settings me rahenge.
- **Wajah:** Claude ki salah, owner ne maani: har request ka pehla pehra (backend ka seedha raasta band, asli client IP, cache, headers, seemaayein, rate limits, kill switches) pehle din se.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (aage ka design bina edge ke pehre ke).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. SR-002 aur SR-003 ka tareeka Vercel aur Render ke headers ki jaanch pe tika hai ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2).

### D-211. Security batch 2: sign-in

- **Faisla:** sign-in ke niyam SR-011 se SR-026 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)), unke 15 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.2), aur risks R-017 (domain ke bina nakli sign-in pages) aur R-018 (customer ka account inbox jitna surakshit) `Maana` ([RISKS.md](RISKS.md)). D-021 ka "authenticator laga ho to email code ke baad bhi" ab pakka (SR-015). Numbers misaal hain aur settings me rahenge.
- **Wajah:** Claude ki salah, owner ne maani: sign-in ke tay faisle (D-021, D-133, D-182 se D-187, D-199, D-200) jaanchne layak niyamon me, aur domain ke bina nakli page ke jokhim ke saath.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (sign-in ka design bina pakke niyam ke).
- **Kab dobara khulega:** passkey aane pe (D-199), asli naap ke baad numbers, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Leak hue passwords ki free API ka chunaav aur social providers ke verified email ki jaanch technical charcha me.

### D-212. Security batch 3: sessions aur tokens

- **Faisla:** sessions aur tokens ke niyam SR-027 se SR-031 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)), unke 6 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.3), aur [RISKS.md](RISKS.md) ke R-010 me jod: sessions aur unke band hone ka sach database me, aur rate limits ki ginti restart ke baad thodi der shuru se, ye maana. Numbers misaal hain aur settings me rahenge.
- **Wajah:** Claude ki salah, owner ne maani: session ki umar (D-180, D-181) aur har app ki apni cookies (D-186) ke tay faisle jaanchne layak niyamon me; band hua session Redis restart ke baad bhi band rahe.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (sessions ka design bina pakke niyam ke).
- **Kab dobara khulega:** asli naap ke baad numbers, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Refresh cookie `__Secure-` prefix ke saath sign-in wale path pe, kyunki `__Host-` me path `/` hi ho sakta hai.

### D-213. Security batch 4: authorization aur sellers ki deewar

- **Faisla:** authorization aur sellers ki deewar ke niyam SR-032 se SR-039 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)) aur unke 7 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.4). Is batch me naya risk nahi.
- **Wajah:** Claude ki salah, owner ne maani: BOLA aur sellers ke beech ka pehra pehle din se, aur kaam ke bantwara ke tay faisle (D-084, D-146, D-147, D-188, D-189) code ke pakke checks me.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (authorization ka design bina pakke niyam ke).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Har route aur actor ka matrix test contracts se (SR-032); QA ke test plan me.

### D-214. Security batch 5: catalog, checkout aur paisa

- **Faisla:** catalog, checkout aur paise ke niyam SR-040 se SR-053 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)) aur unke 14 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.5). Is batch me naya risk nahi. Numbers misaal hain aur settings me rahenge.
- **Wajah:** Claude ki salah, owner ne maani: daam, stock, payment, refund, seema aur bank badlav ke tay faisle (D-061, D-087, D-091, D-109, D-111, D-118, D-188 se D-190, D-204, D-205) code ke pakke pehron me, kyunki paise ka seedha nuksaan yahin hota hai.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (checkout aur finance ka design bina pakke niyam ke).
- **Kab dobara khulega:** asli naap ke baad numbers, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se (goodwill R2). Checkout ka hisaab kai services ke data se banta hai (D-016 niyam 9); services ke beech ka tareeka architecture me.

### D-215. Security batch 6: delivery, daawe aur reviews

- **Faisla:** delivery, daawe aur reviews ke niyam SR-054 se SR-060 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)), unke 9 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.6), aur risk R-019 (delivery partner ke phone pe offline data) bachav ke saath `Khula` ([RISKS.md](RISKS.md)). Numbers misaal hain aur settings me rahenge.
- **Wajah:** Claude ki salah, owner ne maani: "parcel nahi mila" ka faisla saboot se hota hai (D-072, D-148), to saboot jaali na ho sake; jhoothe daawe, nakli reviews aur jhoothi reports ke tay faislon (D-116, D-135, D-136, D-156) ko code ke pehre.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (delivery aur daawon ka design bina pakke niyam ke).
- **Kab dobara khulega:** asli naap ke baad numbers, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se (kai accounts ke review signals R2). Browser me gallery ki photo poori tarah nahi rukti; ye seema maani, hash aur location ke nishaan se kam. Delivery code confirmation email me hai (D-126), par sirf "out for delivery" aur usi partner pe chalta hai (SR-054).

### D-216. Security batch 7: files aur personal data

- **Faisla:** files aur personal data ke niyam SR-061 se SR-067 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)), unke 8 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.7), aur risk R-020 (uploads ki malware jaanch nahi) `Maana` ([RISKS.md](RISKS.md)). Numbers misaal hain aur settings me rahenge.
- **Wajah:** Claude ki salah, owner ne maani: ek bura file ek process wale backend (D-049) tak na pahunche, private media leak na ho, aur data ke samay (D-191 se D-194, D-208) aur account delete (D-151) ke faisle chalane wale niyam hon.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (uploads aur data ka design bina pakke niyam ke).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, asli naap ke baad numbers, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se (sehat ka data R2). Images ka dobara encode aur encryption CPU aur memory lete hain (R-007). Kanooni detail jaanchi nahi (R-004): KYC me Aadhaar ya doosre ID ke niyam, aur personal data ke delete ke niyam.
- **Jod (owner, 2026-11-20, D-255):** upload form pe "Aadhaar ki copy mat bhejein"; galti se aayi copy reject aur turant delete.

### D-217. Security batch 8: data stores, services aur khabrein

- **Faisla:** data stores, services aur khabron ke niyam SR-068 se SR-074 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)), unke 9 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.8), aur risks R-021 (ek process me saari services) aur R-022 (databases ka network khula ho sakta) `Maana` ([RISKS.md](RISKS.md)).
- **Wajah:** Claude ki salah, owner ne maani: har service ka apna database aur user (D-011, D-050) code ke pehre se bhi alag rahe, kyunki Render pe process ki deewar nahi (D-049, D-056); emails aur push me kam se kam jaankari (D-195).
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (services aur khabron ka design bina pakke niyam ke).
- **Kab dobara khulega:** providers ki network allowlist ki jaanch ke baad (R-022), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Service ki deewar ke lint aur dependency rules architecture aur QA ke saath. Break-glass command (D-200) bhi production database tak judne wala ek tay raasta hai.

### D-218. Security batch 9: export, audit, logs aur DevOps

- **Faisla:** export, audit, logs aur DevOps ke niyam SR-075 se SR-084 ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)), unke 10 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.9), aur risks ([RISKS.md](RISKS.md)): R-023 (laptop aur providers ke accounts), R-024 (seemit logs aur alerts) aur R-025 (bahar ki jaanch nahi) `Maana`; R-026 (supply chain) aur R-027 (public repo) bachav ke saath `Khula`. D-144 ke export pe 5,000 rows se upar owner ko alert. Numbers misaal hain aur settings me rahenge.
- **Wajah:** Claude ki salah, owner ne maani: ek insaan aur free tier pe hamla der se pakda ja sakta hai, to audit, alerts aur likha hua kram (D-198) pehle se; repo public hai aur owner ka laptop aur providers ke accounts poore system ki chaabi hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (operations aur incident ka design bina pakke niyam ke).
- **Kab dobara khulega:** asli business se pehle (bahar ki jaanch, R-025), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Secrets ki list, badalne ka kram aur incident ka kram operations ke doc me (DevOps ke saath). Kanooni detail jaanchi nahi (R-004): logs rakhne aur incident ki report ke niyam (jaise CERT-In), aur privacy page me backups ka zikr.

### D-219. Security batch 10: R2 ke hisse aur invoice ki copy

- **Faisla:** R2 ke niyam SR-085 (points, coupons aur gift cards), SR-086 (Meet link aur Advisor ke links) aur SR-087 (bina sign-in forms), aur R1 ka SR-088: seller ko invoice ki copy sirf ek-ek karke download, har download audit me, bulk export me kabhi nahi ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)); unke 5 threats ([security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.9 aur §1.10). Is batch ke saath Security Architect ke pehle run ki saari batches (D-210 se D-219) poori.
- **Wajah:** Claude ki salah, owner ne maani: paise jaise R2 ke hisse (D-102, D-174, D-176, D-179) aur Meet link (D-025) ke pehre design me pehle se; invoice ki copy wala dhyaan point (D-143) kisi batch me nahi aaya tha.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (R2 ke niyam baad me).
- **Kab dobara khulega:** kanooni jaanch (R-004) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** SR-088 R1 se, baaki R2 se. Doosra security run architecture ke baad ke faislon ka review karega, aur OWASP ke naye versions se milaan bhi. Kanooni detail jaanchi nahi (R-004): invoice ki copy pe customer ka naam aur address zaroori hai ya nahi; points aur gift cards ke prepaid niyam.

### D-220. Kanooni jaanch ke nateeje docs me kaise aayein

- **Faisla:** kanooni jaanch (R-004) ke pehle run ke nateeje is tareeke se aate hain. Niyam:
  1. **Asar ke sawal:** tay faislon pe asar ke points owner ke sawal ban ke aate hain, vikalp aur salah ke saath, discovery ke niyam se: jo kisi khule sawal pe tike nahi wo ek saath, jude hue ek group me. Jawab se naya D-xxx, aur jahan faisla badle wahan "badla" line (D-018).
  2. **Area batches:** baaki nateeje [COMPLIANCE.md](COMPLIANCE.md) me 4 batches me (tax; Legal Metrology; cosmetics kanoon; e-commerce aur consumer kanoon). Har batch ek sawal (maano, badlav ke saath maano, ya roko), D-209 jaisa. Har row naya number (CL-001 se) aur naye vakya me, COMPLIANCE ke format me, saath me source aur uski tareekh.
  3. **Aadha jaancha:** ye points isi status ke saath COMPLIANCE me aate hain. Jab primary source khule, Claude khud jaanch ke status badle.
  4. **DECISIONS ki "jaanchi nahi" lines** jaisi hain waisi rehti hain, kyunki lawyer se ab bhi nahi jaancha (R-004); §0 me ek line ki public source se milaan COMPLIANCE me hai.
  5. Report ke IDs naye docs me nahi jaate; har cheez naye number aur naye vakya me.
- **Wajah:** Claude ki salah, owner ne maani: pehle faisle saaf hote hain, phir COMPLIANCE unhi faislon ke hisaab se likha jaata hai, to dobara badalna nahi padta; har batch itni chhoti ki padhi ja sake.
- **Chhode vikalp:** ek badi batch (padhna mushkil, faisle aur COMPLIANCE ulajh sakte); pehle se haan aur seedha COMPLIANCE me (galat ya adhoori kanooni baat docs me aa sakti).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** sawal me "15 asar ke points" likha tha; report me asal me 29 hain (Claude ki ginti ki galti; tareeka wahi). Sabse zyada jokhim wale pehle aate hain. Kanooni detail jaanchi nahi (R-004): koi nateeja lawyer se nahi jaancha.
- **Badla (owner, 2026-11-20, D-257):** niyam 4: "jaanchi nahi" lines tab tak jaisi hain jab tak Lawyer ya CA agent (D-257) us point ko na dekhe; dekhne aur owner ki haan ke baad "Lawyer ne jaancha" ya "CA ne jaancha".

### D-221. Return ki muddatein aur kanoon

- **Faisla:** return ki muddatein likhi hoti hain, aur kharab maal pe lambi. Niyam:
  1. Har muddat invoice, order page aur return policy page pe likhi ho.
  2. Kharab maal, nakli ka shak, aur galat item, shade ya size: 30 din (misaal) tak return.
  3. Dikhne wali galti (toota, leak, pighla, item kam): 48 ghante saboot ka niyam. 48 ghante ke andar daawa photo se seedha; baad ka daawa bhi liya jaata hai, par staff ki zyada jaanch ke saath, seedha mana nahi.
  4. Man badla: 7 din (misaal), jaisa D-080 me.
  5. Muddat ke baad bhi support ka raasta: jaanch, seedha mana nahi; batch ki dikkat pe recall (D-129).
- **Wajah:** Claude ki salah, owner ne maani: kanoon ka 30 din ka default aur E-commerce rules ka rule 6(3) dono sambhal jaate hain, aur 48 ghante ka niyam saboot ke liye bana rehta hai.
- **Chhode vikalp:** sirf muddatein likh do, numbers waise hi (rule 6(3) aur kam din ka jokhim); sab wajahon pe 30 din (man badle pe bhi; hygiene aur seller ke paise pe bojh).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-080 niyam 1, 2 aur 4 badle. Seller ke payout (D-081) pe 30 din ka asar finance ki charcha me. Kanooni detail jaanchi nahi (R-004): rule 6(3) aur Consumer Protection Act s.2(47)(viii) public source se mile, lawyer se nahi.

### D-222. Der se delivery pe return

- **Faisla:** "der se pahuncha" return ki ek wajah hai. Niyam:
  1. "Der" = dikhaye vaade ki tareekh (D-117) ke baad.
  2. Door pe lene se mana: poora refund, delivery fee samet.
  3. Lene ke baad: 7 din (misaal) me return, customer pe return ka koi kharcha nahi; band maal ki shart (D-079) wahi.
  4. Force majeure (baadh, band, hadtaal): staff flag lagaye, wajah ke saath; customer ko wajah dikhe, tab ye haq nahi.
  5. Der ka kharcha (wapsi, fee) platform ka, seller ka nahi.
- **Wajah:** Claude ki salah, owner ne maani: kanoon ka haq poora milta hai, aur kharcha usi pe jiski der hai (delivery hamari, D-014).
- **Chhode vikalp:** sirf door pe mana (lene ke baad raasta nahi); jaisa hai, sirf khabar (rule 6(3) se takrav ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-117 niyam 4 badla, D-079 ki wajahon me jod. R1 me (D-055 me jod). Kanooni detail jaanchi nahi (R-004): rule 6(3) public source se mila, lawyer se nahi.

### D-223. Pichhle 30 din ka sabse kam daam

- **Faisla:** jahan bhi kata MRP ya "% off" dikhe, saath me "pichhle 30 din ka sabse kam daam", R1 se. Itihaas 30 din se kam ho (naya product) to jitne din ka hai, utne din ka likh ke.
- **Wajah:** Claude ki salah, owner ne maani: data D-061 me hai, ek hi display ka niyam banta hai, aur 2027 ke niyam se pehle badlav ka kaam nahi bachta.
- **Chhode vikalp:** jaisa hai, 2027 se pehle badlav (design aur tests dobara); "% off" hatao (customer ko bachat nahi dikhti).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-120 niyam 3 badla: ab R1 se aur har discount pe, sirf "sale" label pe nahi. R1 me (D-055 me jod). Kanooni detail jaanchi nahi (R-004): E-commerce rules ka 2026 ka badlav sirf secondary source se mila; kata MRP "price reduction" ka daawa hai ya nahi, pakka nahi.

### D-224. Test wale claims ka saboot

- **Faisla:** claims do hisson me. Niyam:
  1. Ghoshna wale (jaise vegan, fragrance-free): seller ki ghoshna, jaisa D-100 me.
  2. Test wale (dermatologically tested, clinically proven, non-comedogenic, hypoallergenic, SPF aur PA): R1 se hi saboot (test report, dummy, D-026) ke saath; bina saboot wo claim chuna nahi ja sakta.
  3. Saboot ki jaanch SPF wale raaste se (D-100 niyam 3).
- **Wajah:** Claude ki salah, owner ne maani: SPF ka saboot wala raasta R1 me ban hi raha hai, aur galat daawa filters tak nahi pahunchta.
- **Chhode vikalp:** test wale claims R1 me list se bahar (kam claims aur filters); jaisa hai (unfair trade practice ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-100 niyam 5 badla. R1 me (D-055 me jod). Kanooni detail jaanchi nahi (R-004): Consumer Protection Act s.2(47)(i)(g) public source se mila, lawyer se nahi.

### D-225. Account delete aur tax archive

- **Faisla:** account delete pe jaari invoice nahi badalta. Niyam:
  1. Jaari invoice aur credit note ki asli copy (naam aur pata samet) ek alag, kam pahunch wale tax archive me, 72 mahine (misaal) tak, aur koi jhagda chale to uske khatam hone tak, bina badlav.
  2. Archive sirf finance ka role dekhe, har dekhna audit me.
  3. App ki baaki jagah (profile, orders ki list, reports, ledger ke views) se pehchaan hat jaati hai.
  4. Samay poora hone pe archive se bhi delete.
- **Wajah:** Claude ki salah, owner ne maani: tax record nahi badalta, aur personal data sirf ek band jagah pe, tay samay tak.
- **Chhode vikalp:** chhote invoice pe naam hi na chhaapo (do tarah ka niyam, archive phir bhi chahiye); invoice me bhi naam aur pata hata do (tax record badalne ka jokhim).
- **Kab dobara khulega:** personal data ki kanooni jaanch (doosra run) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-151 niyam 1 badla. R1 me (D-055 me jod). Archive ki pahunch aur audit security docs me. Kanooni detail jaanchi nahi (R-004): CGST Act s.36 aur rule 46 public source se mile (kuch hissa secondary); personal data wala hissa doosre run me.
- **Jod (D-280, 2026-11-20):** records ke samay ki do classes: platform ke apne books 8 financial years, sellers ke tax documents 72 mahine (misaal).

### D-226. Invoice pe customer ka naam aur pata

- **Faisla:** invoice pe customer ki jaankari rakam ke hisaab se. Niyam:
  1. ₹50,000 se kam: invoice pe customer ka state (aur shehar ya pincode); naam aur pata sirf customer chahe to.
  2. ₹50,000 ya zyada: naam aur pata invoice pe, aur seller ki copy me bhi.
  3. Seller ki copy ka niyam (SR-088: ek-ek karke download, audit) waisa hi.
- **Wajah:** Claude ki salah, owner ne maani: kanoon jitna maangta hai utna hi, aur D-143 ka "kam personal data" bana rehta hai.
- **Chhode vikalp:** har invoice pe naam aur pata (personal data zyada haathon me); R1 me ₹50,000 se kam ki cart seema (bade orders ruk sakte).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-143 niyam 3 ka saaf roop. Kanooni detail jaanchi nahi (R-004): CGST rules ka rule 46 public source se mila, lawyer se nahi.

### D-227. Seller ke tax wale dastavez

- **Faisla:** seller ke dastavez ka samay unke kism se: tax records ka hissa (GSTIN certificate, TCS ke statements, invoices) 72 mahine (misaal); baaki KYC (PAN ki copy, brand authorisation) 3 saal, jaisa D-193 me. Pakka number personal data ki kanooni jaanch (doosra run) ke baad.
- **Wajah:** Claude ki salah, owner ne maani: tax ke dastavez kanoon jitna rehte hain, baaki jaldi hatte hain.
- **Chhode vikalp:** sab 72 mahine (zyada personal data zyada der tak); sab 3 saal (tax records jaldi hatne ka jokhim).
- **Kab dobara khulega:** personal data ki kanooni jaanch (doosra run) ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-193 niyam 2 badla. Kanooni detail jaanchi nahi (R-004): CGST Act s.36 public source se mila, lawyer se nahi.
- **Jod (D-280, 2026-11-20):** records ke samay ki do classes: platform ke apne books 8 financial years, sellers ke tax documents 72 mahine (misaal).

### D-228. Kit aur combo pe GST

- **Faisla:** kit aur combo pe GST is tarah. Niyam:
  1. Brand ka kit (R1): listing pe kit ki cheezon ke rates me se sabse zyada wala default; seller badle to wajah ke saath, staff jaanche.
  2. Combo (R2): shuru hone se pehle CA se tay ho ki ek daam = mixed supply (sabse zyada rate), ya har cheez ka daam alag dikha ke alag supplies. Tab tak D-088 niyam 3 ka "daam baantna" sirf design me, laagu nahi.
- **Wajah:** Claude ki salah, owner ne maani: R1 ka kit kanoon ke saath seedha chalta hai, aur combo R2 me hai, to CA ki salah ke liye samay hai.
- **Chhode vikalp:** combo me har cheez ka daam alag (ek daam wala combo nahi); jaisa hai (galat tax ka jokhim).
- **Kab dobara khulega:** CA ki salah aane pe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-088 niyam 3 badla. Kanooni detail jaanchi nahi (R-004): CGST Act s.8(b) public source se mila; CA aur lawyer se nahi.
- **Jod (D-278, 2026-11-20):** combo aur shart wale gift ka tareeka tay: har cheez apne daam aur rate pe, agar alag se bhi bikti ho (D-278).

### D-229. Free sample aur shart wala gift

- **Faisla:** do tarah. Niyam:
  1. Bina shart ka sample (brand ki marzi se, kisi kharid ki shart ke bina): tax invoice ke bahar, packing slip pe "free sample, not for sale".
  2. Shart wala gift ("X kharido to Y free"): R2 me bhi tab tak nahi jab tak CA se invoice ka tareeka tay na ho.
- **Wajah:** Claude ki salah, owner ne maani: sample ka aam tareeka chalta rehta hai, aur shart wala gift tabhi jab tax ka tareeka pakka ho.
- **Chhode vikalp:** shart wala gift bhi, daam ka hissa baant ke, bina CA ke (galat ho sakta); jaisa hai, ₹0 ki line (galat invoice ka jokhim).
- **Kab dobara khulega:** CA ki salah aane pe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-121 niyam 2 badla. Kanooni detail jaanchi nahi (R-004): CBIC circular 92/11/2019 sirf secondary source se.
- **Jod (D-278, 2026-11-20):** shart wale gift ka invoice D-278 ke niyam se.

### D-230. Platform ka barcode label kahan

- **Faisla:** platform ka barcode label (D-097) pack ki khaali jagah pe, ya pack ke bahar ke polybag ya sleeve pe; khaali jagah na ho to polybag. Niyam:
  1. Kabhi batch, expiry, MRP, ingredients ya kisi bhi likhawat ke upar nahi.
  2. Receiving pe label lagne ke baad photo; Warehouse app me jaanch ka kadam.
- **Wajah:** Claude ki salah, owner ne maani: pack ki koi likhawat nahi dhakti, aur photo se saboot rehta hai.
- **Chhode vikalp:** hamesha polybag (kharcha aur plastic); sirf bin pe label (unit ka scan nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-097 me jod. Kanooni detail jaanchi nahi (R-004): Cosmetics Rules rule 35 public source se mila, lawyer se nahi.

### D-231. Tax ghatne pe revised MRP

- **Faisla:** batch pe "revised MRP" ka field. Niyam:
  1. Batch pe optional "revised MRP (tax badlav)", saboot ke saath (manufacturer ki suchna ya naya sticker); staff jaanche.
  2. Revised MRP ho to site ka MRP, daam ki seema (D-061 niyam 1), "% off" (D-120), pichhle 30 din ka daam (D-223) aur invoice usi se.
  3. Seller ka daam revised MRP se upar ho to us batch ki bikri ruke aur seller ko alert (D-064 niyam 2 jaisa).
- **Wajah:** Claude ki salah, owner ne maani: ek field se kanoon ka niyam sambhal jaata hai, aur daam ke baaki niyam usi pe chalte hain.
- **Chhode vikalp:** naya batch maan ke dobara receiving (stock ki ginti me ulajh); jaisa hai (naye MRP se zyada daam ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-061 aur D-064 me jod. Kanooni detail jaanchi nahi (R-004): Legal Metrology (Packaged Commodities) Rules rule 18(3) public source se mila; 2025 ki MRP sticker wali chhoot sirf secondary source se.

### D-232. "Use before" aur "expiry" ka din

- **Faisla:** batch pe expiry ka roop. Niyam:
  1. Receiving pe batch pe roop: "Use before" ya "Expiry", pack jaisa.
  2. System ka "aakhri din" usi se: use before = mahine ka pehla din; expiry = mahine ka aakhri din.
  3. Seemaayein (D-062, D-082) isi aakhri din se gini jaati hain.
  4. Customer ko pack jaisa text dikhta hai (D-067).
- **Wajah:** Claude ki salah, owner ne maani: har pack ka sahi din, aur customer ko wahi jo pack pe hai.
- **Chhode vikalp:** hamesha mahine ka pehla din ("expiry" wale packs ki bikri ek mahina pehle band); jaisa hai (ek mahine ka galat hisaab).
- **Kab dobara khulega:** kanooni jaanch primary source se kuch aur bataye, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-062 aur D-082 me jod. Kanooni detail jaanchi nahi (R-004): Cosmetics Rules ka 2025 ka badlav sirf secondary source se.

### D-233. Apne brand ka naam

- **Faisla:** apne brand aur uski dummy company (D-031) ka naam "Beautinique" se nahi milta.
- **Wajah:** Claude ki salah, owner ne maani: apna brand pehle se alag company hai, aur alag naam se 2027 ke "platform ke naam jaisa seller" wale niyam ka alag consent ka kaam nahi bachta; D-166 jaisa hai waisa.
- **Chhode vikalp:** naam platform jaisa, aur sujhaav me alag opt-in (ek aur consent); jaisa hai (2027 se takrav ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-031 me jod. Dummy company aur brand ka naam D-145 niyam 7 ki dummy list me. Kanooni detail jaanchi nahi (R-004): E-commerce rules ka 2026 ka badlav (rule 5(6)) sirf secondary source se.
- **Jod (owner, 2026-11-19, D-243):** naam: brand "Unibelle", seller company "Unibelle Cosmetics Pvt Ltd"; platform se alag, to ye faisla laagu.

### D-234. Chhote packs pe batch na ho to

- **Faisla:** platform ka batch id. Niyam:
  1. Listing pe "pack pe batch nahi" sirf do maamlon me (10 g ya 25 ml tak ka pack, ya soap); staff jaanche.
  2. Receiving pe platform ka batch id: receiving lot + banne ka mahina ya expiry.
  3. Daawe (D-106) aur pickup (D-113) me batch ki photo ki jagah pack aur label ki photo.
- **Wajah:** Claude ki salah, owner ne maani: minis aur soap jaise products bhi aa paate hain, aur batch ka record platform ke id se bana rehta hai.
- **Chhode vikalp:** batch zaroori (minis, samples aur soap bahar); jaisa hai (daawe aur pickup atak jaate).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-064, D-106 aur D-113 me jod. Kanooni detail jaanchi nahi (R-004): Cosmetics Rules rule 34(2)(a) public source se mila, lawyer se nahi.

### D-235. Chhote packs ke label pe ingredients na hon to

- **Faisla:** label pe ingredients na hon (60 ml ya 30 g tak ke packs) to bahar ke carton ki photo, ya brand ki product specification (dummy, D-026); staff usi se milata hai. Product page pe poori list waise hi.
- **Wajah:** Claude ki salah, owner ne maani: ingredients ka saboot bana rehta hai, aur chhote packs bhi aa paate hain.
- **Chhode vikalp:** sirf seller ki ghoshna (galat allergen chetavni ka jokhim); label photo zaroori (chhote packs bahar).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-099 me jod. Kanooni detail jaanchi nahi (R-004): Cosmetics Rules rule 34(7) public source se mila, lawyer se nahi.

### D-236. Bahut chhote packs aur MRP

- **Faisla:** 10 g ya 10 ml tak ke packs tabhi list hote hain jab pack pe MRP chhapa ho; baaki daam ke niyam jaise hain.
- **Wajah:** Claude ki salah, owner ne maani: ek saral niyam, aur MRP wale minis aa paate hain.
- **Chhode vikalp:** "reference price" ka field (MRP ke bina daam ki seema kamzor); R1 me aise sab packs bahar.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-061 me jod. Kanooni detail jaanchi nahi (R-004): Legal Metrology ki chhote packs wali chhoot public source se mili, lawyer se nahi.

### D-237. Grievance Officer aur nodal person

- **Faisla:** Grievance Officer aur nodal person apne staff ke roles hain, sarkari log nahi. Unki jaankari (naam, designation, contact) dummy nahi hoti; wo us staff ki asli jaankari hai jiske paas role hai.
- **Wajah:** owner: ye dono apne staff ke roles hain; pehle inhe sarkari log samjha tha, isliye dummy kaha tha.
- **Chhode vikalp:** Claude ki salah: demo me "Dummy Grievance Officer" jaisa naam, "DUMMY" badge ke saath; sirf role ka naam; insaan jaisa banawati naam.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah nahi maani.
- **Asar (Claude):** D-145 niyam 4 badla; D-163 ki "officer ki jaankari dummy" wali baat bhi badli. Roles ki list (D-017) me Grievance Officer (D-163 niyam 5) ke saath Nodal Officer judta hai, alag account pe. Page pe naam, designation aur contact role wale staff account se aate hain, to role kisi aur ko diya jaaye to page apne aap badle. Abhi saare staff accounts owner ke hain (D-017), to live site pe owner ki di hui jaankari public dikhegi. Repo me koi asli naam nahi (public repo niyam): ye sirf database me. Kanooni detail jaanchi nahi (R-004): E-commerce rules rule 4(1) aur 4(4) public source se mile, lawyer se nahi.
- **Jod (owner, 2026-11-20, D-253):** Grievance Officer hi personal data ke sawalon ka sampark (DPDP Rules ka rule 9): contact website pe, aur data ke haq ke har jawab me.

### D-238. Seller ki jaankari aur seller pe shikayat

- **Faisla:** seller ka block aur ek hi shikayat ki seedhi. Niyam:
  1. Product page pe "Sold by" ke saath seller ka business naam, pata, customer care contact aur seller ka grievance officer. Dummy seller pe dummy jaankari ("DUMMY" badge); jahan kaam apna role karta hai, wahan dummy nahi (D-241). Ye L2: iske bina seller live nahi.
  2. Seller ke products ki shikayat bhi platform ki usi seedhi (D-163) me; seller ko ticket dikhe aur wo jawab de, timers wahi.
  3. Receipt (email aur in-app) me shikayat ka poora text.
- **Wajah:** Claude ki salah, owner ne maani: customer ko pata rehta hai ki maal kisne becha, aur har shikayat ek hi jagah, ek hi timers se.
- **Chhode vikalp:** sirf seller ka naam aur pata, seller ka grievance officer nahi (kanoon ka seller wala hissa adhoora); jaisa hai.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-134 me naya row aur D-163 me jod. Seller ka grievance officer seller ki apni jaankari hai. R1 ka doosra brand dummy hai, to uska dummy. Apna brand dummy company hai par use apne roles chalate hain (Own-Brand Manager, D-031), to Claude ki samajh me D-241 se uske grievance officer ka bhi apna staff role banta hai; owner chahe to badle. Kanooni detail jaanchi nahi (R-004): rules 5(3)(a), 6(4), 6(5) public source se mile; receipt me copy wala niyam sirf secondary source se.

### D-239. Tax ke chhote sudhaar

- **Faisla:** ye sudhaar maane gaye:
  1. **HSN aur rate (D-086):** table ki row = HSN + description ki shart + rate + tareekh; seller row chune, staff jaanche.
  2. **Invoice kab (D-041):** invoice pack ya dispatch ke scan pe; pack se pehle cancel ho to invoice nahi; baad me cancel ya return pe credit note.
  3. **Delivery fee ka GST (D-107):** fee ka SAC aur rate CA se tay; rate table me tareekh ke saath.
  4. **TDS ka pal (D-081):** income-tax TDS seller ke ledger me pehle credit pe (ya payment pe, jo pehle ho); return pe ulat ka niyam CA se.
  5. **Doosre state ka GSTIN (D-092, R2):** checkout pe state code ka milaan aur saaf chetavni ki tax credit shayad na mile.
  6. **D-134 me do rows:** e-invoice ka field (L1) aur har warehouse state me TCS registration ka field (L1).
- **Wajah:** Claude ki salah, owner ne maani: kanooni jaanch ke chhote nateeje tay faislon me seedhe jud jaate hain.
- **Chhode vikalp:** badlav ke saath maanna; abhi rokna (galat tax ke jokhim bache rehte).
- **Kab dobara khulega:** CA ki salah aane pe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-041, D-081, D-086, D-092, D-107 aur D-134 me jod. Kanooni detail jaanchi nahi (R-004): HSN aur s.31 public source se mile; credit note, delivery fee ka naya niyam, TDS, B2B tax credit aur e-invoice ki seema sirf secondary source se.

### D-240. Listing, pages aur compliance ke chhote sudhaar

- **Faisla:** ye sudhaar maane gaye:
  1. **Country of origin (D-138):** filter ke saath sort me bhi, aur search me country ka naam.
  2. **Blocklist (D-132):** do hisse: drug ingredients (D-128) aur "cosmetic me mana" ingredients (IS 4707 Part 2 ki list); har entry pe source.
  3. **Seller ka undertaking (D-098):** seller agreement me content sahi hone ka undertaking, aur har listing submit pe checkbox, pehle se tick nahi.
  4. **Legal pages (D-150):** "Payments" (payment ke tareeke, fees, charge-back) aur "Kram kaise" (search aur sujhaav ke mukhya gun, saral shabdon me) pages bhi.
  5. **Recall ke emails (D-142):** recall ki email line OTP ke baad sabse pehle, paise ke emails se bhi pehle; chhat paar ho to in-app aur push usi din.
  6. **Dark patterns (D-134):** saal ka self-audit aur certificate ka record (audit ki checklist aur dummy certificate) L3 jaisa, 2027 se pehle.
- **Wajah:** Claude ki salah, owner ne maani: kanooni jaanch ke chhote nateeje tay faislon me seedhe jud jaate hain.
- **Chhode vikalp:** badlav ke saath maanna; abhi rokna (kanoon ke chhote hisse adhoore).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** D-098, D-132, D-134, D-138, D-142 aur D-150 me jod. Kanooni detail jaanchi nahi (R-004): Legal Metrology rule 6(10A), Cosmetics Rules rule 39, E-commerce rules 5(2) aur 5(3) public source se mile (IS ki list khud nahi khuli); dark patterns ka saal ka audit sirf secondary source se; recall emails ka kram Claude ki salah hai, kanoon ki seema nahi.

### D-241. Apne roles ki jaankari dummy nahi

- **Faisla:** jahan bhi docs me dummy naam ki baat hai, aur wahan wo kaam apna role karta hai, wahan jaankari dummy nahi hoti: us kaam ka staff role banta hai, aur jaankari us role wale staff account se aati hai. Dummy sirf registrations, licence numbers aur bahar ki (dummy) companies ki jaankari ke liye (D-026).
- **Wajah:** owner: apne roles ke log apne staff hain; unke liye dummy naam nahi, unke roles banenge.
- **Chhode vikalp:** apne roles ke liye bhi dummy naam (D-145 niyam 4 ka pehla roop).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Owner.
- **Asar (Claude):** ab tak ki jagahein: Grievance Officer aur nodal person (D-237, D-145 niyam 4), D-163, platform ka customer care contact (D-026 me jod), aur apne brand ke seller wale officers (D-238, Claude ki samajh). Jab bhi kisi naye kaam ke liye kisi insaan ki jaankari chahiye, pehle dekha jaata hai ki wo kaam apna role karta hai ya bahar ki company. Live site pe ye jaankari public dikhti hai; abhi saare staff accounts owner ke hain (D-017). Repo me koi asli naam nahi (public repo niyam): ye sirf database me.

### D-242. Platform, apne brand aur companies ke naam

- **Faisla:** naam is tarah (dono companies dummy, D-026). Niyam:
  1. Storefront (website aur apps): "Beautinique".
  2. Platform company (storefront chalane wali): "Beautinique Pvt Ltd".
  3. Apne brand ki seller company (D-031): "Beautinique Brands Pvt Ltd".
  4. Brand (pack pe naam): "Beautinique".
  5. Dono companies ke poore naam alag; product page pe "Sold by" me seller company ka naam.
- **Wajah:** owner ka faisla (2026-11-19): apne brand ke liye aise hi karna hai.
- **Chhode vikalp:** apne brand aur uski dummy company ka naam platform se alag (D-233, Claude ki salah).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Owner.
- **Asar (Claude):** D-233 badla, D-031 me badla. Seller company alag hi hai, to D-031 ke niyam (TCS, TDS, settlement, catalog ki jaanch) waise hi. Naam platform jaisa hone se 2027 ke "platform ke naam jaisa seller" wale niyam (rule 5(6)) ka customer data ka sawal uthta (D-243 ke baad laagu nahi). Kanooni detail jaanchi nahi (R-004): do companies ke milte-julte naam ke niyam, trademark, aur rule 5(6) (sirf secondary source se).
- **Badla (owner, 2026-11-19, D-243):** niyam 3 aur 4 badle: apni seller company "Unibelle Cosmetics Pvt Ltd" aur brand "Unibelle". Storefront aur platform company (niyam 1, 2) waise hi.

### D-243. Apne brand ka naam: Unibelle

- **Faisla:** apna brand "Unibelle", aur uski seller company (D-031) "Unibelle Cosmetics Pvt Ltd" (dummy). Storefront "Beautinique" aur platform company "Beautinique Pvt Ltd" jaise D-242 me.
- **Wajah:** owner: Beautinique ka matlab "Beauty + Unique" hai; apne brand ka matlab wahi chahiye, par naam alag. Unibelle = uni (unique) + belle (beauty). Claude ne naam sujhaye aur Unibelle ki salah di, owner ne maani. Naam me "Beautinique" ka koi hissa nahi, to 2027 ke rule 5(6) ka alag consent nahi chahiye (D-233 jaisa).
- **Chhode vikalp:** brand aur seller company ka naam platform jaisa (D-242; ek aur consent ka kaam); doosre sujhaye naam (Solabelle, Onelle, Unaura).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Owner (matlab aur naam alag); Salah maani (Unibelle).
- **Asar (Claude):** D-242 badla, D-233 phir laagu, D-031 me badla. Apne brand ke liye customer data ke alag consent ka sawal laagu nahi. Naam D-145 niyam 7 ki dummy list me. Kanooni detail jaanchi nahi (R-004): "Unibelle" pehle se kisi ka trademark (class 3) ya brand hai ya nahi, ye nahi jaancha; asli business se pehle trademark search zaroori.

### D-244. COMPLIANCE batch 1: tax

- **Faisla:** kanooni jaanch ke tax hisse ki 24 rows (CL-001 se CL-024: GST rates, invoice aur credit note, e-invoice, discount, samples, kit, platform ki fees aur delivery fee ka invoice, GST TCS, income-tax TDS, apna brand, seller ka registration, nasht maal, B2B invoice, tax records, gift voucher, consultation, demo ke documents) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) me, source ke link aur tareekh ke saath.
- **Wajah:** Claude ki salah, owner ne maani: finance aur catalog ke design ko tax ka ek tay aadhaar milta hai, aur jahan faisla badalna tha wo pehle hi tay ho gaya (D-221 se D-241).
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (finance ka tax aadhaar baad me).
- **Kab dobara khulega:** CA ki salah, kanooni jaanch ka primary source, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** CA ke liye khule sawal (replacement, platform ka discount, points, delivery fee, TDS ki baaki shartein, nasht maal pe GST, paid consultation) design me option ki tarah rehte hain. Kanooni detail jaanchi nahi (R-004): har row ka status COMPLIANCE me; CA aur lawyer se nahi.

### D-245. COMPLIANCE batch 2: Legal Metrology

- **Faisla:** kanooni jaanch ke Legal Metrology hisse ki 14 rows (CL-025 se CL-038: MRP, online declarations, unit sale price, country of origin, manufacturer se importer tak ke naam, customer care, batch ka aur revised MRP, mfg date aur expiry, net quantity, samples, kit, chhote packs, veg ya non-veg dot, Pro buyers aur MRP) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) me, source ke link aur tareekh ke saath.
- **Wajah:** Claude ki salah, owner ne maani: listing ke zaroori fields aur MRP ke niyam ek tay aadhaar pe.
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (listing ke fields ka aadhaar baad me).
- **Kab dobara khulega:** kanooni jaanch ka primary source, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** catalog me nayi cheezein: product page pe "Pack ki jaankari" ka hissa; manufacturer, packer, marketer aur importer ke alag fields; galat declaration ki report pe staff listing ko jaanch tak rok sake (wajah ke record ke saath); system se nikla unit sale price; "pack pe dot" ka field aur "vegan" claim se takrav ki jaanch; "not for retail sale" wale packs list nahi hote. Kanooni detail jaanchi nahi (R-004): rules ka text doosri site pe rakhi copy se; 2025 ki MRP sticker wali chhoot sirf secondary source se.

### D-246. COMPLIANCE batch 3: cosmetics kanoon

- **Faisla:** kanooni jaanch ke cosmetics kanoon (Drugs and Cosmetics Act 1940, Cosmetics Rules 2020) wale hisse ki 20 rows (CL-039 se CL-058: label ke fields, expiry ki jaankari, use before aur expiry ka din, batch, ingredients aur allergens, imported cosmetics, licence, cosmetic aur drug ki seema, AYUSH, mana ingredients, animal testing, recall, skin reaction, lautaye maal ki dobara bikri, expired maal, bechne ka licence, label na badalna, khaas products, samples, reviews ke daawe) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) me, source ke link aur tareekh ke saath.
- **Wajah:** Claude ki salah, owner ne maani: listing ki jaanch, batch aur expiry, recall aur returns ka ek tay kanooni aadhaar.
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (listing aur returns ke niyamon ka aadhaar baad me).
- **Kab dobara khulega:** kanooni jaanch ka primary source (jaise 2025 ka gazette), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** nayi cheezein: listing ki jaanch me label ki checklist (category ke hisaab se, hair dye aur fluoride toothpaste jaise khaas products samet); imported listing pe RC number, RC holder aur retention ki agli tareekh ki yaad; imported batch pe 6 mahine ki expiry ki chetavni; "mana shabdon" ki list (senior role ke haath me, description, seller ke content aur brand ke jawab pe bhi); AYUSH label pe drug type; claim ka naam "certified cruelty-free (certifier)"; recall pe "regulator ko suchna" ka field; skin reaction ka case brand ko bina customer ki pehchaan ke; returns me storage ki jaanch; expired batch ki pick aur dispatch pe rok; allergen chetavni ke saath "pack ki list dekhein" ki line. Kanooni detail jaanchi nahi (R-004): Cosmetics Rules ka sarkari text 2020 ka; 2025 ka badlav sirf secondary source se; IS 4707 ki list aur AYUSH ke niyam nahi khule.
- **Jod (owner, 2026-11-20, D-256):** "mana shabdon" me Drugs and Magic Remedies Act ki Schedule ka alag hissa, har shabd ke saath Schedule ka number; seller content, description, Creator aur sponsored content sab pe.

### D-247. COMPLIANCE batch 4: e-commerce aur consumer kanoon

- **Faisla:** kanooni jaanch ke e-commerce aur consumer kanoon wale hisse ki 29 rows (CL-059 se CL-087: platform aur seller ki jaankari, return aur refund, grievance, daam aur bhed, kram aur sponsored, platform ke naam jaisa seller, product liability, seller ka undertaking, dark patterns, consent, discount, claims, endorsement, reviews, cancel, demo store, legal pages, points ki expiry, recall, der se delivery, invoice pe seller ka naam, ullanghan wale sellers, bundled fee, imported maal) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) me, source ke link aur tareekh ke saath. Isse kanooni jaanch ke pehle run ke saare nateeje docs me aa gaye (D-220).
- **Wajah:** Claude ki salah, owner ne maani: pages, product page, checkout, shikayat aur reviews ke niyam ek tay kanooni aadhaar pe.
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (pehla run adhoora).
- **Kab dobara khulega:** kanooni jaanch ka primary source (jaise 2026 ka gazette), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-19. **Nishaan:** Salah maani.
- **Asar (Claude):** nayi cheezein: About ya Contact page (company dummy; customer care, grievance officer aur nodal person apne roles, D-241); National Consumer Helpline ka field; product page pe return ki line aur return ka kharcha; refund ka tay vaada order page pe; Pro ki shartein aur "suvidha band" ke niyam public pages pe; kram ke gun mahatva ke kram me, seller agreement me "koi differentiated treatment nahi"; warehouse ke likhit niyam (storage, pehle expire wala pehle, quarantine, returns ki jaanch); "kam stock" ka log; Creator ke content pe hataya na ja sakne wala "Ad / Sponsored / Collab" label (R2); invoice pe seller ka naam sabse upar; listing hatane ki wajahon me trademark, copyright ya IT Act ka code; imported pe "authenticity guarantee" ki ghoshna. Points ki expiry ka kanoon doosre run me. Kanooni detail jaanchi nahi (R-004): E-commerce Rules aur Consumer Protection Act ke text doosri sites ki copies se; 2026 ka badlav aur guidelines sirf secondary source se.
### D-248. Data leak pe khabar ke samay

- **Faisla:** data leak pe teen alag ghadiyaan runbook me. Niyam:
  1. CERT-In: incident pata chalne ke 6 ghante me report (dummy, D-026).
  2. Data Protection Board: bina der shuruaati suchna, aur 72 ghante me poori report.
  3. Users: leak pakka hote hi, bina der, email aur in-app. Email me: kya hua, kab, kya asar, humne kya kiya, unhe kya karna hai, aur sampark.
  4. Leak ke emails din ki chhat (D-142) me OTP aur recall ke saath sabse aage; chhat paar ho to in-app aur push usi din.
- **Wajah:** Claude ki salah, owner ne maani: kanoon users ke liye "bina der" kehta hai, koi tay ghanta nahi; teeno ghadiyaan alag likhne se runbook me koi chhootta nahi.
- **Chhode vikalp:** users ke liye tay 24 ghante (kuch maamlon me kanoon se lamba); 72 ghante jaisa, sirf CERT-In ki line jod ke (users ki khabar me der ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-198 badla, D-142 me jod. Runbook me "leak pakka" kab maana jaaye, ye saaf likhna (operations ka doc). Kanooni detail jaanchi nahi (R-004): DPDP Rules ka rule 7 aur CERT-In ke directions public source se mile, lawyer se nahi.

### D-249. Gift card ka raasta

- **Faisla:** gift card sirf kisi RBI-authorised PPI issuer ke zariye. Niyam:
  1. Gift card issuer (jaise payment gateway ya gift card company) ka product ho, aur checkout pe payment ke ek tareeke ki tarah chale.
  2. D-179 ke design niyam (tay rakam, paane wale ke email pe code, thoda-thoda kharch, balance dikhe, cash me nahi) issuer ke niyamon ke andar.
  3. Validity kam se kam 1 saal, expiry issue pe dikhe, rakam ki seema issuer ke niyam se.
  4. Banana R2 ke baad, test mode me (D-026).
- **Wajah:** Claude ki salah, owner ne maani: design asli kanoon ke hisaab se rehta hai, gift card ka paisa hamare khaate me nahi rukta, aur KYC aur RBI ka bojh issuer pe.
- **Chhode vikalp:** gift card rokna (feature rukta); apna gift card sirf test mode me (kanoon ke khilaaf design, asli business ke liye dobara banana).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-179 badla. Test mode me aisa issuer milta hai ya nahi, tathya ki jaanch ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2). Kanooni detail jaanchi nahi (R-004): gift card ka niyam RBI ke FAQ se mila; Master Direction ka abhi ka version nahi khula, aur marketplace pe lagna vyakhya ka sawal.

### D-250. Kanooni rok aur logs ka samay

- **Faisla:** personal data aur logs ke liye "kanooni rok" ki class. Niyam:
  1. Account delete ya data ka samay poora hone pe data app se turant hat jaaye; kisi staff screen pe na dikhe.
  2. Phir ek band, encrypted store me rahe: 13 May 2027 (lagbhag) tak registration data account band hone ke 180 din, uske baad sab data 1 saal. Sirf kanooni maang pe khule; har pahunch audit me.
  3. Samay ke baad apne aap erase.
  4. Photos aur video apne samay pe mitein (D-191, D-192); rok me sirf unka record: kab, kisne, kis maamle me, file ka hash.
  5. Request logs aur security events apne store me kam se kam 180 din abhi se, aur 13 May 2027 (lagbhag) se 1 saal.
- **Wajah:** Claude ki salah, owner ne maani: jaanch ke liye zaroori baat (kaun, kab, kya) record se mil jaati hai, aur ghar ki photos aur videos saal bhar rakhna privacy ka bada jokhim aur free tier pe jagah ka bojh (R-006). Lawyer files maange to poori file wala raasta aasaan.
- **Chhode vikalp:** photos aur video bhi poori file ke saath rok me (privacy jokhim aur jagah); abhi sirf logs, baaki 2027 se pehle (tab design badalna).
- **Kab dobara khulega:** lawyer ki raay (R-004), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-151, D-191, D-192, D-194 aur D-208 me jod; D-055 me R1 jod, kyunki account delete aur logs R1 me hain. Rok ka store aur uski jagah (R-006) architecture me; tax archive (D-225) ke saath ek hi tareeka ho sakta hai. Kanooni detail jaanchi nahi (R-004): DPDP Rules ke rule 8(3) ka text primary se mila; laagu hone ki tareekh aur hamare data pe lagna aadha jaancha; IT Rules ka rule 3(1)(h) aur CERT-In ke 180 din public source se mile.
- **Badla (owner, 2026-11-20, D-262):** niyam 4 badla: lagbhag 13 May 2027 se photos aur video bhi rok me: app se apne samay pe hatein, file band encrypted store me capture se 1 saal, phir erase.

### D-251. Content ki shikayat ke samay

- **Faisla:** reviews, photos aur sawal-jawab jaise content ki shikayat ke naye samay, calendar ghanton me. Niyam:
  1. Shikayat ki receipt 24 ghante me.
  2. Nagnata ya kisi aur ban ke dikhane wale content ki report pe content turant apne aap chhupe (D-136 niyam 4 jaisa), faisla 2 ghante me.
  3. Baaki content ki report pe faisla 36 ghante me.
  4. Content ki shikayat (grievance) ka hal 7 din me.
  5. Court ya sarkari order ka alag raasta: 3 ghante, Master ko alert.
- **Wajah:** Claude ki salah, owner ne maani: chhote samay maanne me kanooni jokhim nahi, chahe secondary source galat nikle; ulta hua to ullanghan. Akele owner ke liye 2 ghante bhaari hain, isliye content apne aap chhupta hai.
- **Chhode vikalp:** primary source (gazette) khulne tak purane samay (secondary sahi nikla to takrav); sirf shikayat ka hal 7 din, baaki jaisa.
- **Kab dobara khulega:** IT Rules ke 2026 ke badlav ka primary source khule, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-136 niyam 5 aur D-163 niyam 3 badle; baaki (consumer) shikayat ke timers D-163 jaise. Alert aur queue ke timers support aur reviews ke design me. Kanooni detail jaanchi nahi (R-004): 2026 ke saare samay sirf secondary source se; gazette nahi khula.

### D-252. Skin & Hair Expert ki seva

- **Faisla:** Skin & Hair Expert (D-025) ki consultation beauty aur skincare salah hai, medical consultation nahi. Niyam:
  1. Koi nidaan ya dawa nahi.
  2. Booking, Meet ke email aur notes pe "Ye medical consultation nahi hai" ki line.
  3. Ilaaj ya dawa ke sawal pe "doctor se milein".
  4. Profile pe "doctor" ya "dermatologist" jaise shabd nahi; role ka naam jaisa hai.
- **Wajah:** Claude ki salah, owner ne maani: doctor ki seva me licence, records aur zimmedari ka bada bojh hai, aur dummy registration pe doctor ki seva dikhana gumraah kar sakta hai. Sahi product aur routine ki salah isi se poori hoti hai.
- **Chhode vikalp:** doctor (RMP) ki seva, Telemedicine guidelines ke saath (registration ki jaanch, records, dawa ke niyam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-025 me jod. Skin reaction (D-130) me Expert ki salah bhi isi seema me; gambhir reaction pe doctor. Expert ke notes phir bhi sehat ka data (D-207, D-208). Kanooni detail jaanchi nahi (R-004): Telemedicine Practice Guidelines 2020 ka saar dekha, mool PDF nahi khula.

### D-253. Privacy aur CERT-In ka sampark

- **Faisla:** personal data ke sawalon ka sampark (DPDP Rules ka rule 9) Grievance Officer ka role (D-237) hai; uska contact website pe aur data ke haq ke har jawab me. CERT-In ka Point of Contact ek naya "Security Contact" staff role hai, owner ke paas; uski jaankari us role ke account se (D-241).
- **Wajah:** Claude ki salah, owner ne maani: customer ke liye shikayat aur privacy ka ek hi darwaza; CERT-In ka kaam technical hai, to security ke alerts usi role ke paas.
- **Chhode vikalp:** do naye roles, Privacy Contact aur Security Contact (zyada accounts, D-017); ek naya role dono ke liye (customer ke do darwaze).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-017, D-237 aur D-134 me jod; D-055 me R1 jod (runbook R1 me hai, D-198). Significant Data Fiduciary na hon to Data Protection Officer zaroori nahi. Kanooni detail jaanchi nahi (R-004): rule 9 aur CERT-In ka Point of Contact public source se mile.

### D-254. Delivery partners ke kanooni sudhaar

- **Faisla:** delivery partners ke teen sudhaar:
  1. **Social Security Code:** hum aggregator ki do shreniyon me ("Logistic services" aur "e-Market place"). D-134 ki table me "Gig workers" ki row; har partner pe portal ka number (dummy); roz ke kaam ka export (DUMMY); saal ke kaam ke din ki ginti; contribution ki provision ka hisaab, dar setting me, shuru hone ki tareekh notify hone tak band.
  2. **Payouts pe TDS:** partner ka PAN (encrypted), saal ka jod, seema paar hone pe kaat ka niyam settings me (CA se pakka), payout statement me TDS.
  3. **Partner ka data:** Delivery app me partner ke liye data notice aur consent; location sirf "delivered" aur "fail" ke pal pe; lagatar tracking nahi, aur kabhi chahiye to alag consent.
- **Wajah:** Claude ki salah, owner ne maani: partners ke kanooni kaam ek jagah tay, aur Delivery app aur payouts ka design inhi pe.
- **Chhode vikalp:** badlav ke saath maanna; rokna (partners ke kanooni kaam adhoore).
- **Kab dobara khulega:** Social Security Code ki tareekh aur Rules notify hon, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-072, D-104 aur D-134 me jod. Kanooni detail jaanchi nahi (R-004): Code ka text primary se mila; laagu hone ki tareekh, Rules 2026, state ke niyam aur TDS sirf secondary source se; CA se nahi.
- **Jod (D-280, 2026-11-20):** partner payouts pe TDS ki sahi entry (1% ya 2%), saal ki seema paar hone pe poore saal ka catch-up, TDS kaat se pehle ki kamaai pe; nuksaan ki vasooli pe GST nahi.

### D-255. Personal data ke chhote sudhaar

- **Faisla:** personal data ke aath sudhaar:
  1. **Data notice:** sign-up pe alag "Data notice" (Privacy page se alag): har maqsad, kaunsa data, consent wapas lene ka link, data ke haq, aur Board ke paas shikayat ka raasta.
  2. **Privacy page:** data kis desh me rehta hai (Singapore, D-058), processors ki shreniyan, aur data rakhne ka samay.
  3. **Terms:** mana content ki list (IT Rules ka rule 3(1)(b)); har 3 mahine in-app suchna ki niyam todne pe kya hota hai; shikayat ke jawab me Grievance Appellate Committee ka raasta.
  4. **Data ke haq (R2):** nomination ka form aur record; data ke saar me kin ke saath data baanta: sellers (order ke hisaab se) aur processors ki shreniyan.
  5. **Kai accounts (D-203):** notice aur Terms me "per-customer seemaayein aur galat istemaal ki rok" ek maqsad ki tarah; device cookie sirf isi kaam ke liye.
  6. **Umar (D-038):** 18+ ki ghoshna ka tick consent record me; bachcha pata chale to account band aur data erase.
  7. **Aadhaar:** upload form pe "Aadhaar ki copy mat bhejein"; galti se aayi copy reject aur turant delete.
  8. **Processors:** operations ke doc me processors ki list: kaun, kaunsa data, region, data terms ki link, delete ka tareeka; har ek ke saath contract.
- **Wajah:** Claude ki salah, owner ne maani: DPDP ke chhote hisse pages, sign-up aur operations ke doc me ek saath poore.
- **Chhode vikalp:** badlav ke saath maanna; rokna (DPDP ke chhote hisse adhoore).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-038, D-150, D-151, D-203 aur D-216 me jod. Kanooni detail jaanchi nahi (R-004): DPDP Act aur Rules (rule 3, s.11, s.14, s.8(2)) aur Aadhaar Regulations public source se mile; IT Rules ke 2026 ke hisse, kai accounts ka maqsad aur umar ki ghoshna aadha jaancha.
- **Jod (owner, 2026-11-22, D-436):** niyam 8 ki processors list me Ola: processor, aur apne kaam (ads, research) ke liye alag data fiduciary.

### D-256. Seller, warehouse aur payment ke chhote sudhaar

- **Faisla:** seller, warehouse aur payment ke saat sudhaar:
  1. **Plastic EPR:** seller onboarding pe seller ka plastic EPR number, ya micro/small enterprise hone ki ghoshna; packaging ka master (shreni I se IV, wazan) aur har dispatch ka record; saal ka return (dummy).
  2. **Mana shabd:** Drugs and Magic Remedies Act ki Schedule ki haalatein "mana shabdon" me alag hissa, har shabd ke saath Schedule ka number; seller content, description, Creator aur sponsored content sab pe.
  3. **Payment data ki jagah:** card aur UPI ka data sirf gateway ke paas; hamare paas sirf ids, rakam aur status; gateway se likhit pakka ki payment data India me rehta hai; asli business se pehle region dobara dekhne ki yaad COMPLIANCE me. D-058 waisa hi.
  4. **Sellers ka paisa:** ledger me sellers ka paisa liability ki tarah alag dikhe; seller agreement me payout ke din.
  5. **"Paisa kata, order nahi bana":** us haalat ki screen aur email (bank ka samay, jaise UPI pe T+5); der se "captured" aaye to apne aap refund, sirf ek baar.
  6. **Nasht karna:** expired ya toota maal sirf authorised handler se nasht; certificate of destruction batch ke record me; jalne wala maal alag.
  7. **D-134 ki table me rows:** Fire Safety (provisional, final, renewal aur saal ka certificate), Shops and Establishments (seema state ke hisaab se), aur e-way bill ka number (sab dummy).
- **Wajah:** Claude ki salah, owner ne maani: seller onboarding, catalog, finance aur warehouse ke chhote kanooni hisse ek saath poore.
- **Chhode vikalp:** badlav ke saath maanna; rokna (kanoon ke chhote hisse adhoore).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-045, D-058, D-062, D-093, D-111, D-134 aur D-246 me jod. Sellers ka paisa aur payment data ki jagah lawyer se pakka karne ki baat COMPLIANCE me. Kanooni detail jaanchi nahi (R-004): EPR guidelines, Drugs and Magic Remedies Act aur RBI ka TAT circular public source se mile; payment data ki jagah, sellers ka paisa, nasht karna, Fire Safety, Shops and Establishments aur e-way bill aadha jaancha.
- **Jod (D-280, 2026-11-20):** asli business se pehle region dobara dekhte waqt company ke electronic books ka roz backup India ke server pe aur audit trail bhi; dummy books pe abhi asar nahi.

### D-257. Lawyer aur CA ke agents, aur agents ka poora kram

- **Faisla:** discovery ke agents me do naye AI agents judte hain: **Lawyer** (kanooni raay) aur **CA** (tax aur accounts). Ye hobby project hai, isliye koi bahar ka (licensed) lawyer ya CA nahi aayega: yahi AI agents project ke lawyer aur CA hain, aur unki raay hi project ke lawyer aur CA ki raay maani jaati hai. Agents ka poora kram:
  1. Repository Analyst: poora.
  2. Business Analyst + cosmetics domain expert (do run): poora.
  3. Security Architect, pehla run: poora.
  4. Kanooni jaanch (do run): poora; uski COMPLIANCE ki batches chal rahi hain.
  5. **Lawyer agent (naya):** COMPLIANCE ki saari batches ke baad. Kaam: DECISIONS aur COMPLIANCE ke "lawyer se pakka" aur vyakhya wale points pe raay; platform aur seller ki zimmedari (marketplace ka dhaancha, sellers ka paisa, gift card ka issuer); Terms, Privacy aur seller agreement ka dhaancha.
  6. **CA agent (naya):** Lawyer ke baad. Kaam: "CA se tay" wale tax points (discount, points, replacement, delivery fee ka SAC aur rate, sellers aur partners ka TDS, kho gaye maal ka tax); ledger aur invoice ke accounting niyam; GST, TCS aur TDS ke statements ka dhaancha.
  7. Principal Software Architect.
  8. Database Architect.
  9. DevOps / SRE Architect.
  10. UX / Product Architect.
  11. QA Architect.
  12. Security Architect, doosra run (5 se 11 ke faislon ka security review).
  - Har agent D-005 ke hisaab se ek ke baad ek; report main session khud jaanchta hai, aur cheezein owner ki haan se docs me aati hain (D-220 jaisa); har report me "pehle ke kaam se lene layak" ka hissa (D-074). Lawyer aur CA ki raay bhi report hai, saboot nahi.
  - Jo point Lawyer agent ne dekha aur owner ki haan se docs me aaya, uske saath "Lawyer ne jaancha (tareekh)"; CA ke point pe "CA ne jaancha (tareekh)". Jab tak wo point na dekhein, "lawyer (ya CA) se nahi jaancha" wali lines waisi rehti hain.
- **Wajah:** owner ne Lawyer aur CA agents jode, kram Claude pe chhoda, aur kaha ki hobby project me yahi AI agents asli lawyer aur CA ki jagah hain. Kram pe Claude ki daleel: dono agents business ke kanooni aur tax niyam pakke karte hain, jin pe architecture (services aur events) aur finance ka data model (ledger, invoice, tax) tike hain, isliye design ke agents (7 se 11) se pehle. Lawyer pehle, kyunki platform aur seller ka kanooni dhaancha (kaun bechne wala, sellers ka paisa, gift card) tax ke ilaaj ka aadhaar hai; CA usi dhaanche pe tax tay karta hai. Security ka doosra run sabse aakhir me, taaki saare design faislon ko dekhe.
- **Chhode vikalp:** kram me (Claude ne): Lawyer aur CA sabse aakhir me, planning se pehle (design ke baad kanoon ya tax ka niyam badle to design dobara); CA Database Architect ke baad (ledger ka design tax ke tay niyamon ke bina banta). Owner ne: asli business se pehle licensed lawyer aur CA ki jaanch (Claude ki salah); AI ki raay alag naam se likhna aur "lawyer se nahi jaancha" hamesha rakhna.
- **Kab dobara khulega:** owner khud khole (jaise project asli business bane).
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Owner (do naye agents, aur AI hi project ke lawyer aur CA); kram Claude ne chuna, owner ke kehne pe; Salah nahi maani (licensed lawyer aur CA ki jaanch).
- **Asar (Claude):** agents ab kul 14 run: 6 poore, 8 baaki. Pichhle runs ne ek 5-hour window ka lagbhag 30% se 41% liya (R-003), to baaki 8 run lagbhag 8 windows, dono accounts me baant ke. D-220 niyam 4 badla. R-004 Maana; Lawyer aur CA agents ke nateeje docs me aane pe band. [COMPLIANCE.md](COMPLIANCE.md) ke shuru me paribhasha: "Lawyer" aur "CA" = project ke AI agents, koi licensed lawyer ya CA nahi, taaki public repo padhne wala ise galat na samjhe. Sab registrations aur kanooni details dummy hi rehte hain (D-026); AI ki raay me galti ho sakti hai, isliye har point pe source aur uska status bharose ka aadhaar hai.

### D-258. COMPLIANCE batch 5: personal data

- **Faisla:** kanooni jaanch ke personal data wale hisse ki 17 rows (CL-088 se CL-104: abhi ka kanoon aur DPDP kab se, notice aur consent, sehat ka data, data ke haq, privacy ka sampark, data ka samay aur kanooni rok, data leak ki suchna, Aadhaar, staff ki pahunch, device aur accounts ka jod, seller aur reviews ke saath data, demo site, privacy page, marketing consent, bachche aur 18+, Significant Data Fiduciary, data processors) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) §5 me, source ke link aur tareekh ke saath.
- **Wajah:** Claude ki salah, owner ne maani: sign-up, account, support, logs aur backups ka design ek tay kanooni aadhaar pe; jahan faisla badalna tha wo pehle hi tay ho gaya (D-248 se D-256).
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (personal data ka kanooni aadhaar baad me).
- **Kab dobara khulega:** Lawyer agent ki raay (D-257), DPDP ke laagu hone ki tareekh pakki ho, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** nayi cheezein: har consent ka record (notice ka version, samay, raasta, waapsi) aur baad me Consent Manager se judne layak data model; review form pe "ye jaankari sabko dikhegi"; "poori jaankari dekhi" wale audit ki mahine me ek review; Significant Data Fiduciary ki notification pe nazar. Vyakhya ke sawal (CL-093, CL-097, CL-102) Lawyer agent ke liye (D-257). Kanooni detail jaanchi nahi (R-004): DPDP Rules ka text doosri site ki copy se; Act ki tareekhein sirf secondary source se.

### D-259. COMPLIANCE batch 6: IT Rules, CERT-In aur payments

- **Faisla:** kanooni jaanch ke IT Rules, CERT-In aur payments wale hisse ki 7 rows (CL-105 se CL-111: user content ke niyam aur shikayat ke samay, CERT-In, data ki jagah, payment aggregator aur sellers ka paisa, failed transaction aur refund aur chargeback, gift card aur points aur store credit, e-mandate) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) §6, §7 aur §8 me, source ke link aur tareekh ke saath.
- **Wajah:** Claude ki salah, owner ne maani: reviews ki moderation, logs, incident, checkout aur finance ka design ek tay kanooni aadhaar pe; jahan faisla badalna tha wo pehle hi tay ho gaya (D-248 se D-256).
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (logs, incident aur payments ka kanooni aadhaar baad me).
- **Kab dobara khulega:** Lawyer agent ki raay (D-257), IT Rules ke 2026 ke badlav ka primary source khule, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** nayi cheezein: hataya content 180 din tak rakha jaaye aur wapas ho sake; sarkari maang pe 72 ghante; systems ki ghadi traceable NTP se aur saare timestamps UTC; CERT-In ka Point of Contact sirf asli business pe register. Vyakhya ke sawal (CL-107, CL-108, CL-110) Lawyer agent ke liye (D-257). Kanooni detail jaanchi nahi (R-004): IT Rules ke 2026 ke samay sirf secondary source se; RBI ke niyamon ka marketplace aur merchant pe lagna vyakhya ka sawal.

### D-260. COMPLIANCE batch 7: gig partners, warehouse aur environment

- **Faisla:** kanooni jaanch ke gig delivery partners, warehouse, transport aur environment wale hisse ki 9 rows (CL-112 se CL-120: Social Security Code me aggregator, partner payouts pe TDS, partner ka data, fire safety aur jalne wala maal, Shops and Establishments, e-way bill, plastic EPR, expired ya toote maal ko nasht karna, e-waste) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) §9 aur §10 me, source ke link aur tareekh ke saath.
- **Wajah:** Claude ki salah, owner ne maani: Delivery app, partner payouts, warehouse, trips aur seller onboarding ka design ek tay kanooni aadhaar pe; jahan faisla badalna tha wo pehle hi tay ho gaya (D-254, D-256).
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (in hisson ka kanooni aadhaar baad me).
- **Kab dobara khulega:** Lawyer ya CA agent ki raay (D-257), Social Security Code ki tareekh aur Rules notify hon, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** nayi cheezein: partner ki kamaai se kaat ka likhit kaaran aur appeal; gig niyamon ki har state ki row; catalog me "flammable" aur "electrical appliance" ke flags; warehouse me jalne wale maal ka alag rack aur delivery bag me unki ginti ki seema; e-way bill ki seema paar hone pe number ke bina dispatch nahi; EPR number ya micro/small ki ghoshna ke bina seller live nahi. TDS aur e-way bill CA agent ke liye (D-257). Kanooni detail jaanchi nahi (R-004): kai rows sirf secondary source se (Rules 2026, Maharashtra ke bills, e-way bill, SWM Rules); e-waste ka source nahi khula.

### D-261. COMPLIANCE batch 8: sehat, AYUSH, IP aur contracts

- **Faisla:** kanooni jaanch ke sehat, AYUSH, IP aur contracts wale hisse ki 8 rows (CL-121 se CL-128: online consultation, AYUSH drug ki pehchaan, Drugs and Magic Remedies Act, trademark aur asli maal, data aur assets ka license, seller ka udhaar, apne brand ka trademark, electronic contract) jaisi prastaavit thi waisi [COMPLIANCE.md](COMPLIANCE.md) §11 aur §12 me, source ke link aur tareekh ke saath. Saath me teen chhote badlav: CL-081 (points ki expiry) ka kanoon wala hissa bhara; naya §13 "Nazar" (jin cheezon ke badalne pe rows dobara dekhni hain); aur file ke hisson ki list poori. Isse kanooni jaanch ke dono run ke saare nateeje docs me aa gaye (D-220).
- **Wajah:** Claude ki salah, owner ne maani: consultation, catalog ki jaanch, seller agreement, Terms aur assets ka design ek tay kanooni aadhaar pe; jahan faisla badalna tha wo pehle hi tay ho gaya (D-248 se D-256).
- **Chhode vikalp:** badlav ke saath maanna; batch rokna (doosra run docs me adhoora).
- **Kab dobara khulega:** Lawyer agent ki raay (D-257), "Nazar" ki koi cheez badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** nayi cheezein: AYUSH drug ke ishare pe listing reject; seller agreement me asli maal aur photos ke haq ki ghoshna aur brand owner ke liye IP shikayat ki category; assets ki license list; Terms aur seller agreement ke versions badle na ja sakein. "Jaancha nahi" wali rows (CL-120, CL-126, CL-127) aur vyakhya ke sawal Lawyer agent ke liye (D-257); apne brand ka trademark search owner kare, ya owner ki haan se. Agla kaam D-257 ke kram me Lawyer agent. Kanooni detail jaanchi nahi (R-004): Telemedicine guidelines sirf saar se; Drugs and Cosmetics Rules ka text 2016 tak; Trade Marks Act aur IT Act ke text doosri site se.

### D-262. Photos aur video ki kanooni rok

- **Faisla:** lagbhag 13 May 2027 se delivery aur daawon ki photos aur video bhi kanooni rok (D-250) me. Niyam:
  1. App aur staff screens se apne samay pe hi hatein (D-191, D-192 waise hi).
  2. File encrypted band store me capture ke din se 1 saal; sirf kanooni maang pe khule, har pahunch audit me.
  3. Samay ke baad apne aap erase.
- **Wajah:** Claude ki salah, owner ne maani: Lawyer (AI) ki raay me DPDP Rules ka rule 8(3) personal data bhi (sirf logs nahi) 1 saal maangta hai; kanoon ki tareekh se laagu, aur staff ko dikhne ka samay waisa hi chhota.
- **Chhode vikalp:** D-250 jaisa sirf record (2027 se kanoon se takrav ka jokhim); abhi se 1 saal (bina zaroorat jagah ka bojh).
- **Kab dobara khulega:** DPDP Rules ki tareekh ya text badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-250 niyam 4 badla. 2027 se media ki jagah ka hisaab architecture me (R-006). Lawyer ne jaancha (2026-11-20): rule 8(3) ka text saaf; hamari photos aur video pe lagna Sambhav.

### D-263. Kanoon ke khilaaf ilaaj ke daawe wale reviews

- **Faisla:** Drugs and Magic Remedies Act ki Schedule ki haalaton (jaise leucoderma, motapa, breast ki banawat, lambai, yaun kshamata) ke ilaaj ka daawa karne wale reviews chhupte hain. Niyam:
  1. Wajah "kanoon ke khilaaf daawa", D-146 niyam 1 ki list me nayi wajah.
  2. Customer badal ke dobara bhej sake (D-146 niyam 6).
  3. Baaki ilaaj jaise anubhav note ke saath rahein (D-146 niyam 4).
  4. Aise review kabhi "top" ya prachaar me nahi.
- **Wajah:** Claude ki salah, owner ne maani: sirf kanoon wala hissa chhupta hai; kadwi ya imaandaar raay nahi dabti (D-146 niyam 2).
- **Chhode vikalp:** D-146 jaisa, sab note ke saath (kanooni jokhim); har ilaaj jaisa daawa chhupana (bahut reviews chhupte, reviews dabane ka shak).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-146 niyam 4 badla. D-256 niyam 2 ke mana shabd ab review ki apne aap ki jaanch (D-136) me bhi. Lawyer ne jaancha (2026-11-20): DMR Act s.3 aur IT Rules ka rule 3(1)(b); Sambhav.

### D-264. Legal pages ka badge

- **Faisla:** legal pages ka badge hamesha "DUMMY: kisi licensed lawyer ne nahi dekha". AI Lawyer ka "Lawyer ne jaancha" sirf docs me (COMPLIANCE jaisa), public site pe nahi.
- **Wajah:** Claude ki salah, owner ne maani: site padhne wala "lawyer" ko licensed lawyer samjhega; ye badge saaf hai aur gumraah nahi karta (CPA s.2(28)).
- **Chhode vikalp:** "DUMMY: AI Lawyer ne dekha, licensed lawyer ne nahi" (phir bhi "dekha gaya" jaisa bharosa); D-150 jaisa aur AI ke baad badge hatana (gumraah karne ka jokhim).
- **Kab dobara khulega:** owner khud khole (jaise project asli business bane).
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-150 niyam 2 badla. Lawyer ne jaancha (2026-11-20).

### D-265. Expert aur Advisor ki qualification

- **Faisla:** Skin & Hair Expert aur Beauty Advisor (D-025, D-252) ke liye beauty ya cosmetology ka certificate zaroori. Staff jaanche, aur profile pe dikhe (dummy, D-026).
- **Wajah:** Claude ki salah, owner ne maani: "Expert" kehna ek daawa hai, jo is shart se sach aur jaanchne layak banta hai; kaam bas ek field aur ek jaanch ka.
- **Chhode vikalp:** koi shart nahi, sirf "medical nahi" ki line ("Expert" shabd kamzor); saath me saal ki training ka record (akele owner pe bojh).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** staff profile me qualification ka field aur jaanch ka kadam (D-025, D-252 me jod). Lawyer ne jaancha (2026-11-20): beauty salah ke liye koi kanooni qualification nahi mili; NMC Act ka hissa sirf secondary source se.

### D-266. Delivery partner ki azaadi

- **Faisla:** delivery partner kaam ki offer bina saza chhod sake, aur doosre platforms pe bhi kaam kar sake. Niyam:
  1. Delivery app me "offer maano ya chhodo"; chhodne pe saza nahi, sirf baar-baar maan ke chhodne pe; chhodne ki ginti sirf jaankari ke liye.
  2. Availability partner khud chune; koi fixed shift ya attendance nahi.
  3. Doosre platforms pe kaam ki rok nahi.
- **Wajah:** Claude ki salah, owner ne maani: Lawyer (AI) ki raay me contractor ka rishta (D-033) sabse zyada isi pe tika hai; ye D-068 aur D-104 ke saath mel khaata hai.
- **Chhode vikalp:** offer chhodne ki azaadi par kaam ke ghanton me exclusivity (control ka ishara); tay shifts aur exclusivity (employment ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-033 me jod. Din ki planning kam pakki; hub ki planning partners ki di hui availability se. Lawyer ne jaancha (2026-11-20): kasauti tathyon pe tiki hai (Anishchit).

### D-267. Delivery partner ki gaadi aur insurance

- **Faisla:** delivery ke istemaal ka insurance abhi partner ki zimmedari: valid licence, RC aur aisa insurance jo delivery ka istemaal cover kare; onboarding pe number aur expiry (dummy); expiry pe kaam band. Asli business pe platform ka group accident cover bhi.
- **Wajah:** Claude ki salah, owner ne maani: abhi ₹0 (D-028), aur asli business pe partner ki suraksha aur bharosa.
- **Chhode vikalp:** sirf partner ki zimmedari hamesha (partner pe poora bojh); sirf cycle ya kam speed wale electric vahan (door ke pincodes me dheema).
- **Kab dobara khulega:** asli business se pehle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-033 me jod; partner onboarding me teen dastavez aur expiry ki yaad. Lawyer ne jaancha (2026-11-20): vahan ke niyam sirf secondary source se (Anishchit).

### D-268. Jhagde ka aakhri raasta

- **Faisla:** platform ke andar ka dispute (D-164) na sulje to: sellers ke liye pehle mediation, phir ek arbitrator ka arbitration, seat `[CITY: DUMMY]`; partners ke liye `[CITY: DUMMY]` ke court.
- **Wajah:** Claude ki salah, owner ne maani: sellers ke bade jhagde mediation me jaldi sulajhte hain; partners ke chhote daawon pe arbitration ka kharcha bhaari hai.
- **Chhode vikalp:** dono ke liye court (dheema); dono ke liye mediation aur arbitration (chhote daawon pe kharcha).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** seller agreement aur partner agreement me alag clause; D-164 me jod. Lawyer ne jaancha (2026-11-20).

### D-269. Sellers ke paise ka alag khaata

- **Faisla:** gateway ka settlement alag "seller settlement" bank account me, aur sellers ka payout usi se. Design me ye khaata abhi se (test mode me dummy).
- **Wajah:** Claude ki salah, owner ne maani: Lawyer (AI) ki raay me platform payment aggregator ka merchant hai, aur ledger ki liability (D-256 niyam 4) sirf hisaab hai; alag khaate se roz ka milaan saaf, aur asli business pe design nahi badalta.
- **Chhode vikalp:** ek hi current account (sellers ki suraksha kam); saath me "sellers ke liye rakha paisa" ka clause (platform pe kanooni bandish).
- **Kab dobara khulega:** asli business se pehle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-093 aur D-256 me jod; finance me ek aur khaata aur roz ka milaan (CA agent ke liye, D-257). Lawyer ne jaancha (2026-11-20): RBI ka text ye seedhe nahi kehta (Sambhav).
- **Jod (D-280, 2026-11-20):** gateway fees aur platform offer ka top-up Operating khaate se; platform ke kharche kabhi Settlement khaate se nahi; roz ka milaan.

### D-270. Seller agreement me zimmedari ki chhat

- **Faisla:** seller ke saamne platform ki zimmedari ki chhat: pichhle 12 mahine me us seller se mili fees jitni. D-063 ki bharpai, dhokha aur kanooni zimmedari is chhat ke bahar. Customer ke kanooni haq pe koi chhat nahi.
- **Wajah:** Claude ki salah, owner ne maani: santulit: seller ki bharpai bachi rehti hai, aur platform ka jokhim uski kamaai se juda rehta hai.
- **Chhode vikalp:** koi chhat nahi (platform pe bada jokhim); ek tay rakam (chhote aur bade sellers pe barabar nahi baithti).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** seller agreement ka clause. Lawyer ne jaancha (2026-11-20).

### D-271. Lawyer (AI) ki report ke chhote sudhaar

- **Faisla:** Lawyer (AI) ki report ke aath chhote sudhaar:
  1. **Related brand ka label:** Skin & Hair Expert ya Beauty Advisor Unibelle ya kisi related seller ka product sujhaye, to uske saath tay label "related brand"; kisi brand ki taraf jhukav nahi (D-139 jaisa).
  2. **Appliances ka E-waste EPR:** hair dryer, electric shaver jaise "electrical appliance" category pe seller ka E-waste EPR number (dummy), iske bina listing nahi; aisi listing se pehle BIS ke niyam jaanchne hain.
  3. **Apna brand:** Own-Brand Manager Unibelle ka har kaam sirf Unibelle ke seller account se, seller ke haq ke saath; platform ke haq se Unibelle ka content nahi badalta, aur doosre sellers ka data nahi dekhta.
  4. **Sellers ki list:** gateway ke liye sellers ki list aur KYC ka export (dummy); gateway ki marketplace shartein asli business se pehle tathya ki tarah jaanchni hain.
  5. **Collection agent:** seller agreement me platform seller ka "limited payment collection agent"; fees, kaat aur udhaar (D-071) ka set-off saaf likha.
  6. **Returns me storage check:** storage shart wale maal (jaise sunscreen, perfume) pe customer ke paas rehne ka check; shak ho to wapas bikne wala stock nahi.
  7. **Gift card ki yaad:** platform pe balance aur expiry dikhe; issuer chahe to expiry se 45 din pehle ki yaad hamari in-app aur email se (D-142 ki chhat me).
  8. **FDI ki nazar:** COMPLIANCE §13 me row: foreign investment (D-040) khule to FDI ki e-commerce shartein (Unibelle me platform ya uski group company ki equity, sab sellers ko barabar fees, platform ke discount D-101, auditor ki saal ki report); seller record me "platform ya group ki equity %" ka field (dummy).
- **Wajah:** Claude ki salah, owner ne maani: catalog, consultation, finance, returns aur seller agreement ke chhote kanooni hisse ek saath poore.
- **Chhode vikalp:** badlav ke saath maanna; rokna (kanoon ke chhote hisse adhoore).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-025, D-031, D-040, D-071, D-081, D-093, D-112, D-128, D-249 aur D-252 me jod. Lawyer ne jaancha (2026-11-20): E-waste aur gift card ki yaad Pakka; Unibelle ka "group company" hona Anishchit; baaki Sambhav.

### D-272. COMPLIANCE pe Lawyer (AI) ke nishaan

- **Faisla:** Lawyer (AI) ki 18 rows ki raay [COMPLIANCE.md](COMPLIANCE.md) me:
  1. **Lawyer ne jaancha (2026-11-20), 4 rows:** CL-068, CL-093, CL-108, CL-120.
  2. **Lawyer ne aadha jaancha (2026-11-20), 11 rows,** baaki hissa row me: CL-052, CL-058, CL-081, CL-097, CL-102, CL-107, CL-110, CL-112, CL-121, CL-124, CL-126.
  3. **Lawyer ne nahi jaancha, 3 hisse:** CL-127 (trademark search owner kare), CL-021 ka income-tax hissa (CA agent ke liye), CL-048 ki IS ki list.
  4. Har row me Lawyer ki ek line ki raay; D-262 se D-271 se badli rows ka "System me kya chahiye" un faislon ke hisaab se; "Is file me kya aayega" me "Lawyer ne aadha jaancha" ka matlab; §13 me FDI ki row (D-271).
- **Wajah:** Claude ki salah, owner ne maani: har row me saaf dikhta hai kya pakka hua aur kya baaki, aur CA agent ko apna hissa milta hai.
- **Chhode vikalp:** sirf 4 "jaancha" rows pe nishaan ("aadha" wali raay docs me nahi aati); rokna (Lawyer ka kaam docs me adhoora).
- **Kab dobara khulega:** CA agent ki raay, "Nazar" ki koi cheez badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** COMPLIANCE ki 18 rows aur §13 me badlav. CL-021 aur CL-126 ke tax hisse CA agent (D-257) ke liye.

### D-273. Documents ka dhaancha kahan

- **Faisla:** Lawyer (AI) ka 6 documents ka dhaancha (customer Terms of Use, Privacy Notice, Seller Agreement, Delivery Partner Agreement, Return aur Refund page, Grievance page) [COMPLIANCE.md](COMPLIANCE.md) ke naye §14 "Documents ka dhaancha" me aata hai: har document ke clauses ki ek table (clause, maqsad, D-xxx ya CL-xxx), ek batch me owner ki haan se. Sirf clauses, poore drafts nahi.
- **Wajah:** Claude ki salah, owner ne maani: kanooni cheezein ek jagah, naye doc aur index ka kaam nahi, aur agents ki reports hatne (D-073) se pehle dhaancha naye docs me.
- **Chhode vikalp:** naya doc `docs/LEGAL_DOCS.md` (ek aur doc aur index); abhi nahi, pages likhte waqt (dhaancha khone ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** COMPLIANCE me §14; D-150 ke pages isi dhaanche se likhe jayenge.

### D-274. COMPLIANCE batch 9: documents ka dhaancha

- **Faisla:** Lawyer (AI) ka 6 documents ka dhaancha (customer Terms of Use 25, Privacy Notice 16, Seller Agreement 26, Delivery Partner Agreement 15, Return aur Refund page 14, Grievance page 12 clauses) jaisa prastaavit tha waisa [COMPLIANCE.md](COMPLIANCE.md) §14 me, D-262 se D-272 ke faislon ke saath: badge D-264, jhagde ka raasta D-268, zimmedari ki chhat D-270, insurance D-267, partner ki azaadi D-266, seller settlement khaata D-269, aur D-263, D-265, D-271 ke jod. Isse Lawyer (AI) ki report ke saare nateeje docs me aa gaye (D-220, D-257).
- **Wajah:** Claude ki salah, owner ne maani: saare tay faisle ek dhaanche me, aur legal pages (D-150) isi se likhe jaate hain.
- **Chhode vikalp:** badlav ke saath maanna; rokna (dhaancha sirf agent ki report me, jo discovery ke baad hat jaati hai, D-073).
- **Kab dobara khulega:** CA agent ki raay, koi tay faisla badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-150 ke pages aur seller, partner agreements isi se. Tax ke clauses (Seller Agreement 10 aur 13, Partner Agreement 9) CA agent (D-257) ke liye. Agla kaam D-257 ke kram me CA (AI). Lawyer ne jaancha (2026-11-20): dhaancha; poore drafts nahi.

### D-275. Fulfilment fee ke do hisse

- **Faisla:** seller ki fulfilment fee (D-078 niyam 2) fees invoice pe do lines me: "handling (pick aur pack)" 18% GST, aur "delivery" 5% bina ITC. Dono per unit, jod wahi (misaal ₹25).
- **Wajah:** Claude ki salah (CA ki raay), owner ne maani: har hissa apne sahi rate pe, aur jhagde ka jokhim kam.
- **Chhode vikalp:** ek line 18% (delivery ka hissa galat rate pe); ek line 5% bina ITC (warehouse aur packing ka ITC bhi rukta).
- **Kab dobara khulega:** GST ka rate badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-078 me jod; rate table (D-086) me do rows; delivery ke kharchon ka ITC ulatna finance me. CA ne jaancha (2026-11-20): delivery seva 5% bina ITC, 1 Nov 2026 se; notification ki copy doosri site se padhi.

### D-276. Nuksaan ki bharpai ka aadhaar

- **Faisla:** D-063 ki bharpai GST ke bina wali value pe, commission aur fees ghata ke. Bharpai seller ke statement me ek net line; uspe fees ka alag invoice nahi.
- **Wajah:** Claude ki salah (CA ki raay), owner ne maani: "bikne jitna" ke sabse kareeb, aur GST samet bharpai seller ko bikri se zyada deti.
- **Chhode vikalp:** GST samet daam (18% wale item pe bikri se lagbhag 18% zyada); GST ke bina value aur ITC ulatne ka andaaza (andaaze aur jaanch ka kaam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-063 me jod. Seller ka apna ITC ulatna uska nuksaan rehta hai. CA ne aadha jaancha (2026-11-20): bharpai pe GST, TCS aur TDS nahi; baaki hissa COMPLIANCE ki CA batch me.

### D-277. Return pe platform ki fees

- **Faisla:** lauti line pe platform ki fees return ki wajah (D-079) ke hisaab se, D-112 jaisa. Niyam:
  1. Hamari galti, aur hamari delivery ki der: commission aur fulfilment fee dono wapas.
  2. Brand ki galti (jaise kharab ya nakli maal): koi fee wapas nahi.
  3. Customer ka man badla: commission wapas, fulfilment fee nahi (kaam ho chuka).
  4. Wapas hui fees pe platform ka credit note.
- **Wajah:** Claude ki salah, owner ne maani: nuksaan usi pe jiski galti, aur wajah pehle se record hoti hai. CA ki salah me der se delivery "man badla" ke saath thi; Claude ne use hamari galti me rakha, kyunki delivery hamari apni hai.
- **Chhode vikalp:** sirf commission wapas (hamari galti pe bhi seller fulfilment deta); dono hamesha wapas (platform ka kharcha zyada); koi wapas nahi (bina bikri ke commission).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-078 me jod; seller ka statement aur fees ke credit note isi niyam se.

### D-278. Combo aur shart wale gift ka invoice

- **Faisla:** combo aur shart wale gift ("X kharido to Y free") me har cheez apne daam pe, combo ki chhoot har line pe anupaat me, aur har line apne GST rate pe. Shart: har cheez site pe alag se bhi bikti ho, aur invoice pe har line ka daam aur chhoot dikhe. Jo cheez alag se nahi bikti, us combo pe ek daam ka mixed supply (sabse zyada rate). Brand ka ek barcode wala kit (D-088, D-228) pehle jaisa.
- **Wajah:** Claude ki salah (CA ki raay), owner ne maani: kam tax, aur D-088 ke return niyam (ek cheez ka refund) se mel.
- **Chhode vikalp:** hamesha ek daam = mixed supply (kam rate wali cheez pe zyada tax).
- **Kab dobara khulega:** tax vibhag ka koi saaf niyam aaye, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-228 aur D-229 ka bacha hissa tay; promotions R2 se (D-055). CA ne aadha jaancha (2026-11-20): "ek daam" ka tark tax vibhag uthaye to farak ka jokhim.

### D-279. GSTIN wale orders pe platform ke offers

- **Faisla:** GSTIN wale (business) orders pe platform ke offers aur points nahi lagte; sirf brand ke offers.
- **Wajah:** Claude ki salah (CA ki raay), owner ne maani: platform ka hissa seller ki value me judta hai, to business customer ke ITC pe jhagde ka jokhim nahi rehta.
- **Chhode vikalp:** offers sab ko, invoice pe "Platform offer" ki saaf line ke saath (ITC pe jhagde ka jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** checkout me GSTIN daalte hi platform ke offers aur points hatein, aur customer ko ye saaf dikhe. CA ne aadha jaancha (2026-11-20).

### D-280. CA (AI) ke jod tay faislon me

- **Faisla:** CA (AI) ki report ke 9 jod maane; koi faisla palat-ta nahi:
  1. **Delivery fee (D-107):** platform ka apna B2C invoice, SAC 996813, 1 Nov 2026 se 5% bina ITC; delivery ke kharchon ka ITC ulatna; prepaid order pe fee ka invoice payment capture ke pal.
  2. **Sellers ka TDS (D-081):** GST ke bina rakam pe, pehle credit (invoice) ke pal; return pe usi seller ki usi financial year ki agli bikri me adjust, saal badle to nahi; replacement pe nahi.
  3. **Replacement (D-122):** bina keemat ka, delivery challan ke saath.
  4. **Records ka samay (D-225, D-227):** platform ke apne books 8 financial years; sellers ke tax documents 72 mahine (misaal).
  5. **Books ka backup (D-256):** asli business se pehle region dobara dekhte waqt company ke electronic books ka roz backup India ke server pe aur audit trail bhi.
  6. **Chargeback (D-095):** seller ki galti pe seller ka credit note; platform wale (fraud, delivery) pe credit note nahi, nuksaan platform ka kharcha; gateway ki kati rakam usi din Operating khaate se top-up.
  7. **Seller settlement khaata (D-269):** gateway fees aur platform offer ka top-up Operating khaate se; platform ke kharche kabhi Settlement khaate se nahi; roz ka milaan.
  8. **Doosre state se stock (D-096):** ASN me seller ka IGST invoice ya delivery challan aur e-way bill ka number; receiving pe ye document.
  9. **Partners ka TDS (D-254):** sahi entry (1% ya 2%), saal ki seema paar hone pe poore saal ka catch-up, TDS kaat se pehle ki kamaai pe; nuksaan ki vasooli pe GST nahi.
- **Wajah:** Claude ki salah (CA ki raay), owner ne maani: tay faislon ke tax aur accounting ke bache hisse poore hote hain.
- **Chhode vikalp:** owner ke badlav ke saath maanna; rokna (tax ke chhote hisse adhoore).
- **Kab dobara khulega:** tax ka koi niyam badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** har jod uske faisle ke record me ek line. CA ne jaancha (2026-11-20): 1 (capture ka pal aadha) aur 7; baaki CA ne aadha jaancha (naye Income-tax Act ke section aur forms, Companies Act ke niyam kuch secondary source se). COMPLIANCE ki rows (CA ke nishaan, badlav, nayi rows CL-129 se) agli CA batch me.

### D-281. COMPLIANCE pe CA (AI) ke nishaan aur badlav

- **Faisla:** CA (AI) ki raay [COMPLIANCE.md](COMPLIANCE.md) me:
  1. **CA ne jaancha (2026-11-20), 8 rows:** CL-003, CL-010, CL-012, CL-013, CL-019, CL-022, CL-023, CL-024.
  2. **CA ne aadha jaancha (2026-11-20), 22 rows,** baaki hissa row me: CL-001, CL-002, CL-004 se CL-009, CL-011, CL-014 se CL-018, CL-020, CL-021, CL-108, CL-109, CL-110, CL-113, CL-117, CL-126.
  3. **CA ne nahi jaancha, 2 rows:** CL-112 (contribution ka "turnover"), CL-128 (stamp duty).
  4. 20 rows me badlav D-275 se D-280 ke hisaab se; §1.1 me nayi rows CL-129 se CL-136; §13 me 4 Nazar rows; §14 me Seller Agreement clause 10 aur 13 aur Partner Agreement clause 9 ke tax hisse; §1.0 me sources T11 se T27.
- **Wajah:** Claude ki salah, owner ne maani: tax rows me saaf dikhta hai kya pakka hua aur kya baaki, aur tay faisle rows tak pahunchte hain.
- **Chhode vikalp:** sirf nishaan (rows tay faislon se peeche); rokna (CA ka kaam adhoora).
- **Kab dobara khulega:** koi tax niyam ya "Nazar" ki cheez badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** COMPLIANCE ki tax rows ab Lawyer (D-272) aur CA dono ke nishaan ke saath. CA ke ledger, invoice aur statements ke niyam abhi docs me nahi.

### D-282. Finance ke accounting niyam ARCHITECTURE me

- **Faisla:** CA (AI) ke platform ke books ke niyam [ARCHITECTURE.md](ARCHITECTURE.md) §1 me: bunyadi niyam (double-entry, integer paise, append-only, ek ghatna ek entry, sub-ledgers, IST ka tax din, mahine ka close, records ka samay), chart of accounts, ghatnaon ki entries, ek misaal, seller settlement khaate ke niyam, kaun kya document jaari kare, numbering (bina gap), rounding, invoice pe kya, statements aur returns, aur 12 milaan (M1 se M12).
- **Wajah:** Claude ki salah, owner ne maani: ye poore system ke finance ka dhaancha hai, aur aage ke architecture aur database ke agents isi file pe kaam karte hain.
- **Chhode vikalp:** COMPLIANCE me naya hissa (kanoon ki rows ka matrix, ledger fit nahi); planning tak report me rakhna (naye docs ke bahar, report hatne ka jokhim).
- **Kab dobara khulega:** Database Architect ka data model, koi tax niyam badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** niyam D-275 se D-281 ke saath milaaye gaye (fulfilment fee ke do khaate aur misaal me do hisse; fees ka credit note D-277 se; bharpai D-276 se). CA ki report ka saara kaam ab docs me. CA ne jaancha (2026-11-20): dhaancha aur entries; form numbers aur kuch due dates sirf secondary source se (COMPLIANCE CL-136).

### D-283. Design ka scale target

- **Faisla:** code, indexes, pagination, data ka archive aur load tests is scale ke liye banenge: 1 lakh customers, 1,000 orders/din (sale ke din 5 guna), 500 sellers, 50,000 variants, 100 staff, 50 delivery partners. Ye sirf code aur tests ka target hai; ₹0 hosting ki asli seema isse kam hai (D-028).
- **Wajah:** Claude ki salah, owner ne maani: asli marketplace ki shuruaat jaisa; MongoDB aur PostgreSQL ke ek-ek server pe fit, to sharding ya alag search cluster jaisa bojh nahi, aur laptop pe Docker me load test ho sakta hai.
- **Chhode vikalp:** chhota (10,000 customers, 100 orders/din; bade din pe kya toote, pata nahi chalta); bada (10 lakh customers, 10,000 orders/din; sharding aur alag search, ek insaan ki capacity D-009 pe bahut bhaari).
- **Kab dobara khulega:** asli business shuru ho, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** har list me pagination, har query ka index, data ka archive, aur 5 guna peak ka load test (QA Architect ke saath). Database Architect isi scale pe indexes aur archive tay karega.

### D-284. Photos, dastavez aur video ki jagah

- **Faisla:** product images, review aur daawe ki photos, delivery ka saboot, KYC dastavez, PDFs, exports aur video ek managed media service pe (misaal Cloudinary ka free plan): upload seedha provider pe, dobara encode aur EXIF hatana provider pe, public images CDN se, private files chhote samay wale URL se. Shart: free plan pe private file ka samay wala URL chale, rakhi hui copy me EXIF na rahe, aur file type aur size ki rok lage. Shart ki jaanch fail ho to public aur review images media service pe, aur private dastavez, kanooni rok wali files aur logs ki files S3 jaise object storage pe (misaal Backblaze B2 ya Cloudflare R2 ka free hissa).
- **Wajah:** Claude ki salah, owner ne maani: ek processor aur ek account, aur server pe image ka koi kaam nahi, to 512 MB (R-007) aur kam CPU pe bojh nahi; SR-061 aur SR-062 provider pe poore.
- **Chhode vikalp:** sirf object storage (dobara encode server pe, CPU aur memory ka bojh, upload Render ki bandwidth me).
- **Kab dobara khulega:** shart ki jaanch ka nateeja ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2), free credits khatam hone lagein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** provider naya data processor hai (CL-104) aur data ki jagah privacy page pe (CL-107); data India ke bahar ho to uska asar Lawyer se nahi jaancha. Provider ki chaabi sirf ek jagah (SR-071); files ka registry aur retention ARCHITECTURE ki media batch me. Database me provider ka URL nahi, sirf file ka record (SR-062).
- **Jod (owner, 2026-11-22, D-420):** shart ki jaanch me do shartein kamzor nikli, to doosra raasta abhi se: public aur review images Cloudinary pe, private files S3 jaise object storage pe.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): images Cloudinary (US) pe jaayaz; badlav D-420 me hi.

### D-285. Request logs ki jagah

- **Faisla:** CERT-In ke 180 din ke request logs (aur 2027 se 1 saal; D-250 niyam 5, CL-106) ek alag chhoti "logs" service me, apne Atlas cluster (alag Atlas project aur DB user, D-011 jaisa) me gzip chunks ke roop me (misaal har minute ek document).
- **Wajah:** Claude ki salah, owner ne maani: ₹0, naya processor nahi, audit se alag (logs me IP jaisa personal data, audit ki chain alag), aur incident ya jhagde me samay ke hisaab se seedhi query. 0.5 GB me andazan 180 din ke liye lagbhag 60,000 requests/din.
- **Chhode vikalp:** audit ke cluster me (audit aur logs ek doosre ki jagah khaate); media provider ki private files me roz ki gzip files (query mushkil, credits aur bandwidth me ginti).
- **Kab dobara khulega:** logs 0.5 GB ke paas pahunchein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** services ki list me "logs" judti hai (D-011 ke pehle draft ke 9 ke alawa); poori list ARCHITECTURE ki services wali batch me. Render ke apne logs kitne din rehte hain, ye jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 me pehle se.

### D-286. Errors ka pata

- **Faisla:** server aur 11 apps ki errors ka apna chhota intezaam: server ki errors logs (D-285) me fingerprint ke saath; apps ki errors ek rate-limited route pe (bina personal data, size ki seema ke saath); Master app ke ops inbox me nayi error pe khabar aur roz ka saar. Bahar ki error service nahi.
- **Wajah:** Claude ki salah, owner ne maani: D-157 aur SR-006 ki soch se mel (data bahar nahi, page pe bahar ka kuch nahi), naya account nahi, aur logs ka store pehle se ban raha hai.
- **Chhode vikalp:** bahar ki error service ka free plan (data bahar, ek aur processor, saajha quota); sirf logs (toota flow kai din chhupa reh sakta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** grouping ki suvidha kam; fingerprint ka tareeka aur ops inbox ki khabar ARCHITECTURE ki observability batch me. Alerts ka chalna DevOps / SRE ke saath (R-024).

### D-287. Email provider

- **Faisla:** OTP aur baaki saare emails Brevo ke free plan se, HTTPS API pe (Render ke docs ke hisaab se free service pe SMTP ports band hain, 2026-11-20).
- **Wajah:** Claude ki salah, owner ne maani: D-028 ka din ke 300 aur D-142 ki chhat isi number pe bani hain.
- **Chhode vikalp:** Mailjet free (din ki seema kam, D-142 ke numbers badalte); owner ke Gmail account ka API (personal account ka jokhim, seema saaf nahi).
- **Kab dobara khulega:** bina domain bhejna na chale ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** provider data processor hai (CL-104). Spam ka jokhim waisa hi (R-005). Bheje emails ki copy aur link tracking wali jaanch §2 me pehle se.
- **Jod (owner, 2026-11-22, D-419):** Brevo hi, bina apne domain ke (From badla hua); kisi email me link nahi, sirf code aur "app kholein"; click tracking anonymous, aur uska record.

### D-288. Finance me events kitni der me

- **Faisla:** payment, return aur refund ke events finance ke database (Neon) me har 15 minute (misaal) ke batch se pahunchte hain, sirf jab kuch pending ho. Pack pe invoice har haal me turant (sync) jaari hota hai.
- **Wajah:** Claude ki salah, owner ne maani: Neon ke free plan ke mahine ke 100 CU-ghante (R-014) me andazan 30 se 45 CU-ghante; har event pe turant likhne se lagbhag 90, aur mahine ke beech finance (aur pack pe invoice) band hone ka jokhim.
- **Chhode vikalp:** turant, har event pe (seema ke bahut paas); har ghante ka batch (seller ka statement ghante bhar purana).
- **Kab dobara khulega:** CU-ghante ki asli naap, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** seller aur Finance app me nayi bikri 15 minute tak der se dikhti hai. Neon ke ghante khatam hon to pack aur dispatch bhi rukte hain (pack pe invoice finance me): ye R-014 me jodne ka prastaav ARCHITECTURE ki risks wali batch ke saath.

### D-289. Invoice ka email

- **Faisla:** customer ko invoice ke email (D-126 niyam 2) me sirf invoice ka saar: invoice number, tareekh, seller ka naam aur GSTIN, aur rakam, saath me "Customer app me Orders me download karein". Email me PDF aur link nahi.
- **Wajah:** Claude ki salah, owner ne maani: record (number, tareekh, rakam) email me rehta hai, personal data provider ke paas kam (D-226), server pe PDF ka CPU aur bandwidth ka bojh nahi, aur emails me link pe click ki aadat nahi banti (R-017, SR-073 ki soch).
- **Chhode vikalp:** PDF attach (CPU, bandwidth aur privacy ka bojh); saar ke saath customer app ka link (emails me link, R-017).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** asli invoice parcel ke andar (D-077) aur app me download. Kanooni detail jaanchi nahi: customer ko invoice ki copy kis roop me deni hai (CL-003, CL-020), Lawyer (ya CA) se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): email me line "This is not a tax invoice. Your invoice is in the parcel and in Orders."; demo pe SPECIMEN aur DUMMY (D-145).

### D-290. Server-side rendering nahi (R1)

- **Faisla:** R1 me saare 11 apps saade SPA; customer app ke product aur category pages bhi server pe render nahi hote. Server-side rendering asli business ke waqt dobara dekhi jayegi.
- **Wajah:** Claude ki salah, owner ne maani: search engine ki koi tay zaroorat nahi; sabse kam hisse, aur ₹0 me sabse surakshit.
- **Chhode vikalp:** public pages SSR se, Vercel functions pe (functions ki limits, logs aur secrets ki ek aur jagah, CSP ka kaam); build pe static pages (catalog ka har badlav deploy maangta, D-037 ki soch se ulta).
- **Kab dobara khulega:** asli business shuru ho, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-058 ka server-side hisse ke region wala sawal R1 me band (D-058 me jod). Search engines me kam dikhna aur pehla page thoda der se.

### D-291. ARCHITECTURE batch 1: services aur data ki seema

- **Faisla:** services aur data ki seema [ARCHITECTURE.md](ARCHITECTURE.md) §2 me: gateway (bina database) aur 11 data wali services (identity, notify, payments, catalog, commerce, logistics, finance, support, audit, media, logs), har data ka ek maalik (§2.2), sync calls ki tay list (§2.3) aur 11 niyam (§2.4). Numbers misaal hain aur settings me.
- **Wajah:** Claude ki salah, owner ne maani: har data ka ek maalik; copy sirf events se, aur jo kaam usi pal jawab maangte hain wo sirf ek chhoti tay list se; stock aur order ek transaction me.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (Database Architect bina seema ke).
- **Kab dobara khulega:** module design ya Database Architect ka data model, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-011 ka "data sirf events se" ab saaf (D-011 me jod). Commerce me logistics aur catalog ki copy kuch second peeche reh sakti hai; area band karne ke turant baad ka asar operations ke kram me. Services ka asli data model Database Architect ke saath.

### D-292. ARCHITECTURE batch 2: events aur messaging

- **Faisla:** events ke 11 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §3 me: outbox usi transaction me, har producer ka dispatcher har subscriber ko seedha deliver kare, inbox (`processed_events`) se dedupe, ek aggregate ke events kram se, retry aur dead letter, envelope, event me secrets kabhi nahi, versioning, aur staff ke kaam ka audit outbox se.
- **Wajah:** Claude ki salah, owner ne maani: event ka sach outbox me, to Redis ke restart se event nahi khota (R-010), Redis ki chhoti memory events se nahi bharti, aur ek order ke events kram se pahunchte hain.
- **Chhode vikalp:** outbox se BullMQ queue (ek aur hop, kram nahi); MongoDB change streams (finance pe nahi chalte, free cluster pe seemit); process ki memory ka event emitter (crash pe event gayab); bahar ka message broker (naya processor).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.

### D-293. ARCHITECTURE batch 3: background jobs aur samay

- **Faisla:** jobs ke 9 niyam aur R1 ki jobs ki table [ARCHITECTURE.md](ARCHITECTURE.md) §4 me: har samay wala kaam maalik service ke DB me due date ke saath, ticker aur lease, BullMQ sirf kaam chalane ke liye, queues ki seema, IST ka din, chhoote din ka catch-up, finance ka 15 minute ka batch (D-288), aur chhote kanooni ya suraksha samay wale kaam usi request me.
- **Wajah:** Claude ki salah, owner ne maani: soya server (R-002) aur khaali Redis (R-010) ke baad bhi kaam late hota hai, khota nahi; aur D-248 aur D-251 ke chhote samay soye server pe job ke bharose nahi rehte.
- **Chhode vikalp:** BullMQ ke delayed jobs aur schedulers ko sach maanna (Redis restart pe gayab); alag cron service (D-056: doosri web service nahi); GitHub Actions se business jobs (D-028 me sirf jagana).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** Atlas ka free cluster lambe samay bina connection ke ruk sakta hai, aur Render Key Value ki seema: dono jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 me.

### D-294. ARCHITECTURE batch 4: API aur apps se baat

- **Faisla:** API ke 15 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §5 me: REST aur ek contract (validation, manifest, typed client), ek screen ek ya do calls, cursor pagination, v1 me sirf jodna, app ka version aur 426, Delivery app ka batch sync (delivery code ka milaan sirf online), polling aur push (WebSocket nahi), error ka ek roop aur status codes, idempotency ke routes, retries aur timeouts, apps ka raasta, `/wake`, aur R1 me SPA (D-290).
- **Wajah:** Claude ki salah, owner ne maani: 11 apps ek backend se ek hi contract pe; India se Singapore ki der (R-012) me kam calls; khula connection server ko sone nahi deta (R-008).
- **Chhode vikalp:** GraphQL (koi tay zaroorat nahi, permissions har field pe mehnge); tRPC (REST manifest aur public cache ke saath fit kam); WebSocket ya SSE (R-008); RFC 9457 problem details (apna domain chahiye, D-028).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** `/wake` seedha Render pe jaata hai, to SR-005 ki CSP me iska apvaad chahiye: Security Architect ke doosre run me. Delivery code ka milaan sirf online hai, to bina network ke darwaze pe kya ho, ye UX aur Security ke saath.

### D-295. ARCHITECTURE batch 5: search aur caching

- **Faisla:** search aur cache ke 11 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §6 me: catalog ke cluster pe Atlas Search ek `search_documents` read model pe, free cluster pe 3 indexes, D-139 ka kram, synonyms bina deploy, zero result ki ginti bina user id, laptop aur CI ke liye text index ka adapter, CDN pe sirf "public cacheable" routes, personal jawab `private, no-store`, polling pe ETag, aur Redis me koi data cache nahi.
- **Wajah:** Claude ki salah, owner ne maani: D-138 ke filters aur D-139 ka kram ek index se, ₹0 aur data bahar nahi (D-157 ki soch); Render ki mahine ki bandwidth aur kam CPU public browsing CDN se bachte hain.
- **Chhode vikalp:** sirf MongoDB text index (na fuzzy, na synonyms ki setting); process ki memory me search index (R-007); bahar ki search service (naya processor, data bahar); Redis me catalog ka cache (chhoti memory, restart pe khaali).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** free cluster pe fuzzy, autocomplete aur synonyms ki seema, aur Vercel ka cache vyavhaar: jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 me.
- **Badla (owner, 2026-11-22, D-422):** laptop aur CI pe text index ka adapter nahi; search ke tests MongoDB ke local Atlas container pe.

### D-296. ARCHITECTURE batch 6: media aur files

- **Faisla:** files ke 9 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §7 me: upload maalik service ki ijazat se seedha provider pe (D-284), har file ka record media me, dobara encode aur EXIF hatana provider pe, private file ka chhota URL, har maqsad ka retention aur D-262 ki band jagah, ek file ek maalik, PDF ek halki library se (headless browser nahi), export stream se, aur roz aur hafte ka cleanup.
- **Wajah:** Claude ki salah, owner ne maani: backend ke raaste file kabhi nahi, to memory (R-007) aur bandwidth dono bachte hain; SR-061 aur SR-062 ek jagah poore.
- **Chhode vikalp:** files MongoDB me (har cluster 0.5 GB, R-006); files backend ke raaste (memory, bandwidth); har service ki apni registry (provider ki chaabi har jagah, SR-071).
- **Kab dobara khulega:** D-284 ki shart ki jaanch ka nateeja, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** jaari document ka PDF tax archive ki "asli copy" maana jaaye ya nahi: Lawyer (ya CA) se nahi jaancha (CL-021). Media provider ki files ka backup nahi: OPERATIONS me DevOps / SRE ke saath.
- **Jod (owner, 2026-11-21):** §7 me niyam 10: file badalne pe nayi file nayi `assetId` (naya URL) ke saath judti hai, purani turant `deleting` me jaati hai aur roz ka job use mitata hai; jis purani file ki kisi record ko zaroorat ho, wo apne retention tak rehti hai. Koi file bina record ke hamesha nahi rehti. Provider mitayi files ko trash ya backup me kitne din rakhta hai, ye jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ki media wali row me.

### D-297. ARCHITECTURE batch 7: observability

- **Faisla:** logs aur alerts ke 10 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §8 me: structured JSON logs aur request id, logs service me 180 din (2027 se 1 saal) ke gzip chunks, kya kabhi log nahi, audit ke purane din compressed chunks me usi chain ke saath, errors ka apna intezaam (D-286), ops snapshot, `/health` aur `/ready`, alerts ke misaal thresholds, hafte ka haath se dekhna, aur server ki ghadi.
- **Wajah:** Claude ki salah, owner ne maani: free tier pe logs aur alerts seemit (R-024); CERT-In ke logs (CL-106) aur audit ke 2 saal (D-194) Atlas ke 0.5 GB me tabhi fit hote hain jab dabaaye jaayein.
- **Chhode vikalp:** Prometheus, Grafana ya tracing backend (₹0 pe koi host nahi, D-056); sampled request logs (CERT-In saare logs maangta hai, CL-106); Render ke apne logs pe bharosa (umar pakki nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** alerts ka asli chalna aur thresholds DevOps / SRE ke saath (OPERATIONS).

### D-298. ARCHITECTURE batch 8: scale aur capacity

- **Faisla:** capacity ke niyam [ARCHITECTURE.md](ARCHITECTURE.md) §9 me: ₹0 pe chalne ki seema ki table, ek order ka data, memory budget (aam lagbhag 200 MB, sabse zyada lagbhag 345 MB), performance targets (D-053), aur 8 niyam: D-283 ka design target, memory ke pehre (400 MB pe alert, 450 MB pe heavy kaam ruke), har cluster ki jagah ka naap, R1 se pehle Docker me 512 MB pe naap, aur hafte ka bandwidth, ghante aur CU-ghante ka dekhna.
- **Wajah:** Claude ki salah, owner ne maani: design target aur ₹0 ki asli seema alag aur saaf likhi; D-049 dobara kholne ka gate bhi saaf.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (capacity ke number baaki).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se), aam RSS 400 MB se upar ya hafte me ek se zyada OOM restart (D-049), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** Render ki mahine ki 5 GB bandwidth khatam ho aur payment method na ho to free services mahine ke ant tak band: ye risk R-029 (D-299). Render free instance ka CPU jaanchna baaki ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2).

### D-299. Architect ke risks

- **Faisla:** 8 naye risks [RISKS.md](RISKS.md) me: R-028 (Neon band to pack aur dispatch ruke), R-029 (Render ki 5 GB bandwidth), R-030 (kam CPU), R-031 (Atlas ke 0.5 GB me audit pehle bhare), R-032 (Atlas Search ki free seema), R-033 (Atlas cluster ka ruk jaana), R-034 (apps ka purana version), R-035 (media ke free credits). R-030 `Maana`, baaki bachav ke saath `Khula`. R-002, R-007, R-010, R-014 aur R-024 me jod.
- **Wajah:** Claude ki salah, owner ne maani: kam CPU ₹0 ka hi hissa hai (D-028 ki tarah jaan ke maana); baaki ka bachav ARCHITECTURE §2 se §9 me likha hai, par khatra bacha hai.
- **Chhode vikalp:** sab `Khula` (R-030 hamesha khula dikhta, jabki ₹0 pe hal nahi); risks rokna (₹0 ke khatre chhupe rehte).
- **Kab dobara khulega:** asli naap, provider ki seema badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.

### D-300. Area band karne ka kram

- **Faisla:** area band karne ka kram do kadam me: pehle checkout pe us area ki rok ka event, phir area band. Parcel banate waqt logistics band area wale order ko rokta hai, aur wo order cancel aur refund (D-111).
- **Wajah:** Claude ki salah, owner ne maani: serviceability ki jaanch commerce ki copy pe hoti hai (D-016 niyam 9, D-291), jo kuch second peeche reh sakti hai; is kram se der ka asar sirf ek-do order, aur wo bhi parcel se pehle pakda jaata hai. Sync calls ki list chhoti rehti hai.
- **Chhode vikalp:** band karte waqt commerce ko sync call (sync graph bada); kuch nahi, staff haath se cancel kare (order chhoot sakta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** area band karne ka flow operations me (D-015, D-037); customer ko cancel ki khabar D-111 ke raaste se.

### D-301. Bina network ke delivery code

- **Faisla:** code wali delivery sirf online hoti hai: code ka milaan server pe (SR-054, D-294). Offline me delivery ki list, scans aur photo line me rehte hain. Darwaze pe network na ho to partner thoda intezaar kare ya Hub Manager se baat kare; "network nahi" D-072 ka "code na mile" wala raasta nahi hai.
- **Wajah:** Claude ki salah, owner ne maani: code ka saboot pakka rehta hai (D-072, D-068), aur SR-054 nahi toot-ta.
- **Chhode vikalp:** network na ho to photo aur location ka raasta ("network nahi" bol ke code se bachna aasaan); code ka hash partner ke phone pe (SR-054 ke khilaaf, code chori ho sakta).
- **Kab dobara khulega:** kamzor network se deliveries me der ka asli naap, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** Delivery app me "network nahi" ki saaf screen aur Hub Manager se baat ka raasta (UX ke saath); D-072 me jod.

### D-302. Order confirmation ki email line

- **Faisla:** din ki seema ke paas emails ki line (D-126 niyam 4) me order confirmation (jisme delivery code hai) paise ki line me jaata hai.
- **Wajah:** Claude ki salah, owner ne maani: confirmation order ka record hai aur usme delivery code hai; OTP ki pakki jagah nahi ghat-ti.
- **Chhode vikalp:** baaki ki line (bhaari din pe confirmation agle din tak); OTP ki line (OTP ruk sakte, sign-in rukta).
- **Kab dobara khulega:** emails ki seema badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** D-126 me jod. Bhaari din pe paise ki line me invoice aur refund ke emails ke saath jagah baant-ni (D-142).

### D-303. Media provider ki files ka backup

- **Faisla:** media provider (D-284) ki files ka backup nahi. Product images seller se dobara li jaati hain; daawe aur saboot ki files apne samay pe waise bhi mitti hain. Ye baat OPERATIONS me ek line me (DevOps / SRE ke saath). Databases ka backup D-013 ke hisaab se waise hi.
- **Wajah:** Claude ki salah, owner ne maani: ₹0 pe sabse saral; product images seller ke paas hain; aur owner ke laptop pe personal data ki copy nahi badhti (D-196, R-023).
- **Chhode vikalp:** hafte ka backup laptop pe (bandwidth R-029, laptop pe personal data); do providers me copy (dugna kaam, ek aur processor).
- **Kab dobara khulega:** provider pe koi file kho jaaye, asli business shuru ho, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-20. **Nishaan:** Salah maani.
- **Asar (Claude):** provider pe file kho jaaye to daawe ya kanooni rok (D-262) wali photo ka saboot nahi bachta. Kanooni rok wali files ki ek hi copy kaafi hai ya nahi: Lawyer se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436, D-439):** Lawyer (AI) ne jaancha (2026-11-22): private files ka kho jaana personal data breach hai (DPDP s.2(u)); kanooni rok wali files ka bachav object storage ke lock se (D-439).

### D-304. Har app parivaar ka alag account

- **Faisla:** ek insaan ek hi email se kai parivaaron me ho sakta hai, par har parivaar (customer, seller, delivery partner, Creator, staff) ka alag account: unique (email, parivaar); password, authenticator aur sessions alag; customer ka delete seller, partner ya Creator ke account ko nahi chhoota. Staff ke accounts pehle se alag (D-017).
- **Wajah:** Claude ki salah, owner ne maani: customer ka email code wala sign-in (D-021) aur seller ke paise ke kaam (D-184) ek credential pe nahi rehte, aur customer ka delete (D-151) seller ka business account nahi le jaata.
- **Chhode vikalp:** ek email, ek account (grants se sab kaam; customer ka delete business account bhi le jaata); ek email sirf ek parivaar me (asli sellers pe bojh).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** ek insaan ke do passwords ho sakte hain. Brand ke staff ka apne product pe review roko (D-156) email ke mel se (SR-059). Har app ka apna sign-in (D-186) isi se mel khaata hai.

### D-305. Account delete pe reviews

- **Faisla:** customer account delete kare to uske chhape reviews ke star aur text rehte hain; naam ki jagah "Deleted customer", aur "Verified purchase" ka nishaan rehta hai; review ki photos hat-ti hain.
- **Wajah:** Claude ki salah, owner ne maani: rating sach rehti hai (D-139, D-154), aur chehre wali photo (D-155) account ke saath chali jaati hai.
- **Chhode vikalp:** review poora hatana (brand ki rating achanak badalti); sab rakhna, sirf naam hatana (chehre wali photo bina account ke rehti).
- **Kab dobara khulega:** Lawyer ki raay, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** text me customer ne khud apni pehchaan likhi ho to wo rehti hai; report ya staff se hat sakti hai. Kanooni detail jaanchi nahi: erase ka haq aur maqsad poora hone pe erase (CL-091, CL-093) reviews pe kaise laagu, Lawyer se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436, D-438):** Lawyer (AI) ne jaancha (2026-11-22): delete pe review se account aur order ka link hatta hai, "Verified purchase" sirf flag rehta hai; customer maange to review hatta hai; delete screen pe "Also delete my reviews" ka vikalp (D-438).

### D-306. Purane orders ka archive

- **Faisla:** band order (delivered, return ki khidki aur khule maamle khatam) ki poori detail misaal 13 mahine live rehti hai; uske baad mahine ke compressed archive me. Orders ki list me saar (number, tareekh, rakam, items ke naam); detail kholne pe archive se (misaal 1 se 2 second); invoice hamesha finance se. Design R1 me (`closedAt`, `archivedAt`, ek chhota `order_index`); archive ka job tab chalu jab commerce ki jagah 50% pahunche.
- **Wajah:** Claude ki salah, owner ne maani: ₹0 pe 100 orders/din pe commerce ka 0.5 GB lagbhag 1.7 saal me bharta hai ([ARCHITECTURE.md](ARCHITECTURE.md) §9); archive se purana order review (D-135), return (D-221), recall (D-129) aur support ke kaam ka rehta hai.
- **Chhode vikalp:** har order hamesha live (₹0 pe lagbhag 1.7 saal me ruk); 13 mahine ke baad sirf saar aur invoice (support aur R2 ka "dobara order" D-178 kamzor).
- **Kab dobara khulega:** asli naap, paid plan, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-307. Baaki cheezon ke rakhne ke samay

- **Faisla:** jin cheezon ka samay pehle tay nahi tha, unke samay (misaal, sab settings me): in-app inbox ki khabar 180 din; bheje emails ka record (bina code) 90 din; cart bina chhue 90 din; wishlist account tak, 200 items tak; waitlist (D-046) area khulne ki khabar ke 30 din baad, warna 1 saal; band sessions ka record 30 din; daam ka itihaas (D-061) 400 din live, purana audit me 2 saal (SR-076); zero result ke shabd (D-152) 90 din; fraud ke signals (SR-058) 2 saal; owner ke aankde (D-149) 3 saal.
- **Wajah:** Claude ki salah, owner ne maani: har cheez ka samay uske kaam jitna; D-191 se D-194 aur D-250 ki classes ke bahar ki cheezon ke TTL indexes aur jagah isi se.
- **Chhode vikalp:** personal data wali sab cheezein 1 saal (jagah zyada); sab 90 din (waitlist aur fraud ke pattern kho jaate).
- **Kab dobara khulega:** asli naap, Lawyer ki raay, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** TTL indexes pehle din se. Lagbhag 13 May 2027 se kanooni rok (D-250) in cheezon pe bhi laagu ho sakti hai: uski seema Lawyer se nahi jaanchi.

### D-308. Order number ka roop

- **Faisla:** customer ko dikhne wala order number 10 ank ka random jaisa number, aakhri ank check digit (jaise `4827-1930-56`); unique index, takrav pe dobara number. Return aur daawe ke numbers wahi roop, apne prefix ke saath.
- **Wajah:** Claude ki salah, owner ne maani: din ya kul orders ki ginti bahar nahi dikhti, aur galat type kiya number check digit se pakda jaata hai.
- **Chhode vikalp:** tareekh aur din ki ginti (din ki bikri ka andaza bahar); lagataar ginti (kul orders saaf dikhte).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** invoice ka number alag hai (ARCHITECTURE §1.7, bina gap); order number push (D-195), emails aur seller ki report (D-143) me jaata hai.

### D-309. Finance ke band financial years

- **Faisla:** jis FY ka annual return aur sudhaar ki khidki band ho gayi, uske journals, documents aur lines ek encrypted, hash se band export file (har FY ek) me private file storage (D-284) pe jaate hain. Neon me us FY ke closing balances, documents ki list (number, tareekh, rakam, hash) aur file ka hash rehta hai. Purani detail ke liye file ko ek alag database me restore. File backup command (D-013) me bhi. Design ab (`fy` column, documents ki list, hash); kaam pehla FY band hone ke baad.
- **Wajah:** Claude ki salah, owner ne maani: books 8 FY (ARCHITECTURE §1.1, CL-131) aur tax documents 72 mahine (CL-021) rakhne hain, par ₹0 pe 100 orders/din pe Neon lagbhag 1.4 se 2.8 saal me bharta hai.
- **Chhode vikalp:** sab Neon me (bharne pe paid plan, warna finance aur pack ruke, R-028); band FY ki lines mahine ke saar me milana (books ki detail badalti, CL-131 ke khilaaf).
- **Kab dobara khulega:** Neon ki asli jagah ki jaanch ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2), CA ki raay, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** purane saal ki detail turant nahi (restore chahiye), aur ek file ki suraksha. Kanooni detail jaanchi nahi: export file books ka "electronic roop" maani jaaye ya nahi, aur asli business pe India me roz ka backup (CL-131), CA (aur Lawyer) se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): asli business pe export file ki copy India ke backup me, Registrar ko provider ki jaankari, aur key ki do alag copies (CL-131).

### D-310. Data batch 1: ids, numbers, paisa aur samay

- **Faisla:** ids, numbers, paisa aur samay ke 10 niyam aur numbers ki table [ARCHITECTURE.md](ARCHITECTURE.md) §10.1 me: ObjectId aur naam wale `_id`, finance ke `bigint` keys, client ke UUIDv7 ka sirf hash, rakam integer paise (BSON `long`, PostgreSQL `bigint`), rates basis points, UTC timestamps aur `istDay`, bahar ke numbers `counters` se, aur seller ka code 3 characters (§1.7 ki misaal badli). Numbers misaal, settings me.
- **Wajah:** Claude ki salah, owner ne maani: rakam aur rounding ki galti jad se band (§1.8), aur ids aur numbers ka ek roop saari services me.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (data ka bunyadi roop baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-311. Data batch 2: transactions, concurrency aur platform collections

- **Faisla:** 13 niyam aur har service ki platform collections ki table [ARCHITECTURE.md](ARCHITECTURE.md) §10.2 me: transaction helper, ek transaction me badlav aur outbox, `version` aur 409, purani halat filter me, "ek hi" wali cheezon ke unique indexes, counters pe conditional `$inc`, copies ka `srcVersion`, dispatcher ke niyam, band subscriber pe koshish ki ginti nahi, aur PostgreSQL ke locks aur retries.
- **Wajah:** Claude ki salah, owner ne maani: do scans, do staff ya dobara aaya event ek kaam do baar nahi karta; finance ka database band ho to events dead letter me nahi jaate (R-028).
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (concurrency ke niyam baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-312. Data batch 3: personal data, retention aur kanooni rok

- **Faisla:** 11 niyam aur delete ki table [ARCHITECTURE.md](ARCHITECTURE.md) §10.3 me: har collection ki retention class (CI ka pehra), business cheezein sirf `archived`, erase = field hatana ya delete, rok ki copy `sealed_records` me alag key se, field encryption aur blind index (SR-063), codes sirf hash, delivery code encrypted (customer ko dikhana zaroori), PAN aur bank finance me, naam aur pata sirf tax archive me, aur account delete pe har service ka kaam.
- **Wajah:** Claude ki salah, owner ne maani: delete (D-151, SR-066), kanooni rok (D-250, D-262) aur tax archive (D-225) ek doosre ko tode bina saath chalte hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (delete aur rok ka tareeka baaki).
- **Kab dobara khulega:** Security Architect ka doosra run, Lawyer ki raay, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** SR-063 me "baaki codes sirf hash" se delivery code ka apvaad: Security Architect ke doosre run me pakka. Reviews pe delete D-305 se.

### D-313. Data batch 4: migrations, release steps, seeds aur M0 ki aadatein

- **Faisla:** 10 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §10.4 me: lease ke peeche release step aur fingerprint, index ka naam aur roop, expand aur contract do releases me, idempotent data migrations, alag release user, finance ki numbered SQL migrations (Neon ke pehle kaam pe), zaroori fields pe validators, cursor wali lists aur collection scan ka pehra, seeds (demo me koi asli personal data nahi), aur backup ka roop.
- **Wajah:** Claude ki salah, owner ne maani: deploy ke waqt do instance aur M0 ke 100 ops/second me badlav bina downtime ke aur dobara chalne layak.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (migrations ka tareeka baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** backup ka asli chalna DevOps / SRE ke saath (D-013).

### D-314. Data batch 5: commerce ke orders, stock aur reservation

- **Faisla:** 14 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §10.5 me: order ka ek document, batch ke level pe stock (`stock_batches`, `stock_balances`, `stock_bins`, `stock_movements`), place order ek transaction me, FEFO, dikha hua batch hi, prepaid reservation ka timer, der se payment pe usi MRP aur expiry ka batch ya ek refund, pack ke teen kadam (`packSeq`), cancel sirf pack se pehle, raat ki stock jaanch, storage fee ki ghadi, recall ki list, aur band orders ka archive (D-306).
- **Wajah:** Claude ki salah, owner ne maani: stock kabhi minus nahi (SR-045), customer ko dikhe batch ka MRP aur expiry hi milte hain (D-064, D-067), aur pack pe invoice dobara nahi banta.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (commerce ka data baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-315. Data batch 6: finance ka PostgreSQL

- **Faisla:** 15 niyam aur tables ki list [ARCHITECTURE.md](ARCHITECTURE.md) §10.6 me: 7 schemas, journal ka barabar hona (deferred trigger), ek ghatna ek journal, books pe sirf insert, band mahina, bina gap number (series row ka lock), cancel aur credit note, pack ki idempotency, tax archive, payout ke do haath (D-189), TDS aur TCS, `sys` tables aur roz ka purge, dispatcher aur ticker sirf jaage finance pe, aur `pg` ke saath query builder (ORM nahi).
- **Wajah:** Claude ki salah, owner ne maani: books ke niyam (§1) database ke constraints se pakke, aur Neon ke CU-ghante bachte hain (R-014).
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (finance ka data baaki).
- **Kab dobara khulega:** CA ki raay, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-316. Data batch 7: baaki services ke data niyam

- **Faisla:** 10 niyam [ARCHITECTURE.md](ARCHITECTURE.md) §10.7 me: identity (unique email aur parivaar D-304, credentials alag, refresh token, codes ki koshishein, delete ka timer), notify (chhat ka counter, OTP DB me nahi), payments (webhook ka event id, refund ki seema, ek parcel ek QR), catalog (ek brand ek seller, barcode unique, listing versions, daam ka itihaas, ek review), logistics (address save nahi, code ka milaan, location sirf kuch pal) aur support (daawe ki khidki, rakam ki seema, appeal).
- **Wajah:** Claude ki salah, owner ne maani: har service ke "ek hi" wale niyam aur personal data ki jagah data ke level pe pakke.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (baaki services ke niyam baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** logistics ko naam, address aur phone maalik se chahiye; ye raasta (sync list ya offline data) tay faislon pe dhyaan ke points ke saath aage.

### D-317. Data batch 8: audit, media, logs aur jagah

- **Faisla:** 7 niyam aur clusters ki table [ARCHITECTURE.md](ARCHITECTURE.md) §10.8 me: audit ka sirf insert aur find wala user, din ki chain aur gzip chunks, chunk ki umar setting, media ka record aur rok, logs ke chunks ka TTL, band records ka mahine ka archive (likho, hash jaancho, phir delete), aur har collection ka roz ka naap aur alert.
- **Wajah:** Claude ki salah, owner ne maani: Atlas ke 0.5 GB me audit sabse pehle bharta hai (R-031); design target (D-283) aur ₹0 ki seema alag aur saaf likhi.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (jagah ka plan baaki).
- **Kab dobara khulega:** asli naap, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** audit ka sirf insert user M0 pe custom roles milne pe tika hai: jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 me.


### D-318. Database Architect ke risks

- **Faisla:** 7 naye risks [RISKS.md](RISKS.md) me: R-036 (Neon ki jagah me books ke 8 FY nahi samaate), R-037 (sale ke din hot documents pe takraav), R-038 (copies peeche ya galat), R-039 (field encryption ki key), R-040 (nayi collection bina retention class ke), R-041 (ek release me jodna aur hatana), R-042 (audit ka chunk job ruke). Sab bachav ke saath `Khula`.
- **Wajah:** Claude ki salah, owner ne maani: har ek ka bachav [ARCHITECTURE.md](ARCHITECTURE.md) §10 me likha hai, par ₹0 aur ek insaan ke kaam me khatra bacha hai.
- **Chhode vikalp:** kuch `Maana` (owner ne koi nahi chuna); risks rokna (khatre chhupe rehte).
- **Kab dobara khulega:** asli naap, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-319. Data ke 5 sudhaar

- **Faisla:** (1) [ARCHITECTURE.md](ARCHITECTURE.md) §2.3 me sync call logistics → commerce: assign aur Delivery sync ke waqt parcel ka naam, address aur phone (resolver), logistics me copy nahi. (2) §2.2 me finance `commerce.orderLine.delivered` aur `commerce.parcel.packVoided` bhi leta hai. (3) Pack adhoora rahe ya dobara ho to commerce `commerce.parcel.packVoided` (parcel, seller, `packSeq`) bhejta hai; finance dispatch se pehle us invoice ko cancel karta hai (§10.5 niyam 9). (4) [security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md) SR-063 me: delivery code encrypted, kyunki customer ko dikhana zaroori hai; milaan server pe; baaki codes sirf hash. (5) §9 ki ₹0 table me Neon ki jagah ki line.
- **Wajah:** Claude ki salah, owner ne maani: inke bina partner ko darwaze ka pata nahi milta, seller ka payable (D-081) aur delivery fee ka invoice (§1.6) delivered ke pal pe nahi bante, aur pack dobara hone pe galat invoice reh jaata.
- **Chhode vikalp:** kuch hi sudhaar (owner ne sab maane); rokna (kamiyaan bani rehti).
- **Kab dobara khulega:** Security Architect ka doosra run, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** sync calls ki list me ek call aur commerce ka ek naya event. Delivery code ka apvaad pehle D-312 ke asar me tha; ab SR-063 me likha.

### D-320. Delete ke baad seller ki invoice copy

- **Faisla:** customer ka account delete hone ke baad bhi seller apne invoice ki copy (₹50,000 ya zyada pe customer ke naam aur pata ke saath, D-226) ek-ek karke finance ke tax archive se download kar sakta hai, finance ke raaste, har download audit me ([ARCHITECTURE.md](ARCHITECTURE.md) §10.3 niyam 12).
- **Wajah:** Claude ki salah, owner ne maani: seller ka 72 mahine ka record (CL-021) poora rehta hai, aur naam aur pata sirf ek band jagah se, audit ke saath, nikalta hai.
- **Chhode vikalp:** copy sirf jaari hote waqt (seller copy kho de to wapas nahi); delete pe sellers ko suchna (har delete ki baat bahar).
- **Kab dobara khulega:** Lawyer ya CA ki raay, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** SR-088 (seller ko invoice ki copy) ke saath tax archive ka ek padhne ka raasta. Kanooni detail jaanchi nahi: delete ke baad seller ko customer ka naam aur pata dena (CL-020, CL-021), Lawyer (ya CA) se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): theek, badlav nahi.

### D-321. Kanooni rok aur technical records

- **Faisla:** lagbhag 13 May 2027 se "sab data 1 saal" ki rok (D-250 niyam 2) me retention class `tech` ke records (OTP ke hash, idempotency ke jawab, sessions, outbox, inbox) nahi aate; unka personal data (IP, samay) request logs me pehle se 1 saal rehta hai (D-285) ([ARCHITECTURE.md](ARCHITECTURE.md) §10.3 niyam 4).
- **Wajah:** Claude ki salah, owner ne maani: in records ki ginti bahut zyada hai, aur har deletion pe rok ki copy har cluster ki jagah kha jaati (R-031).
- **Chhode vikalp:** sab rok me (jagah bhaari); sirf personal data wale technical records rok me (har collection pe alag faisla).
- **Kab dobara khulega:** Lawyer ki raay, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** Kanooni detail jaanchi nahi: `tech` class ko rok se bahar rakhna D-250 ki seema me aata hai ya nahi (CL-093), Lawyer se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): chhoot tabhi jab session, OTP aur outbox ke asal kaam ka saboot 1 saal security events, audit ya logs me rahe; iska test ([ARCHITECTURE.md](ARCHITECTURE.md) §10.3 niyam 4).

### D-322. Server ko jagaane ka samay

- **Faisla:** bahar ka pinger live server ko ghante me ek baar, 09:00 se 22:00 IST (din me 14 baar) jagaata hai. Raat ko server soya rehta hai; jo kaam user karta hai wo server ko waise bhi jagata hai, aur raat ke samay wale kaam jaagte hi sweep se pakde jaate hain ([ARCHITECTURE.md](ARCHITECTURE.md) §4 niyam 1).
- **Wajah:** Claude ki salah, owner ne maani: bina user ke sirf roz ke kaam aur saar bachte hain, unke liye ghante ki jaag kaafi hai, aur Render ke mahine ke 750 ghante (R-008) me sabse zyada jagah bachti hai (lagbhag 115 ghante, upar se asli use).
- **Chhode vikalp:** din me lagataar jaaga, 09:00 se 23:00 IST (lagbhag 435 ghante, provider ki policy ka jokhim zyada); 24 ghante jaaga (750 me lagbhag koi jagah nahi, ek galti pe mahine ke baaki din band).
- **Kab dobara khulega:** asli business ke waqt (paid hosting), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** [ARCHITECTURE.md](ARCHITECTURE.md) §9 ka "raat ko server soya" isi niyam se mel khaata hai; D-056 ki "24 ghante bhi fit" wali line sirf ghanton ka hisaab hai, server 24 ghante jagaaya nahi jaata. Pinger ka tool aur uski kamiyaan (misaal GitHub ka schedule late ya chhoot sakta hai aur sirf default branch pe chalta hai) OPERATIONS ki batch me. Din me samay wale kaam zyada se zyada lagbhag 1 ghanta late. R1 me pehle live deploy se.
- **Jod (owner, 2026-11-21, D-349):** app use ho raha ho to app ki background ping (misaal har 10 minute) bhi server ko jaaga rakhti hai, raat ko bhi.
- **Jod (owner, 2026-11-22, D-424):** cron-job.org pe har jagane ke samay do ping, taaki 30 second ke timeout ke lagataar fail se job band na ho.

### D-323. Databases ke backup ki ginti

- **Faisla:** backup command (D-013) har release se pehle aur hafte me ek baar (misaal Sunday) chalta hai. Aakhri backup 8 din se purana ho to hafte ki jaanch me laal nishaan. Ye sirf databases ka hai; media provider ki files ka backup nahi (D-303).
- **Wajah:** Claude ki salah, owner ne maani: Atlas ke free cluster pe provider ka backup nahi, aur Neon free me sirf 6 ghante tak ka restore aur ek snapshot hai, to backup ki ginti hi data kho jaane ki seema hai; R1 me asli data kam hai, aur hafte ka ek kaam owner ke hafte ke 30 ghante (D-009) me fit hai. Provider ke tathya DevOps / SRE agent ne 2026-11-21 ko jaanche; main session ne source dobara nahi khola.
- **Chhode vikalp:** sirf har release se pehle (mahine bhar ka data jokhim); har release se pehle aur roz (owner ka roz samay, laptop pe roz badalti personal data ki copy, providers ke transfer ka zyada hissa).
- **Kab dobara khulega:** asli business ke waqt, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** data jokhim lagbhag 7 din. Backup ka niyam aur restore ka abhyaas OPERATIONS ki batch me. Laptop pe backup ki copies ka jokhim R-023 me. Kanooni detail jaanchi nahi: asli business pe company ke books ka India me backup (CL-131) kitni baar zaroori, Lawyer ya CA se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): R1 me theek, badlav nahi.

### D-324. Alerts dekhne ka samay

- **Faisla:** owner ops inbox din ke tay samay pe dekhta hai (misaal 09:00, 14:00, 20:00 IST). Gambhirta 1 (paisa, dastavez, staff ya provider account, data leak ka shak, sarkari order) ka browser push owner ke browser pe raat me bhi aata hai; gambhirta 2 aur 3 subah dekhe jaate hain.
- **Wajah:** Claude ki salah, owner ne maani: kai ghadiyaan chhoti hain (CERT-In ko 6 ghante, D-248; sarkari order pe 3 ghante aur nagnata wali report pe 2 ghante, D-251), aur raat ko server soya rehta hai (D-322), to gambhirta 1 ke alerts raat me kam aayenge, par jo aayein wo chhootein nahi.
- **Chhode vikalp:** sirf din me (raat ki ghatna pe kanooni ghadi chhoot sakti hai); har alert pe 24 ghante push (har chhote alert pe neend aur thakaan).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** incident ka kram (SR-084) aur owner ko alerts (SR-078) is samay ke saath OPERATIONS ke runbook me. Gambhirta ki list SR-084 wali hi. CERT-In ki 6 ghante ki ghadi incident pata chalne se ginti hai (D-248). Kanooni detail jaanchi nahi: 2 ya 3 ghante wali ghadiyaan ek insaan ke system pe kaise poori hon, Lawyer se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): CERT-In ke 6 ghante alert ke samay se ([OPERATIONS.md](OPERATIONS.md) §8 niyam 2); 2 aur 3 ghante wali ghadiyon ke liye asli business se pehle doosra on-call insaan ([COMPLIANCE.md](COMPLIANCE.md) §13).

### D-325. Packages ka npm pe publish

- **Faisla:** abhi koi package npm pe publish nahi hota. Har package `private: true` rehta hai, aur CI iska pehra deta hai. R1 ke baad owner dobara dekhe.
- **Wajah:** Claude ki salah, owner ne maani: publish har package ke version, changelog aur supply chain (R-026) ka bojh laata hai, jo R1 ke order flow me madad nahi karta.
- **Chhode vikalp:** R1 ke baad chune hue packages public npm pe, trusted publishing aur provenance ke saath (R1 ke baad versions aur supply chain ka kaam); har package har release pe publish (sabse zyada bojh aur jokhim).
- **Kab dobara khulega:** R1 ke baad, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** D-023 ke packages CLI pe naya kaam tab tak nahi. CI me `private: true` ka check OPERATIONS ki batch me. npm pe publish, `npm login/logout` aur `npm trust` hamesha sirf owner ke kehne pe.
- **Badla (owner, 2026-11-22, D-445):** packages ka poora flow R1 se pehle; saare packages public npm pe, publish owner karta hai; har README me "asal me private ya public" ka note. `npm login/logout` aur `npm trust` ab bhi sirf owner ke haath.

### D-326. OPERATIONS batch 1: environments aur laptop ka setup

- **Faisla:** 10 niyam [OPERATIONS.md](OPERATIONS.md) §1 me: teen jagah (laptop, CI, live), koi staging nahi, laptop ka infra aur version ka mel, sirf zaroori containers, `.env.example` ke teen hisse, ek command ka setup. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: laptop aur live ka farak (version, Redis ki memory) bugs chhupata hai, aur laptop, tests aur CI kabhi live data ko na chhooein.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (laptop ka setup baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-327. OPERATIONS batch 2: CI aur branch ke pehre

- **Faisla:** 12 niyam [OPERATIONS.md](OPERATIONS.md) §2 me: ek `check` job, `guard` (secret scan, branch flow, `npm audit`), static checks, asli containers pe tests aur repo ke pehre, supply chain, CI me koi production secret nahi, rulesets. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: Render aur Vercel sirf green `check` pe deploy karein, aur public repo me secrets aur supply chain ka pehra ho (SR-082).
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (deploy aur branches ka pehra baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-328. OPERATIONS batch 3: release, deploy, migrations aur rollback

- **Faisla:** 12 niyam [OPERATIONS.md](OPERATIONS.md) §3 me: release ka kram, Render aur Vercel ki settings, SIGTERM pe band hona, release step, expand aur contract, sirf ek release peeche rollback, smoke check, hotfix, release ka note. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: Render sirf pichhle 2 deploys tak wapas ja sakta hai, aur expand aur contract ke bina rollback data tod sakta hai.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (release ka kram baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-329. OPERATIONS batch 4: secrets aur config

- **Faisla:** 10 niyam [OPERATIONS.md](OPERATIONS.md) §4 me: secrets ki table (value kabhi nahi), kaunsa secret kahan, test aur live keys alag, config ka schema, do values ke saath badlav, kab badalna, providers pe MFA, settings DB me. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: repo public hai; secret kahan rahe, kaise badle aur test ya live key ka farak pehle se tay ho.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (secrets ka kram baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Badla (owner, 2026-11-22, D-441):** `.env.example` ke LOCAL, OPTIONAL aur PRODUCTION hisson ki jagah DEVELOPMENT, TEST aur PRODUCTION; har environment ki apni file; koi optional key ya default nahi.

### D-330. OPERATIONS batch 5: soya server, jagana aur samay wale kaam

- **Faisla:** 12 niyam [OPERATIONS.md](OPERATIONS.md) §5 me: jagane ke raaste, pinger sirf `/wake` ya `/health`, jagane ki khidki (D-322), do call aur UptimeRobot ka samay, jaag pe sweep, cold start 90 second, ghanton ka hisaab, Key Value khaali hone pe, lamba break aur Atlas resume. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: free server 15 minute me so jaata hai; D-322 ka niyam lagu karna hai, aur GitHub ke schedule ki kamiyaan sambhalni hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (jagane ka kram baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-331. OPERATIONS batch 6: backup aur restore

- **Faisla:** 12 niyam [OPERATIONS.md](OPERATIONS.md) §6 me: backup me kya aur kya nahi, providers ke backup pe bharosa nahi, kab (D-323), kahan, manifest, transfer ki seema, pehle laptop pe restore, production restore ka kram, har 3 mahine abhyaas, RPO aur RTO. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: free tier pe providers ka backup nahi milta, aur restore ke abhyaas ke bina backup pe bharosa nahi.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (backup ka bharosa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-332. OPERATIONS batch 7: monitoring, health aur alerts

- **Faisla:** 9 niyam [OPERATIONS.md](OPERATIONS.md) §7 me: `/health`, `/ready` aur `/wake`, alerts ke teen raaste, gambhirta ke teen level, alerts ki ginti ki seema, bahar ke free alerts, ops page, logs ki umar, "dead man" check. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: soye server pe hamare apne alerts nahi bante, isliye bahar ke free alerts bhi chahiye.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (alerts ka dhaancha baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-333. OPERATIONS batch 8: incident ke runbooks

- **Faisla:** 12 niyam [OPERATIONS.md](OPERATIONS.md) §8 me: ek dhaancha, jawab ka samay (D-324), data leak (D-248), secret leak, provider account pe kabza, laptop kho jaaye, OOM, free tier khatam, sarkari order, chhote kram, seekh aur saal ka abhyaas. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: kanooni ghadiyaan chhoti hain (D-248, D-251), aur sab ek hi insaan sambhalta hai.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (incident ka kram baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** Kanooni detail jaanchi nahi: data leak me "pakka" ki paribhasha aur users ko khabar ka samay, Lawyer se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): data leak ki paribhasha DPDP s.2(u) se, aur ghadi bharosa hote hi ([OPERATIONS.md](OPERATIONS.md) §8 niyam 3).

### D-334. OPERATIONS batch 9: capacity aur free tier ki nigrani

- **Faisla:** 7 niyam [OPERATIONS.md](OPERATIONS.md) §9 me: hafte ki jaanch, numbers ki table git ke bahar, 70% pe kaam, ₹0 ki table har 6 mahine dobara, ek hi Render service, Vercel ke deploys, repo personal account me. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: free sharten bina khabar badal sakti hain, aur 70% pe pehle se kaam ho to service band nahi hoti.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (nigrani baaki).
- **Kab dobara khulega:** har 6 mahine ki jaanch (§9 niyam 4) me providers ki sharten badlein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-335. OPERATIONS batch 10: 512 MB pe memory ka naap

- **Faisla:** 7 niyam [OPERATIONS.md](OPERATIONS.md) §10 me: Docker me 512 MB aur kam CPU pe naap, chaar halat, kya naapna, nateeja aur D-049 kab khule, dobara naap, live se milaan, script sirf laptop pe. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: R-007: bundle mode 512 MB me chalega ya nahi, ye R1 se pehle naap se pata chalna chahiye.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (memory ka jokhim bina naap ke).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-336. OPERATIONS batch 11: dependencies aur packages ka publish

- **Faisla:** 8 niyam [OPERATIONS.md](OPERATIONS.md) §11 me: mahine ke dependency PRs, naye dependency ka review, Node ka version pinned, Atlas ka version, merge owner kare, `private: true` ka pehra (D-325), publish ka plan bane to uske niyam, fake registry. Numbers misaal, settings me ya code ke saath pakke.
- **Wajah:** Claude ki salah, owner ne maani: supply chain ka jokhim (R-026) aur D-325 ka pehra CI me chahiye.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (dependencies ka kram baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Jod (owner, 2026-11-23, D-461):** niyam 1 me security alert ka fix `prerelease` se (GitHub ke security PR band), images ke sirf patch, aur 7 din ka cooldown.

### D-337. DevOps / SRE ke risks

- **Faisla:** 12 naye risks [RISKS.md](RISKS.md) me: R-043 (GitHub ka schedule late ya band), R-044 (Render keep-alive ki policy), R-045 (rollback sirf do deploys tak), R-046 (providers ka backup nahi, apna sirf laptop pe), R-047 (Neon ka transfer), R-048 (logs ki chhoti umar), R-049 (cold start aur 120 second), R-050 (alerts ek insaan pe), R-051 (secrets ka haath se badlav), R-052 (free sharten badalna), R-053 (Atlas ka version), R-054 (public repo me kamzori ki detail). Sab bachav ke saath `Khula`.
- **Wajah:** Claude ki salah, owner ne maani: har ek ka bachav [OPERATIONS.md](OPERATIONS.md) me likha hai, par ₹0 aur ek insaan ke kaam me khatra bacha hai.
- **Chhode vikalp:** kuch `Maana` (owner ne koi nahi chuna); risks rokna (khatre chhupe rehte).
- **Kab dobara khulega:** asli naap ya providers ki sharten badlein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** Kanooni detail jaanchi nahi: R-050 me kanooni ghadiyaan chhootne ka asar, Lawyer se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): kanooni asar sirf R-048 (CERT-In ke 180 din) aur R-050 (D-324) me.

### D-338. Operations ke 6 sudhaar

- **Faisla:** 6 chhote sudhaar: (1) [ARCHITECTURE.md](ARCHITECTURE.md) §10.4 niyam 1 me schema wala hissa listen se pehle aur lambi data migration background me; (2) SR-078 me UptimeRobot ka check jaage server pe; (3) SR-080 me CI ka secret scan asli pehra, aur repo ke push protection ki jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 me; (4) SR-084 me LESSONS ki line fix live hone ke baad hi; (5) D-024 me jod: default branch badalne se pehle scheduled workflows nayi default branch pe; (6) [RISKS.md](RISKS.md) §2.1 me 10 Atlas projects ki ginti.
- **Wajah:** Claude ki salah, owner ne maani: ye chhoti baatein chhoot jaayein to deploy ka health check fail, jhoothe alerts, ya chupchaap band jagana ho sakta hai.
- **Chhode vikalp:** kuch sudhaar (owner ne koi nahi chuna); koi sudhaar nahi (kamiyaan bachi rehti).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-339. Stack me jod: Zustand aur pino

- **Faisla:** D-001 ke stack me do cheezein judti hain:
  1. **Frontend:** state management ke liye Zustand.
  2. **Backend:** logger pino, aur uske saath pino-pretty.
- **Wajah:** owner ka faisla (2026-11-21).
- **Chhode vikalp:** koi vikalp nahi rakha gaya; owner ne seedha chuna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Owner.
- **Asar (Claude):**
  - Server se aaya data TanStack Query me hi rehta hai (D-001; [ARCHITECTURE.md](ARCHITECTURE.md) me har app ka typed client TanStack Query ke saath). Zustand browser ki apni state ke liye (jaise khule panels, filters ka draft). Zustand ka `persist` (browser storage) bhi SR-027 ke andar: token ya user ka data nahi, sirf theme jaisi pasand.
  - D-297 ([ARCHITECTURE.md](ARCHITECTURE.md) §8) ke structured JSON logs pino se. pino-pretty sirf local development me logs padhne ke liye (dev dependency); CI aur production ke logs JSON hi rehte hain, taaki D-297 na toote.

### D-340. Brand ke rang

- **Faisla:** saare apps ke brand rang garam rose, gehra plum aur champagne gold accent ke saath, garam neutrals (ivory se ink). Misaal: rose `rgb(214, 51, 108)`, plum `rgb(92, 26, 70)`, gold `rgb(196, 154, 82)`, ivory `rgb(253, 248, 245)`, ink `rgb(28, 22, 25)`. Button ke hover aur pressed roop hamesha gehre, kabhi halke nahi (rose pe safed text 4.62:1, AA ke paas).
- **Wajah:** Claude ki salah, owner ne maani: beauty category me garam rose aur plum pehchaan banate hain, garam neutrals skin tones ki photos ke saath kam takraate hain, aur poori scale ke contrast pehle se gine ja sakte hain.
- **Chhode vikalp:** neutral premium (pehchaan kam); halka pastel (contrast ka kaam aur galti ka mauka zyada).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** poori scale (50 se 950) aur har jodi ka contrast [DESIGN.md](DESIGN.md) ki batch me aayega. Contrast ratios UX / Product Architect agent ne WCAG ke formula se gine, kisi audit tool se nahi: CI ka contrast check hi pakka saboot hoga.

### D-341. Fonts

- **Faisla:** body aur UI ke liye Plus Jakarta Sans, Customer app ki headings ke liye Fraunces; dono variable fonts, OFL license, self-hosted (apne app ke saath Vercel se, bahar ka font CDN nahi). Sirf Latin subset jisme ₹ (U+20B9) ho, woff2 me; `font-display: swap` aur sirf ek preload. Daam aur tables hamesha body font me `tabular-nums` ke saath. Staff apps me sirf sans.
- **Wajah:** Claude ki salah, owner ne maani: Customer app ko brand ka roop, staff apps halke, aur ₹ aur ank har device pe ek jaise.
- **Chhode vikalp:** ek hi sans font saare apps me (roop saada); system font stack (₹ aur ank har device pe alag).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** Customer app ki pehli load pe lagbhag 70 KB zyada (misaal). Fonts ka license CL-125 ki list me. Kanooni detail: Lawyer ya CA se nahi jaancha.
- **Jod (owner, 2026-11-22, D-425):** Google Fonts ka `latin` subset ₹ nahi rakhta, to self-host ke liye `latin` aur U+20B9 ka apna subset; build ka test waisa hi.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): OFL ke saath apna subset jaayaz; subset me license ki metadata, OFL.txt files ke saath, aur Credits pe font ka copyright ([DESIGN.md](DESIGN.md) DS-4.1).

### D-342. Dark theme

- **Faisla:** R1 se saare apps me light aur dark theme. Default system ki setting; har app me toggle (Light, Dark, System); pasand sirf browser storage me (SR-027). Print, PDF aur labels hamesha light.
- **Wajah:** Claude ki salah, owner ne maani: tokens ek baar bante hain; staff raat me aur partners dhoop me kaam karte hain, dono ko apni pasand chahiye.
- **Chhode vikalp:** R1 me sirf light, toggle R2 me (R2 me har screen dobara dekhna); Customer app sirf light (ek app ka alag niyam).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** har screen ka contrast aur accessibility test (axe) dono themes me; screenshot (visual) tests sirf mukhya screens pe (R-057, [RULES.md](RULES.md) RT-29, D-385).

### D-343. Customer app ki neeche ki bar

- **Faisla:** phone pe Customer app ki neeche ki bar me 5 tabs: Home, Categories, Orders, Cart, Account. Search har list aur Home ke header me hamesha khula; wishlist header ke dil (heart) ke icon se. Orders me delivery code (D-072) ka card sabse upar.
- **Wajah:** Claude ki salah, owner ne maani: door pe delivery code ek tap me khulta hai, aur search header me pehle se hai.
- **Chhode vikalp:** Search ka tab aur Orders Account ke andar (delivery code do tap door); neeche bar nahi, hamburger menu (har cheez ek tap aur door).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-344. Search ke sujhaav

- **Faisla:** search box ke sujhaav categories, brands aur concerns ki chhoti public list se aate hain: list ek public GET se, CDN pe cache (misaal 10 minute, SR-004 ki public cache list me), aur filter browser me hi. Products ka search Enter ya search button pe.
- **Wajah:** Claude ki salah, owner ne maani: ek customer ki ek call, sujhaav turant, aur ₹0 ke server pe har akshar ka bhaar nahi ([ARCHITECTURE.md](ARCHITECTURE.md) §9).
- **Chhode vikalp:** sujhaav nahi (dhoondhna dheema); har akshar pe server se product sujhaav (free tier pe bhaar aur der).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** product ke naam ka sujhaav nahi; zero result pe sujhaav D-152 se. SR-004 ki public cache list me ye route judna hai (Security Architect ka doosra run).

### D-345. Checkout ke kadam

- **Faisla:** cart se order do screens me:
  1. **Checkout:** address, delivery ki tareekh ka vaada, payment ka tareeka, har item ka batch ka MRP aur expiry, poora breakup, aur "Place order".
  2. **Payment:** sirf online payment pe, jahan gateway khulta hai; delivery pe UPI ho to "Place order" ke baad seedha order ki screen.
- **Wajah:** Claude ki salah, owner ne maani: ek nazar me poora order, aur gateway ki script sirf Payment route pe (SR-006).
- **Chhode vikalp:** chaar kadam ka wizard (kadam aur server calls zyada); ek hi screen jisme gateway bhi khule (bina payment wale kaam bhi gateway ki script ke saath).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** "Place order" pe hi stock rukta hai (D-118), to 15 minute ka timer Payment screen pe. Order se pehle ki jaankari D-067, D-107 aur CL-071 ke hisaab se Checkout pe.

### D-346. Browser push ki ijazat

- **Faisla:** Customer app browser notifications ki ijazat pehle order ke baad maangta hai: order ki screen pe apna card ("Get delivery updates on this device?" jaisa), "Turn on" aur "Not now" barabar ke buttons ke saath; "Turn on" pe hi browser ka prompt. "Not now" ke baad misaal 30 din tak card nahi. Account → Notifications me hamesha.
- **Wajah:** Claude ki salah, owner ne maani: wajah saaf ho to log zyada haan kehte hain aur browser ka "Block" kam hota hai; "Not now" ke baad bhi raasta khula rehta hai.
- **Chhode vikalp:** sign-up ke turant baad prompt ("Block" zyada); kabhi apne aap nahi (push wale kam, emails zyada).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** pehle order se pehle push nahi: area khulne ki khabar (D-141) unhe email se hi. Emails ki din ki chhat (D-142) pe asar QA aur DevOps ki ginti me.

### D-347. Address: form aur Ola Maps

- **Faisla:** customer address do raaston se de sakta hai, dono ek hi screen pe. Niyam:
  1. **Form:** address ke saare fields customer khud likh sakta hai, bina map ke.
  2. **Ola Maps se search:** map pe search (Ola ka autocomplete) se jagah chune to form ke fields apne aap bhar jaate hain, aur us jagah ka lat/lng (pin) bhi saath me save hota hai. Ghar ya flat number jaise hisse customer khud jode; bhare hue fields customer badal sakta hai.
  3. **Pin khud chunna:** map pe pin khiska ke ya tap karke sahi jagah chune; pin badalne pe lat/lng naya, aur form ke khaali fields usi jagah se bhar jaate hain (customer ke khud likhe fields nahi mitte).
  4. **"Use my current location":** browser ki location ek hi baar, accuracy ke saath; usse pin lagta hai aur form ke khaali fields bhar jaate hain.
  5. Pin "Remove pin" se hataya ja sake. Sirf form se diya address bina pin ke bhi chalta hai; tab SR-055 ka doori ka check "No pin" nishaan ke saath chhoot jaata hai.
  6. Map sirf address jodne ya badalne ki screen pe aur Delivery app me stop ki detail pe (pin ke saath). Delivery me raasta phone ke apne maps app ki link ("Open in maps") se; Ola ka routing R1 me nahi.
  7. API key sirf apne apps ke domains pe whitelist; server ko Ola chahiye to OAuth client credentials, key browser se bahar.
  8. **Limit:** Ola ki free seema (har API lagbhag 100,000 calls mahina) hamare istemaal ke liye kaafi maani gayi; alag ginti ya nigrani nahi. Credit nahi daalte (D-028). Ola na chale to form wala raasta chalta rehta hai.
  9. Map pe "Ola Maps" attribution (openstreetmap.org/copyright ki link ke saath) hamesha dikhe, aur jis app me map hai uske Credits page (D-350) pe Ola Maps ka credit component bhi; Ola ke End User Terms aur Privacy Policy ki link Privacy page aur address form pe.
- **Wajah:** owner ne khud chuna (2026-11-21): Ola Maps bhi aur form bhi; map se search pe form apne aap bhare, pin aur "Use my current location" bhi. Sahi pin se partner sahi ghar tak, aur India ke adhoore address me madad. Niyam 3, 5, 6, 7 aur 9 ki detail Claude ki salah, owner ne maani.
- **Chhode vikalp:** sirf "Use my current location", koi map nahi (Claude ki pehli salah); sirf map, bina form; OpenStreetMap ke free tiles; R1 me pin nahi.
- **Kab dobara khulega:** Ola ki sharten badlein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Owner (form aur Ola Maps dono, autofill, pin, current location, limit); Salah maani (baaki detail).
- **Asar (Claude):** Ola (ANI Technologies Pvt. Ltd.) naya processor: address ka text, pin aur browser ki requests; D-255 niyam 8 ki processors list me. CSP (SR-005) me Ola ke hosts sirf in screens pe: Security Architect ka doosra run. Tathya [RISKS.md](RISKS.md) §2.6, risk R-064, aur baaki jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2. Ola ki terms me geocoding ke coordinates rakhne ka saaf niyam nahi mila: customer ka pakka kiya address aur pin hamara data, Ola ka content (jaise autocomplete ke results ki list) nahi rakhte. Kanooni detail: address aur location personal data, Lawyer se nahi jaancha.
- **Jod (owner, 2026-11-22, D-423):** niyam 4 me `accuracy` misaal 100 m se zyada ho to pin apne aap nahi; map paas khule aur sandesh "Move the pin to your door".
- **Jod (owner, 2026-11-22, D-436, D-437):** Lawyer (AI) ne jaancha (2026-11-22): Ola is data ka apne kaam ke liye alag data fiduciary hai; address form pe Ola ki suchna ki line aur policy ki link; map sirf customer ki pehal pe khulta hai (D-437).

### D-348. R1 ka Customer Home

- **Faisla:** jab tak Growth Studio (R2) nahi, Customer app ka Home sirf data se bane hisson se: pincode ka card (area live hai ya nahi, D-046), categories, "Bestseller" (D-154 ke niyam se), naye products aur top rated. Koi banner nahi.
- **Wajah:** Claude ki salah, owner ne maani: koi naya role ya upload ka raasta nahi, aur har hissa niyam se bana to bhed ka sawal nahi (D-139).
- **Chhode vikalp:** 1 se 3 static banners Master ki setting se (setting, upload aur maalik role); R1 me chhota banner editor (R1 ka scope badhta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-349. Server jaagne ka parda aur background ping

- **Faisla:** server ka parda sirf jaagne tak, aur jaagne ke baad app use hote tak server ko jaaga rakhta hai. Niyam:
  1. **Pehli jaag:** app khulte hi `/wake` ([ARCHITECTURE.md](ARCHITECTURE.md) §5 niyam 14); jawab tak wahi saada parda: pehle misaal 1.5 second sirf page ka rang aur patli progress bar, phir logo, ek line "Starting up. This can take up to a minute on our free server." aur andaaze wali progress bar; misaal 150 second baad "Try again". Customer app me demo ki patti bhi.
  2. **Tab tak app band:** jab tak server na jaage, app ka koi hissa nahi khulta: koi screen nahi, koi API call nahi.
  3. **Background ping:** jaagne ke baad app, jab tak use ho raha ho, har misaal 10 minute `/wake` ko ping karta hai (Render 15 minute bina traffic ke sota hai). Ping pe koi loading screen ya nishaan nahi.
  4. **"Use ho raha" ka matlab:** tab dikh raha ho aur user ne pichhle misaal 30 minute me kuch kiya ho (click, type, scroll). Tab chhupa ho ya bina kaam ke, to ping ruki; wapas aane pe turant ek ping.
  5. **Beech me so gaya:** ping fail ho ya server so gaya ho (rewrite 502 ya 504), to agle kaam pe wahi parda dobara aur app tab tak ruka ([OPERATIONS.md](OPERATIONS.md) §5 niyam 8).
  6. **Band karne ka switch:** ping ka interval aur on/off server ki setting se (Master), taaki Render ki keep-alive pe chetavni aaye to ye bhi band ho sake ([OPERATIONS.md](OPERATIONS.md) §5 niyam 11).
  7. **Delivery app ka offline (D-042):** network na ho to offline data wala kaam chalta hai; network ho par server soya ho to parda.
- **Wajah:** owner ne khud chuna (2026-11-21): pehli jaag pe saaf parda, jaagne tak app band, aur use ke dauraan server jaaga rahe taaki beech me 1 minute ka intezaar na aaye. Niyam 4 se 7 Claude ki salah, owner ne maani.
- **Chhode vikalp:** sirf parda, bina ping (15 minute khaali pe beech me phir parda); bundle me rakhi static jaankari (do jagah ki jaankari ka mel bigad sakta); bundle ki images ka lookbook (bundle bhaari).
- **Kab dobara khulega:** Render ki sharten badlein ya keep-alive pe chetavni aaye, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Owner (niyam 1 se 3); Salah maani (niyam 4 se 7).
- **Asar (Claude):** app ki ping se server asli use ke dauraan jaaga rehta hai, raat ko bhi agar koi app use kare; ghante D-322 ke hisaab me "upar se asli use" me aate hain, aur [OPERATIONS.md](OPERATIONS.md) §5 niyam 9 ka 525 ghante ka alert. Har khule tab se 10 minute me ek call, [ARCHITECTURE.md](ARCHITECTURE.md) §9 ki seema pe na ke barabar. R-044 me app ki ping bhi keep-alive maani ja sakti hai; niyam 6 se band.

### D-350. Icons: icones.js.org se apna package

- **Faisla:** icons ka source icones.js.org (Iconify ke open sets). Hamara apna icons package, jisme sirf istemaal hone wale icons copy hote hain (development me ek baar); runtime pe Iconify ki library ya API nahi. Niyam:
  1. **Sets ka kram:** mukhya set Solar (CC BY 4.0, linear style), taaki roop ek jaisa rahe; Solar me icon na ho to Lucide (ISC); dono me na ho to baaki sets, stroke ka wazan kareeb rakh ke.
  2. **Credits page:** har app me ek "Credits" page, sab apps me ek hi saajha page. Har package apna credit component deta hai (icons ka credits file se: har set ka naam, author, license aur link; aage charts, Ola Maps jaise doosre packages ke bhi). Har app apne page pe sirf un cheezon ke components jodta hai jo wo use karta hai. Link har app ke footer ya account menu me. Sirf khule licenses: CC BY 4.0, MIT, ISC, Apache-2.0 aur CC0; GPL, non-commercial (NC) ya bina license wale sets nahi.
  3. **Sign-in ke brand logos** (Google, LinkedIn, GitHub) CC0 sets se, sirf us sign-in ka naam batane ke liye; marks unki companies ke trademark rehte hain.
  4. **Package ka dhaancha:** har icon ki apni file, ek base component (`size`, `label`, `currentColor`), aur package bina side effects ke, taaki app me sirf wahi icons bundle hon jo wo use kare.
  5. **Naya icon jodne ka kram:** pehle set ka credit (credits file aur licenses file), phir set ka data (Iconify se, sirf development me), phir script se component. Script SVG ko code me badalti hai aur aisa kuch bhi mana karti hai jo code chala sake ya bahar jaaye (`<script>`, `<foreignObject>`, `on*` handlers, `style`, bahar ke links). Test har icon ka source, credit aur license ki line jaanchta hai.
  6. Beauty ke khaas icons (jaise lipstick, swatch, dropper) aur logo apne banaye, usi grid pe.
  7. Har set ka license CL-125 ki list me.
- **Wajah:** owner ne khud chuna (2026-11-21): icons icones.js.org se copy karke apna package, copy ki script aur test ke saath (niyam 4, 5). Sets ka kram aur ek saajha Credits page jisme har package ka apna credit component (niyam 1, 2) bhi owner ne khud chuna. Niyam 3, 6 aur 7 aur licenses ki seema Claude ki salah, owner ne maani.
- **Chhode vikalp:** runtime pe Iconify ki library ya API (bahar ki call, PWA offline me nahi); mukhya set Lucide (Claude ki pehli salah, credit page ki zaroorat nahi); Phosphor (weights ka chunaav har jagah).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Owner (source aur apna package, script aur test, sets ka kram, saajha Credits page aur credit components); Salah maani (niyam 3, 6, 7, licenses ki seema).
- **Asar (Claude):** [DESIGN.md](DESIGN.md) DS-7.1 isi se. Kanooni detail: icons aur brand marks ke license aur trademark, Lawyer ya CA se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): Credits page pe har set ka poora license notice; sign-in ke buttons providers ke branding niyamon aur official logos se; trademark ki line ([DESIGN.md](DESIGN.md) DS-6.15).

### D-351. Location na mile to photo wali delivery

- **Faisla:** code na mile aur partner ke phone se location na mile, to bhi photo wali delivery ho sakti hai. Niyam:
  1. Delivery pe "No location" ka nishaan, aur aisi har delivery Support ki jaanch ki list me.
  2. Aisi delivery pe daawa aaye to D-072 niyam 3 ka "koi saboot nahi" jaisa maana jaata hai.
  3. Har partner ke liye mahine me tay seema (misaal 3); seema ke baad location ke bina photo wali delivery band: app "Turn on location" ka raasta dikhaye, na ho sake to "attempt fail" (D-108) ya Hub Manager se baat (D-301 jaisa).
- **Wajah:** Claude ki salah, owner ne maani: GPS kabhi-kabhi fail hota hai aur har baar parcel ka RTO (Return to Origin, [GLOSSARY.md](GLOSSARY.md)) customer ke liye nuksaan (saamaan nahi mila) aur hamare liye kharcha (wapas laana, jaanch, dobara stock); seema se galat istemaal ruka rehta hai aur D-072 niyam 4 ka record bhi banta hai.
- **Chhode vikalp:** location ke bina band (RTO aur fail koshishein badhti); bina seema ke ijazat (saboot kamzor, daawe pe nuksaan platform ka).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** D-072 niyam 2 me ye apvaad. Seema ka asli number aur setting ka maalik role operations ke saath.

### D-352. DESIGN batch 1: design ke siddhaant

- **Faisla:** 9 niyam (bharosa pehle, ek design system, kaam ke hisaab se device, server ka sach, koi dark pattern nahi, saaf halat, sabke liye, halka aur tez, demo saaf) [DESIGN.md](DESIGN.md) §1 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: har screen ka faisla inhi siddhaanton se, aur dark patterns ki rok (CL-070 se CL-073) design me hi.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-353. DESIGN batch 2: rang ke tokens aur light theme

- **Faisla:** 10 niyam (sirf apne tokens, 11 step ki palette, light ke semantic tokens ratios ke saath, text sirf text wale tokens me, hover gehra, ulti patti, rang akela matlab nahi, order status ke tone, charts, CI me contrast ki jaanch) [DESIGN.md](DESIGN.md) §2 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: D-340 ke rang ko asli tokens aur har jodi ke contrast me badalna, taaki koi screen AA se neeche na jaaye.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-354. DESIGN batch 3: dark theme aur high contrast

- **Faisla:** 7 niyam (theme ka chunaav, dark ke semantic tokens, dark me hover halka, dark me charts, images aur swatches kabhi invert nahi, high contrast 7:1, print hamesha light) [DESIGN.md](DESIGN.md) §3 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: D-342 ki dark theme ke tokens aur high contrast (Delivery ka Sunlight mode) ek saath tay hon.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-355. DESIGN batch 4: typography, spacing, radius, shadow, layers aur motion

- **Faisla:** 12 niyam (D-341 ke fonts, size scale, weights, ank, paisa aur tareekh en-IN me, order number aur codes, spacing, radius, shadows, layers, motion, reduced motion) [DESIGN.md](DESIGN.md) §4 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: saare apps ek hi scale pe, aur paisa, tareekh aur codes har jagah ek roop me.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-356. DESIGN batch 5: breakpoints, layout aur app parivaar

- **Faisla:** 10 niyam (breakpoints, shell ke size, media ratios, Customer app, partner dashboards, staff data-dense apps, Logistics Ops, Delivery PWA, app ki pehchaan, sign-in pe app ka host) [DESIGN.md](DESIGN.md) §5 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: 11 apps ke layout kaam ke hisaab se, aur nakli sign-in page pehchanna aasaan (R-017).
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-357. DESIGN batch 6: components aur screen ki halatein

- **Faisla:** 14 niyam (react-aria-components ki neev, bunyadi aur commerce components, loading, khaali halat, error ka map, rukawat ke sandesh, offline, jaagne ka parda, idle warning, forms, pakka karne wale dialog, optimistic UI ki seema, gol kone ke dibbe me scroll) [DESIGN.md](DESIGN.md) §6 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: har error aur halat ka ek roop har app me, ARCHITECTURE §5 aur SR-009 ke saath.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-358. DESIGN batch 7: icons, logo, images aur media

- **Faisla:** 9 niyam (apna icons package, icon ki accessibility, logo, product images, alt text data se, shade, private media, camera, video) [DESIGN.md](DESIGN.md) §7 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: images ka wazan aur private media ki suraksha (D-296, SR-005) design ka hissa bane.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-359. DESIGN batch 8: accessibility (WCAG 2.2 AA)

- **Faisla:** 12 niyam (lakshya aur automated jaanch, contrast, focus, keyboard, touch targets, dragging ka vikalp, screen reader, forms, kai kadam wale forms, madad ek jagah, zoom aur reflow, charts ki table) [DESIGN.md](DESIGN.md) §8 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: asli users me har tarah ke log; CAPTCHA nahi (D-206) to sign-in bhi sabke liye khula rahe.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-360. DESIGN batch 9: kanooni aur bharose ki jaankari UI me kahan

- **Faisla:** 27 rows (MRP aur daam, expiry, batch badla, pack ki jaankari, ingredients aur allergen, claims, seller, return, delivery fee aur vaada, Bestseller, stock, kram, demo aur DUMMY, legal pages, grievance, sign-up ke consent, consent wapas, push, review photo, payment fail, cancel, account delete, partner ka notice, seller agreement, R2 ki medical line) [DESIGN.md](DESIGN.md) §9 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: har tay jaankari ki UI me ek pakki jagah, taaki koi zaroori baat chhoot na jaaye. Kya dikhe wo apne faisle me tay hai; yahan sirf kahan.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-361. DESIGN batch 10: security aur performance ke UI niyam

- **Faisla:** 11 niyam (browser ki ijazatein, StepUpDialog, sign-in ke jawab, password, staff ki lists me chhupi jaankari, push aur emails ka text, user ka content, PWA cache, bundle ke budget, page ke targets, kam calls) [DESIGN.md](DESIGN.md) §10 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: security niyamon (SR-001 se SR-054) ka UI wala hissa aur ₹0 hosting pe tez pages (D-053).
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (design ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-362. FLOWS batch 1: account aur sign-in

- **Faisla:** 5 flows (FL-1 se FL-5: customer ka sign-up, customer ka sign-in, staff ka sign-in aur bada kaam, delivery partner ka sign-in, customer ka account delete) [FLOWS.md](FLOWS.md) §1 me. Misaal wale numbers settings me.
- **Wajah:** Claude ki salah, owner ne maani: sign-in ke saare raaste aur unke fail hone ke tareeke ek jagah, security niyamon (SR-011 se SR-026) ke saath.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (flows ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-363. FLOWS batch 2: browse se order aur payment

- **Faisla:** 3 flows (FL-6 se FL-8: area, pincode aur waitlist; cart se prepaid order; delivery pe UPI wala order) [FLOWS.md](FLOWS.md) §2 me. Misaal wale numbers settings me.
- **Wajah:** Claude ki salah, owner ne maani: order ka paisa aur stock kai modules se guzarta hai; har kadam aur har fail ka raasta tay ho, taaki paisa kata par order nahi bana jaisi halat sambhli rahe.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (flows ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-364. FLOWS batch 3: order se delivery

- **Faisla:** 2 flows (FL-9 pack se delivery tak, FL-10 delivery fail aur RTO) [FLOWS.md](FLOWS.md) §3 me. Misaal wale numbers settings me.
- **Wajah:** Claude ki salah, owner ne maani: pick, pack, hub, partner aur door ka saboot ek kram me, D-072 aur D-351 ke saath.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (flows ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-365. FLOWS batch 4: cancel, return, daawa aur refund

- **Faisla:** 4 flows (FL-11 se FL-14: cancel, return se refund, parcel nahi mila ka daawa, appeal) [FLOWS.md](FLOWS.md) §4 me. Misaal wale numbers settings me.
- **Wajah:** Claude ki salah, owner ne maani: customer ke paise wapas aane ke saare raaste aur unki seemaayein ek jagah.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (flows ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-366. FLOWS batch 5: seller: onboarding, listing, maal aur payout

- **Faisla:** 4 flows (FL-15 se FL-18: seller onboarding, listing se live, maal warehouse me, payout) [FLOWS.md](FLOWS.md) §5 me. Misaal wale numbers settings me.
- **Wajah:** Claude ki salah, owner ne maani: seller ke judne se paisa milne tak ka poora raasta, jaanch aur manzoori ke saath.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (flows ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-367. FLOWS batch 6: reviews

- **Faisla:** 2 flows (FL-19 review likhna, FL-20 review ki report) [FLOWS.md](FLOWS.md) §6 me. Misaal wale numbers settings me.
- **Wajah:** Claude ki salah, owner ne maani: reviews ka haq, moderation aur report ke samay ek jagah.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (flows ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-368. UX / Product Architect ke risks

- **Faisla:** 9 naye risks [RISKS.md](RISKS.md) me: R-055 (server jaagne ka parda), R-056 (rose button ka contrast AA ke paas), R-057 (visual tests ka bojh), R-058 (polling ka bhaar), R-059 (lamba product page), R-060 (idle logout me form khona), R-061 (Delivery ka offline data mitna), R-062 (iPhone pe push), R-063 (warehouse ka network ruka to scan band). Sab bachav ke saath `Khula`.
- **Wajah:** Claude ki salah, owner ne maani: har ek ka bachav [DESIGN.md](DESIGN.md) ya docs me likha hai, par ₹0 aur ek insaan ke kaam me khatra bacha hai.
- **Chhode vikalp:** kuch `Maana` (owner ne koi nahi chuna); risks rokna (khatre chhupe rehte).
- **Kab dobara khulega:** asli naap ya jaanch ke nateeje aayein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-369. Seller ka payable aur lambi return muddat

- **Faisla:** D-081 niyam 1 ki "sabse lambi return samay-seema" ka matlab man badle wali muddat (D-221 niyam 4, misaal 7 din). Us muddat ke baad line payable hoti hai (agar koi return khula na ho). Kharab maal, nakli ka shak ya galat item ki lambi muddat (D-221 niyam 2, misaal 30 din) me payable ke baad aayi return ka paisa seller pe D-071 ke udhaar ke raaste.
- **Wajah:** Claude ki salah, owner ne maani: aisi returns kam hoti hain, brand ka paisa 30 din nahi rukta, aur payable ke baad ulti ka raasta D-081 ke asar me pehle se D-071 ka udhaar hai, jiski seemaayein (D-071, D-103) khatra rokti hain.
- **Chhode vikalp:** 30 din (sabse lambi muddat) tak har line rokna (chhote brand ka paisa lamba ruka); 7 din ke baad payable par har line ka ek hissa (misaal 10%) 30 din tak rokna (hisaab ka naya bojh).
- **Kab dobara khulega:** asli business pe ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** D-081 me jod; [FLOWS.md](FLOWS.md) FL-18 step 1 me ye muddat. Hamari galti wali return ka nuksaan seller pe nahi (D-063). Kanooni detail: Lawyer ya CA se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): theek, badlav nahi.

### D-370. UX ke chhote sudhaar

- **Faisla:** 2 jod: (1) D-072 me: niyam 2 me location na mile to D-351 ka apvaad, aur niyam 3 ka "refund ya dobara maal" R1 me sirf refund (D-122). (2) SR-055 me: address ka pin D-347 se; pin na ho to doori ka check "No pin" nishaan ke saath; location na mile to D-351.
- **Wajah:** Claude ki salah, owner ne maani: inke bina D-072 aur SR-055 padhne wala R1 me galat samajh sakta hai.
- **Chhode vikalp:** koi jod nahi (niyam aapas me bina link ke rehte).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-371. Coverage ka gate

- **Faisla:** kernel packages (saajhe bunyadi packages, jaise paisa aur tax ka hisaab, authorization ke checks, transactions, outbox, idempotency) aur paisa, stock aur permissions ke code me coverage ki seema se neeche PR merge nahi hota. Baaki areas me PR pe sirf report, aur release se pehle jaanch. Seema ke number testing ke niyamon ke saath tay honge (misaal: kernel 90% branch, paisa, stock aur permissions 85% branch, baaki 70% lines).
- **Wajah:** Claude ki salah, owner ne maani: jahan galti sabse mehngi wahan pakka pehra, aur ek insaan ke kaam me (D-009) baaki jagah rukawat nahi.
- **Chhode vikalp:** har area me PR rokna (UI ke chhote badlav pe bhi bina zaroorat tests); kahin na rokna (coverage chupke girta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** kernel packages ki poori list naye docs me abhi nahi; wo testing ke niyamon ki batch me aayegi. Coverage sirf batata hai ki line chali; test ki asli taakat mutation testing (D-372) se jaanchi jaati hai.

### D-372. Mutation testing ka gate

- **Faisla:** CI me PR pe ek alag job: sirf badli lines, sirf kernel packages aur paisa, stock aur permissions ke code me. Bacha mutant (jise kisi test ne na pakda) PR ka check laal karta hai, jab tak uski wajah package ke saath likhi na ho (jaise "equivalent": badla code bhi wahi kaam karta hai). Kernel packages ka pehla poora run laptop pe background me, copy me, asli files me nahi (CLAUDE.md). Baaki apps aur modules me mutation nahi.
- **Wajah:** Claude ki salah, owner ne maani: pehra apne aap chalta hai aur bhoolne ka mauka nahi; CI ka checkout asli files se alag copy hai.
- **Chhode vikalp:** sirf laptop pe, kaam ke "done" ka hissa (bojh aur bhoolne ka mauka); sirf release se pehle (kamzor test der se pakde jaate).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** tool aur badli lines nikaalne ka tareeka testing ke niyamon ki batch me. Is job se CI ke minutes badhte hain; CI ki seema ki jaanch baaki.

### D-373. Flaky tests

- **Faisla:** sirf E2E (browser) tests pe ek retry. Retry se pass ho tab bhi summary me "flaky" dikhta hai aur uska issue banta hai. Unit aur integration tests, aur paisa, stock, permissions, idempotency aur events ke tests pe kabhi retry nahi; unka flaky hona bug maana jaata hai.
- **Wajah:** Claude ki salah, owner ne maani: browser ki chhoti hichki se kaam nahi rukta, aur jahan race asli galti ho sakti hai wahan koi chhoot nahi.
- **Chhode vikalp:** koi retry nahi (chhoti hichki pe kaam rukta); har test pe 2 retry (race aur timing ke bug chhupte).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-374. Doosre browsers pe E2E

- **Faisla:** nightly me WebKit (Safari ka engine) pe Customer app ke mukhya flows: sign-up (FL-1), sign-in (FL-2), prepaid order (FL-7), cancel (FL-11), return se refund (FL-12) aur review (FL-19). PR pe E2E Chromium pe hi ([OPERATIONS.md](OPERATIONS.md) §2 niyam 6). Firefox pe E2E nahi.
- **Wajah:** Claude ki salah, owner ne maani: iPhone wale customers ka raasta har raat jaancha jaata hai, nightly chhota rehta hai, aur staff apps desktop Chromium pe hi chalte hain.
- **Chhode vikalp:** nightly me WebKit aur Firefox, saare flows (nightly lamba); sirf release se pehle laptop pe WebKit (dikkat der se); sirf Chromium (Safari ki dikkat live pe).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** Linux ka WebKit asli iPhone ka Safari nahi; asli iPhone ki jaanch D-375 me.
- **Jod (owner, 2026-11-22, D-425):** Playwright me service workers sirf Chromium pe chalte hain, to service worker aur push ke tests Chromium aur asli phone pe; WebKit pe baaki flows.

### D-375. Asli phone pe testing

- **Faisla:**
  1. Har release se pehle owner ke Android phone pe: Delivery app ke ek din ka kaam (pack se delivery FL-9, delivery fail aur RTO FL-10, return pickup) aur Customer app ka checkout.
  2. R1 se pehle ek baar iPhone (apna ya udhaar) pe: Customer app ka checkout, home screen pe install aur push.
  3. iPhone na mile to R-062 khula rehta hai, aur ye R1 ke release note me likha jaata hai.
  4. Har round ka record D-377 jaisa.
- **Wajah:** Claude ki salah, owner ne maani: camera, location, offline data (R-061), dhoop me padhna aur payment ke baad app me wapsi asli phone pe hi pakke hote hain, aur iPhone pe push aur install ek baar dekhe bina R-062 khula rehta.
- **Chhode vikalp:** sirf R1 se pehle ek baar Android pe (baad ke releases ki phone wali dikkat live pe); asli phone nahi.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** har release pe lagbhag ek ghanta. Phone pe camera aur location ke liye page secure context (HTTPS) pe chahiye; laptop ka app phone pe kaise khule, ye testing ke niyamon ki batch me (jaanch baaki).

### D-376. Screen reader ki jaanch

- **Faisla:** har release se pehle [DESIGN.md](DESIGN.md) DS-8.1 ki screen reader checklist NVDA (Windows laptop pe) pe desktop apps me, aur TalkBack (Android) pe Customer aur Delivery apps me. R1 se pehle ek baar VoiceOver (iPhone) pe Customer app, D-375 ke iPhone wale round me. iPhone na mile to VoiceOver wala hissa bhi R1 ke release note me khula likha jaata hai.
- **Wajah:** Claude ki salah, owner ne maani: customers aur delivery partners phone pe hain, aur iPhone ka round pehle se tay hai.
- **Chhode vikalp:** sirf NVDA aur TalkBack (iPhone pe padhne ki dikkat chhoot-ti); sirf NVDA (phone ki dikkatein chhoot-ti).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** DS-8.1 me screen readers ke naam jode gaye (D-397).

### D-377. Khoj wala (haath ka) testing

- **Faisla:**
  1. Har release pe owner misaal 2 ghante, badle flows pe chhote round (ek flow, ek lakshya, misaal 30 minute).
  2. R1 se pehle allowlist (D-133) ke 1 ya 2 bharose ke testers ka ek round.
  3. Har haath ke check ka chhota record: kya, kis device aur browser pe, kisne, kab, nateeja.
  4. "Verified" sirf isi record ya live smoke check se likha jaata hai (CLAUDE.md ka imaandari niyam); sirf test pass hona "verified" nahi.
- **Wajah:** Claude ki salah, owner ne maani: har release pe chhota aur seemit samay, aur R1 se pehle nayi aankhon se ek round, kyunki banane wala apni galtiyan kam dekhta hai.
- **Chhode vikalp:** sirf R1 se pehle ek bada round (baad ke badlav bina khoj ke); koi khoj wala testing nahi.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** record kahan rahe, ye testing ke niyamon ki batch me. Testers ke emails live pe personal data hain, privacy ke niyamon ([COMPLIANCE.md](COMPLIANCE.md) §5) ke andar. Kanooni detail: Lawyer ya CA se nahi jaancha.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): niyam 3 ke record me tester ka naam ya email nahi, sirf alias (misaal "Tester A"); repo public hai.

### D-378. Bug ki gambhirta aur release

- **Faisla:** bug ki gambhirta ka paimana: **P0** paisa galat, data leak, security bypass ya data khona; **P1** koi flow ruka aur doosra raasta nahi; **P2** flow doosre raaste se chalta hai, ya paise ke bina koi galat jaankari; **P3** sirf dikhawat. Khula P0 ya P1 release rokta hai; P2 release note me likh ke release chalta hai.
- **Wajah:** Claude ki salah, owner ne maani: paisa, data aur koi bhi ruka hua flow live nahi jaata, aur chhoti galti release nahi rokti.
- **Chhode vikalp:** sirf P0 roke (toota flow live); P0, P1 aur P2 sab rokein (chhoti galtiyon pe release der se).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke release gate ki baaki sharten testing ke niyamon ki batch me.

### D-379. Load test kitni baar

- **Faisla:** design ke target ([ARCHITECTURE.md](ARCHITECTURE.md) §9, D-283) pe load test R1 se pehle ek baar. Phir sirf us release me jo order place, pack, delivery scan ya payout ka raasta badle, ya nayi service jode.
- **Wajah:** Claude ki salah, owner ne maani: bina badlav ke dobara chalane se kuch naya nahi milta, aur load wale raaste badalte hi test dobara.
- **Chhode vikalp:** har release se pehle (har baar ghante); sirf R1 se pehle (baad ke badlav ka asar anjaana).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** laptop ke containers live ki free tier seemaayein (jaise Atlas M0 ki operations ki seema) poori nahi dikhate, to load test akela saboot nahi; har flow ke database operations ki ginti ka budget testing ke niyamon ki batch me.

### D-380. Live smoke order

- **Faisla:** release ke baad live smoke check ([OPERATIONS.md](OPERATIONS.md) §3 niyam 9) ka test-mode order:
  1. Payment ke baad, pack se pehle, turant cancel.
  2. Order pe "smoke" ka nishaan, jo use bikri, Bestseller (D-154), search ke kram (D-139) aur owner ke aankdon (D-149) ki ginti se bahar rakhta hai.
  3. Nishaan sirf setting se tay ek allowlist account ke orders pe lagta hai; koi customer khud nahi laga sakta.
  4. Finance ki entries aur audit me order waisa hi rehta hai: kuch mitta nahi, sirf ginti aur aankdon se bahar.
- **Wajah:** Claude ki salah, owner ne maani: har release pe ek jhootha order customer ko dikhne wale aankde na bigaade, aur paise ka record poora rahe.
- **Chhode vikalp:** turant cancel par baaki orders jaisa gina jaaye (aankdon me thoda jhooth); poora delivery tak chalana (har release pe ghante).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** smoke order ke emails D-028 ki din ki chhat me gine jaate hain. OPERATIONS §3 niyam 9 me iska link jod diya (D-397). Nishaan ka field data ke niyamon ([ARCHITECTURE.md](ARCHITECTURE.md) §10.5) ke saath.

### D-381. QA batch 1: siddhaant, levels aur kab kya chalta hai

- **Faisla:** testing ke 6 siddhaant, test levels aur "kab kya chalta hai" ki tables, ₹0 CI me fit ke 5 niyam, contract tests ke 3 niyam aur RT-1 se RT-8 [RULES.md](RULES.md) §4.1 me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: har PR pe kya chalta hai pehle code se tay rahe, aur galti PR pe hi pakdi jaaye.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (testing ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-382. QA batch 2: test data, fakes aur ghadi

- **Faisla:** test data aur seeds ke 6 niyam, bahar ki 9 services ke fakes ki table, ghadi ke 5 niyam aur RT-9 se RT-16 [RULES.md](RULES.md) §4.2 me.
- **Wajah:** Claude ki salah, owner ne maani: repo public hai, aur tests kabhi asli provider, asli paisa, asli inbox ya asli npm registry tak nahi pahunchne chahiye.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (testing ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-383. QA batch 3: paisa, stock aur permissions ke tests

- **Faisla:** integration ki gehrai ke 5 niyam aur RT-17 se RT-20 [RULES.md](RULES.md) §4.3 me.
- **Wajah:** Claude ki salah, owner ne maani: paisa, stock aur permissions ki galti sabse mehngi hai, asli users ek saath aate hain, aur free cluster ki operations ki seema container me nahi dikhti.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (testing ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-384. QA batch 4: mutation, coverage, flaky aur ginti

- **Faisla:** RT-21 se RT-26 [RULES.md](RULES.md) §4.4 me, kernel packages ki list ke saath; D-371, D-372 aur D-373 inhi niyamon se laagu.
- **Wajah:** Claude ki salah, owner ne maani: kernel packages ki list, seema ke number aur ginti ke tareeke ke bina D-371 se D-373 adhoore the.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (D-371 se D-373 adhoore).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** mutation tool (StrykerJS) ki line ranges aur sandbox ki baatein jaanchna baaki.

### D-385. QA batch 5: E2E, accessibility, visual aur performance

- **Faisla:** 20 flows ki E2E table aur "poora R1" spec, accessibility aur visual ke 5 niyam, performance ki table, haath ki jaanch aur RT-27 se RT-33 [RULES.md](RULES.md) §4.5 me. D-342 ke "Asar" me sudhaar: screenshot tests sirf mukhya screens pe (R-057), aur har screen ka contrast aur accessibility axe se dono themes me.
- **Wajah:** Claude ki salah, owner ne maani: flows hi product hain, aur WCAG 2.2 AA aur performance ke targets ka pakka saboot yahi tests hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (testing ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** server ke p95 ki CPU seema (RT-31) pehle naap ke saath likhi jayegi.

### D-386. QA batch 6: security, migrations, backup aur bugs

- **Faisla:** SR niyamon ke tests ki table, migration aur rollback ke 6 niyam, backup ke 3 niyam, COMPLIANCE rows ke automated checks ki table aur RT-34 se RT-42 [RULES.md](RULES.md) §4.6 me.
- **Wajah:** Claude ki salah, owner ne maani: bahar ki security jaanch nahi hai to tests hi pehra hain, aur deploy, migration aur restore ki galti sabse mushkil ghadi me dikhti hai.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (testing ka ye hissa baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** RT-39 (security bug ki detail private) RULES ke "Security aur privacy" section me bhi aayega jab wo bane. COMPLIANCE ke checks sirf "system me hai ya nahi" jaanchte hain, kanooni raay nahi.

### D-387. QA batch 7: Definition of Done aur R1 ka release gate

- **Faisla:** Definition of Done ke 12 hisse (DD-1 se DD-12) [RULES.md](RULES.md) §1 me, aur R1 ke release gate ki 14 sharten (RG-1 se RG-14) RULES §2.1 me.
- **Wajah:** Claude ki salah, owner ne maani: "ho gaya" aur "release ho sakta hai" dono ka saaf paimana chahiye, warna D-019 ka "bana hai" aur CLAUDE.md ka "verified" andaaze pe rehte.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna ("done" aur release ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** planning stage me `TASK.md` ka template DD-1 se DD-12 se banega ([tasks/README.md](tasks/README.md)).

### D-388. Acceptance criteria ki jagah

- **Faisla:** R1 ke acceptance criteria naye doc [ACCEPTANCE.md](ACCEPTANCE.md) me hamesha ke liye. Planning stage me har module ki `TASK.md` apne hisse ki link deti hai, criteria copy nahi karti. Id `AC-<MODULE>-<n>` kabhi nahi badalta.
- **Wajah:** Claude ki salah, owner ne maani: `TASK.md` abhi nahi ban sakti (D-004), har baat ek jagah rahe, aur requirement ki ginti ki script ([RULES.md](RULES.md) RT-24) ek hi file padhe.
- **Chhode vikalp:** ACCEPTANCE.md sirf planning tak, phir criteria `TASK.md` me (184 criteria ka move aur links badalna); PROJECT_PLAN me ek hissa (PROJECT_PLAN bhaari).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** [README.md](README.md) me nayi file ki line; [tasks/README.md](tasks/README.md) me `TASK.md` ka "acceptance criteria" ab ACCEPTANCE ki link; RULES RT-24 me ACCEPTANCE.

### D-389. QA batch 8: PLATFORM, GATEWAY, AUDIT aur LOGS ke criteria

- **Faisla:** 32 criteria [ACCEPTANCE.md](ACCEPTANCE.md) §1.1 (PLATFORM), §1.2 (GATEWAY), §1.11 (AUDIT) aur §1.13 (LOGS) me. Misaal wale numbers settings ya code me badal sakte hain.
- **Wajah:** Claude ki salah, owner ne maani: baaki saari services inhi saajhe hisson pe tiki hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (in modules ka "done" ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-390. QA batch 9: IDENTITY, NOTIFY aur MEDIA ke criteria

- **Faisla:** 27 criteria [ACCEPTANCE.md](ACCEPTANCE.md) §1.3 (IDENTITY), §1.4 (NOTIFY) aur §1.12 (MEDIA) me.
- **Wajah:** Claude ki salah, owner ne maani: sign-in, khabrein aur files personal data aur security ke sabse bade darwaze hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (in modules ka "done" ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-391. QA batch 10: CATALOG aur COMMERCE ke criteria

- **Faisla:** 24 criteria [ACCEPTANCE.md](ACCEPTANCE.md) §1.6 (CATALOG) aur §1.7 (COMMERCE) me.
- **Wajah:** Claude ki salah, owner ne maani: stock aur daam ki galti seedhe customer aur seller ke paise pe padti hai.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (in modules ka "done" ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** AC-CATALOG-10 ke tests dono search adapters pe ([ARCHITECTURE.md](ARCHITECTURE.md) §6 niyam 7); Atlas Search wala hissa laptop aur CI pe tabhi jab MongoDB ka local Atlas image chale (jaanchna baaki).

### D-392. QA batch 11: PAYMENTS aur FINANCE ke criteria

- **Faisla:** 22 criteria [ACCEPTANCE.md](ACCEPTANCE.md) §1.5 (PAYMENTS) aur §1.9 (FINANCE) me.
- **Wajah:** Claude ki salah, owner ne maani: paise ki har galti P0 hai (D-378), aur books ke niyam (D-282) tests se hi pakke hote hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (paise ke modules ka "done" ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-393. QA batch 12: LOGISTICS aur SUPPORT ke criteria

- **Faisla:** 20 criteria [ACCEPTANCE.md](ACCEPTANCE.md) §1.8 (LOGISTICS) aur §1.10 (SUPPORT) me.
- **Wajah:** Claude ki salah, owner ne maani: delivery aur daawe dono taraf ke dhokhe ka raasta hain (D-072), aur inka saboot inhi niyamon se banta hai.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (in modules ka "done" ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-394. QA batch 13: Customer, Seller aur Delivery apps ke criteria

- **Faisla:** 26 criteria [ACCEPTANCE.md](ACCEPTANCE.md) §2.1 (Customer), §2.2 (Seller) aur §2.9 (Delivery) me.
- **Wajah:** Claude ki salah, owner ne maani: ye teen apps bahar ke users ke hain, aur unka bharosa inhi screens pe banta hai.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (in apps ka "done" ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** Delivery app ke offline, camera aur location wale criteria ka pakka saboot asli phone pe (D-375).

### D-395. QA batch 14: staff apps ke criteria

- **Faisla:** 33 criteria [ACCEPTANCE.md](ACCEPTANCE.md) §2.3 se §2.8 (Admin, Super Admin, Master, Support Desk, Finance, Logistics Ops) me.
- **Wajah:** Claude ki salah, owner ne maani: staff ke haath me paisa, manzoori aur personal data hain, aur "do haath" aur audit ke niyam inhi screens pe dikhte hain.
- **Chhode vikalp:** badlav ke saath maanna (owner ne koi badlav nahi diya); batch rokna (staff apps ka "done" ka paimana baaki).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-396. QA Architect ke risks

- **Faisla:** 12 naye risks [RISKS.md](RISKS.md) me: R-065 (fakes asli providers se alag), R-066 (containers aur free clusters ka farak), R-067 (lamba CI), R-068 (E2E me timing se flaky), R-069 (samay wale niyamon me galti), R-070 (laptop pe mutation aur load ka bojh), R-071 (screenshots ki baseline), R-072 (fixtures ya artifacts me personal data), R-073 (ek hi insaan tester), R-074 (code aur test ek hi haath se), R-075 (smoke check ka free tier pe kharcha), R-076 (single-member replica set). Sab bachav ke saath `Khula`.
- **Wajah:** Claude ki salah, owner ne maani: har ek ka bachav [RULES.md](RULES.md) §4 ya D-371 se D-380 me likha hai, par tests green hone ke baad bhi khatra bacha hai.
- **Chhode vikalp:** kuch `Maana` (owner ne koi nahi chuna); risks rokna (khatre chhupe rehte).
- **Kab dobara khulega:** asli naap ya jaanch ke nateeje aayein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-397. QA ke chhote sudhaar

- **Faisla:** 5 sudhaar:
  1. [RULES.md](RULES.md) RT-31: server ke p95 ka pass ya fail [OPERATIONS.md](OPERATIONS.md) §10 niyam 1 ki live jaisi CPU seema (misaal `--cpus=0.1`) pe; 0.5 wala naap sirf tulna ke liye.
  2. RULES §4.6 me SR-019 ka niyam: CI me sirf body ki barabari aur kam se kam samay; samay ke farak ka naap laptop pe kai baar, ek seema ke saath (misaal).
  3. RULES RT-19: har flow ke database operations ka budget us module ki planning (`TASK.md`) me tay.
  4. OPERATIONS §2 niyam 6 me nightly WebKit (D-374) aur RULES ki link; §3 niyam 9 me smoke order (D-380).
  5. [DESIGN.md](DESIGN.md) DS-8.1 me screen readers ke naam (D-376).
- **Wajah:** Claude ki salah, owner ne maani: CPU seema ke bina p95 ka "pass" tay nahi tha, samay ka chhota farak CI me pakka nahi naapa ja sakta, aur D-374, D-376 aur D-380 ke niyam unhi docs me dikhne chahiye jinhe log padhte hain.
- **Chhode vikalp:** kuch hi sudhaar (owner ne koi nahi chuna); koi sudhaar nahi (niyam aapas me bina link ke).
- **Kab dobara khulega:** owner khud khole, ya 0.1 CPU ke pehle naap ke baad.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** 0.1 CPU pe password hashing aur PDF jaise kaam p95 targets se upar ja sakte hain; pehle naap ke baad [ARCHITECTURE.md](ARCHITECTURE.md) §9 ke targets dobara dekhne padenge.

### D-398. QA ke lene layak niyam

- **Faisla:** pehle ke kaam se lene layak (D-074) 5 testing niyam [RULES.md](RULES.md) ke naye §4.7 me: RT-43 (collection scan ki chhoot sirf likhi wajah se), RT-44 (ids ka pehra), RT-45 (CI ki config ka apna test), RT-46 (release ka test report), RT-47 (4 regression tests: Valkey ruka par juda, API calls pe timeout, 5xx raw text me nahi, E2E ki safai backend band hone ke baad bhi).
- **Wajah:** Claude ki salah, owner ne maani: ye pehre aur galtiyan pehle asli me kaam aaye ya ho chuke hain; QA ki baaki lene layak cheezein RULES §4.1 se §4.6 aur ACCEPTANCE me pehle hi aa chuki hain.
- **Chhode vikalp:** kuch hi niyam (owner ne koi nahi chuna); koi nahi (jani-pehchani galtiyan dobara aa sakti).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.

### D-399. Kanooni rok aur band FY ki file ki chaabi

- **Faisla:** kanooni rok me rakha data (D-250), rok wali photos aur video (D-262) aur band FY ki export file (D-309) ke liye server pe sirf band karne wali (public) chaabi. Kholne wali (private) chaabi password manager me aur ek doosri offline copy me; kholna sirf owner ke laptop ke break-glass command se.
- **Wajah:** Claude ki salah, owner ne maani: ye data roz kabhi nahi khulta, to server ko kholne ki zaroorat nahi; server ki chaabiyon ke leak pe bhi band data band rehta hai.
- **Chhode vikalp:** abhi jaisa, har service ki `hold` key live env me (server ke ek leak pe sab khula); sirf band FY ki file ke liye offline chaabi (beech ka raasta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** [ARCHITECTURE.md](ARCHITECTURE.md) §10.3 niyam 4 aur D-309 ka roop, aur security niyam, security ki batches me badlenge. Chaabi kho jaaye to band data aur purane FY ki books hamesha ke liye band: do offline copies aur saal me ek baar kholne ka abhyaas zaroori (risk security ki risks wali batch me). Kanooni detail: Lawyer (AI) ne nahi jaancha: kanooni maang pe data dene ka samay, aur laptop wala raasta us samay me chalega ya nahi.

### D-400. Audit aur logs ke dhaanche ka badlav

- **Faisla:** audit aur logs ke clusters me indexes, TTL aur validators ka badlav sirf owner ke laptop ke release command se, alag credentials se. Boot pe in dono me sirf dhaanche ke fingerprint ki jaanch: na mile to alert, badlav nahi. Baaki services ka release step boot pe hi (ARCHITECTURE §10.4). Saath me audit chain ka hash bahar bhi likha jaata hai.
- **Wajah:** Claude ki salah, owner ne maani: live env me release user ke rehte audit ya logs ka TTL chhota karke sab mitaya ja sakta hai, "sirf insert" wale user (D-317) ke bawajood; audit aur logs ka dhaancha kam badalta hai, to haath ka kadam kabhi-kabhi hi.
- **Chhode vikalp:** abhi jaisa, boot pe release user live env me aur sirf hash bahar (mitana pakda jaata, rukta nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** [ARCHITECTURE.md](ARCHITECTURE.md) §10.4 niyam 5, OPERATIONS ka release ka kram aur security niyam security ki batches me badlenge. Audit ya logs ke dhaanche wale release me owner ka ek haath ka kadam; bhoolne pe alert aane tak purana dhaancha.

### D-401. Raat ke alerts ki push subscription

- **Faisla:** Master app me owner ke alerts ki browser push subscription device ke saath, session ke saath nahi. Wo tab tak rehti hai jab tak owner "is device pe alerts band" na kare, device na hataye ya account band na ho. Payload me koi detail nahi. Subscription khatam ho to gambhir email, aur roz ek test push. Baaki khabron ki subscription SR-074 jaisi, session ke saath.
- **Wajah:** Claude ki salah, owner ne maani: gambhirta 1 ke alerts raat me bhi push se aate hain (D-324), aur session ke saath bandhi subscription 12 ghante (D-181) ke baad chupchaap band ho jaati.
- **Chhode vikalp:** session ke saath (raat ke alert ka bharosa nahi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** SR-074 me apvaad aur OPERATIONS ke alerts security ki batches me. Band session wale device pe bhi "alert hai" ki khabar (bina detail) dikhti hai; device chori ho to devices ki list se hatana padta hai.

### D-402. Request logs kaun padhe

- **Faisla:** logs service ke request logs sirf owner Master app me padhe: `logs.read` permission, dobara code aur wajah ke saath, samay-khidki ya request id se khoj, har padhna audit me. Bulk export nahi.
- **Wajah:** Claude ki salah, owner ne maani: incident me tez jaanch, aur har padhne ka record; logs me har user ka IP aur kaam ka samay hai, to padhna kam se kam logon tak.
- **Chhode vikalp:** sirf laptop ka command (har jaanch dheemi); owner ke saath Support Lead bhi apne maamle ke request id se (zyada log, zyada jokhim).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** `logs.read` permission roles ki list me sirf owner ke paas; Master app me ek screen. Kanooni detail: Lawyer (AI) ne nahi jaancha: logs me IP ka personal data hona, aur CERT-In ya kanooni maang pe logs dene ka samay.

### D-403. Security bug ka private record

- **Faisla:** security bug aur scan ki findings ki detail, fix live hone tak, GitHub ki private security advisory (draft) me, agar public repo pe ye muft chale. Na chale to ek alag private GitHub repo me. Issue, PR ya commit me detail kabhi nahi ([RULES.md](RULES.md) RT-39).
- **Wajah:** Claude ki salah, owner ne maani: advisory code ke paas hai aur sirf admin ko dikhti hai; alag private repo muft aur saaf raasta hai.
- **Chhode vikalp:** password manager ke secure notes (dhoondhna mushkil); laptop ki git-ignored file (laptop kho jaaye to record gaya, doosre account se nahi dikhta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** kaunsa raasta chalega, ye [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ki "GitHub ki private security advisory" wali jaanch pe tika (muft hai ya nahi, aur private fork me CI chalti hai ya nahi). R-054 ka bachav security ki risks wali batch me.
- **Jod (owner, 2026-11-22, D-425):** advisory ke temporary private fork me CI nahi chalta, to security fix ke tests laptop pe, merge se pehle ([OPERATIONS.md](OPERATIONS.md) §12).

### D-404. Record wale security niyamon ka saboot

- **Faisla:** jin security niyamon ka saboot test nahi, record hai (jaise providers pe MFA, live headers, restore ka abhyaas), unki table [OPERATIONS.md](OPERATIONS.md) ke naye hisse "Security ke record" me: public table me sirf `Pass` ya `Baaki`, tareekh aur release. Kami ki detail sirf private record (D-403) me. Release ke test report me us table ki link.
- **Wajah:** Claude ki salah, owner ne maani: release gate ([RULES.md](RULES.md) RG-2) aur niyamon ki ginti ki script record ko tabhi gin sakti hai jab wo repo me ek tay jagah ho.
- **Chhode vikalp:** har release ke test report (PR ke description) me (script ko PR padhne padte); laptop ki git-ignored file (doosra account aur CI nahi dekh paate).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** OPERATIONS ka naya hissa aur table ke columns security ki batches ke saath. Public ko dikhta hai ki kaunse check hue, detail nahi.

### D-405. Testers ki allowlist aur `+` alias

- **Faisla:** testers ki allowlist entry (D-133) sirf usi exact email se mel khaye, `+` alias se nahi. Tester ko doosra account chahiye to owner doosra email jode. Owner ke apne emails pe alias pehle jaisa chalta hai.
- **Wajah:** Claude ki salah, owner ne maani: alias chale to ek tester kai customer accounts bana sakta, aur uske inbox pe aliases se codes ki baadh ho sakti.
- **Chhode vikalp:** alias bhi (baadh ka raasta); har entry pe owner chune (ek aur setting).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** email ko milaane ka niyam (alias aur normalization) security niyam me security ki batches me. Tester ke har naye account ke liye owner ka chhota kaam.

### D-406. Kam jaankari wale requests ki log line

- **Faisla:** Render ke host pe aaye rejected requests (bina secret ke `/api`, jinka jawab 403) aur `/wake` ki pings: aam din har request ki log line. Ek IP se seema (misaal 100 requests/minute) ke upar sirf ginti: pehla aur aakhri samay, ginti aur route.
- **Wajah:** Claude ki salah, owner ne maani: Render ka host sabke liye khula hai, aur sasti requests ki baadh logs ki 0.5 GB jagah kha sakti hai; aam din poora record bhi rehta hai.
- **Chhode vikalp:** hamesha har request ki line (baadh pe logs ki jagah khatam); in dono qism ki hamesha sirf ginti (sabse kam detail).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** asli seema ka number aur bandwidth ka bachav security ki batches me. Baadh ke dauraan har request alag nahi dikhti. Kanooni detail: Lawyer (AI) ne nahi jaancha: CERT-In ke logs ke niyam me ginti wala record chalta hai ya har request ki line chahiye.

### D-407. Payment screen ka alag document

- **Faisla:** Customer app me Payment screen ek alag HTML document. Payment gateway ki checkout script aur uske hosts wali CSP sirf us document me; baaki app (SPA, D-290) me gateway ki koi script nahi. Checkout ka roop (D-345) waisa hi; Payment pe sirf order ka id jaata hai.
- **Wajah:** Claude ki salah, owner ne maani: browser ki CSP poore document ki hoti hai, route ki nahi, to SPA me SR-006 tabhi poora hota hai jab Payment alag document ho; bahar ki script (R-016) sirf ek chhote document tak.
- **Chhode vikalp:** gateway ka hosted payment page (customer app se bahar, test mode me raasta jaanchna baaki); poore Customer app ki CSP me gateway ke hosts (bahar ki script ka asar poore app pe).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** SR-006, [DESIGN.md](DESIGN.md) DS-10.9 aur [ACCEPTANCE.md](ACCEPTANCE.md) AC-CUSTOMER-6 me badlav security ki batches me. Payment pe aate-jaate ek poora page load.

### D-408. Security review batch 1: edge aur hosting

- **Faisla:** Security Architect ke doosre run ke edge aur hosting wale hisse docs me:
  1. Naye niyam SR-089 (`/wake` ka chhota apvaad), SR-090 (Payment ka alag HTML document, D-407) aur SR-105 (Render ke public host pe sabse chhota jawab, bandwidth ki raftaar pe alert, baadh me sirf ginti, D-406) ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)).
  2. SR-005 aur SR-006 me badlav (CSP har document ki apni, `connect-src` me sirf `/wake`, inline script sirf hash se, live headers ki jaanch; gateway ki script sirf Payment ke document pe).
  3. [security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.1 me 4 naye threats aur DAST ki line.
  4. [RULES.md](RULES.md) RT-14 aur RT-36, [OPERATIONS.md](OPERATIONS.md) §3 niyam 9, [ARCHITECTURE.md](ARCHITECTURE.md) §5 niyam 14 aur 15, [DESIGN.md](DESIGN.md) DS-10.9, [FLOWS.md](FLOWS.md) FL-7, [ACCEPTANCE.md](ACCEPTANCE.md) AC-CUSTOMER-6 aur naya AC-GATEWAY-10 (kul 185), aur [RISKS.md](RISKS.md) R-016 ka bachav.
- **Wajah:** Claude ki salah, owner ne maani: SPA me CSP poore document ki hoti hai, `/wake` aur Render ka host sabke liye khule hain, aur laptop ke tests Vercel ki asli config nahi chalate.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (payment ki script ka asar poore app pe, aur Render host pe baadh ka raasta khula).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-21. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Numbers (`/wake` ki seema, raftaar ka 3 guna, 100 requests/minute) misaal hain. CSP ki violation reports ka route, `security.txt`, map ki key aur record ki table aage ki security batches me.

### D-409. Security review batch 2: sign-in aur sessions

- **Faisla:** Security Architect ke doosre run ke sign-in aur sessions wale hisse docs me:
  1. Naye niyam SR-092 (email ka ek roop `emailNorm`, allowlist ki `exact` ya `aliases` entry, testers hamesha `exact` (D-405), aur codes ki seema mailbox key pe bhi), SR-093 (seemaon ka jod sirf HMAC ke roop me; R1 me D-109 ka jod), SR-094 (background requests session ka kaam nahi) aur SR-095 (apps ke stores aur query cache ke niyam) ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)).
  2. SR-012 (har email me app ka naam) aur SR-020 (mailbox key ki seema) me badlav.
  3. [security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.2 me 3 aur §1.3 me 2 naye threats.
  4. [ARCHITECTURE.md](ARCHITECTURE.md) §5 niyam 7 aur §10.7 niyam 1, [DESIGN.md](DESIGN.md) DS-6.10, aur [ACCEPTANCE.md](ACCEPTANCE.md) naya AC-IDENTITY-13 (kul 186).
- **Wajah:** Claude ki salah, owner ne maani: allowlist hi R1 ka darwaza hai aur uska milaan pakka chahiye; aliases se ek inbox pe codes ki baadh rukni chahiye; aur polling ko "kaam" ginne se staff ka bina kaam ka niyam (D-181) kabhi laagu nahi hota.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (allowlist ka dhila milaan aur staff ka tab kabhi band nahi).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se; SR-093 ka baaki hissa R2 ki seemaon ke saath. Mailbox key ki din ki seema (misaal 3) aur device cookie ki umar (misaal 1 saal) misaal hain. SR-059 ka "wahi email" mailbox key ke saath authorization wali batch me.

### D-410. Security review batch 3: authorization aur paisa

- **Faisla:** Security Architect ke doosre run ke authorization aur paisa wale hisse docs me:
  1. [security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md) me badlav: SR-032 (matrix ke aayam: route, role, app `aud` aur scope), SR-033 (bahar dikhne wale number bhi id jaise; secure random; "nahi hai" aur "aapka nahi" dono 404), SR-043 (bank statement aur settlement report ke imports), SR-059 (`emailNorm` aur mailbox key), SR-075 (export ki file pehle download ke baad ya misaal 24 ghante me mite; PAN aur bank ke columns sirf zaroori exports aur roles me).
  2. [security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.4 me 3 aur §1.5 me 2 naye threats.
  3. [RULES.md](RULES.md) RT-35 aur [ARCHITECTURE.md](ARCHITECTURE.md) §7 niyam 8 me badlav.
- **Wajah:** Claude ki salah, owner ne maani: staff ke scope aur partner ke assignment ka bug sirf doosre customer ki id wale test se nahi pakda jaata; settlement ka milaan sellers ke paise ka pehra hai; aur PAN wali export file jitni der rahe, jokhim utna.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (scope ke bug aur PAN wali files ka khula raasta).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se; SR-059 ka D-203 wala hissa R2. Export ki file ka 24 ghante misaal hai. Is batch me koi naya SR nahi.

### D-411. Security review batch 4: delivery, reviews aur content ki ghadiyaan

- **Faisla:** Security Architect ke doosre run ke delivery, reviews aur content ki ghadiyon wale hisse docs me:
  1. [security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md) me badlav: SR-060 (D-251 ki ghadiyaan: nagnata wali report pe turant chhupna, 2 ghante me faisla aur gambhirta 1 ka alert raat me bhi; baaki 36 ghante; jis account ki misaal 3 reports jhoothi niklein uski aisi reports apne aap content nahi chhupatin, sirf queue me upar) aur SR-078 (har event ki gambhirta 1, 2 ya 3).
  2. [security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.6 me 3 naye threats.
  3. [OPERATIONS.md](OPERATIONS.md) §7 niyam 3 me gambhirta ki poori list.
- **Wajah:** Claude ki salah, owner ne maani: SR-060 D-251 ke naye samay se peeche tha, raat ki nagnata wali report gambhirta 1 me na hoti to subah tak padi rehti, aur apne aap chhupne wale niyam ka jhoothi reports se galat istemaal rokna zaroori.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (kanooni ghadi chhootne ka jokhim, jhoothi report ka khula raasta).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. "3 jhoothi reports" misaal hai. Email provider wala threat [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ki email provider wali jaanch se juda; uska risk security ki risks wali batch me. Kanooni detail: Lawyer (AI) ne nahi jaancha: jhoothi report karne wale ki report pe content apne aap na chhupana D-251 niyam 2 ke saath chalega ya nahi.

### D-412. Security review batch 5: files, media, map aur band data

- **Faisla:** Security Architect ke doosre run ke files, media, map aur band data wale hisse docs me:
  1. Naye niyam SR-091 (map ka SDK bundle me, Ola ke hosts aur key ki whitelist, Ola ko koi personal pehchaan nahi), SR-096 (media provider pe signed upload aur tay params) aur SR-097 (band data public key se band, private key offline, D-399) ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)).
  2. SR-006, SR-062, SR-065 aur SR-066 me badlav.
  3. [security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.7 me 5 aur §1.10 me 1 naya threat.
  4. [OPERATIONS.md](OPERATIONS.md) §4 niyam 2 aur 3, §6 niyam 10; [ARCHITECTURE.md](ARCHITECTURE.md) §10.3 niyam 4, §10.3 ki commerce row, §10.6 niyam 15; [DESIGN.md](DESIGN.md) DS-7.10; [RULES.md](RULES.md) RT-14.
- **Wajah:** Claude ki salah, owner ne maani: media provider pe KYC aur daawon ki files hain, band data ki chaabi offline rakhna D-399 me tay hua, aur delete ka vaada archive tak poora hona chahiye.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (band data ek leak se khulta, media ki galat setting ka raasta khula).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se; SR-062 me certificates R2, band FY ki file pehla FY band hone pe. Private key kho jaaye to band data aur purane FY ki books hamesha ke liye band; iska risk security ki risks wali batch me. Ola Maps ki key aur whitelist ka record D-404 ki table me.

### D-413. Security review batch 6: logs, audit, errors aur alerts

- **Faisla:** Security Architect ke doosre run ke logs, audit, errors aur alerts wale hisse docs me:
  1. Naye niyam SR-098 (saajha logger aur redaction), SR-099 (apps ki errors ka route), SR-100 (audit aur logs ki suraksha, D-400 aur D-402 ke saath) aur SR-101 (owner ke alerts ki push device ke saath, D-401) ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)).
  2. SR-005, SR-072 aur SR-074 me badlav.
  3. [security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.8 me 7 naye threats.
  4. [ARCHITECTURE.md](ARCHITECTURE.md) §8 niyam 3 aur 5, §10.4 niyam 5, §10.8 niyam 1 aur 5; [OPERATIONS.md](OPERATIONS.md) §7 niyam 9; [ACCEPTANCE.md](ACCEPTANCE.md) AC-LOGS-3 aur naya AC-MASTER-7 (kul 187).
- **Wajah:** Claude ki salah, owner ne maani: audit staff ke kaam ka saboot hai aur use mitane ya bharne ka raasta band hona chahiye; errors ka route bahar se likha ja sakta hai aur Master me dikhta hai; aur logger ka default roop keys aur emails likh sakta hai.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (audit ka mitna, Master me XSS, logs me secrets).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. Errors ke route ki seemaayein (4 KB, 10, 20) aur message ke 300 akshar misaal hain. Audit ya logs ke dhaanche wale release me owner ka haath ka kadam (D-400); iska risk security ki risks wali batch me.

### D-414. Security review batch 7: DevOps, testing aur security bugs

- **Faisla:** Security Architect ke doosre run ke DevOps, testing aur security bugs wale hisse docs me:
  1. Naye niyam SR-102 (production me test ka koi hissa nahi), SR-103 (security bug ka raasta: `security.txt`, private record D-403, kill switch, ek baithak ka hotfix) aur SR-104 (icons ka package allowlist se) ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)).
  2. SR-081 aur SR-084 me badlav.
  3. [security/THREAT_MODEL.md](security/THREAT_MODEL.md) §1.9 me 6 naye threats aur bachav ki lines.
  4. [RULES.md](RULES.md) §4.1, §4.6 ki table, RT-39 aur naya RT-48; [OPERATIONS.md](OPERATIONS.md) §3 niyam 9 aur 10, aur naya §12 "Security ke record" (D-404); [COMPLIANCE.md](COMPLIANCE.md) §14.6 row 12; [RISKS.md](RISKS.md) R-054.
- **Wajah:** Claude ki salah, owner ne maani: repo public hai, to security fix aur findings ki detail live hone tak private rehni chahiye; test ka raasta live me paise aur sign-in dono tod deta; aur record ki ek tay jagah ke bina release gate use gin nahi sakta.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (test ka raasta live me, fix se pehle kamzori public).
- **Kab dobara khulega:** asli naap ke baad numbers (settings se, bina deploy), ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 se. `security.txt` ka `Expires` (misaal 1 saal) misaal hai. Record ki table [OPERATIONS.md](OPERATIONS.md) §12 me abhi khaali; pehli entries R1 ki tayyari me.

### D-415. Security review batch 8: 7 naye risks

- **Faisla:** 7 naye risks [RISKS.md](RISKS.md) me (tag `Security`): R-077 (Render ke public host pe baadh), R-078 (band data ki offline chaabi kho jaana), R-079 (email provider ke paas codes), R-080 (audit aur logs ke dhaanche ka badlav), R-081 (raat ke alerts ka raasta band), R-082 (map ki browser key), R-083 (bahar se likhne wale raaston ki baadh). Saare bachav ke saath `Khula`.
- **Wajah:** Claude ki salah, owner ne maani: har ek ka bachav security ke niyamon aur D-399 se D-406 me likha hai, par ₹0 aur akele owner ke saath khatra bacha hai.
- **Chhode vikalp:** kuch hi risks (owner ne koi nahi chuna); koi nahi (khatre kahin likhe nahi rehte).
- **Kab dobara khulega:** risks ki ek-ek jaanch pe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R-001 se R-076 `Maana` hain; ye 7 owner ki ek-ek jaanch tak `Khula`. Sambhavna ke andaze Claude ke hain.

### D-416. Security review batch 9: SR doc ka dhaancha aur OWASP ke versions

- **Faisla:** [security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md) ka naya dhaancha:
  1. Har niyam ke saath `Release` column (`R1`, `R2`, ya `R1; R2 me: ...`).
  2. Saare 105 niyamon ka "Kahan se" ASVS 5.0.0 ke chapter ke naam pe.
  3. Naya §2: OWASP Top 10:2025 aur OWASP API Security Top 10 2023 ka naksha.
  4. [RULES.md](RULES.md) RG-2 ki ginti `Release` column se.
- **Wajah:** Claude ki salah, owner ne maani: release gate ki ginti ko R1 ke niyam saaf pehchanne chahiye, aur mapping OWASP ke abhi ke versions pe honi chahiye.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (ginti ki script R1 ke niyam nahi pehchanti, mapping purane versions pe).
- **Kab dobara khulega:** OWASP ka naya version aaye, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** versions owasp.org pe 2026-11-21 ko jaanche (Security Architect ke doosre run me). ASVS 5.0.0 ka naksha sirf chapter ke naam se; requirement IDs aur levels (L1 se L3) nahi jaanche, aage ki security review me. Security Architect ke doosre run ke saare 9 sawal aur 9 batches ab docs me.

### D-417. Security review ke baaki hisse

- **Faisla:** Security Architect ke doosre run ke bache hisse docs me:
  1. [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 me 11 nayi jaanch (CSP me path, Render pe 403 aur jaagna, media provider, Ola ki key aur SDK, GitHub advisory ka fork aur artifacts, logger aur MongoDB ki errors, Web Push ki umar, Vercel ke headers, Zustand ka devtools, `security.txt`, Razorpay ka hosted page), aur 4 maujooda rows "ab zyada zaroori" (laptop ka Desktop folder: sync mile to backups ka folder Desktop ke bahar; email provider; Atlas M0 ka custom role; Razorpay ki sthir pehchaan).
  2. Lene layak (D-074): SR-002 ke test me Vercel ki routing library se config ki jaanch; §2 ki Vercel secret header wali row me `transforms` ka ishara.
  3. Tay faislon pe dhyaan ke 17 points ka hisaab: 15 D-399 se D-416 ke niyamon me, D-322 wala R-077 me, backups ke folder wala §2 ki row me.
- **Wajah:** Claude ki salah, owner ne maani: kai naye niyam tathyon pe tike hain jo jaanche nahi gaye, aur backups ka folder sync me ho to band data bahar ja sakta hai.
- **Chhode vikalp:** kuch hi hisse (owner ne koi nahi chuna); koi nahi (tathya bina jaanche).
- **Kab dobara khulega:** jaanch ke nateeje aane pe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** Security Architect ke doosre run ka saara kaam ab docs me. Ye sab jaanch Claude ki hai (owner ka faisla nahi), R1 se pehle; laptop ki jaanch owner ke saath.

### D-418. Delivery pe UPI test mode me

- **Faisla:** test mode me partner ke app ka QR server banata hai, aur usme us parcel ke Razorpay order ke liye hamare Payment page (D-407) ka link hota hai. Customer phone ke camera se scan karke page kholta hai aur test mode ke checkout se UPI (misaal `success@razorpay`) se bharta hai. "Paid" waise hi sirf webhook se (SR-050). Live mode me baad me isi jagah Razorpay ka asli QR.
- **Wajah:** Claude ki salah, owner ne maani: Razorpay ke test mode ka QR do second me gayab ho jaata hai aur scan sirf live mode ke QR hote hain ([RISKS.md](RISKS.md) §2.9); is raaste se SR-050 ke saare niyam bache rehte hain aur poora flow test mode me chalta hai.
- **Chhode vikalp:** Razorpay ka Payment Link QR me (test mode me chalta hai ya nahi, jaancha nahi); delivery pe UPI R2 me (door pe payment ka flow R1 me test hi nahi hota).
- **Kab dobara khulega:** live mode khule, Razorpay ka test QR scan hone lage, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** customer ko phone pe page kholna padta hai (ek kadam zyada), aur uska phone online hona chahiye. Link ka token random aur andaaze se bahar, sirf us parcel ke khule QR tak (ek parcel pe ek khula QR) aur D-109 niyam 3 ke samay tak; bina sign-in ke page pe sirf order number aur rakam, koi personal data nahi. Ye detail payments ke code ke saath.

### D-419. Email: Brevo bina apne domain ke

- **Faisla:** Brevo hi rehta hai, bina apne domain ke, aur From address Brevo ka badla hua maan ke chalte hain. Kisi bhi email me sign-in ya action ka koi link nahi, sirf code aur "app kholein" (SR-012 ka staff wala niyam ab saare emails pe). Click tracking free plan pe poori band nahi hoti, sirf anonymous; wo anonymous, aur iska record (D-404).
- **Wajah:** Claude ki salah, owner ne maani: D-028 ka ₹0 bachta hai, aur emails me link hi na hon to tracking se koi khatra nahi; codes email me waise hi jaate hain.
- **Chhode vikalp:** apna domain (D-028 badalta, mahine ka chhota kharcha, tracking wali baat phir bhi); doosra email provider (free email ka domain koi authenticate nahi karta, aur D-142 ke numbers badalte).
- **Kab dobara khulega:** apna domain aaye, pehle bhejne pe From ya tracking alag dikhe, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** anjaana From spam ka khatra badhata hai (R-005), aur customer ko link ki jagah app kholna padta hai. Ye baatein Brevo ke help center ke search ke saar se hain; pehle bhejne pe From aur tracking ek baar dekhna ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2).

### D-420. Media: private files object storage pe

- **Faisla:** D-284 ka doosra raasta abhi se: product, public aur review images Cloudinary pe. Private dastavez, daawe aur delivery ki photos, kanooni rok wali files aur logs ki files S3 jaise object storage pe (misaal Cloudflare R2 ya Backblaze B2 ka free hissa), chhote samay ke presigned URL se. Object storage chunne se pehle uski apni shart (samay wala URL, size ki rok, region) jaanchni hai.
- **Wajah:** Claude ki salah, owner ne maani: Cloudinary pe samay wale token URL sirf paid plan pe, signed URL expire nahi hota, preset me size ki rok nahi, EXIF ka niyam saaf nahi, aur data US me ([RISKS.md](RISKS.md) §2.9). Teen me se do shartein free pe kamzor nikli, aur KYC dastavez US me rakhne ki baat bhi hat jaati hai.
- **Chhode vikalp:** pehle Cloudinary pe test, phir faisla (faisla der se, US wali baat bani rehti); sab Cloudinary pe, private files bina samay ke signed URL se (leak hua URL hamesha chalta, SR-062 ke khilaaf).
- **Kab dobara khulega:** object storage ki jaanch fail ho, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Jod (owner, 2026-12-10, D-496):** Customer app ke Home carousel ka public video bhi Cloudinary pe (MP4 aur HLS); public images Cloudinary pe WebP me rakhi jaati hain.
- **Asar (Claude):** do providers, do chaabiyaan (SR-071) aur upload ke do raaste. Object storage ki pehli jaanch (2026-11-22, [RISKS.md](RISKS.md) §2.9): R2 me presigned URL 1 second se 7 din tak, `apac` location hint (pakki jagah nahi; jurisdiction sirf EU, FedRAMP aur US), 10 GB free; B2 ke regions US, Canada aur EU me, Asia me nahi. Dono me presigned upload PUT se; size ki rok signature me aati hai ya nahi, jaancha nahi, to upload ke baad media asli size aur type dekh ke hi `ready` kare (ARCHITECTURE §7 niyam 1). Object storage file ko jaisi aayi waisi rakhta hai, to private images ka dobara encode aur EXIF hatana server pe `heavy` queue me (ARCHITECTURE §7 niyam 3). Account banate waqt card maangta hai ya nahi, aur kaunsa provider: [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ki jaanch ke baad, owner ke saath. Kanooni detail: private files India ke bahar rakhne ka asar (CL-107) Lawyer (AI) ne nahi dekha.
- **Jod (owner, 2026-11-22, D-436, D-439):** Lawyer (AI) ne jaancha (2026-11-22): India ke bahar jaayaz; har provider ka likhit DPA; sehat ki photos ki consent me bahar rakhne ki baat; kanooni rok wali files pe lock (D-439).
- **Jod (owner, 2026-11-23, D-456):** object storage Backblaze B2 (bina card), region EU Central (Amsterdam).

### D-421. Databases ka network

- **Faisla:** Atlas ke har project ki IP access list me Render Singapore ke outbound ranges. Laptop ke kaam (backup, release command) ke waqt laptop ka IP thodi der ke liye judta hai aur kaam ke baad hatta hai. Neon ke free plan pe IP Allow nahi, to wahan password, TLS `verify-full` aur `channel_binding=require`.
- **Wajah:** Claude ki salah, owner ne maani: Render ke ranges region ke customers ke saajhe hain, par duniya bhar ke scanners database tak nahi pahunchte, aur R-022 ka khatra kam hota hai.
- **Chhode vikalp:** sab khula (`0.0.0.0/0`), sirf password aur TLS pe (R-022 jaisa tha waisa).
- **Kab dobara khulega:** Neon pe IP Allow muft mile, Render ke ranges ka tareeka badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** Render ke ranges badlein to connection toot sakta hai, to hafte ki jaanch ([OPERATIONS.md](OPERATIONS.md) §9) me dashboard ke ranges milana. Laptop ka IP har baar jodna aur hatana ([OPERATIONS.md](OPERATIONS.md) §6). Tathya [RISKS.md](RISKS.md) §2.7.

### D-422. Search ke tests

- **Faisla:** laptop aur CI pe search ke tests MongoDB ke local Atlas container (`mongodb/mongodb-atlas-local`, exact version pe) pe, asli search ke saath. MongoDB text index wala adapter nahi banta ([ARCHITECTURE.md](ARCHITECTURE.md) §6 niyam 7).
- **Wajah:** Claude ki salah, owner ne maani: search ke niyam (fuzzy, synonyms, kram) usi engine pe parkhe jaate hain jo live pe hai, aur ek adapter ka code kam hota hai.
- **Chhode vikalp:** dono adapters, ranking ke tests dono pe (do adapters ka code, aur text index live ka kram nahi parakhta).
- **Kab dobara khulega:** local container band ho ya live se alag chale, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** container ko kam se kam 2 GB khaali RAM aur 2 CPU cores (R-070), aur usme ek saath kai search nahi chalte. Free cluster ki apni seemaayein (3 indexes, operators) container me nahi dikhti; unki jaanch [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ke Atlas free cluster wale test me (R-066).

### D-423. Desktop pe "Use my current location"

- **Faisla:** browser ki location ki `accuracy` misaal 100 m se zyada ho to pin apne aap nahi lagta; map us jagah ke paas khulta hai aur sandesh "Move the pin to your door" (D-347 niyam 4).
- **Wajah:** Claude ki salah, owner ne maani: phone pe button waise hi kaam karta hai, aur laptop pe galat pin chupchaap nahi lagta (galat pin se galat doori, galat hub aur SR-055 ka 300 m wala niyam galat jagah pe).
- **Chhode vikalp:** koi rok nahi (galat pin ka khatra); desktop pe button nahi (desktop pe aasani kam).
- **Kab dobara khulega:** asli use me seema zyada sakht ya dheeli lage, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** `accuracy` meters me, 68% bharose ke saath ([RISKS.md](RISKS.md) §2.11). Seema setting me.

### D-424. Server jagane ka ping: do baar

- **Faisla:** cron-job.org pe har jagane ke samay do jobs: pehla server jagaata hai (30 second ke timeout pe fail ho sakta hai), doosra kuch minute baad (misaal :03, [OPERATIONS.md](OPERATIONS.md) §5 niyam 5) jaage server pe safal hota hai, taaki lagataar fail ki ginti tootti rahe aur job band na ho.
- **Wajah:** Claude ki salah, owner ne maani: cron-job.org 30 second me jawab na mile to fail maanta hai aur lagataar 25 se zyada fail pe job band kar deta hai ([RISKS.md](RISKS.md) §2.9), jabki soya server lagbhag 1 minute me jaagta hai; isse D-322 ka job lagbhag 2 din me band ho jaata. cron-job.org hi rehta hai, bas ek aur job judta hai.
- **Chhode vikalp:** UptimeRobot se jagana (uska timeout jaancha nahi); GitHub Actions ka schedule (late ho sakta ya chhoot sakta, RISKS §2.5).
- **Kab dobara khulega:** cron-job.org ki sharten badlein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** din ke 28 requests (14 ki jagah); doosra ping jaage server pe, to Render ke ghanton pe asar na ke barabar. Hafte ki jaanch me dekhna ki koi job band to nahi hua.

### D-425. Jaanch se nikle chhote sudhaar

- **Faisla:** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ki jaanch ke tathyon se 13 badlav:
  1. [ARCHITECTURE.md](ARCHITECTURE.md) §10.4 niyam 6: finance ki migrations aur `pg_dump` Neon ke seedhe connection se, pooler se nahi; app ka pool pooler se, bina SQL `PREPARE`, `SET` aur session wale locks.
  2. ARCHITECTURE §10.4 niyam 5: release user ko `dbAdmin` ya `collMod` wala custom role; app ke user ka `readWrite` (usme `collMod` nahi).
  3. ARCHITECTURE §9 ki Redis row: free Key Value 25 MB aur 50 connections, maxmemory policy `noeviction` (BullMQ ki shart); [OPERATIONS.md](OPERATIONS.md) §1 niyam 3 me laptop ka Valkey bhi `noeviction`.
  4. OPERATIONS §1 niyam 3 aur [RULES.md](RULES.md) RT-2: MongoDB ka container patch version tak pin, 8.0.30 ya upar.
  5. OPERATIONS §3 niyam 8: Render dashboard ke rollback ke baad auto-deploy band; git revert merge hone ke baad wapas chalu.
  6. D-341 ke fonts: `latin` aur U+20B9 ka apna subset.
  7. [DESIGN.md](DESIGN.md) DS-8.1 aur RULES ka accessibility test: axe me `wcag22aa` tag chalu.
  8. RULES RT-14: laptop pe Razorpay ke webhooks `zrok` se, ya fake se.
  9. D-374: service worker aur push ke tests Chromium aur asli phone pe; WebKit pe baaki flows.
  10. DESIGN DS-10.10: Lighthouse har page pe 5 baar, aur median.
  11. OPERATIONS §12: advisory ke temporary private fork me CI nahi chalta, to security fix ke tests laptop pe, merge se pehle.
  12. RULES §4.6 ke finance tests: PostgreSQL ke saath PgBouncer (transaction mode) ka container.
  13. [COMPLIANCE.md](COMPLIANCE.md) §14.2 ke Privacy page me Ola ke paas jaane wale location data ka zikr.
- **Wajah:** Claude ki salah, owner ne maani: ye niyam jin tathyon pe tike the, unme se kai ab pakke ya alag nikle ([RISKS.md](RISKS.md) §2.7 se §2.11); bina badlav ke implementation me galti, crash ya jhootha test.
- **Chhode vikalp:** kuch hi (owner ne koi nahi chuna); koi nahi (niyam galat ya adhoore tathyon pe).
- **Kab dobara khulega:** tathya badlein, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** niyam 4 ki wajah: Linux kernel 6.19 se 7.0.13 pe purane 8.0 crash karte ya band hote hain; laptop ka WSL kernel abhi 6.18.58 ([RISKS.md](RISKS.md) §2.8, §2.11). Niyam 13 ki kanooni detail (D-255, CL-104) Lawyer (AI) ne nahi dekhi.
- **Jod (owner, 2026-11-22, D-436):** Lawyer (AI) ne jaancha (2026-11-22): niyam 13 ka Privacy page wala vakya ab Ola ki bhoomika saaf batata hai ([COMPLIANCE.md](COMPLIANCE.md) §14.2 row 6).

### D-426. PRODUCT.md aur roles ki poori list

- **Faisla:** [PRODUCT.md](PRODUCT.md) ke saare hisse bhare: product ka saar, business model, har app ke roles (kaam, kab chalu, faisla), kaun kise report kare, bina login wale kaam, jo roles nahi chahiye, apps, launch aur scope. Roles naye faislon ke hisaab se:
  1. **State Admin** (Super Admin app, scope `state`): apne state ke districts aur Super Admins ki nigrani aur unki appointment, naye district kholne ki tayyari, state ke kanooni kaam ki checklist (state ka GST aur TCS registration, warehouse ke licence, state ke gig-worker niyam; sab dummy) aur state ki escalations. State ka switch Master ke paas (D-015), aur sellers aur listings ki jaanch poore desh ki teams (Seller Ops, Listing Reviewer, Senior Catalog Reviewer) Admin app me (D-084).
  2. Admin sub-district ka, Super Admin district ka, State Admin state ka; state ka switch Master ka (D-015, SR-035). Appointment: Master → State Admin → Super Admin → Admin.
  3. City ka koi role nahi (seedhi me city nahi, D-015); uski jagah District Logistics Manager.
  4. Catalog Content Executive nahi (staff listing ka field nahi badalta, D-098); Demand Planner nahi (maal seller ka, D-060); L2 Support nahi (seema se upar Support Lead, D-188); Data Protection Officer nahi (D-253).
  5. Area settings (delivery fee, cut-off, chhuttiyan, delivery pe UPI ki seema) Logistics Head ke paas Logistics Ops app me; ingredient master list aur blocklist Senior Catalog Reviewer ke paas Admin app me; HSN ki allowed list aur synonyms Category Manager ke paas.
  6. Seller ke reject ki appeal Seller Ops Lead, listing ke reject ki appeal Senior Catalog Reviewer (jisne reject kiya wo nahi, D-084).
- **Wajah:** owner ne khud chuna (2026-11-22) ki State Admin role rahe, aur uska kaam (a): state ka area aur operations ka head, bina D-015 aur D-084 badle. Baaki Claude ki salah, owner ne maani: D-017 aur kai faisle roles ki list ki taraf ishara karte the par list kahin nahi thi; har module ki permissions isi pe tiki hain.
- **Chhode vikalp:** sirf roles ki list (product ka saar bikhra rehta); abhi nahi, planning me (TASK.md bina list ke); State Admin ke paas state ka switch bhi (D-015 badalta); State Admin ke paas apne state ke sellers ki manzoori (D-084 badalta, har state ki nayi seller team).
- **Kab dobara khulega:** koi module apne roles badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Owner (State Admin rakhna aur uska kaam); Salah maani (baaki list).
- **Asar (Claude):** jo roles faislon me nahi the, unke kaam aur "kab chalu" Claude ki salah hain; module ki `TASK.md` me pakke hote hain. [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ki area settings aur ingredient master wali row isi se hati.

### D-427. Roles aur permissions ka model

- **Faisla:** [ARCHITECTURE.md](ARCHITECTURE.md) §11: permission ka naam `<service>.<resource>.<action>`, role data me, grant umar ke saath, scope ke type (`self`, `seller`, `state`, `district`, `subDistrict`, `hub`, `warehouse`, `national`, `global`) aur unka kram, kaun kise appoint kare ki table, aur kaam ke bantwara ke 6 niyam, har ek ka test.
- **Wajah:** Claude ki salah, owner ne maani: identity aur har service ka `authorize` ek hi model pe bane, aur scope nayi seedhi (D-015) pe ho.
- **Chhode vikalp:** identity ke TASK.md me (har module apna andaaza lagata).
- **Kab dobara khulega:** identity ke module ki planning me, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** appointment ki table aur "fees, commission aur policies me do account" Claude ki salah hain. SR-032 se SR-037 isi model pe lagte hain.

### D-428. Saajhe packages ka naksha

- **Faisla:** [ARCHITECTURE.md](ARCHITECTURE.md) §12 me saajhe packages ki table (shared, backend, frontend), misaal naam aur kaam ke saath; pakki list [PROJECT_PLAN.md](PROJECT_PLAN.md) ke modules ke saath.
- **Wajah:** Claude ki salah, owner ne maani: modules ki dependencies inhi pe tiki hain, aur 11 apps ek jaise tabhi bante hain jab saajha kaam ek jagah ho.
- **Chhode vikalp:** seedha PROJECT_PLAN me (planning stage abhi khula nahi).
- **Kab dobara khulega:** planning ke modules ke saath.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** naam misaal hain; abhi koi publish nahi (D-325).

### D-429. Code ke niyam aur testing ke jaal

- **Faisla:** [RULES.md](RULES.md) §3 me code ke niyam CR-1 se CR-36 (sabke liye, backend, frontend, packages), aur §4.8 me testing ke jaane-pehchaane jaal RT-49 se RT-55. Commits Conventional Commits me (CR-11).
- **Wajah:** Claude ki salah, owner ne maani: D-002 ke conventions code shuru hone se pehle likhe hon, aur pehle ke kaam ke jaal naye tests me dobara na hon.
- **Chhode vikalp:** sirf §3 (jaal baad me); code ke saath (shuru ka code baad me badalna padta).
- **Kab dobara khulega:** code ke saath koi niyam badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** lint ke pehre (`process.env`, hard-coded data, role ke naam se tulna, service ki deewar) naye root setup ke saath bante hain, har ek ke "galat" misaal wale test ke saath.

### D-430. RULES §5 se §7 aur env key ka niyam

- **Faisla:** [RULES.md](RULES.md) §5 (security aur privacy), §6 (docs) aur §7 (AI ke saath kaam) me sahi docs ki links aur bache niyam; [OPERATIONS.md](OPERATIONS.md) §4 niyam 11: nayi env key Render ya Vercel me tabhi jab code use padhta ho.
- **Wajah:** Claude ki salah, owner ne maani: RULES se har niyam ka raasta mile, aur har baat ek hi jagah rahe.
- **Chhode vikalp:** sections hata do (RULES se kuch niyam chhoot jaate).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** env key wala niyam isliye ki boot anjaan key pe rukta hai (OPERATIONS §4 niyam 5).

### D-431. GLOSSARY ke shabd

- **Faisla:** [GLOSSARY.md](GLOSSARY.md) me docs ke 51 naye shabd, matlab aur faisle ki link ke saath, A se Z ke kram me.
- **Wajah:** Claude ki salah, owner ne maani: docs aur code ek bhasha bolein.
- **Chhode vikalp:** shabd tab jab koi poochhe (ek shabd ke kai matlab ban sakte).
- **Kab dobara khulega:** naya shabd aaye ya matlab badle.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.

### D-432. GIT_SKILLS ka manual

- **Faisla:** [GIT_SKILLS.md](GIT_SKILLS.md) me poora manual: ek nazar me, hamesha laagu niyam, branch ka flow, roz ka kaam, release, commit message, checks, aur skill rukne pe kya.
- **Wajah:** Claude ki salah, owner ne maani: implementation me roz ka flow owner ke saamne ek jagah ho.
- **Chhode vikalp:** sirf commands ki table (rukne pe kya karna, nahi milta).
- **Kab dobara khulega:** koi skill badle.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** manual skills ke saajhe niyam se milta hai; skill badle to manual bhi usi badlav me.

### D-433. Progress % ka niyam

- **Faisla:** progress [PROJECT_PLAN.md](PROJECT_PLAN.md) §2 ke hisaab se: har subtask ka size planning me (misaal S = 1, M = 2, L = 4 point); point tabhi gine jab subtask [RULES.md](RULES.md) §1 ki Definition of Done poori kare, adhoora 0. Do number: R1 ka % aur poore ecosystem ka %. Jis PR me subtask poora ho (ya jude, hate ya size badle), usi PR me PROJECT_PLAN ki table aur HANDOFF ki line.
- **Wajah:** Claude ki salah, owner ne maani: bada kaam bada ginta hai, adhoora kaam number nahi badhata, aur R1 ka number alag dikhta hai.
- **Chhode vikalp:** sirf subtasks ki ginti (chhota aur bada kaam barabar); hafton ka andaaza (andaaza aksar galat).
- **Kab dobara khulega:** planning me sizes ka tareeka kaam na aaye, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** modules ki table planning ke saath banegi; tab tak kisi PR me progress badalne ko kuch nahi.

### D-434. Purane docs ka hatna

- **Faisla:** D-073 niyam 2 abhi: (1) abhi ke uncommitted docs ka commit, owner ke kehne pe; (2) ek git tag (misaal `discovery-old-docs`), jisse purane docs ek command se mil sakein; (3) purane docs ka folder aur purani CLAUDE file ek alag commit me hatana. Tag aur commits ka push owner ke kehne pe. Purana code D-073 niyam 3 ke hisaab se naye root setup ke saath hatega.
- **Wajah:** Claude ki salah, owner ne maani: pehle ke kaam se lene layak sab naye docs me aa chuka hai (D-074 ki aakhri jaanch, D-426 se D-432), aur tag se purana kaam kabhi bhi mil sakta hai.
- **Chhode vikalp:** planning ke baad (planning me galti se purana doc padhne ka khatra); Lawyer (AI) ki jaanch ke baad (wo run purane docs nahi padhta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** commit aur hatana owner ki alag haan ke baad hi (destructive kaam). Hatane ke baad Claude ki memory se bhi purane folders ke hawale hatenge.

### D-435. Lawyer (AI) ka chhota doosra run

- **Faisla:** Lawyer (AI) ka ek chhota run, sirf un 18 faislon pe jinke baad uski raay nahi: D-284, D-289, D-303, D-305, D-309, D-320, D-321, D-323, D-324, D-333, D-337, D-341, D-347, D-350, D-369, D-377, D-420, D-425. Agent report alag local file me likhe, seedha naye docs me nahi; main session jaanche, aur nateeje sawalon ke roop me owner ke saamne.
- **Wajah:** Claude ki salah, owner ne maani: D-257 ke hisaab se AI Lawyer hi project ka lawyer hai, aur Privacy page jaise user ke saamne aane wale hisse bina jaanch ke na rahein.
- **Chhode vikalp:** nahi (in faislon ki kanooni detail jaanchi hi nahi jaati); planning ke baad (jaanch bikhri aur der se).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** run 2026-11-22 ko shuru (5-hour lagbhag 45%, weekly 39%), ek waqt me ek agent (D-005).

### D-436. Lawyer (AI) ke chhote run ke sudhaar

- **Faisla:** Lawyer (AI) ke chhote run (D-435) ke 14 sudhaar docs me:
  1. Data ki jagah ([COMPLIANCE.md](COMPLIANCE.md) §14.2 row 7, CL-107), har provider ka likhit DPA, aur sehat ki consent me bahar rakhne ki baat (row 4, D-165).
  2. Ola ki bhoomika: processor, aur apne kaam ke liye alag data fiduciary (D-255); address form pe Ola ki suchna ki line ([DESIGN.md](DESIGN.md) DS-10.1).
  3. Privacy page pe Ola (row 6).
  4. Fonts ki metadata aur OFL (DS-4.1, CL-125).
  5. Icons ke license notice aur sign-in ke logos (DS-6.15, CL-125).
  6. Invoice ke email me "This is not a tax invoice" (D-289).
  7. Private files ka kho jaana breach ([OPERATIONS.md](OPERATIONS.md) §6 niyam 1).
  8. Delete ke baad review se link hatna ([ARCHITECTURE.md](ARCHITECTURE.md) §10.3, row 8).
  9. Band FY ki export ka India backup aur Registrar ki jaankari (CL-131).
  10. `tech` class ki shart aur test (ARCHITECTURE §10.3 niyam 4).
  11. CERT-In ki ghadi (OPERATIONS §8 niyam 2) aur doosre on-call insaan ki nazar (COMPLIANCE §13).
  12. Data leak ki paribhasha (OPERATIONS §8 niyam 3).
  13. Logs ke 180 din (R-048).
  14. Testers ka alias (D-377).

  In 18 faislon me Lawyer (AI) ki raay ki Jod line.
- **Wajah:** Claude ki salah, owner ne maani: user ke saamne aane wale hisse (Privacy page, address form, Credits, emails) aur kanoon ki ghadi wale niyam (breach, CERT-In) kanoon ke hisaab se hon.
- **Chhode vikalp:** kuch hi sudhaar (owner ne koi nahi chuna); koi nahi (Privacy page aur breach ke niyam kanoon se kam).
- **Kab dobara khulega:** koi kanoon ya provider ki shart badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** Lawyer (AI) ka Ola wala daawa main session ne Ola ki Privacy Policy ke text se milaya (2026-11-22). Kuch kanoon usne sirf secondary sources se dekhe: Companies (Accounts) Rules rule 3, CGST rule 48 aur 57, Consumer Protection Act s.2(47), MSMED s.15, aur IT Rules ke 2026 ke badlav. Providers ke DPA aur Ola ki End User Terms usne nahi padhi.

### D-437. Address screen pe Ola ka map

- **Faisla:** address screen pe pehle form dikhta hai. Ola ka map aur search sirf "Find on map" ya "Use my current location" dabane pe khulte hain, Ola wali ek line ki suchna ke saath. D-347 ke saare raaste (form, search, pin, current location) waise hi rehte hain.
- **Wajah:** Claude ki salah, owner ne maani: data sirf customer ki apni pehal pe Ola tak jaata hai (DPDP s.6(1)), kyunki Ola us data pe apni policy chalata hai, jisme location wale ads bhi hain.
- **Chhode vikalp:** screen khulte hi map (bina pehal data jaata hai); autocomplete aur geocoding server ke raaste (512 MB pe bojh, aur Ola ki terms me proxy ki ijazat jaanchni padti).
- **Kab dobara khulega:** Ola ki policy badle, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** ek tap zyada. [DESIGN.md](DESIGN.md) DS-10.1 aur SR-091 me niyam.

### D-438. Account delete pe reviews ka vikalp

- **Faisla:** delete ke baad reviews default me bina naam ke rehte hain (D-305). Delete screen pe "Also delete my reviews" ka vikalp hota hai, pehle se tick nahi; customer chune to uske reviews bhi hat jaate hain.
- **Wajah:** Claude ki salah, owner ne maani: rating zyadatar sach rehti hai, aur customer ke haath me control bhi (DPDP s.12(3)).
- **Chhode vikalp:** reviews hamesha rahein, sirf maang pe support se hatana; delete pe saare reviews hatna (brand ki rating achanak badal sakti).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** [FLOWS.md](FLOWS.md) FL-5 kadam 1 me vikalp, aur ARCHITECTURE §10.3 ki catalog row me.

### D-439. Kanooni rok wali private files pe lock

- **Faisla:** kanooni rok wali private files ke folder (prefix) pe object storage ka lock, rok ki muddat jitna, lagbhag 13 May 2027 se ([ARCHITECTURE.md](ARCHITECTURE.md) §7 niyam 11).
- **Wajah:** Claude ki salah, owner ne maani: private files ka kho jaana personal data breach hai (DPDP s.2(u)), aur rok wali file 1 saal rakhni hai (rule 8(3)); lock se code ki galti se bhi file nahi mitti, aur ye ₹0 ho sakta hai.
- **Chhode vikalp:** hafte ki doosri copy (personal data ki ek aur copy aur owner ka kaam); jaisa tha (kho jaane pe breach aur rule 8(3) ki chook).
- **Kab dobara khulega:** lock free plan pe na mile, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** lock ki muddat retention ke niyam se hi tay hoti hai, warna file samay pe nahi mitti. Lock free plan pe milta hai ya nahi, ye [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 ki object storage wali jaanch me.
- **Badla (owner, 2026-11-23, D-456):** folder (prefix) ki jagah kanooni rok wali files ek alag Backblaze B2 bucket me, jisme Object Lock aur default retention rok ki muddat jitni. Object Lock ka alag kharcha nahi.

### D-440. Owner ke kaam, roles ke manuals aur testing ki files

- **Faisla:** teen nayi jagah, jinhe Claude apne aap update karta hai:
  1. [OWNER_TASKS.md](OWNER_TASKS.md): owner ke bahar ke kaam (account banana, env key daalna, download, provider ki setting, kisi se poochhna). Claude naya kaam jodta hai; owner "ho gaya" kahe to Claude use §2 me tareekh ke saath le jaata hai, aur us pe tike docs bhi badalta hai. Secret ki value kabhi nahi.
  2. [manuals/](manuals/README.md): har role ki ek file (`manuals/<app>/<ROLE_NAME>.md`), us role ke bane features kaise use karein. File us role ka pehla feature bante hi banti hai, aur har feature ke PR me badalti hai. Jo feature kai apps me bilkul ek jaisa hai, uska manual ek hi baar [manuals/COMMON.md](manuals/COMMON.md) me, saath me kis-kis app me hai (owner, 2026-11-22).
  3. [testing/](testing/COMMON.md): owner ki haath ki testing, har app ki ek file (flows, unki halat, khaas baatein, record) aur ek COMMON file (kab test, har screen pe kya, test ka data, record ka tareeka, bug).
- **Automation:**
  1. Root [CLAUDE.md](../CLAUDE.md) ka niyam (har session me apne aap padha jaata hai): owner ka naya kaam turant OWNER_TASKS me; feature ke PR me manual aur testing file; session ki shuruaat me aaj ke kaam se jude khule owner ke kaam yaad dilana.
  2. [RULES.md](RULES.md) DD-13 (Definition of Done) aur §6 niyam 4.
  3. `/pr` skill ka check: manual aur testing file badli ho, warna PR me "No manual change: <wajah>".
  4. CI ka pehra RT-56, naye root setup ke saath.
- **Wajah:** owner ne khud kaha (2026-11-22): bahar ke kaam alag file me, har role ka manual, har app ki testing file aur ek common file, aur sab automate ho taaki owner ko yaad na dilana pade. Files ke naam, folder, dhaancha aur automation ke chaar raaste Claude ki salah.
- **Chhode vikalp:** har role ki khaali file abhi (bina feature ke koi kaam nahi seekhta); sirf yaad pe chalna (owner ki chinta yahi thi).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Owner (teen files aur automation); Salah maani (dhaancha).
- **Asar (Claude):** OWNER_TASKS me abhi 4 khule kaam (location data, disk encryption, object storage, gift card issuer) [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2 se. Manuals ki koi role file abhi nahi, kyunki koi feature bana nahi. Testing ki 11 app files me R1 ke flows `Bana nahi` ki halat me. RT-56 ka CI pehra naye root setup ke saath banega; tab tak CLAUDE.md, DD-13 aur `/pr` ka check.

### D-441. Env files: har environment ki apni file

- **Faisla:** har deployable ki chaar env files ([OPERATIONS.md](OPERATIONS.md) §1 niyam 9):
  1. **`.env.development`:** laptop pe chalane ki har key, required.
  2. **`.env.test`:** tests ki har key, required; laptop aur CI dono pe sirf yahi.
  3. **`.env.production`:** production ki har key aur value, repo ke bahar owner ke private env folder me; Render aur Vercel me wahi values isi se.
  4. **`.env.example`:** git me, DEVELOPMENT, TEST aur PRODUCTION ke teen hisse, har hisse me us environment ki saari keys dummy values ke saath (TEST me tests ki nakli values hi).

  Saath ke niyam:
  - Koi optional key nahi, aur code me koi default nahi (RULES CR-3).
  - Kam ya anjaan key pe boot ruke.
  - CI ka test RT-57.
  - Backup aur break-glass ke credentials alag, `.env.production` se nahi.
  - **Private env folder `PRODUCTION-ENVs` (owner, 2026-12-04):** repo ke bahar, aur usme sirf live ki files: har deployable ki `.env.production`, aur laptop ke release command ki `.env.release` (logs aur audit, D-400). `.env.development` aur `.env.test` deployable ke folder me hi, jahan code, `npm run setup` aur CI unhe dhoondhte hain; unme koi asli secret nahi (SR-068). Chhode vikalp: saari env files ek folder me, repo ke andar (live ke secrets public repo ke folder me) ya repo ke bahar (config loader, setup aur CI badalte, bina fayde ke).
- **Wajah:** owner ne khud kaha (2026-11-22): development me kuch optional nahi; har environment ki values apni file se; `.env.example` me teeno ki saari keys dummy values ke saath. `.env.production` ki jagah aur CI ka tareeka Claude ki salah, owner ne maani: production ke secrets repo ke folder me kabhi nahi aate, aur CI ko test ki values ke liye koi secret nahi chahiye.
- **Chhode vikalp:** pehle ka LOCAL, OPTIONAL aur PRODUCTION wala dhaancha (default wali settings ke saath); `.env.production` deployable ke folder me (`.gitignore` ki ek galti se public repo me); production ki file nahi, sirf dashboards (owner ke niyam ke khilaaf).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Owner (niyam); Salah maani (`.env.production` ki jagah, CI ka tareeka).
- **Asar (Claude):**
  - Production ki values do jagah (file aur platform), to har badlav dono me (OPERATIONS §4 niyam 6).
  - Laptop pe production ki file hai, to disk encryption (OWNER_TASKS OT-2) aur zaroori.
  - Claude `.env` aur `.env.*` files kabhi nahi kholta, sirf `.env.example` ([CLAUDE.md](../CLAUDE.md)).
  - D-329 ka `.env.example` wala hissa isi se badla.
- **Badla (owner, 2026-11-25, QA audit QA-TOOL-001):** Claude ke liye `.claude/settings.json` me har `.env.*` file ka Read aur Edit deny (chauda rule `Read(//**/.env.*)`, `Edit(//**/.env.*)`; purane naam wale rules bhi rahe), taaki koi naya naam (`.env.staging`, `.env.prod.bak`) na chhoote. Deny allow se upar chalta hai, isliye `.env.example` Claude shell se padhta aur likhta hai. Git me tracked env file ka pehra aur `.gitignore` ab naam ka case nahi dekhte (`.ENV`, `.Env.Production`), aur `.envrc` bhi env file hai (QA-FND-004, QA-Q-10).

### D-442. Chhote change logs

- **Faisla:** har doc ka change log chhota:
  1. 2026-11-22 tak ki saari lines har file me ek line me: version range, tareekhein aur file ka saar.
  2. Aage se ek din ki ek hi line. Us din ka koi aur badlav usi line me judta hai, aur version range badhti hai.
  3. Purana itihaas git me rehta hai.
  4. Version ka niyam (`vX.Y.Z`) waisa hi rehta hai; har badlav pe version badhta hai.
- **Wajah:** owner ne khud kaha (2026-11-22): change logs bahut lambe ho gaye, jitna ho sake chhote karo. "Ek din ki ek line" Claude ki salah, owner ne maani: har badlav ki line se HANDOFF me 199, OPEN_QUESTIONS me 143 aur DECISIONS me 134 lines ban gayi thi.
- **Chhode vikalp:** har badlav ki ek line (pehle jaisa, bahut lamba); change log hi nahi (version aur badlav ka rishta kho jaata).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Owner (chhota karna); Salah maani (din ki ek line).
- **Asar (Claude):** CLAUDE.md aur docs ke index ka "har badlav ki ek line" wala niyam isi se badla. Faislon ka itihaas DECISIONS ke records me rehta hai, change log me nahi.

### D-443. Planning stage khula

- **Faisla:**
  1. Discovery poori; planning stage 2026-11-22 se khula (D-004 ka agla stage).
  2. Planning me [PROJECT_PLAN.md](PROJECT_PLAN.md) me modules ki list, unki dependencies, releases me bantwara aur progress ki table (D-433); phir har module ki `tasks/NN-<module>/TASK.md` ([tasks/README.md](tasks/README.md)).
  3. Planning me bhi har cheez owner ki haan ke baad judti hai, aur sawal-jawab discovery ke niyamon se ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md)).
  4. Code abhi bhi nahi: wo implementation stage me, jab owner use khole.
  5. Planning ke docs pe PR nahi: sirf commit aur push, owner ke kehne pe. PR asli code shuru hone pe.
- **Wajah:** owner ne khud kaha (2026-11-22): planning stage kholo. Discovery ke saare sawal (Q-001 se Q-377) `Tay` the, koi khula nahi. PR wala niyam bhi owner ne khud kaha (2026-11-22).
- **Chhode vikalp:** discovery aur chalana (koi sawal khula nahi tha); plan aur code saath shuru karna (plan ke bina code ka kram aur progress ka hisaab nahi banta).
- **Kab dobara khulega:** jab owner implementation stage khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Owner.
- **Badla (owner, 2026-11-23, D-455):** implementation stage khula; code ke saath PR.
- **Asar (Claude):** [CLAUDE.md](../CLAUDE.md) aur [HANDOFF.md](HANDOFF.md) ki "abhi ki halat" isi se badli. Modules ki list ka pehla sawal Q-378.

### D-444. Modules service aur app ke hisaab se

- **Faisla:** modules service aur app ke hisaab se (Q-378 ka vikalp (a)), kul 28:
  1. Saajhe kaam ke 5: `01-foundation`, `02-platform`, `03-frontend-kit`, `27-operations` aur `28-packages` (packages ka flow, D-445).
  2. Har backend service ka ek (12): `04-logs` se `15-support`.
  3. Har app ka ek (11): `16-app-customer` se `26-app-creator`; Growth Studio aur Creator R2 me.
  4. App ke module me us app ka dhaancha aur saari screens. Screen ka subtask us service ke subtask pe tika hota hai jiska data wo dikhata hai (D-010).
  5. R2 ke features apne maalik service ke module me R2 ke subtasks. Jinka maalik service abhi tay nahi (misaal promotions aur points), unka module R2 ki planning me.
  6. List aur dependencies [PROJECT_PLAN.md](PROJECT_PLAN.md) §3 me. `NN` sirf pehchaan hai, banane ka order nahi.
- **Wajah:** Claude ki salah, owner ne maani: [ACCEPTANCE.md](ACCEPTANCE.md) ke ids, ARCHITECTURE §2.2 ka "har data ka ek maalik service" aur har app ki testing file ek-ek module se milte hain; ek service ka data model, API aur security ek hi `TASK.md` me.
- **Chhode vikalp:** feature ke modules (R1 ke hisson jaise; service ka data model kai `TASK.md` me bikharta); service ke modules aur screens bhi wahin (app ki screens aur criteria kai modules me bikharte).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ka ek hissa (jaise return) kai modules me phaila hota hai, to PROJECT_PLAN §1 ke hisson se subtasks ka rishta banane ke kram ke saath alag se rakhna hoga.

### D-445. Packages ka poora flow R1 se pehle, saare packages public

- **Faisla:**
  1. Packages ka poora flow abhi, R1 se pehle (Q-379 ka vikalp (b)): CLI ke `create`, `build`, `verify`, `status`, `republish`, `publish` aur `update-deps`, aur GitHub ka publish workflow (trusted publishing aur provenance ke saath, sirf `release` se, haath se; [OPERATIONS.md](OPERATIONS.md) §11 niyam 7).
  2. Saare packages public npm pe (Q-381 ka vikalp (a)), aur publish owner karta hai. Kisi package pe `private: true` nahi.
  3. Har package ke README me "Visibility" ka hissa: security ke hisaab se wo asal me private hona chahiye ya public, aur kyun. Ye sirf samajh ke liye hai; publish saare hote hain. `create` ye hissa banata hai aur `verify` use jaanchta hai.
  4. Tests kabhi asli npm ko nahi chhoote; sirf fake npm registry ([RULES.md](RULES.md) §4.2, [OPERATIONS.md](OPERATIONS.md) §11 niyam 8).
  5. Flow ek alag module `28-packages` me (Q-380 ka vikalp (a)): R1, `01-foundation` pe tika, aur `02-platform` aur `03-frontend-kit` is pe tike. Detail [tasks/28-packages/TASK.md](tasks/28-packages/TASK.md) me.
  6. Code shuru hone pe pehla kaam yahi. D-325 isi se badla, aur D-023 ka "naya kaam publish ke plan pe" khula.
  7. Module ke 12 acceptance criteria (`AC-PACKAGES-1` se `AC-PACKAGES-12`) [ACCEPTANCE.md](ACCEPTANCE.md) §1.14 me (Q-383 ka vikalp (a)).
- **Wajah:** owner ne khud kaha (2026-11-22): code shuru hote hi sabse pehle packages ka kaam lagega, isliye banana, publish aur republish ka poora flow sabse pehle plan ho aur repo me aaye. Owner khud publish karega, aur saare packages public rahenge, kyunki npm free plan pe private packages publish nahi karne deta. README ka note security ki samajh ke liye, aur tests me fake registry. Claude ki salah thi ki `create` aur `verify` pehle bane aur publish R1 ke baad; owner ne poora flow abhi chuna. Alag module Claude ki salah thi, owner ne maani.
- **Chhode vikalp:** publish R1 ke baad (Claude ki salah); koi alag package flow nahi; sirf chune hue packages public; asli publish bilkul nahi (local registry ya sirf tests, Q-382); flow `01-foundation` ke andar.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah nahi maani (flow abhi, saare public); Owner (README ka note, tests me fake registry); Salah maani (alag module, acceptance criteria).
- **Asar (Claude):**
  - Repo pehle se public hai, to npm pe daalne se code ka koi naya hissa bahar nahi jaata. Asli khatra galti se secret, `.env` ya test data ka package me chala jaana hai; `files` ki allowlist aur `verify` ki secret wali jaanch ise rokti hai.
  - Har public version npm pe hamesha rehta hai, aur wahi number dobara nahi milta. Har publish supply chain (R-026) ka hissa hai.
  - npm account, MFA, `@beautinique` scope aur trusted publishing ki setting owner ka kaam ([OWNER_TASKS.md](OWNER_TASKS.md) OT-5). `npm login/logout` aur `npm trust` sirf owner ke haath (CLAUDE.md).
  - [RULES.md](RULES.md) CR-36, [OPERATIONS.md](OPERATIONS.md) §11 niyam 6 aur [ARCHITECTURE.md](ARCHITECTURE.md) §12 isi se badle.
  - Flow ka kaam (lagbhag 18 points) pehle chalte order ko utna der se laata hai.
- **Badla (owner, 2026-11-25, QA audit QA-PKG-003):** laptop se `packages:publish -- <naam>` me chune package ki andar ki dependency ka zaroori version npm pe na ho, to wo dependency bhi usi plan me pehle chhapti hai (plan me "needed by a chosen package"), ek hi "haan" pe; zaroori version na npm pe ho na repo me, to publish kuch chhapne se pehle rukta hai. Saath me (QA-PKG-001, bug fix): workflow ka tag job publish beech me fail ho tab bhi chalta hai, aur isi run ka har wo version tag karta hai jo npm pe pahunch gaya aur jiska tag remote pe nahi; npm pe pehle se maujood bina tag wale version ki sirf chetavni, kyunki uska tag us commit pe chahiye jahan se wo chhapa (code review, 2026-11-25).

### D-446. Banane ka kram: charan wise

- **Faisla:** modules charan wise bante hain (Q-384 ka vikalp (a)); kram [PROJECT_PLAN.md](PROJECT_PLAN.md) §5 me:
  1. **Charan 0, neev:** `01-foundation`, phir `28-packages`, phir `02-platform` aur `03-frontend-kit`.
  2. **Charan 1, chalta dhaancha:** `04` se `09`, `27-operations` ka pehla deploy, aur `20-app-master` ka dhaancha aur sign-in.
  3. **Charan 2 se 13:** R1 ke 12 hisse, PROJECT_PLAN §1 ke kram se; har charan me us hisse ke service aur app ke subtasks.
  4. **R2:** `25`, `26` aur baaki modules ke R2 subtasks, R2 ki planning me.
  5. Har charan ke ant me wo flow shuru se aakhir tak chalta hai. Har module ki `TASK.md` us charan se pehle jisme wo pehli baar aata hai, aur har subtask ke saath uska charan.
- **Wajah:** Claude ki salah, owner ne maani: har charan ke ant me asli flow chalta dikhta hai, to galti aur design ki dikkat jaldi pakdi jaati hai; pehla deploy charan 1 me, to hosting ki dikkatein shuru me; services aur apps ka jod har charan me jaancha jaata hai.
- **Chhode vikalp:** parat-dar-parat (pehle saare saajhe packages, phir saari services, phir saare apps, aakhir me operations).
- **Kab dobara khulega:** owner khud khole, ya kisi charan me dependency ki wajah se kram badalna pade (owner ki haan se).
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Badla (owner, 2026-11-22, D-451):** charan 2 me `18-app-admin` ka dhaancha aur area ki screens bhi.
- **Badla (owner, 2026-11-22, D-453):** charan 10 me `22-app-finance` ka dhaancha aur fail refund ka raasta bhi.
- **Asar (Claude):**
  - Ek module kai charanon me thoda-thoda banta hai, to progress ki table ([PROJECT_PLAN.md](PROJECT_PLAN.md) §4) me module ka % kai charanon me badhta hai.
  - Owner ke kaam charan ke hisaab se chahiye: OT-5 (npm) charan 0 ke `28-packages` se pehle, OT-3 (object storage) charan 1 ke media se pehle, OT-1 (location data) charan 2 se pehle, OT-2 (disk encryption) pehle backup se pehle ([OWNER_TASKS.md](OWNER_TASKS.md)).
  - Agli `TASK.md`: charan 0 ke `01-foundation`, `02-platform` aur `03-frontend-kit`.

### D-447. Foundation ke acceptance criteria

- **Faisla:** module `01-foundation` ([tasks/01-foundation/TASK.md](tasks/01-foundation/TASK.md)) ke 11 acceptance criteria, `AC-FOUNDATION-1` se `AC-FOUNDATION-11`, [ACCEPTANCE.md](ACCEPTANCE.md) §1.15 me (Q-385 ka vikalp (a)).
- **Wajah:** Claude ki salah, owner ne maani: root setup ke har pehre (secret, `.env`, branch flow, supply chain, backup) ka apna criterion, aur Definition of Done (RULES DD-1) har criterion ka test maangta hai.
- **Chhode vikalp:** badlav ke saath (owner ki koi baat jodna).
- **Kab dobara khulega:** module ki planning ya code me koi criterion galat ya adhoora nikle (owner ki haan se).
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke criteria ab 210. CI ke har pehre ka "galat" misaal wala test ST-5 me.

### D-448. Platform ke 4 naye acceptance criteria

- **Faisla:** [ACCEPTANCE.md](ACCEPTANCE.md) §1.1 `PLATFORM` me 4 naye criteria, `AC-PLATFORM-13` se `AC-PLATFORM-16` (Q-386 ka vikalp (a)): India ke validators, logs ki redaction, contracts se bane route manifest, typed client aur `openapi.json`, aur PostgreSQL ki transaction aur migrations.
- **Wajah:** Claude ki salah, owner ne maani: ye chaaron hisse kernel ya paise ke raaste me hain, inki galti chupke se hoti hai, aur criterion se inka test ginti ki script (RULES RT-24) me dikhta hai.
- **Chhode vikalp:** badlav ke saath; na jodna (tests sirf SR aur CR ke ids se).
- **Kab dobara khulega:** module ki planning ya code me koi criterion galat ya adhoora nikle (owner ki haan se).
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke criteria ab 214. `AC-PLATFORM-16` ka test charan 8 me, `backend-postgres` ke saath ([tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) ST-11).

### D-449. Frontend kit ke acceptance criteria

- **Faisla:** module `03-frontend-kit` ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md)) ke 10 acceptance criteria, `AC-FRONTEND-KIT-1` se `AC-FRONTEND-KIT-10`, [ACCEPTANCE.md](ACCEPTANCE.md) §1.16 me (Q-387 ka vikalp (a)): playground pe axe, tokens ka contrast, fonts ka subset aur license, icons ki copy script, icon button ka label, props ka milna, typed client ke headers aur retry, errors ka map, PWA ka cache, aur map ka alag chunk.
- **Wajah:** Claude ki salah, owner ne maani: design system ki galti saare 11 apps me ek saath jaati hai, to uska pehra package pe hi chahiye.
- **Chhode vikalp:** badlav ke saath.
- **Kab dobara khulega:** module ki planning ya code me koi criterion galat ya adhoora nikle (owner ki haan se).
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke criteria ab 224. Har criterion ka test apne subtask ke charan me (maps charan 7, PWA charan 2).

### D-450. Operations ke acceptance criteria

- **Faisla:** module `27-operations` ([tasks/27-operations/TASK.md](tasks/27-operations/TASK.md)) ke 6 acceptance criteria, `AC-OPERATIONS-1` se `AC-OPERATIONS-6`, [ACCEPTANCE.md](ACCEPTANCE.md) §1.17 me (Q-388 ka vikalp (a)): deploy pe SIGTERM, apps ka Vercel template, jagane ki khidki, backup ki encryption aur manifest, restore ki jaanch, aur 512 MB ka naap.
- **Wajah:** Claude ki salah, owner ne maani: deploy, jagane aur backup ki galti poore system ko rokti hai ya data khota hai, aur ye kaam zyadatar haath se hote hain.
- **Chhode vikalp:** badlav ke saath.
- **Kab dobara khulega:** module ki planning ya code me koi criterion galat ya adhoora nikle (owner ki haan se).
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke criteria ab 230. Naap aur restore ka saboot laptop ka record bhi ho sakta hai (RULES RT-30, RT-34). Charan 0 aur charan 1 ke saare modules ke criteria ab ACCEPTANCE me.

### D-451. Admin app ka area wala hissa charan 2 me

- **Faisla:** `18-app-admin` ka dhaancha, staff ka sign-in, hub ka switch aur live, aur pincode ka primary sub-district charan 2 me (Q-390 ka vikalp (a)); Admin ka baaki kaam apne charan me ([tasks/18-app-admin/TASK.md](tasks/18-app-admin/TASK.md)). D-446 ka charan 2 isi se badla.
- **Wajah:** Claude ki salah, owner ne maani: D-015 ke hisaab se hub ka switch aur pincode ki jaanch Admin ka kaam hai, aur FL-6 (area, pincode, waitlist) ka E2E pehle din se poora chale.
- **Chhode vikalp:** charan 2 me ye kaam Super Admin kare (upar wala role) aur Admin app charan 3 me.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** charan 2 me teen naye app ek saath (Customer, Super Admin, Admin); charan 2 me lagbhag 6 points aur.

### D-452. Waitlist ka acceptance criterion

- **Faisla:** [ACCEPTANCE.md](ACCEPTANCE.md) §1.8 `LOGISTICS` me `AC-LOGISTICS-13` (Q-391 ka vikalp (a)): ek pincode pe ek account ki ek hi waitlist entry; area live hone pe har entry ko ek hi khabar (in-app aur push; push band ho to email "baaki" line me, chhat ke andar); aur waitlist se agle area ka sujhaav Master ko, bina kisi tay kram ke (D-046, D-141).
- **Wajah:** Claude ki salah, owner ne maani: ek entry aur ek khabar ka niyam module ke test me pakka hota hai, sirf FL-6 ke E2E pe nahi.
- **Chhode vikalp:** badlav ke saath; na jodna (pehra sirf E2E me).
- **Kab dobara khulega:** module ki planning ya code me criterion galat ya adhoora nikle (owner ki haan se).
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** R1 ke criteria ab 231. Test charan 2 me, [tasks/10-logistics/TASK.md](tasks/10-logistics/TASK.md) ST-5 ke saath.

### D-453. Finance app ka dhaancha aur fail refund ka raasta charan 10 me

- **Faisla:** `22-app-finance` ka dhaancha, staff ka sign-in aur fail refund ka haath ka raasta charan 10 me (Q-392 ka vikalp (a)); Finance ka baaki kaam (payouts, milaan, fees, exports) charan 12 me ([tasks/22-app-finance/TASK.md](tasks/22-app-finance/TASK.md)). D-446 ka charan 10 isi se badla.
- **Wajah:** Claude ki salah, owner ne maani: fail refund ka raasta Support Lead aur Finance dono ki manzoori maangta hai (D-188), aur FL-12 ka E2E charan 10 ke ant me poora chale; refund ka paisa kisi charan me na atke.
- **Chhode vikalp:** charan 12 tak fail refund Support Lead ki queue me ruka rahe.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah maani.
- **Asar (Claude):** charan 10 me lagbhag 5 points aur, aur ek aur app ka dhaancha.

### D-454. R2 ke modules ki TASK.md abhi, draft ke roop me

- **Faisla:** `25-app-growth-studio` aur `26-app-creator` ki `TASK.md` abhi, R2 ke tay faislon se (D-055, D-101, D-102, D-173 se D-179, D-279); R2 ki planning me inke features, subtasks aur sizes badal sakte hain. R2 ke features (offers, coupons, points, referral, creators) ka maalik service R2 ki planning me tay hoga (D-444 niyam 5).
- **Wajah:** owner ne khud kaha (2026-11-22): abhi banao, aur note rakho ki R2 me badlav ho sakte hain. Claude ki salah thi ki R2 ki `TASK.md` R2 ki planning me bane.
- **Chhode vikalp:** R2 ki planning tak folder na banana (D-446 jaisa).
- **Kab dobara khulega:** R2 ki planning me.
- **Kisne, kab:** owner, 2026-11-22. **Nishaan:** Salah nahi maani.
- **Asar (Claude):** ecosystem ke % me R2 ke in do modules ke points judte hain; baaki modules ke R2 subtasks R2 ki planning me.

### D-455. Implementation stage khula

- **Faisla:**
  1. Implementation stage 2026-11-23 se khula (D-004 aur D-443 ka agla stage). Pehla kaam charan 0 ka `01-foundation` ST-1 ([tasks/01-foundation/TASK.md](tasks/01-foundation/TASK.md)).
  2. Code ka kaam git flow se: `origin/prerelease` se nayi branch, PR → `prerelease` (CLAUDE.md). Code ke saath PR banti hai; D-443 ka "planning ke docs pe PR nahi" ab laagu nahi.
  3. Purana code tabhi hat-ta hai jab wo kahin use nahi ho raha (owner): ST-1 me pehle jaanch ki naye root, CI aur docs me kuch bhi `*-old/` ya purani root files pe tika nahi; jo abhi tika hai, uski jagah usi PR me naya. D-073 ki haan isi shart ke saath.
  4. Root ki `external.command` file abhi rakhi jaati hai (owner).
  5. GitHub ki bachi security settings (OWNER_TASKS OT-6) `01-foundation` ke CI wale kaam (ST-5) se pehle.
- **Wajah:** owner ne kaha (2026-11-23): implementation se pehle kuch karna ho to batao, warna khol sakte hain. Claude ki jaanch me kholne se pehle koi rukawat nahi mili: PR #101 merge ho chuki, aur owner ke bache kaam (GitHub ki settings, npm, disk encryption) apne subtask se pehle chahiye, stage kholne se pehle nahi. Purane code ki shart owner ki.
- **Chhode vikalp:** pehle owner ke saare kaam, phir stage kholna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-23. **Nishaan:** Owner.
- **Asar (Claude):**
  - CLAUDE.md aur HANDOFF ki "abhi ki halat" isi se badli.
  - Abhi CI ka `static` job purane root `package.json` aur lockfile se `npm ci` karke Prettier laata hai; isliye ST-1 me naya root usi PR me, taaki CI na toote.
  - CLAUDE.md ke "Commands aur repo ka naksha" naye root setup ke saath (`01-foundation` ST-7).
- **Badla (owner, 2026-11-23, D-457):** niyam 4: `external.command` hati; uski secret scan wali command root ka `npm run secrets:scan` hai.

### D-456. Private files ke liye Backblaze B2

- **Faisla:**
  1. Private files ka object storage (D-420) Backblaze B2, bina card ke free hisse pe.
  2. Kanooni rok wali files ek alag bucket me, jisme Object Lock chalu aur default retention rok ki muddat jitni (D-439 ka "folder pe lock" ab "alag bucket pe lock"). Baaki private files doosre bucket me, bina lock ke.
  3. B2 ki data caps aur alerts lagte hain, taaki free hisse ke upar bill na bane.
  4. B2 account ka region EU Central (Amsterdam).
- **Wajah:** Claude ki salah, owner ne maani ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-393, Q-394): card ke bina ₹0 pakka rehta hai (D-028), aur lock alag bucket se utna hi pakka. EU Central India ke sabse paas wala B2 region hai, aur daam sab regions me ek jaisa. Cloudflare R2 chalu karne ke checkout pe "payment method on file" chahiye tha.
- **Chhode vikalp:** Cloudflare R2 card ya PayPal ke saath (folder pe lock aur download hamesha muft, par card judta, aur bill se bachav spend limit pe, jo abhi Beta me); faisla charan 1 ke media ke kaam tak rokna; region US West, US East ya CA East (India se zyada door).
- **Kab dobara khulega:** B2 ka free hissa ya Object Lock ki shart badle, download ya roz ke operations ki seema baar baar paar ho, ya owner khud khole.
- **Kisne, kab:** owner, 2026-11-23. **Nishaan:** Salah maani.
- **Asar (Claude):**
  - Do buckets, aur har bucket ki apni application key, sirf usi bucket tak (SR-071).
  - Lock wala bucket shuru se lock ke saath banta hai: Object Lock ek baar chalu ho to band nahi hota, aur pehle se padi files pe nahi lagta.
  - Object Lock ka alag kharcha nahi, par locked file rok ki muddat tak storage me ginti hai.
  - Bina card ke account pe har din ki pakki seema (owner ke account ka Caps & Alerts, 2026-11-23): storage 10 GB, download 1 GB, Class B (file ka download aur jaanch) aur Class C (list jaise kaam) 2,500 har ek. Card ke bina ye nahi badhti, aur paar hone pe us din wo kaam ruk jaata hai. Har private file ka dekhna ek Class B hai, to media ke monitoring me B2 ke alerts bhi.
  - Region account banate waqt hi tay hota hai aur baad me nahi badalta; badalne ke liye naya account aur saari files dobara. India (owner ka laptop) se TCP connect ka waqt naapa (2026-11-23): IPv4 pe EU Central lagbhag 146 ms, baaki teen regions 265 se 315 ms; IPv6 pe chaaron lagbhag 280 ms. Render Singapore se abhi naapa nahi (andaza: EU Central aur US West lagbhag barabar); pehle deploy ke baad naapna. Jaanch ke tathya [RISKS.md](RISKS.md) §2.9 me.

### D-457. Purana code hatane ki detail

- **Faisla:**
  1. Purane folders ki git ke bahar ki files bhi hatin: build output, `node_modules` aur development ki `.env` files. Do `.env.production` files rahin; unhe owner khud dekh ke hatayega ([OWNER_TASKS.md](OWNER_TASKS.md) OT-7).
  2. Root ki `external.command` file hati (D-455 niyam 4 badla). Uski secret scan wali command ab root ka `npm run secrets:scan` hai; master banane wala command apne module ke saath naye sire se banega.
- **Wajah:** owner ne kaha (2026-11-23): pehle nayi branch, phir production ki env files chhod ke baaki hatao. `external.command` pe Claude ki salah owner ne maani: repo me commands ek hi jagah (root ke scripts) rahein, aur doosri command naye root me chalti nahi.
- **Chhode vikalp:** saari `.env` files chhodna; pehle owner env files hataye, phir Claude poore folders; purane folders abhi rakhna (AC-FOUNDATION-11 ke khilaaf). `external.command` rakhna, ya waisi hi chhodna.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-23. **Nishaan:** Owner (local files); Salah maani (`external.command`).
- **Asar (Claude):**
  - Claude ne `.env` files kholi nahi, sirf hatayin (owner ki haan se). `.env.production` repo ke andar kabhi nahi rehti (D-441), isliye OT-7.
  - `secrets:scan` laptop pe gitleaks maangta hai; CI ka `guard` apna pinned binary chalata hai.

### D-458. Node aur npm ka pin

- **Faisla:** Node aur npm ek major ke andar range pe pin: Node `>=24.22.3 <25` aur npm `>=12.2.3 <13`; neeche ki seema sabse naya security release. Pin ek hi jagah root `package.json` me (`engines`, `devEngines`, `packageManager`); CI wahin se padhta hai, aur Render `engines` se padhta hai.
- **Wajah:** pehle exact pin (Claude ki salah, owner ne maani, 2026-11-23): laptop pe 24.21.0 aur 12.2.0 the, aur unke baad Node 24.22.1 aur 24.22.3 security releases aaye. Owner ne range kaha (2026-12-14): Node 24 se upar aur 25 se neeche, npm 12 se upar aur 13 se neeche, kyunki Vercel sirf major chunta hai (24.x ka sabse naya, us din 24.24.0) aur exact pin pe Master ka pehla deploy `npm ci` pe ruka (`EBADDEVENGINES`). Neeche ki seema purana pin hi (Claude ki salah): security fixes se purana version na chale. Upar ki seema se naya major (jisme badlav tootte hain) apne aap nahi aata ([OPERATIONS.md](OPERATIONS.md) §11 niyam 3).
- **Chhode vikalp:** exact pin (Vercel pe nahi chalta); `24.x` aur `12.x` (neeche ki seema ke bina); `>=24` (upar ki seema ke bina: Render aur CI ka setup-node naya major utha lete); laptop wala 24.21.0 aur 12.2.0 (do security releases ke fixes ke bina).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-23; range owner, 2026-12-14. **Nishaan:** Owner (range); Salah maani (neeche ki seema).
- **Asar (Claude):**
  - `devEngines` me `onFail: error`: alag Node ya npm pe npm ke commands ruk jaate hain. CI ka setup-node `devEngines` se Node leta hai, aur npm usi file se.
  - Range ke andar koi bhi version chalta hai; `npm run setup` bhi range jaanchta hai (same major, neeche ki seema se naya). Workspaces ke `engines.node` me wahi range.
  - `packageManager` range nahi leta (Turborepo use padhta hai), isliye wahan exact `npm@<neeche ki seema>`. CI, Render aur Vercel npm ki range ka sabse naya version install karte hain, range quote me (shell `>` aur `<` ko redirect samajhta).
  - Naya security release aane pe neeche ki seema haath se badhti hai: `engines`, dono `devEngines` aur `packageManager` ek saath (`scripts/foundation` ka test jaanchta hai), aur laptop pe nvm.

### D-459. Helpers, types aur constants kahan rehte hain

- **Faisla:**
  1. Aam helper (file padhna, paths, env, format), jo code aur tests ya kai modules use karein, alag `utils/` folder me (misaal `src/utils/`); sirf tests ke beech saajha aam helper `test/utils/` me ([RULES.md](RULES.md) CR-37).
  2. Module ka apna logic, type aur constant usi module me aur wahin se export; test exported cheez import kar sakta hai, andar ki nahi. Bada module apna hissa apni file me rakhta hai, `utils/` me nahi. Sirf ek file ki cheez usi file me bina export (CR-38).
  3. `types/` aur `constants/` folder sirf kai modules me saajhe types aur constants ke liye; sirf tests ke beech saajha constant `test/constants/` me; zod se bane types apne schema ke saath (CR-39).
- **Wajah:** helpers ka niyam owner ne kaha (2026-11-23). Types aur constants pe owner ne pehle alag folder kahe; phir Claude ki salah owner ne final maani: ek baat ek jagah rahe (coverage ka logic chaar files me bikhar gaya tha), zod se bane types (is project me zyadatar yahi) apne schema se alag na hon, aur files ka dher na bane. Tests phir bhi kisi code file ke andar ke helper pe nahi tikte.
- **Chhode vikalp:** har exported ya saajha type aur constant `types/` aur `constants/` me module ki file me (aazmaya, upar ki wajah se chhoda); sab kuch ek file me aur tests andar ke helpers bhi import karein.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-23. **Nishaan:** Owner (helpers); Salah maani (module ka logic, types aur constants).
- **Asar (Claude):**
  - Owner ne "utils ya helpers" kaha; repo me ek hi naam rahe, isliye `utils/`.
  - Pehchaan: helper kisi doosre project me bina badle chal sakta hai to `utils/`; module ke niyam ya data jaanta hai to module me.
  - Helper saajhe kaam ke liye hai; test ka expected nateeja us helper se nahi nikalta jisse code apna nateeja nikalta hai ([RULES.md](RULES.md) §4.1 siddhaant 1).
  - Abhi: `scripts/foundation` ka `readJson` `src/utils/read-json.ts` me; `RootManifest` `src/root-checks.ts` se export; `COVERAGE_LIMITS`, `CoverageOptions` aur `coverageThresholds` `configs/vitest/coverage.ts` me; tests ka `cleanEnv` `test/utils/env.ts` me; repo ka `ROOT` `src/constants/paths.ts` me (code aur tests dono use karte hain).

### D-460. Backup folder `backups/`

- **Faisla:** backup command (D-013) ki files repo ke root ke `backups/` folder me. D-013 ke chaar pehre isi naam pe: `.gitignore`; CI ka pehra (is folder ki koi file git me ho to laal); Prettier, ESLint aur tests se bahar; aur Claude ke liye `.claude/settings.json` me Read aur Edit ka deny, jaise `.env` ke liye.
- **Wajah:** Claude ki salah, owner ne maani (2026-11-23): seedha naam, turant samajh aata hai, aur commands aur docs me likhna aasaan.
- **Chhode vikalp:** `.backups/` (chhupa, dhoondhna mushkil); `infra/backups/` (`infra/` Turborepo ke cache hash me hai, to har backup se poore repo ka cache toot-ta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-23. **Nishaan:** Salah maani.
- **Asar (Claude):** pehre `01-foundation` ST-5 me bane (`scripts/foundation` ke tests, `AC-FOUNDATION-8`); backup command khud `27-operations` me.

### D-461. Dependency updates: security alert, Docker images aur cooldown

- **Faisla:** [OPERATIONS.md](OPERATIONS.md) §11 niyam 1 ke teen hisse. (1) GitHub ke "Dependabot security updates" band, aur "Dependabot alerts" apni email ke saath chalu. High ya critical alert aate hi fix branch `origin/prerelease` se aur normal PR; live pe asar ho to `hotfix/*`. (2) `infra/compose.yaml` ki images ke updates bhi mahine ke PR se `prerelease` pe aate hain, par sirf patch; minor aur major tab badalte hain jab live (Atlas, Render) badle. (3) Har naya version 7 din purana hone ke baad hi PR me aata hai (cooldown); security alert pe ye rok nahi.
- **Wajah:** Claude ki salah, owner ne maani (2026-11-23). GitHub security PR hamesha default branch `release` pe kholta hai, aur `target-branch` unpe laagu nahi hota, isliye aisa PR git flow (D-024) todta aur CI ka branch flow check use laal karta. CI ko live ke version pe rehna hai (§11 niyam 4). Chori hue maintainer account se chhapa bura version aksar kuch ghanton ya dinon me pakda jaata hai.
- **Chhode vikalp:** security PR `release` pe, hotfix ki tarah (D-024 tootta, update `prerelease` pe jaanche bina live pe jaata); roz ka audit workflow (GitHub schedule sirf default branch se chalata aur 60 din bina halchal ke band kar deta, kaam alert email jaisa hi); images ke saare updates (CI live se aage nikal jaata); images haath se (patches chhoot-te); GitHub ka 3 din ka default cooldown.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-23. **Nishaan:** Salah maani.
- **Asar (Claude):** [.github/dependabot.yml](../.github/dependabot.yml) aur uska pehra `01-foundation` ST-6 me (`scripts/foundation` ke tests, `AC-FOUNDATION-10`); setting owner ka kaam OT-8 ([OWNER_TASKS.md](OWNER_TASKS.md)).

### D-462. Do laptop: primary pe code, secondary pe containers

- **Faisla:** (1) **Do machine.** Primary laptop (Windows 11, disk encrypted) hamesha code, VS Code aur Node chalata hai. Secondary laptop (HP 15-ay503TX, 8 GB RAM, 1 TB HDD; uska unactivated Windows 10 October 2025 se support ke bahar hai, wo hat ke Ubuntu Server 26.04 LTS, bina desktop) roz ke containers chalata hai. Primary pe containers sirf emergency me; Docker Desktop installed rehta hai par sign-in pe start nahi hota. (2) **Live data sirf primary pe.** Live data ka har kaam (backup, restore ka abhyaas, break-glass) sirf primary pe chalta hai. Secondary pe sirf development aur test ka nakli data, isliye uski disk encrypt nahi. (3) **Primary secondary ka Docker, Docker context se chalata hai** (SSH ke upar; context aur ssh host `bq-infra`). Containers ke ports secondary pe `127.0.0.1` pe hi, aur primary ke `127.0.0.1` tak ek SSH tunnel se, jo alag ssh host alias (`bq-infra-tunnel`, LocalForward ke saath) se khulta hai, taaki Docker ke apne ssh connection kabhi port bind na karein. Purane saare niyam waise hi: ports sirf `127.0.0.1` pe, env files me loopback hosts (SR-068), images exact pinned, sirf zaroorat ke profiles. (4) **Development data do machines ke beech:** (a) jab dono laptop on hon to copy command: secondary se mongodump seedha primary ke mongorestore me, sirf development compose project; (b) remote context pe har `infra:down` MongoDB ka dump primary pe repo ke bahar (`%USERPROFILE%\bq-dev-data\`) me rakhta hai, aakhri 3, aur ek command latest ko primary ke containers me restore karti hai. Primary se secondary ki taraf kabhi copy nahi, aur restore ke abhyaas ke containers (apna compose project aur volumes) ko kabhi nahi chhoota. Valkey copy nahi hota; PostgreSQL baad me isi tarah pg_dump se judega. (5) **Compose:** tests aur mutation runs ke containers ka data tmpfs me (secondary pe HDD hai); MongoDB `--wiredTigerCacheSizeGB 0.25` ke saath. (6) **`27-operations` ke backup, restore aur break-glass ke tools remote Docker context pe chalne se mana karte hain.** (7) **Kaunsa laptop:** iski ek hi sachai Docker ka current context hai, taaki `infra:up`, tests aur `dev-data:*` sab ek hi machine dekhein. `npm run infra:use -- secondary` / `primary` use saaf naam se badalta hai (containers ya tunnel chalu ho to rukta hai; purana laptop pahunch me na ho, jaise emergency me, to chetavni ke saath badalta hai), `npm run infra:status` batata hai ki abhi kaunsa laptop, containers aur tunnel, aur `infra:up` shuru me hi laptop ka naam batata hai. Har command pe alag option nahi (tab `infra:up` ek laptop pe aur tests doosre pe chal sakte the).
- **Wajah:** Claude ki salah, owner ne maani (2026-11-23): primary 8 GB RAM pe containers ke saath dheeli hoti hai; secondary khaali padi thi aur uska Windows support ke bahar hai. Live data ek hi encrypted machine pe rehta hai, to secondary kho jaye ya kharab ho to kuch live nahi nikalta.
- **Chhode vikalp:** sab kuch primary pe (RAM kam, laptop dheeli); secondary pe Windows 10 hi (support ke bahar, security patch nahi); secondary pe code bhi (do jagah code aur env files, bhool-chook); Docker ka TCP port bina SSH ke (khula daemon); ports ko network pe kholna (D-326 aur SR-068 todta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-23. **Nishaan:** Salah maani.
- **Asar (Claude):** `01-foundation` ST-8 ([tasks/01-foundation/TASK.md](tasks/01-foundation/TASK.md), `AC-FOUNDATION-12` se `AC-FOUNDATION-15`); [OPERATIONS.md](OPERATIONS.md) §1 niyam 11 se 14; niyam 6 [tasks/27-operations/TASK.md](tasks/27-operations/TASK.md) §4 me; owner ke kaam OT-9 se OT-13 ([OWNER_TASKS.md](OWNER_TASKS.md)). Secondary abhi bani nahi, isliye ye sab uski asli machine pe abhi jaancha nahi gaya.
- **Badla (owner, 2026-11-24, D-463):** secondary ka Windows 10 aur purana data nahi hatega; Ubuntu Server usi HDD ke ek partition pe, dual boot.
- **Badla (owner, 2026-11-25):** (4)(a): `dev-data:copy` secondary ka MongoDB band ho to use khud, bina SSH tunnel ke, uthata, copy karta aur wapas band karta hai; primary ka local MongoDB pehle se chalu hona chahiye. Wajah: `infra:up` ka tunnel primary ke wahi ports (27017, 6379) leta hai jo local containers publish karte hain, to dono ek saath nahi chal sakte (asli Docker pe dekha). Network owner ke phone ka hotspot hai (router nahi), isliye secondary ka IP badal sakta hai: ssh host `bq-infra` ab `bq-infra.local` naam par (avahi), aur router me fixed IP ka kaam (OT-11) isi se pura hua. Local context pe `infra:down` secondary ka tunnel nahi chhoota (sirf batata hai), aur tunnel khula ho par context local ho to secondary par `infra:use` rukta nahi (owner, 2026-11-25).
- **Badla (owner, 2026-11-25, QA audit):** (a) mongo ka `/data/configdb` bhi naam wala volume (`mongo-config`), aur tests ke containers me tmpfs, taaki koi container anonymous volume na chhode (QA-FND-003); purane anaath volumes khud nahi hatte, unka safe tareeka [OPERATIONS.md](OPERATIONS.md) §1 niyam 4 me. (b) `dev-data:copy` copy se pehle primary ka local development MongoDB `%USERPROFILE%\bq-dev-data\before-copy.archive.gz` me rakhta hai, aur copy beech me toote (network gaya) to wahi wapas restore karta hai (QA-Q-5); wapas lana bhi fail ho to file `before-copy.kept.archive.gz` ban ke rehti hai, `npm run dev-data:restore -- --before-copy` use laata hai, aur tab tak agla copy rukta hai. (c) Tunnel ka process sirf tab maara jaata hai jab uske ports jawab dein aur wo abhi bhi `ssh` ho (QA-Q-6). (d) `infra:down` ka snapshot sirf development project (`beautinique`) ke `down` pe; tests ke apne compose projects ka `down` development data ka dump nahi leta aur purane snapshots nahi hatata (QA-Q-11).

### D-463. Secondary laptop ka purana data nahi mitna: usi HDD pe dual boot

- **Faisla:** (1) **Secondary laptop ki disk poori nahi mitegi.** Windows 10 aur owner ka saara purana data rahega. (2) **Ubuntu Server 26.04 LTS usi HDD pe**, koi alag SSD nahi. (3) **Partition 3 pe Ubuntu.** Disk MBR hai aur chaaron primary partition bhare hain, isliye naya partition nahi banta. Partition 3 (302.7 GB, Windows me D:) ka saara data pehle E: aur C: ke `D-drive-copy` folder me copy hota hai, har file ka SHA-256 milake, aur owner E: wali copy khol ke dekhta hai; D: ke Recycle Bin ki deleted files (134 files, ~80 MB) copy nahi hoti, owner ne kaha unki zaroorat nahi (2026-11-24). Phir installer me sirf partition 3 ext4 (`/`) banta hai. Partition 1 (System Reserved), 2 (C:) aur 4 (E:) ko installer nahi chhoota. Windows me Fast Startup band. GRUB disk ke MBR me; Windows GRUB ke menu se khulta hai (Ubuntu me os-prober aam taur pe pehle se band hota hai, isliye install ke baad Claude ssh se use chalu karke Windows ki entry jodta hai).
- **Wajah:** owner (2026-11-24): erase nahi karni, purana data bhi rakhna hai, aur alag SSD nahi lena; owner pehle bhi keh chuke the ki purane data ko kuch nahi hona chahiye. (3) Claude ki salah, owner ne maani: partition 3 pe sabse kam data tha (~4.8 GB), aur us pe koi installed program, pagefile ya user folder nahi tha.
- **Chhode vikalp:** poori disk mitana (owner ne mana kiya); alag SSD, caddy ya USB enclosure me (owner ne mana kiya); Windows pe hi WSL2 aur Docker (Windows 10 support ke bahar, 8 GB RAM me bhaari, D-462 ka ssh wala setup badalta); primary partition ko logical banane wale bahar ke tools (anjaan software, zyada risk); MBR se GPT (Windows ka `mbr2gpt` 3 se zyada primary partition pe nahi chalta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-24. **Nishaan:** (1) aur (2) owner ne khud kaha; (3) salah maani.
- **Asar (Claude):** D-462 (1) badla; [OPERATIONS.md](OPERATIONS.md) §1 niyam 11; owner ka kaam OT-10 ([OWNER_TASKS.md](OWNER_TASKS.md)).

### D-464. Code me sahi data structure aur algorithm (DSA)

- **Faisla:** code me jahan data pe kaam ho (dhoondhna, milana, dedupe, group, sort, queue, path ya range ka milan), wahan sahi data structure aur algorithm lagana hai ([RULES.md](RULES.md) CR-40):
  1. "Hai ya nahi" aur milan `Set` aur `Map` se, ek baar banake; loop ke andar `includes`, `find` ya `indexOf` se nahi.
  2. Do lists ka milan ya group ek pass me `Map` se; loop ke andar loop (O(n²)) sirf jab dono sire chhote aur seema wale hon, aur seema likhi ho.
  3. Sort ek baar aur sirf zaroorat pe; top-k, sabse bada ya chhota chahiye to poora sort nahi; comparator poora.
  4. Queue me loop ke andar `shift()` nahi; path, prefix aur range ke milan ke liye uska sahi tareeka; jo har request pe chalta hai uska lookup boot pe ek baar bane.
  5. Tareeke ka chunav saaf na dikhe to ek line comment (tareeka aur O()); bahar ke input ki seema pehle (SR-007).
  6. Bade input (misaal 10^5) ka test bina time ki shart ke, kernel packages me zaroor.
- **Wajah:** owner ne kaha (2026-11-26): proper DSA lagana hai, aur uska ek rule aur ek faisla likho. Claude ki taraf se wajah: code asli users maan ke likha jaata hai (CLAUDE.md "production-grade"), aur chhupa O(n²) tab dikhta hai jab data badh chuka ho; free tier ka 512 MB aur ek hi process isko aur mehnga banate hain.
- **Chhode vikalp:** pehle sab simple likho aur dhima hone pe naap ke sudharo (chhoda: kernel aur har-request ke raaste me sudhar baad me mehnga aur risky); har jagah sabse tez tareeka (chhoda: chhote bounded data pe ye bekaar jatil code deta hai, isliye O(n²) ki chhoot seema ke saath di).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-26. **Nishaan:** Owner.
- **Asar (Claude):**
  - Naye code me laagu, aur code review me "complexity" ek jaanch.
  - Jo purana code isse nahi milta tha, wo `matchRoute` ([`shared-contracts`](tasks/02-platform/TASK.md) §3.1) tha: har request pe manifest ki saari entries ek-ek karke dekhta tha. 2026-11-26 ko uski jagah `createRouteMatcher` aaya: boot pe ek baar bana path ke hisson ka trie (har method ka); 10^5 routes pe ek request ~46 ms se ~1 µs. Gateway aur `backend-server-kit` isi se chalenge.

### D-465. `02-platform` ke design: contracts, config, logger aur phone

- **Faisla:** (1) **ST-3 (`shared-contracts`):** route ka `id` `<service>.<resource>.<action>` aur step-up sirf permission me (D-185 ki "list ek jagah"); `params`, `query`, `body` fields ke roop me aur package unhe strict banata hai (SR-036); rate limit ki 6 classes fail-closed (sign-in, code, payment-start, review, report, claim; SR-008); permission me `authenticator` aur `stepUp` do alag flags (ARCHITECTURE §11 niyam 1); event ka `actor` `{ type: account | system, id }`; OpenAPI session cookie ka naam `session`. (2) **ST-4 (`backend-config`, `backend-logger`):** service ki har env key `<SERVICE>_` se; khaali value "missing"; `development` aur `test` sirf apni `.env.*` file padhte hain; redaction key ke naam se (`email`, `phone`, `address` bhi); pino-pretty development me (service ki apni dev dependency, logger me optional peer; `pretty: true` sirf `NODE_ENV=development` me, production aur CI me JSON, koi transport nahi); RT-57 ka loopback-hosts hissa abhi nahi; naya dependency `pino` 10.4.0. (3) **Log me redaction:** key rahegi aur value `[redacted]` ho jaayegi, kisi bhi gehrai pe (SR-098 ka "`remove`" wording badla); `AC-PLATFORM-14` ka wording pehle jaisa. (4) **Phone:** sirf Indian mobile (6 se 9 se shuru, 10 ank), `+91XXXXXXXXXX` roop me; landline aur doosre desh ke number mana.
- **Wajah:** Claude ki salah (code likhte waqt tay hui), owner ne maani (2026-11-26). Redaction pe owner ne chat me pehle key hatane ko kaha tha, phir sudhara ("galti se kaha"): key rakho, value chhupao, jaisa pehle tay tha. Aur kaha ki pino-pretty backend logger me use hona chahiye (D-339). Phone pe docs me format tay nahi tha; phone sirf contact ke liye hai, India ka business, ek hi roop se dedupe aur milan aasan.
- **Chhode vikalp:** log se key aur value dono hatao (SR-098 ka `remove`; owner ne pehle yahi kaha tha, phir sudhara; chhoda); pino-pretty sirf laptop pe `... | pino-pretty` pipe se (chhoda: owner chahta hai logger me use ho); landline aur videsh ke number bhi, E.164 jaisa (schema bada aur galat number pakadna mushkil; chhoda).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-26. **Nishaan:** Salah maani.
- **Asar (Claude):** ST-5 (`backend-server-kit`) inhi pe tika hai. [SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md) SR-098 ka "`remove`" wording badla; [ACCEPTANCE.md](ACCEPTANCE.md) `AC-PLATFORM-14` pehle jaisa; `backend-logger` me `pretty` aur `[redacted]` ka code. Phone ka format [tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.2 me pehle se likha hai.

### D-466. `02-platform` ST-5 ke design aur idempotency ka claim

- **Faisla:** (1) **ST-5 (`backend-server-kit`) ke design faisle:** Actor plain JSON (`accountId`, `app`, `authenticator`, `stepUpUntil`, `grants`), aur `authorize` ko `now` alag se (bina I/O, bina apni ghadi); bada scope chhoti permission ko chhoota hai, ulta nahi (`global` ⊇ `national` ⊇ `state` ⊇ `district` ⊇ `subDistrict` ⊇ `hub`; warehouse apne district ke andar; `self` aur `seller` sirf apne aur `global` se); kram 401, token ka app 403, permission 403, scope ke bahar 404, step-up 403 (`STEP_UP_REQUIRED`); contract ke bahar ka error 500; idempotency: public route key nahi maang sakta, shuru hui par khatam na hui request ki key 60 second baad khud khulti hai, store jawab na de to request nahi chalti (503), jawab ke baad store me likhna fail ho to jawab phir bhi jaata hai, record 48 ghante, aur Mongo me `begin` ek atomic upsert (`_id` = caller, route aur key ka SHA-256, unique) aur `expiresAt` pe TTL index; rate limit fixed window (do window ke jod pe seema ka 2x tak) aur memory counter 10,000 key; facade HMAC-SHA256, upar-neeche ek minute, nonce ek baar; JSON body 100 KB; path aur query ka text schema ke hisaab se number, boolean, date aur list; error body me `details` hamesha; `express` 5.3.0. (2) **Idempotency ka claim:** `IdempotencyStore` ke `complete` aur `release` ko bhi request ka claim milta hai, aur store record ko sirf tab badalta ya hatata hai jab wo abhi bhi usi request ka ho, taaki 60 second ki lease se lambi chali request us key pe baad me shuru hui request ka record na mitaye na badle.
- **Wajah:** Claude ki salah (ST-5 ka code likhte waqt tay hui), owner ne maani (2026-11-26). Claim se ek asli race band hota hai, aur `backend-server-kit` abhi npm pe nahi, to port badalne ka kharcha nahi.
- **Chhode vikalp:** lease 120 second (bahut dheemi request ke beech koi nahi ghusta, par crash ke baad retry 2 minute tak 409 paata; chhoda); store jawab na de to bina idempotency chalana (uptime zyada, par wahi order ya payment do baar; chhoda); port waisa hi (lease se lambi request ka race khula; chhoda).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-26. **Nishaan:** Salah maani.
- **Asar (Claude):** claim me fingerprint ke saath lease ka ant (`leaseUntil`) bhi milaya jaata hai, taaki lease ke baad wahi body se aayi nayi request ka record bhi purani request na mitaye; `createMemoryIdempotencyStore` aur `createMongoIdempotencyStore` (ST-6) dono yahi karte hain ([tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.7 aur §3.8). HANDOFF §2 se ST-5 ke khule sire hate.

### D-467. `02-platform` ST-6 (`backend-mongo`) ke design

- **Faisla:** (1) **Transaction:** driver ke `withTransaction` (120 second tak) ki jagah apna loop: kul 10 second ki deadline injected ghadi se, har dobara koshish se pehle 100 ms tak ka random intezaar, aur commit apne 2 second me na ho to turant 503 (commit hua ya nahi pata nahi; dobara aayi request idempotency sambhalti hai). (2) **Database na mile ya query 2 second se lambi:** 503 (`Retry-After` 5), 500 nahi; transaction ke andar error waisa hi rehta hai taaki dobara koshish ho. (3) **Version:** `updateVersioned` me mel na ho to 409 `CONFLICT` (server-kit ka `conflict()`); update khud `version` nahi badal sakta. (4) **List ka cursor:** `[field, value, _id]` canonical Extended JSON me, base64url; query field ka naam `after` (har service me yahi), galat cursor 400 `query.after`; page 1 se 100. (5) **Retention registry:** retention class aur account delete handler ke saath har collection ka `expiry` bhi zaroori (TTL index, job, ya `never` aur wajah; R-040 ka TTL wala hissa). (6) **Leases aur release:** `leases` me naam se ek record (`release`, `release-data`, aur aage dispatcher aur ticker ke), ek waqt me ek hi owner, muddat ke baad doosra le sakta hai; release me doosre instance ki lease pe 60 second intezaar, phir boot ruke; plan me jo index nahi wo apne aap drop; naam wahi aur roop alag ho to release ruke; collection kabhi drop nahi. (7) **Data migration:** 50 ka batch, 100 ops/second, `release-data` lease, kahan tak hua `migrations` me. (8) **Idempotency record:** jawab ki body JSON text me; claim me fingerprint ke saath lease ka ant (`leaseUntil`). (9) **Test containers:** laptop aur CI ke mongod me `--setParameter enableTestCommands=1`; `failCommand` fail point sirf test client ke app name pe; Atlas pe kabhi nahi. (10) **Coverage:** laptop pe Mongo band ho to 90% branch ki seema sirf report, CI me hamesha. (11) **Client:** `maxPoolSize` har service khud deti hai (koi default nahi), server dhoondhne ke 5 second, `undefined` field chhoda jaata hai. (12) **Naya dependency** `mongodb` 7.9.1 (peer aur dev).
- **Wajah:** Claude ki salah (ST-6 ka code likhte waqt tay hui), owner ne maani (2026-11-27). Request 120 second latki nahi rehni chahiye aur deadline fake ghadi se test honi chahiye; deploy pe do instance ek kaam do baar na karein; koi collection bina safai ke na rahe.
- **Chhode vikalp:** driver ka `withTransaction` (kam code, par request 120 second tak latak sakti hai aur deadline fake ghadi se test nahi hoti; chhoda); release kabhi index drop na kare, owner haath se hataye (purane index M0 ki jagah khaate rehte; chhoda); `expiry` optional (koi collection bina safai ke reh sakti; chhoda).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-27. **Nishaan:** Salah maani.
- **Asar (Claude):** code pehle se `prerelease` me (PR #115, [tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.8). ST-7 (`backend-events`) ka outbox, dispatcher aur ticker inhi pe tike hain. HANDOFF §2 se ST-6 ke khule sire hate.

### D-468. `02-platform` ST-7 (`backend-events`) ke design

- **Faisla:** (1) **Outbox ka roop:** ek event ka ek document, har subscriber ki delivery (`status`, `attempts`, `nextAttemptAt`) usi me; envelope JSON text me, har subscriber ko wahi bytes; `eventId` ObjectId ke 24 hex; jis event ka koi subscriber nahi wo turant done; subscriber `<service>` ya `<service>.<naam>`. (2) **Kram:** ek aggregate ke events ek subscriber ko aggregate ke version, phir likhne ke kram se. (3) **Retry:** 1, 5, 15, 30, 60, 90 aur 150 minute ke baad (8 koshish, 5 ghante 51 minute); subscriber band ho to 1 minute baad bina ginti; dead delivery ke peeche ke events tab tak ruke (har ghante jaanch) jab tak wo dobara na chale (`retryDeadDelivery`, ginti 0 se). (4) **Dead letter:** subscriber aakhri koshish pe apne database me likhta hai aur ops alert (gambhirta 2) uthata hai; baad me le liya jaaye to usi transaction me `resolvedAt`; jo event koi handler nahi leta ya contract se nahi milta wo `failed`, aakhri koshish pe dead. (5) **Split mode:** facade jaisa signed call `events.<subscriber>`, `POST /internal/events/<subscriber>`, 15 second; jawab nahi ya 5xx to bina ginti, 4xx ginti me. (6) **Leases aur samay:** dispatcher ki lease 30 second (pass ke beech nayi), ticker ki 2 minute; 100 events aur 50 timers ka batch; ek tick 50 second tak; boot sweep 30 second baad. (7) **Timers:** ek kind aur ref ka ek pending timer (dobara set karne pe khisakta hai); aam kaam timer ke done ke saath ek transaction me; bada kaam (daily) transaction ke bahar, 10 minute ke claim ke saath; fail timer 8 koshish ke baad `failed` aur alert. (8) **Daily job:** har IST din ka ek timer ki chain, din D ka kaam agle din ke `at` ke baad; naya job aakhri poore din se; fail din ke baad ke din rukte hain. (9) **Job id:** `<kind>.<recordId>`, sirf record id nahi, taaki ek queue me do kaam ka ek record id na takraaye; job me sirf record id; 5 koshish, 30 second se dugna intezaar; poora hua job hat jaata hai, fail job 7 din rehta hai; requeue har kind ke 500 tak. (10) **Valkey connections:** queues ka ek saajha connection aur har worker ka ek (saare 12 services aur `heavy` ke saath 14); rate limit counter ka connection alag, jo Valkey band hone pe turant fail ho. (11) **Naye dependencies:** `bullmq` 6.7.8 aur `ioredis` 6.0.0 (peer aur dev; naye 6.7.10 aur 6.1.0 7 din se kam purane the); optional `msgpackr-extract` me install script, jo CI me nahi chalti. (12) **Tests ka fail point lock:** `failCommand` poore mongod ka ek hai, to wo ek test lock (`bq_test_locks` me lease) ke peeche, `backend-mongo` ke tests me bhi.
- **Wajah:** Claude ki salah (ST-7 ka code likhte waqt tay hui), owner ne maani (2026-11-27). Event ka sach database me rahe aur har asar ek baar ho; ek subscriber ki galti doosron ko na roke; free plan ki 20 Valkey connections ki seema; dependencies ka 7 din ka cooldown; aur tests flaky na hon (RT-25).
- **Chhode vikalp:** har delivery ka alag document (dispatcher ki query aur TTL mushkil; chhoda); job id sirf record id (ek queue me do kaam takra sakte; chhoda); dead letter producer ke database me (subscriber ki galti ka byora wahin hai; chhoda); `bullmq` 6.7.10 aur `ioredis` 6.1.0 (7 din se kam purane; chhoda).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-27. **Nishaan:** Salah maani.
- **Asar (Claude):** code branch `feat/platform-events` pe ([tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.9). HANDOFF §2 se ST-7 ke khule sire hate.

### D-469. `02-platform` ST-8 (`backend-crypto`) ke design

- **Faisla:** (1) **Rok ki band copy ka algorithm:** har copy ki nayi ephemeral X25519 key, service ki public key ke saath shared secret, HKDF-SHA256 se AES-256-GCM ki key, aur record (`<service>.<collection>:<recordId>`) associated data; roop `s1.<keyId>.<ephemeral key>.<iv>.<ciphertext>.<tag>`. Roop me version hai, to lambi umar wali FY export ke waqt quantum ke khilaaf hybrid (X25519 + ML-KEM) naye version me jod sakte hain. (2) **Codes ka hash:** OTP aur recovery codes HMAC-SHA256 service ki `blind` keyring se, alag domain (`code`) aur context (`<service>.<purpose>:<ref>`, jaise `identity.otp:<challengeId>`) ke saath, `c1.<keyId>.<mac>`; sirf database ke leak se code nahi milte, naya key nahi. Invite tokens (128 bit ya zyada random) saada SHA-256, taaki hash se record mile. (3) **Naya dependency nahi:** sab `node:crypto` se (Node 24.22.3, OpenSSL 3.5.9). Peer: `zod`, aur sirf `sealed_records` ke liye `mongodb`, `backend-mongo`, `shared-clock` (optional). (4) **Field encryption:** `v1.<keyId>.<iv>.<ciphertext>.<tag>`, base64url, har baar nayi 12 byte random IV; associated data bilkul `<service>.<collection>.<field>:<recordId>`; service aur collection me `.` nahi, field me `.` chal sakta hai (`kyc.pan`) par `:` nahi, record id me dono nahi, taaki do alag jagah ka associated data kabhi ek na ho; sirf string, 64 KB tak. (5) **Keys ka roop:** ek env key me keyring `k2:<32 byte>,k1:<32 byte>` (base64url), pehla current aur baaki sirf kholne ke liye; package zod schema deta hai (`keyringSchema('<KEY>')`, message me key ka naam, value kabhi nahi); key bytes `KeyObject` me, log ya JSON me kabhi nahi. (6) **Re-encrypt:** `rotate()`, `isCurrent()` aur `stalePrefixes` pure functions; roz ka chhota batch (`_id` ke kram se, sirf jab keyring me purani key ho) har service ke apne `dailyJob` me, pehli encrypted field wali service ke saath. (7) **Blind index:** `b1.<keyId>.<mac>`, HMAC-SHA256, field ke context ke saath (ek value do fields me alag index); normal roop caller deta hai; dhoondhne me keyring ki har key ka index (`$in`), taaki key badalte waqt bhi milan ho. (8) **Random:** `randomToken()` aur `randomDigits(n)` (OTP), taaki `Math.random` kahin na lage. (9) **Band copy ki keys:** public key config me `h1:<SPKI DER base64url>`; config me private key (kisi bhi text key me) mile to boot fail; kholna aur key pair banana alag entry `@beautinique/backend-crypto/break-glass` me, to service ke import me kholne ka function hi nahi. (10) **`sealed_records`:** package collection deta hai (class `case`, `eraseAt` pe TTL, record aur account se dhoondhne ke indexes, account delete pe bhi rehta hai) aur `hold()`, jo sirf transaction ke andar likhta hai aur `tech` class ki collection ka record refuse karta hai (D-321); `eraseAt` caller setting se deta hai. (11) **Errors:** kholna fail ho to `CryptoError` (jagah aur key ka id, kabhi value ya key nahi); galat input `RangeError`.
- **Wajah:** Claude ki salah (ST-8 ke code se pehle), owner ne maani (2026-11-27). Server pe sirf band karne ki chaabi (D-399); database ke leak pe bhi codes aur fields band rahein; ek value ek hi jagah khule (SR-063); keys kabhi package ya log me nahi; Node me sab pehle se hai, to naya dependency aur uska review nahi.
- **Chhode vikalp:** band copy ke liye X25519 + ML-KEM-768 hybrid (quantum ke baad bhi band, par key ~1.2 KB aur code zyada; rok ki copy 180 se 365 din me mit jaati hai; chhoda) aur RSA-OAEP-4096 (badi key, dheema, koi faayda nahi; chhoda); codes ke liye naya `code` key (har key ka ek kaam, par ek env key aur; chhoda) aur saada SHA-256 (database leak pe 6 ank ka OTP turant milta; chhoda).
- **Kab dobara khulega:** owner khud khole; lambi umar wali FY export (D-309) ke waqt hybrid ka sawal.
- **Kisne, kab:** owner, 2026-11-27. **Nishaan:** Salah maani.
- **Asar (Claude):** code branch `feat/platform-crypto` pe ([tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.10), [ARCHITECTURE.md](ARCHITECTURE.md) §10.3 niyam 4 aur 7 me algorithm aur codes ka hash. Recovery code ka hash dobara nahi ban sakta (code rakha nahi jaata), to `blind` key keyring me tab tak rahe jab tak us key ke recovery codes hain.

### D-470. RT-13 ka lint: "abhi" sirf injected clock se

- **Faisla:** (1) **Kya mana:** `Date.now` (bulana, reference ya destructure), bina argument ka `new Date()` (`new Date` bhi), aur `Date()` (bina `new` ke, jo abhi ka samay string me deta hai). Argument wala `new Date(x)`, `Date.parse` aur `Date.UTC` theek. (2) **Kahan:** `packages/*/*/src` pe abhi; `backend/*/src` aur `frontend/*/src` ke patterns abhi se config me, taaki wahan code bante hi lint lage. (3) **Bahar:** clock package (`packages/shared/clock`, jo asli ghadi ka `systemClock` deta hai), tests (`test/`, `tests/`, `__tests__/`, aur `*.test.*` aur `*.spec.*` files), aur `scripts/` (repo ke tools). (4) **Alag chhota PR**, ST-8 ke PR ke baad.
- **Wajah:** owner ne scope tay kiya (2026-11-27); `Date()` Claude ki salah, owner ne maani (2026-11-27), kyunki wo bhi abhi ka samay deta hai. Samay wale niyam (reservation, payout, khidkiyan, IST ka din) tabhi seconds me aur pakke jaanch sakte hain jab "abhi" har jagah injected clock se aaye.
- **Chhode vikalp:** lint `scripts/` pe bhi (repo ke tools asli ghadi se chalte hain, jaise snapshot ka naam; chhoda); sirf `Date.now()` aur bina argument ka `new Date()` (`Date()` ka chhed khula rehta; chhoda).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-11-27. **Nishaan:** Owner; `Date()` pe salah maani.
- **Asar (Claude):** `configs/eslint/base.js` me block `beautinique/injected-clock` (`no-restricted-properties` aur `no-restricted-syntax`, message me RULES RT-13), test [shared-configs.test.ts](../scripts/foundation/test/shared-configs.test.ts); branch `feat/lint-clock` pe. [RULES.md](RULES.md) RT-13 aur §4.2 ghadi ka niyam 1, aur [tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.4. Ab tak ke code me sirf clock package asli ghadi padhta hai. `performance.now()` samay ka antar naapta hai, "abhi" nahi, to is lint me nahi.

### D-471. `02-platform` ST-9 (`backend-media`) ke design

- **Faisla:** (1) **Do ports:** `MediaProvider` (public aur review images, Cloudinary jaisa: `signUpload`, `getAsset`, `deliveryUrl` sirf naam wale transformation se, `remove`, `list` hafte ke milaan ke liye, `verifyNotification`) aur `ObjectStorage` (private files, B2 ka S3 jaisa: `presignPut` exact `Content-Type` aur size ke saath, `presignGet` attachment ya inline, `head`, `read` aur `write` server ke EXIF hatane ke liye, `remove`, `list`); buckets ke do naam `private` aur `hold` (Object Lock wala, D-456). (2) **Fakes alag entry** `@beautinique/backend-media/testing` me (`createFakeMediaProvider`, `createFakeObjectStorage`), memory me, injected clock ke saath, taaki service ke `src` ke import me fake hi na ho (RT-11). (3) **Fake ki upload provider jaisi:** signed fields ka HMAC-SHA256; bina signature, doosra folder ya `public_id`, koi jodi ya badli field, `overwrite` (pehli image waisi hi rehti aur wahi lautti hai), galat type (bytes se) aur samay ke baad: sab mana (SR-096, SR-061). Samay provider ke niyam se: signature `timestamp` se 1 ghanta chalta hai, to 10 minute ke liye `timestamp` 50 minute pehle ka. Size ki rok provider pe nahi (uske upload API me aisa param nahi), to fake bhi kisi size ki file leta hai, aur media service upload ke baad `getAsset().bytes` se badi file mana karke hatati hai; port me `maxBytes` nahi. (4) **Type bytes se:** chhota `detectFileType(bytes)` package me: JPEG, PNG, WebP, PDF, MP4 aur MOV (iPhone ka video, `video/quicktime`; video sirf daawe me, D-106); naam aur extension kabhi nahi; SVG aur HTML kabhi nahi. (5) **Seemaayein ek jagah:** image 5 MB, PDF 10 MB, video 30 MB, upload URL 10 minute, private URL 5 minute (SR-061, SR-062), package ke constants me. (6) **Errors:** `MediaError` ke kinds `not_found`, `expired`, `bad_signature`, `rejected_type`, `retention` (hold bucket me samay se pehle delete ya replace), `unavailable` (provider band ya 5xx); message me key, signature ya signed URL kabhi nahi. (7) **Hold bucket fake me:** `retainUntil` se pehle `remove` aur replace pe `retention`. (8) **Naya dependency nahi:** sab `node:crypto` se; peer sirf `shared-clock` (optional, fakes ke types ke liye). (9) **Contract:** har fake ka vyavhaar README me provider ke docs ki link ke saath (RT-14); jo docs me nahi mila (strict transformations ki setting, B2 ke presigned PUT me kaunse headers sign hote hain) wo `06-media` me asli test mode se.
- **Wajah:** Claude ki salah (ST-9 ke code se pehle), owner ne maani (2026-11-27). Services aur unke tests ek hi port pe tikein, provider ki chaabi sirf media service me rahe (SR-071), fake production ke import me kabhi na aaye (RT-11), aur SR-061, SR-062 aur SR-096 ke niyam fake ke contract tests se pakde jaayein (RT-34). Code se pehle provider ke docs padhe (Cloudinary ke upload API, signatures aur notification signatures; B2 ka Object Lock): upload ke size ka param nahi mila aur signature 1 ghanta chalta hai, to (3) owner ne usi din badla, kyunki provider se sakht fake tests ko jhootha green karta (RT-14). iPhone ka camera video MOV me deta hai, to (4) me MOV bhi owner ne usi din joda.
- **Chhode vikalp:** fakes main entry me hi (production import me fake aa sakta; chhoda); Cloudinary aur S3 ke SDK ke types port me (provider se bandha port aur naya dependency; chhoda); fake upload pe hi bada file mana (asli provider aisa nahi karta; chhoda); video sirf MP4 (iPhone ka video atakta; chhoda).
- **Kab dobara khulega:** owner khud khole; `06-media` ke asli adapters aur test mode ke milaan me farak mile.
- **Kisne, kab:** owner, 2026-11-27. **Nishaan:** Salah maani.
- **Asar (Claude):** code branch `feat/platform-media` pe ([tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.11). Browser me MOV ka chalna (jaise HEVC) asli phone se `06-media` me jaanchna hai.

### D-472. `02-platform` ST-10 (mutation testing) ke design

- **Faisla:** (1) **Tool:** `@stryker-mutator/core` aur `@stryker-mutator/vitest-runner` 10.1.1 (2026-10-23 ka, 7 din se purana), exact, root ki devDependencies; TypeScript checker nahi (har mutant pe type check dheema). Review (OPERATIONS §11 niyam 2): Apache-2.0; teen maintainers (Stryker ki core team aur unka release account); apne tree me koi install script nahi (sirf macOS ka optional `fsevents`); repo me 146 naye dev packages; runner Vitest 5 ko khud pehchaanta hai; Node ya pehle ka koi package mutation testing nahi karta. (2) **Packages:** abhi ke 8 kernel packages (jinki vitest config `kernel` hai): `shared-money`, `shared-contracts`, `backend-config`, `backend-logger`, `backend-server-kit`, `backend-mongo`, `backend-events`, `backend-crypto`; poora `src` (sirf re-export aur sirf types wali files nahi). List ek jagah, aur ek test jo use vitest configs ke `kernel` se milaaye. `shared-clock`, `shared-validators` aur `backend-media` nahi. (3) **Copy:** repo ke bahar (`%LOCALAPPDATA%\bq-mutation\<package>`), asli files kabhi nahi badalti, `node_modules` link. (4) **Alag containers:** compose project `beautinique-mutation`, `BQ_DATA_IN_MEMORY=true` (MongoDB RAM me), ports 27018 aur 6380; development ke containers aur data kabhi nahi. (5) **Commands:** naya workspace `scripts/mutation`: `npm run mutation -- <package>`, `npm run mutation -- --all` (ek ke baad ek), `npm run mutation:changed` (`git diff -U0 origin/prerelease...HEAD` se `file:line` ranges, sirf kernel packages ka `src`). Report `reports/mutation/` me, git me nahi. (6) **Bacha mutant (RT-22):** code me mutant ke paas Stryker ka comment `// Stryker disable next-line <Mutator>: <wajah>`; bina wajah ka comment ek check fail kare. (7) **CI ka gate (D-372):** naya job `mutation` PR pe, apne containers ke saath; kisi kernel package ka `src` na badle to turant green; badli lines pe `break` 100 (ek bhi bacha ya bina test ka mutant job laal karta hai); `check` job ise bhi maange. (8) **Raftaar:** coverage `perTest` (har mutant pe sirf uske tests); sirf unit tests wale packages me concurrency 7 (laptop ke 8 cores), int tests wale me 2; timeout 10 second; har run taaza, incremental nahi (owner ne usi din badla: incremental run module load pe chalne wale code ke mutants ka purana natija rakh leta hai, naye tests ke baad bhi). (9) **Trial:** pehle run se pehle ek chhote package (`shared-money`) pe: copy ka raasta, Vitest 5, report. (10) **Audit:** Stryker ke saath `npm audit` me 5 moderate aaye. `qs`: `typed-rest-client` 2.3.1 exact 6.15.1 maangta hai, aur wo sirf Stryker ke dashboard reporter me lagta hai, jo hum nahi chalate; override `typed-rest-client > qs` repo ke 6.17.1 pe. `minimatch` 10.2.6 (Stryker `~10.2.4` maangta hai, fix sirf 11 me): kharabi bahar ke glob input pe hai, aur Stryker ko globs sirf hamare config se milte hain, to maana; ek kadi ke 3 moderate bachte hain, aur CI ka audit sirf `high` pe rukta hai. (11) **Bache mutants:** pehle poore run ke saare bache mutants ka ilaaj (naya test ya wajah) isi ST-10 ke PR me, alag PRs me nahi. (12) **ST-10 tak mutation ke containers primary pe:** int tests wale packages (`backend-mongo`, `backend-events`, `backend-crypto`) ke runs secondary ke Mongo se hotspot ke tunnel pe ghanton ke the, to ST-10 ke kaam tak mutation ke alag containers primary ke Docker Desktop pe (localhost); development ke containers secondary pe hi; ST-10 ke baad Docker ka context wapas secondary. (13) **Poora run CI me (owner, 2026-12-04):** kernel packages ka poora mutation run CI me, hafte me ek baar raat me (subah tak poora), aur haath se bhi (`workflow_dispatch`), owner jab chahe, jaise release se pehle; workflow file repo me permanent; PR ka gate pehle jaisa sirf badli lines. Package badhne pe run lamba ho to seema zaroorat ke hisaab se badhegi. (14) **Timeouts ka record aur plan (owner, 2026-12-04):** poore run ke timeouts ka record rakha jaye, aur Monday ko Claude unhe dekh ke fix ka plan banaye; skill `/mutation-timeouts` owner khud chalata hai, Claude Monday ko Beautinique ke kaam pe yaad dilata hai, plan docs ki file [MUTATION_TIMEOUTS.md](MUTATION_TIMEOUTS.md) me, aur ye kaam isi PR #144 me. (15) **Packages saath-saath (owner, 2026-12-07):** poora run har kernel package ki apni job me, saath-saath, ek ke baad ek nahi: run utna lamba jitna sabse dheema package, aur GitHub runner ki 360 minute ki seema har package ki alag. (16) **Haath ka run `prerelease` pe (owner, 2026-12-07):** poore run ka haath ka run (jaise release PR se pehle) branch `prerelease` pe; hotfix ho to uski apni branch pe, phir back-merge; `release` pe nahi. (17) **Timeouts ka 60 second ka rerun (2026-12-07):** khule timeouts ko unki jagah pe 60 second ki seema aur ek waqt me ek mutant se dobara chalane ka tareeka `scripts/mutation` me: `npm run mutation -- --timeouts <reports>`. (18) **Poore run me sab saaf (owner, 2026-12-08):** run 47984155143 ke 176 Timeout me jo fix ho sake wo sab, ek bhi nahi chhodna; 79 Ignored me jitne fix ho sakein; 459 RuntimeError ke liye jo karna pade, aur result 100%; aur ye issues aage ke mutation runs me wapas na aayen ("kuch bhi galat nahi, sab kuch ekdum perfect").
- **Wajah:** (1) se (10) aur (12) Claude ki salah, owner ne maani (2026-11-29; (8) ka incremental pehle maana, phir pehle run me static mutants ka dosh dikhne pe hatana bhi); (11) owner ne khud chuna (2026-11-29; Claude ki salah package-wise alag PRs thi). (13) owner ne khud kaha (2026-12-04): poora run (`npm run mutation -- --all`) ab tak sirf laptop pe hota tha (aakhri 2026-11-30, PR #121: 8 packages, 0 bache, 448 timeouts), aur uska andaza 2.5 se 4 ghante hai; release PR #140 me base `release` pe purana code tha, to PR ka `mutation` job poora run ban gaya aur 60 minute pe cancel hua (`backend-server-kit` 1,046 me se 716 pe). Owner chahta hai ki poora run CI me ek button se chale, jab wo chahe, aur PRs uske liye na ruken; phir owner ne kaha ki file permanent rahe aur run hafte me ek baar raat me apne aap chale, kyunki aage kernel packages aur mutations badhenge. (14) owner ne khud kaha (2026-12-04): timeout wala mutant pakda gina jaata hai aur run laal nahi karta, par dheeme test ke peeche bacha mutant chhup sakta hai, to har hafte ke timeouts dekhe aur theek kiye jaayein. Teen jawab owner ke: skill khud chalana (laptop ka scheduled task aur cloud task nahi), plan docs ki file me (GitHub issue ya sirf chat nahi), aur isi PR me. Kamzor test wahan pakde jaayein jahan galti mehngi hai (RT-21), mutation ka run development ke containers, data aur dev server ko na chhoe (OPERATIONS §1 niyam 5), aur bacha mutant bina wajah ke na rahe (RT-22, RG-4). (15) owner ne kaha (2026-12-07) ki mutations saath-saath chalana sahi ho to wahi karo; Claude ki jaanch: sahi. Public repo me GitHub ke hosted runners muft hain aur ek saath 20 jobs tak chalte hain (abhi 8 packages); har job ka apna runner aur apne containers, to packages ek doosre ke containers, ports ya CPU nahi baant-te; har job ka setup (`npm ci` aur build) lagbhag ek minute. Hotfix branch ke run (2026-12-05, sahi code) me ek ke baad ek 2 ghante 40 minute lage, sabse dheema `backend-events` 66 minute; saath-saath run lagbhag 70 minute ka, aur packages badhne pe bhi 360 minute ki deewar poore run pe nahi aati. Ek package fail ho to baaki chalte rehte hain. (16) Claude ki salah, owner ne maani (2026-12-07): `release` ka code `prerelease` (ya hotfix) se hi aata hai, aur wahan pehle hi jaancha ja chuka hota hai; release PR se pehle `prerelease` ka run wahi code jaanchta hai jo release me jaayega, aur hotfix ka asar uski branch ke run me dikhta hai (jaise 47566950746). Pehle OPERATIONS §2 niyam 13 me haath ke run ke liye branch `release` likha tha. (17) pehle `/mutation-timeouts` (run 47754329787) ke plan ka pehla kadam, jo owner ne chuna (2026-12-07): 38 khule timeouts (9 static, 25 dheeme test, 4 equivalent ka shak) sabka pehla kadam yahi tha, aur 2026-11-30 ko ye haath se hua tha (LESSONS §6). (18) owner ke apne shabd (2026-12-08), run 47984155143 ki report ke baad (5705 Killed, 1 Survived, 176 Timeout, 79 Ignored, 459 RuntimeError): Timeout aur Ignored score me pakde ya chhode gine jaate hain par bacha mutant chhupa sakte hain (jaise `money.ts:16` timeout ke peeche), aur RuntimeError wale mutant ki jaanch hi nahi hoti.
- **Chhode vikalp:** Stryker ka TypeScript checker (dheema; chhoda); minimatch ko 11 pe override (Stryker ki file matching toot sakti; chhoda); bache mutants package-wise alag PRs me (owner ne chhoda); har package ki apni Stryker config file (ek jagah ke options behtar; chhoda); incremental rakh ke jaanch `--force` se (bhoolne pe jhootha green; chhoda); int tests wale runs secondary pe hi (ghanton ke; chhoda); poora run PR ke `mutation` job me (PR ghanton rukta, aur job 60 minute pe kat jaata; chhoda); ek baar chala ke workflow file hatana (har baar `release` tak PR; chhoda); (15) ek hi job me Stryker ki concurrency badhana (runner ke 4 CPU hi, aur int tests wale packages ek MongoDB pe 2 se upar time out hote hain; chhoda); packages ko haath ke runs me `packages` input se baantna (yaad rakhna padta, aur schedule ka run phir bhi ek job; chhoda).
- **Kab dobara khulega:** owner khud khole; Stryker ka naya version minimatch 11 le, ya CI ke minutes ki seema dikhe.
- **Kisne, kab:** owner, 2026-11-29; (13) owner, 2026-12-04; (15), (16) aur (17) owner, 2026-12-07; (18) owner, 2026-12-08. **Nishaan:** (1) se (10), (12), (16) aur (17) Salah maani; (11), (13), (14), (15) aur (18) Owner.
- **Asar (Claude):** code branch `feat/platform-mutation` pe ([tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.13). Stryker ka apna sandbox sirf us folder ki copy banata hai jahan se wo chalta hai; package ki `vitest.config.ts` `../../../configs/` se import karti hai, to script repo ki git wali files ki poori copy banati hai aur Stryker usi copy me package ke folder se (`inPlace`, copy hi sandbox) chalta hai, jaise `npm test -w`. Trial me Vitest ka `related` mode Windows pe mutated files se test files nahi jod paaya, to `related: false` (phir bhi `perTest` har mutant pe sirf uske tests chalata hai). (13) ka code branch `feat/ci-mutation-full` pe ([OPERATIONS.md](OPERATIONS.md) §2 niyam 13): nayi workflow `.github/workflows/mutation-full.yml`, `schedule` aur `workflow_dispatch`, `ci.yml` waisi hi. Code ke chhote faisle: (s) hafte ka run (Claude ki salah, owner ne maani, 2026-12-04) ravivar 02:00 IST (cron `30 20 * * 6`, UTC shanivar 20:30), aur wo `prerelease` ka code jaanchta hai (agli release me jaane wala), halaanki GitHub schedule `release` se hi chalata hai; schedule ka fail run GitHub us insaan ko email karta hai jisne cron line aakhri baar badli; (a) optional input `packages`: khaali to `npm run mutation -- --all`, warna wahi packages (naam spaces ya commas se; flag pe exit 2, taaki ye kabhi badli lines ka gate na bane), taaki run 6 ghante se upar jaye to haath se baant sakein; (b) setup `ci.yml` ke `mutation` job jaisa (wahi pinned actions, Node `package.json` se, pinned npm, npm cache, `npm ci --ignore-scripts`, `.env.test`, build), containers CLI khud chalata hai; (c) job ki seema 300 minute (GitHub runner pe ek job ki aakhri seema 360, to seema 360 tak hi badh sakti hai; us se aage run ko jobs me baantna, `packages` se ya har package ki apni job), aur run ka step 280 pe rukta hai, taaki reports ka step seema ke andar chale; (d) haq sirf `contents: read`, concurrency ka apna group `mutation-full`, `cancel-in-progress: false`; (e) har poore hue package ki report (`reports/mutation/<package>/`) artifact `mutation-reports-<attempt>` me, `if: always()`, 14 din; (f) input `run` me sirf `env` se: workflows ke pehre me naya niyam, kisi bhi `run` me `inputs`, `github.event` ya `github.head_ref` ka `${{ }}` seedha nahi ([OPERATIONS.md](OPERATIONS.md) §2 niyam 7). Schedule aur button dono tabhi chalenge jab file default branch `release` pe pahunche (D-024), to pehla asli run agli release PR ke baad; tab tak jaanch sirf tests aur pehre se. (14) ka code (Claude ki salah): (g) `scripts/mutation/src/timeouts.ts` aur `bin/timeouts.ts` har kernel package ki `mutation.json` se `Timeout` wale mutants (package, file, line, column, mutator, replacement, `static`, kitne tests pahunchte) nikaalte hain; workflow ka step `Timeouts` (`if: always()`, artifact se pehle) `reports/mutation/timeouts.json` aur run ke Summary page pe package-wise ginti aur har timeout ki jagah (500 tak) likhta hai; replacement page pe nahi (usme `|` ya backtick ho sakta hai), sirf JSON me; (h) pichhle hafte se milaan workflow me nahi (us ke liye artifact padhne ka haq chahiye hota), skill docs ke record se karti hai; (i) skill `.claude/skills/mutation-timeouts` koi code nahi badalti aur commit nahi karti; timeout ki teen kism (loop, static, dheema test) [MUTATION_TIMEOUTS.md](MUTATION_TIMEOUTS.md) §1 me; (j) yaad ka niyam CLAUDE.md me, kyunki owner do Claude accounts se kaam karta hai aur memory ek hi account ki hoti hai. (15) ka code branch `fix/mutation-full-parallel` pe (Claude): (k) teen jobs. `plan` (`scripts/mutation/src/plan.ts` aur `bin/plan.ts`): input `packages` se kernel packages ke short naamon ki JSON list (khaali to saare; flag ya anjaan naam pe exit 2 aur run ke page pe error), aur jaanchne wale commit ka `sha`. `mutation`: matrix, har package ki job, `fail-fast: false`, `npm run mutation -- "$PACKAGE"`; job 300 aur step 280 minute ab har package ke. `reports` (`!cancelled()` aur `plan` safal ho to): har package ka artifact `mutation-report-<package>` utaar ke step `Timeouts`, aur sab ek artifact `mutation-reports-<attempt>` me, 14 din. (a) ka bash ab `plan.ts` me, aur (c) ka jobs me baantna yahi hai. (l) Saari jobs `plan` ka `sha` checkout karti hain, taaki run ke beech branch aage badhe to bhi sab ek hi commit jaanchein. (m) **Back-merge ka pehra:** `prerelease` ke run me `plan` pehle `git diff --name-only HEAD...origin/release` dekhta hai (poora itihaas, `fetch-depth: 0`); `release` ki koi badli file `prerelease` me na ho (hotfix bina back-merge) to run wahin exit 2, files ke naam ke saath. Teen dot sirf `release` ki taraf ka badlav dikhate hain, to release PR ka merge commit (jo `prerelease` hi laata hai) pehre ko nahi chhedta; sirf hotfix ya `release` pe suljha conflict. Wajah: 2026-12-06 ka schedule run (47595103161) `prerelease` (`ff1df2c`) pe chala, jisme hotfix PR #150 (sirf `release` me merge) nahi tha, to wahi bache mutants (`backend-mongo` me 24) aur 1112k ka summary 4 ghante baad dobara ([LESSONS.md](LESSONS.md) §6). (n) Skill `/mutation-timeouts` pehle `mutation-reports-*` laati hai; wo na ho (`reports` job na chala) to har package ka `mutation-report-*`. (17) ka code branch `feat/mutation-timeouts-rerun` pe (Claude): (o) `--timeouts <reports>` poore run ka utra folder padhta hai (`<reports>/<package>/mutation.json`); uske baad ke naam (package, file ya `file:line`) sirf unhi timeouts ko chunte hain, aur jo naam kisi timeout pe na ho us pe exit 2. (p) Har timeout ki jagah report ke start aur end se Stryker ka `mutate` range (`file:line:column-line:column`). Stryker range ke andar ke saare mutants leta hai, to ek `{}` mutant ke saath block ke andar ke sab bhi chalte, har ek 60 second tak; isliye Stryker ka Ignore plugin `scripts/mutation/src/places-ignorer.ts` (`beautinique-places`) sirf wo nodes rakhta hai jo kisi jagah ko poora gher-te hain, baaki report me `Ignored` (wajah "Not a place of this rerun of timeouts."); jagahein env `BQ_MUTATION_PLACES` se, plugin copy ke andar se load. Plugin ka test Stryker ke asli instrumenter pe, isliye `@stryker-mutator/instrumenter` 10.1.1 (pehle se Stryker ke tree me) root ki devDependency. (q) `timeoutMS` 60,000 aur concurrency 1, unit aur int dono packages me (koi test doosre ke pakde lock ka intezaar na kare); int packages ke apne containers pehle jaise. (r) Har timeout ka natija: `Killed`, `Survived`, `Timeout` dobara (Loop) ya `NotFound` (run ke baad code badla); usi jagah ke doosre mutators ka bacha hona bhi dikhta hai. Exit 0 sab pakde, 1 koi bacha, 2 koi `NotFound` ya run fail. Report `reports/mutation-rerun/<package>/` me; poore run wali `reports/mutation/` nahi chhooti. (t) Pehle 36 khule ke ek saath wale rerun me Vitest ka worker do baar `transaction` test ke beech gira; tests ka fail point lock (60 second ka lease) pada raha, aur uske baad ke static mutants us ka intezaar karte 60 second paar kar gaye: akele chalane pe 11 me 5 Killed nikle. Isliye (owner ne haan kahi, 2026-12-07) har jagah ka apna Stryker run, int packages me har jagah ke naye containers, aur report har jagah ke folder `reports/mutation-rerun/<package>/<jagah>/` me; summary me har jagah ki ginti aur kul. Ek hi jagah ke kai mutators ek run me (Stryker ka range mutator nahi chunta). Isi se plugin ki ek kami bhi gayi: ek run me ek hi file instrument hoti hai, to doosri file ki jagah kisi node ko nahi rakhti. Ek process me jagahen ek ke baad ek chalti hain aur Node plugin ko uske path se ek hi baar load karta hai, to plugin apni jagahen env badalte hi dobara padhta hai (pehli baar sirf ek baar padhta tha, to doosri jagah se har jagah ka apna mutant `Ignored` aaya). (u) Tests ka fail point lock `backend-mongo` aur `backend-events` ke test helpers me apna, seedhe driver calls se, `src/lease.ts` ke `acquireLease` se nahi: `lease.ts` ke mutant (jaise `$set: {}`) lock hi tod dete the, to test fail hone ki jagah 120 second intezaar karta. Record lease jaisa hi (`bq_test_locks.leases`, `_id`, `owner`, `until`), taaki purane checkout ke tests ke saath bhi ek hi lock rahe. (v) `money.test.ts` me `toThrow(RangeError)` bhi: Vitest ka `toThrow(text)` `throw undefined` pe bhi pass hota hai, to `notAmount` ka `() => undefined` mutant bacha tha, timeout ke peeche chhupa. (w) `repository.int.test.ts` ke SR-036 ke page loop me jaanch ki 200 se zyada id na aayein (owner ne haan kahi, 2026-12-07): `repository.ts:196` ka mutant (`$or` cursor `{}`) wahi page dobara deta tha aur loop ant-heen tha, to wo Timeout hi ginta; ab Killed. (x) Owner ne kaha ki jo theek ho sake wo theek karo (2026-12-07): `backend-events` ke ticker me jo timer is tick me chal chuka, wo isi tick me phir due mile (handler ne use phir due kiya, ya ghadi ruki hai) to agle tick pe chhoda jaata hai, `skipped` me ginta hai aur ek `warn` log; to tick hamesha khatam hota hai, aur live me koi handler apna timer turant phir due kare to tick 50 s tak DB pe chakkar nahi kaatta. Isse `ticker.ts` ke `markDone` aur `failed` ke 3 mutants (timer due hi rehta) Killed. Naye test ki ghadi har padhne pe 1 s aage, taaki pehre ka mutant bhi 50 s ke budget pe ruk ke fail ho; `outside` handler ke test ke write pe `maxTimeMS` 2 s, taaki transaction ke andar chalne wala mutant lock pe na ruke. `decode.ts:79-81` ke 2 mutants sirf dheemapan (nateeja wahi, kaam n²): unhe sirf samay pakadta hai, test me fix nahi. (y) (18) ka kaam branch `fix/mutation-ignored-and-load-errors` pe (`origin/prerelease` `eb8ec67` se). **Ignored:** kernel packages ke `src` me ek bhi `Stryker disable` nahi; har mutant test se mara, ya code aisa likha ki mutant ya to bane hi nahi ya test use dekhe (LESSONS §6, 2026-12-08). `scripts/mutation` ka check (`disables.ts`) koi bhi disable comment paaye to `npm run mutation` rokta hai (pehle sirf bina wajah wala); aur `npm run mutation:changed` me Timeout, Ignored ya invalid mutant bhi run ko fail karta hai, sirf bacha nahi. **RuntimeError:** Stryker ka "error outside a test run" tab, jab mutant pe koi test fail nahi hota par test file ke load ya `beforeAll` me error hota hai. Ab har kernel package ka `test/modules-load.test.ts` `src` aur `test/utils` ka har module `it` ke andar load karta hai (`scripts/mutation` ka test iski jaanch karta hai); test ki cheezein file ke load pe nahi, test ya `beforeEach` me; int tests ke `beforeAll` ki jagah `setUpOnce` (`test/utils/hooks.ts`: ek baar chalta hai, error ho to har test fail); aur naya pehra `outside-tests.ts` (`kernel.test.ts` ka test) har test file me `describe`, `beforeAll` aur `afterAll` ke andar `src` tak pahunchne wali call pakadta hai. **Timeout:** har loop, retry aur intezaar ki seema ([MUTATION_TIMEOUTS.md](MUTATION_TIMEOUTS.md) §1 kadam 3): ticker ka `TICK_READS` (ek tick me 100 padhai, phir `warn` ke saath baaki agle tick pe), `withTransaction` ka retry aur commit aur migration ke batches agli call, `idempotency` aur release ke lease ka poll ginti ke loop, `decode` ka do-pass loop do `if`, `mask-emails` ki khoj `matchAll` aur sticky regex se, `query-plan`, `canonical` aur `audit` ki keys `Reflect.get` se (text pe TypeError, to ant-heen recursion nahi); tests me har intezaar 5 s (`within`, `createWaits`, `fetchWithin`), retry ki ginti pe fail, release ke test me har intezaar 20 ms tak aur 51wa fail, aur bade input ke loop me CPU ka budget (`cpuBudget`, 3 s CPU; deewar ki ghadi ki 30 s seema sirf machine ke load ke liye). Vitest ki seema Stryker ki (`timeoutMS` 10 s) se chhoti, taaki async hang Killed ho. Bahar dikhne wale do badlav: list ka galat cursor ab 400 me schema ke apne messages deta hai (pehle hamesha ek message; messages ab dikhte hain, to unke mutants test se marte hain), aur ek tick zyada se zyada 100 padhai (5000 timers) chalata hai, baaki agle tick pe. Review me mila ek regression bhi theek: `clientIpOf` NaN ya adhoore `proxyHops` pe header ka koi entry nahi maanta, pehle ki tarah socket ka IP leta hai (branch ke pehle roop me caller ka likha entry le leta tha), aur ab Infinity pe bhi (pehle sabse baayan entry), test ke saath. `backend-events` ka 1 bacha (`ticker.ts:206`: `outside` timer ka claim na mile to `'skipped'`, mutant `""`) test se Killed. Local run (2026-12-08, poora `src`): `backend-logger` 378, `backend-config` 340 aur `shared-contracts` 1191 Killed, teeno me 0 bache, 0 Ignored, 0 RuntimeError; Timeout sirf ek, contracts ka static `services/audit.ts:55` (us pe poora suite chalta hai, aur laptop pe saath chal rahe doosre tests ke load se 13 s paar), jo 60 s ke rerun me Killed. `backend-server-kit` sirf unit tests se (Valkey wale int tests skip, scratch ka runner, repo me koi badlav nahi): 1089 me 1066 Killed, 0 bache; 23 static mutant laptop pe 7 runs ek saath hone se Timeout, 60 s ke rerun me 22 Killed, aur ek (`rate-limit.ts:32` ki Lua script) sirf Valkey wala int test pakadta hai, jise CI ke run 47984155143 me Killed gina; run 47984155143 ke server-kit ke saare 21 timeouts ab Killed. `backend-mongo`, `backend-events` aur `backend-crypto` ke int tests ke containers is laptop pe nahi chale (doosra laptop band), to unki poori jaanch branch pe `mutation-full.yml` ke haath ke run se.

### D-473. Frontend ka UI: premium, poori tarah animated aur optimized

- **Faisla:**
  1. **Lakshya:** saare apps ke UI ekdum premium, poori tarah animated aur optimized; aage ka har frontend kaam isi tarah.
  2. **Libraries:** styling Tailwind CSS (D-001 waisa) aur animation `motion` (pehle naam Framer Motion). Components ki neev react-aria-components hi (D-001, DS-6.1); banane ka tareeka shadcn jaisa: component ka code hamare `frontend-components` aur `frontend-commerce` me, Tailwind ke variants, aur khulna aur band hona `motion` se.
  3. **Motion ka darja app parivaar ke hisaab se (Q-395):** Customer app me sabse zyada: page aur list ka aana (halka fade aur upar sarakna, ek ke baad ek), ProductCard ki image se product page tak wahi image (shared element), ungli se kheench ke band hone wali neeche ki sheet, wishlist ke dil aur cart ki ginti ki chhoti animation, aur Home pe scroll pe ek baar ka halka reveal. Seller aur Creator me beech ka. Staff apps, Logistics Ops aur Delivery me tez aur kam (120 se 200 ms): sirf kaam ka feedback (dialog, sheet, toast, row ka aana). Parallax aur apne aap chalne wala carousel nahi; reduced motion (DS-4.12) waisa.
  4. **Sabse chhoti screen (Q-396):** design aur polish 350 px se; 320 px pe sirf reflow: koi horizontal scroll nahi aur koi jaankari ya kaam nahi chhootta (WCAG 2.2 AA, DS-1.7 waisa), bhale sajawat kam ho.
  5. **Badi screen, 1920 px tak (Q-397):** naya breakpoint `3xl` 1920. Customer app ka content max 1440 px, hero, banners aur sections ke background poori chaudai, aur 1536 px se product grid 5 columns. Staff aur partner apps sidebar ke saath poori chaudai 1920 tak. Padhne wale pages 720 px aur Delivery phone jitni chaudai (waise). 1920 se upar sab beech me.
  6. **Test viewports:** 320 (sirf reflow), 360, 390, 768, 1024, 1280, 1440 aur 1920.
- **Wajah:** (1) aur (2) ki libraries owner ne khud kahin. Components ki neev owner ne Claude pe chhodi ("react-aria-components, ya jo theek lage"); Claude ne react-aria-components rakha: touch, keyboard aur screen reader ka vyavhaar zyada pakka, khulne aur band hone ki halat khud deta hai jo `motion` se judti hai, aur shadcn ki neev (Radix) saath lene se do primitives libraries ka bundle hota. (3) se (6) Claude ki salah, owner ne maani: premium ka matlab har jagah smooth aur sahi samay pe, staff ke tez kaam me lambi animation dheemapan lagti hai; parallax se kuch logon ko chakkar aata hai; 320 ki reflow jaanch WCAG AA bachati hai; staff ki tables ko chaudai ka fayda aur Customer me 1440 pe lines padhne layak.
- **Chhode vikalp:** har app me Customer jaisa motion; parallax aur apne aap chalne wala carousel; 350 sakht seema (320 ki jaanch hata ke); 320 se hi poori sajawat; sab apps max 1280 px; sab apps poori chaudai (Customer bhi); shadcn/ui (Radix) ki neev.
- **Kab dobara khulega:** owner khud khole; ya `motion` ka bundle DS-10.9 ka budget tode.
- **Kisne, kab:** owner, 2026-12-01. **Nishaan:** (1) aur (2) ki libraries Owner; components ki neev owner ne Claude pe chhodi; (3) se (6) Salah maani.
- **Badla (owner, 2026-12-10, D-496):** niyam 3 me Customer app ke Home ka carousel apne aap aage badhta hai (pause ka button; hover, focus ya touch pe rukna, WCAG 2.2.2); baaki jagah apne aap chalne wala carousel ab bhi nahi.
- **Asar (Claude):** [DESIGN.md](DESIGN.md) DS-4.11, DS-5.1, DS-5.2, DS-5.4, DS-6.1 aur DS-7.4; [RULES.md](RULES.md) RT-28 aur §4 ki screens ki jaanch; [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §1, §3.1, §3.3 aur §3.13; CLAUDE.md me ek line. Optimized rehne ka tareeka: `motion` ka `LazyMotion` aur `m` (`motion` ke docs ke hisaab se pehli load pe lagbhag 5 KB, aur animation ke features alag chunk me lagbhag 15 KB; pehli baar judne pe khud naapna), sirf `transform` aur `opacity` animate, layout ka badlav `motion` ke `layout` se, hover, focus aur press CSS transition se (bina JS), aur daam aur stock ke ank kabhi ginti wali animation se nahi (DS-1.4). Motion ke presets `frontend-styles` ke tokens se (ek hi values CSS aur `motion` dono me). `motion` ka exact version aur review (OPERATIONS §11 niyam 2) jab pehli baar dependency judegi. Bundle aur page ke targets (DS-10.9, DS-10.10) waise.

### D-474. `03-frontend-kit` ST-1 (`frontend-styles`) ka design

- **Faisla:**
  1. **ST-1 ka roop** ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.1 ke 12 points): saare tokens ek TypeScript source se, jisse build CSS banata hai, contrast ka test chalta hai aur `motion` ke presets nikalte hain; Tailwind 4 ke default rang, shadows, sizes aur breakpoints hatte hain aur sirf semantic utilities; teen themes `<html>` ke `data-theme` aur `data-contrast` ya system se, print hamesha light; har jodi ka contrast test (text 4.5, UI 3, high contrast me text 7); frontend ke code me apne rang aur z-index ka lint; breakpoints `base` se `3xl` aur containers `sheet`, `dialog`, `reading`, `page` 1440 aur `max` 1920; motion ke teen presets `customer`, `partner` aur `staff` (saade objects, package `motion` pe tika nahi) aur `reduced`; runtime dependency koi nahi; chhota playground.
  2. **Bade sizes sirf Customer app me:** display text `5xl` 48, `6xl` 60 aur `7xl` 72 px (sirf `font-display`, phone pe chhote) aur sections ki jagah badi screen pe 80, 96 aur 128 px tak; staff aur partner apps me nahi.
  3. **Fonts:** github.com/google/fonts ki official variable TTF (Plus Jakarta Sans aur Fraunces) aur dono ke OFL.txt repo me (`packages/frontend/styles/fonts/source/`, npm publish me nahi); har build pe `subset-font` se latin aur ₹ ka woff2, license ki metadata ke saath.
  4. **Aur rang ke tokens, isi ST-1 me** (owner, 2026-12-01): har bhare rang (`brand`, `secondary`, `accent`, chaaron status aur `neutral`) ka `-hover`; `secondary-subtle` aur `accent-subtle` apne `-foreground` ke saath; `neutral` tone (`neutral`, `-hover`, `-foreground`, `-subtle`, `-subtle-foreground`); brand gradient (`bg-brand-gradient`, `text-brand-gradient`); aur dialog ke peeche ka `overlay` ([DESIGN.md](DESIGN.md) DS-2.3, DS-2.5, DS-2.11, DS-2.12, DS-3.2, DS-3.6).
  5. **Palette ke shades ki Tailwind classes nahi** (owner, 2026-12-01): palette ke 50 se 950 tak ke shades sirf CSS variables (`--rose-200-rgb`) me rehte hain, `bg-rose-200` jaisi class nahi banti; components sirf semantic tokens use karte hain, aur naya rang chahiye to pehle naya semantic token ([DESIGN.md](DESIGN.md) DS-2.1).
- **Wajah:** chaaron Claude ki salah, owner ne maani. Ek source se CSS, test aur presets kabhi alag nahi hote; Tailwind ke apne rang hatne se teen themes aur contrast ki jaanch ke bahar koi rang nahi aata; bade sizes 1440 se 1920 px pe Customer ke hero ko bhara dikhate hain, jabki staff ki screens pe jagah bekaar jaati; official TTF se apna subset hi ₹ aur license ki metadata pakki karta hai (D-425, D-436), aur build me test har baar jaanchta hai. Naye tokens ke bina components ka kaam ruk jaata: dialog ka parda, "Delete" jaisa error button ka hover (DS-2.5 ka niyam tha, token nahi), aur DS-2.8 ka `neutral` tone (Packed, Cancelled) naam se tha par token nahi; gradient premium Customer UI (D-473) ke hero aur CTA ke liye. Shade ki class theme ke saath nahi badalti (`bg-rose-50` dark me bhi halka rehta), contrast ka test sirf tokens ki jodiyan jaanchta hai, aur rang ek jagah (token) se badalta hai.
- **Chhode vikalp:** bade sizes bilkul nahi, ya har app me; palette ke har shade ki Tailwind class (har jagah `dark:` aur `contrast-more:` alag likhna padta); Fontsource ke `latin-ext` woff2 seedha (badi file, license ki metadata ka khatra); subset ek baar karke sirf woff2 commit (source repo me nahi, test sirf commit hui file pe).
- **Kab dobara khulega:** owner khud khole; ya fonts ka size ya contrast ka test kuch aur maange.
- **Kisne, kab:** owner, 2026-12-01. **Nishaan:** Salah maani.
- **Asar (Claude):** code PR #122 se `prerelease` me (`1983c36`; [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.1). Code ke chhote faisle: (a) CSS ke channels space se (`214 51 108`), kyunki comma wale roop me `/ alpha` CSS me nahi chalta ([DESIGN.md](DESIGN.md) DS-2.1); (b) contrast ke test ne dark high contrast me do jode 7:1 se neeche dikhaye (neutral-200 surface-muted pe 6.63, error-300 surface pe 6.25), to wahan muted aur subtle text neutral-100 aur `error` 200 (DS-3.6); (c) Tailwind ke naam ke niyam se `border-strong` rang ki class `border-border-strong`; (d) utilities `focus-ring` aur `focus-ring-inverse` (`--focus-ring-width` 2 px, high contrast me 3 px), `px-gutter` aur `py-section`; (e) `dark:` aur `contrast-more:` variants attribute aur system dono se; (f) fonts google/fonts ke commit `3be84ec` se: `PlusJakartaSans[wght].ttf` 176,288 bytes aur `Fraunces[SOFT,WONK,opsz,wght].ttf` 360,440 bytes, italic nahi; subset ke baad Plus Jakarta Sans 24,796 aur Fraunces 64,260 bytes (Fraunces ka `opsz` rakha, `SOFT` aur `WONK` 0 pe band, dono ka `wght` 400 se 700); D-341 ke lagbhag 70 KB ke andaaze se kul lagbhag 89 KB zyada, par Fraunces sirf Customer ki headings pe aur uska preload nahi; (g) naye devDependencies, OPERATIONS §11 niyam 2 ka review: `subset-font` 2.9.0 (BSD-3-Clause, 2026-09-20, ek maintainer, harfbuzz ka WebAssembly subsetter; Node me font subset ka koi apna tareeka nahi), aur test me woff2 padhne ke liye `harfbuzzjs` 1.6.4 (MIT, HarfBuzz ke maintainers) aur `fontverter` 2.1.0 (BSD-3-Clause), jo `subset-font` ke saath pehle se aate hain, to alag font library (`fontkit`) nahi li; kisi me install script nahi, `npm audit` me naya kuch nahi; (h) ESLint ka naya block `beautinique/design-tokens` ghadi (RT-13) ke selectors bhi rakhta hai, kyunki flat config me baad wala block rule ki poori list badal deta hai ([LESSONS.md](LESSONS.md) §7); niyam [RULES.md](RULES.md) CR-42; (i) playground ke liye `.claude/launch.json` me `styles-playground`; (j) naye tokens ke rang contrast ke test se tay: hover ka niyam ab "text se door" (DS-2.5): safed text wale rang pe gehra, gehre text wale `accent` aur `warning` pe halka, aur test har theme me har hover ko jaanchta hai; light ke gradient text ka pehla stop rose-700, kyunki rose-600 background pe 4.38 deta hai; gradient ke paanch tokens Tailwind ki rang class nahi banate (adhoora gradient), sirf do utilities; `overlay` contrast ki jaanch se bahar, kyunki uske upar seedha text nahi.

### D-475. `03-frontend-kit` ST-3 (`frontend-test-utils`, playground aur axe) ka design

- **Faisla:**
  1. **ST-3 ka roop** ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.13 ke 12 points): `@beautinique/frontend-test-utils` (Public) me Vitest aur Testing Library ka saajha setup aur `renderUi()`; har playground ka saajha `PlaygroundShell` (Light, Dark, System, high contrast aur reduced motion ke switch); `checkPlayground(page)` se axe chaaron themes me (`wcag22aa` samet), 8 viewports pe reflow, chipki patti ke neeche focus ki jaanch aur reduced motion; har frontend package me `test:browser` aur CI me alag job; helper ke apne tests jaanbujh ke kharab pages pe fail hon; E2E aur screenshot tests abhi nahi.
  2. **Showcase:** Customer app ke home ka chhota mock (gradient wala hero, `motion` se ek-ek karke aate product cards, hover aur chips; light aur dark, 350 se 1920 px), sirf `frontend-styles` ki playground me, kisi package se export nahi (CR-25).
  3. **Browser:** Playwright ka apna pinned Chromium, laptop aur CI dono pe (lagbhag 150 MB ka download, CI me cache ke saath).
- **Wajah:** pehle do Claude ki salah, owner ne maani: ek dhaancha aur ek helper se har package ki browser jaanch ek tarah chalti hai, kharab pages wale tests saabit karte hain ki helper sach me pakadta hai, aur mock se premium feel components se pehle browser me dikhta hai. Browser pe owner ne salah (laptop aur CI ka installed Chrome) ki jagah pinned Chromium chuna: har jagah ek hi version, to axe ka nateeja Chrome ke update se nahi badalta.
- **Chhode vikalp:** showcase sirf tokens aur motion ka demo, ya ST-5 ke components tak nahi; installed Chrome (`channel: 'chrome'`), bina download par version pinned nahi; axe har viewport pe (samay bekaar, nateeja wahi).
- **Kab dobara khulega:** owner khud khole; ya CI me Chromium ka download ya cache bahut dheema pade.
- **Kisne, kab:** owner, 2026-12-01. **Nishaan:** pehle do pe salah maani; browser owner ka apna chunaav.
- **Asar (Claude):** code PR #123 se `prerelease` me (`0087376`; [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.13). Code ke chhote faisle: (a) reduced motion ka switch `<html data-motion="reduce"`; `frontend-styles` ki CSS ise bhi system ki setting jaisa maanti hai ([DESIGN.md](DESIGN.md) DS-4.12); (b) axe reduced motion ke saath chalta hai, taaki page thehra dikhe (aadhe fade wale ya raaste me rukte hisse ka rang galat na gine), aur axe aur focus ki jaanch 390 aur 1280 px pe, reflow saare 8 viewports pe; (c) focus "chhupa" tab, jab koi sticky ya fixed dabba use poora dhake aur uske beech ke point pe sabse upar ho (WCAG 2.4.11); (d) `frontend-test-utils` `frontend-styles` pe dependency nahi rakhta, kyunki styles apni playground ke liye test-utils leta hai aur Turborepo packages ka chakkar nahi maanta; test-utils ki playground workspace se styles ki CSS leti hai, aur uske `turbo.json` me `test:browser` styles ke build ke baad; (e) har package ka apna port (4310, 4311 ...), taaki Turborepo unhe saath chala sake; (f) CI ka naya job `browser / playground axe` (20 minute), Chromium ka cache Playwright ke version pe, aur `playwright install-deps` se system ki libraries; (g) laptop pe Playwright ka Chrome Headless Shell 159.0.8154.6 (owner ki haan se download); (h) naye devDependencies, OPERATIONS §11 niyam 2 ka review, sab 7 din se purane: `@playwright/test` 1.65.1 (Apache-2.0, Microsoft), `@axe-core/playwright` aur `axe-core` 4.14.1 (MPL-2.0, Deque; sirf tests me, hamare code me badlav nahi), `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `@testing-library/user-event` 14.6.13, `@testing-library/jest-dom` 8.0.0, `jsdom` 31.0.1 aur `motion` 14.14.0 (sab MIT); kisi me install script nahi, `npm audit` me naya kuch nahi; (i) showcase me paise `shared-money` ke `formatMoney` se (DS-4.5).

### D-476. `03-frontend-kit` ST-2 (`frontend-icons`) ka design

- **Faisla:**
  1. **ST-2 ka roop** ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.2 ke 12 points): `@beautinique/frontend-icons` (Public), runtime dependency nahi, har icon ki apni file aur `sideEffects: false`; naam matlab se (`CloseIcon`), set se nahi; ek base component (`size` 16, 20, 24 ya 32, default 24; `label` ho to `role="img"` aur `aria-label`, na ho to `aria-hidden`; `currentColor`, stroke 1.5 px); icons ka data `@iconify-json/solar` aur `@iconify-json/lucide` se, sirf devDependency, `@iconify/utils` nahi; copy ki script SVG ko XML parser se padh ke allowlist se jaanchti hai aur jaanche hue tree se JSX banati hai, aur bani files git me commit hoti hain; Lucide ka stroke 1.5 px; har set ka credit aur poora license notice package me, aur `IconCredits` component; pehli list lagbhag 32 icons, charan 1 ke liye; tests (kharab SVG, dobara banane pe wahi file, source aur license, accessibility, bundle me sirf import hua icon); inline `<svg>` aur icon libraries pe lint (CR-26); playground pe axe. Beauty ke apne icons, logo, sign-in ke logos aur bhara dil abhi nahi.
- **Wajah:** Claude ki salah, owner ne maani. Matlab wale naam se set ya icon badalne pe apps nahi badalte; allowlist denylist se pakki hai (koi naya khatarnak element apne aap ruk jaata hai), aur JSX jaanche hue tree se banne se wahi chalta hai jo jaancha gaya; commit hui files PR me dikhti hain, aur dobara banane wala test haath ka badlav pakadta hai; Lucide ka 1.5 px stroke Solar ke linear style se milta hai (DS-7.1).
- **Chhode vikalp:** runtime pe `lucide-react` ya `@iconify/react` (D-350: bahar ki library, PWA offline); icon files build pe banana aur commit na karna (PR me SVG nahi dikhta); set ke naam wale exports (set badle to har app badle); `@iconify/utils` (packages install karne wala `@antfu/install-pkg` saath laata hai).
- **Kab dobara khulega:** owner khud khole; ya Solar aur Lucide me koi zaroori icon na mile.
- **Kisne, kab:** owner, 2026-12-01. **Nishaan:** Salah maani.
- **Asar (Claude):** code PR #124 se `prerelease` me (`923ad56`; [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.2). Code ke chhote faisle: (a) 34 icons, 33 Solar se aur sirf `offline` Lucide (`wifi-off`) se, kyunki Solar me wifi-off nahi; naam matlab se (`SuccessIcon`, `NotificationsIcon`, `SecurityIcon`) ya cheez se jahan matlab wahi hai (`ChevronDownIcon`, `SunIcon`); (b) `createIcon` package ke bahar export nahi, taaki app apna drawing na bana sake (CR-26); (c) allowlist me `fill` aur `stroke` sirf `none` ya `currentColor`, aur stroke sirf 1.5 px: dono DS-7.1 ko script me hi pakka karte hain; `id`, `class`, `style`, `href` aur namespace wale attributes bhi mana; (d) XML jsdom ke DOMParser se, jo repo me pehle se hai; jsdom ke types nahi, to ek chhoti `jsdom.d.ts`; (e) bani files Prettier ke format me, taaki `format:check` aur dobara banane wala test dono saaf rahein; (f) license ke notices `src/credits/sets.ts` me (Lucide ki LICENSE file uske GitHub repo ke commit `e715245` se, Feather ke MIT samet) aur `THIRD_PARTY_NOTICES.md` me; `28-packages` ka `files` niyam is file ko npm package me nahi deta, to tsdown use build pe `dist/` me copy karta hai (niyam nahi badla); (g) lint ka naya block `beautinique/own-icons`: frontend ke `src` me JSX `<svg>` aur icon libraries ka import mana, icons package aur tests chhod ke ([RULES.md](RULES.md) CR-26); (h) naye devDependencies, OPERATIONS §11 niyam 2 ka review: `@iconify-json/solar` 1.2.18 (CC-BY-4.0, 13.2 MB) aur `@iconify-json/lucide` 1.2.158 (ISC, 0.7 MB), dono 2026-11-21 ke (7 din se purane; Lucide ka 1.2.159 abhi 7 din ka nahi tha), maintainer Iconify ka author, install script nahi, dependency sirf `@iconify/types` (MIT, sirf types); `jsdom` 31.0.1 aur `prettier` 3.10.1 repo me pehle se; `npm audit` me naya kuch nahi; (i) Lucide ka 1.5 px stroke aur "React components" ka badlav Credits ke notice me likha (CC BY 4.0 badlav ki line maangta hai); (j) playground ka port 5174 aur browser jaanch ka 4312.

### D-477. `03-frontend-kit` ST-4 (`frontend-api-client`) ka design

- **Faisla:**
  1. **ST-4 ka roop** ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.6 ke 16 points): `@beautinique/frontend-api-client` (asal me Private); dependencies `axios`, `shared-contracts` aur `shared-clock`, peer TanStack Query aur `zod`; React ka koi hook nahi; `createApiClient` contracts ke `createClient` aur axios ke ek transport pe; contracts me headers ke naam (custom header `X-Beautinique-App` jiski value app ka naam, `X-App-Version`, `X-Activity`) aur `signal` aur `background` transport tak (minor version); axios me `allowAbsoluteUrls: false`, XSRF cookie band, timeout 15 s; background header polling, prefetch aur refresh pe; retry sirf transport me (GET aur key wale routes, network, timeout ya 503 pe, 2 baar, `Retry-After` 10 s tak); UUIDv7 apne chhote function se; 401 pe ek hi refresh aur wahi request ek baar dobara, refresh fail pe `onSessionEnd`; errors ka ek roop aur `toUiError`; query key `[service, routeId, input]`, `createQueryClient` ke defaults aur `resetApiState`; `wakeServer`; CR-27 ka lint; tests local HTTP server pe; playground nakli server ke saath; `axios` 1.21.1 aur `@tanstack/react-query` 5.108.4. Hooks, error ki UI, step-up ka dialog, asli refresh route, offline sync, upload ki progress aur stores abhi nahi.
- **Wajah:** Claude ki salah, owner ne maani. Ek client aur ek transport se headers, retry aur session har app me ek jaise chalte hain; retry ek hi jagah, warna ek call kai guna ho jaati; headers ke naam contracts me, to gateway aur client kabhi alag naam nahi padhte; 401 pe ek hi refresh, kyunki ek saath kai refresh se refresh token ki family band ho sakti hai (SR-028).
- **Chhode vikalp:** `fetch` (CR-9 axios kehta hai); TanStack Query ka apna retry (`Retry-After` aur idempotency ka niyam wahan nahi); `uuid` library (ek chhote function ke liye dependency); package me React hooks (CR-25); msw se nakli server (Node ka apna HTTP server kaafi hai).
- **Kab dobara khulega:** owner khud khole; ya identity (`08`) aur gateway (`09`) ke routes is roop se na milein.
- **Kisne, kab:** owner, 2026-12-01. **Nishaan:** Salah maani.
- **Asar (Claude):** code PR #125 se `prerelease` me (`8da33b9`; [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.6). Code ke chhote faisle: (a) `shared-contracts` abhi publish nahi hua, to version 1.0.0 hi; usme `APP_HEADER`, `APP_VERSION_HEADER`, `ACTIVITY_HEADER` aur `BACKGROUND_ACTIVITY`, `RequestOptions` me `signal`, `background` aur `timeoutMs`, transport ko `{ route, signal, timeoutMs }`, aur jawab ka `Retry-After` `ApiError.retryAfterSeconds` tak (DS-6.6 ki ulti ginti ke liye); (b) roop ke `refreshSession` function ki jagah config me `refreshRoute`: client refresh ka route khud background header ke saath bulata hai, to 401 ka chakkar ek jagah; refresh ka route `public` aur bina input ka hona chahiye ([tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §6); (c) session sirf tab khatam jab refresh 401 ya 403 de; refresh ko jawab na mile, ya wo 429 ya 5xx de, to session waisa hi rehta hai aur call usi galti se fail hoti hai, warna network ke ek jhatke pe user sign-out ho jaata; jo call kisi refresh ke poora hone se pehle bheji gayi aur jiska 401 uske baad aaya, wo usi refresh ka nateeja leti hai, naya refresh nahi (har call bhejte waqt session ka "mark"; PR #125 ki CI ne ye race pakdi); (d) timeout har call pe `timeoutMs` se (default 15 s); (e) mutation ke variables me `idempotencyKey` diya ja sakta hai, taaki usi kaam ka "Try again" wahi key bheje; na ho to har `mutate` pe naya UUIDv7; (f) query keys ke saath `routeKey` (`[service, routeId]`) aur `serviceKey(service)`, kyunki TanStack Query prefix se milata hai; (g) TanStack Query 5.108 me `fetchQuery` aur `prefetchQuery` deprecated, to `prefetch` naya `queryClient.query()` chalata hai aur uski galti chupchaap rehti hai; (h) `toUiError(error, route)`: route se hi pata chalta hai ki "Try again" surakshit hai; roka gaya call (`ABORTED`) `unknown`, kyunki uski screen ja chuki hoti hai; (i) axios me `responseType: 'text'` aur JSON apna padhna (JSON ke bina body hamesha khaali), `maxRedirects: 0`, `validateStatus` har status pe, `withXSRFToken: false`, `clarifyTimeoutError`; (j) lint ke do naye blocks: `beautinique/own-api-client` (`fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, unke `window`, `globalThis` aur `self` wale roop aur `navigator.sendBeacon`, saath me clock ka `Date.now`) aur `beautinique/own-api-client-imports` (typescript-eslint ka `no-restricted-imports`, 12 HTTP libraries), taaki icons ke core rule ki list na badle ([RULES.md](RULES.md) CR-27); (k) naye packages, OPERATIONS §11 niyam 2 ka review: `axios` 1.21.1 (MIT; dependencies `follow-redirects` 1.16.3, `form-data` 4.0.6, `proxy-from-env` 2.1.0, `https-proxy-agent` 5.0.1, sirf Node ke raaste me), `@tanstack/react-query` aur `@tanstack/query-core` 5.108.4 (MIT); install script kisi me nahi; `npm audit` me naya kuch nahi; (l) playground ka port 5175 aur browser jaanch ka 4313; nakli API Vite ka middleware (dev aur preview dono), 11 raaste.

### D-478. Charan 1 ke andar ka kram

- **Faisla:** charan 1 ([PROJECT_PLAN.md](PROJECT_PLAN.md) §5) is kram se banta hai: (1) `09-gateway` ST-1 (composition root) aur `04-logs` ST-1 aur ST-4 (pehli service, `/health` aur `/ready`); is pehli service se har backend service ka saajha dhaancha tay hota hai; (2) `09-gateway` ST-2 aur `27-operations` ST-1 aur ST-4 (pehla Render deploy, `/wake` samet); (3) `07-notify`; (4) `05-audit`; (5) `08-identity`; (6) `09-gateway` ST-3 se ST-5; (7) `04-logs` ST-2, ST-3 aur ST-5; (8) `06-media`; (9) `03-frontend-kit` ST-5 se ST-9; (10) `20-app-master` aur `27-operations` ST-2 (Vercel ka template, pehli app ke saath); (11) `27-operations` ST-3 aur ST-5 se ST-7. Har subtask `origin/prerelease` se alag branch aur PR pe.
- **Wajah:** Claude ki salah, owner ne maani. 512 MB, Atlas M0 aur deploy ke risk pehle hafte me dikh jaate hain, aur har service ek bani hui jagah (composition root) me judti hai.
- **Chhode vikalp:** dependency kram se aur deploy aakhir me (`07`, `04`, `05`, `06`, `08`, `09`, phir frontend, `20` aur `27`): judna aur deploy ke risk der se dikhte; frontend kit pehle: auth-ui ko identity ke asli contract ka intezaar, aur deploy ke risk sabse der se.
- **Owner ka jod (2026-12-04):** kadam 2 ka asli deploy ab tak nahi hua, kyunki owner ke kaam ([OWNER_TASKS.md](OWNER_TASKS.md) OT-17 se OT-23) baaki hain. Pehla live deploy `08-identity` ST-3 (D-488 ka doosra PR) ke PR ke `prerelease` me merge se pehle hoga: ST-3 ke sawal, roop aur code chalte rehte hain, par uska PR tab tak merge nahi hota jab tak OT-17 se OT-23 poore hokar pehla deploy us waqt ke `prerelease` se (ST-3 ke bina) na ho jaaye. Salah Claude ki thi, owner ne maani. Wajah: code nahi rukta, aur pehle deploy me ST-3 nahi jaata, to live ki dikkat ka daayra chhota rehta hai. Chhode vikalp: ST-3 ka code deploy ke baad hi (aaj ka code rukta); jis din kaam poore hon us din ka `prerelease` jo bhi ho (pehle deploy ka daayra tay nahi); `08-identity` poora hone ke baad (risk der se, pehla deploy sabse bada). Nuksaan: kaam me der ho to ST-3 ka PR khula rehta hai, aur ST-4 (ST-3 ke merge ke baad) bhi rukta hai.
- **Kab dobara khulega:** owner khud khole; ya kisi subtask ki dependency is kram se na baithe (tab owner ki haan se badlav, PROJECT_PLAN §5).
- **Kisne, kab:** owner, 2026-12-01. **Nishaan:** Salah maani.
- **Asar (Claude):** Render aur logs ke Atlas cluster wale owner ke kaam ([OWNER_TASKS.md](OWNER_TASKS.md) §3) pehle deploy (kadam 2) se pehle aayenge. Owner ke jod (2026-12-04) ke baad OT-17 se OT-23 ka "Kab tak" ST-3 ke PR ke merge se pehle.

### D-479. Pehla kadam: service ka saajha dhaancha, composition root, logs ke chunks, `/health` aur `/ready`

- **Faisla:** `09-gateway` ST-1 aur `04-logs` ST-1 aur ST-4 ka roop ([tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.1, [tasks/04-logs/TASK.md](tasks/04-logs/TASK.md) §3.1 aur §3.4):
  1. **Har backend service:** folder `backend/<service>/`, workspace ka naam `@beautinique/service-<service>` (`backend-<name>` nahi, kyunki `@beautinique/backend-media` package pehle se hai), `private: true`. Har service ek `ServiceModule` deti hai (naam, Express router, facade ki implementation, `start()`, `stop()`, `/ready` ke checks); uska type `backend-server-kit` me. Do entry: `src/index.ts` (bundle ke liye module) aur `src/main.ts` (split mode me akela process). Doosri service se sirf uska `/facade` hissa import hota hai; poori service sirf gateway import karta hai (ESLint, CR-13). Config apne namespace me (`backend-config`), har service ka `.env.example`.
  2. **Composition root (`backend/gateway`):** `GATEWAY_MODE` `bundle` (live: saari services ek Express app me, facades `inProcessTransport` se) ya `split` (laptop: har service alag process, gateway route manifest se service pehchaan ke HTTP se aage, facades `signedHttpTransport` se). Har module bataata hai kin facades ko bulata hai; chakkar mile to boot ruk jaaye, aur test bhi. SIGTERM aur SIGINT pe: naye requests band, chalte poore (20 s tak), modules ka `stop()` ulte kram me (logs sabse aakhir), Redis aur Mongo clients band, 25 s pe zabardasti exit. Har service ka apna Mongo client (`<SERVICE>_MONGO_URI`), chhota pool (misaal 3).
  3. **Logs service:** gateway har request pe `logs.append(line)` bulata hai; buffer logs service me; 60 s ya 1,000 lines pe ek gzip chunk (`log_chunks`: `startAt`, `endAt`, `count`); line me SR-077 ke fields. Crash ya OOM pe aakhri ~60 s tak ki lines DB me nahi, par stdout pe rehti hain; SIGTERM pe buffer likha jaata hai. TTL `startAt` pe 180 din ka code constant; 365 din ka badlav laptop ke release se. Logs ka dhaancha laptop ke naye command `npm run db:release -- logs` se, alag release user ke credentials owner ke private env folder se (D-400); boot pe sirf fingerprint ki jaanch, farak pe error. SR-105: har IP (IPv6 /64) ki minute ki ginti, 100 ke upar sirf ek jodi line (ginti, pehla aur aakhri samay, route), Map ki seema ke saath. Likhna fail ho to agla flush dobara; buffer misaal 10,000 lines ke upar purani lines chhod ke ginti ke saath error.
  4. **`/health` aur `/ready`:** `/health` sirf `ok` (process aur event loop), bina secret, Render ka health check. `/ready` har hisse ka `ok` ya `down` (Mongo clusters, Redis, dispatcher aur ticker; host, version aur finance nahi), **sirf apps ke secret header ke saath**; bina header SR-105 ka sabse chhota jawab.
  5. **Build:** har workspace ka apna tsdown build (services bhi `dist/` banati hain). Render pe **ek hi web service aur ek hi deploy**: `npm ci`, turbo se gateway aur uski dependencies ka build, phir seedha `node backend/gateway/dist/main.mjs`, jo saari services ek process me chalata hai. Alag processes sirf laptop ke split mode me.
- **Wajah:** Claude ki salah, owner ne maani (build pe owner ne poochha ki Render pe ek hi deploy hoga ya nahi; haan, to salah maani). Ek saajha `ServiceModule` se har service ek jagah judti hai aur gateway pe tiki nahi; packages wala build ka tareeka pehle se aazmaya hua hai; `/ready` infra ki halat batata hai, isliye bahar walon se chhupa.
- **Chhode vikalp:** build: gateway ka ek bundle (alag config, stack trace ka mel mushkil), Node ka type stripping (packages `dist/` export karte hain, naya raasta); `/ready`: public (attacker ko jaankari, SR-002 ki list badalti), sirf Master ke owner route me (smoke check ko sign-in chahiye, `08` ka intezaar).
- **Kab dobara khulega:** owner khud khole; ya 512 MB ke naap (`27` ST-6) me ek process aur 11 clients na samayein.
- **Kisne, kab:** owner, 2026-12-01. **Nishaan:** Salah maani.
- **Asar (Claude):** code PR #126 se `prerelease` me (`04acc50`; `backend/logs`, `backend/gateway`; server-kit me `ServiceModule`, `bindFacade`, `FacadeResolver`, `ReadinessCheck`; backend-mongo me `releasedFingerprint`); RULES CR-13 ka lint `beautinique/service-wall`. Code ke chhote faisle: (a) **service ka apna `main.ts` nahi:** split mode me har service ka process gateway ka `service-main` chalata hai (`fork`, IPC se service ka naam, port aur signing key), taaki process ka code (listen, SIGTERM) ek jagah rahe aur service sirf module (`src/index.ts`) aur `/facade` rahe; roop ke "do entry" ki jagah ye; (b) split me gateway abhi path ke `/api/v1/<service>/` hisse se aage bhejta hai (contracts ka har path isi roop me); route manifest se routing ST-3 me; (c) split ke ports code me (`logs` 4101, sirf `127.0.0.1`), aur signing key har split run me nayi, IPC se; Windows pe child ko signal nahi jaata, to stop bhi IPC se; (d) apps ka secret header `x-beautinique-edge`, `GATEWAY_APP_SECRETS` me ek ya do values (32+ characters), SHA-256 ke baad constant-time milaan; ST-2 isi ko `/api/*` pe lagayega; (e) Redis ka client composition root me (`GATEWAY_REDIS_URL`, `ioredis`, offline queue band), abhi sirf `/ready` ke liye; (f) `/ready` ke har hisse ki seema 2 s, bina secret 403 bina body; Express ka `X-Powered-By` band; request 30 s; (g) logs ke release command ka flag `--from <file>` (Node `--env-file` ko script ke baad bhi pakadta hai, LESSONS §5); release ki file me sirf `LOGS_RELEASE_MONGO_URI` aur `LOGS_MONGO_DB`; (h) logs ki line ka schema strict (`kind`, `at` UTC, `requestId`, `method`, `route` bina query, `status`, `durationMs`, `ip`, aur optional `app`, `accountId`, `agent`, `errorCode`, `background`); SR-105 ki summary line `kind: summary`; 10,000 networks ke baad naya network `many` me gina jaata hai; (i) logs ka Mongo na mile to start rukta nahi: error log aur `/ready` me `mongo:logs` down.

### D-480. Doosra kadam: edge ke pehre, `/wake`, Render ka Blueprint aur env keys ki table

- **Faisla:** `09-gateway` ST-2 aur `27-operations` ST-1 aur ST-4 ka roop ([tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.2, [tasks/27-operations/TASK.md](tasks/27-operations/TASK.md) §3.1):
  1. **Secret ke bina kya khula (SR-002, SR-105):** gateway me sabse aage ek hi pehra. Secret header ke bina sirf tay list chalti hai (`GET /health`, `GET /wake`; aage payments ka webhook apni jaanch ke saath), jo gateway ke code me ek constant hai (method aur exact path), contracts me nahi, kyunki webhook kisi app ka route nahi. Baaki har request (`/api/*`, `/ready`, `/`, anjaan path, tay path pe doosra method) pe 403, bina body, sirf zaroori headers. Secret sahi ho aur route anjaan ho to pehle jaisa 404 ek roop me. Jaanch ke baad secret header request se hat jaata hai, taaki kisi service tak na pahunche.
  2. **Asli IP (SR-003):** nayi key `GATEWAY_PROXY_HOPS` (live 1, yaani Render ka proxy; laptop aur test 0). Bina secret `X-Forwarded-For` ki daayein se wo entry jo Render ne jodi; secret sahi ho to ek hop aur peeche, yaani Vercel ka rakha client IP; hops 0 pe connection ka IP. Render ye header saaf nahi karta, bas aakhir me jodta hai (Render ka forum), aur Vercel use client ke IP se badal deta hai (Vercel ke docs); dono 2026-12-02 ko padhe, official pakka nahi, isliye pehle live smoke me jhoothe header se naapa jaayega, aur farak ho to sirf env badlegi, code nahi.
  3. **IP ka helper:** `networkOf` (IPv6 /64) aur `clientIpOf` `backend-server-kit` me; logs ka apna `utils/ip.ts` hata. Gateway har request pe IP ek baar nikaalta hai aur andar ke header `x-beautinique-client-ip` me rakhta hai (bahar se aaya waisa header pehle hatta hai): bundle me services usi request se padhti hain, split me forwarder use aage le jaata hai.
  4. **`/wake` (SR-089):** nayi key `GATEWAY_APP_ORIGINS` (har app ka naam aur uska exact origin, `<app>=<origin>` comma se; owner ka jod, neeche); CORS sirf inhi pe, `Vary: Origin`, credentials ka header kabhi nahi; yahi list aage ST-3 me CSRF ke `Origin` check me. Jawab 204, bina body, `Cache-Control: no-store`. Har network (IPv6 /64) pe minute me 30, process ke andar, Redis ke bina, Map ki seema ke saath; upar 429 aur `Retry-After`, bina body. 30 code ka constant, kyunki gateway ka DB nahi.
  5. **30 second (SR-007):** gateway ka middleware 30 s pe `503 SERVICE_UNAVAILABLE` ek roop me, request id ke saath; der se aaya jawab chupchaap chhoot jaata hai. Handler tak `AbortSignal` ST-3 me, jab routing manifest se banegi.
  6. **SR-102:** `ServiceModule` me `fakes` (chalu fake adapter ya test hook ke naam); production me kisi module ki list khaali na ho to gateway boot pe ruk jaata hai, log me sirf naam. Fake chunne ka tareeka aur import ka niyam `07-notify` me, jab pehla fake asli me judega.
  7. **Render (27 ST-1):** repo ke root me `render.yaml` Blueprint: ek free web service aur ek free Key Value, Singapore (D-056); settings OPERATIONS §3 niyam 2 se; `GATEWAY_REDIS_URL` Key Value se Render khud bharta hai; secrets `sync: false`, jinki value owner dashboard me daalta hai. Build me pehle `package.json` ke `devEngines` wala npm (warna `npm ci` rukta hai), phir `npm ci --include=dev` (live ke `NODE_ENV=production` pe bhi build ko tsdown chahiye). CI ka test `render.yaml` ko OPERATIONS ki settings aur env keys se milata hai.
  8. **Env keys ki table (27 ST-4):** OPERATIONS §4 me har live env key ki ek table, secret ho ya nahi: naam, secret, kaam, kahan, kaun padhta, aakhri badlav, badalne ka kram. Laptop ke live credentials (logs ka release user; aage backup aur break-glass) alag chhoti table me. CI ka test: har deployable ke `.env.example` ke PRODUCTION hisse ki har key aur `render.yaml` ki har key table me, table me faltu key nahi, aur secret key ki value `render.yaml` me kabhi nahi.
  9. Gateway pe `Content-Length` 100 KB se upar ho to 413 ek roop me; body ki asli seema `backend-server-kit` me pehle se. SR-105 ke bheje bytes ki ginti `04-logs` ST-3 (ops snapshot) me.
- **Wajah:** Claude ki salah, owner ne saari 8 maani. Ek pehra ek jagah, aur scanner ko 403 aur 404 ka farak nahi dikhta; Render pe connection ka IP Render ke proxy ka hota hai, to SR-003 ke shabd jaise lagane se `/wake` ki seema me sab users ek gine jaate; helper ek jagah to test aur mutation ek jagah; origins env me to domain badalne pe code nahi badalta; settings git me hon to review aur test hoti hain, aur table ka test koi key chhootne nahi deta.
- **Chhode vikalp:** (1) pehra sirf `/api/*` pe, baaki ke liye alag 404; (2) Express ka `trust proxy` (secret pe ek hop aur wala niyam nahi banta), ya SR-003 ke shabd jaise connection ka IP; (3) helper gateway me, logs me copy; (4) origins code ka constant; (5) `AbortSignal` abhi; (6) SR-102 poora `07-notify` ke saath; (7) Render dashboard me haath se, record OPERATIONS me; (8) sirf secrets ki haath ki table.
- **Owner ka jod (2026-12-02):** frontend apps ke laptop ke ports 3001 se aage, ek app ek port (customer 3001, seller 3002, admin 3003, super-admin 3004, master 3005, support-desk 3006, finance 3007, logistics-ops 3008, delivery 3009, growth-studio 3010, creator 3011; `.claude/launch.json` ka kram), kyunki packages ki playgrounds 5173 se aage hain (styles 5173, icons 5174, api-client 5175; browser jaanch 4311 se aage). `GATEWAY_APP_ORIGINS` ek line me `<app>=<origin>` jode, comma se (owner); naam contracts ke (`super-admin`, `support-desk`, `logistics-ops`, `growth-studio` samet), kyunki `X-Beautinique-App` aur token ka `aud` yahi naam padhte hain, aur ST-3 me gateway isi se milayega ki header wali app usi ke origin se aayi. Laptop pe `127.0.0.1` (owner): DEVELOPMENT me saare 11 (`customer=http://127.0.0.1:3001` se `creator=http://127.0.0.1:3011`), TEST me `customer=http://127.0.0.1:3001`; isliye apps ka Vite dev server `127.0.0.1` pe hi sunega (browser jis address se app kholta hai wahi origin hai). Live pe apps ke pehle se bane Vercel projects ke address (owner): customer `https://beautinique-customer.vercel.app`, seller `https://beautinique-seller.vercel.app`, admin `https://beautinique-admin.vercel.app`, super-admin `https://beautinique-superadmin.vercel.app`, master `https://beautinique-master.vercel.app`, support-desk `https://beautinique-support.vercel.app`, finance `https://beautinique-finance.vercel.app`, logistics-ops `https://beautinique-logistics.vercel.app`, delivery `https://beautinique-delivery.vercel.app`, growth-studio `https://beautinique-growth.vercel.app`, creator `https://beautinique-creator.vercel.app`; ye sab live ke `GATEWAY_APP_ORIGINS` me. Har app ka apna secret (owner): `GATEWAY_APP_SECRETS` bhi `GATEWAY_APP_ORIGINS` jaisa, `<app>=<value>` comma se, contracts ke naam; D-479 (d) ka "ek ya do saajhe values" isse badla. Har value 32 ya zyada characters, aur do apps ki value kabhi ek nahi; secret badalte waqt us app ke do jode (nayi, phir purani), teen nahi (SR-002 ka kram). Gateway header ki value se hi jaanta hai ki request kis app ki hai (`edgeAppOf`, sab values se constant-time milaan), aur use request ke saath rakhta hai, taaki ST-3 me `X-Beautinique-App` usi app se milaya jaaye. Kisi ek app ke Vercel env se secret leak ho to sirf usi ki value badalti hai. Har app ka Vercel project (27 ST-2) sirf apni value bhejta hai. Backend ke laptop ports 8000 se aage (owner): gateway 8000 (`GATEWAY_PORT` DEVELOPMENT aur TEST me), split mode me services 8001 se aage, gateway me judne ke kram se; D-479 (c) ka logs 4101 ab 8001. Har cheez ki apni range rehti hai (browser jaanch 4311 se aage), primary pe 8000 se 8099 khaali the aur Windows ke reserved ports 50000 ke upar, aur CI ke Linux pe outgoing ports 32768 se upar.
- **Kab dobara khulega:** owner khud khole; ya pehle live smoke me Render ka `X-Forwarded-For` ka bartaav alag nikle.
- **Kisne, kab:** owner, 2026-12-02. **Nishaan:** Salah maani.
- **Badla (owner, 2026-12-18, D-518):** niyam 2 me live ki ginti 1 nahi, 3: Render ke raaste Cloudflare, Render ka edge aur Render ka andar ka proxy teeno `X-Forwarded-For` me jodte hain (2026-12-18 ki live naap); app ke raaste kul 4.
- **Asar (Claude):** code PR #128 se `prerelease` me (`19ce134`; [tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.2 niyam 7, [tasks/27-operations/TASK.md](tasks/27-operations/TASK.md) §3.1 niyam 5, [OPERATIONS.md](OPERATIONS.md) §4). Code ke chhote faisle: (a) request id edge pe ek hi baar banta hai (`x-request-id`), taaki 503, 413, 404 aur service ka jawab ek hi id dein; (b) tay routes exact hain: `HEAD`, `OPTIONS`, `/health/` aur `/HEALTH` bhi bina secret 403; (c) `ServiceModule.fakes` zaroori field hai (logs ka `[]`), taaki har service saaf likhe; (d) der se aaya jawab `backend-server-kit` ka `send` aur split ka forwarder chhod dete hain; (e) `X-Forwarded-For` me khaali ya IP ke bina entry ho to connection ka IP; IPv4 jo `::ffff:` ke roop me aaye wo IPv4 likha jaata hai; (f) `GATEWAY_PROXY_HOPS` 0 se 3; `GATEWAY_APP_ORIGINS` me http ya https ke exact origins, har ek ek baar; app ka naam contracts wala (`APPS`), har naam ek baar; laptop pe saare 11 apps `http://127.0.0.1:3001` se `http://127.0.0.1:3011` tak (owner ka jod, neeche); (g) Render pe naam `beautinique-api` aur `beautinique-kv`, `maxShutdownDelaySeconds` 30 (gateway 25 s me band), build filter ke `ignoredPaths` me `.md` aur `test`; (h) apps ki secret values `AppSecrets` (`[app, value]` ki list) me, aur guard request ko `WeakMap<Request, App>` me app ke saath rakhta hai; (i) env keys ka CI test `scripts/foundation/src/production-env.ts` me, aur `.env.example` ka parser `keyValues` wahan se dobara use.

### D-481. Purane live deploy band, aur naya project unhi ko kadam-kadam chalu karta hai

- **Faisla:** `release` pe abhi purana project hai, aur uske live deploy chal rahe the: Vercel ke 11 projects (`beautinique-customer`, `-seller`, `-admin`, `-superadmin`, `-master`, `-support`, `-finance`, `-logistics`, `-delivery`, `-growth`, `-creator`) aur Render ki web service `bq-live`. (1) Ye abhi band: Vercel ke 11 projects pause (address pe `503 DEPLOYMENT_PAUSED`, address aur settings bane rehte hain), Render ki `bq-live` suspend. (2) Naya project naye projects ya services nahi banata: wahi Vercel projects aur unke `*.vercel.app` address (D-480 ke live origins), wahi Render web service `bq-live` (`https://bq-live.onrender.com`) aur Key Value `bq-live-kv` (free, Singapore, `noeviction`, bahar se band); inka naam kabhi nahi badalta, aur inhe kabhi delete nahi karna. (3) D-478 ka kram waisa hi: pehle deploy (`27-operations` ST-1) pe `bq-live` ki settings naye code pe (build, start, env; ab `sh scripts/render/build.sh` aur `start.sh` purane code ke hain), phir resume; har app apne kadam pe (pehle Master, D-478 kadam 10): uske Vercel project ki settings `27-operations` ST-2 ke template se, uska origin aur secret gateway ki env me, phir resume. Live ke `GATEWAY_APP_ORIGINS` aur `GATEWAY_APP_SECRETS` me sirf chalu apps. (4) Kaam ke naam ke saath: `render.yaml` ke naam purani service aur Key Value se milenge (`bq-live`, `bq-live-kv`; D-480 (g) ke `beautinique-api` aur `beautinique-kv` ki jagah), aur Blueprint purani service ko apnata hai ya nayi banata hai, ye 27 ST-1 me Render ke docs se pakka; tab tak Blueprint nahi chalana.
- **Wajah:** owner ka apna sujhaav. Naya backend `bq-live` pe jaate hi purane apps toot jaate (wo `x-origin-secret` bhejte hain, naya gateway `x-beautinique-edge` maangta hai); pause se wo tootte hue nahi dikhte, aur D-478 ka jaldi deploy (512 MB, Atlas M0 aur deploy ke risk pehle hafte me) bana rehta hai. Purane address rakhne se apps ke origins aur CSP me jaane wale address nahi badalte.
- **Chhode vikalp:** sab 11 apps aur backend taiyaar hone tak deploy rokna ("switch-over"): live ki dikkatein der se dikhti; abhi deploy karke purane apps tootne dena.
- **Kab dobara khulega:** owner khud khole; ya kisi app ka project resume na ho sake (tab naya project, naya address, aur D-480 ke origins badlenge).
- **Kisne, kab:** owner, 2026-12-02. **Nishaan:** Tay.
- **Asar (Claude):** owner ke kehne pe Claude ne Vercel ke 11 projects Vercel ke MCP se pause kiye (2026-12-02); pehle `beautinique-creator` pe aazmaya: pause pe address 503 `DEPLOYMENT_PAUSED`, domain project me bana raha, resume pe 200, phir sab 11 pause aur sab ke address 503. Render ke MCP me suspend ka tool nahi tha, to owner ne `bq-live` aur `bq-live-kv` dono khud suspend kiye (2026-12-02; Claude ne MCP se dekha: dono `suspended`); owner: "jab bhi zaroorat hogi, naye sire se shuru karenge". Render me 7 aur purani services (Oregon, doosre repos) pehle se suspend thin; Vercel me purane `bq-*` projects (`bq-client`, `bq-master-old`, `bq-seller-old`, `bq-admin-old`, `bq-backend`) ko haath nahi lagaya.
### D-482. Teesra kadam: `07-notify` charan 1 (ST-1 se ST-4) ka roop

- **Faisla:** `07-notify` charan 1 ka roop ([tasks/07-notify/TASK.md](tasks/07-notify/TASK.md) §3):
  1. **Local inbox aur fakes (SR-102, D-480 niyam 6 ka baaki):** fake env key se chuna jaata hai: `NOTIFY_EMAIL_TRANSPORT` (`brevo` ya `inbox`) aur push ke liye `NOTIFY_PUSH_TRANSPORT` (`webpush` ya `fake`). PRODUCTION ka config schema sirf asli maanta hai, aur module ka `fakes` chalu fake ka naam deta hai, to production me fake do jagah rukta hai. Laptop ka local inbox Mailpit (`axllent/mailpit`), compose ke naye profile `mail` me, UI 8025; notify use Mailpit ke HTTP send API se bhejta hai (SMTP library nahi). 429 aur 5xx dene wala fake sirf `test/` me; production ka code use import nahi karta.
  2. **Templates code me:** har template ek typed function (subject, text aur saada HTML, bina image), ek `html` tagged template jo har value escape kare; version code me, aur bheje email ke record me `otp@1` jaisa. `templates` collection nahi. Har template ka test: koi link ya URL nahi (D-419), subject aur body me app ka naam (SR-012), `<script>` escape, aur subject ya kisi header me CRLF pe error (SR-073). AC-NOTIFY-5 ka "links sirf apne host pe" D-419 se pehle ka tha, ab "koi link nahi".
  3. **OTP ka raasta (SR-015):** identity ke facade call ke andar hi provider ko; 429, 5xx ya timeout pe turant 503 (`SERVICE_UNAVAILABLE`), aur identity user ko dobara maangne ka saaf sandesh deta hai. Request ke andar dobara koshish nahi, aur code kabhi queue, DB, outbox ya log me nahi. OTP ka record bina code aur bina email (line, template, app parivaar, halat, provider ka message id, samay). Provider saaf mana kare (429 ya 4xx) to chhat ki ginti wapas; timeout pe ginti rehti hai.
  4. **Lines aur din ki chhat (D-142, D-240, SR-078):** ek din ka ek counter document, conditional `$inc` (OTP: kul 300 se kam; baaki: kul 300 se kam aur OTP ke bina 240 se kam; "baaki" 120 se kam). Lines ka kram: OTP, owner ka alert, recall, paisa, baaki. Owner ka gambhir email OTP ki pakki 60 me se, din me 5 tak. Din IST ki aadhi raat pe badalta hai; Brevo ke docs me reset ka samay nahi, to pehle live hafte me dekhna ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2), farak ho to sirf setting. Numbers `defineSetting` ke defaults (300, 60, 240, 120, 5, 80%); settings ka store aur Master ki screen aane tak defaults hi.
  5. **Owner ke alerts ka raasta:** notify ka facade `raiseAlert`; composition root har service ka `alert` (dead letter, fail job, fail timer) isi se jodta hai; audit aur logs bhi isi se. Notify usi call me inbox me likhta hai, aur push aur email queue se. [ARCHITECTURE.md](ARCHITECTURE.md) §2.3 me nayi row. Push me sirf gambhirta aur "Master app kholein" (SR-101).
  6. **Push ka bandhan (SR-074, SR-101):** `backend-server-kit` ke `actorSchema` me `sessionId` aur `deviceId` (required); identity (08) token me deta hai, gateway (ST-3) actor me. Package ka minor version; publish owner ke kehne pe.
  7. **Web push apna:** sirf `node:crypto` se (RFC 8291 ka aes128gcm aur RFC 8292 ka VAPID, ES256), RFC 8291 ke test vector se test; naya dependency nahi (D-469 jaisa). Endpoint sirf `https`, push hosts ki allowlist (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `*.notify.windows.com`), redirect follow nahi (SR-072). VAPID ka `sub` Master app ka address. Keys `NOTIFY_VAPID_PUBLIC_KEY` aur `NOTIFY_VAPID_PRIVATE_KEY` (secret).
  8. **In-app inbox:** khabar me sirf template ki key aur chhote params (order number, halat, ids; naam, rakam, address nahi); text padhte waqt server pe. Retention setting se: customer aur seller misaal 90 din, owner ke security aur ops box misaal 365 din, TTL `expireAt` pe. Routes (contracts): list (cursor pages, naye pehle), ek khabar padhi, sab padhi, na padhi ki ginti.
  9. **Notify abhi gateway me judta hai** (split me port 8002, bundle me bhi); live keys [OPERATIONS.md](OPERATIONS.md) §4 ki table aur `render.yaml` me. Brevo ka account aur key, notify ka Atlas project aur M0, aur VAPID key us release se pehle jisme 07 `release` pe jaaye; pehla deploy (`27-operations` ST-1) 07 ke merge se pehle ho to tab tak ruk sakte hain.
  10. **Do PR:** pehla ST-1 aur ST-2 (dhaancha, templates, adapters, lines, chhat aur OTP ka facade: jo identity ko chahiye), doosra ST-3 aur ST-4 (inbox, owner ke alerts, push), doosra pehle ke merge ke baad `origin/prerelease` se.
- **Wajah:** Claude ki salah, owner ne saari 10 maani. Fake do jagah rukta hai; template code me ho to review aur test hote hain aur koi screen nahi chahiye; OTP ka code kisi store me nahi rehta; OTP kabhi kisi burst me nahi dabta aur owner ka gambhir email bhi; alert ka raasta events ki gadbad pe tika nahi; push ka bandhan server ki jaankari se, client ki di hui id se nahi; naya dependency nahi; notify me personal data kam; chalta dhaancha poora; review chhote.
- **Chhode vikalp:** (1) `NODE_ENV` se fake (laptop se Brevo ka asli test-mode nahi); MailHog (2020 se band). (2) Templates DB me Mustache jaisi library se. (3) Request ke andar dobara koshish; code encrypt karke queue me. (4) Owner ka alert alag line me; din UTC ki aadhi raat pe. (5) Alerts events (`*.alert.raised`) se. (6) Device id client ki body se; subscription ke routes identity ke saath. (7) npm `web-push`. (8) Bana hua text inbox me. (9) Notify gateway me identity ke saath. (10) Ek PR.
- **Kab dobara khulega:** owner khud khole; Brevo ka reset IST se alag nikle (sirf setting badlegi); ya Mailpit ka send API kaam na kare (tab SMTP, naya sawal).
- **Kisne, kab:** owner, 2026-12-02. **Nishaan:** Salah maani.
- **Asar (Claude):** pehla PR (ST-1 aur ST-2) PR #129 se `prerelease` me (`453a712`). Code ke chhote faisle: (a) `NOTIFY_EMAIL_KEY` transport se mel khaye (`brevo` pe `xkeysib-`, `inbox` pe `inbox-` se shuru; OPERATIONS §4 niyam 4), sender `NOTIFY_EMAIL_SENDER`, aur Mailpit ka address code me (`127.0.0.1:8025`), env key nahi. (b) Codes ka ek template `code@1`; shabd purpose se (`signIn`, `signUp`, `passwordReset`, `stepUp`, `invite`), code sirf body me (subject me nahi), samay IST me; browser ka naam sirf akshar, ank aur space. (c) Record do tarah ke (`direct` code ka, `queued`), halat `pending`, `sent`, `failed`; record aur din ki ginti 30 din (TTL). (d) Schema boot ke release step me `NOTIFY_RELEASE_MONGO_URI` wale release user se ([ARCHITECTURE.md](ARCHITECTURE.md) §10.4 niyam 1 aur 5), phir wo client band; logs jaisa laptop ka command nahi. (e) Queue wale email ka agla din alag timer se nahi: record ka `sendDay`, aur ticker ka requeue line ke kram se. (f) Brevo ka 402 (credit khatam): code pe 503, queue wala agle IST din. (g) Gateway me process ki job queues apne Valkey connection pe, prefix `bq`; split mode me har service ke process ka apna prefix `bq-<service>`, taaki process ki `heavy` queue kisi aur service ki job na le; workers modules ke start ke baad chalu aur shutdown me modules se pehle band; ops alert doosre PR tak error ki log line. (h) Identity ke judne tak address ka resolver `IDENTITY_NOT_JOINED` (abhi koi queue wala template nahi). (i) 80% ki chetavni abhi warn log; ops inbox aur `notify.emailCap.reached` doosre PR me. (j) Mailpit `axllent/mailpit:v1.34.0` (2026-11-17 ka, 7 din ka niyam), sirf HTTP port; infra ki image jaanch `v` wala tag bhi maanti hai; CI `infra:up -- backend mail`.

### D-483. `07-notify` ST-3 aur ST-4 ka baaki roop

- **Faisla:** D-482 ke upar, doosre PR (ST-3 aur ST-4) ke liye ([tasks/07-notify/TASK.md](tasks/07-notify/TASK.md) §3.2 aur §3.3 niyam 4):
  1. **Ops aur security inbox saajhe box:** owner ke alerts do box `ops` aur `security` me jaate hain, kisi account ke inbox me nahi. Box wahi padhe jiske paas contracts ki permission ho (`notify.ops_inbox.read`, `notify.security_inbox.read`). "Padha" har padhne wale ka alag, ek chhoti collection me; na padhi ginti = box ki khabrein ghata apni padhi.
  2. **Gambhir alert ka email:** env key `NOTIFY_ALERT_EMAIL` (secret; private env folder aur Render me) ke address pe, identity se nahi. Email me sirf gambhirta, alert ka tay title (band list se), IST samay aur "Master app kholein"; details, IP, account ya rakam nahi (SR-101 jaisa).
  3. **Alerts ki band list aur dohraav:** notify ke facade me alert kinds ki band list (kind se box, gambhirta aur title). Fingerprint = kind, service aur caller ki optional key. Ek ghante (setting) ke andar wahi fingerprint dobara aaye to inbox ki khabar ki ginti aur aakhri samay badhte hain; push ya email dobara nahi ([OPERATIONS.md](OPERATIONS.md) §7 niyam 4). `resolveAlert` se "theek" ki khabar abhi se. Emails ki 80% wali chetavni bhi seedha `raiseAlert` se; event `notify.emailCap.reached` nahi banta ([ARCHITECTURE.md](ARCHITECTURE.md) §2.2 ki row se hata), kyunki D-482 (5) ne alerts ke events chhode the.
  4. **Services ke routes contracts me:** har service ki routes aur permissions `packages/shared/contracts/src/services/<service>.ts` me, package ki main entry se export (ESM aur `sideEffects: false` se app me sirf wahi route aata hai jo wo use kare); pehli file `notify.ts`.
- **Wajah:** Claude ki salah, owner ne chaaron maani. Alert ke waqt kisi ki list nahi chahiye, ye identity se pehle bhi chalta hai aur naya Head of Operations purane alerts bhi dekhta hai; gambhir email tab bhi jaata hai jab identity hi toota ho, aur bahar ke mailbox me kam jaankari jaati hai; koi free text ya galat gambhirta bahar nahi jaati aur ek gadbad se alerts ki baadh nahi aati; routes ki ek jagah, ek manifest aur ek OpenAPI.
- **Chhode vikalp:** (1) har account ki copy (alert ke waqt identity se permission walon ki list); sirf owner ka account. (2) identity se owner ka email; env ke address pe poora sandesh. (3) caller khud box, gambhirta aur title de; "theek" baad me. (4) har service ka subpath export; har service ka apna contracts package.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-03. **Nishaan:** Salah maani.
- **Asar (Claude):** doosra PR (ST-3 aur ST-4) PR #130 se `prerelease` me (`46d34ad`). Code ke chhote faisle: (a) Saajhe box ka "padha" nayi collection `inbox_reads` me: har padhne wale ka ek `upTo` aur uske baad padhe items ki entry; `read` field sirf apne inbox ke item pe. (b) Web push bina dependency, `node:crypto` se (RFC 8291 aur RFC 8292), RFC 8291 ka apna example test me; push hosts ki allowlist contracts me (`isAllowedPushEndpoint`), aur transport bhejne se pehle dobara jaanchta hai. (c) Laptop ka push `fake` boot pe apni VAPID jodi banata hai; env ki har key zaroori (D-441), isliye `fake` me dono keys `fake-` se shuru; live pe `webpush` aur asli jodi zaroori, warna boot rukta hai. (d) Alert usi call me box me; push job `notify.alert.push.<itemId>`, `pushedTo` se har device ko ek hi baar, 5 koshish ke baad `failed`; raat me gambhirta 2 ki halat `night` (push nahi). (e) Ek process me ek fingerprint ki calls ek ke baad ek; live bundle ek process hai, isliye ek item; laptop ke split mode me do process ek saath wahi alert uthayein to do item ban sakte hain. (f) Kinds abhi paanch: `events.deadLetter`, `events.jobFailed`, `events.timerFailed` aur `notify.emailCap.warning` (ops, gambhirta 2), `notify.alertPush.lost` (security, gambhirta 1); har service apni kinds apne judne pe jodegi. (g) Gateway: process ki queues, ticker aur dead letters ke alerts notify ke start tak log line, uske baad `raiseAlert` (bundle me function call, split me signed HTTP), na pahunche to log line; key dead letter ka `subscriber:type`, job ka naam ya timer ka kind; service subscriber ya job ke pehle hisse se. Routes ka actor gateway ke session check (09-gateway ST-3) tak `NO_SESSION`, yaani 401. (h) Queue wale emails ke templates me `alert@1` hamesha; caller ke templates uske upar judte hain. (i) Actor me `sessionId` aur `deviceId` (server-kit; contracts aur server-kit ka minor agle republish me, D-482 (6)). (j) Laptop ke compose me mongo ki open files ki seema 64000: tests ke databases 1024 files paar karke mongod rok dete the (EMFILE). (k) Nayi VAPID jodi `npm run vapid:keys -w @beautinique/service-notify` (OT-21).

### D-484. `08-identity` se pehle ka QA audit (deploy ka raasta)

- **Faisla:** charan 1 ke kadam 1 se 3 (D-478) ke baad, `08-identity` se pehle QA audit, base `origin/prerelease` @ `b316ecd` (PR #130 ke baad). Gate 1 pe owner ke jawab:
  1. **Scope:** deploy ka raasta poora: `09-gateway` (ST-1, ST-2), `04-logs` (ST-1, ST-4), `07-notify` (ST-1 se ST-4), `27-operations` ka `render.yaml` aur production env (ST-1, ST-4) aur CI. Kernel aur shared packages ka sirf wo hissa jo ye teen services sach me chalati hain. Frontend packages, kernel ke baaki hisse aur planned modules bahar.
  2. **Report:** usi file [QA_AUDIT_REPORT.md](QA_AUDIT_REPORT.md) ka naya version (v2.1.1). Pichhle audit (2026-11-25) ke 11 findings ek chhoti table me, taaki koi ID dobara na lage; unka poora detail git me.
  3. **Docker:** secondary (`bq-infra`), `npm run infra:up -- backend mail`. Integration tests ke saath gateway ka asli process (built bundle, sirf shell ke nakli env vars, koi env file nahi), aur Valkey ya Mailpit beech me band karke dependency ki jaanch. Ant me bachi `bq_test_*` databases ki jaanch aur `npm run infra:down`.
  4. **Live:** koi request nahi: na Render, Atlas, Brevo, asli npm registry, na koi MCP connector. `render.yaml` ka milaan files, Render ke public schema aur [OWNER_TASKS.md](OWNER_TASKS.md) OT-17 me darj settings se.
  5. **Mutation:** audit me naya run nahi. CI ke `mutation` job (PR #126, #128, #129, #130) aur 2026-11-30 ke kernel run ke nateeje saboot.
  6. **Kram:** baseline, phir GW (`09-gateway`), NTF (`07-notify`), LOGS (`04-logs`), OPS+CI, aur aakhir me DOC aur TOOL.
  7. **Audit ka tareeka (owner):** audit me code nahi badalta, sirf report. Har finding me severity, poora repro, asli output aur tootne wala SR, AC ya RULES ka niyam; "verified" sirf jo asli chala ke dekha. Fix audit ke baad alag se, ek-ek karke, owner ki haan pe, har ek apne PR ke saath (base `prerelease`).
- **Wajah:** (1) se (6) Claude ki salah, owner ne chhe ki chhe maani; (7) owner ka apna. `08-identity` ke session, token aur permissions isi gateway aur notify pe tikenge: bahar se har request gateway se guzarti hai aur har OTP notify ke email se jaata hai. Live abhi band hai (OT-19) aur naya code kabhi deploy nahi hua. Kernel packages pe 2026-11-30 ke poore mutation run me 0 mutants bache the.
- **Chhode vikalp:** (1) sirf deploy ka raasta, kernel black box; poora backend kernel packages samet. (2) nayi report file. (3) sirf int tests, bina asli process; Docker ke bina. (4) Render ke MCP se suspended service ki settings padhna. (5) jude kernel hisson pe naya poora mutation run. (6) deploy blockers pehle; code ke kram se.
- **Kab dobara khulega:** agle QA audit pe, uske apne Gate 1 me.
- **Kisne, kab:** owner, 2026-12-03. **Nishaan:** Salah maani.

### D-485. QA audit (D-484) ke nateejon pe faisle

- **Faisla:**
  1. **Render ke naam (QA-OPS-001):** Render pe web service `bq-live` aur Key Value `bq-live-kv` ke naam nahi badlenge (D-481). `render.yaml` me bhi yahi naam: web service `beautinique-api` ki jagah `bq-live`, aur Key Value `beautinique-kv` ki jagah `bq-live-kv` (`fromService` samet), saath me [tasks/27-operations/TASK.md](tasks/27-operations/TASK.md) §3.1 niyam 5 aur `production-env` ka test. Render ka Blueprint pehli sync pe naam aur type se purani service pehchaan ke use jodne ka poochhta hai, to doosri service nahi banti (D-056).
  2. **`HEAD /health` (QA-Q-12):** bina secret ke `GET /health` ki tarah `HEAD /health` bhi khula, taaki HEAD bhejne wale uptime monitor service ko band na samjhein; `27-operations` ST-3 (jagane ke raaste) ke saath.
  3. **Sirf `https:` origins (QA-Q-13):** live (`production`) me `GATEWAY_APP_ORIGINS` ka har origin `https:`; `http://` origin pe boot ruke. Apne chhote PR me.
  4. **Logs ka `/ready` (QA-Q-14):** logs ka database release ke schema pe na ho to `/ready` me logs ka hissa `ok` nahi; `09-gateway` ST-5 (request logs) se pehle. **Audit bhi (owner, 2026-12-10):** audit ka `/ready` bhi release ke schema ke bina `down`, kyunki audit bhi D-400 ke kam adhikaar se apna schema sirf start pe jaanchta tha.
- **Wajah:** chaaron Claude ki salah, owner ne maani. (1) live ke naam wahi rehte hain aur settings repo me ek jagah; (2) bahar ke monitor aksar HEAD bhejte hain; (3) live apps sirf https pe (OPERATIONS §3 niyam 3); (4) bina release ke request logs ki lines bina TTL wali collection me na jaayein.
- **Chhode vikalp:** (1) Render pe naam `beautinique` aur `beautinique-kv` karna; `render.yaml` waisa rakh ke pehle deploy pe Blueprint na lagana (repo aur live ke naam alag, aur kabhi Blueprint laga to doosri service). (2) Sirf GET wale monitor. (3) `http://` bhi chalne dena (`/wake` me na data na credentials). (4) Abhi jaisa: sirf boot pe error line.
- **Kab dobara khulega:** (1) agar Render pehli sync pe purani service na jode (OT-17 ke din); (2) se (4) apne subtask pe.
- **Kisne, kab:** owner, 2026-12-03 (niyam 4 me audit 2026-12-10). **Nishaan:** Salah maani.
- **Asar (Claude):** (2) aur (4) PR #169 se `prerelease` me (`d141829`, 2026-12-10): `OPEN_ROUTES` me `HEAD /health` (Express ka `GET` route `HEAD` ka jawab bina body deta hai; request log me `/health` ki line pehle jaisi nahi); `/ready` me naye hisse `schema:logs` aur `schema:audit`, jo release ka fingerprint milte hi `ok` hote hain (bina restart) aur phir `ok` hi rehte hain, taaki laptop se naya release aate hi purana chalta instance `down` na ho (D-400).

### D-486. Chautha kadam: `05-audit` ka roop

- **Faisla:** `05-audit` ka roop ([tasks/05-audit/TASK.md](tasks/05-audit/TASK.md), sawal Q-398 se Q-407):
  1. **App user ka custom role (Q-398):** audit ki chaar collections (`audit_entries`, `audit_days`, `audit_chunks`, `security_events`) aur `processed_events` pe sirf `find` aur `insert`; `timers` aur `dead_letters` pe `find`, `insert` aur `update`; `leases` pe `find`, `insert`, `update` aur `remove`; `migrations` pe sirf `find`. Purane records TTL se hatte hain. Role ki list code me ek jagah; containers ke tests usi se role aur user banate hain (AC-AUDIT-3); Atlas me role owner UI se banata hai.
  2. **Events ki delivery (Q-399):** audit ke pehle PR me: server-kit ke `ServiceModule` me subscriber ke inboxes, gateway ke `OpenDeps` me producer ke liye delivery ka transport (bundle me process ke andar, split me signed HTTP aur subscriber ka endpoint `/internal/events/<subscriber>`), aur contracts me `*.audit.recorded` ka contract (data ka ek roop, har producer ka apna type). Gateway ke tests ek nakli producer se poora raasta dono mode me chalate hain; identity sirf apna dispatcher aur events jodti hai.
  3. **Insaan aur role (Q-400):** server-kit ke actor me `personId` aur har grant me `role`; identity token me deti hai (server ka apna record), gateway actor me. `authorize` jis grant se kaam hone deta hai, uska role aur scope entry me jaata hai. Producer ye sab event me deta hai; audit jaanchta hai.
  4. **Pehle aur baad (Q-401):** allowlist. Har audit wala kaam contracts me apne dikhne wale fields batata hai; producer ka saajha helper badle hue fields me se sirf unki value deta hai, baaki ka sirf naam aur "chhupa" ka nishaan. Contract ka test anjaan kaam aur list ke bahar ki value mana karta hai.
  5. **403 aur security events (Q-402):** audit ka facade. Mana hua kaam aur ek-ek wale security events jawab se pehle likhe jaate hain (chhote timeout ke saath). Bahut baar aane wale (customer ka galat password, galat code, 429) audit memory me per IP (IPv6 /64) aur account ek minute gin ke ek record likhta hai (pehla aur aakhri samay, ginti), map ki seema ke saath. Server-kit me 403 ka hook, jise composition root audit se jodta hai. Audit ka likhna fail ho to jawab phir bhi 403, saath me error log aur alert.
  6. **Chain ka din (Q-403):** audit ke apne likhne ke samay (`recordedAt`, server ka UTC) ka IST din; din khatam hone ke misaal 10 minute baad job use band karke chain me jodta hai. Kaam ka samay (`occurredAt`) bhi entry me, dikhane aur filter ke liye.
  7. **Roz ki jaanch (Q-404):** roz saare `audit_days` ki chain aur bahar rakhe din ke hash se milaan, saari taaza entries, aur pichhle 7 din ke chunks; purane chunks ka roz saatvan hissa, to har chunk hafte me ek baar poora khulta hai.
  8. **Din ka hash bahar (Q-405):** audit ke PR me logs me `audit_anchors` collection aur logs ka facade call (din, aakhri hash, ginti; sirf jodna), aur roz ka security saar notify ke `raiseAlert` se (nayi kind, security box, gambhirta 3; details me din, ginti aur hash). Logs ka naya fingerprint `npm run db:release -- logs` se, laptop aur live. Logs ke ST-5 ke points us subtask ke poore hone pe hi; uski row me likha jaata hai ki hash ka hissa audit ke PR me bana.
  9. **Padhne ka API (Q-406):** abhi, notify ke inbox jaisa: routes aur permissions contracts ki nayi file `services/audit.ts` me (audit padhna aur security events padhna; scope `global`; authenticator aur step-up, D-185, logs padhne jaisa); actor gateway ke ST-3 tak `NO_SESSION` (401), tests server-kit ke test actor se. Har padhna (kaunse filters, values nahi) apni entry ke roop me chain me.
  10. **Do PR (Q-407):** pehla ST-1 aur ST-2 (dhaancha, role, `npm run db:release -- audit`, events se entries, mana kaam aur security events; audit gateway me split (port 8003) aur live bundle dono me, `render.yaml` aur [OPERATIONS.md](OPERATIONS.md) §4 ki table me keys, [OWNER_TASKS.md](OWNER_TASKS.md) §1 me audit ke Atlas ka kaam). Doosra, pehle ke merge ke baad `origin/prerelease` se: ST-3, ST-4 aur ST-5.
- **Wajah:** Claude ki salah, owner ne saari 10 maani. Audit ka data poori tarah sirf jodne wala, ek hi user ke saath; events ka raasta ek baar bane aur dono mode me jaancha jaaye; kaam ke waqt ka sach chain ke andar; naya field apne aap chhupa; bina badlav wale kaam pe har service ke database me likhna nahi, aur burst ek record; band din me nayi entry aa hi nahi sakti; roz ka kaam chhota, par har din ka badlav roz pakda jaata hai; SR-100 pehle din se poora; padhne ka pehra logs jaisa; notify jaisa kram.
- **Chhode vikalp:** (1) do app users; audit me apna ticker nahi. (2) inbox abhi aur gateway ka judna identity ke saath; sab identity ke saath. (3) entry me sirf account; likhte waqt identity ke facade se. (4) denylist; values kabhi nahi (sirf hash). (5) sab outbox se; logs ke raaste. (6) `occurredAt` ka din; UTC din. (7) roz poora; roz sirf chain aur taaza entries. (8) abhi sirf security saar; dono logs ke ST-5 ke saath. (9) step-up ke bina; gateway ke ST-3 ke baad. (10) teen PR; live me doosre PR se.
- **Kab dobara khulega:** owner khud khole; ya free cluster pe custom role ka asli test ([OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) §2) collection wale haq na de (tab naya sawal).
- **Kisne, kab:** owner, 2026-12-03. **Nishaan:** Salah maani.
- **Asar (Claude):** [tasks/05-audit/TASK.md](tasks/05-audit/TASK.md) me roop (v1.1.1) aur pehle PR ka code (v1.1.2, §3 aur §5). Pehle PR (branch `feat/audit-entries`) ke code ke chhote faisle: (a) audit ke facade me teen call: `recordDenied`, `recordSecurity` (ek-ek wala event) aur `countSecurity` (gina jaane wala); security event ka kind `<service>.<thing>.<pastTense>`. (b) Mana kaam bhi `audit_entries` me: `result: denied`, kaam = route, saath me permission, role `null` (koi grant kaam nahi aaya). (c) Ginti ki seema ek minute me 10,000 alag (kind, network, account); uske baad naye ek `many` record me; har 10 second me khatam minute likha jaata hai, band hone pe bacha hua. (d) Notify me do nayi alert kinds: `audit.write.failed` (security, gambhirta 1) aur `audit.schema.mismatch` (ops, gambhirta 2). Likhna fail ho to 503 (`Retry-After` 30), jise event ka inbox "unavailable" maanta hai (dead letter nahi, event dobara aata hai). (e) Server-kit ka 403 hook 2 second ki seema ke saath; gateway ka composition root use audit ke `recordDenied` se jodta hai, module ke `calls` se nahi, to notify aur audit ke beech chakkar nahi banta. (f) Contracts me producers ki list (`AUDIT_PRODUCERS`) abhi khaali; jo service pehla audit wala kaam banaye, wo usi PR me judti hai. (g) Laptop ke containers bina auth ke chalte hain, isliye AC-AUDIT-3 ka test role ke haq ki list jaanchta hai; "update mana hai" ki asli jaanch Atlas pe, owner ke kaam [OWNER_TASKS.md](OWNER_TASKS.md) OT-22 me. Saath me [OPERATIONS.md](OPERATIONS.md) §1 aur §4, `render.yaml` aur [ARCHITECTURE.md](ARCHITECTURE.md) §2.3 aur §2.4 niyam 10.

### D-487. `05-audit` ka doosra PR: chunk ki umar aur padhne ki seema

- **Faisla:** ([tasks/05-audit/TASK.md](tasks/05-audit/TASK.md), sawal Q-408 aur Q-409):
  1. **Chunk ki umar (Q-408):** code me ek constant, schema ke saath: abhi 30 din, aur taaza entries ka TTL `recordedAt` se 45 din (umar ke 15 din baad). Badalna code ka badlav aur `npm run db:release -- audit` (laptop aur live) se; design target (3 din) pe jaana bhi isi raaste. [ARCHITECTURE.md](ARCHITECTURE.md) §10.8 niyam 3 ki "setting" ka matlab yahi.
  2. **Padhne ki seema (Q-409):** logs jaisi. Audit aur security events padhne ke saath wajah (10 se 500 akshar) aur samay ki khidki (misaal 31 din tak) ya request id; page 50, cursor se. Wajah aur filters (values nahi) padhne ki entry me.
  3. **Khoya din (owner, 2026-12-10):** jis band din ka chunk nahi bana aur jiski entries TTL le gaya, uska read khaali list nahi deta, jaise us din kuch hua hi na ho. Entries ke page me `lostDays`: khidki ke aise din, naye pehle, har page pe wahi; baaki dinon ki entries waise hi. Khoya din wo jo chain ke pehle band din se baad ka ho, jiska chunk na ho, aur jo TTL ki seema (chain ki jaanch wali, ek din chhod ke: 44 din) se purana ho. Sirf request id wale read (bina khidki) me `lostDays` khaali.
- **Wajah:** Claude ki salah, owner ne dono maani. Umar aur TTL ek hi jagah se ek hi release me badlte hain, to TTL chunk se pehle entries nahi mita sakta; padhne pe wajah se baad me saaf ki kisne kyun dekha, aur khidki se ek baar me poora audit nahi nikalta. Niyam 3 (2026-12-10) bhi Claude ki salah, owner ne maani: auditor ko khoya din "kuch nahi hua" na dikhe, aur us khidki ke baaki din bhi padhe ja sakein.
- **Chhode vikalp:** (1) env key `AUDIT_CHUNK_AGE_DAYS`; Master ki screen se setting. (2) wajah ke bina; koi seema nahi (page 200). (3) Khoye din pe error (poori khidki ruk jaati); khaali jawab waisa hi rehna (sirf `audit.chunk.behind` aur `audit.chain.broken` alerts pe bharosa).
- **Kab dobara khulega:** owner khud khole; ya settings ka module bane aur chunk ki umar wahan le jaani ho.
- **Kisne, kab:** owner, 2026-12-03 (niyam 3 2026-12-10). **Nishaan:** Salah maani.
- **Asar (Claude):** [tasks/05-audit/TASK.md](tasks/05-audit/TASK.md) §3 me ST-3 se ST-5 ka code ka roop; [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-408 aur Q-409 `Tay`. Doosre PR ke code ke chhote faisle (Claude, owner ki dekh ke liye):
  1. Entries ka TTL index `recordedAt_ttl` ulti key `{ recordedAt: -1 }` pe: release pehle naye index banata hai, phir plan se bahar wale hatata hai, aur ek hi key ke do index nahi ban sakte; isliye ek hi release me pehle PR ka `recordedAt_1` hat jaata hai aur TTL lag jaata hai. Kram ke liye `recordedAt_1__id_1` (entries aur security events dono pe) aur request id ke liye `requestId_1`.
  2. Chunks ka job ek run me 31 din tak (pichhe chhoote din agle run me); ek hissa 5,000 entries ya 8 MiB tak, jo pehle aaye; har job ki query ki seema 60 second.
  3. Roz ki jaanch me dobara ginti (taaza entries se aur chunks se, dono): pichhle 7 din roz, purane din me se wo jinki din-ginti mod 7 aaj ki ginti mod 7 ke barabar. Taaza entries se sirf wo din jo TTL se ek din pehle tak ke hain (44 din). `previousHash` ka jod aur gayab din har din poori chain pe. Logs ke anchors poori range ke padhe jaate hain, taaki jo anchor kisi band din se na mile wo bhi pakda jaye. Ek run me kitni bhi gadbad ho, `audit.chain.broken` ek hi (pehli gadbad ka din key, ginti details me), baaki logs me.
  4. Permission ke naam `audit.entries.read` aur `audit.security_events.read` (permission ka naam snake_case hisson me); route ids `audit.entries.list` aur `audit.security_events.list`.
  5. Sirf request id se (bina khidki) dhoondhna sirf taaza entries me; chunk wale din ke liye khidki chahiye.
  6. Padhne ki entry padhne se pehle likhi jaati hai; na likh sake to 503 aur kuch nahi padha jaata (SR-100 niyam 4). Entry me `ip` aur `browser` (512 akshar tak) bhi, isliye server-kit ka handler context ab `ip` aur `userAgent` deta hai.
  7. Gateway me audit ke routes abhi `NO_SESSION` se (har call 401), `08-identity` ke session aane tak.
  8. Niyam 3 PR #169 se `prerelease` me (`d141829`): contract ke `auditEntriesPageSchema` me `lostDays` (din `YYYY-MM-DD`, 32 tak), chain me `firstDay()`, aur reader ko clock.

### D-488. Paanchva kadam: `08-identity` charan 1 ka roop

- **Faisla:** ([tasks/08-identity/TASK.md](tasks/08-identity/TASK.md), sawal Q-410 se Q-412):
  1. **Pehla Master account (Q-410):** laptop ka command `npm run identity:master -- setup <email>` (laptop ka database; live ke liye `--from <file>`, identity ke release user ki file, private env folder se). Ye ek transaction me: owner ka base email allowlist me (`aliases`), staff parivaar ka Master account, release ke seed wale role `master` ka `global` grant (1 saal; badhana isi command ke `renew` se, khatam se 30 din pehle owner ko alert), aur ek baar ka setup token (misaal 72 ghante, database me sirf hash) jo sirf terminal me dikhta hai. Owner token se password lagata hai (SR-013), authenticator jodta hai aur 10 recovery codes leta hai (D-199, SR-022); phir aam sign-in. Command tabhi chale jab koi chalu Master account na ho; audit me entry. Yahi token wala raasta invites (ST-6) ka banta hai, aur D-200 ka break-glass reset isi command ka `reset`.
  2. **Staff ka password reset (Q-411):** email code (6 ank, ek baar, 5 koshish, 10 minute, usi browser me, SR-015 jaisa; ye sirf reset hai, sign-in nahi) aur authenticator code (ya ek recovery code) dono; naya password SR-013 se; phir us account ke saare sessions band, security email aur owner ko alert. Authenticator bhi kho gaya ho to D-200 ka raasta (staff: Master ka reset; Master: recovery code ya laptop ka command).
  3. **Teen PR (Q-412):** pehla ST-1 aur ST-2 (dhaancha, accounts, `emailNorm`, allowlist, password, leak ki jaanch, rok, ek jaisa jawab, codes ki seema; notify ko account ka email dene wala resolver; identity gateway ke laptop split (port 8004) aur live ke bundle dono me, keys `render.yaml` aur [OPERATIONS.md](OPERATIONS.md) §4 me, [OWNER_TASKS.md](OWNER_TASKS.md) §1 me identity ke Atlas ka kaam); doosra ST-3 (sessions, cookies, refresh ki family, signing keys, gateway ka facade); teesra ST-4 (authenticator, recovery codes, step-up, reset aur pehle Master ka raasta). Har PR pichhle ke merge ke baad `origin/prerelease` se.
- **Wajah:** Claude ki salah, owner ne teeno maani. Pehla Master sirf us laptop se banta hai jahan release user ki file hai (inbox se nahi), aur token ek baar ka aur sirf hash; reset me inbox ya phone me se ek ki chori se account nahi jaata, aur owner ko apne ~80 accounts (D-017) ke har bhoole password pe Master ki zaroorat nahi; har PR 4 se 6 points ka, security ke do bhaari hisse alag review hote hain, aur identity live me pehle PR se taaki 512 MB aur M0 ke risk jaldi dikhein (D-478 ki wajah).
- **Chhode vikalp:** (1) env key `IDENTITY_MASTER_EMAIL` se seed aur pehla password email code se (inbox = Master); poora terminal me, bina setup route (secrets terminal ke itihaas me, aur invites ke liye token ka raasta alag). (2) sirf email code (inbox chori = account); khud reset nahi, Master badle (har bhoole password pe Master ka kaam). (3) do PR (doosra 8 points ka); live me teesre PR se (`render.yaml` aur env ki table dobara, risk der se).
- **Kab dobara khulega:** owner khud khole; ya passkey aaye (D-199, D-200).
- **Kisne, kab:** owner, 2026-12-03. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-410 se Q-412 `Tay`. Pehle Master ka command aur setup token teesre PR me (authenticator lagana usi me). Reset ka email code maangna pehle PR me (codes ki seema aur ek jaisa jawab ke saath), aur authenticator ke saath poora karna teesre me. Pehle live deploy se pehle identity ka Atlas cluster owner ka naya kaam. Har PR ka code ka roop us PR se pehle [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §3 me (pehle PR ka §3.9 me). Pehla PR (ST-1 aur ST-2) PR #137 se `prerelease` me (`adaff0d`).
  Pehle PR ke code ke chhote faisle (Claude, owner ki dekh ke liye):
  1. Rok (D-182) ki ginti identity ke database me, Valkey me nahi: sirf galat koshish pe likhna hota hai, aur Key Value ke restart pe ginti nahi khoti (R-010). Codes ki seemaayein (D-187) bhi wahin.
  2. Argon2id Node 24 ke apne `crypto.argon2` se (bahar ki package nahi); ek process me ek saath 2 hash tak.
  3. Leak ki jaanch HIBP Pwned Passwords ki range API se (SR-013 ki free k-anonymity API; sirf SHA-1 ke pehle 5 hex bahar jaate hain).
  4. Allowlist me Master ke route se sirf `exact`; `aliases` sirf laptop ke command se (owner ke base emails, D-405).
  5. Code ek `challengeId` se bandha jo maangne wale page ko milta hai ("usi browser me", SR-015); anjaan email pe bhi ek `challengeId`, taaki jawab ek jaisa (SR-019).
  6. Notify ka resolver (account se email) gateway me identity ke facade `emailOf` se banta hai, taaki notify aur identity ek doosre ko na bulayein ([ARCHITECTURE.md](ARCHITECTURE.md) §2.4 niyam 9); notify ka `IDENTITY_NOT_JOINED` hata.
  7. Allowlist ke badlav audit me outbox se, entry ke saath ek transaction me; audit me sirf `kind` dikhta hai, email chhupa. Permissions `identity.allowlist.read` aur `identity.allowlist.change`.
  8. Spray: ek IP (IPv6 ka /64) se rok ki usi 15 minute ki khidki me 10 accounts pe galat password; uska alert bina key. Rok ke alert ki key `<scope>:<accountId>`.
  9. Codes ki ginti ghante ki tay khidki me, key me email ka blind index (email khula nahi), registered aur anjaan email pe ek jaisi. Naya code us account ke usi kaam ke purane codes hata deta hai. Sign-up ke codes ki seema sign-up ke saath judegi; dobara bhejna (3 baar) ST-4 ke PR me, kyunki use `challengeId` wala route chahiye.
  10. Reset ke code wale route ki body `{ email, app }`: bina session ke route ko app nahi milta; `app` sirf staff ke 7 apps (`STAFF_APPS`, identity ke contract me) me se. App se parivaar `familyOf(app)` se.
  11. Allowlist ke bahar ka email: error `IDENTITY_NOT_ALLOWLISTED` (403) aur "demo store" ka sandesh (D-133). Ek jaisa jawab ka 400 ms galti pe bhi.
  12. Leak ki jaanch ka fake readiness me `identity:leakCheck` naam se dikhta hai; live pe fake ho to boot ruk jaata hai (SR-102).

### D-489. `08-identity` ST-3 (D-488 ka doosra PR) ka roop

- **Faisla:** ([tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §3.10, sawal Q-413 se Q-415):
  1. **Staff ka sign-in ST-3 me pehle kadam tak (Q-413):** `POST /api/v1/identity/sign-in` (staff ke apps) me allowlist, rok (D-182), password, leak ki dobara jaanch aur ek jaisa jawab (SR-019). Password sahi ho to session nahi milta, sirf ek chhota sign-in ticket (`challengeId`, 5 minute, ek baar, usi browser me, database me sirf hash). ST-4 ka authenticator wala kadam ticket aur code lekar session aur cookies deta hai. Bina authenticator ka staff session code me kabhi nahi banta. ST-3 me session kholne ka andar ka function, refresh, sign-out aur gateway ka facade.
  2. **Har signed-in request pe jaanch identity ke database se, abhi ke liye (Q-414):** gateway access cookie ka token identity ke facade (`authenticate`) ko deta hai. Identity token jaanch kar session aur grants padhta hai aur actor deta hai; session band, umar khatam ya bina kaam ke ho to 401. "Aakhri kaam" sirf user ke kaam wali request pe, minute me zyada se zyada ek baar likha jaata hai. Redis ka tez cache baad me pakka aata hai, `09-gateway` ST-3 me isi facade ke aage ([tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.3 niyam 4).
  3. **Signing keys sirf identity ke process ki memory me (Q-415):** ES256; har boot pe nayi key, 30 din purani ho to phir nayi, aur pichhli sirf jaanch ke liye access token ki umar tak. Key kahin likhi nahi jaati (na database, na env). Restart ya deploy ke baad purane access token pe 401 aata hai aur app khud ek baar refresh karti hai (D-477); refresh token database me hai, uspe asar nahi.
- **Wajah:** Claude ki salah, owner ne teeno maani. Staff ka koi raasta authenticator ke bina session tak nahi pahunchta; band hona turant asar karta hai aur Redis khaali hone ka jhanjhat abhi nahi; private key ki chori ka raasta hi nahi, aur owner ka koi naya secret nahi. Free Render pe process 15 minute bina traffic ke so jaata hai, tab tak 10 minute ka access token waise bhi khatam.
- **Chhode vikalp:** (1) ST-3 me password se seedha session (beech me galat raasta code me); poora sign-in ST-4 me (ST-4 bahut bhaari). (2) Redis me revoke marks abhi se (zyada code, processes ke beech nishaan, Redis khaali hone ki pehchaan); sirf token pe bharosa (SR-029 tootta). (3) Keys database me encrypted, nayi env key ke saath (naya secret aur owner ka kaam); env me owner haath se badle (D-197 ka "apne aap" tootta).
- **Owner ka jod (Q-414):** database wali jaanch sirf abhi ke liye; owner ne (a) isi shart pe chuna ki Redis baad me aaye.
- **Owner ka jod (refresh, 2026-12-04):** khoye ya der se pahunche jawab ka niyam chhota faisla 5 jaisa: wahi agla token thodi der tak dobara, baad me naya token, aur jo token kabhi pahuncha hi nahi wo lautne pe copy. Wajah: der se pahuncha jawab nayi cookie ko pichhe na le jaaye, aur phone freeze ya network toote to asli user sign out na ho aur use darr wala email na mile.
- **Kab dobara khulega:** owner khud khole; ya identity ek se zyada process ya instance me chale (tab keys ka niyam 3 badlega); ya `27-operations` ST-6 ke naap me identity ka cluster har request ki jaanch na le paaye.
- **Kisne, kab:** owner, 2026-12-04. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-413 se Q-415 `Tay`. Code ka roop [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §3.10 me. Gateway ka cookie se actor banana aur CSRF `09-gateway` ST-3 me (D-478 kadam 6); tab tak ST-3 ki jaanch service aur facade ke tests se. Redis ka cache D-492 me identity ke andar, facade ke peeche. Pehla live deploy is PR ke merge se pehle (D-478 ka jod, 2026-12-04). Code PR #138 merge (`1f15966`, 2026-12-09), release PR #160 (`67306c0`).
  Code ke chhote faisle (Claude, owner ki dekh ke liye):
  1. Cookies (SR-027): access `__Host-bq_access` (`Path=/`, `SameSite=Lax`, 10 minute), refresh `__Secure-bq_refresh` (`Path=/api/v1/identity/session`, `SameSite=Strict`, session ki aakhri umar tak), aur device `__Host-bq_device` (`Path=/`, `SameSite=Lax`, 1 saal; SR-093 wali cookie). Teeno `HttpOnly` aur `Secure`, `Domain` kabhi nahi. Naam contracts me, taaki gateway ka ST-3 access cookie padh sake.
  2. `backend-server-kit` me handler ko request ki cookies milti hain aur wo `setCookie` se cookie bhej sakta hai (galti wale jawab ke saath bhi, taaki 401 pe cookies saaf hon). Har cookie `__Host-` ya `__Secure-` naam ki, `__Host-` ka path `/`; kit iske bahar ki cookie pe hi ruk jaata hai. Cookie wala jawab hamesha `private, no-store`, cached route pe bhi (shared cache kisi aur ko cookie na de), aur `SameSite` ki jaanch runtime pe bhi (2026-12-09).
  3. Device: device cookie ek random token (128 bit), database me sirf uska hash, aur actor ka `deviceId` alag id (D-401 ke push wale device ke liye). Pehla kadam (sign-in) device sirf sahi password pe banata hai (galat password pe koi record nahi); ticket aur session usi device se bandhe.
  4. Session ki umar parivaar se ek table me (D-180, D-181, D-183): staff 30 minute bina kaam aur 12 ghante tak; customer 30 din aage aur 90 tak; seller 7 aur 30 din; creator 30 aur 90 din; delivery partner 14 din (charan 9 me pakka). Session ka record aakhri umar pe TTL se hat-ta hai.
  5. Refresh token `<sessionId>.<secret>` (ARCHITECTURE §10.7 niyam 1). Session me abhi aur pichhla hash, agle token ka salt, aur ek "anath" hash. Agla token pichhle token aur salt ka keyed hash hai (identity ki `blind` keyring), isliye wahi agla token dobara diya ja sakta hai, database me rakhe bina. (a) Abhi wala token aaye to nayi jodi. (b) Pichhla token 60 second ke andar (aakhri baar bhejne se gina) usi device aur usi network (IPv6 ka /64) se aaye to wahi agla token dobara: doosra tab ya der se pahuncha jawab, sab ek hi token pe khatam hote hain. (c) Pichhla token baad me, ya doosre network se, aaye to khoya jawab (phone freeze, network toota): naya token milta hai, aur jo agla token kabhi pahuncha hi nahi wo anath ban jaata hai. (d) Anath token kabhi wapas aaye to wo copy hai: poora session band, audit me security event `identity.session.reused` aur account ko security email. (e) Koi aur token aaye to 401, aur session chalta rehta hai. Refresh "kaam" nahi gina jaata (SR-094).
  6. Security email notify ki queued email se (naya template `security@1`, line `other`, pata identity ke resolver se, D-482); notify ke facade me naya call `sendSecurity`.
  7. Token: compact JWS, header me sirf `alg: ES256`, `typ: at+jwt` aur `kid`; claims `iss`, `aud` (app), `sub` (account), `sid`, `iat`, `nbf`, `exp`. Apna chhota code `node:crypto` se (D-469 aur D-482 niyam 7 jaisa, naya dependency nahi); jaanch me `alg` ki pakki list, galat header, galat `aud`, expired aur badla hua signature sab 401.
  8. Sign-in ke har fail (anjaan email, band account, rok, galat password) ka ek hi jawab `IDENTITY_SIGN_IN_FAILED` (401), kam se kam 400 ms baad. Leak ki dobara jaanch me password leak nikle to sahi password ke baad bhi `IDENTITY_PASSWORD_RESET_REQUIRED` (403); jaanch na ho paaye to nishaan bana rehta hai.
  9. Refresh aur sign-out public routes, bina input (D-477), dono refresh cookie se session pehchaante hain; sign-out hamesha 204, access aur refresh cookie saaf (device cookie rehti hai). Allowlist se entry hatne pe jin accounts ka email ab allowlist me nahi, unke saare sessions band.
  10. Actor ke grants abhi khaali: grants ka source ST-4 (Master ka grant) aur ST-5 (roles) me judta hai. Actor ka `authenticator` aur `stepUpUntil` session ke record se, jo ST-4 bharta hai.
  11. Anjaan, band ya ruke account pe bhi password ki jaanch jitna samay lagta hai (settings ke hisaab ka ek nakli argon2 hash), taaki jawab ka samay account ka pata na de (SR-019). Ticket ka `take` galat roop wale `challengeId` pe seedha kuch nahi deta.
### D-490. Dependency updates: abhi na liye ja sakne wale major ka ignore

- **Faisla:** Dependabot ka jo major abhi liya nahi ja sakta (kuch toot-ta hai aur theek karne ka raasta abhi nahi), wo [.github/dependabot.yml](../.github/dependabot.yml) ki npm entry me naam aur version se ignore hota hai, comment me wajah ke saath; wajah hat-te hi ignore bhi hat-ta hai ([OPERATIONS.md](OPERATIONS.md) §11 niyam 1). Pehli run (2026-12-04) ke do: (1) `typescript` 7.0.0 ya upar (PR #142): typescript-eslint 8.x (latest 8.74.0 aur canary dono) `typescript` sirf 6.1.0 se neeche leta hai, to `npm ci` hi ERESOLVE pe ruk jaata hai. (2) `@types/node` 25.0.0 ya upar (PR #143): Node 24.22.3 pe pinned hai (§11 niyam 3), aur naye major ke types aise APIs bhi dikhate hain jo Node 24 me nahi. Usi run ka minor aur patch group (PR #141 ke bumps) fix ke saath ek naye PR se liya.
- **Wajah:** Claude ki salah, owner ne maani (2026-12-04). Har mahine wahi toota PR dekhna owner ka samay leta hai; ignore repo me ho to dikhta hai ki kya chhoota aur kyun.
- **Chhode vikalp:** TypeScript 7 ka `tsc` alag (npm alias) aur lint ke liye TypeScript 6 (do compiler, do alag jawab); `update-types` se saare major ka ignore (major ek-ek karke aane ka niyam toot-ta, aur `scripts/foundation` ka pehra ise rokta hai); sirf PR band karna (Dependabot ki apni ignore ki yaad GitHub pe chhupi rehti, repo me nahi dikhti); `@types/node` 26 lena (types aur chalta Node alag).
- **Kab dobara khulega:** typescript-eslint ki peer range TypeScript 7 le le, ya Node ka major badle (tab `@types/node` ka ignore bhi saath me badle).
- **Kisne, kab:** owner, 2026-12-04. **Nishaan:** Salah maani.
- **Asar (Claude):** GitHub `dependabot.yml` sirf `release` se padhta hai, to ignore agle release PR ke baad chalta hai; tab tak PR #142 aur #143 band hone pe Dependabot wahi major dobara nahi deta (wapas chahiye to PR pe `@dependabot unignore <naam>`). `scripts/foundation` ka pehra naam aur version wala ignore maanta hai, `update-types` wala nahi. Ignore ke baad `@types/node` ka 24.x wala naya patch agle group PR me aata hai. PR #141 ke fix: typescript-eslint 8.74 ka `no-deprecated` zod ke `message` param ko pakadta hai, to teen jagah `iso.datetime` ko seedha string aur notify ke ek `refine` me `error`; Lucide 1.2.165 ke liye `npm run icons:copy` (sirf `offline` ki header line badli). Chhape packages (`backend-events`, `backend-server-kit`, `frontend-test-utils`, `frontend-icons`) ka republish is PR me nahi: unki chhapi ranges naye versions pehle se leti hain.

### D-491. `08-identity` ST-4 (D-488 ka teesra PR) ka roop

- **Faisla:** ([tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §3.11, sawal Q-416 se Q-419):
  1. **Authenticator ka secret nayi key se encrypted (Q-416):** nayi env key `IDENTITY_FIELD_KEYS` (`backend-crypto` ka field cipher, apni keyring). Nayi key `npm run field:key -w @beautinique/service-identity` se, jo sirf terminal me dikhati hai. Laptop aur live ki alag key; live ki key Render aur private env folder me (owner ka kaam OT-24).
  2. **ST-4 me sirf routes, command aur tests (Q-417):** pehle Master ka command, setup token, setup ke routes, sign-in ka doosra kadam aur session sab ST-4 me bante hain, aur unki jaanch asli MongoDB pe tests se hoti hai. Owner ka asli Master account tab banega jab setup aur sign-in ki screens aayengi; tab tak testing ki file me flow "bana, screen baaki" rehta hai. Koi kaam chalaau page ya terminal me poora setup nahi.
  3. **Doosre staff ka authenticator reset ST-4 me (Q-418):** Master ka route, permission `identity.authenticator.reset`, taaze code (step-up, D-185) ke saath. Reset pe us account ke saare sessions band, audit, account ko security email aur owner ko alert (D-200). Tests ek test staff account pe; route ka asli upyog invites (ST-6) ke baad.
  4. **Reset ke baad naya authenticator setup token se (Q-419):** Master ka reset aur Master ka break-glass `reset` ek baar ka setup token dete hain (72 ghante, database me sirf hash): Master ke route ke jawab me sirf ek baar, break-glass me sirf terminal me. Master token staff tak khud pahunchata hai (phone ya saamne). Token se naya password, naya authenticator aur 10 naye recovery codes; yahi raasta pehle Master (D-488) aur invites (ST-6) ka.
- **Wajah:** Claude ki salah, owner ne chaaron maani. Har kaam ki apni key (key badalna sirf authenticators pe asar karta hai), D-488 ka surakshit setup ka raasta bina phenkne wale code ke, aur reset ka raasta pehle staff ke aane se pehle tayyar, step-up aur audit ke usi code se; inbox kabhi authenticator nahi banta (D-200), aur ek hi token ka code teen kaam karta hai.
- **Chhode vikalp:** (1) blind key se HKDF wali key (ek key do kaamon ki chaabi); signing keys jaisa sirf memory me (restart pe har authenticator toot-ta). (2) terminal me poora setup (D-488 ka chhoda raasta); kaam chalaau setup page (do baar ka kaam, D-473 ke bahar). (3) reset ST-6 me (step-up aur reset dobara kholna padta). (4) reset ke baad password aur email code se naya authenticator (password aur inbox ka chor ise jod leta); email me token (inbox ka chor akela).
- **Kab dobara khulega:** owner khud khole; ya passkey aaye (D-199, D-200).
- **Kisne, kab:** owner, 2026-12-09. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-416 se Q-419 `Tay` (Q-419 Q-418 ke jawab ke baad poocha gaya). Code ka roop [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §3.11 me. Live ki field key ka kaam [OWNER_TASKS.md](OWNER_TASKS.md) OT-24.
  Code ke chhote faisle (Claude, owner ki dekh ke liye):
  1. Authenticator ka code (TOTP, RFC 6238: SHA-1, 6 ank, 30 second, aage-peeche ek kadam ki chhoot; secret 20 byte, base32; `otpauth://` link) kernel package `backend-crypto` ki nayi `totp.ts` me, `node:crypto` se, taaki uspe poora mutation chale (RT-21). Wahi code dobara nahi (SR-011): har account ka aakhri chala kadam (`lastStep`), aur naya code sirf us se aage ke kadam ka, ek conditional update se.
  2. Recovery codes: 10, har code 10 base32 akshar (`XXXXX-XXXXX` roop me dikhta hai); database me sirf code hasher ka hash (`blind` keys, purpose `recovery_code`, ref account); typed code me chhote-bade akshar, jagah aur `-` maaf; har code ek baar, conditional update se (SR-022).
  3. Sign-in ka doosra kadam: ticket pe 5 koshish; har galat code rok (D-182) me bhi ginta hai. Session `authenticator: true` ke saath khulta hai, step-up ke bina (D-185: "sign-in ke baad bhi"). Sign-in me recovery code chale to account ko security email, aur jawab me bache codes ki ginti.
  4. Step-up 5 minute ka, session pe, route `POST /api/v1/identity/step-up` (session ke path `/api/v1/identity/session` ke bahar, taaki refresh cookie wahan na jaaye, SR-027); jawab me step-up ka ant aur bache recovery codes. Step-up aur naye recovery codes ke routes ki permission `identity.authenticator.use` (scope `self`, authenticator chahiye). Naye recovery codes apna alag code maangte hain, step-up ki khidki nahi (D-185). Step-up ka galat code bhi rok (D-182) me ginta hai.
  5. Reset poora karna: pehle naye password ki jaanch (lambai aur leak, SR-013), phir email code (abhi kharch nahi), phir authenticator code ya ek recovery code, phir email code ek conditional update se kharch. Do ek saath aayein to ek hi chale. Phir us account ke saare sessions band, security email, owner ko alert aur audit. Dobara bhejna alag route nahi: wahi code wala route dobara bulaya jaata hai, aur ghante ki seemaayein (ek email ko 5, ek IP se 3) hi dobara bhejne ki ginti hain (D-488 ke chhote faisle 9 ka "3 baar" isi se).
  6. Master ke liye roles aur grants ka chhota hissa (`src/grants.ts`): `roles` (role `master` har start pe release ke baad code se likha jaata hai, ek jaisa har baar; permissions ki list code me: abhi ki saari permissions, koi "decide" wali nahi) aur `grants` (account, role, scope `global`, shuru aur khatam, kisne diya). Actor ke grants yahin se. Sub-roles, appoint ke niyam aur baaki roles ST-5 me.
  7. Command `npm run identity:master -- setup <email>`, `renew` aur `reset` (`--from <file>` live ke release user ki file ke liye, D-488). Grant khatam hone se 30 din pehle owner ko alert, identity ke roz ke job se.
  8. Setup token: 32 random byte, database me sirf SHA-256, 72 ghante (TTL), aur kis kaam ka (`masterSetup`, `authenticatorReset`; invites ST-6 me). Do routes: pehla naya secret deta hai (encrypted, har baar naya), doosra password aur pehla code le ke authenticator jodta hai aur 10 recovery codes deta hai. 5 galat code pe token khatam.
  9. Naye errors teeno 400: `IDENTITY_CODE_WRONG` ("The code is not right."), `IDENTITY_CHALLENGE_EXPIRED` (kadam ka samay ya koshish khatam, phir se shuru karo) aur `IDENTITY_SETUP_INVALID` (token chal chuka, purana ya galat). 401 nahi, kyunki app ka client 401 pe session refresh karta hai aur step-up ka galat code session nahi todta; 410 contract ke statuses me nahi.
  10. Setup ke aakhri route ki body me `app` (staff ka app): bina session ke route ko app nahi milta, aur security email me app chahiye.
  11. Reset (Master ka route aur laptop ka break-glass) ek hi transaction me: authenticator hatana, us account ke saare sessions band (`authenticatorReset`), naya setup token aur audit. Break-glass laptop pe chalta hai, to uska email ya alert nahi (laptop ka command notify ko nahi bulata); uska audit `master.reset`. Command keys ke bina chalta hai: di gayi file (laptop ki `.env.development` ya live ki file) se sirf release user aur database padhta hai, baaki keys chhod ke.
  12. Owner ke naye alerts: `identity.password.reset` aur `identity.authenticator.reset` (security box, gambhirta 2) aur `identity.master.ending` (gambhirta 1, roz IST 9 baje ka job, grant ka id key; service kai din so ke jaage to sirf pichhle poore din ka ek alert). Security email ke 5 naye kind, har ek ka apna "kya karein" sandesh (koi link nahi, D-419).

### D-492. `09-gateway` ST-3 se ST-5 (D-478 ka kadam 6) ka roop

- **Faisla:** ([tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.6, sawal Q-420 se Q-422):
  1. **Session ka tez cache identity ke andar, facade ke peeche (Q-420):** identity ka `authenticate` pehle Valkey me session ka actor dekhta hai (key identity ke prefix me, session id se, saath me token ka hash, taaki sirf wahi token chale jise identity ne khud jaancha tha). Na mile to database se, phir 60 second ka cache. Session ka band hona, step-up, authenticator reset, password reset aur allowlist (aage roles aur grants, ST-5): har jagah identity commit ke baad us session ya account ke saare sessions ka cache mitata hai. Mitana fail ho (Valkey na mile) to identity ka process agle 60 second cache chhod kar database se jaanchta hai. "Aakhri kaam" pehle jaisa: user ke kaam wali request pe minute me ek write. Gateway ka apna koi cache nahi; wo sirf facade bulata hai. D-489 ka "facade ke aage" isse "facade ke peeche" hua.
  2. **Rate limit (Q-421):** bina session ke routes (sign-in, code, refresh, sign-out, bina sign-in search) ki class IP network (IPv6 ka /64) pe, signed-in routes ki class account pe, aur upar se har IP network pe saare `/api` ki ek kul seema, minute me 600. Settings ke default: SR-008 ki misaalein; padhna signed-in account minute me 300 aur bina session IP minute me 300; payment shuru account ghante me 10; bina session ke likhne wale kaam IP minute me 120; delivery code ki class account minute me 60 (parcel pe 5 galat ki seema logistics me); uploads ki 100 MB ki seema media me; Valkey band ho to fail-open classes pe process ki apni seema har key minute me 60, aur IP network ki kul seema apni 600 hi rehti hai, process ki apni ginti se (owner, 2026-12-10: 60 pe ek hi NAT ke peeche ke saare users milkar minute me 60 hi kar paate).
  3. **Do PR (Q-422):** pehla ST-3 (identity ke cache samet); doosra ST-4 aur ST-5, pehle ke merge ke baad `origin/prerelease` se.
- **Wajah:** Claude ki salah, owner ne teeno maani. Session aur uska cache ek hi service ke paas, mitana aur padhna ek hi process me (fail hua mitana bhi pakda jaata hai), aur gateway database aur cache dono se mukt; CGNAT pe asli customers nahi rukte aur SR-008 ka "IP aur account dono" poora hota hai; ST-3 security ka sabse bhaari hissa hai aur akela review hota hai.
- **Chhode vikalp:** (1) gateway me facade ke aage (ek key pe do services, split me fail hua mitana gateway se chhupa); revoke marks aur gateway pe token ki jaanch (grants ki reads nahi bachti, signing keys gateway tak pahunchane ka naya raasta). (2) har class pe IP aur account dono ki alag seema (CGNAT pe asli customers rukte, settings dugne); sirf IP (CGNAT pe asli customers rukte, account IP badal ke seema paar karta). (3) ek PR (bada review); teen PR (1 point ke liye poora PR).
- **Kab dobara khulega:** owner khud khole; ya identity ek se zyada process ya instance me chale (tab niyam 1 ka "fail hua mitana" badlega); ya `27-operations` ST-6 ke naap me Key Value ki jagah ya ye seemaayein kam padein.
- **Kisne, kab:** owner, 2026-12-09. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-420 se Q-422 `Tay`. Code ka roop [tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.6 me; [ARCHITECTURE.md](ARCHITECTURE.md) §6 niyam 11 aur TASK 09 §5 me identity ka session cache; identity ka hissa [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §3.12 me.
  Code ke chhote faisle (Claude, owner ki dekh ke liye):
  1. **Manifest (SR-032):** boot pe contracts ke saare routes se manifest aur matcher (`createRouteMatcher`, ek baar, CR-40). Jo `/api` route manifest me nahi wo 404, galat method pe bhi 404.
  2. **App ki pehchaan (SR-035):** teen jagah se, aur teeno mile: edge ka secret (D-480), `X-Beautinique-App` header aur token ka `aud` (identity `authenticate` me app se jaanchta hai). Route ke `apps` me na ho, ya secret aur header me mel na ho, to 403.
  3. **CSRF (SR-030):** GET aur HEAD ke alawa har route pe (public sign-in samet) `Origin` usi app ka exact origin ho (`GATEWAY_APP_ORIGINS`); `Origin` na ho to bhi 403. Cookies pehle se `SameSite` (D-489). Social sign-in ke GET routes ki alag list charan 7 me.
  4. **Session:** route public na ho to access cookie (`__Host-bq_access`) ka token identity ke `authenticate` ko (`X-Activity: background` se `background`); cookie na ho, ya `invalid` ya `ended`, to 401; identity na mile to 503 (fail-closed, D-489). Public route pe session nahi jaancha jaata. Live ke bundle me actor request ke saath rehta hai aur services ka `actorOf` use padhta hai; laptop ke split me gateway actor ko ek signed andar ke header me bhejta hai (facades wali signing key, SR-071), aur service ka process sirf sahi signature pe maanta hai. Bahar se aaya waisa header edge pe hi hat-ta hai.
  5. **App ka version (426):** `X-App-Version` `MAJOR.MINOR.PATCH`; har app ka kam se kam version ek setting (`gateway.appVersion.minimum`, default sab `0.0.0`, jab tak Master ki settings na aayein); header na ho ya galat roop ka ho to bhi 426. Delivery ke sync route ki chhoot us route ke saath (charan 9).
  6. **Cache aur errors:** personal jawab pe `private, no-store` aur public GET pe `public, max-age` kit pehle se deta hai, cookie wala jawab hamesha `private, no-store` (D-489); gateway ke tests ise poore raaste pe jaanchte hain. Handler ko `AbortSignal` (D-480 se baaki): kit ke `HandlerContext` me `signal`, jo jawab pehle chala jaaye (gateway ki 30 second ki deadline) ya client chala jaaye to abort hota hai.
  7. **ST-4:** route ki class se kit ka `createRateLimiter` (Valkey ka counter), keys niyam 2 ke hisaab se; IP wali ginti session ki jaanch se pehle, account wali uske baad.
  8. **ST-5:** jawab poora hone pe logs ki line (`logs.append`): route ka template (manifest se), status, samay, IP, app, account, browser ka chhota roop (80 akshar tak, apna chhota parser, naya dependency nahi), error code aur `background`. Bina secret ke ruke requests `rejected`, `/wake` ki ping `wake`; `/health` ki line nahi.
  9. **Jaanch:** kernel (`backend-server-kit`, `shared-contracts`) ki badli lines pe `mutation:changed`; gateway ke pehre aur identity ke cache ki badli lines (permissions aur session ka hissa) ki mutation bhi copy me.
  10. **ST-4 aur ST-5 ka code (Claude):** network ki ginti manifest ke 404 se pehle (anjaan raaston ki bauchhar bhi gine); kul seema `read` class ki tarah fail-open; line ka route manifest ka template ya `/*`, error code jawab ki body se, client ke jaane pe 499; Brave aur Vivaldi Chrome dikhte hain (unka User-Agent Chrome jaisa). Poora roop [tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.6 niyam 6 aur 7.

### D-493. `04-logs` ST-2, ST-3 aur ST-5 ka roop

- **Faisla:** ([tasks/04-logs/TASK.md](tasks/04-logs/TASK.md) §3, sawal Q-423 se Q-426):
  1. **Logs padhna (Q-423):** route audit me (`audit.request_logs.list`, Master app), permission `logs.requests.read` (authenticator aur taaza step-up, sub-role nahi; D-402 ka `logs.read` naam ke niyam se teen hisson me). Audit pehle apni padhne ki entry likhta hai (wajah, filters sirf naam se), phir logs ke facade `requestLines` se padhta hai; calls ek hi taraf (audit → logs). `from` aur `to` zaroori, khidki 24 ghante tak; request id us khidki ke andar; page 100 lines, sabse nayi pehle, ek page me 200 chunks tak, phir `next`.
  2. **Server ki errors (Q-424):** `backend-logger` ka `onError` hook har `error` aur `fatal` line ka saaf error deta hai; har process ki ek tally fingerprint se (type, code, saaf message bina ids aur numbers, stack ke pehle 5 frame bina line; SHA-256 ke 16 hex), aur 60 second pe ek call logs ke `recordErrors` ko. Logs har fingerprint aur khidki ka ek record `insert` karta hai (`errors`, 90 din). Pehli baar dikha fingerprint `logs.error.new` (ops box, gambhirta 2). Khidki me 200 se zyada fingerprint pe baaki ek `overflow` ginti.
  3. **Apps ki errors (Q-425):** ek public route `logs.client_errors.create` saare apps ke liye, strict body, contract me 4 KB ki seema (upar 413), rate limit class `client-error` (IP network pe minute me 30), ek page load se 10 (baaki chhode, 204), ghante me apps ke 20 fingerprint (baaki ek `overflow` ginti, bina text). App ka naam `X-Beautinique-App` se. CSP ki violation app ke `securitypolicyviolation` event se isi route pe.
  4. **Ops snapshot (Q-426):** har 60 second process (RSS, heap, event loop), composition root ke probes (gateway ke chalte requests aur ghante ke bheje bytes, Valkey ki memory aur connections) aur 5 minute ke 5xx ka hissa. Seema paar pe ek alert `logs.ops.threshold` (gambhirta 2), wapas aane pe `resolveAlert`; bytes mahine ki bandwidth ke din ke hisse ke 3 guna se tez to `logs.bandwidth.fast` (gambhirta 1). Har process ka ghante ka record (`ops_hours`, 30 din); naye IST din ki pehli snapshot pichhle din ka saar ek baar (`ops_daily`, din pe unique) aur `logs.day.summary` (gambhirta 3).
- **Wajah:** Claude ki salah, owner ne chaaron maani. Calls ka graph bina chakkar rehta hai aur padhne ki entry padhne se pehle; logs ka DB user sirf `insert` aur `find` rehta hai (D-400); baadh me bhi ek process ek minute me ek call aur har fingerprint ek record; SR-099 ki "4 KB se bada 413" poori; sota server bhi din ka saar nahi khota.
- **Chhode vikalp:** (1) route logs me aur entry ek hook se (chhupi chakkar wali call); entry logs ke apne database me (D-402 toot-ta). (2) har error pe turant call (baadh pe bojh); sirf stdout (khabar aur saar nahi). (3) seema handler me (413 ki jagah 400); CSP ka alag khula route. (4) har snapshot ek record (jagah); sirf memory (saar kho jaata).
- **Kab dobara khulega:** owner khud khole; ya logs ke cluster ki jagah 70% paar kare (§10.8 niyam 7); ya Master ki settings aane pe seemaayein settings banein.
- **Kisne, kab:** owner, 2026-12-10. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-423 se Q-426 `Tay`. Code ka roop [tasks/04-logs/TASK.md](tasks/04-logs/TASK.md) §3.2, §3.3, §3.5 aur §5 me; [ARCHITECTURE.md](ARCHITECTURE.md) §2.3 me audit → logs ki call `requestLines` aur har process → logs ki `recordErrors`. Live pe naye collections ke liye logs ka release owner ka kaam [OWNER_TASKS.md](OWNER_TASKS.md) OT-25.
  Code ke chhote faisle (Claude, owner ki dekh ke liye):
  1. **Kernel:** `shared-contracts` me route ki apni body ki seema (`bodyLimitBytes`, 100 KB se kam hi) aur rate limit class `client-error`; `backend-server-kit` me handler ko request ka app (`X-Beautinique-App`, list me ho tabhi); `backend-logger` me `onError`.
  2. **Fingerprint:** message pehle mask (SR-077), phir ids (UUID, 12+ hex) aur numbers hate; isliye ek hi bug alag email ya order id ke saath ek hi fingerprint.
  3. **Padhna:** chunk ka `startAt` khidki se ek ghante pehle tak dekha jaata hai (chunk ki umar); line 0 wala cursor apne chunk ko dobara nahi padhta.
  4. **Ops:** event loop ki der minute ki ausat (1 minute tak 500 ms ka niyam); 5xx ka hissa kam se kam 50 requests pe; Valkey ka hissa sirf jab uski memory ki seema set ho.
  5. **Bacha (ST-3):** queue ki gehrai, sabse purane outbox event ki umar, dead letters ki ginti aur DB pool ka intezaar ke probes ke liye `backend-events` me ginti ka API aur har service ka apna probe chahiye; dead letter aur fail jobs ke alert pehle se jaate hain (D-483).

### D-494. `04-logs` ST-3 ke bache probes ka roop

- **Faisla:** ([tasks/04-logs/TASK.md](tasks/04-logs/TASK.md) §3.3, sawal Q-427 aur Q-428):
  1. **Naap ka roop (Q-427):** har service apna probe deti hai (sabse purane pending outbox event ki umar, bina suljhe dead letters ki ginti, DB pool ka intezaar), aur process ki job queues har queue ki gehrai. Seema ki jaanch har service ya queue pe alag: alert ki key `<naap>:<service ya queue>` aur details me uska naam, to har ek ka apna alert aur apna "theek". `ops_hours` aur din ka saar process ka ek number: umar aur intezaar me sabse bada, dead letters aur gehrai ka jod. Laptop ke split mode me (har service alag process) ye naap nahi; live bundle mode me sab.
  2. **Pool aur queue (Q-428):** pool: MongoDB driver ke checkout ka samay (naya connection banana samet), pichhle minute ka sabse lamba, sirf jo connection mila. Queue: waiting, prioritized, delayed aur active jobs ki ginti. Seemaayein code ke default: pool 1,000 ms aur queue 100 jobs; paar pe `logs.ops.threshold` (gambhirta 2) aur wapas pe "theek".
- **Wajah:** Claude ki salah, owner ne dono maani. Alert se hi pata chalta hai kaunsi service ya queue atki, aur free cluster pe records chhote rehte hain; sabse lamba intezaar wo bheed dikhata hai jo ausat me chhup jaati.
- **Chhode vikalp:** (1) sab process ka ek (alert se service nahi dikhti); har service ka alag record bhi (jagah). (2) bina seema (bheed sirf din ke saar me); pool ka ausat (lamba intezaar chhupta).
- **Kab dobara khulega:** owner khud khole; ya asli traffic me ye seemaayein galat alert dein; ya Master ki settings aane pe seemaayein settings banein.
- **Kisne, kab:** owner, 2026-12-10. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-427 aur Q-428 `Tay`. Code ka roop [tasks/04-logs/TASK.md](tasks/04-logs/TASK.md) §3.3 niyam 4 me; [ARCHITECTURE.md](ARCHITECTURE.md) §8 niyam 8 me pool aur queue ki misaal seemaayein. D-493 ke Asar ka bacha hissa (5) isse poora. Naye API [tasks/02-platform/TASK.md](tasks/02-platform/TASK.md) §3.7 se §3.9 me. Code ke chhote faisle (PR #166 se `prerelease` me, `0d70a1c`): (1) outbox me naya partial index `occurredAt_pending` (`pendingCount > 0`), taaki sabse purana event bina memory ke sort ke mile (query plan ka pehra); identity apna schema boot pe release karti hai, to index khud lagta hai. (2) Har probe aur part saath-saath, har ek 5 second tak (`PROBE_TIMEOUT_MS`); fail ya der ho to us snapshot me wo naap nahi, log me, baaki naap chalte hain. (3) Alert ki details me aadhi value (jaise 5xx ka 2.5%) text me, poori number me: notify ki details sirf poore number ya text leti hain, to D-493 ke 5xx alert aur din ke saar ka aadha number notify mana karta; isi branch me theek (`detailOf`). (4) Gateway ke bundle me composition root har module ka probe (`moduleParts`) aur process ki queues (`queueParts`) logs ko deta hai, aur har snapshot pe naye sire se padhta hai.

### D-495. `06-media` charan 1 ka roop

- **Faisla:** ([tasks/06-media/TASK.md](tasks/06-media/TASK.md), sawal Q-429 se Q-434):
  1. **PR aur live (Q-429):** teen PR, har ek pichhle ke merge ke baad `origin/prerelease` se: (1) ST-1 aur ST-2 (dhaancha, `assets` ka record aur halat, facade, maqsad ki table, type bytes se, size aur din ki seema), laptop ke adapters ke saath aur sirf laptop ke split me; (2) ST-3 aur ST-4 (Cloudinary aur B2 ke asli adapters, private images ka server pe encode), media isi PR se live ke bundle aur `render.yaml` me, aur owner ke kaam iske merge se pehle; (3) ST-5 (roz aur hafte ke jobs).
  2. **Encode ki library (Q-430):** private images ka dobara encode aur EXIF hatana `sharp` (libvips) se: pixels ki seema misaal 24 MP (`limitInputPixels`), cache band, ek thread, orientation pehle lagu; `heavy` queue, concurrency 1. Memory ka asli naap Docker ki 512 MB seema pe, code ke waqt.
  3. **Laptop (Q-431):** `infra/compose.yaml` me local S3 container (profile `media`). Private files usi pe presigned PUT aur GET se (B2 jaisa raasta); public images ke liye media ka `local` provider: Cloudinary jaisa signed form upload media ke laptop wale route pe, file usi container ke alag bucket me, bina encode ke. Adapter env `MEDIA_PROVIDER` se chunta hai (`local` ya `live`); live ka config `local` mana karta hai. Media ke int tests isi container pe.
  4. **Din ki seema (Q-432):** aam account (customer, delivery partner, staff) din me 30 files ya 100 MB; seller ke product images ke maqsad pe seller account din me 300 files ya 500 MB. Dono settings me (misaal), IST ke din se, ginti media me account ke hisaab se (SR-008 ka jod).
  5. **Khabar (Q-433):** R1 me Cloudinary ki khabar (upload notification) ka route nahi. `ready` sirf pushti pe, provider se poochh ke (asli type aur size ke saath); bina pushti wali upload 24 ghante me roz ke job se saaf, aur hafte ka milaan anjaan file pakadta hai. Port ka `verifyNotification` aage ke liye rehta hai; khabar zaroorat pe judti hai, signature jaanch ke hi (SR-096).
  6. **Adapters (Q-434):** Cloudinary aur B2 (S3 API) ke adapters media ke apne chhote code se, Node ke `crypto` aur `fetch` se: Cloudinary ki SHA-256 signature aur REST calls; S3 ki Signature Version 4 (URL ka presign aur header ka sign), AWS ke diye test vectors aur local S3 container pe tests ke saath. Provider ka koi SDK nahi.
- **Wajah:** Claude ki salah, owner ne chhaon maani. PR 3, 6 aur 2 points ke, dono providers ek saath review hote hain aur encode ki memory live me jaldi dikhti hai (D-478 ki wajah). `sharp` sabse kam memory aur samay leta hai. Laptop pe browser se asli upload chalta hai, fakes production ke raaste se door rehte hain (D-471, RT-11), aur S3 ka apna code asli S3 server pe jaancha jaata hai. Seller ka catalog banana nahi atakta. Ek bahar ka darwaza kam. Memory aur dependencies kam.
- **Chhode vikalp:** (1) chaar PR (zyada sync, live ka config do baar); live teesre PR se (risk der se). (2) WASM codecs ya poora JavaScript (poora bitmap memory me, dheema). (3) `testing` ke fakes laptop ke `main.ts` me (D-471 (2) aur RT-11 tootte, browser se upload nahi); laptop pe asli dev accounts (internet, credits, laptop pe asli keys). (4) sabke liye 30 files ya 100 MB (seller dheema); har maqsad ki apni seema (settings bahut). (5) khabar ka route R1 me (naya public route, sote server pe der). (6) official SDKs (memory aur dependency ka bojh); mila-jula.
- **Kab dobara khulega:** owner khud khole; ya `sharp` ki memory 512 MB me na baithe; ya asli traffic me seemaayein galat nikle; ya local S3 container aur B2 ke bartaav me farak mile; ya khabar ki zaroorat ho (jaise async kaam).
- **Kisne, kab:** owner, 2026-12-10. **Nishaan:** Salah maani.
- **Owner ka jod (Q-435, 2026-12-10):** niyam 2 me: private image ki rakhi copy ki lambi side 3200 px tak (`fit: inside`, chhoti image kabhi badi nahi), apne hi type me aur bina metadata; input ki seema pehle jaisi 24 MP. Wajah: 512 MB ke naap me 24 MP ki ghoomi photo ka poore size pe encode memory +227 MB tak badhata hai, 3200 px pe +81 MB, aur dastavez ya nuksaan ki photo phir bhi padhne layak. Chhode: 4096 px (+120 MB), poora size 12 MP ki seema ke saath (user ko mana, memory phir bhi zyada), poora size 24 MP (OOM ka khatra, R-007). Kimat: 3200 px se badi photo ki bahut baareek likhawat rakhi copy me nahi rehti. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-429 se Q-435 `Tay`. Roop [tasks/06-media/TASK.md](tasks/06-media/TASK.md) §3 aur §10 me; laptop ka niyam [OPERATIONS.md](OPERATIONS.md) §1 niyam 8 me; SR-008 me seller ke product images ki seema ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)); live ke kaam (media ka Atlas cluster, Cloudinary, B2 ka bucket aur chaabi) [OWNER_TASKS.md](OWNER_TASKS.md) OT-26 me, doosre PR ke merge se pehle. Pehla PR (ST-1 aur ST-2) PR #167 se `prerelease` me (`648cfca`). Code ke chhote faisle (pehla PR): (1) maqsad ki table `shared-contracts` ke `MEDIA_PURPOSES` me (`defineMediaPurpose`: naam maalik se shuru, public sirf images, seller ki seema sirf public maqsad pe); har maalik module apne PR me apna maqsad jodta hai, abhi koi nahi. (2) Din ki ginti `upload_days` me, upload sign hote hi, ek hi shart wale upsert se (ek saath aaye uploads aakhri jagah pe dono nahi nikalte); bytes ki seema ki setting 1 GB tak. (3) Asset id 22 akshar base64url (random); public file ka provider id wahi, private ka key `<folder>/<asset id>`. (4) Doosre maqsad ya doosre account ki file "nahi mili" (404), taaki kuch na bataye (AC-MEDIA-3); ek record se judi file doosre record se nahi judti (409). (5) Private file ka SHA-256 pushti pe (SR-055); public me `null`. (6) Provider band ho to 503 aur `Retry-After` 30 second; record `uploaded` hi rehta hai. (7) Pehle PR me media ka production boot band (sirf `local` adapter hai). (8) Local S3 container Garage hai (v2.3.0 se ek node aur pehli start pe bucket aur chaabi khud); public images ka "alag bucket" `<bucket>-public`, jise media start pe banata hai, aur kanooni rok ka `<bucket>-hold`. (9) `local` provider ka "laptop wala route" media ke process ka apna listener `127.0.0.1:8015` hai, gateway se nahi: kit ka router sirf contract wale JSON routes leta hai (CR-12), aur ye route Cloudinary ke server ki jagah hai; form media ka apna multipart parser padhta hai. (10) Gateway media ko sirf split me jodta hai (`splitOnly`); env ka pehra media ki keys ko `NOT_LIVE_YET` se `render.yaml` aur table se bahar rakhta hai, doosre PR tak. (11) Naam wale transformations `MEDIA_TRANSFORMATIONS` me, ST-3 tak khaali. (12) SigV4 AWS ke paanch test vectors aur Garage pe jaancha; ek farak dikha: samay ke baad ka presigned URL Garage 400 se mana karta hai, S3 aur B2 403 se (dono mana; isliye D-495 dobara nahi khulta). Code ke chhote faisle (doosra PR, ST-3 aur ST-4, branch pe): (13) Dikhane ke URL Cloudinary ke signed URL (`s--SIG--`), to Strict Transformations chalu rehte aur console me named transformations nahi banane padte; naam wale transformations `fit-160` se `fit-1920` (DS-7.4), har ek `c_limit` aur `f_auto,q_auto`. (14) Upload pe hi transformation `c_limit,h_2048,w_2048,q_90,f_webp/fl_force_strip` (D-496; Cloudinary ka upload `format` sirf us type ko badalta jo `allowed_formats` me nahi, aur use andar aane deta (jaise GIF); isliye WebP incoming transformation ke `f_webp` se, test mode ke din jaancha): public image lambi side 2048 px tak, quality 90, bina metadata, aur WebP me; pushti me Cloudinary ka rakha type `webp` hi maana jaata (`publicKeptType`), laptop ka `local` provider file waise hi rakhta. Cloudinary har upload pe size ki seema nahi leta, to bytes ki seema pushti pe media jaanchta hai. (15) Upload ki signature SHA-256; Cloudinary ka seedha REST ise maanta hai ya nahi, ye test mode ke din (OT-26). (16) Live pe media koi bucket, CORS ya listener nahi banata: B2 ki chaabi sirf ek bucket ki hai (bucket banana aur CORS lagana `writeBuckets` maangte), to private bucket, uski CORS aur lifecycle ("sirf aakhri version") owner lagata hai (OT-26); kanooni rok ka bucket live pe ST-7 tak nahi. (17) Encode `heavy` queue ke job se, pushti ke baad; record `uploaded` rehta hai jab tak encode na ho (`encodeAt`), aur khoya job agli pushti ya media ka ticker dobara queue karta hai (R-010). JPEG bina `mozjpeg`. (18) Cloudinary ki Admin API (pushti, list) free plan pe ghante me 500 calls; 420 aur 429, aur B2 ka 429 bhi, `unavailable` (503) hai. (19) Production me sirf `MEDIA_PROVIDER=live`; `local` me Cloudinary ki keys `local-` se shuru, `live` me apne roop me aur B2 ka address `https`. (20) 512 MB ka naap (2026-12-10, Docker, `--max-old-space-size=256`): 24 MP JPEG ka poore size pe encode memory +157 MB (seedhi photo) se +227 MB (ghoomi hui) tak badhata hai, aur 0.1 CPU pe ~40 second leta hai; ye niyam 2 ka "512 MB me na baithe" wala khatra tha, isliye sawal Q-435; owner ne 3200 px chuna (upar "Owner ka jod"), aur `encode.ts` ka `KEPT_LONG_SIDE`. (21) Test mode ka din (2026-12-10, OT-26 (5c); laptop pe `npm run live:check -w @beautinique/service-media`, asli Cloudinary aur ek din ka B2 bucket `bq-media-test`, browser se upload): SHA-256 wala signed upload Cloudinary ne liya; rakhi image WebP, 2048 px tak, seedhi aur bina EXIF, XMP, IPTC; signed `fit-640` khula; Strict transformations me bina signature nayi transformation, badle signature se naya size (`fit-160`) aur bina signature asal image teeno 401; B2 pe browser ka presigned PUT aur GET CORS se paas, pushti ke baad encode (bina metadata, 2400x3200, seedhi) aur `inline` disposition wala GET chala. Farak sirf ek: signed `format=webp` se Cloudinary ne JPEG waisa hi rakha aur pushti ne use `rejected` kiya; code me WebP ab `f_webp` se (note 14), phir sab jaanch paas aur GIF 400 se ruka. Cloudinary ka ek aur bartaav: ek baar bana size badle signature se bhi khulta (Strict sirf naye size rokta), jo public images ke liye theek hai. Isliye D-495 dobara nahi khula. (22) Doosra PR (ST-3 aur ST-4) PR #168 merge (`c892b0f`) se `prerelease` me.

### D-496. Cloudinary pe images WebP me, aur Customer app ke Home ka video wala carousel

- **Faisla:** (sawal Q-436 se Q-439, aur owner ki baat 2026-12-10):
  1. **Images ka format (Q-436):** Cloudinary har public image upload pe hi WebP me badal ke rakhta hai (upload ke incoming transformation ka `f_webp`), lambi side 2048 px tak, ek oonchi quality (90) aur bina metadata. Aane wale formats wahi (JPEG, PNG, WebP), jinhe Cloudinary `allowed_formats` se jaanchta hai. Dikhana pehle jaisa `f_auto,q_auto` (browser ko AVIF ya WebP).
  2. **Home carousel ka video (Q-437):** Customer app ke Home (landing page) pe ek carousel, jisme ek video aur images. Video Cloudinary pe public, media ke raaste: media me storefront ka public maqsad jisme video bhi (MP4, MOV). Dikhana dono tarah: MP4 (`f_auto,q_auto`, do size) aur HLS (m3u8, `sp_auto`). Poster usi video ke ek frame se; video tabhi load ho jab uski slide dikhe, pehle poster; data saver ya "reduce motion" pe sirf poster. D-420 aur SR-096 me video ka jod.
  3. **Carousel ka chalna (Q-438):** carousel apne aap aage badhta hai (misaal har 6 second; video wali slide pe video khatam hone pe agli). Swipe, teer aur dots bhi; hover, focus ya touch pe rukta hai; pause ka button (WCAG 2.2.2). Video bina awaaz aur loop me. D-473 ka "apne aap chalne wala carousel nahi" Home ke is carousel ke liye badla.
  4. **Data aur link (owner):** carousel ka data API se aata hai, app me likha nahi. Har slide, video ho ya image, dabane layak hai aur products ki list ya kisi product ke detail page pe le jaati hai.
  5. **Slides kaun badle (Q-439):** R1 me Master app ki chhoti "Home carousel" screen: slide (video ya image, media ke upload se), alt text, link (ek product, ya products ki list: category, brand ya search), kram, chalu ya band, kab se kab tak (IST). Data `11-catalog` me, jo Home ka API bhi deta hai; har badlav audit me. Link sirf app ke andar, bahar ka koi URL nahi; hata ya band product wali slide apne aap chhupti hai. R2 me ye kaam Growth Studio ke Storefront Merchandiser ke paas bhi, unhi routes se.
- **Wajah:** owner: Cloudinary pe jagah kam lage (WebP); Home pe video aur images se dukaan ki pehchaan; HLS se dheemi network pe video rukta nahi, quality ghat jaati hai; apne aap chalne se har slide dikhti hai; data API se, taaki slides bina deploy ke badlein; slides Master app se, kyunki R1 me marketing ki team nahi (Marketing Head shuru me Master ka alag account, D-047) aur R2 me Growth Studio wahi API leta hai (Claude ki salah, owner ne maani).
- **Chhode vikalp:** (1) jo aaya wahi format rakhna (Claude ki salah: do baar compression nahi); hamesha `f_webp`. (2) sirf MP4 (Claude ki salah) ya sirf HLS; Customer app ki static file (Vercel); B2 aur Cloudflare; YouTube ya Vimeo. (3) user khud chalaye (Claude ki salah); carousel ki jagah ek hero video aur images ki row. (4) Growth Studio ka banners wala hissa R1 me; slides ek seed file se.
- **Kab dobara khulega:** owner khud khole; ya Cloudinary ke mahine ke credits 25 ke paas pahunchein (video ka bandwidth); ya test mode ke din WebP ka upload, video ka signed URL, Strict Transformations ya free plan pe `sp_auto` na chale; ya carousel se accessibility ya dhyan bhatakne ki shikayat aaye.
- **Kisne, kab:** owner, 2026-12-10. **Nishaan:** Q-436 aur Q-438 pe salah nahi maani (owner ka apna chunaav); Q-437 pe salah ke saath owner ka jod (HLS); Q-439 pe salah maani; data aur link owner ke.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-436 se Q-439 `Tay`. D-473 aur D-420 me badlav ki line; SR-096 me Home carousel ka video ([security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md)). [tasks/06-media/TASK.md](tasks/06-media/TASK.md) §3.1, §3.2, §3.7 niyam 8 aur naya ST-8 (Home carousel ka video, charan 5, M); [tasks/16-app-customer/TASK.md](tasks/16-app-customer/TASK.md) §3 niyam 3 me carousel; [PROJECT_PLAN.md](PROJECT_PLAN.md) me `06-media` 16 points aur charan 5 me `06`; [OWNER_TASKS.md](OWNER_TASKS.md) OT-26 ke test mode ke din me WebP ki jaanch. Code (media ka doosra PR, branch pe): upload ka transformation `c_limit,h_2048,w_2048,q_90,f_webp/fl_force_strip` (Cloudinary ka upload `format` sirf us type ko badalta jo `allowed_formats` me nahi, aur use andar aane deta (jaise GIF); isliye WebP incoming transformation ke `f_webp` se; test mode ka din, D-495 note 21; PR #168 merge (`c892b0f`)), aur pushti me Cloudinary ka rakha type `webp` hi maana jaata (`publicKeptType`; aane wale type ki jaanch Cloudinary ki); laptop ka `local` provider file waise hi rakhta, to wahan type maqsad se jaancha jaata. Slides (Q-439): [tasks/11-catalog/TASK.md](tasks/11-catalog/TASK.md) §3.2 niyam 7, §5 me `home_slides`, §6 aur naya ST-12 (charan 5, M); [tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) §3 niyam 12 aur naya ST-12 (charan 5, M); [tasks/25-app-growth-studio/TASK.md](tasks/25-app-growth-studio/TASK.md) §3 niyam 3; [PROJECT_PLAN.md](PROJECT_PLAN.md) me 4 points aur, charan 5 me `20`.

### D-497. `06-media` ST-5 ka roop: maqsad ka samay, hafte ka milaan aur mitti file ka record

- **Faisla:** ([tasks/06-media/TASK.md](tasks/06-media/TASK.md) §3.4, sawal Q-440 se Q-442):
  1. **Maqsad ka samay (Q-440):** maamla band hone pe maalik service media ke facade se mitne ki tareekh deti hai (record, maqsad, ya kuch `assetId`). Media us record ki judi files pe ye tareekh likhta hai; tareekh aaj ki ya beeti ho to file turant `deleting` me. Din maalik service ki settings me (jaise D-191 ke 180 din, misaal). Maamla dobara khule to maalik service nayi tareekh ya "abhi nahi" deti hai, aur aakhri baat chalti hai. Media ka ek roz ka job beeti tareekh wali files mitata hai aur ginti log karta hai (SR-065). Badli hui file (§3.4 niyam 3) bhi isi raaste se, aaj ki tareekh ke saath.
  2. **Hafte ke milaan me anjaan file (Q-441):** pehle milaan me anjaan file (provider pe hai, par record nahi, ya record mitti file ka) pe nishaan aur owner ko alert me ginti; agle milaan me bhi anjaan ho to file mitti hai. Ek milaan me anjaan files seema (misaal 50, setting) se zyada hon to us baar kuch nahi mitta, sirf alert (restore ya galat config ka shak). Gayab file (record hai, file nahi) pe alert; record waisa hi rehta hai.
  3. **Mitti file ka record (Q-442):** file mitte hi record se account ka link aur hash hat-te hain; `deleted` record (maalik, maqsad, kab bana, kab mita) misaal 30 din rehta hai, phir record bhi delete. ST-7 me rok wale maqsadon ke record ki band copy usse pehle.
- **Wajah:** Claude ki salah, owner ne teeno maani. Samay ka niyam aur uska nateeja wahin rehta hai jahan maamla hai, media sabke liye ek jaisa rehta hai, aur mitane ka ek hi job aur ek hi log. Restore ya galat config ke baad asli files ek hafte tak bachti hain, aur seema bade nuksaan ko rokti hai. Personal data turant hat-ta hai, maalik service ko saaf jawab ("mit gayi") milta hai, aur collection hamesha nahi badhta.
- **Chhode vikalp:** (1) maqsad me din aur maalik sirf "band" kahe (din contracts me, nateeje wale samay ke liye maqsad badhte); har maalik service khud mitaye (paanch roz ke job, log bikhra). (2) anjaan file turant mitana (restore ke baad asli files ka nuksaan); sirf alert (haath ka kaam, bhoole to file hamesha). (3) record file ke saath turant delete ("mit gayi" aur "thi hi nahi" ek jaise); `deleted` record hamesha.
- **Kab dobara khulega:** owner khud khole; ya koi maalik module tareekh dene ke is raaste me na baithe; ya milaan me anjaan files aksar milein; ya ST-7 ki kanooni rok record ka alag samay maange.
- **Kisne, kab:** owner, 2026-12-10. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-440 se Q-442 `Tay`. Roop [tasks/06-media/TASK.md](tasks/06-media/TASK.md) §3.4, §5 aur §6 me. Teesra PR #170 se `prerelease` me (`e35b993`). Code ke chhote faisle: (1) facade ka `setDeleteAt` (maqsad, record, 100 tak `assetId` ya koi nahi, tareekh ya `null`), sirf `attached` files pe; (2) roz ka job `media.retention.daily` 03:00 IST aur hafte ka `media.match.weekly` shanivar ke din ka (ravivar 04:00 IST), dono platform ke `dailyJob` se aur sirf aakhri poore IST din pe; (3) ek run me 500 files, aur mitti files ka record ek hi `updateMany` se (beech me provider band ho to ab tak ki files bhi `deleted` likhi jaati hain); (4) 24 ghante "bina badlav" se (`updatedAt`), aur `rejected` record bhi 24 ghante baad `deleted`; (5) nishaan `unknown_files` (`tech`) me; setting `media.match.unknownMax` `shared-contracts` me (npm ka republish baaki); (6) naye alerts `media.match.unknown` (ops, gambhirta 2), `media.match.tooMany` aur `media.match.missing` (ops, gambhirta 1), notify ke `raiseAlert` se: media ab notify ko bulata hai (`calls`, gateway ka `facades`).

### D-498. `03-frontend-kit` ST-5 se ST-9 ka roop

- **Faisla:** ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md), sawal Q-443 se Q-448):
  1. **PR aur kram (Q-443):** teen PR, har ek pichhle ke merge ke baad `origin/prerelease` se: (1) ST-5 aur ST-6 (`frontend-components` aur `frontend-forms`); (2) ST-7 aur ST-9 (`frontend-app-shell` aur `frontend-authz`); (3) ST-8 (`frontend-auth-ui`).
  2. **ST-5 ke components aur CR-25 (Q-444):** sirf sign-in aur dhaanche ke 18 components: Button (paanch roop, teen height, loading), IconButton (label zaroori, AC-FRONTEND-KIT-5), Link, Badge, Tooltip, Divider; TextField, PasswordField, CodeInput; Dialog, Sheet (side), Popover, Menu, Toast; Skeleton, Spinner, ProgressBar aur Alert. Saath me `UiProvider`: motion ka `LazyMotion` (features ka alag chunk, pehli animation pe), app parivaar ka motion preset, aur React Router ke links react-aria ke saath. Playground me do mock screens, staff ka sign-in aur Master ka dhaancha, asli browser me; CR-25 ki "screen" yahi hain, aur `20` ST-1 inhe asli screen me lagata hai. Master ki aage ki screens ka naya component (jaise Switch, Tabs, DescriptionList) pehle Master app me bane, phir package me; niyam 9 ke saat components isi PR me.
  3. **Variants aur `className` (Q-445):** `tailwind-variants` aur `tailwind-merge`. Merge ka config `frontend-styles` ke tokens se banta hai (rang, layers, durations, easings, sizes), aur ek test har token utility ka takraav jaanchta hai. Takraav pe bahar ki class jeetti hai, baaki dono rehti hain (CR-31).
  4. **Session aur permissions (Q-446):** identity ka naya `GET` route (id `identity.session.current`): account id, email, app, us app ki permissions (account ke grants ke roles se, har naam ek baar), `stepUpUntil`, aur session ka bina kaam wala aur aakhri samay. Nayi permission `identity.session.read` (scope `self`, authenticator nahi), har role me. App jaagne ke baad pehli call yahi karta hai: 401 pe client ka refresh, wo bhi fail to sign-in (D-477). Route ST-8 ke saath banta hai (identity me handler aur test; `shared-contracts` ka minor badlav, pehle se baaki republish me). Jawab sirf memory me (TanStack Query), storage me kabhi nahi.
  5. **ST-8 charan 1 me (Q-447):** sirf staff ke raaste: sign-in ke do kadam, pehli baar setup (password, authenticator ka QR aur pehla code, recovery codes ek baar dikhana aur "I saved them" ke baad aage), password reset, StepUpDialog (DS-10.2), naye recovery codes, sign-out aur session. Naye subtask: ST-17 seller ka sign-up aur sign-in (charan 4, S 1), aur ST-18 customer ka sign-up (18+ aur consents) aur sign-in ke teen raaste (charan 7, M 2). Module 41 se 44 points.
  6. **Authenticator ka QR (Q-448):** client pe `qrcode.react` ka `QRCodeSVG`, sirf setup ki screen ke alag chunk me; saath me secret chaar-chaar akshar ke group me copy button ke saath, phone pe "Open in authenticator app" (`otpauth://`), aur QR ka text alternative.
  7. **Owner ka jod (2026-12-11, pehle PR ke code ke baad):** Button me gradient ka roop; har component ekdum premium (buttons, inputs aur OTP samet); OTP har ank ke apne box me; theme ka ek hi icon button (`ThemeToggle`): sirf Dark aur Light, har click pe doosra, aur icon usi theme ka (Asar 25 me aakhri roop).
  8. **`frontend-authz` aur mutation (owner, 2026-12-11):** RULES RT-21 (b) ke "permissions ke code" me `frontend-authz` nahi gina jaata; uske tests unit aur asli browser ke, mutation nahi. Server ke permissions ke code pe mutation pehle jaisa.
  9. **Owner ka doosra jod (2026-12-11, pehle PR ke code ke baad):** saat aur components isi pehle PR me: Checkbox, Radio (`RadioGroup`, list aur cards), Select (ek ya kai), ComboBox (search ke saath), DatePicker (aur `DateRangePicker`), ColorPicker aur HierarchySelect (categories jaisa ped). Inke liye niyam 2 ki "pehle Master app me" wali shart nahi: inki CR-25 wali screen bhi playground hai, asli browser me, aur `frontend-forms` me har ek ka form field.
- **Wajah:** Claude ki salah, owner ne chhaon maani. Saath review hone wale hisse ek PR me, aur auth-ui aakhir me jab uske neeche ke packages merge ho chuke hon. Har component ki ek asli jagah, to API andaze se nahi, aur D-478 ka kram bana rehta hai. Bahar se style badalna bharose ka (CR-31) aur kai hisson wale overlays me kam code. Ek chhota route session, account menu, authz aur IdleWarning ko asli data deta hai, aur faisla phir bhi server ka (CR-29). Har screen apne asli route ke saath banti hai. QR ki library chhoti aur bina dependency, aur HTML seedha daalne ki zaroorat nahi. Niyam 8 Claude ki salah, owner ne maani: permission ka faisla hamesha server ka (CR-29), UI sirf chhupata hai, to UI ki galti se data ya paise ka nuksaan nahi hota. Niyam 9 owner ne khud chuna: Master ki screens ko ye components taiyaar aur ek hi premium roop me milte hain, aur har ek playground me asli browser me jaancha jaata hai.
- **Chhode vikalp:** (1) paanch PR (paanch baar sync); do PR (9 points ka doosra PR). (2) DS-6.2 ki poori list abhi (andaze ki API, CR-25 tootta); pehle Master app (kaam do baar, D-478 badalta). (3) `class-variance-authority`, `clsx` aur `tailwind-merge` (slots nahi); apna `cx` bina merge library (bahar ka style bharose ka nahi). (4) sign-in ke jawab me permissions (reload pe dobara sign-in); charan 1 me koi route nahi (account menu, session aur authz bina asli data). (5) TASK jaisa sab abhi (nakli API pe andaze); customer aur seller ki screens apne apps me (sign-in ka code do jagah). (6) server pe SVG (CSP ya HTML ke niyam me chhoot); QR nahi (desktop pe setup mushkil). (7) saat components niyam 2 jaisa pehle Master app me.
- **Kab dobara khulega:** owner khud khole; ya mock screen pe saabit component asli Master screen pe na baithe; ya merge ka config tokens ke saath na chale; ya identity ke roles (ST-5, charan 3) session ke jawab ka roop badlein.
- **Kisne, kab:** owner, 2026-12-11. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-443 se Q-448 `Tay`. Roop [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.3, §3.5, §3.7, §3.8, §3.9 aur §10 me (naye ST-17 aur ST-18, 44 points); [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §6 me session ka route; [PROJECT_PLAN.md](PROJECT_PLAN.md) §4 me `03` ke 44 points, R1 558 aur ecosystem 596. Route ka path `/api/v1/identity/me`, sawal ke `/api/v1/identity/session` ki jagah: wo path refresh cookie ka hai (`SESSION_COOKIE_PATH`, SR-028), aur us path pe naya route har boot call pe refresh cookie bhi le jaata. Pehla PR (ST-5 aur ST-6) ka code branch `feat/frontend-components-forms` pe. Code ke chhote faisle: (1) `tailwind-variants` ka `lite` raasta (`createTV`, `createCN`) aur `tailwind-merge` ka `extendTailwindMerge`, to ek hi merge engine; config me rang sirf semantic tokens, aur `focus-ring` outline ki classes se aur `text-brand-gradient` text ke rang se takrata hai; (2) react-aria ka toast abhi `UNSTABLE_`, to apni queue: misaal 3 toast, naya hamesha dikhta hai aur zyada pe pehle wo purana jo khud band hota, warna sabse purana, samay 5 s, error aur action wale khud band nahi (har toast apna `timeout` le sakta hai, error aur action wale bhi; 0 matlab band karne tak), kisi toast pe pointer ya region me keyboard focus pe sabka samay rukta hai (mouse se button dabane pe nahi), error assertive aur baaki polite live region me; (3) overlays `m.create` aur `AnimatePresence` se, khulne ki halat react-aria ke trigger se, Dialog ka description `aria-describedby` se; Tooltip 600 ms ke baad, band 300 ms; (4) `UiProvider` me `LazyMotion strict` aur features (`domMax`) ka alag chunk; reduced motion system aur `html[data-motion]` dono se; provider ke bina preset `staff`; (5) `frontend-styles` me reduced motion pe `--animate-spin: none` bhi, taaki spinner ruke (DS-4.12); (6) forms me react-hook-form ka `mode: 'onTouched'` (pehli jaanch blur pe, phir har badlav pe), kyunki `onBlur` ke saath `reValidateMode` sirf submit ke baad chalta; (7) apna `zodResolver` (har field ka pehla sandesh, bina path wala `root` me) aur fields `control` lete hain, to galat field ka naam compile nahi hota; (8) server ki galti `root.server` aur `root.requestId` me, jo react-hook-form agle submit pe khud hatata hai; (9) naye packages (OPERATIONS §11 niyam 2 ka review): `react-aria-components` 1.23.0, `tailwind-variants` 4.1.0, `tailwind-merge` 3.7.3, `react-hook-form` 7.92.0 aur `motion` 14.14.0; (10) playground ke ports: components 5176 (browser jaanch 4314), forms 5177 (4315); `frontend-components` ka version 2.0.0, kyunki registry pe naam pehle se tha. Owner ke jod (niyam 7) ke chhote faisle: (11) `gradient` ke liye `frontend-styles` me do naye utilities, `inset-shadow-highlight` (DS-4.9) aur `bg-sheen` (DS-2.11); rangin glow shadow ke rang se (`shadow-brand/40`), naya shadow token nahi; sheen `translate` se, hover pe ek baar; (12) field ka box react-aria ka `Group` (TextField use invalid aur disabled khud deta hai): focus pe brand ki border aur `ring-4 ring-brand/15`, galat pe laal, high contrast pe poora focus ring; (13) OTP ke boxes ek hi asli input ke upar, caret ki jagah `onSelect` aur `onInput` se (browser ka fill-in bina keys ke aata hai), click aur focus pe caret ant me; (14) Dialog aur Sheet ka parda `bg-overlay/60` (DS-2.12; pehle bina opacity ka tha) aur halka blur; (15) toast ki samay patti `element.animate` (WAAPI) se, region ke pause ke saath; owner ke kehne pe toast side me swipe se band (80 px ya 500 px/s, jis disha me phenka usi me nikalta hai, khinchte waqt samay aur patti rukti hai; swipe card se shuru hota hai, button pe se nahi, taaki Undo galti se na chale; band karne ka button sabke liye rehta hai); sab toast ek hi list me aane ke kram se: naya (error bhi) neeche se 24 px uthta hai aur baaki `layout` se dheere upar sarakte hain, aur band hone wala pehle apni jagah fade hota hai, phir baaki sarakte hain (`popLayout` nahi, wo sarakte toast ko fade hote toast ke upar chadha deta tha); padhne ke liye do chhupe live regions (error assertive, baaki polite) me har toast ka apna node, to naya ek baar padha jaata hai aur band hua bina padhe hatta hai; band hote toast se focus agle toast ke close button pe, warna jahan se aaya tha; pointer ya focus ke saath hata toast rukawat nahi chhodta (owner ne band karne ke baad sab timers ruke paaye the); toast me sirf 2 `useState` (phenkne ki disha aur rokne wale); iske liye motion ke features `domAnimation` se `domMax` (drag aur layout), wahi alag chunk; (16) `ThemeToggle` ki choice `localStorage` ki `bq-theme` me aur `html[data-theme]` pe; view transition sirf jab reduced motion nahi; DESIGN DS-3.1 isi hisaab se badla. Niyam 8: [RULES.md](RULES.md) RT-21 aur TASK 03 §3.7 me. Owner ke doosre jod (niyam 9) ke chhote faisle: (17) dates ke liye `@internationalized/date` 3.12.4 (react-aria ki apni dependency, to install me naya kuch nahi; OPERATIONS §11 niyam 2 ka review), aur `frontend-icons` me naya icon `calendar` (`solar:calendar-linear`); (18) Select aur ComboBox ki list react-aria ke chhupe ped me bhi banti hai jahan khulne ki halat nahi, to `Floating` ab `state` leta hai aur halat na ho to sirf children deta hai; Select ke andar ka saaf karne ka button `ButtonContext` `null` se, warna trigger ke props usme chale jaate; (19) Radio ka description label ke bahar, taaki radio ka naam sirf label rahe (description `aria-describedby` se); cards me poora card `after:` ki parat se dabta hai; disabled card poora dhundhla nahi, sirf label aur nishaan, taaki hint 4.5:1 rahe; list ke option ka naam usme dikhne wala poora text (label aur doosri line, WCAG 2.5.3); (20) dates dd/mm/yyyy (`en-IN`) aur India ke samay me (`INDIA_TIME_ZONE`, `todayInIndia`); value `YYYY-MM-DD`, samay ke saath ISO instant; phone (639 px tak) pe calendar neeche ki Sheet me, bade screen pe popover; mahina badalne pe WAAPI ki slide (reduced motion pe nahi); date ke hisse kam se kam 24 px chaude (WCAG 2.5.8); owner ke kehne pe `withTime` me calendar ke neeche time: ghanta, minute aur am/pm ke native selects (phone ka apna wheel; har minute, taaki box me likha time yahan bhi dikhe) aur IST, range me Start time aur End time; din dabane pe calendar khula rehta hai aur Done se band hota hai; band hone pe focus calendar ke button pe hamare apne check se (react-aria ka ek frame baad ka lautana exit animation ke saath kabhi chhoot jaata tha); popup me calendar beech me; (21) HierarchySelect me ped ka index ek baar (`indexTree`), aur har purvaj ke neeche chune hue ki ginti `chosenBelow` se (choices guna gehraai, CR-40), 10,000 nodes ka test; chuni branch ke neeche ki rows "included" (naam me bhi) aur dabane pe kuch nahi; khuli rows ki halat functional `setState` se, kyunki react-aria rows cache karta hai; search me pehla Escape text saaf karta hai, doosra box band; (22) `frontend-forms` me ek aur kai ke alag fields (`SelectFormField` aur `MultiSelectFormField`, `HierarchyFormField` aur `MultiHierarchyFormField`), kyunki ek union prop wala field TypeScript me saaf nahi baithta; har field chunte hi touched hota hai, submit pe galat control ka pehla focus hone layak hissa focus hota hai, aur khaali text (`''`) koi choice nahi maana jaata; (23) browser jaanch me naya test: har picker keyboard se khulta hai aur khula hone pe dono theme me axe saaf; ComboBox ki khuli list pe sirf `aria-hidden-focus` ki chhoot (react-aria baaki page chhupata hai aur focus box me rehta hai); (24) owner ke kehne pe Dialog ka `size` (`sm` 384 px, `md` 512 px, `lg` 720 px; styles me tokens `dialog-sm` aur `dialog-lg`) aur public `Field`, jo app ke apne control (slider, rating) ko label, hint aur error deta hai (`id`, `aria-labelledby`, `aria-describedby`, `aria-invalid`, `aria-required`); (25) owner ke kehne pe `ThemeToggle` me System ka roop aur icon nahi, sirf Dark aur Light: jab tak user na chune, system ki theme (system light bataye to light, dark bataye ya kuch na bataye to dark) aur system badle to saath badalti hai; ek baar chuna to wahi rehti hai, system badle ya page reload ho tab bhi. Styles me bina `data-theme` ke dark ka niyam `not (prefers-color-scheme: light)`, aur button theme `<html data-theme>` se padhta hai, isliye pehle paint ki script, doosra tab ya playground ki patti jo bhi lagaye wahi dikhta hai; playground ki patti load pe theme nahi hatati. (26) owner ki shikayat pe: jis Menu ya Select me kuch chuna na ho, uska pehla option khulte aur band hote waqt chuna hua sa chamakta tha. Do wajah, dono theek: (a) khule popover ke peeche ka page (react-aria ka apna underlay bhi) inert hota hai, isliye bahar ka press `<body>` pe girta tha, browser focus box se nikaal deta tha aur react-aria use wapas list me laata to list pehle option ko de deti; ab popover khula ho to `<body>` ya inert hisse pe `mousedown` ka default ruka rehta hai (wahan ka press sirf box band karta hai; ComboBox jaise non-modal box me doosre field pe click pehle jaisa); (b) band hote waqt (fade) react-aria ko `isExiting` milta hai, taaki fade me focus andar na khinche. Ye Menu, Select, ComboBox, date pickers, ColorPicker, HierarchySelect, Popover, Dialog aur Sheet sab pe laagu.

### D-499. Senior QA review (Step 1) ke do faisle: rakhi private file ki apni key, aur reset ke code ka email request ke andar hi

- **Faisla:** (sawal Q-449 aur Q-450; Senior QA review ka Step 1, 2026-12-11, PR #172):
  1. **Rakhi private file ki apni key (Q-449):** private file (document, video ya image) jaanch ke baad nayi key `<folder>/<asset id>.<suffix>` pe rakhi jaati hai (har koshish ka naya suffix, 9 random byte base64url), jiske liye koi upload URL kabhi sign nahi hua. Document wahi bytes jo jaanche gaye; private image ka encode output wahin. Phir upload ki key (`<folder>/<asset id>`) hat-ti hai. Upload URL ki 10 minute ki umr me koi baad ka PUT upload ki key pe hi girta hai, jise weekly match (D-497 niyam 2) unknown maan ke do match ke baad hataata hai: key me dot se pehle ka hissa asset id hai. Do koshish ek saath hon to haarne wali sirf apni copy hataati hai.
  2. **Reset ke code ka email (Q-450):** D-482 waisa hi: staff password reset ke pehle kadam me code ka email request ke andar, bina dobara koshish. Isliye registered email pe jawab Brevo ke samay jitna dheema, aur Brevo ki galti pe alag, rehta hai (QA review me low): abhi theek nahi hota. Asar sirf allowlist ke emails pe.
- **Wajah:** (1) Claude ki salah, owner ne maani. Presigned PUT apni umr tak baar-baar chalta hai (S3 ka niyam): usi key pe rakhi file jaanch ke baad badli ja sakti thi, aur SR-062 ki jaanch bekaar ho jaati. Nayi key har provider pe chalti hai, aur media abhi live nahi, to purane records ki migration nahi. (2) Owner ne D-482 ka niyam waisa hi rakha; Claude ki salah (email jawab ke baad) nahi maani.
- **Chhode vikalp:** (1) PUT me `If-None-Match: *` sign karna (B2 aur Garage ka support pakka nahi); risk likh ke chhodna (10 minute ki khidki khuli). (2) email jawab ke baad background me (D-482 badalta); sirf galti ek jaisi (samay ka farak bachta).
- **Kab dobara khulega:** owner khud khole; ya provider ka conditional PUT pakka mile; ya allowlist ke bahar ke emails (sign-up, customer ke codes) pe bhi yahi farak aaye.
- **Kisne, kab:** owner, 2026-12-11. **Nishaan:** (1) Salah maani; (2) owner ka apna faisla.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-449 aur Q-450 `Tay`. Roop [tasks/06-media/TASK.md](tasks/06-media/TASK.md) §3 niyam 9 aur §4 (`assets` ki `key`) me me. Code branch `fix/qa-review-1` pe: media ke `records.ts` (`keptKeyOf`, `assetIdOfName`), `assets.ts` (pushti aur encode) aur `retention.ts` (match).
- **Badla (owner, 2026-12-12, D-502):** niyam 2 ab: reset ke code ka email jawab ke baad, aur registered email ka farak band.

### D-500. Senior QA review (Step 2) ke do faisle: keyboard focus ka poora ring, aur 44 px ka chhoone ka hissa

- **Faisla:** (sawal Q-451 aur Q-452; Senior QA review ka Step 2, 2026-12-12, PR #173):
  1. **Focus ring (Q-451):** field, picker aur code ke box pe focus keyboard se aaye to poora 2 px `focus-ring` (DS-8.3); mouse ya ungli se focus pe D-498 ka halka brand ring hi. Click ke baad type karna keyboard focus nahi ginta.
  2. **Chhoone ka hissa (Q-452):** 44 px se chhota dikhne wala control (IconButton `sm`, Close, Dismiss, clear, chevron, calendar ke arrows) apna size rakhta hai, par uske chaaron taraf ek adrishya hissa press ko 44 × 44 px tak leta hai (DS-8.5). Ghani grid aur list (calendar ke din, swatches, list ki rows, menu items) touch screen (`pointer: coarse`) pe 44 px ki hoti hain.
- **Wajah:** Claude ki salah, owner ne dono maani. (1) Halke ring ka farak purani border se 1.08:1 (light) aur 1.26:1 (dark) tha: keyboard user ko focus mushkil se dikhta. (2) DS-6.2 ki 36 px height aur DS-8.5 ke 44 px ka takraav design badle bina mit-ta hai.
- **Chhode vikalp:** (1) halka ring rakh ke DS-8.3 me chhoot; har focus pe poora ring. (2) staff apps ke liye DS-8.5 me chhoot; har control ka dikhne wala size 44 px.
- **Kab dobara khulega:** owner khud khole; ya kisi app ki jaanch me 44 px ka hissa padosi controls se takraaye.
- **Kisne, kab:** owner, 2026-12-12. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-451 aur Q-452 `Tay`. [DESIGN.md](DESIGN.md) DS-8.3 aur DS-8.5. Roop [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3. Code branch `fix/qa-review-2` pe: `frontend-components` ke `field.tsx`, `picker.tsx`, `button.tsx` (`TOUCH_TARGET`), chhote buttons, rows, calendar aur swatches.

### D-501. Senior QA review (Step 3) ke chaar faisle: permissions ka pehra, imaandar test nateeja, CI ka verify aur IST ke din

- **Faisla:** (sawal Q-453 se Q-456; Senior QA review ka Step 3, 2026-12-12, PR #174):
  1. **Permissions ka pehra (Q-453):** identity ka `src/grants.ts` (har actor ki permissions, system roles, Master dena aur badhana) 85% branch coverage ki rok me (RT-23), aur PR ka mutation job uski badli lines bhi leta hai (RT-21 b). `scripts/mutation` me `CRITICAL_PLACES` ki list; ek test use workspaces ke `critical` globs se milata hai.
  2. **Imaandar test nateeja (Q-454):** integration tests containers ke bina laptop pe bhi laal hote hain, kaise chalayein ye batate hue; jaanbujh ke chhodna sirf `BQ_SKIP_INTEGRATION=1` se (CI me nahi maana jaata). Ye flag aur containers ke ports Turborepo ke test cache ke hash me.
  3. **CI ka verify (Q-455):** CI ke test job me `npm run packages:verify -- --ci` typecheck aur lint chhodta hai (static job unhe chala chuka); `--ci` sirf GitHub Actions me. Laptop pe aur publish workflow me verify poora.
  4. **IST ke din (Q-456):** `shared-clock` me `istDayStart`, `addIstDays`, `nextIstDay`, `previousIstDay` aur `istHour`; notify, media, audit aur `backend-events` (`timers.ts`) inhe import karte hain (CR-37); events ki apni copy hati, uske IST tests `shared-clock` me. Dono packages abhi npm pe nahi chhape (`packages:status` me "new"), to pehla chhapa 1.0.0 hi helpers ke saath; version nahi badalta. Chhapna owner ke kehne pe.
- **Wajah:** Claude ki salah, owner ne chaaron maani. (1) RT-21 b aur RT-23 permissions ke code pe laagu the par kisi config me nahi. (2) Containers band me skip hua nateeja cache me hara rehta tha (CLAUDE.md "Imaandari"). (3) PR ka sabse lamba job ~1 min 42 s wahi kaam dobara karta tha. (4) Ek din ka niyam chhe jagah likha tha.
- **Chhode vikalp:** (1) sirf coverage ki rok; risk likh ke chhodna. (2) int test wale workspaces ka cache band; waisa hi rakhna. (3) verify waisa hi. (4) copies waisi hi.
- **Kab dobara khulega:** owner khud khole; ya naya permissions, paisa ya stock ka code bane (wo `CRITICAL_PLACES` aur `critical` me judta hai).
- **Kisne, kab:** owner, 2026-12-12. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-453 se Q-456 `Tay`. Roop [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md), [tasks/02-platform/TASK.md](tasks/02-platform/TASK.md), [tasks/28-packages/TASK.md](tasks/28-packages/TASK.md), [OPERATIONS.md](OPERATIONS.md) §1 niyam 4 aur root README. Code branch `fix/qa-review-3` pe.

### D-502. Reset ke code ka email jawab ke baad (D-499 niyam 2 badla)

- **Faisla:** (sawal Q-450; Senior QA review ka Step 1, 2026-12-11; fix PR #174): staff password reset ke pehle kadam (`POST /api/v1/identity/password-reset/code`) me code ban ke jawab pehle jaata hai, aur code ka email (notify ka `sendCode`) uske baad, request ke jawab ka intezaar kiye bina. Registered aur anjaan email ka jawab ek jaisa (`{ challengeId }`, 200) aur kam se kam 400 ms me (SR-019), Brevo dheema ho ya fail. Email na jaaye to identity ke log me `error` (request id ke saath, code nahi), aur user D-187 ki seemaon ke andar dobara maangta hai.
- **Wajah:** owner ne Q-450 ki salah (a) ab maani. Brevo ka samay aur uski galti jawab me dikhti thi, jisse allowlist pe kaun asli staff hai pata chalta (SR-019).
- **Chhode vikalp:** D-482 waisa hi (email request ke andar); sirf galti ek jaisi (samay ka farak bachta).
- **Kab dobara khulega:** owner khud khole; ya code ka email outbox ya queue se jaane lage; ya allowlist ke bahar ke codes (sign-up, customer) bane (wahan bhi yahi niyam).
- **Kisne, kab:** owner, 2026-12-12. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-450 `Tay` (naya jawab). D-499 me "Badla" line. Roop [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §3 niyam 8. Code branch `fix/qa-review-3` pe: identity ka `reset.ts` (`logger`) aur `service.ts`; test `service.int.test.ts` (Brevo fail pe bhi 200, 400 ms aur log).

### D-503. `03-frontend-kit` ST-7 aur ST-9 ka roop

- **Faisla:** ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.7 aur §3.8, sawal Q-457 se Q-459):
  1. **Layout (Q-457):** ST-7 me sirf staff ka layout (Master ki screen charan 1 me). Customer, partner aur Delivery ke layout apne pehle app ke saath isi package me, naye subtasks ke roop me: ST-19 Customer ka layout (charan 2, S 1), ST-20 partner ka layout (charan 4, S 1) aur ST-21 Delivery ka layout (charan 9, S 1). Module 44 se 47 points.
  2. **Router (Q-458):** `frontend-app-shell` ki peer dependency `react-router` 8.5.3 exact (8.5.4 abhi 7 din purana nahi, OPERATIONS §11 niyam 1). Har route ka `handle` (`title`, `permission`); title "<Page> · <App>", route badalne pe focus `h1` pe, permission ka guard, route ki galti aur sign-in ke baad wapas usi page pe (`returnTo`) shell me. App sirf routes ki list deta hai.
  3. **Staff ka idle (Q-459):** screen pe kaam (pointer, key, wheel, touch) bhi gina jaata hai. Pichhli request ke baad kaam hua ho to app misaal har 5 minute ek chhoti call bhejta hai (session ka route, bina `X-Activity: background`), jisse server ka samay aage badhta hai. Khule tabs `BroadcastChannel` se ek doosre ko sirf samay aur "stay" batate hain. Chetavni server ke tay samay se 2 minute pehle; session ki 12 ghante ki seema wahi (D-181).
  4. **Baaki roop:** TASK §3.7 aur §3.8 ki list: authz fail closed aur bina permission ka button chhupta hai (band nahi), wake ka parda aur ping ke numbers props se, `frontend-api-client` me `onServerAsleep`, pehle paint ki theme script inline aur CSP me sirf uska hash, DemoStrip, Credits page aur `frontend-styles` me `FontCredits`.
- **Wajah:** Claude ki salah, owner ne teeno maani. Har layout apni asli screen ke saath banta hai (CR-25). Route ke niyam ek jagah, to 11 apps me ek jaise. Kaam karte staff ko chetavni nahi aati, aur chetavni sirf sach me bina kaam pe.
- **Chhode vikalp:** chaaron layout abhi; router se alag shell; idle me sirf server ki requests.
- **Kab dobara khulega:** React Router ka agla major; identity ka bina kaam ka niyam badle; ya owner khud khole.
- **Kisne, kab:** owner, 2026-12-12. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-457 se Q-459 `Tay`. Roop [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.7 aur §3.8; §10 me ST-19 se ST-21; [PROJECT_PLAN.md](PROJECT_PLAN.md) §4 me module 47 points (R1 561). Code PR #177 se `prerelease` me (`31d9327`, 2026-12-12). Code ke chhote faisle (TASK §3.7 aur §3.8 ka "Code ka roop"): (1) roop ka `AppShell` do hisson me, kyunki sign-in staff ke layout ke bahar hai: `AppRoot` (root route ka element) aur `StaffShell` (signed-in layout route); pages ka `RouteError` layout ke andar ek pathless route pe, taaki galti pe header aur nav rahein. (2) `react-router` ki peer aur devDependency dono 8.5.3 exact (Q-458; naya patch shell ke naye version ke saath); `@tanstack/react-query` ki peer nahi (shell use nahi karta); `shared-clock` dependency (RT-13). (3) Fonts ka credit data ke roop me `frontend-styles` ke `.` export me `FONT_CREDITS`, aur component `FontCredits` shell me (styles me React nahi, to `./credits` subpath nahi). (4) Route ki galti pe "Try again" usi URL pe replace navigation se (react-router ka boundary purana error tab tak rakhta hai jab tak location na badle, aur tez revalidation use dikhti hi nahi); loader sirf padhta hai, to har guzarne wali galti pe, `frontend-api-client` ke naye export `PASSING_ERROR_KINDS` se. (5) Menu ya Sheet band hote waqt focus apne button pe lautaye to shell 150, 400 aur 800 ms pe focus dobara page ke `h1` pe le jaata hai, jab tak insaan khud kuch na kare. (6) Idle me session route ki call hi pehla touch, aur `scroll` kaam nahi ginta (code ka scroll bhi aata hai). (7) Doosri baar sone pe app parde ke neeche `inert` rehta hai, to bhara form nahi mitta. (8) `frontend-icons` ke `IconCredits` ki links `text-brand-text` (app ke background pe `text-brand` axe ke contrast me fail, browser test ne pakda).

### D-504. `03-frontend-kit` ST-8 ka roop

- **Faisla:** ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.9, sawal Q-460 se Q-467):
  1. **Setup token (Q-460):** setup ki screen (`/setup`) pe "Setup token" ka field (`autocomplete="off"`), jisme staff token paste karta hai; page `identity.setup.authenticator` se account ka email dikhata hai ("Setting up <email>"). Token kabhi URL, history ya referrer me nahi jaata.
  2. **Setup ke baad (Q-461):** recovery codes aur "I saved them" ke baad sign-in ki screen, email pehle se bhara aur sandesh "Your account is ready. Sign in with your new password." Identity waisa hi: setup session nahi kholta, aur sign-in ke doosre kadam me authenticator ka naya code (SR-011).
  3. **Recovery codes (Q-462):** codes ek grid me (`font-mono`, `XXXXX-XXXXX`), "Copy all", "Download" (`.txt` browser me hi banti hai) aur "Print"; "I saved them" ke tick ke baad hi "Continue", aur tick se pehle page chhodne pe browser ki chetavni. Sign-in ya step-up ke baad `recoveryCodesLeft` 3 ya kam ho to chetavni "Only N recovery codes left. Make new ones."; account menu me naya item "Security", jiske page pe naye codes apne authenticator code se (D-185).
  4. **StepUpDialog (Q-463):** kaam se pehle `/me` ka `stepUpUntil` aage ho to kaam seedha, warna pehle dialog; server phir bhi 403 `STEP_UP_REQUIRED` de to dialog, aur code ke baad wahi request usi idempotency key ke saath ek baar dobara (403 pe server ne kaam nahi kiya). Dialog me "Use a recovery code" ka raasta bhi, aur code ke baad "Verified for 5 minutes".
  5. **12 ghante ki seema (Q-464):** aakhri seema se misaal 10 minute pehle alag `alertdialog` ("Your session ends at 9:30 pm. Save your work; you'll need to sign in again." aur "OK"); seema pe sign-in, phir wapas usi page (SR-021). Jab bina kaam ka samay hi aakhri seema ho, IdleWarning me "Stay signed in" nahi. `/me` dono samay alag deta hai.
  6. **Sign-out aur tabs (Q-465):** `BroadcastChannel` `bq-session` pe sirf `{ kind: 'signedOut' }` (koi user data nahi): baaki tabs turant query cache aur stores saaf karke sign-in pe, apne page ke `returnTo` ke saath. Usi app me doosre account se sign-in bhi yahi sandesh bhejta hai (SR-095).
  7. **Reset me dobara code (Q-466):** "Resend code" 60 second baad, ulti ginti ke saath; 3 baar ke baad button nahi aur sandesh "You can ask for a new code again later."; har naye code ke saath screen pe naya "Code expires at ...".
  8. **Auth-ui ka dhaancha (Q-467):** `react-router` 8.5.3 exact peer (shell jaisa, Q-458). Auth-ui routes ki list deta hai (`/sign-in`, `/setup`, `/reset-password`, aur signed-in hisse me `/account/security`) aur layout element `StaffSession`: `/me` (TanStack Query, sirf memory), jawab tak Skeleton, aur `StaffShell` ko permissions, account aur idle; sign-out, 401 pe refresh fail hone ka `onSessionEnd` aur `returnTo` bhi yahi. App sirf apna API client, app ka naam aur uska tay host deta hai (DS-5.10).
- **Wajah:** Claude ki salah, owner ne aathon maani. Token kisi URL me nahi aur staff ko link pe click ki aadat nahi (R-017). Identity ka jaancha hua code nahi badalta. Codes save karne ke aasaan raaste aur khatam hone se pehle yaad. Staff ko ek hi dialog aur kaam page badle bina. Lambe kaam ko save karne ka samay (WCAG 2.2.1 ka bhaav). Shared computer pe sign-out ke baad kisi tab me data nahi bachta. Dheeme email ka samay aur ghante ki seema bachi. Saat staff apps ka sign-in aur session ek jagah.
- **Chhode vikalp:** (1) link me token (`#<token>`). (2) setup hi session khole. (3) sirf "Copy all", bina chetavni. (4) sirf 403 pe dialog; sirf pehle ki jaanch. (5) aakhri seema pe sirf IdleWarning. (6) baaki tabs agli call ke 401 pe. (7) 30 second. (8) sirf components aur `useSession()`.
- **Kab dobara khulega:** owner khud khole; ya identity ke roles (ST-5) ya invites (ST-6) setup ka raasta badlein; ya React Router ka agla major.
- **Kisne, kab:** owner, 2026-12-12. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-460 se Q-467 `Tay`. Roop [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.9; [tasks/08-identity/TASK.md](tasks/08-identity/TASK.md) §6 me `/me`; [PROJECT_PLAN.md](PROJECT_PLAN.md) §4 me ST-8 ke 4 points. Code PR #178 se `prerelease` me (`c096e81`, 2026-12-12). Code ke chhote faisle (TASK §3.9 ka "Code ka roop"): (1) `CONTRACT_ROUTES` gateway se `shared-contracts` me, saath me `permissionsByApp`, taaki identity ka `/me` app ki permissions usi list se de jo gateway jaanchta hai; gateway wahi export aage deta hai. (2) `/me` ke samay `idleExpiresAt` aur `endsAt`; permissions me wo bhi jo sirf taaze code ka intezaar kare (app kaam se pehle code maangta hai). (3) `PASSWORD_LENGTH` (12 se 128) aur `EMAIL_CODE_VALID_MINUTES` (10) `shared-contracts` me; identity aur screens dono wahi padhte hain, to ginti do jagah nahi. (4) Niyam 5 ke liye `frontend-app-shell` me jod: `IdleWatcher` ka `endsAt?`, `SessionLimitNotice`, `IdleWarning` ka `canStay` aur `onClose`; account menu ka "Security" `StaffLayout` ke `securityHref?` se, aur `account.name` vaikalpik (`/me` me naam nahi; menu "Signed in as"). (5) Har poore sign-in pe `signedOut` ka sandesh, sirf doosre account pe nahi: tab ko pichhla account maloom nahi, aur usi account ka naya sign-in bhi purane session ki jagah leta hai. (6) Pages ke beech ka note (email aur sign-in ki wajah) sirf memory me, URL ya history me nahi. (7) "Kam codes" ki chetavni ek waqt me ek toast (sign-in ke baad step-up ki chetavni purani ki jagah). (8) QR halke tile pe gehra dono themes me, tokens se (`bg-surface`, `dark:bg-foreground`) aur `currentColor`; Tailwind ka kachcha safed nahi. (9) Reset me proof ka ek field, server ki `code` ya `recoveryCode` ki galti usi pe. (10) Forms ki mock screen (ST-6) forms ki misaal rehti hai; asli screens auth-ui me. (11) Playground ka browser test ne pakda: `AppRoot` router ka `useHref` seedha react-aria ko deta tha, to `https:`, `mailto:` aur `otpauth:` ki links page ke path ke neeche ban jaati thi (Credits ki bahar ki links bhi); ab apni scheme ya `//` wali link jaisi ki taisi.

### D-505. `20-app-master` ST-1 aur `27-operations` ST-2 ka roop

- **Faisla:** ([tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) §3, [tasks/27-operations/TASK.md](tasks/27-operations/TASK.md) §3.1, [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.8, sawal Q-468 se Q-473):
  1. **Master ka pehla page (Q-468):** ST-2 se `/` hi Ops page (system ki sehat aur khule alerts ek nazar me). ST-1 me tab tak `/` pe chhota Home: naam, session kab tak chalega, aur Security ki link. Sidebar me sirf bane hue hisse.
  2. **Help (Q-469):** har staff app me `/help`, app-shell ke naye `HelpPage` se. Teen saajhi baatein: password ya authenticator ki dikkat pe kisse kahein (Master ke liye recovery code aur laptop ka command), security ki koi baat kaise report karein (`security.txt` wala raasta), aur app ka tay host (DS-5.10). Har app apne hisson ki ek-ek line jodta hai, jo features ke saath badhti hai.
  3. **App ki errors aur CSP reports (Q-470):** app-shell me `AppRoot` ke andar ek reporter: browser ke `error`, `unhandledrejection` aur `securitypolicyviolation` events aur route ki galtiyan. Body SR-099 jaisi saaf (route ka template, chhota message, email, phone aur codes masked), ek page load ka id, 10 tak, app ke API client se. Browser ki apni CSP report (`report-uri`) nahi, kyunki wo hamara custom header aur body nahi bhejti. `03-frontend-kit` me naya ST-22 (S, 1 point).
  4. **E2E (Q-471):** root pe workspace `e2e/`: ek Playwright config; saajha dhaancha (containers, gateway ka bundle compiled JS pe, app ki static copy ka server jo app ki `vercel.json` Vercel ki routing library se chalata hai, Mailpit se email ka code, authenticator ka code); specs flow ke naam se (`e2e/flows/fl-03-staff-sign-in.spec.ts`); har app ek Playwright project, aur CI me har app ki apni job.
  5. **Vercel pe `check` ka intezaar (Q-472):** har app ke Vercel project ki Deployment Checks me GitHub ka `check` zaroori: Vercel build karta hai, par production ke address pe tabhi lagata hai jab `check` hara ho. Hobby pe ye setting na mile (ya `*.vercel.app` pe na lage) to alag intezaar nahi; tab `release` ka ruleset hi (PR ka `check` hara).
  6. **`security.txt` (Q-473):** `Contact` me GitHub ki private vulnerability reporting ka address (`https://github.com/Nageshwar1997/Beautinique/security/advisories/new`), koi email nahi; report wahi private advisory banti hai jahan D-403 security bug ka record rakhta hai. Owner repo ki settings me ise chalu karta hai.
- **Wajah:** Claude ki salah, owner ne chhaon maani. Owner Master sabse zyada sehat aur alerts ke liye kholta hai, to ek page kam. Saat staff apps ki madad aur errors ka bhejna ek jagah, aur pehle live deploy se hi CSP ki rok dikhti hai. Kai apps se guzarne wale flow ek spec me. Naya token nahi, aur fail `check` pe pichhla deploy live. Koi email public file me nahi.
- **Chhode vikalp:** (1) alag Home ka dashboard aur Ops page `/ops` pe; `/` pe inbox. (2) har app ka apna Help page; repo ke manual ki link. (3) reporter sirf Master me; charan 13 me. (4) specs har app ke andar, dhaancha `scripts/e2e/` me. (5) GitHub Actions se Vercel CLI ka deploy (GitHub me Vercel ka token). (6) Security Contact ka email; email aur GitHub dono.
- **Kab dobara khulega:** owner khud khole; ya Vercel ki Deployment Checks ka bartaav docs se alag nikle; ya staff apps ke liye support ka module (`15-support`) apna Help maange.
- **Kisne, kab:** owner, 2026-12-12. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-468 se Q-473 `Tay`. Roop [tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) §3, [tasks/27-operations/TASK.md](tasks/27-operations/TASK.md) §3.1 aur [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.8 (ST-22 me reporter ke saath `HelpPage` bhi); [PROJECT_PLAN.md](PROJECT_PLAN.md) §4 me `03-frontend-kit` 48 points (R1 562). Code branch `feat/app-master-shell` pe. Code ke chhote faisle (2026-12-13):
  1. **Vercel ka template sirf `routes` se:** Vercel `routes` ko `headers`, `rewrites`, `redirects`, `cleanUrls` aur `trailingSlash` ke saath nahi maanta, aur request ka header sirf `routes` ke `transforms` se lagta hai. Kram: `/api/(.*)` Render pe (`https://bq-live.onrender.com/api/$1`) `x-beautinique-edge` = `$BQ_EDGE_SECRET` ke saath; phir har jawab pe security headers (CSP, HSTS, `nosniff`, Referrer-Policy, Permissions-Policy me sab band, COOP, `X-Frame-Options: DENY`, aur Customer ke alawa har app pe `X-Robots-Tag: noindex, nofollow`); `/assets/*` pe `immutable` cache; aakhir me `/[^.]*` se `/index.html`. Jis path me dot ho wo file hai: mile to file, warna 404. `handle` nahi (Vercel ke apne types me ye `vercel.json` ke liye nahi).
  2. **Har app ki `vercel.json` likhi hui:** `npm run apps:vercel` (`scripts/foundation/src/vercel-config.ts`) template se `frontend/<app>/vercel.json` likhta hai. Test committed file ko template se milata hai aur routes ko Vercel ki apni routing library (`@vercel/routing-utils` 6.6.2, root ki devDependency) se chalata hai. Us library ki `path-to-regexp` 6.1.0 pe ReDoS ki advisory hai, isliye root me override 6.3.0. Prettier `frontend/*/vercel.json` ko nahi chhoota.
  3. **Vercel pe build:** install repo ke root se pinned npm ke saath `npm ci --include=dev --ignore-scripts`, build `turbo run build --filter=@beautinique/app-<app>`, output `dist`; Git se deploy sirf `release` branch pe (`git.deploymentEnabled`). Pehle live build (2026-12-14) ki chetavniyon ke baad: dono commands pehle Vercel ki build machine ka `cache-dir` variable hatate hain (npm use anjaan key maan ke chetata tha), turbo `npx` ki jagah `node_modules` se chalta hai (npx npm ki config har task ko deta hai), aur turbo ki project ke env keys wali jaanch band hai (`TURBO_PLATFORM_ENV_DISABLED=1`): kisi app ka build environment nahi padhta, aur akeli key `BQ_EDGE_SECRET` router ki hai, jo build ke kisi task tak nahi jaati.
  4. **`BQ_EDGE_SECRET`:** har Vercel project ka Sensitive env (Production), us app ka `GATEWAY_APP_SECRETS` wala value. Frontend ka `.env.example` nahi, kyunki ye build me kabhi nahi jaata, sirf rewrite me. [OPERATIONS.md](OPERATIONS.md) §4 ki live env table me iski row, aur live env ki jaanch ab `vercel.json` ki env keys bhi maangti hai.
  5. **Master ka Home:** `/me` me naam nahi, isliye Home pe naam ki jagah email ("Signed in as ..."). Session ke andar ke pages (Home, Help, Credits) route ke `lazy` se.
  6. **Reporter aur Vite ke helpers (ST-22):** text ki safai ek jagah (`cleanErrorText`: email, lambe tokens, URL ka query, `Bearer`, JWT, recovery code, phone aur lambi ginti), route ka template `routeTemplate` se, aur React ke `onUncaughtError` aur `onCaughtError` bhi reporter ko. App-shell ke `./vite` me `securityTxt` (build pe `/.well-known/security.txt`: Contact, 364 din ka Expires, Canonical) aur `gatewayProxy` (laptop pe `/api` laptop ke gateway pe, gateway ki `.env.development` se app ke secret ke saath).
  7. **E2E ka kram:** `npm run test:e2e` pehle build karta hai (gateway aur app ke packages turbo se, phir app ki build laptop ke gateway ke saath `e2e/dist/<app>` me), phir logs aur audit ke TEST databases ka release (D-400; ye boot pe nahi hota), phir Playwright: gateway ka `dist/main.mjs` TEST env pe, aur app ki build ka server jo uski `vercel.json` chalata hai. Pehle test se pehle jaanch ki gateway har app ka TEST secret jaanta hai (laptop ki purani `.env.test` pe saaf sandesh). Pehla Master `identity:master setup` ke setup code se (D-488), authenticator ka code `backend-crypto` ke `totpCode` se. Containers `backend media` (media gateway ke boot pe local S3 maangta hai); FL-3 ko Mailpit nahi chahiye. CI ki `e2e` job har app ki apni (abhi `master`), aur `check` uska intezaar karta hai.
  8. **CSP me inline style sirf hash se:** react-aria apne aap do `<style>` lagata hai (`usePress` har document me ek baar, `usePreventScroll` iOS pe). Static hosting pe nonce nahi, isliye `style-src` me in do texts ke hash (`REACT_ARIA_STYLES`, `scripts/foundation/src/vercel-config.ts`), jaise theme script ka hash `script-src` me; `'unsafe-inline'` nahi. Test installed react-aria ke source se dono text milata hai, to react-aria ka text badle to CI laal.
  9. **Zod bina eval:** CSP me `'unsafe-eval'` nahi, aur zod har object schema banate waqt `Function('')` aazmata hai, jo browser me CSP violation ginta hai. App ki `main.tsx` ka pehla import `no-eval.ts` zod ka `jitless` lagata hai, kisi package ke schema banne se pehle. FL-3 ka E2E har test me violations 0 jaanchta hai.
  10. **E2E ka harness:** har run se pehle TEST Valkey se gateway ki rate-limit ginti (`bq:gateway:rl:*`) saaf (`e2e/harness/rate-limits.ts`, sirf is machine ka Valkey), kyunki laptop ke containers ginti ek run se agle tak rakhte hain aur doosra run 429 pe rukta (CI me har job naye containers). Idle ka test browser ki ghadi nakli nahi karta: nakli ghadi `performance` aage karti hai par animation ki timeline nahi, to dialog ka band hona kabhi poora nahi hota. Session route ka jawab idle end ko 1:30 door batata hai, aur "Stay signed in" ki apni call server ka asli jawab paati hai. `signIn` Home ke aane tak rukta hai.
- **Badla (owner, 2026-12-14):** Asar 4 me: har frontend app ki apni `.env.example`, taaki uski live keys backend ki tarah ek jagah dikhein. Master ki `frontend/master/.env.example` me `BQ_EDGE_SECRET` teeno sections me: [PRODUCTION] me `<...>`, [DEVELOPMENT] aur [TEST] me khaali, kyunki laptop pe `npm run dev` aur E2E app ka secret gateway ke `GATEWAY_APP_SECRETS` se hi lete hain (ek hi copy). Build ab bhi koi env nahi padhta. `scripts/foundation` ka test har app ki `.env.example` me ye teeno jaanchta hai, aur live env ki jaanch uski [PRODUCTION] ki key apne aap ginti hai. Aage jis app ko build me public value chahiye (misaal Ola Maps ki browser key), uski keys isi file me.

### D-506. Staff aur partner apps ki pehli load ke JS ka budget

- **Faisla:** ([DESIGN.md](DESIGN.md) DS-10.9, sawal Q-474):
  1. **Budget:** staff aur partner apps (DS-5.9) ki pehli load ka JS 350 KB gzip tak. Customer ka 170 KB aur CSS ka 30 KB waise hi.
  2. **Pehli load ka matlab:** build ki `index.html` jo cheezein pehle paint se pehle maangti hai: module script, uske `modulepreload` aur stylesheets. Lazy chunks (route ke pages, `motion` ke features, setup ka QR) nahi ginte; unhe wahi page maangta hai.
  3. **CI ki jaanch abhi se:** `20-app-master` ST-1 ke PR se, CI ke `static` job me build ke baad har app; budget se upar laal.
- **Wajah:** Claude ki salah, owner ne maani. Master ki pehli load 308 KB hai, aur wo saajha dhaancha hai (react-dom, react-aria, react-router, zod, axios, react-hook-form) jo har staff aur partner app me lagega; app ka apna code lazy chunks me jaata hai. Staff apps zyaadatar laptop aur wifi pe khulte hain, aur Customer ka sakht budget phone ke liye waisa hi rehta hai. Jaanch aaj se, to bundle chupchaap nahi badhta: koi bhaari library pehli load me aaye to PR laal, aur fix us import ko lazy karna.
- **Chhode vikalp:** (b) 250 KB hi, pehle bundle chhota (zod sirf forms ke lazy chunk me, react-aria ke hisse alag), tab tak jaanch band aur Master ka PR uske baad. (c) 250 KB target, jaanch sirf report, laal nahi.
- **Kab dobara khulega:** owner khud khole; ya pehli load ka saajha dhaancha 350 KB ke paas pahunche; ya partner apps phone pe dheeme lagein.
- **Kisne, kab:** owner, 2026-12-13. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-474 `Tay`; [DESIGN.md](DESIGN.md) DS-10.9 me 350 KB aur pehli load ka matlab. Code branch `feat/app-master-shell` pe ([tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) §3): `scripts/foundation/src/bundle-budget.ts` (`BUNDLE_BUDGETS`, kB = 1000 bytes jaise Vite likhta hai; gzip Node ke zlib ke default level pe, Vite ki apni report se misaal 1% kam), `npm run apps:budget` har `frontend/<app>/dist` ko jaanchta hai, aur CI ke `static` job me build ke theek baad. Test budget ko DS-10.9 ki line se milata hai, to number badalna ek faisla aur do jagah ka badlav. Abhi Master: JS 305.2 kB (budget 350), CSS 13.2 kB (budget 30). Pehle live build ki Vite chetavni (ek chunk 500 kB se bada) ke baad: Master ki pehli load ek chunk hai (lagbhag 1 MB, gzip 318 KB); vendor chunks me todne pe gzip badhta (pehli load lagbhag 351 KB) aur `motion` ke lazy features pehli load me aa jaate, isliye toda nahi. Vite ki seema (`chunkSizeWarningLimit`) 1,200 kB: asli seema yahi budget hai, jo `npm run apps:budget` jaanchta hai.

### D-507. Device ki ghadi aur server ka samay

- **Faisla:** ([DESIGN.md](DESIGN.md) DS-6.10, sawal Q-475):
  1. **Server ka samay `Date` header se:** api-client har jawab ke HTTP `Date` header se device aur server ki ghadi ka farak rakhta hai, aur app ko ek clock deta hai: device ka samay + farak.
  2. **Kaun use kare:** auth-ui ka default clock yahi hai (step-up, 12 ghante ki seema ki jaanch). App wahi clock app-shell ko deta hai (IdleWatcher, activity). Idle ki chetavni, sign-out aur step-up sab server ke samay se chalte hain (D-181, D-503, D-504).
  3. **Nahi badalte:** contracts aur identity ka `/me` route.
- **Wajah:** Claude ki salah, owner ne maani. `/me` server ke absolute samay deta hai, aur app unhe device ki ghadi se milata tha. Ghadi 30 minute se zyada aage ho to sign-in ke turant baad sign-out ho jaata tha, aur peeche ho to chetavni server ke band karne ke baad aati thi (FL-3 ke E2E me pakda). `Date` header har jawab pe pehle se aata hai, to sirf api-client aur auth-ui badalte hain, aur aage ke saare absolute samay isi clock se sahi rehte hain. Poore second ki rounding 2 minute ki chetavni aur step-up ke 5 second ke margin ke saamne kuch nahi.
- **Chhode vikalp:** (b) `/me` ke jawab me `serverTime` (millisecond tak; par strict schema ki wajah se Render aur Vercel ke alag deploy ke beech app toot sakta hai, aur har absolute samay wale route ko apna field chahiye). (c) absolute samay ki jagah bacha hua samay (contract ka toot-ta badlav, aur aakhri seema ki chetavni ko phir bhi absolute samay chahiye).
- **Kab dobara khulega:** owner khud khole; ya koi app API ko apne origin ke bahar se bulaye (doosre origin ka `Date` header JavaScript ko nahi dikhta).
- **Kisne, kab:** owner, 2026-12-13. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-475 `Tay`; [DESIGN.md](DESIGN.md) DS-6.10 me ek line. Code PR [#180](https://github.com/Nageshwar1997/Beautinique/pull/180) se `prerelease` me (merge `7ae5713`, 2026-12-14; owner ne usi PR me UI ki classes ka ek commit joda) ([tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.6 niyam 6). Code ke chhote faisle: (1) `createServerClock(base)` api-client me; header poore second ka, to us second ka beech (+500 ms) maana jaata hai, aur 1 second (`OFFSET_TOLERANCE_MS`) se kam ka badlav rounding maan ke chhoda jaata hai, taaki clock har jawab pe na hile; device ki ghadi khud kood jaaye to agla jawab farak theek karta hai. (2) Client ka clock `serverClockOf(client)` se milta hai (client ka roop nahi badla, koi route ka naam usse nahi takraata); `createApiClient` ka `clock` ab device ki ghadi hai, aur `Retry-After` ki date aur idempotency keys bhi server ke samay se. (3) auth-ui me `StaffAuthProvider` ka default clock `serverClockOf(client)`; app-shell me code nahi badla, `AppRoot` ko app clock deta hai (Master me `main.tsx` aur `routes.tsx`). (4) Tests: api-client, app-shell (IdleWatcher), auth-ui (session, step-up) aur Master me ghadi 40 minute aage aur peeche; fix hata ke 9 naye tests laal hote hain. FL-3 ke E2E me naya case: browser ki ghadi 40 minute aage, sign-in aur dobara load ke baad bhi Home; laptop pe poora FL-3 10 / 10 hara (2026-12-13). (5) Packages abhi npm pe chhape nahi ("new"), to version bump nahi; pehla publish yahi code le jaayega.

### D-508. `20-app-master` ST-2 ka roop: ops page, dead letters, backup ki tareekh, inbox aur device ki push

- **Faisla:** ([tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) §3, [OPERATIONS.md](OPERATIONS.md) §7 niyam 6, sawal Q-476 se Q-480):
  1. **Ops ka status (Q-476):** gateway ka ek composition route `GET /api/v1/ops/status`, sirf Master app, nayi permission `ops.status.read` (owner aur Head of Operations). Har service ka facade apna hissa deta hai: roz ke kaam aur har kaam ka aakhri poora din, ticker ka aakhri sweep, aur khule dead letters aur dead deliveries. Har jaag ka ek chhota record logs service me (process ka boot, pehle sweep ka samay, version; 30 din ka TTL), to page aaj ke saare jaag dikhata hai. Ek service jawab na de to baaki ka data aur us service pe "Not answering". ST-2 L (4): R1 564 points.
  2. **Dead letter ka retry (Q-477):** nayi permission `ops.dead_letter.retry`, owner aur Head of Operations ke paas; ek-ek, bina dobara code. Ops page pe har dead letter ki row: event ka type, producer aur subscriber, galti ka type aur code (values masked), koshishein, kab fail hua, aur "Retry" ConfirmDialog ke saath (DS-6.12). Har retry audit me (kisne, kaunsa, kab). "Retry all" nahi.
  3. **Aakhri backup ki tareekh (Q-478):** ops page pe owner ka chhota form: tareekh (IST) aur chhota note. Logs service me record, har darj audit me; nayi permission `ops.backup.record` sirf owner ke paas. 8 din se purani tareekh page pe laal (D-323).
  4. **Inbox (Q-479):** ek "Inbox" page, Ops aur Security ke tabs (sirf permission wale), tab aur filter URL me (DS-5.6): "All" ya "Open" (jo alert abhi theek nahi hua). Har row: gambhirta ka badge (rang ke saath "Severity 1" jaisa text), title, kitni baar aur aakhri baar (IST), theek hua to "Resolved"; row kholne pe detail ki side sheet aur item "read". Header me ghanti, dono box ki unread ginti, har 60 second sirf jab tab dikhe. Notify ke page route me optional query `state=open`, jisse ops page bhi khule alerts leta hai.
  5. **Device ki push (Q-480):** haath se likha chhota `sw.js`, sirf push (notification: "Beautinique Master", "Severity 1 alert. Open the Master app.") aur notification ka click (Master ka Inbox kholna); koi cache nahi. Manifest (naam, icon, standalone), taaki iPhone pe Home Screen se push chale. Inbox page ke upar "Alerts on this device" card: halat (on ya off, kaunse box, aakhri test push aur nateeja), "Turn on" (browser ki ijazat sirf isi click pe), "Turn off" aur "Send test push" (notify me naya route, kam rate limit). CSP nahi badalta.
- **Wajah:** Claude ki salah, owner ne paanchon maani. App ka ek call aur services ka andar ka roop app se chhupa; Head of Operations raat ko owner ke bina theek kar sake, aur handlers idempotent hain to retry data nahi dohraata; backup ki tareekh ke liye naya secret nahi; sab alerts ek jagah aur gambhirta pehle; owner ka phone hi raat ka asli device, aur cache ke bina purani build ya data browser me nahi atakta.
- **Chhode vikalp:** (1) har service ka apna route; logs ke ops snapshot me jod. (2) sirf owner, dobara code ke saath; "Retry all". (3) backup command khud live ko bataye (laptop se live pe likhne ki nayi credential); tareekh sirf OPERATIONS me. (4) do alag inbox pages; ginti ka polling nahi. (5) `vite-plugin-pwa` (Workbox); sirf desktop browser.
- **Kab dobara khulega:** owner khud khole; ya backup command (`27-operations` ST-8) bane aur owner tareekh khud likhwana chahe; ya offline ki zaroorat aaye.
- **Kisne, kab:** owner, 2026-12-14. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-476 se Q-480 `Tay`. [tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) me ST-2 L (4), module 30 points; [PROJECT_PLAN.md](PROJECT_PLAN.md) §4 me R1 564 aur ecosystem 602. D-505 niyam 1 ke hisaab se ST-2 se `/` hi Ops page. Code branch `feat/app-master-ops` pe. **Code ke chhote faisle (Claude):** (a) Naam: contracts me har permission aur route apni maalik service ke naam se shuru hota hai, aur ye routes gateway ke hain, isliye permissions `gateway.ops_status.read`, `gateway.dead_letter.retry`, `gateway.backup.record` aur routes `/api/v1/gateway/ops-status`, `/api/v1/gateway/dead-letters/retry`, `/api/v1/gateway/failed-timers/retry`, `/api/v1/gateway/backup`; matlab wahi jo upar niyam 1 se 3 me. (b) Jo timer saari koshishein karke `failed` hua, uska bhi "Retry", dead letter ki tarah (wahi permission, apna audit kaam `gateway.failedTimer.retried`), kyunki wo bhi raat ko atka kaam hai. (c) Retry aur backup me pehle audit, phir kaam: audit na likha jaa sake to kaam nahi (503). (d) Har jaag ke do chhote records sirf insert se (`booted`, phir sab services ka pehla pass hone pe `swept`), update nahi. (e) Har service ka hissa `backend-events` ke ek ops facade se (`opsFacadeOf`), gateway ki registry me `ops: true` wali services (abhi audit, identity, media, notify); jo service event nahi banati (audit), uska outbox nahi padha jaata. (f) `/` ab Ops; Home hata, aur session ki line Ops ke upar. (g) Inbox aur ghanti ki permission abhi ops box ki (`notify.ops_inbox.read`), kyunki nav me ek hi permission lagti hai aur abhi dono box sirf Master ke paas; sirf security box wala role (ST-5) aaye to nav ko "dono me se koi" chahiye. (h) `sw.js`, `manifest.webmanifest` aur `icon.svg` app ke `public/` me, same origin se; CSP nahi badla. Push ka title aur text notify bhejta hai (D-483); `sw.js` ka apna text sirf khaali payload pe. Roz ka test aur "Send test push" ek hi push: "A test of the alerts on this device. Open the Beautinique Master app." (i) Header ki ghanti ke liye `frontend-app-shell` ke `StaffLayout` (aur `frontend-auth-ui` ke `StaffSession`) me naya `actions` slot, theme ke button se pehle. (j) Backup ka din calendar se nahi, aaj se pichhle 31 din ki list se: calendar ka code pehli load me 49 kB jodta tha (357.1 kB, budget 350; DS-10.9, D-506); list ke saath 318.4 kB. (k) FL-3 ka E2E ab sign-in ke baad heading "Ops" dekhta hai. (l) Ek service ke do facades (apna aur ops ka) ka signed path ek hi hai (service aur method), to split mode me gateway ek service ke saare facades ko ek router me jodta hai (`facadesByService`); ek hi naam do facades me ho to boot pe galti. Bundle ka resolver pehle se service aur method se dhoondhta tha.

### D-509. Render ka build aur start repo ki files se

- **Faisla:** Render `bq-live` ka build `sh scripts/render/build.sh` aur start `sh scripts/render/start.sh`; dashboard aur `render.yaml` sirf in files ka naam lete hain. Build file: Render ki build machine ka pnpm wala `store-dir` variable hatana, phir `devEngines` wala npm, `npm ci --include=dev`, aur turbo ka apna binary `node_modules` se (`npx` aur turbo ke node launcher se nahi) gateway aur uski dependencies ke liye. Start file: `exec node --max-old-space-size=256 backend/gateway/dist/main.mjs`.
- **Wajah:** owner ne file wala tareeka chuna (2026-12-14). Render ke build me har turbo task `npm warn Unknown env config "store-dir"` deta tha, aur command badalne ke liye har baar dashboard me haath se badlav hota (Blueprint ki sync abhi nahi, D-485). File me aage ka har badlav PR se aata hai, test ke saath, aur dashboard me naam ek hi baar. `exec` se node hi wo process banta hai, to Render ka SIGTERM seedha gateway ko milta hai.
- **Chhode vikalp:** poori command `render.yaml` aur dashboard me hi (lambi ek line, aur har badlav pe dashboard me haath se).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-14. **Nishaan:** Owner.
- **Asar (Claude):**
  - `render.yaml` ka build filter `scripts/render/**` pe bhi. `scripts/foundation` ka `production-env` test jaanchta hai ki `render.yaml` dono files ka naam le, build file me variable pehle `npm` se pehle hate, `npx` na chale aur turbo `node_modules` se chale, aur start file node ko `exec` kare; comment ki lines command nahi gini jaatin ([tasks/27-operations/TASK.md](tasks/27-operations/TASK.md) §3.1 niyam 5).
  - Variable Render pe env me hai ya npm ki config file me, ye logs se pakka nahi (Render ke build logs me top-level npm ki lines nahi dikhtin). Laptop pe dono haalat banayi: config file me ho to `npx` use har task ko variable bana ke deta hai; dono me `unset` aur `node_modules/.bin/turbo` se warning nahi aati.
  - Dashboard me dono commands owner badalta hai, files ke `release` me pahunchne ke baad ([OWNER_TASKS.md](OWNER_TASKS.md) OT-30); usse pehle purani command chalti rehti hai.
  - Pehla build (2026-12-14) `npm install --global` pe `EROFS` se ruka: Node ki range (D-458) pe Render apna pehle se laga Node 24 (24.24.0) chunta hai, jiska global folder read-only hai; exact 24.22.3 ko Render ek likhne-layak folder me install karta tha. Isliye build file `devEngines` wala npm build ke apne folder (`$HOME/.bq-npm`) me daalti hai aur use `PATH` me sabse aage rakhti hai, `npm ci` se pehle; `production-env` ka test ye bhi jaanchta hai. Read-only Node 24 ke Linux container me poora build hara (npm 12.2.3, turbo ke 16 tasks, `store-dir` ki warning nahi).
  - Doosra build (PR #188 ke baad) turbo ke tasks me `EBADDEVENGINES` pe ruka: turbo ne har task ke liye `/usr/bin/npm` (Node ka npm 11) liya, jabki shell ke PATH me build ka npm 12 sabse aage tha. Wajah: turbo `node_modules/.bin/turbo` se, yani ek node script se chalta tha, aur Render ka `node` apne chalaye kaam ke PATH me apna folder (Node ke npm ke saath) sabse aage rakhta hai; turbo har task ka npm PATH se dhoondhta hai. Pichhle safal build me `npx turbo` ko bhi node ka folder pehle mila tha, par tab us folder ka npm hi 12 kar diya gaya tha. Isliye build file turbo ka apna binary (`node_modules/@turbo/*/bin/turbo`) chalati hai; `production-env` launcher ko bhi pakadta hai. Linux container me Render jaisa node (PATH me apna folder aage karne wala) banake: purani file wahi `EBADDEVENGINES` deti hai, nayi hari.

### D-510. Live ke pehle Master ke baad ke fix: apne kadam ka audit, alerts ke note aur ek saath "put right"

- **Faisla:** (1) Audit ek aur haalat maanta hai: event ke envelope me account ho, audit data me actor na ho, aur target wahi account ho, yaani insaan ka apna kadam bina session (setup, ya recovery codes se reset, D-491). Entry me actor nahi, account target se dikhta hai; baaki milaan D-486 niyam 3 jaisa. (2) Alerts ki list me "note": jisme kuch theek karna nahi, sirf padhna (`audit.day.summary` aur `logs.day.summary`). Note "Open" me kabhi nahi aata (Inbox ka `state=open` aur Ops page ke khule alerts), par apne box aur unread ginti me rehta hai. (3) Notify ka "put right" ek fingerprint ki har khuli row band karta hai, sirf sabse nayi nahi. (4) Master ke Vercel project me Vercel Toolbar band ([OWNER_TASKS.md](OWNER_TASKS.md) OT-31).
- **Wajah:** 2026-12-15 ko live ke pehle Master ke setup ka audit event audit ne har koshish pe mana kiya ("names one actor in its envelope and another in its audit data"): aise kadam pe identity envelope me account likhti hai (D-491) aur data me actor nahi (session nahi hota), jabki audit dono ka ek hona maangta tha. Ops pe `outboxAgeSeconds` ka alert (81, seema 60) aaya, aur event 8 koshishon ke baad dead letter me jaata. Roz ke saar kabhi theek nahi hote, to box ke 365 din tak "Open" me jamte. Ek fingerprint 60 minute baad nayi row banata hai jab purani khuli ho, aur "put right" sirf nayi band karta tha: logs ke 12 Dec ke schema alert ki row 14 Dec tak khuli rahi. Toolbar ka script (`https://vercel.live`) Vercel me login wale ko deployment pe milta hai; CSP use sahi rokti hai, par errors me ginti badhti hai. Owner ne Claude ki teeno salah maani.
- **Chhode vikalp:** identity ki taraf envelope me `system` (kis account ka kadam tha ye khota, aur live ka atka event phir bhi mana hota); saar jaise the waise "Open" me; Toolbar rehne dena (wahi fingerprint dobara alert nahi deta).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Salah maani.
- **Asar (Claude):**
  - Audit ka `entryOfEvent` aur uska test. Identity ke setup aur password reset ke integration test me har outbox event audit ke asli `entryOfEvent` se guzarta hai; ye test purane audit pe live wale isi error se laal hua.
  - Notify ki kinds me `note` aur `NOTE_KINDS`, inbox ke `open` filter me note nahi, route ka test. `resolve` har khuli row band karta hai, test ke saath.
  - Isi branch me: sign-in, setup aur reset ke saajhe `AuthPage` ke `h1` pe naye page ka focus aata hai (DS-8.7), par baaki pages ki tarah `focus:outline-none` nahi tha, to heading pe border dikhti thi (owner ne live pe dekha). Class aur test; laptop pe Master me dekha ki focus heading pe hai aur outline nahi.
  - Inbox ki detail me note pe "Put right: Not yet" abhi bhi dikhta hai (API me note ka nishaan nahi).
  - Live ka atka event deploy ke baad Ops page ke "Retry" se.

### D-511. Poore page ki teen halaton ki powder compact wali art

- **Faisla:** Server ke jaagne ka parda, poore page ka "Not found" aur poora page jo load na hua, teeno ek hi art ke saath: peeche brand ke rangon ke halke baadal aur chamakte kann, aur beech me powder compact. "Not found" me bada "404" jiska "0" khaali compact hai, "Error 404" ki pill, "Go to Home" aur, app me pichhla page ho to, "Go back". Load na hua page bada "Oops" dikhata hai jiska "O" toota compact hai aur usse powder girta hai; saath me server ka sandesh, "Ref" aur "Try again" pehle jaise (DS-6.6). Jaagne ke parde pe tairta compact, app ka naam, andaaze wali progress aur "Waiting 0:42" jaisa samay. Art sirf sajawat hai (screen reader se chhupi), rang sirf theme ke tokens se, aur CSS ki shapes se bani hai, SVG nahi (SVG sirf icons, CR-26). Animation `motion` se, sirf `transform` aur `opacity`; reduced motion pe art ruki rehti hai (DS-4.12). Ye har app me ek jaisa hai, staff apps me bhi; baaki screens pe motion ka darja D-473 jaisa hi rehta hai. Page ke andar ka chhota error ya "Not found" (heading 2) pehle jaisa icon wala rehta hai.
- **Wajah:** owner ne kaha ki ye teen pages zyada sundar aur brand jaise hon (2026-12-15). Ye pages kam dikhte hain par mushkil ghadi me dikhte hain (server so raha, galat address, kuch toota), to yahan brand ki pehchaan aur thodi raahat kaam aati hai.
- **Chhode vikalp:** art SVG se (CR-26 me iske liye chhoot chahiye hoti); pehle jaisa saada icon wala roop.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Owner.
- **Asar (Claude):**
  - `packages/frontend/app-shell` me nayi file `error-art.tsx` (`Compact`, `ErrorCode`, `PowderBackdrop`). `ErrorState` aur `NotFoundState` heading 1 pe poora page banate hain; `WakeGate` ki screen pe compact aur samay. Tests: 404 ki art aur "Go back" sirf pichhle page pe, "Oops" ka toota compact, reduced motion me ruki art, aur jaagne ke parde pe compact aur "Waiting". App-shell ke playground me light aur dark, 350 aur 1440 px pe dekha (koi side-scroll nahi), aur reduced motion me baadal ruke.
  - Shell ke ek test me tab ke title ka intezaar: title effect me aata hai, aur thande run me test use pehle padh leta tha.
  - `.claude/launch.json` me app-shell ka playground (port 5179).

### D-512. Ops ka alert process badalne ke baad bhi "put right"

- **Faisla:** Logs ka ops snapshot har naye process me har measure ko pehli baar dekhte hi, wo seema ke neeche ho to, uska "put right" ek baar bhejta hai. Pehle "put right" sirf usi process se jaata tha jisne alert uthaya tha.
- **Wajah:** kaunsa measure seema ke upar gaya, ye yaad sirf process ki memory me thi. Free Render pe server 15 minute khaali rehne pe so jaata hai, to alert uthane wala process khatam ho jaata aur naya process use kabhi band nahi karta. 2026-12-15 ko `outboxAgeSeconds` (identity) ke do alert isi wajah se "Open" me atke rahe, jabki outbox khaali ho chuka tha. Owner ne Claude ki salah maani.
- **Chhode vikalp:** "upar gaya" ki yaad database me rakhna (har snapshot pe likhna, aur kai process hon to jhagda); har snapshot pe har measure ka "put right" (har minute bekaar padhai).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Salah maani.
- **Asar (Claude):** `backend/logs/src/ops.ts` me process ke dekhe measures ka set; notify ka "put right" khuli row na ho to sirf ek padhai hai (D-510), to har jaag pe har measure ki ek padhai. Tests: naya process seema ke neeche wala measure ek baar band karta hai, seema ke upar wala pehle uthata hai; purane tests me pehli nazar ke "put right" jude, gateway ke ops integration test me bhi (har module ke DB pool ka ek). Deploy ke baad atke dono alert agle jaag pe apne aap band hone chahiye.

### D-513. Sign-in ke code step pe focus code ke field pe

- **Faisla:** Staff sign-in me password ke baad "Step 2 of 2" aate hi focus authenticator code ke field pe jaata hai; "Use a recovery code" dabane pe recovery code ke field pe, aur wapas authenticator pe uske field pe.
- **Wajah:** owner ne poochha ki code ke input pe focus kyun nahi (2026-12-15). Insaan ne abhi password bheja hai aur agla kaam sirf code hai: phone pe ankon wala keyboard turant khulta hai, aur screen reader field ka naam padhta hai. Ye focus insaan ke apne kadam ke baad aata hai, page khulte hi nahi.
- **Chhode vikalp:** focus jaisa tha (pichhla button hatne se kahin nahi), ya step ki heading pe.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Owner.
- **Asar (Claude):** `packages/frontend/auth-ui/src/sign-in.tsx` ke dono fields pe `autoFocus`, aur sign-in ke test me dono jagah focus ki jaanch.

### D-514. Har scrollbar patla (6 px), gol aur theme ke rang ka

- **Faisla:** Har app ka har scrollbar (page ka bhi, dialog, list aur picker ka bhi) 6 px chauda, gol, thumb `border-strong` rang ka (hover pe `foreground-muted`) aur track transparent. Firefox me, jahan ye roop nahi banta, standard `thin` aur wahi rang.
- **Wajah:** owner ne kaha ki scrollbar aur patla, ekdum chhota ho (2026-12-15). Pehle page pe browser ka default scrollbar (Chrome me lagbhag 15 px) aata tha, aur sirf kuch dibbon me standard `thin`.
- **Chhode vikalp:** sirf standard `scrollbar-width: thin` (Chrome aur Edge me 6 px jitna patla nahi hota).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Owner.
- **Asar (Claude):** `packages/frontend/styles` ki base CSS me `::-webkit-scrollbar` (Chrome, Edge, Safari) aur `@supports not selector(::-webkit-scrollbar)` ke andar Firefox ka `thin`; dono saath hon to Chrome standard wala padhta, isliye standard sirf Firefox ke liye. Components (Dialog, Popover, picker, HierarchySelect) se `scrollbar-thin` hata, warna wahan Chrome purana `thin` dikhata. Styles ke test me jaanch; app-shell ke playground me page ka scrollbar 6 px naapa.

### D-515. Demo ki patti nahi; demo ka sandesh sign-up pe

- **Faisla:** Kisi bhi app ke upar "Demo store: no real sales, payments or deliveries." ki patti nahi (D-145 niyam 1 hata). Demo hone ki baat sign-up form ke neeche ek line me, jaise sign-in form ke neeche app ke address wali line hai: ki ye ek demo hai aur isme koi asli payment, bikri ya delivery nahi. Jahan sign-up nahi (staff apps: account invite se), wahan ye line nahi. D-145 ke baaki niyam (PDF pe SPECIMEN, DUMMY badge, demo reviews ka nishaan) waise hi.
- **Wajah:** owner ne kaha ki har page ke upar ki patti ki zaroorat nahi (2026-12-15); account banate waqt hi bata dena kaafi hai. Order sirf allowlist walon ka hota hai (D-133) aur payment test mode me (D-026), to anjaan visitor ka asli kharid ka jokhim pehle se kam hai.
- **Chhode vikalp:** sirf staff apps se patti hatana aur bahar ke logon wale apps (Customer, Seller, Creator, Delivery) me rakhna (Claude ki salah thi); patti har jagah jaisi thi.
- **Kab dobara khulega:** owner khud khole, ya CL-079 ki kanooni jaanch me product page ya checkout pe nishaan zaroori nikle.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Owner.
- **Asar (Claude):** `frontend-app-shell` se `DemoStrip`, `AppRoot` ka `demo` prop aur jaagne ke parde ka `top` slot hata (sirf patti ke liye tha); test aur browser ka playground spec. Master me patti hatne se page bhi utna (28 px) scroll nahi hota. Sign-up ka sandesh us app ke sign-up ke kaam ke saath (customer, seller, creator, delivery ke TASK.md). DESIGN DS-2.6 aur DS-9.14, COMPLIANCE CL-079, RULES, ACCEPTANCE AC-CUSTOMER-8, GLOSSARY aur TASK 03, 16, 20 badle.

### D-516. Sign-in, setup aur reset ka page: baayein brand ka panel, daayein form

- **Faisla:** Sign-in, setup aur reset (aur aage har sign-up) ka page 1024 px se do hisson me: baayein brand ka panel aur daayein form, jo apne aap scroll hota hai; usse chhoti screen pe sirf form. Panel me upar Beautinique aur app ka naam, beech me tairta powder compact aur chalte powder ke baadal (D-511 ki art), app ka headline aur uski teen khaas baatein icon ke saath, aur neeche Beautinique kya hai (ek line aur teen chips: "Expiry on every product", "Sellers checked first", "Every charge shown"). Dikhawat har app me ek jaisi; headline aur baatein har app apne config (`pitch`) se deta hai, aur bina pitch ke panel sirf brand dikhata hai. Form ka card, app ka naam aur uska tay address (DS-5.10) pehle jaise.
- **Wajah:** owner ne kaha ki sign-in aur sign-up bahut saade form lagte hain, aur baayein Beautinique ki marketing premium UI ke saath ho (2026-12-15). Owner ne teeno vikalp ek saath chune: app ke hisaab se headline aur baatein, Beautinique ki marketing, aur art.
- **Chhode vikalp:** sirf ek (app ki baatein, ya sirf Beautinique ki marketing, ya sirf art); panel 768 px se (form tang hota).
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Owner.
- **Asar (Claude):** `packages/frontend/auth-ui` ka `AuthPage` (panel `aside` "About Beautinique", headline `h1` nahi taaki page ka ek hi `h1` form ka title rahe; reduced motion pe art aur aana ruke), `StaffAuthConfig.pitch` (`AuthPitch`); app-shell se `Compact`, `ErrorCode` aur `PowderBackdrop` export; Master ka pitch: "Run Beautinique from one place." (ops ek nazar me, har device pe alerts, har kaam ka record). Auth-ui ke playground me 1440, 1024 aur 1023 px, 520 px ki height, phone (350 px) aur light aur dark me dekha.

### D-517. `20-app-master` ST-3 ka roop: audit ki entries, security events aur request logs

- **Faisla:** ([tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) §3 niyam 4, sawal Q-481 se Q-485):
  1. **Ek page, teen tabs (Q-481):** Master me ek page "Audit" (`/audit`), tabs "Entries", "Security events" aur "Request logs", har tab sirf apni permission se; tab, khidki aur filters URL me (DS-5.6). Entry ya event ki detail me uski request id se "Request logs" tab, usi request aur uske aas-paas ki khidki ke saath.
  2. **Ek jaanch ki ek wajah (Q-482):** page khulte hi kuch nahi padha jaata. Upar wajah ka box (ginti ke saath), khidki aur filters, aur "Show". Wajah page pe rehte tak sirf app ki memory me (URL ya browser storage me nahi): "Load more", filter aur tab badalna usi wajah se, "Change reason" se nayi; page chhodne ya reload pe khaali. Dobara code StepUpDialog apne aap maangta hai (pichhla code 5 minute se purana ho to). App apne aap kabhi dobara nahi padhta (window pe wapas aana, net wapas aana, timer), kyunki har padhna ek audit entry hai.
  3. **Samay ki khidki (Q-483):** taiyaar khidkiyan (entries aur security events: "Last 24 hours" pehle se, "Last 7 days", "Last 31 days"; request logs: "Last 15 minutes", "Last hour" pehle se, "Last 6 hours", "Last 24 hours") aur "Custom" pe DS-6.2 ka DateRangePicker time ke saath, seema (31 din, 24 ghante) picker me hi. Picker `frontend-components` ki nayi entry `@beautinique/frontend-components/date-picker` se, taaki calendar sirf Audit page ke chunk me aaye aur pehli load na badhe (D-506).
  4. **Table (Q-484):** `03-frontend-kit` ST-11 (`@beautinique/frontend-data-table`) charan 3 se charan 1 me, react-aria ke Table pe: columns, sticky header, cursor se "Load more", `md` se chhoti screen pe cards, row se detail ki side sheet, khaali, load aur galti ki halat, chhupi jaankari pe "Show details" (DS-10.5), aur `/` aur `?` (DS-5.6). Teeno lists isi pe; R1 ke kul points nahi badlte.
  5. **"Kaun" (Q-485):** account id se, bina naye route ke: list me apna account "You", baaki ka chhota id (detail me poora, copy ke saath); detail me "Only this account" aur "Only this request". Email se dhoondhna Master ke roles aur accounts ki screen (ST-7) ke saath.
- **Wajah:** Claude ki salah, owner ne paanchon maani. Sidebar chhota aur ek jaanch ke teeno hisse ek jagah; wajah ek baar likhi jaaye par URL, history aur Vercel ke logs me na jaaye; DS-6.2 ka picker aur pehli load ka budget dono; table ek baar bane aur aage ki har staff list us pe; backend ka koi naya route nahi aur list me kisi ka email nahi.
- **Chhode vikalp:** (1) sidebar me "Audit" ka group aur teen pages; teen alag nav items. (2) har padhne pe wajah; poore session ki ek wajah. (3) sirf taiyaar khidkiyan aur din ki list; DateRangePicker seedha (budget toot-ta). (4) Master ki apni table; Inbox jaisi rows. (5) email abhi (identity ka naya route aur list me email); list me id aur dhoondhna email se.
- **Kab dobara khulega:** owner khud khole; ya Master ke roles aur accounts ki screen (ST-7) aaye aur email se dhoondhna judna ho; ya Internal Auditor ka role bane aur uski seema (sirf manzooriyan, refunds aur payouts) ka filter chahiye.
- **Kisne, kab:** owner, 2026-12-15. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-481 se Q-485 `Tay`. [tasks/20-app-master/TASK.md](tasks/20-app-master/TASK.md) me ST-3 ka code ka roop aur ST-3 ho gaya (10 / 30); [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) me ST-11 charan 1 me aur ho gaya (§3.10, 28 / 48), aur components me `TextArea` aur `/date-picker` ki entry (`unbundle`, §3.3). Code ke chhote faisle: page ki permission `audit.entries.read` (route ka `handle` ek hi permission leta hai; Internal Auditor ke paas bhi yahi hogi), Back pichhli read memory se dikhata hai (dobara nahi padhta), page chhodne pe saari reads cache se hatti hain, preset ki khidki code ke baad pehle page ke read pe banti hai aur ek minute aage khatm hoti hai (read ki apni entry usme; "Load more" wahi khidki), request id ke aas-paas ki khidki ±30 minute, aur request logs ki nayi line ek minute tak me (60 second ke chunk, D-479). Manual [manuals/master/MASTER.md](manuals/master/MASTER.md) me "Audit", [testing/MASTER.md](testing/MASTER.md) ki teen rows `Test ke liye taiyar`, FL-3 ke E2E me Audit. Code PR #200 (`a0f5091`) se `prerelease` me, release PR #201 (`d54632d`) se 2026-12-16 ko live, aur live pe jaancha ([testing/MASTER.md](testing/MASTER.md) §4).

### D-518. Live pe client ka IP: Render ke 3 hops

- **Faisla:** (SR-003, sawal Q-486; D-480 niyam 2 badla) Render ke raaste `X-Forwarded-For` me teen entry judti hain: Cloudflare caller ka pata likhta hai, Render ka edge Cloudflare ke edge ka pata jodta hai, aur Render ka andar ka proxy apna private pata. Isliye live ka `GATEWAY_PROXY_HOPS` 3 (laptop aur test 0); app ke rewrite (sahi secret) ke raaste ek aur, kul 4, yaani app platform ka likha caller ka pata. `clientIpOf` ka niyam wahi: daayein se ginti, caller ki likhi entry kabhi nahi. Live smoke ka SR-003 check ab: seedhe `/wake` aur app ke raaste, dono ki request logs ke "Network" me apna hi pata, jhoothe `X-Forwarded-For` ke saath bhi (sirf "jhootha pata nahi" kaafi nahi).
- **Wajah:** Claude ki salah, owner ne maani. 2026-12-18 ki live naap (laptop se chaar request apne request id ke saath, Master ki Request logs me): seedhi request ki daayein wali entry Render ka andar ka private pata, app ke raaste daayein se doosri Cloudflare ka edge (har request pe naya). Headers kahin log nahi hote; Cloudflare ka likha bartaav aur doosre projects ki Vercel → Render ki naapi chain bhi yahi kehte hain. D-480 ne yahi socha tha: farak nikle to sirf env, code nahi; env badalte hi fix live, bina release ke.
- **Chhode vikalp:** Cloudflare ka header (seedhi request pe `CF-Connecting-IP`, app ke raaste Cloudflare ki jodi entry ke theek baayein wali): Render ke andar ke proxies kam-zyada hon to bhi sahi, par Render ye header aage deta hai ya nahi ye deploy se pehle dekh nahi sakte, Render kabhi Cloudflare chhode to caller ye header khud bhej ke apna pata chun sakta hai, aur kernel package me naya code.
- **Kab dobara khulega:** owner khud khole; ya live smoke ke "Network" me phir kisi proxy ka pata dikhe (Render ne apne andar proxy joda ya hataya).
- **Kisne, kab:** owner, 2026-12-18. **Nishaan:** Salah maani.
- **Asar (Claude):** [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) Q-486 `Tay`. `render.yaml` me 3; [OPERATIONS.md](OPERATIONS.md) §4 ki row aur §3 niyam 9 (live smoke); [security/SECURITY_REQUIREMENTS.md](security/SECURITY_REQUIREMENTS.md) SR-003; [tasks/09-gateway/TASK.md](tasks/09-gateway/TASK.md) §3.2 niyam 2. Code me sirf comments (Render 3). Tests me live ki naapi chain: `clientIpOf` ke (seedhi, app ke raaste, baayein jhoothi entries, aur purani ginti 1 se proxy ka pata), gateway ke edge ke (app ke raaste chaar entry, jhoothi entry ke saath bhi) aur `/wake` ki seema ke (har request pe badalta edge aur andar ka proxy, phir bhi ek network). `backend-server-kit` ki badli lines ka mutation: sirf comment, 0 mutant. Code PR #202 se `prerelease` me (`f733baf`). Live ki env owner ne Render me 3 ki (2026-12-18), agle deploy se laagu; uske baad chaar test request dobara.

### D-519. Saath rakhe fields ke box ek line me, aur "Confirm it's you" me focus code pe

- **Faisla:**
  1. **Ek row ke fields (DS-6.11):** fields jo saath-saath (ek row me) hon, unke box hamesha ek line me, chahe kisi label ke neeche ki hint lambi ho, kisi ki hint na ho, ya kisi box ke neeche galti aaye. Har field do hisse: "head" (label aur hint) aur "body" (box, phir galti). `frontend-components` ka `FieldRow` saath rakhe fields ko row ke do tracks baantne deta hai (CSS subgrid): har field ka head ek hi uchai ka, to box ek line me, aur ek field ki galti baaki box nahi khiskaati. Phone pe ek column me fields upar-neeche. Har app me fields ki har side-by-side row `FieldRow` se.
  2. **"Confirm it's you" (StepUpDialog) me focus:** dialog khulte hi focus authenticator code ke field pe; "Use a recovery code" pe recovery code ke field pe, aur wapas authenticator pe code ke field pe (sign-in jaisa, D-513).
- **Wajah:** owner ne 2026-12-18 ko dikhaya ki Master ke Audit ke filters (Account id, Request id, Action) aur Ops ke "Last backup" (din aur Note) me box upar-neeche hain, aur "Confirm it's you" khulne pe code ke input pe focus nahi. Box ek line me na hon to screen adhoori lagti hai (premium UI, D-473). Dialog sirf code maangta hai: focus wahin ho to phone pe ankon wala keyboard turant khulta hai, aur screen reader field ka naam padhta hai.
- **Chhode vikalp:** (1) hint box ke neeche (har form ka roop badalta); (2) row me box neeche se milana (tab labels upar-neeche, aur galti aane pe box phir khiskte); (3) har screen pe haath se hint ki uchai. Dialog me focus heading pe ya dialog pe.
- **Kab dobara khulega:** owner khud khole.
- **Kisne, kab:** owner, 2026-12-18. **Nishaan:** Owner.
- **Asar (Claude):** `packages/frontend/components/src/field.tsx` me `fieldStyles` ke naye hisse `head` aur `body`, `FieldParts` aur `Field` dono hisson me, aur naya `FieldRow` (export bhi); `hierarchy-select.tsx` bhi head aur body me; playground ka "Fields" `FieldRow` pe, aur browser test (hint wala aur bina hint wala box ek line me, galti pe koi box nahi khiskta, phone pe upar-neeche). Master: Audit ki "Window" aur filters ki rows aur Ops ka backup form `FieldRow` pe. `packages/frontend/auth-ui/src/step-up.tsx` ke dono fields pe `autoFocus`, aur step-up ke test me focus ki jaanch (bina fix ke fail). [DESIGN.md](DESIGN.md) DS-6.11, [tasks/03-frontend-kit/TASK.md](tasks/03-frontend-kit/TASK.md) §3.3, [testing/COMMON.md](testing/COMMON.md) niyam 8 aur [testing/MASTER.md](testing/MASTER.md). `frontend-components` 2.0.0 abhi publish nahi hua (D-517), to ye usi me. Code PR #202 se `prerelease` me (`f733baf`).

## Change log

| Version              | Date                     | Badlav                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| v1.0.0 se v1.14.60   | 2026-11-17 se 2026-11-22 | Faisle D-001 se D-454; har badlav ka poora itihaas git me (D-442).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| v1.14.61 se v1.14.71 | 2026-11-23               | D-455: implementation stage khula; D-443 badla; D-456: private files B2 (EU Central) pe; D-439 badla; D-457: purane code ki local files aur `external.command` (D-455 badla); D-458: Node aur npm ka pin; D-459: helpers, types aur constants kahan rehte hain; D-460: backup folder `backups/`; D-461: dependency updates (security alert, images, cooldown), D-336 me jod; D-462: do laptop, primary pe code aur secondary pe containers.                                                                                                                                                                                                                        |
| v1.14.72 se v1.14.74 | 2026-11-24               | D-463: secondary ka purana data nahi mitna, Ubuntu usi HDD ke partition 3 pe (dual boot), D: ke Recycle Bin ki deleted files copy nahi; D-462 badla. Ubuntu Server 26.04 LTS (latest LTS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| v1.14.75 se v1.14.78 | 2026-11-25               | D-462 badla: `dev-data:copy` secondary ka MongoDB khud bina tunnel uthata hai; local `infra:down` secondary ka tunnel nahi chhoota; network phone ka hotspot, secondary ka naam `bq-infra.local`. QA audit ke baad: D-441 badla (Claude ke liye har `.env.*` ka deny, env file ka pehra case ke bina), D-445 badla (naam ke saath publish me zaroori dependency saath), D-462 badla (configdb ka naam wala volume, copy se pehle local snapshot, tunnel ka pid `ssh` ho to hi, snapshot sirf development project ke `down` pe); code review ke baad D-445 aur D-462 ki "Badla" lines saaf (tag job sirf isi run ke versions, `dev-data:restore -- --before-copy`). |
| v1.14.79 se v1.14.82 | 2026-11-26               | D-464: code me sahi data structure aur algorithm (DSA), RULES CR-40. Index me D-463 ki row (record pehle se tha). D-464 ka purana `matchRoute` ab `createRouteMatcher` (trie). D-465: `02-platform` ke design (ST-3, ST-4, log me key rahe value `[redacted]`, pino-pretty development me, phone). D-466: ST-5 (`backend-server-kit`) ke design faisle maane, aur `IdempotencyStore` ke port me claim.                                                                                                                                                                                                                                                             |
| v1.14.83 se v1.14.87 | 2026-11-27               | D-467: `02-platform` ST-6 (`backend-mongo`) ke 12 design faisle maane (owner). D-468: ST-7 (`backend-events`) ke 12 design faisle maane (owner). D-469: ST-8 (`backend-crypto`) ke 11 design faisle maane (owner). D-470: RT-13 ka lint (owner ne scope tay kiya, `Date()` bhi). D-471: ST-9 (`backend-media`) ke 9 design faisle maane (owner), (3) aur (4) docs ke baad badle.                                                                                                                                                                                                                                                                                   |
| v1.14.89             | 2026-11-29               | D-472: `02-platform` ST-10 (mutation) ke faisle maane (owner); bache mutants ka ilaaj ST-10 ke PR me (owner ne chuna). D-472 me incremental hata, aur ST-10 tak mutation ke containers primary pe (owner).                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| v1.14.90 se v1.14.105 | 2026-12-01               | D-479: pehle kadam ka roop (service ka dhaancha, composition root, logs ke chunks, `/health`, `/ready` sirf secret header se, har workspace ka tsdown build aur Render pe ek deploy) maana (owner). D-478: charan 1 ke andar ka kram, chalta dhaancha pehle (owner). D-477: `03-frontend-kit` ST-4 (`frontend-api-client`) ka roop maana (owner); D-477 ka asar: ST-4 ka code. D-476: `03-frontend-kit` ST-2 (`frontend-icons`) ka roop maana (owner); D-476 ka asar: ST-2 ka code. D-475: `03-frontend-kit` ST-3 ka roop, showcase me Customer home ka mock, aur Playwright ka apna Chromium (owner). D-474: `03-frontend-kit` ST-1 (`frontend-styles`) ke faisle maane, bade sizes sirf Customer, fonts google/fonts se, hover, subtle, `neutral` tone, gradient aur `overlay` ke tokens, aur palette ke shades ki classes nahi (owner). D-473: frontend ka UI premium, poori tarah animated aur optimized; `motion`, react-aria-components shadcn jaise tareeke se, motion ka darja app parivaar se, screens 350 se 1920 px (owner, Q-395 se Q-397). D-475 ka asar: ST-3 ka code. D-474 aur D-475 ka code `prerelease` me (PR #122, #123). D-476 ka code `prerelease` me (PR #124). D-477 ka code `prerelease` me (PR #125). |
| v1.14.106 se v1.14.111 | 2026-12-02 | D-479 ka code `prerelease` me (PR #126). D-480: doosre kadam ka roop (edge ka ek pehra, Render ke hops se asli IP, `/wake`, 30 s, SR-102 ka pehra, `render.yaml` aur live env keys ki table) maana (owner). D-480 ka code `prerelease` me (PR #128). D-481: purane live deploy band (Vercel ke 11 projects pause, Render `bq-live` suspend), naya project unhi ko kadam-kadam chalu karta hai (owner). D-482: `07-notify` charan 1 ka roop, saari 10 salah maani (owner); pehle PR ke code ke chhote faisle uske Asar me. |
| v1.14.112 se v1.14.122 | 2026-12-03 | D-482 ke pehle PR ka code `prerelease` me (PR #129). D-483: `07-notify` ST-3 aur ST-4 ka baaki roop (saajhe box, alert ka email, alerts ki band list, contracts me service ke routes), chaaron salah maani (owner); uska Asar, aur D-483 ka code PR #130 se `prerelease` me. D-484: `08-identity` se pehle ka QA audit (deploy ka raasta), Gate 1 ki chhe salah maani aur audit ka tareeka (owner). D-485: QA audit ke nateejon pe faisle (`render.yaml` me live ke naam `bq-live` aur `bq-live-kv`, `HEAD /health`, live pe sirf `https:` origins, logs ka `/ready`). D-486: `05-audit` ka roop, owner ne saari 10 salah maani (Q-398 se Q-407); uske Asar me pehle PR ke code ke chhote faisle. D-487: audit ke doosre PR ke do sawal (chunk ki umar code me, padhne pe wajah aur khidki), owner ne dono salah maani (Q-408, Q-409); uske Asar me doosre PR ke code ke chhote faisle. D-488: `08-identity` charan 1 ka roop (pehla Master laptop ke command aur setup token se, staff ka reset email code aur authenticator se, teen PR, live pehle PR se), owner ne teeno salah maani (Q-410 se Q-412). |
| v1.14.123 se v1.14.128 | 2026-12-04 | D-488 ke pehle PR (ST-1 aur ST-2) ka code branch pe, phir PR #137 se `prerelease` me; uske Asar me code ke chhote faisle 6 se 12 (resolver gateway me, audit me sirf `kind`, spray, codes ki ginti, reset ki body me `app`, `IDENTITY_NOT_ALLOWLISTED`, leak ki jaanch ka fake). D-441 me private env folder ka naam `PRODUCTION-ENVs` (owner): sirf live ki `.env.production` aur `.env.release`. D-472 me (13): kernel packages ka poora mutation run CI me, hafte me ek baar raat me aur haath se bhi, file permanent; PR ka gate pehle jaisa sirf badli lines (owner); uske Asar me workflow ke chhote faisle. D-472 me (14): timeouts ka record, `/mutation-timeouts` se Monday ka plan [MUTATION_TIMEOUTS.md](MUTATION_TIMEOUTS.md) me (owner). D-490: Dependabot ka jo major abhi liya nahi ja sakta wo naam aur version se ignore, abhi TypeScript 7 aur `@types/node` 25+; pehli run ka group (PR #141) fix ke saath naye PR se. D-478 me owner ka jod: pehla live deploy `08-identity` ST-3 ke PR ke merge se pehle. D-489: `08-identity` ST-3 ka roop (sign-in ka pehla kadam aur ticket, har request pe database se jaanch abhi ke liye aur Redis gateway ST-3 me, signing keys sirf memory me), owner ne teeno salah maani (Q-413 se Q-415); uske Asar me code ke chhote faisle. D-489 me owner ka jod: refresh me khoye aur der se pahunche jawab ka niyam (wahi agla token 60 s tak, baad me naya token, kabhi na pahuncha token lautne pe copy); chhote faisle 3, 5 aur 9 sudhare, 11 juda; D-489 ka code branch pe. |
| v1.14.129 se v1.14.134 | 2026-12-07 | D-472 me (15): kernel packages ka poora mutation run har package ki apni job me saath-saath (owner ne kaha sahi ho to karo; Claude ki jaanch: sahi); uske Asar me plan job, `reports` job, sabka ek `sha` aur back-merge ka pehra (2026-12-06 ka schedule run hotfix PR #150 ke bina `prerelease` pe chala). D-472 me (16): poore run ka haath ka run `prerelease` pe, hotfix pe uski apni branch, `release` pe nahi (owner ne salah maani). D-472 me (17): timeouts ka 60 second ka rerun `npm run mutation -- --timeouts <reports>` (owner ne plan ka pehla kadam chuna); uske Asar me places ka Ignore plugin; phir (owner ne haan kahi) har jagah ka apna run aur containers, tests ka apna fail point lock, aur `money` ke test me error ki class; SR-036 ke page loop ki seema; ticker me ek timer ek tick me ek baar. |
| v1.14.135 | 2026-12-08 | D-472 me (18): run 47984155143 ke baad owner ne kaha ki timeouts me jo fix ho sake wo sab, Ignored me jitne ho sakein, RuntimeError ke liye jo karna pade, result 100%, aur ye issues aage ke runs me wapas na aayen; uske Asar (y) me kernel packages me koi `Stryker disable` nahi, `mutation:changed` me Timeout aur Ignored bhi fail, har package me modules ke load ka test, `setUpOnce`, test file ke bahar ki calls ka pehra, aur har loop, retry aur intezaar ki seema. |
| v1.14.136 se v1.14.140 | 2026-12-09 | Index me D-489 ki row. D-489 ke Asar ke chhote faisle 2 me: cookie wala jawab hamesha `private, no-store` aur `SameSite` ki jaanch runtime pe bhi (PR #138 ki branch `prerelease` ke saath mili). D-489 ke Asar me PR #138 merge (`1f15966`, 2026-12-09), release PR #160 (`67306c0`). D-491: `08-identity` ST-4 ka roop (Q-416 se Q-419), chaaron salah maani (owner), aur Asar me code ke chhote faisle 1 se 12 (code ke saath: errors teeno 400, step-up ka path, roles ka seed har start pe, setup me `app`, reset ek transaction me, naye alerts). D-492: `09-gateway` ST-3 se ST-5 ka roop (Q-420 se Q-422), teeno salah maani (owner), aur Asar me code ke chhote faisle 1 se 9. |
| v1.14.141 se v1.14.157 | 2026-12-10 | D-492 niyam 2 me owner ka jod: Valkey band pe IP network ki kul seema 600 hi; Asar me niyam 10, ST-4 aur ST-5 ke code ke chhote faisle. D-493: `04-logs` ST-2, ST-3 aur ST-5 ka roop (Q-423 se Q-426), owner ne salah maani; index me row. D-494: `04-logs` ST-3 ke bache probes ka roop (Q-427, Q-428), owner ne dono salah maani; index me row. D-494 ke Asar me naye API aur code ke chhote faisle 1 se 4; PR #166 merge (`0d70a1c`). D-495: `06-media` charan 1 ka roop (Q-429 se Q-434), owner ne chhaon salah maani; index me row. D-495 ke Asar me code ke chhote faisle 8 se 12 (Garage, teen bucket, provider ka listener, sirf split, transformations). D-495 ka pehla PR #167 se `prerelease` me. D-495 ke Asar me doosre PR (ST-3 aur ST-4) ke code ke chhote faisle 13 se 20, aur `sharp` ka 512 MB ka naap (Q-435 khula). D-495 me owner ka jod (Q-435): private image ki rakhi copy 3200 px tak. D-496: Cloudinary pe images WebP me, aur Customer app ke Home ka video wala carousel (MP4 aur HLS, apne aap aage, data API se); D-473 badla, D-420 me jod, D-495 Asar (14). D-496 me Q-439: R1 me slides Master app ki screen se, data `11-catalog` me. D-495 note 21 (test mode ka din) aur WebP `f_webp` se (note 14, D-496). PR #168 merge (`c892b0f`): D-495 note 22 aur D-496 ka Asar. D-485 niyam 4 me audit bhi aur D-487 niyam 3 (khoya din), dono owner ke; QA-Q-12 aur QA-Q-14 PR #169 se `prerelease` me (`d141829`). PR #169 merge (`d141829`). D-497: `06-media` ST-5 ka roop (Q-440 se Q-442), owner ne teeno salah maani. |
| v1.14.158 se v1.14.173 | 2026-12-11 | D-497 ke Asar me ST-5 ke code ke chhote faisle. PR #170 merge. D-498: `03-frontend-kit` ST-5 se ST-9 ka roop (Q-443 se Q-448), owner ne chhaon salah maani; session ke route ka path `/api/v1/identity/me` (refresh cookie ka path chhod ke); Asar me pehle PR (ST-5 aur ST-6) ke code ke chhote faisle. D-498 me owner ka jod (niyam 7): gradient Button, saare components premium, OTP ke boxes aur ek button wala `ThemeToggle`; uske chhote faisle Asar me. D-498 niyam 8 (owner): `frontend-authz` permissions ke mutation se bahar (RULES RT-21). D-498 niyam 9 (owner): saat aur components (Checkbox, Radio, Select, ComboBox, DatePicker, ColorPicker, HierarchySelect) isi pehle PR me; unke chhote faisle Asar me; DatePicker me calendar ke neeche time (owner). Toast me swipe se band aur `layout` ka animation (owner), features `domMax`; toast ek list me aane ke kram se, chhupe live regions, swipe button pe se nahi; band karne ke baad timers na rukein, naya toast hamesha dikhe, focus agle toast pe; har toast ka apna samay; Dialog ka `size` aur public `Field` (owner); `ThemeToggle` sirf Dark aur Light, system ke saath jab tak na chuna jaye (owner); band hote overlays focus nahi kheenchte, aur bahar ka press khule box se focus nahi nikalta. D-499: Senior QA review ke Step 1 ke do faisle: rakhi private file ki apni key (salah maani); reset ke code ka email D-482 jaisa request ke andar hi (owner). |
| v1.14.174 se v1.14.184 | 2026-12-12 | D-500: Senior QA review ke Step 2 ke do faisle (keyboard focus ka poora ring, 44 px ka chhoone ka hissa), owner ne dono salah maani. D-501: Senior QA review ke Step 3 ke chaar faisle (permissions ka pehra, bina containers laal tests, CI ka verify, IST ke din `shared-clock` me), owner ne chaaron salah maani; owner ke kehne pe `backend-events` bhi shared helpers pe. D-502: reset ke code ka email jawab ke baad (D-499 niyam 2 badla), owner ne salah maani. QA review ke local issue id hataye, unki jagah Step aur PR. D-503: `03-frontend-kit` ST-7 aur ST-9 ka roop (Q-457 se Q-459), owner ne teeno salah maani: sirf staff ka layout aur naye ST-19 se ST-21, React Router 8.5.3, staff ke idle me screen ka kaam; D-503 ke Asar me code ke chhote faisle 1 se 8; D-503 ka code `prerelease` me (PR #177). D-504: `03-frontend-kit` ST-8 ka roop (Q-460 se Q-467), owner ne aathon salah maani; D-504 ke Asar me code ke chhote faisle 1 se 11; D-504 ka code `prerelease` me (PR #178). D-505: `20-app-master` ST-1 aur `27-operations` ST-2 ka roop (Q-468 se Q-473), owner ne chhaon salah maani. |
| v1.14.185 se v1.14.190 | 2026-12-13 | D-505 ke Asar me ST-1, ST-2 aur ST-22 ke code ke chhote faisle (Vercel ka sirf `routes` wala template, `vercel.json` ka generator aur Vercel ki routing library, `BQ_EDGE_SECRET`, Home pe email, reporter, E2E ka kram). D-506: staff aur partner apps ki pehli load ke JS ka budget 350 KB aur CI ki jaanch abhi se (Q-474), owner ne salah maani. D-505 ke Asar me teen aur: CSP me react-aria ki do styles hash se, zod bina eval, aur E2E ke harness ke niyam (rate-limit ki ginti saaf, idle ka test bina nakli ghadi). D-507: device ki ghadi ka farak HTTP `Date` header se, api-client ka server clock (Q-475), owner ne salah maani. D-507 ke Asar me code ke chhote faisle (rounding ka beech aur 1 second ki chhoot, `serverClockOf`, auth-ui ka default, tests). D-507 ke Asar me FL-3 ka E2E 10 / 10. |
| v1.14.191 se v1.14.198 | 2026-12-14 | D-507 ke Asar me PR #180 ka merge (`7ae5713`). D-508: `20-app-master` ST-2 ka roop (Q-476 se Q-480: ops ka status, dead letter ka retry, backup ki tareekh, inbox aur device ki push), owner ne paanchon salah maani; ST-2 L (4). D-505 Asar 4 badla (owner): har frontend app ki `.env.example`, Master me `BQ_EDGE_SECRET`. D-508 ke Asar me code ke chhote faisle (naam `gateway.*`, failed timer ka retry, audit pehle, backup ka din list se). D-458 badla (owner): Node aur npm ka pin ab range `>=24.22.3 <25` aur `>=12.2.3 <13`. D-509: Render ka build aur start repo ki files se (owner). D-509 ke Asar me Render ka npm build ke apne folder me (pehla build read-only global folder pe ruka). Render ka turbo apne binary se (node launcher se uske tasks ko Node ka purana npm milta tha). |
| v1.14.199 se v1.14.208 | 2026-12-15 | D-505 aur D-506 ke Asar me Master ke pehle live build ki chetavniyan (Vercel ka `cache-dir`, turbo ki env jaanch, Vite ki chunk seema). D-510: live ke pehle Master ke baad ke fix (apne kadam ka audit, alerts ke note, ek saath "put right", Vercel Toolbar), owner ne salah maani. D-511: poore page ki teen halaton ki powder compact wali art (owner). D-512: ops ka alert naye process ki pehli nazar pe "put right" (salah maani). D-513: sign-in ke code step pe focus (owner). D-514: har scrollbar patla (owner). D-515: demo ki patti nahi, sandesh sign-up pe (owner; D-145 niyam 1 hata). D-516: sign-in pages pe baayein brand ka panel (owner). D-517: `20-app-master` ST-3 ka roop (Q-481 se Q-485: ek Audit page, ek jaanch ki ek wajah, picker ki alag entry, `frontend-data-table` abhi, "kaun" account id se), owner ne paanchon salah maani. D-517 ke Asar me code, docs aur chhote faisle. |
| v1.14.209 | 2026-12-16 | D-517 ke Asar me PR #200, release PR #201 aur live ki jaanch. |
| v1.14.210 se v1.14.212 | 2026-12-18 | D-518: live pe client ka IP Render ke 3 hops se, app ke raaste 4 (Q-486; D-480 niyam 2 badla), owner ne salah maani. D-519: saath rakhe fields ke box ek line me (`FieldRow`) aur "Confirm it's you" me focus code pe (owner). D-518 aur D-519 ke Asar me PR #202 ka merge. |
