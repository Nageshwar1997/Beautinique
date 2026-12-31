# TESTING: Common (saare apps)

> **Status:** v1.0.29 (2026-12-31). Owner ki haath ki testing ke saajhe niyam. Har app ki apni file isi folder me; feature bante hi Claude usi PR me us app ki file update karta hai (D-440).

## 1. Har app ki file

| App           | File                                 |
| ------------- | ------------------------------------ |
| Customer      | [CUSTOMER.md](CUSTOMER.md)           |
| Seller        | [SELLER.md](SELLER.md)               |
| Admin         | [ADMIN.md](ADMIN.md)                 |
| Super Admin   | [SUPER_ADMIN.md](SUPER_ADMIN.md)     |
| Master        | [MASTER.md](MASTER.md)               |
| Support Desk  | [SUPPORT_DESK.md](SUPPORT_DESK.md)   |
| Finance       | [FINANCE.md](FINANCE.md)             |
| Logistics Ops | [LOGISTICS_OPS.md](LOGISTICS_OPS.md) |
| Delivery      | [DELIVERY.md](DELIVERY.md)           |
| Growth Studio | [GROWTH_STUDIO.md](GROWTH_STUDIO.md) |
| Creator       | [CREATOR.md](CREATOR.md)             |

Har app ki file me: kya test karna hai (flows aur unki halat), us app ki khaas baatein, aur testing ka record.

## 2. Kab test karna hai

1. **Har release pe:** owner misaal 2 ghante; badle flows pe chhote round (ek flow, ek lakshya, misaal 30 minute) (D-377).
2. **Asli phone, har release se pehle:** Android pe Delivery app ke ek din ka kaam (FL-9, FL-10, return pickup) aur Customer app ka checkout (D-375).
3. **R1 se pehle ek baar:** iPhone pe Customer app ka checkout, home screen pe install aur push (D-375); allowlist ke 1 ya 2 testers ka ek round (D-377).
4. **Screen reader, har release se pehle:** NVDA (Windows) pe desktop apps, TalkBack (Android) pe Customer aur Delivery; R1 se pehle ek baar VoiceOver (iPhone) pe Customer (D-376).

Kis app ki file me kya "Test ke liye taiyar" hai, wahi is round me test hota hai.

## 3. Har screen pe kya dekhna hai

