# MANUAL: Common (kai apps ke saajhe features)

> **Status:** v1.1.35 (2026-12-31). Jo feature kai apps me bilkul ek jaisa chalta hai, uska manual yahan ek hi baar; har feature ke saath likha hai ki wo kis-kis app me hai. Feature bante hi Claude usi PR me ye file update karta hai (D-440).

## Niyam

1. **Kab yahan:** feature do ya zyada apps me bilkul ek jaisa ho (wahi screen, wahi kadam). Misaal: sign-in, authenticator, session ka band hona, theme, khabrein, Credits page.
2. **Kis-kis app me:** har feature ke saath apps ki list. Feature kisi naye app me jude ya kisi se hate, to list usi PR me badalti hai.
3. **Thoda farak ho to:** saajha hissa yahan; jis app ya role me farak hai, wo farak us role ki file me, yahan ki link ke saath.
4. **Role ki file me dobara nahi:** role ki file me sirf ek line, misaal "Sign-in: [COMMON.md](COMMON.md#sign-in)".
5. Baaki niyam aur har feature ka dhaancha [README.md](README.md) jaisa: kab kaam aata hai, kadam, dhyaan rahe, niyam ki links.

## Saajhe features ki list

Jaise-jaise features bante hain, yahan ek line judti hai.

| Feature                                                                             | Kis-kis app me             | Kis roles ke liye | Pehli baar kab bana              |
| ----------------------------------------------------------------------------------- | -------------------------- | ----------------- | -------------------------------- |
| [Pehli baar account (staff)](#pehli-baar-account-staff)                             | Master, Admin, Super Admin, Support Desk | Staff             | 2026-12-13 (D-504, D-505)        |
| [Sign-in (staff)](#sign-in-staff)                                                   | Master, Admin, Super Admin, Support Desk, Seller | Staff, seller     | 2026-12-13 (D-504, D-505)        |
| [Security page (staff)](#security-page-staff)                                       | Master, Admin, Super Admin, Support Desk, Seller | Staff, seller     | 2026-12-13 (D-504, D-505)        |
| [My devices](#my-devices)                                                           | Master, Admin, Super Admin, Support Desk, Seller | Staff, seller     | 2026-12-22 (D-533, D-535)        |
| [Session aur idle (staff)](#session-aur-idle-staff)                                 | Master, Admin, Super Admin, Support Desk, Seller | Staff, seller     | 2026-12-13 (D-503, D-504, D-507) |
| [Help (staff)](#help-staff)                                                         | Master, Admin, Super Admin, Support Desk, Seller | Staff, seller     | 2026-12-13 (D-505)               |
| [Credits](#credits)                                                                 | Master, Admin, Super Admin, Support Desk, Seller | Sab               | 2026-12-13 (D-503)               |
| [Jaagta server, galat address, toota page](#jaagta-server-galat-address-toota-page) | Master, Admin, Super Admin, Support Desk, Seller | Sab               | 2026-12-15 (D-349, D-511)        |
| [Form khula tha aur kisi aur ne badal diya](#form-khula-tha-aur-kisi-aur-ne-badal-diya) | Admin, Super Admin, Master | Staff             | 2026-12-24 (D-529, D-541)        |
| [Badlav bheja aur jawab nahi aaya](#badlav-bheja-aur-jawab-nahi-aaya)               | Admin, Super Admin, Master | Staff             | 2026-12-25 (D-544)               |
| [Staff: log, jagah aur invites](#staff-log-jagah-aur-invites) | Master, Super Admin | Master, State Admin, Super Admin | 2026-12-27 (D-545, D-547) |
| [Inbox aur ghanti](#inbox-aur-ghanti) | Admin, Super Admin, Seller | Admin, Super Admin, State Admin, seller | 2026-12-28 (D-549) |

## Features

### Pehli baar account (staff)

- **Kab kaam aata hai:** naye staff account ka pehla din. Code do me se ek: invite ka code (role dene wale ke invite pe aapke email me aata hai), ya setup token (dene wala khud deta hai: authenticator reset ke baad, ya Master ke pehle account ka laptop ka command, [master/MASTER.md](master/MASTER.md)).
- **Kadam:** 1. Email me jis app ka naam likha hai use kholein, sign-in pe "Set up your account" (`/setup`). 2. "Invite code or setup token" me code paste karein, "Continue". 3. Authenticator app (Google Authenticator, Microsoft Authenticator jaisa) me QR scan karein, ya likhi hui key ("Copy key") daalein. 4. "New password" aur authenticator ka code, phir "Finish setup". 5. "Save these recovery codes now": 10 codes "Copy all", "Download" ya "Print" se kahin offline rakhein, phir "I saved them" aur "Continue to sign in". Bina rakhe page chhodne pe "Leave without saving your codes?": "Stay and save them" dabayein.
- **Dhyaan rahe:** code ek hi baar aur 72 ghante chalta hai; purana ho ya naya code bhej diya gaya ho to "This code no longer works. Ask for a new one." Invite sirf apne role ki app me chalta hai: doosri app me sandesh sahi app ka naam batata hai. "Finish setup" pe network toota ho aur phir ye sandesh, ya sign-in pe "Your account may be ready", aaye to account shayad ban chuka hai: naye password aur authenticator se sign-in karein aur "Security" pe naye recovery codes banayein. Har recovery code ek hi baar chalta hai. Code kabhi URL me nahi daalna, aur kisi ko batana nahi.
- **Niyam:** D-488, D-504, [RULES.md](../RULES.md) §4.5.

### Sign-in (staff)

- **Kab kaam aata hai:** har baar app kholne pe, jab session na ho. Laptop jaisi badi screen pe baayein Beautinique aur app ki jaankari, daayein form; phone pe sirf form.
- **Kadam:** 1. "Work email" aur "Password". 2. "Enter the code from your authenticator app.": authenticator ka abhi ka code (field pe cursor pehle se hota hai, seedha type karo). 3. Authenticator paas na ho to "Use a recovery code" aur ek recovery code; wapas jaane ke liye "Use the authenticator app". 4. Password bhool gaye to "Forgot password?" ("Reset your password"): "Email for the code", email ka code ("Code from the email"; "Resend code" thodi der baad), naya password, aur authenticator ka code ya recovery code.
- **Dhyaan rahe:** app ka address sign-in ke neeche likha hai (misaal "Beautinique Master is only at beautinique-master.vercel.app"); doosre address pe password mat daalein. Code na chale to "Check that the time on your phone is right, then try the newest code." Wahi code dobara nahi chalta. Kai galat koshishon ke baad sign-in kuch der ke liye rukta hai, aur tab sahi password pe bhi wahi galti dikhti hai: "Forgot password?" se reset poora karte hi rok hat jaati hai. Reset ke baad "Your password may be changed" dikhe to network beech me toota tha: pehle naye password se sign-in karein, na ho to reset dobara.
- **Seller app me farak:** field ka naam sirf "Email"; form ke neeche "New here? Create your account" (sign-up, [SELLER_ACCOUNT_OWNER.md](seller/SELLER_ACCOUNT_OWNER.md)), aur invite ya setup token walon ke liye `/setup` ki link. Dukaan ke jis staff ke paas authenticator nahi, use naye browser pe email ka code: [STORE_STAFF.md](seller/STORE_STAFF.md#sign-in). "Forgot password?" me authenticator ka field tabhi aata hai jab account pe wo ho.
- **Niyam:** D-199, D-504, D-551, DS-5.10.

### Security page (staff)

- **Kab kaam aata hai:** recovery codes khatam hone lage, ya ek bhi code kisi aur ne dekh liya ho.
- **Kadam:** 1. Sidebar (ya account ke menu) se "Security", neeche "Recovery codes". 2. "Code from your authenticator app" me authenticator ka naya code. 3. "Make new recovery codes". 4. Naye 10 codes rakhein, "I saved them", phir "Done": "New recovery codes are ready".
- **Dhyaan rahe:** naye codes bante hi purane band, aur aapke baaki saare devices sign-out ho jaate hain ("The old ones no longer work, and every other device was signed out."); yahi session chalta rehta hai. Account ko email aur owner ko alert jaata hai. Code har baar maanga jaata hai, aur sirf authenticator ka: recovery code yahan nahi chalta. "Your old recovery codes may no longer work" dikhe to network beech me toota tha: purane codes pe bharosa na karein, authenticator ka agla code daal ke naye banayein.
- **Seller app me farak:** dukaan ke jis staff ke paas authenticator nahi, use "Recovery codes" ki jagah "Authenticator app" dikhta hai ([STORE_STAFF.md](seller/STORE_STAFF.md#authenticator-khud-jodna)).
- **Niyam:** D-182, D-504, D-554, DS-10.2.

### My devices

- **Kab kaam aata hai:** dekhna ho ki aapka account kahan-kahan khula hai, kisi doosre ke laptop pe sign-out bhool gaye hon, ya phone kho jaaye.
- **Kadam:** 1. Sidebar se "Security": sabse upar "My devices". 2. Har row me app, browser aur system ("Chrome on Windows"), kab sign in kiya aur aakhri kaam; aapka abhi ka session sabse upar "This device" ke saath, aur uski "Ends at the latest". 3. Kisi ek ko band karna: us row ka "Sign out" (ek click, code nahi). 4. Sab ek saath: "Sign out of all other devices", ginti padhein, "Sign out". Aap yahan sign in rehte ho.
- **Dhyaan rahe:** isi laptop pe khula doosra Beautinique app apni alag row me hai, aur "Sign out of all other devices" use bhi band karta hai; jo sign-in abhi code wale kadam pe ho, use bhi shuru se karna padta hai. Jo row anjaan lage use band karke turant password badlein (sign-in pe "Forgot password?"). Band hue device pe sign-in ke upar "You were signed out from another device. If that was not you, reset your password." dikhta hai; email nahi jaata. Agar aapke saamne ye sandesh aaye aur aapne khud nahi kiya, to password badlein aur "My devices" dekhein. "Not known whether ... was signed out" dikhe to network aane pe list dobara dekhein aur zaroorat ho to phir "Sign out".
- **Alerts alag hain:** Master ke push alerts is "Sign out" se band nahi hote; khoye phone ke alerts Master ke Inbox me "Other devices with alerts" se band karein ([MASTER.md](master/MASTER.md)).
- **Niyam:** D-533, D-535, SR-028.

### Session aur idle (staff)

- **Kab kaam aata hai:** lambe kaam ke beech.
- **Kadam:** 1. Session ki aakhri seema Security page ke "My devices" me ("Ends at the latest"), aur Master me Ops pe, Support Desk aur Seller me Home pe bhi ("It ends by ... at the latest"). 2. Kuch der kuch na karne pe "Are you still there?" aata hai: "Stay signed in" se session chalta rehta hai, warna sign-out; "You are not kept signed in yet" dikhe to server tak baat nahi pahunchi, dobara dabayein. 3. Khud band karne ke liye Account menu me "Sign out", ya chetavni ka "Sign out": page turant band, aur server ke jawab tak "Signing you out" (server soya ho to kuch second). Kai tabs khule hon to ek me sign-in se sign-in pe khade baaki tabs bhi khul jaate hain. 4. Network na ho ya server jawab na de to sign-in pe "You are not signed out yet" aata hai: "Try again" dabayein jab tak sign-in ka form na aa jaye.
- **Dhyaan rahe:** "You are not signed out yet" dikhe to ye browser abhi aapka account khol sakta hai, isliye doosre ke laptop pe use aise mat chhodein. Network aate hi app khud koshish karta hai, aur browser band kar diya ho to agli baar app kholte hi pehle wahi sign-out poora hota hai. Seema aane se pehle bhi ek sandesh aata hai; seema pe dobara sign-in, aur jahan the wahin wapas. Phone ya laptop ki ghadi aage ya peeche ho to bhi chetavni aur sign-out server ke samay pe aate hain. Email "We signed you out to keep your account safe" aaye to aapke sign-in ki copy kisi aur jagah chali thi: password badlein (sign-in pe "Forgot password?"), phir sign-in. Browser ka purana profile ya backup wapas laane pe bhi yahi hota hai.
- **Seller app me farak:** session 30 din tak, aur 7 din bina kaam ke band (staff me 12 ghante aur 30 minute); isliye "Are you still there?" lagbhag kabhi nahi dikhta.
- **Niyam:** DS-6.10, D-181, D-503, D-504, D-507, SR-028, CR-28.

### Help (staff)

- **Kab kaam aata hai:** sign-in ki dikkat, app ka sahi address, ya security ki koi baat report karni ho.
- **Kadam:** 1. Account menu me "Help" (`/help`). 2. "In <App>": app ke hisse. 3. "Signing in": us app ke liye password ya authenticator ki dikkat me kya karein. 4. App ka tay address. 5. "Report a security problem": GitHub ki private report (`security.txt` me bhi yahi raasta).
- **Dhyaan rahe:** security ki baat kabhi public issue me nahi.
- **Niyam:** D-505, SR-103.

### Credits

- **Kab kaam aata hai:** icons aur fonts ka shrey dekhna.
- **Kadam:** Account menu me "Credits" (`/credits`).
- **Niyam:** DS-6.15, D-503.

### Jaagta server, galat address, toota page

- **Kab kaam aata hai:** app khulte hi server so raha ho, koi galat link khule, ya koi page load na ho.
- **Kadam:** 1. Server jaag raha ho to parda (compact, "Starting up. This can take up to a minute.", progress aur "Waiting" ka samay); app apne aap khulta hai, kuch dabana nahi. Bahut der ho to "Try again". 2. Galat address pe "404" aur "Not found": "Go to Home", ya app ke andar se aaye ho to "Go back". 3. Page load na ho to "Oops": server ka sandesh padho; "Try again" ho to dabao; madad maangni ho to "Ref" copy karke bhejo. "This page did not load" pe "Load again" dabao: app dobara khulta hai aur aap signed in hi rehte ho. Ye aksar app ka naya version aane ke baad purane khule tab me aata hai.
- **Dhyaan rahe:** "Ref" se hi pata chalta hai ki server pe kya hua; screenshot ke saath ise bhi bhejo.
- **Niyam:** DS-6.6, DS-6.9, D-349, D-511.

### Form khula tha aur kisi aur ne badal diya

- **Kab kaam aata hai:** hub ka form (Admin), warehouse ka form ya kanooni checklist ka item (Super Admin), ya staff list ka form (Master) khula ho aur beech me koi aur, ya aapka hi doosra tab, wahi cheez save kar de.
- **Kadam:** 1. "Save" pe "Someone changed this hub after you opened it, so nothing was saved." Aapka likha form me hi rehta hai. 2. Jo chahiye wo yaad rakh ke ya copy karke "Load the new values": form me abhi wali values aa jaati hain. 3. Apna badlav dobara likhein aur "Save".
- **Dhyaan rahe:** nayi values laane se aapka likha form se hat jaata hai (staff list ki wajah rehti hai). "Load the new values" na dikhe to page dobara nahi khul paaya: form band karke "Try again" ya "Refresh".
- **Niyam:** D-529, D-541, [tasks/10-logistics/TASK.md](../tasks/10-logistics/TASK.md) §3.3 niyam 11.

### Badlav bheja aur jawab nahi aaya

- **Kab kaam aata hai:** koi badlav bheja (switch, form, "Remove", "Retry", "Looks right") aur network ya server beech me ruk gaya: "The server took too long to answer. Try again." jaisa sandesh. Badlav ho bhi chuka ho sakta hai.
- **Kadam:** 1. App khud page dobara padhta hai, phir bolta hai: ho gaya ho to wahi sandesh jo hamesha aata hai (jaise "Uploads paused"), na hua ho to "Not changed" jaisa. 2. Form khula rehta hai aur aapka likha usme; uske peeche ka page abhi ki halat dikhata hai. Wahi form dobara bhej sakte hain: badlav pehle ho chuka ho to dobara kuch nahi badalta. "Cancel" karke page pe dekh bhi sakte hain. 3. "Not known whether ..." dikhe to page bhi nahi padha gaya: network aane pe "Refresh" ya "Try again", phir dekh ke hi dobara karein.
- **Dhyaan rahe:** Master ka "End all sessions" gin nahi sakta ki kitne session bache, isliye jawab na aane pe hamesha "Not known whether the sessions ended": use dobara dabana theek hai.
- **Niyam:** D-544, D-535.

### Staff: log, jagah aur invites

- **Kab kaam aata hai:** kisi ko role dena, uski jagah ya aakhri din badalna, ya kaam chhodne pe hatana (`/staff`, sidebar me "Staff"). Tabs "People" aur "Invites". Kaun kise role de sakta hai: Master sab ko, State Admin apne state ke Super Admins ko, Super Admin apne district ke Admins ko; aur in roles ke neeche Master ke banaye roles bhi.
- **Naya insaan jodna:**
  1. Uska email allowlist me hona chahiye. Allowlist sirf Master badalta hai (Master app, "Access").
  2. "Invites": naam, email, role, jagah aur "Last day" (pehle se 1 saal, isse zyada nahi). "Seller Ops Executive" aur "Seller Ops Lead" (sirf Master deta hai) poore desh ke hain: unme jagah nahi maangi jaati, aur card pe "All of India". "Send the invite", phir authenticator ka code.
  3. Code seedha uske email pe jaata hai, 72 ghante chalta hai aur sirf uske role ki app me. Aapko code kabhi nahi dikhta.
  4. Invite ka card: "Waiting" (intezaar), "Email not sent" (email nahi gaya), "Code ended" (samay nikal gaya) ya "Stopped" (bhejne wale ka haq ab nahi, isliye code nahi chalta). "Send again" naya code bhejta hai, purana band ho jaata hai, aur invite aapka ho jaata hai (server ka jawab na aaye to app list dobara padh ke batati hai ki naya code gaya ya nahi); "Cancel" invite hata deta hai.
  5. Usne account bana liya to invite list se hat jaata hai aur wo "People" me dikhta hai. "Refresh" (gol teer) saare tabs dobara padhta hai.
- **Bane hue staff:** "People" me har insaan ka card: naam, email, role, har jagah aur uska aakhri din; 30 din ya kam bache ho to "Ends soon". Upar role se chhantein, ya "Name or email" se dhoondhein.
  - "Give a place": usi role me ek aur jagah. Ek account ka role nahi badalta; doosre role ke liye naya email aur naya invite.
  - "Change the last day": aaj se 1 saal ke andar.
  - "Take away": turant asar. Aakhri jagah hate to wo sab jagah se sign out, aur jagah milne tak sign-in nahi.
- **Dhyaan rahe:** apne role pe koi button nahi, aur ek jagah pe kai log ho sakte hain. Har badlav Audit me, email ke bina. Kisi ke role ke 30 din bache ho to use email jaata hai.
- **Seller app me farak:** wahan Account Owner apni dukaan ke log dekhta hai; jagah nahi, role badalta hai, aur hataye insaan ko 30 din tak wapas la sakta hai: [SELLER_ACCOUNT_OWNER.md](seller/SELLER_ACCOUNT_OWNER.md#staff-apne-logon-ko-bulana).
- **Har role ka farak:** [MASTER.md](master/MASTER.md), [STATE_ADMIN.md](super-admin/STATE_ADMIN.md) aur [SUPER_ADMIN.md](super-admin/SUPER_ADMIN.md) me.
- **Niyam:** D-545, D-546, D-547, SR-025, SR-037.

### Inbox aur ghanti

- **Kab kaam aata hai:** aapki jagah me kuch theek karna ho. Abhi ek hi khabar: chalu hub ya warehouse ka staff kam hai. Header ki ghanti pe ginti un khabron ki hai jo aapne nahi padhi (har minute, sirf jab tab dikhe); click se Inbox (`/inbox`, sidebar me bhi).
- **Kadam:**
  1. Har row ek jagah ki: "Haveli hub is short of staff", aur kya kam hai, jaise "Delivery Partner 1/2".
  2. Row dabayein: poori baat, kab, "Put right" (theek hua ya "Not yet") aur us jagah ke page ki link. Kholte hi row padhi hui ho jaati hai.
  3. Staff bharein (roster me "Edit") ya jagah band karein. Kami poori hote hi row khud "Resolved"; aapko kuch band nahi karna padta.
- **Khabar kab aati hai:** kami 30 minute baad bhi ho, tabhi; ek kami pe ek hi baar, aur kami badhe to dobara. Switch "Off" ya "Closing" ho to nahi; switch band karte hi khuli khabar "Resolved", aur "Keep it open" karne pe kami ho to 30 minute baad nayi khabar. Email 9:00 am se 9:00 pm ke beech, raat ki khabar subah; kai jagah ho to sab ek hi email me.
- **Dhyaan rahe:** bhooli hui kami khud dobara yaad nahi dilati: Inbox me jis row pe "Resolved" nahi, wo abhi bhi kam hai. Master ke banaye roles (sub-roles) ko khabar nahi jaati; unhe kami jagah ke page pe dikhti hai. Master ka Inbox alag hai: system ke alerts, aur push ([MASTER.md](master/MASTER.md)).
- **Kise jaati hai:** hub ki uske Admin aur district ke Super Admin ko; warehouse ki district ke Super Admin aur State Admin ko. Koi na ho to uski jagah uske upar wale ko; kisi level pe koi na ho to Master ko alert, aur jo baad me zimmedar bane use khabar 5 minute me.
- **Seller app me farak:** wahan khabar application ke jawab, appeal ke jawab aur naye state ki hai, staff ki nahi, aur koi "Resolved" nahi: [SELLER_ACCOUNT_OWNER.md](seller/SELLER_ACCOUNT_OWNER.md#inbox). Seller Ops ke Inbox me abhi koi khabar nahi aati; unki ginti sidebar ke "Sellers" pe hai.
- **Niyam:** D-022, D-140, D-549, D-553.

## Change log

| Version           | Date       | Badlav                                                                                                                                                                                                                                                        |
| ----------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0            | 2026-11-22 | Nayi file (D-440): niyam aur saajhe features ki khaali list.                                                                                                                                                                                                  |
| v1.1.1 se v1.1.2  | 2026-12-13 | Pehle saajhe features (staff): pehli baar account, sign-in, Security page, session aur idle, Help aur Credits, Master app me (D-505). Session aur idle: device ki ghadi galat ho to bhi samay server ka (D-507).                                              |
| v1.1.3 se v1.1.5  | 2026-12-15 | Naya saajha feature: jaagta server, galat address aur toota page (D-511). Sign-in: code ke step pe cursor code ke field pe (D-513). Sign-in: badi screen pe baayein brand ka panel (D-516).                                                                   |
| v1.1.6            | 2026-12-21 | Admin app (`18-app-admin` ST-1, D-532): staff ke saare saajhe features ab Master aur Admin dono me.                                                                                                                                                           |
| v1.1.7 se v1.1.10 | 2026-12-22 | Admin ka Home hata (`18` ST-2, D-534): session ki aakhri seema Security page pe. Naya saajha feature "My devices" (`08` ST-12, D-535). Change log ki do rows tareekh ke kram se. Super Admin app (`19` ST-1, D-537): staff ke saare saajhe features usme bhi. |
| v1.1.11 se v1.1.19 | 2026-12-24 | Naye recovery codes: baaki devices sign-out, email aur alert. Session ki copy ka email aur kya karein. Naya saajha feature: form khula tha aur kisi aur ne badal diya (Admin, Super Admin). Session aur idle: sign-out server tak na pahunche to kya dikhta hai aur kya karein. "Stay signed in" ka jawab na aaye to kya dikhta hai. "Pehli baar account": "Your account may be ready". "Leave without saving your codes?". "Security page (staff)" ke kadam page jaise. Toota page: "Load again". "Sign out of all other devices": adhoora sign-in bhi shuru se. |
| v1.1.20 se v1.1.26 | 2026-12-25 | "Form khula tha aur kisi aur ne badal diya": Master ki staff list bhi. Session aur idle: chetavni ka "Sign out". Reset, naye recovery codes aur "My devices": jawab raaste me kho jaye to kya karein. "Sign in": reset poora hote hi sign-in ki rok hat jaati hai. Naya saajha feature: badlav bheja aur jawab nahi aaya. Session aur idle: "Sign out" dabate hi page band. Session aur idle: ek tab ka sign-in baaki tabs me bhi. |
| v1.1.27            | 2026-12-26 | "Pehli baar account": invite ka code aur setup token ek hi page pe (D-545).                                                                                                                                                                                                                                                                                                                                                        |
| v1.1.28 se v1.1.30 | 2026-12-28 | Naya saajha feature "Staff: log, jagah aur invites": Master aur Super Admin app me ek jaisa; invite ka "Stopped" (D-547). Naya saajha feature "Inbox aur ghanti": Admin aur Super Admin app me (D-549). Khabar switch band karte hi "Resolved". |
| v1.1.31 se v1.1.33 | 2026-12-29 | Sign-in, Security, "My devices", session, Help, Credits aur jaagta server ab Support Desk me bhi (D-550), aur Seller me bhi, sign-in aur session ke farak ke saath (D-551). Session ki aakhri seema Seller ke Home pe bhi. |
| v1.1.34 | 2026-12-30 | Inbox Seller app me bhi; Staff ka invite poore desh ke role ke liye bina jagah (D-553). |
| v1.1.35 | 2026-12-31 | Sign-in, Security aur Staff me Seller app ka farak: dukaan ka staff, bina authenticator ka sign-in (D-554). |