1. Light, dark, aur jahan hai wahan high contrast (Delivery, sign-in, checkout) ([DESIGN.md](../DESIGN.md) §3).
2. Mobile chaudai (320 aur 360 px) pe koi side-scroll nahi, aur desktop pe layout theek (DD-8).
3. Keyboard se poora kaam: Tab ka kram, dikhne wala focus, Enter aur Esc ([DESIGN.md](../DESIGN.md) DS-8.1).
4. Galti ke sandesh saaf aur nazar me (lambe form me neeche ka button dabane pe page galti tak khud sarke), aur galat input pe kya karna hai wo dikhe.
5. Server soya ho to pehle "server jaag raha hai" ka parda, phir app (D-028); parda hatne se pehle kuch na dabayein. App 40 minute chhod ke (doosra tab ya band laptop) lauto aur server so gaya ho to pehle ya doosre click pe yahi parda aaye, sirf "The server took too long to answer" nahi. Parde pe tairta compact, app ka naam, progress aur badhta "Waiting" ka samay (D-511). Khule dialog ke beech server so jaye to parda dialog ke bhi upar aaye, aur jaagne pe dialog usi likhe hue ke saath mile. Network band ho to parda na aaye: "You're offline" ke saath aakhri data dikhta rahe.
6. Paisa aur tareekh `en-IN` roop me (misaal ₹1,229.00).
7. Session aur version (gateway, D-492): sign-out ya doosre device se session band hone ke baad agli request sign-in pe le jaaye (401); kam se kam version se purana app reload ka saaf sandesh dikhaye (426); ek app ki cookie se doosre app ka kaam na ho. Bahut tez baar-baar ek hi kaam (jaise galat sign-in) pe "thodi der baad koshish karein" ka saaf sandesh aur ulti ginti (429, `Retry-After`; sign-in, setup, reset, "Confirm it's you" aur naye recovery codes, sab pe), ginti ke beech poora code likhne pe bhi kuch na jaaye, aur us ke baad kaam phir chale. Backend bana, screens apne app ke saath.
8. **Staff apps ka sign-in aur session (D-504):** Admin, Super Admin, Master, Support Desk, Finance, Logistics Ops aur Growth Studio me ek jaise; Seller me bhi wahi, sirf session 7 din bina kaam ke aur 30 din kul (D-551). Sign-in ke do kadam; galat password ya code pe saaf sandesh aur "Ref"; recovery code ka raasta. Pehla setup: QR aur key, "Copy key", phone pe "Open in authenticator app", 10 recovery codes ("Download", "Print", "I saved them" ke bina "Continue to sign in" nahi); "Finish setup" ka jawab aate hi network band ho to dobara dabane pe sign-in "Your account may be ready" ke saath khule; keyboard ya screen reader se har kadam heading se shuru ho. Reset: "Code expires at ...", "Resend code" 60 second baad, 3 baar tak (phir "You can ask for a new code again later."); "Change password" ka jawab aate hi network band ho to dobara dabane pe sign-in "Your password may be changed" ke saath. Bada kaam: "Confirm it's you" (khulte hi code ke field pe focus, "Use a recovery code" pe recovery code ke field pe; D-519), phir "Verified for 5 minutes" aur us beech agle bade kaam pe code nahi; code ki galti sirf "Confirm" pe, "Cancel", Escape ya bahar tap se band karne pe koi galti nahi, aur code diye bina band karne pe kisi bhi page pe kuch nahi badalta; phone pe dialog har baar dikhe (refresh ke baad pehli baar bhi) aur keyboard khulne pe uske upar rahe. 30 minute bina kaam ke 2 minute pehle chetavni aur "Stay signed in" (network band ho to chetavni band na ho, "You are not kept signed in yet" dikhe); do tab khule hon aur chetavni ke aakhri seconds me ek me "Stay signed in" dabao to dono tab signed in rahein; laptop ko 28 minute se zyada sula ke kholne pe 10 second me chetavni (ya sign-in) aaye; chetavni ka "Sign out" network band karke dabao to bhi "You are not signed out yet"; 12 ghante se 10 minute pehle "Your session ends at ..."; ek tab me sign-out pe baaki tabs bhi sign-in pe, aur khule toast bhi band; do tab sign-in pe hon to ek me sign-in karte hi doosra bhi apne page pe khule; network band karke "Sign out" pe sign-in "You are not signed out yet" aur "Try again" dikhaye, browser band karke app dobara kholne pe bhi account na khule, aur network aate hi form aaye; network bahut dheema ho to bhi "Sign out" dabate hi har tab ka page band ho aur "Signing you out" dikhe, aur 30 minute ke ant pe page turant dhak jaaye; 10 minute baad 3 ya zyada tabs ek saath reload karne pe bhi sab signed in; sign-in ke baad wahi page. Account menu me "Security" pe "My devices" (har app ke chalu sessions, ek ya sab doosre band; D-535) aur naye recovery codes (banate hi doosre browser ka session agli request pe band, yahan ka chalta rahe aur "My devices" me sirf yahi bache; email, aur Master ke Inbox me "New recovery codes were made for an account" (neeche app ka naam); "I saved them" se pehle doosri link ya back button pe "Leave without saving your codes?", par "Sign out" bina sawal; "Make new recovery codes" ka jawab aate hi network band ho to "Your old recovery codes may no longer work" dikhe, naye codes banne tak); 3 ya kam bachein to chetavni. Screens `frontend-auth-ui` me bani, har app me apne module ke saath judengi; tab tak us app ki file me halat "app me judna baaki". 1024 px aur usse badi screen pe baayein brand ka panel (Beautinique, app ka headline aur baatein, chips) aur daayein form jo akela scroll hota hai; chhoti screen pe sirf form (D-516).
9. **Galat address aur toota page (D-511):** app me koi galat address kholo: bada "404" (beech me compact), "Error 404", "Not found", "Go to Home"; app ke andar se aaye ho to "Go back" bhi, aur wo pichhle page pe le jaaye. Load na hua page bada "Oops" (toota compact), server ka sandesh, "Ref" aur jahan theek ho wahan "Try again" dikhaye. Release se pehle khule tab me (sign-in page pe bhi) release ke baad sign-in karo ya koi naya page kholo: ya to page khule, ya "This page did not load" aur "Load again" aaye, jisse naya version signed in khulta hai; kabhi bina button ka page nahi. Phone ya computer me "Reduce motion" chalu ho to ye art hilti nahi.
10. **Khoya jawab (staff apps, D-544):** koi badlav bhejte hi network band karo, phir 15 second me chalu. Form me "The server took too long to answer. Try again." ya "The server can't be reached." aaye, likha hua rahe, aur "Cancel" ke baad page wahi dikhaye jo server pe hai (switch band ho chuka ho to "Keep it open"). Master ke kill switch, allowlist ka "Remove", Ops ka "Retry" aur doosre device ka "Turn off" jo ho chuka use "Not ..." na bolein; page bhi na padha jaaye to "Not known whether ...".
11. **Header ka logo (DS-7.3):** har app ke header me logo (bina background ke) aur app ka naam; dabane pe Home khule. Light me akshar kaala, dark me safed. Phone pe naam kate nahi ("Super Admin" aur "Support Desk" do line me); Customer me phone pe sirf logo.

## 4. Test ka data

1. Sirf demo aur test data. Asli personal data kabhi nahi.
2. Payments sirf test mode me (D-026); UPI ke test me `success@razorpay` jaisa test id.
3. Sign-up aur sign-in sirf allowlist ke emails se (D-133); demo ki har cheez pe demo ka nishaan (D-145).
4. Har tester ka naam ya email record me nahi, sirf alias (misaal "Tester A"); asli pehchaan sirf allowlist ki setting me (D-377, D-436). Repo public hai.

## 5. Record kaise likhein

Har round ki ek line us app ki file ke "Record" me:

| Tareekh | Release ya commit | Tester | Device aur browser | Flow ya feature | Nateeja | Bug |
| ------- | ----------------- | ------ | ------------------ | --------------- | ------- | --- |

- **Nateeja:** `Pass`, `Fail`, ya `Adhoora` (kya bacha, wo saath me).
- "Verified" sirf isi record ya live smoke check se likha jaata hai (D-377 niyam 4); sirf automated test pass hona "verified" nahi.
- Owner bas Claude ko bataye kya dekha aur kya mila; Claude record ki line aur flow ki halat update karta hai.

## 6. Bug mile to

1. Claude ko batayein: kya kiya, kya hona tha, kya hua, device aur browser, aur ho sake to screenshot (bina personal data ke).
2. Security ki galti (jaise doosre ka data dikh gaya) ki detail public issue ya commit me nahi; Claude use private record me rakhta hai ([RULES.md](../RULES.md) RT-39, D-403).
3. Bug theek hone ke baad usi flow ka round dobara, aur record me nayi line.

## Change log

| Version           | Date       | Badlav                                                                                                                                                                                                                       |
| ----------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0            | 2026-11-22 | Nayi file (D-440): apps ki list, kab test, har screen pe kya, data, record, bug.                                                                                                                                             |
| v1.0.1            | 2026-12-09 | §3 niyam 7: session band, purana app version aur doosre app ki cookie (D-492).                                                                                                                                               |
| v1.0.2            | 2026-12-10 | §3 niyam 7: seema paar hone ka sandesh aur ulti ginti (429, D-492).                                                                                                                                                          |
| v1.0.3            | 2026-12-12 | §3 niyam 8: staff apps ka sign-in aur session kya dekhna (D-504).                                                                                                                                                            |
| v1.0.4 se v1.0.5  | 2026-12-15 | §3 niyam 5 aur 9: jaagne ka parda, galat address aur toota page kya dikhaye (D-511). §3 niyam 8: sign-in ka brand panel (D-516).                                                                                             |
| v1.0.6            | 2026-12-18 | Niyam 8: "Confirm it's you" khulte hi code ke field pe focus (D-519).                                                                                                                                                        |
| v1.0.7 se v1.0.8  | 2026-12-21 | Niyam 8: "Confirm it's you" me code ki galti sirf "Confirm" pe, band karne pe nahi; 5 minute me dobara code nahi; bina code band karne pe kahin kuch nahi badalta; phone pe dialog har baar dikhe aur keyboard ke upar rahe. |
| v1.0.9 se v1.0.10 | 2026-12-22 | Niyam 8: Security pe "My devices" (D-535). §3: niyam 9 niyam 8 ke neeche.                                                                                                                                                    |
| v1.0.11 se v1.0.19 | 2026-12-24 | Niyam 8: naye recovery codes pe doosra session band. Kai tabs ek saath reload. Niyam 8: bina network ka sign-out, aur session ke ant pe toast band. Chetavni bina network ke. Niyam 5: khula dialog aur band network ke saath parda. Niyam 7: har form pe ulti ginti. Niyam 8: setup ka khoya jawab. Niyam 8: bina rakhe codes ka sawal. Niyam 8: naye codes ke baad "My devices". Niyam 9: release ke baad purana tab, "Load again". |
| v1.0.20 se v1.0.25 | 2026-12-25 | Niyam 8: chetavni do tabs me, laptop ki neend ke baad, aur uska "Sign out" bina network ke. Niyam 5: der baad lautne pe parda. Niyam 8: reset aur naye codes ka khoya jawab. Niyam 10: badlav ka khoya jawab. Niyam 8: dheeme server pe sign-out aur 30 minute ka ant. Niyam 8: do tab, ek sign-in. |
| v1.0.26 | 2026-12-28 | Niyam 4: form ki galti nazar me (DS-6.11). |
| v1.0.27 se v1.0.28 | 2026-12-29 | Niyam 8: Seller app bhi, apne session ke samay ke saath (D-551). Naye recovery codes ke alert ka naya title, app ke naam ke saath. |
| v1.0.29 | 2026-12-31 | §3 me niyam 11: header ka logo. |
