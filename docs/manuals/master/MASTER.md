# MANUAL: Master (Master app)

> **Status:** v1.1.58 (2026-12-31). Is role ke bane features ko kaise use karein.

## Role

Owner: system ki sehat, governance aur sabse bade faisle ([PRODUCT.md](../../PRODUCT.md) §3.2, "5. Master").

## Shuru kaise karein

- **App kahan khulta hai:** live `https://beautinique-master.vercel.app` (pehle deploy ke baad, [OWNER_TASKS.md](../../OWNER_TASKS.md) OT-27). Laptop pe `npm run dev -w @beautinique/app-master` se `http://127.0.0.1:3005`, saath me containers aur gateway (`npm run dev -w @beautinique/service-gateway`).
- **Pehla account:** laptop se `npm run identity:master -w @beautinique/service-identity -- setup <email>` (live ke liye aakhir me `--from <identity ki release env file>`, D-488). Terminal me ek baar "Setup code (shown once)" dikhta hai; wahi code app ke setup me lagta hai: [COMMON.md](../COMMON.md#pehli-baar-account-staff).
- **Sign-in:** [COMMON.md](../COMMON.md#sign-in-staff). Har sign-in pe password aur authenticator ka code.
- **Admin app:** Admin app (live `https://beautinique-admin.vercel.app` pehle deploy ke baad, [OWNER_TASKS.md](../../OWNER_TASKS.md) OT-35; laptop pe `npm run dev -w @beautinique/app-admin` se `http://127.0.0.1:3003`) me bhi isi Master account aur usi authenticator se sign in hota hai; wahan state, district aur sub-district chun ke uska hub, switch aur pincodes ([ADMIN.md](../admin/ADMIN.md); D-527, D-534). Admins ke apne account "Staff" page ke invite se bante hain.
- **Super Admin app:** Super Admin app (laptop pe `npm run dev -w @beautinique/app-super-admin` se `http://127.0.0.1:3004`; live `https://beautinique-super-admin.vercel.app`) me bhi isi Master account aur authenticator se sign in hota hai; wahan state aur district chun ke uska warehouse, switch aur sub-districts ([SUPER_ADMIN.md](../super-admin/SUPER_ADMIN.md); D-527, D-537). Super Admins aur State Admins ke apne account "Staff" page ke invite se.
- **Support Desk app:** Support Desk (laptop pe `npm run dev -w @beautinique/app-support-desk` se `http://127.0.0.1:3006`; live `https://beautinique-support-desk.vercel.app`, pehli release ke baad) me bhi isi Master account aur authenticator se sign in hota hai; abhi wahan sirf Home aur Security ([SUPPORT_AGENT.md](../support-desk/SUPPORT_AGENT.md); D-550).

## Features

### Ops (pehla page)

- **Kab kaam aata hai:** sign-in ke baad pehla page (`/`): system ki sehat aur khule alerts ek nazar me. Roz subah ek baar, aur har alert ke baad.
- **Kadam:**
  1. Upar apna email aur session kab tak chalega. Daayein "As of" ka samay; naya haal "Refresh" (gol teer) se: poora page aur ghanti ki ginti dobara padhi jaati hai.
  2. **Open alerts:** Ops aur Security dono box ke wo alerts jo abhi theek nahi hue, sabse gambhir pehle, phir naye (5 tak), gambhirta aur box ke badge ke saath; baaki "Open the Inbox" se (sabse upar wale alert ka box khulta hai). "No open alerts. Everything is put right." tabhi jab dono box padhe gaye aur khaali hon; koi box load na ho to card pe uska naam aata hai. Jise Security box ki ijazat nahi, use sirf Ops box ("No open alerts in the Ops box."). Roz ke saar jaise note (D-510) yahan nahi aate, sirf Inbox me.
  3. **Last backup:** aakhri backup ka din. 8 din se purana ho (ya koi din likha hi na ho) to laal. Neeche ka form: "Day of the backup" (aaj se pichhle 31 din ki list) aur chhota note (120 akshar tak), phir "Save the backup day". Aage ka din server nahi maanta. Har darj audit me.
  4. **Last 7 days:** alerts ka "dead man" check (D-526). Kal se 7 din pehle tak har din ki ek row: "Logs summary", "Audit summary" (sirf jinhe Security box dikhta hai) aur "Test push 2 of 2" (us din ke alert devices me se kitno pe push gaya). Jo din chhoota wo laal, aur upar "N quiet days"; sab theek ho to "Every day there". Hafte ki jaanch (`npm run ops:weekly`) me iska haan/na. Laal din ka matlab: us din server nahi jaaga, roz ka kaam ruka, ya kisi device pe push nahi gaya; Ops page ke service cards aur Inbox me wajah dekhein.
  5. **Wakes of the last 24 hours:** server kab jaaga, us jaag me sab services ka pehla pass kab poora hua ("First pass not done" matlab abhi nahi), aur version (Render ka commit, laptop pe `laptop`).
  6. **Har service ka card:** ticker ka aakhri pass, roz ke kaam ("Running", "Stopped at a failed day", "Not started") aur har kaam ka aakhri poora din, dead letters (event, producer se subscriber, galti ka type aur code, koshishein, kab fail hua) aur failed timers. Jo service 5 second me jawab na de, us card pe "Not answering"; baaki page phir bhi dikhta hai.
  7. **Retry:** dead letter ya failed timer ki row pe "Retry", phir dialog me naam aur asar padh ke "Retry". Uski service agle pass me (ek minute ke andar) use ek baar aur chalati hai; kaam ek hi baar hota hai, chahe event kitni baar aaye. Har retry audit me aapke naam se. "Retry all" nahi hai.
- **Dhyaan rahe:** retry ke baad bhi wahi galti aaye to row phir dikhegi; wajah logs me dekhein. Galti ka message page pe nahi aata, sirf type aur code (values chhupi rehti hain).
- **Niyam:** D-505 niyam 1, D-508 niyam 1 se 3, D-526 niyam 2.

### Inbox aur is device ke alerts

- **Kab kaam aata hai:** system ke alerts padhne, aur phone ya laptop pe push alerts chalu ya band karne ke liye (`/inbox`). Header ki ghanti dono box ke unread ginti hai (har minute, sirf jab tab dikhe); us pe click se Inbox.
- **Kadam:**
  1. Tabs "Ops" aur "Security" (har tab pe unread ginti), aur "All" ya "Open" (jo abhi theek nahi hue; roz ke saar jaise note kabhi "Open" me nahi, D-510). Tab aur filter address me rehte hain, to link bhej ke wahi khulta hai aur Back pichhla dikhata hai.
  2. Sabse naya alert upar. Har row: gambhirta ("Severity 1" laal, 2 peela, 3 neela), title, kitni baar aur aakhri baar kab, theek hua to "Resolved". Unread row ke aage gulabi bindu.
  3. Row pe click: side sheet me poori baat, pehli aur aakhri baar, kitni baar, aur kab theek hua ("Not yet"). Row tabhi "read" ho jaati hai.
  4. 50 se zyada hon to neeche "Load more".
  5. **Alerts on this device:** "Turn on" dabane pe browser ijazat maangta hai (sirf isi click pe); "Allow" ke baad ye device har gambhirta 1 aur 2 ke alert pe notification paata hai (2 ka raat me nahi, subah 09:00 pe), Master band ho tab bhi. Card pe halat (On ya Off), kaunse box, kab se, aur aakhri test push ka nateeja. "Send test push" (ghante me 6 tak) turant ek test notification bhejta hai; "Turn off" pehle poochhta hai.
  6. **Other devices with alerts:** usi card me neeche, aapke baaki devices jinpe alerts jaate hain: browser aur system ka naam ("Chrome on Android"), kab se, aur aakhri test push. Phone kho jaaye to uski row ka "Turn off", dialog me "Turn off", phir authenticator ka code; us pe push turant band. Pehle se jude device ka naam "A browser" dikhta hai; us device pe alerts "Turn off" aur "Turn on" karne pe naam aa jaata hai. Ye audit me jaata hai. Saath me us phone ka session bhi band karein: [My devices](../COMMON.md#my-devices).
  7. Notification pe click Master ka Inbox kholta hai.
- **"A hub or a main warehouse is short of staff, and nobody answers for it" alert (Ops, gambhirta 3):** chalu hub ya warehouse ka staff kam hai, aur us jagah ka na Admin hai, na Super Admin, na State Admin. "Staff" me kisi ko us jagah ka role dein: 5 minute me khabar usse chali jaati hai aur alert khud "Resolved" (D-549).
- **Dhyaan rahe:**
  - **Android:** Chrome me Master kholein, menu (⋮), "Install app"; Home Screen pe "BQ Master" aata hai, aur wahan se Master apni window me khulta hai.
  - **iPhone ya iPad:** push sirf Home Screen wale app me aata hai. Safari me Master kholein, Share, "Add to Home Screen", phir Home Screen se Master khol ke "Turn on" (iOS 16.4 ya naya).
  - Browser me notifications block hon to card "Notifications are blocked" kehta hai: site settings me Master ke liye notifications allow karein, phir "Turn on".
  - Test push "did not go" kahe to us device pe alerts band karke dobara chalu karein.
  - Har din ek test push apne aap bhi aata hai (SR-101).
  - Gambhirta 1 ya 2 ka alert jab tak chalta rahe, din me har ghante dobara push aata hai; raat me (22:00 se 09:00 IST) nahi. Raat me shuru hua alert subah tak khula ho to 09:00 IST pe ek push. Theek hone pe band. Gambhirta 1 ka har alert screen pe apni alag notification hai: use sirf uska apna agla push ya "An alert was put right" badalta hai. Gambhirta 2 ki ek kism ki ek hi notification rehti hai.
  - Ye alerts theek hote hi apne aap "Resolved" hote hain: pause kiya flow wapas chalu; aakhri dead letter ya failed timer ka retry chal gaya; ruke hue background job phir chalne lage; audit 10 minute bina galti ke likhta raha; audit ka der wala din pack ho gaya. Kuch alerts (jaise naya error, ya kisi ne galat code baar baar dala) sirf khabar hain aur khule hi rehte hain.
  - **"A copied sign-in of an account was used, and its session was ended"** (gambhirta 1): kisi account ke sign-in ki copy chali, session usi pal band ho gaya aur us account ko email gaya. Audit ke "Security events" me usi samay ka `identity.session.reused` dekhein: account, app aur network. Apna account ho aur aapne browser ka purana profile ya backup wapas na laya ho to password badlein. Ek hi account ka baar baar aaye to ek hi alert, uski ginti badhti hai.
- **Niyam:** D-508 niyam 4 aur 5, D-483, SR-101.

### Audit: entries, security events aur request logs

- **Kab kaam aata hai:** kisne kya kiya (audit ki entries), staff ka har sign-in (sahi, galat password ya galat code) aur rok jaise security events, aur server pe aayi requests (request logs) dekhne ke liye (`/audit`, nav me "Audit"). Kisi alert ki jaanch, ya kisi request id ki poori kahani.
- **Kadam:**
  1. Upar tabs "Entries", "Security events" aur "Request logs" (sirf wahi jinki permission ho; request logs sirf owner). Page khulne pe kuch nahi padha jaata.
  2. **Reason:** kyun padh rahe hain, 10 se 500 akshar (neeche ginti). Ye wajah aapke naam ke saath audit me jaati hai. Pehli read ke baad ye "Reason: ..." ban jaati hai; nayi wajah "Change reason" se. Wajah sirf is page pe rehti hai: page chhodne ya reload pe chali jaati hai, address me kabhi nahi.
  3. **Window:** entries aur security events me "Last 24 hours" (pehle se), "Last 7 days", "Last 31 days"; request logs me "Last 15 minutes", "Last hour" (pehle se), "Last 6 hours", "Last 24 hours". Ye khidki code dene ke baad read ke pal tak chalti hai, to aapki apni read ki entry bhi list me aati hai. "Custom" pe calendar se shuru aur ant, India ke samay me (entries aur events 31 din tak, logs 24 ghante tak; zyada ho to field pe galti).
  4. **Filters:** entries me "Account id", "Request id" aur "Action"; security events me "Kind" aur "Account id"; logs me "Request id". "Action" aur "Kind" me poora naam likhein, jaise row me dikhta hai (misaal `identity.allowlist.added`, `identity.signIn.failed`). Entries me request id diya to aakhri 45 din me dhundha jaata hai, "Last 24 hours" jaisi khidki ka asar nahi; us se purani entry ke liye "Custom" chunein aur us waqt ki tareekhein dein (31 din tak).
  5. **Show:** pehli baar (aur 5 minute baad phir) "Confirm it's you" me authenticator ka code (ya recovery code). Code diye bina band kiya (Cancel, Escape ya dialog ke bahar tap) to kuch nahi padha jaata: page wapas "Choose the window and press Show" pe, wajah wahin, bina galti ke. Read hi na ho paaye to "were not read" aur "Try again". Har "Show" aur har "Load more" khud audit me ek entry hai.
  6. **List:** laptop pe table (upar ka header tika rehta hai), phone pe har row ek card. 50 entries ya events (logs me 100 lines) ke baad "Load more". Logs ek baar me ek hissa dekhte hain: "Nothing in the part searched so far." dikhe to khidki me aur bacha hai, "Load more" dabate rahein jab tak lines ya "No requests in this window." na aaye. Logs me nishaan: "Rejected" (bina secret ki request), "Wake" (kisi app ka server jagana) aur "Ping" (bahar ke pinger, jaise Better Stack); seema se zyada lines ki ek ginti wali row ("Rejected", "Wakes" ya "Pings"). Apna account "You", baaki account id ka aakhri hissa; bina account ke "The system" (entries), "No account" (events) ya "Not signed in" (logs).
  7. **Row pe click:** side sheet me poori baat: poore ids (copy ka button), badle fields (dikhne wale pehle aur baad ke saath, chhupe sirf naam se; kisi read ki apni entry me "Filters": us read ke diye filters ke naam, values nahi), network, browser aur entry ka hash. Neeche "Only this account", "Only this request" aur "Request logs" (us request ke aas-paas ke aadhe ghante ki lines), sab usi wajah se turant.
  8. Tab, khidki aur filters address me rehte hain; Back pichhli read dikhata hai (dobara nahi padhta), aur form me usi read ke filters. Kisi doosre page se lautne ke baad purani reads ki list nahi rehti: "Show" se dobara. Keyboard: `/` pehle filter pe, `?` keys ki list.
- **Dhyaan rahe:**
  - Request logs har minute likhe jaate hain: abhi ki request ek minute tak list me nahi dikhti, phir "Show" dobara.
  - "Some days are not whole" ki peeli chetavni: un dino ki kuch entries pakki hone se pehle hat gayin, ya unka pakka record kharab hai; un dino ki list adhoori hai. "Load more" pe is list me aur din jud sakte hain.
  - List apne aap nahi badalti (na timer, na tab pe wapas aane pe): naya haal sirf "Show" se.
- **Niyam:** D-517, D-486, D-487, D-493, SR-076, SR-100.

### Access: allowlist aur kill switches

- **Kab kaam aata hai:** live site pe kaun sign up aur sign in kar sakta hai (allowlist), aur kisi emergency me koi flow sab users ke liye rokna (kill switch) ya apne siwa sab ko sign out karna (`/access`, nav me "Access"). Upar do tabs "Allowlist" aur "Kill switches", sirf wahi jinki permission ho; tab address me rehta hai.
- **Allowlist ke kadam:**
  1. Tab khulne pe kuch nahi padha jaata. "Show the allowlist" dabayein; "Confirm it's you" me authenticator ka code (ya recovery code). Code diye bina band kiya (Cancel, Escape ya dialog ke bahar click, jaise "Kill switches" tab pe) to kuch nahi padha jaata aur page wapas "Show the allowlist" pe, bina galti ke.
  2. **List:** email, type ("This email" ya "With its + aliases", jo laptop ke command se aati hai), note aur kab juda. Laptop pe table, phone pe har email ek card.
  3. **Add email:** email aur note (note chahein to, 120 akshar tak), phir "Add email". Sirf wahi email judta hai, uske + aliases nahi. Pehle se ho to form pe server ki baat.
  4. **Remove:** row ka "Remove", phir dialog me "Remove". Us email ke saare sessions turant band hote hain (har app me), aur wo sign up ya sign in nahi kar sakta.
  5. Jo entry akeli aapko andar aane deti hai uspe "Lets you in" ka nishaan, aur uska "Remove" band: koi galti se Master ko bahar nahi kar sakta. Server bhi mana karta hai ("This entry lets you in. Removing it would lock you out.").
- **Kill switches ke kadam:**
  1. Har switch ek card: naam, halat ("Running" hara ya "Paused" laal), kya rukta hai, users ko dikhne wala sandesh ("Users see"), aur aakhri badlav kab aur kisne ("You" ya account id ka aakhri hissa). Upar "As of" ka samay aur Refresh.
  2. **Pause:** "Pause uploads" jaisa button, dialog me kya rukega aur users kya dekhenge, phir code. Us flow ki har nayi koshish turant ruk jaati hai (har process pe, bina deploy), aur user ko switch ka sandesh dikhta hai. Aapko gambhirta 1 ka alert (push aur email) bhi milta hai, taaki switch bhool se on na rahe.
  3. **Resume:** "Resume uploads", dialog, code; flow sab ke liye turant chalu, aur pause ka alert Inbox me apne aap "Resolved".
  4. Kisi service ne 5 second me jawab na diya to uske switch pe "Not answering" aur koi button nahi; thodi der baad Refresh.
  5. Abhi do switch hain. "Uploads": kisi app me nayi photo, document ya video upload shuru nahi hoti; jo files upload ho chuki wo rehti hain. (Abhi upload Seller app ke dastavez me hai: button band ho jaata hai aur wajah dikhti hai. Baaki screens apne flows ke saath.) "Sign-ups": koi naya account nahi banta (abhi Seller app ka sign-up), beech ka adhoora sign-up bhi rukta hai; sellers ke staff ke invite bhi, bhejna aur maanna dono; sign-in, password reset aur platform ke staff ke invites chalte rehte hain. Customer sign-in, checkout aur payouts ke switch apne flow ke saath judenge.
- **End all sessions:** Kill switches tab ke neeche alag card. "End all sessions", dialog me "Every other session ends now, in every app. You stay signed in here.", phir code. Staff aur customers sab ke sessions band (sirf aapka ye session bachta hai), sab ko dobara sign in karna padta hai (jo abhi sign-in ke code wale kadam pe ho, use bhi shuru se); toast me kitne band hue. Gambhirta 1 ka alert bhi aata hai. Tab kaam ka jab koi account ya device galat haathon me ho sakta hai.
- **Dhyaan rahe:**
  - Allowlist, switch aur "End all sessions" ka har badlav aapke naam ke saath audit me jaata hai (Audit page pe dikhta hai).
  - Allowlist ki list page chhodte hi memory se hat jaati hai; dobara dekhne pe phir "Show the allowlist".
  - Code 5 minute tak taaza rehta hai; uske baad agla badlav phir code maangta hai.
  - Kisi bhi badlav pe "Confirm it's you" ko code diye bina band kiya to kuch nahi badalta aur koi galti nahi; form jaisa tha waisa rehta hai. Phone pe ye dialog keyboard ke theek upar aata hai.
- **Niyam:** D-521, D-133, D-489, SR-009, SR-018.

### Staff: log, unki jagah aur invites

- **Kab kaam aata hai:** kisi ko State Admin, Super Admin ya Admin banana, uski jagah ya aakhri din badalna, ya kaam chhodne pe hatana. Kadam: [COMMON.md](../COMMON.md#staff-log-jagah-aur-invites).
- **Aapka farak:**
  - Chaar tabs: "People", "Invites", "Roles" aur "Sellers". Aapko har staff dikhta hai, aur aap paanch role de sakte hain: State Admin ka state, Super Admin ka district, Admin ka sub-district, aur poore desh ke "Seller Ops Executive" aur "Seller Ops Lead" (jagah nahi maangi jaati).
  - Seller Ops me kam se kam do log rakhein, ek Executive aur ek Lead: jo application wapas bhejta hai wo uski appeal nahi dekh sakta. Akela Lead khud wapas bheje to appeal doosre Lead ka intezaar karti hai.
  - Jisne khud bechne ki application bheji ho, use Seller Ops ka role dene se fayda nahi: wo kisi seller ka jawab nahi de sakta.
  - Naye email ko pehle "Access" ke "Allowlist" pe jodein. State Admin ya Super Admin invite karein aur email list me na ho to unhe "Ask the Master to add it." dikhta hai: wo aapse kahenge.
  - "Reset the authenticator" sirf aapke paas: phone kho gaya aur recovery code bhi nahi. Setup token ek hi baar dikhta hai: khud us insaan ko dein, phir "I gave it to them". Token dikhte hue page chhodenge to app pehle poochhti hai. Token nahi aaya to dobara reset karein.
  - State Admin aur Super Admin ke bheje invites bhi yahan dikhte hain. Kisi ki jagah hatayi aur uska bheja invite "Stopped" ho gaya: "Send again" se aap bhejein, ya "Cancel".
- **Dhyaan rahe:** aapka apna role laptop ke command se hi badhta hai. Har naye role pe aur role khatam hone se 30 din pehle Inbox me alert. Audit me `identity.grant.*` aur `identity.invite.*`.
- **Niyam:** D-545, D-547, SR-025, SR-037, D-200.

### Sellers: kaun bechna chahta hai (sirf padhna)

- **Kab kaam aata hai:** Seller Ops ka kaam dekhne ke liye: kaun intezaar me hai, kise kya jawab mila (`/sellers`, nav me "Sellers").
- **Kadam:** 1. Tabs "To check", "Appeals", "Sent back", "Approved" aur "New states"; "Late" ka matlab 3 din se zyada intezaar. 2. Naam dabayein: form ke paanchon hisse, aur jawab ho to uski wajah.
- **Dhyaan rahe:**
  - Yahan koi jawab nahi diya jaata, aur dastavez ke sirf naam dikhte hain ("Only to read"). Jawab Seller Ops Admin app me deta hai ([SELLER_OPS_EXECUTIVE.md](../admin/SELLER_OPS_EXECUTIVE.md)).
  - Seller Ops ne kaunsa dastavez kab khola aur kya jawab diya, sab Audit me: `catalog.document.opened`, `catalog.application.approved`, `catalog.application.rejected`, `catalog.appeal.answered`, `catalog.storeState.approved` aur `.rejected`.
  - "Late" ke din Settings ke "Catalog" tab me: "Days before an application is late" (1 se 30).
- **Niyam:** D-552, D-553 niyam 4, D-047.

### Staff: sellers ka khoya authenticator

- **Kab kaam aata hai:** kisi seller ka phone kho gaya aur recovery codes bhi nahi ("Staff" me "Sellers", `/staff?view=sellers`).
- **Kadam:** 1. "Find a seller" me naam ya email ka hissa; list me naye account pehle, har card pe naam, email aur kab juda; dukaan ka staff ho to role ka badge aur "On the staff of a store". 2. Pehle pakka karein ki wahi insaan hai: jiske paas token, account uska. 3. "Reset the authenticator", dialog padhein, phir authenticator ka code. 4. Setup token ek hi baar dikhta hai: khud us seller ko dein, phir "I gave it to them". Wo Seller app ke `/setup` pe naya password aur authenticator banata hai.
- **Dhyaan rahe:** reset hote hi seller sab jagah se sign out, use email jaata hai aur aapko alert. Token 72 ghante chalta hai; kho jaaye to dobara reset. Jiske paas authenticator hi nahi (dukaan ke kuch roles me zaroori nahi, D-554), uske card pe button ki jagah "No authenticator app, so there is nothing to reset.": wo password "Forgot password?" se khud badalta hai. Sellers apna account khud banate hain aur apna staff khud bulate hain, isliye yahan invite ya "Take away" nahi: kisi ko rokna ho to "Access" ke "Allowlist" se uska email hatayein.
- **Niyam:** D-551 niyam 5, D-200.

### Seller ka account band karna (laptop ka command)

- **Kab kaam aata hai:** seller khud kahe ki account band karo (D-554 niyam 12). App me iska button abhi nahi.
- **Kadam:**
  1. Pehle sirf dekhein, kuch badalta nahi: `npm run identity:close-account -w @beautinique/service-identity -- <email>`. Live pe `--from <file>` ke saath, file `PRODUCTION-ENVs` ki identity wali. Dikhta hai: account, dukaan, uske khule invites aur uska poora staff.
  2. Pakka ho to wahi command `--apply` ke saath, apne terminal me. Email dobara type karna padta hai.
  3. "Closed." ke baad baaki services server pe apna hissa khud karti hain, aur har account ko ek email jaata hai. Audit me har account ki entry.
- **Dhyaan rahe:**
  - **Wapas nahi hota.** Account Owner ka email diya to uske saare staff ke account bhi band. Staff ka email diya to sirf wahi, dukaan waisi hi.
  - Bheji hui application ya chalu appeal command ko nahi rokti; wo bhi saath hatti hai.
  - Beech me ruk jaye to wahi command dobara chalayein: bacha hua poora ho jaata hai.
  - Staff apps ke account is se kabhi band nahi hote: unke liye "Take away".
  - Rok wali copy ki chaabi ke bina command nahi chalta: `npm run hold:key` ([OPERATIONS.md](../../OPERATIONS.md) §4).
- **Niyam:** D-554 niyam 12 se 15, D-250, SR-097.

### Staff: apne banaye roles

- **Kab kaam aata hai:** kisi ko Admin, Super Admin ya State Admin ka sirf ek hissa dena ho, jaise "Pincode checker" jo sirf pincodes jaanche ("Staff" me "Roles", `/staff?view=roles`).
- **Naya role banana:**
  1. "Make a role" me naam: staff list me yahi dikhega. "Admin" jaise naam, pehle se bana naam, ya link jaisa naam ("www." wala) nahi chalta.
  2. "Under": kis role ke neeche. Isi se tay hota hai ki app kaunsi aur jagah kaunsi: Admin (sub-district, Admin app), Super Admin (district, Super Admin app) ya State Admin (state, Super Admin app). Ye baad me nahi badalta.
  3. "Their work": us role ke kaam me se chunein, jaise "Keep the hub" ya "Check the pincodes". Kuch na chunein to wo sirf dekh sakta hai. Switch, roles dena aur authenticator reset kisi sub-role ko nahi mil sakte, isliye list me nahi hain.
  4. "Make the role", phir authenticator ka code.
- **Role dena:** email "Access" ke "Allowlist" pe, phir "Invites" ke form me "Role" ki list me aapka banaya role bhi hota hai; baaki sab pehle jaisa. Jiska account pehle se hai uska role nahi badalta: naye role ke liye doosra email.
- **Badalna:** card pe "Change". Dialog pehle batata hai ki kitne logon ke paas ye role hai; save hote hi un sab ka agla kaam naye haq se chalta hai, dobara sign-in nahi; unke khule app ke button page dobara load karne pe, ya 5 minute ke andar badalte hain. Beech me kisi aur ne badla ho to "Load the new values".
- **Kiske paas hai:** card pe logon ki ginti dabayein, "People" me is role ke log dikhte hain. Jinke paas pehle tha wo bhi, card pe "No place now" ke saath; ginti sirf unki hai jinke paas abhi hai.
- **Hatana:** "Delete" tabhi aata hai jab ye role kisi ke paas na ho aur uska koi invite khula na ho: pehle har insaan ki jagah "Take away" karein aur invites "Cancel". Hataya hua role wapas nahi aata, aur jinke paas pehle tha unhe us account pe nayi jagah nahi mil sakti: doosre email pe invite bhejein.
- **Dhyaan rahe:** har badlav Audit me: `identity.subRole.*`, chune hue kaam ke poore naam ke saath.
- **Niyam:** D-546, D-017, SR-037.

### Locations: India ka location master

- **Kab kaam aata hai:** India ke states, districts, sub-districts aur pincodes Local Government Directory (LGD) se laana, ya LGD ka naya download aane pe badalna (`/locations`, nav me "Locations"). Har delivery area inhi se banta hai, to pehla import area ke kisi bhi kaam se pehle.
- **Kadam:**
  1. **File banana (laptop):** LGD ki chhaon reports ek folder me, jiska naam download ki tareekh ho (jaise `2026-11-22`): `1-states.htm`, `2-districts.htm`, `3-subdistricts.htm`, `4-pincode-village.htm`, `5-pincode-urban.htm` aur `6-ulb-coverage.htm`; saath me India Post ki pincode list `7-post-pincodes.csv`, un pincodes ke liye jo LGD me nahi (D-540). Phir root se `npm run location:prepare -- <folder>`: ginti dikhti hai aur folder me `location-master-<tareekh>.json` banti hai (doosri jagah ke liye `--out <file>`). Ye file git me nahi jaati.
  2. Page ke upar "Location master": aakhri import ki LGD tareekh, kab aur kisne, aur ginti: States, Districts, Sub-districts, Pincodes, "No mapping" (sub-district pata nahi) aur "Needs a look" (ek se zyada sub-district).
  3. **Import:** "Choose the file" se wo JSON file. Page pehle file jaanchta hai (koi aur file ho to "... is not a file of npm run location:prepare" aur kuch nahi jaata; pehle se khula import aur uska "Apply" wahin rehta hai), phir use hisson me bhejta hai ("Sending part 1 of 32"). Koi hissa na jaaye to "The file did not go" aur "Try again": baaki hisse wahin se aage.
  4. **Dry run:** sab hisse pahunchne pe server file jaanchta hai ("Checking"), phir table: har kind ke New, Changed, Same aur "Not in the file". Istemal me koi jagah (khula hub ya warehouse, ya ON switch) file me na ho ya kahin aur ho to upar peeli chetavni "N places in use move or are not in the file" uske naam ke saath, jaise "Sub-district Haveli (Pune, Maharashtra): moves to Satara, Goa". Neeche Admin ke alag primary, bina mapping, "Needs a look" aur do states wale pincodes ki ginti. Galti ho to "N errors: nothing can be applied" aur pehli 50 galtiyan; file dobara banakar phir import.
  5. **Apply:** "Ready to apply" pe "Apply", phir code. Sirf naye aur badle records likhe jaate hain, thode-thode, taaki shop tez rahe: "Applying: X of Y records". Poora pehla import kuch minute leta hai; page chhod ke wapas aa sakte hain. Khatam hone pe "Location master updated" aur card me nayi ginti.
  6. Apply beech me ruk jaaye to "The apply stopped before its end" aur "Try again" (phir code): jo likha ja chuka wo rehta hai, bas bacha hua likha jaata hai. "Not known whether it was applied" dikhe to jawab raaste me kho gaya aur halat bhi nahi padhi ja saki: network aane pe page dobara kholein, wo asli halat dikhata hai ("Applying" ya "Ready to apply").
  7. Neeche "Recent imports": pichhle 10, halat ke saath ("Applied", "Has errors", "Closed" ...).
- **Dhyaan rahe:**
  - Dry run 24 ghante tak apply ho sakta hai; uske baad naya import.
  - Ek waqt me ek hi import khula: nayi file chunne pe pichhla khula import "Closed" ho jaata hai. Apply chal raha ho to naya import nahi.
  - File me na mila record mitaya nahi jaata, "retired" hota hai; agle import me wapas aaye to phir chalu. Naam badle to purana naam itihaas me rehta hai. Kisi pincode ka primary sub-district Admin ne chuna ho to wahi rehta hai, jab tak file me wo sub-district usi state me hai; warna data ka primary lagta hai aur pincode pe "Needs a look". Kisi ne na chuna ho to primary data ke saath badalta hai; badla to jaanche hue pincode pe bhi "Needs a look" wapas.
  - Import koi area ON ya OFF nahi karta. Jagah doosre district ya state me jaaye to uska hub, warehouse, switch aur kanooni checklist ke items saath jaate hain; naya district aur state ON hone tak wahan ke naye order band. Waitlist me jude log bhi apne pincode ke naye state me aa jaate hain, jab pincode ek hi state me ho. Chetavni me aisi jagah dikhe to Apply se pehle naya district ya state kholne ki taiyari dekh lein.
  - Hisse bhejte waqt page band ho jaaye to wapas aakar file dobara chunni padti hai.
  - Har apply aapke naam, pehle aur baad ki ginti aur LGD ki tareekh ke saath audit me jaata hai (`logistics.location.imported`; Audit ke Action filter me yahi poora naam).
- **LGD se data laane aur update ke poore kadam:** [LOCATION_DATA.md](../LOCATION_DATA.md).
- **Niyam:** D-528, D-022, D-016, SR-043.

### Areas: states ke switch aur staff ki list

- **Kab kaam aata hai:** koi state orders ke liye kholna ya band karna, aur har hub aur main warehouse ke staff ki list tay karna (`/areas`, nav me "Areas"). Areas location master se bante hain, to pehle Locations ka import.
- **Switch neeche se upar khulte hain:**
  - Sub-district ka switch uska Admin kholta hai (hub aur hub ki staff list poori ho tab), district ka uska Super Admin (main warehouse, warehouse ki staff list poori, aur kam se kam ek sub-district ON), aur state ka sirf Master (kam se kam ek district ON). Admin aur Super Admin ke screens unke apps me aayenge.
  - Koi jagah "live" tabhi hai jab uska apna switch aur upar ke saare switch ON hon. State band karne pe neeche ke switch jaise the waise rehte hain; state dobara khulte hi wahi wapas live.
  - Kisi state ka aakhri ON district sach me "Off" ho jaaye (sirf "Closing" nahi) to state bhi khud OFF ho jaata hai, audit me iski wajah ke saath.
- **Kadam (States tab):**
  1. Table me har state: switch ("On" ya "Off"), "Live" ya "Not live", "Districts on" ("1 of 36") aur aakhri badlav. State khulne se kya roke, wo naam ke neeche likha hota hai (jaise "No district is on"). Upar "Find a state" se naam dhoondhein; neeche "N of M states live.".
  2. **Districts:** row ka "Districts" side sheet kholta hai: har district ka switch, live, main warehouse, kitne sub-districts ON, aur kya kam hai. Ye sirf dekhne ke liye; district ka switch Super Admin ka.
  3. **Turn on:** state taiyar na ho to dialog "Not ready to turn on" aur kami batata hai, code nahi maangta. Taiyar ho to wajah (10 se 500 akshar), phir "Confirm it's you" me code; toast me "... is live now.".
  4. **Turn off:** wajah aur code (5 minute ke andar dobara code nahi). State turant "Closing" ho jaata hai: us ki kisi jagah se naya order nahi aata, jo khula hai wo chalta rehta hai. Naam ke neeche likha hota hai ki kitne order aur return khule hain aur kab "Off" hoga: kam se kam 30 minute baad, aur jab kuch khula na ho, khud.
  5. **Keep it open:** galti se band hua ho to "Off" hone se pehle, wajah aur code. State pehle jaisa chalu.
- **Staff list tab** (`/areas?view=staff`):
  1. "Each hub" (Hub Manager, Hub Operations, Delivery Partner) aur "Each warehouse" (Warehouse Manager, Receiving, Pick-Pack, Returns QC) ki ginti. Shuruaat ki list: hub me 1, 1 aur 2; warehouse me har role 1.
  2. **Change:** har role 0 se 20. Save se pehle dialog batata hai kaunsi live jagah nayi list se kam padegi (jaise "Haveli hub: Delivery Partner 2/3"). Wajah aur code ke baad "Staff list changed". Form khula tha aur list badal gayi to: [Form khula tha aur kisi aur ne badal diya](../COMMON.md#form-khula-tha-aur-kisi-aur-ne-badal-diya).
  3. Kam padi live jagah live hi rehti hai, sirf chetavni ke saath; uska Admin ya Super Admin log jodta hai. 30 minute baad bhi kami ho to unhe khabar Inbox aur email me jaati hai ([COMMON.md](../COMMON.md#inbox-aur-ghanti)); us beech list phir badhe to 30 minute naye sire se. Nayi jagah poori list ke bina ON nahi hoti.
- **Dhyaan rahe:**
  - Har switch aur staff list ka badlav aapke naam aur wajah ke saath audit me (`logistics.area.switched`, `logistics.staffPlan.changed`).
  - Har badlav ke baad baaki services ko `logistics.area.changed` event jaata hai (live aur not-live sub-districts ke saath).
  - Location import me hata (retired) jagah ka switch ON nahi hota.
  - Bina `logistics.state.switch` permission ke page sirf dekhne ke liye; staff list badalna `logistics.staff_plan.change` se.
- **Niyam:** D-529, D-015, D-022, D-123, D-541 niyam 5.

### Areas: waitlist

- **Kab kaam aata hai:** agla kaunsa area kholein, ye sochte waqt: jo pincodes abhi serve nahi hote, unka intezaar kahan kitne log kar rahe hain (`/areas?view=waitlist`, "Areas" ka chautha tab "Waitlist").
- **Kaise padhein:**
  1. Upar kul: "14 people wait for 4 pincodes.". Ek insaan ek hi baar gina jaata hai.
  2. Table me har district, jahan zyada log wo upar: kitne log, pichhle 30 din me kitne naye, kitne pincodes, switch, aur kholne ke liye kya baaki hai (jaise "No main warehouse yet").
  3. **Pincodes:** row ka button side sheet kholta hai: us district ke sub-districts, har ek me kya baaki, aur har pincode ke log.
  4. **No mapping:** wo pincodes jo abhi kisi sub-district me nahi, apne state ke neeche. Inhe pehle kisi sub-district ka Admin "Map here" se leta hai.
- **Dhyaan rahe:**
  - Sirf ginti dikhti hai; kaun intezaar kar raha hai, ye kahin nahi dikhta.
  - Page ye nahi kehta ki kaunsa area kholo: wo aapka faisla.
  - Pincode lagataar 30 minute live rahe to us ke logon ko khabar jaati hai aur wo list se hat jaate hain. In-app turant; push aur email 9:00 am se 9:00 pm ke beech, warna agli subah; email sirf unhe jinka push band ho.
  - Customer app ka "Notify me" charan 7 me aayega; tab tak ye list khaali rahegi ("No one waits now.").
- **Niyam:** D-046, D-141, D-541 niyam 1, 3 aur 4, AC-LOGISTICS-13.

### Areas: delivery ki settings

- **Kab kaam aata hai:** delivery ki fee, order ka cut-off, kitne din me delivery, band din, chhuttiyan aur delivery pe UPI tay karna, poore India ke liye ya kisi ek jagah ke liye alag (`/areas?view=delivery`, "Areas" ka teesra tab "Delivery").
- **Kaunsi value chalti hai:** chaar level hain: India, state, district, sub-district. Har setting alag se, aur sabse paas wali value chalti hai. Har card pe likha hota hai ki value kahan se aayi: "Set here" ya "From India". Jis jagah kuch na bhara ho, wahan upar wali value apne aap. Chhuttiyan saare levels ki judti hain.
- **Kadam:**
  1. **Jagah chunna:** upar "State", "District" aur "Sub-district" ke box me naam likh ke chunein; khaali box matlab poora India (ya poora state, poora district). "India", "Maharashtra" ke links se wapas upar. Jagah address me rehti hai, link bheja ja sakta hai.
  2. **Abhi ka vaada:** upar ki patti batati hai ki abhi kis samay tak ka order kis din pahunchega (jaise "An order placed before 2:00 pm on 22 Dec 2026 arrives on 23 Dec 2026.").
  3. **Change:** jis setting ko badalna ho uske card ka "Change". Nayi value, wajah (10 se 500 akshar), "Change", phir "Confirm it's you" me code (5 minute ke andar dobara code nahi).
     - **Delivery fee:** fee aur kitne ke order se muft, poore rupaye me. Fee 0 matlab hamesha muft.
     - **Cut-off and trip:** kis samay tak ka order usi din ki trip me jaata hai, aur warehouse se hub ki trip kab nikalti hai. Trip cut-off se pehle nahi ho sakti.
     - **Days to deliver:** trip ke kitne kaam ke din baad delivery (0 matlab usi din).
     - **Closed days:** hafte ke band din; ek din khula rehna zaroori.
     - **Pay on delivery:** ghar pe UPI chalu ya band, kitne tak ke order pe, aur naye customer ke pehle order pe kitne tak.
     - **Holidays:** naam, din, aur "On this day every year" (26 January jaisi pakki tareekh pe). Tareekh badalne wali chhutti (Diwali, Eid) har saal bina is nishaan ke jodein. Upar ke levels ki chhuttiyan sirf dikhti hain; wo apne level pe hi badalti hain.
  4. Cut-off, din aur chhutti ke dialog me save se pehle dikhta hai ki abhi ka order nayi value se kis din pahunchega.
  5. **Wapas upar wali value:** jis jagah apni value ho, uske dialog me "Use the value of India" (ya us state ka naam), wajah ke saath.
- **Dhyaan rahe:**
  - India ki value badalne se apni value wali jagah nahi badalti. Dialog batata hai ki kin jagahon ki apni value hai (teen tak naam, zyada ho to ginti), aur neeche "Areas with their own" me unki list links ke saath hai. Chhuttiyon me ye line nahi, kyunki wo judti hain.
  - Diya hua vaada baad me setting badalne se nahi badalta; nayi value naye orders pe.
  - "The delivery settings of ... changed after you opened this": aapke dialog kholne ke baad kisi aur ne usi jagah ki settings badli. Dialog band karke nayi values dekhein, phir badlav dobara karein.
  - Chhutti ka saal poora likhein (2026, na ki 26); 2000 se 2099 tak. Har saal wali chhutti me bhi koi haal ka saal chunein.
  - Band din aur chhutti pe na trip hoti hai na delivery; us din ka order agle kaam ke din ki trip se.
  - Shuru ki values: ₹49 fee, ₹499 se muft; cut-off 2:00 pm, trip 4:00 pm, 1 kaam ka din; Sunday band; 26 January, 15 August, 2 October (India) aur 1 May (Maharashtra); UPI ₹3,000 tak, pehle order pe ₹1,500.
  - Har badlav purani aur nayi value aur wajah ke saath audit me (`logistics.deliverySettings.changed`).
  - Bina `logistics.delivery_settings.change` permission ke tab sirf dekhne ke liye. Admin aur Super Admin apne app me ye settings sirf padhte hain.
- **Niyam:** D-538, D-107, D-109, D-117, D-222.

### Settings: services ke number

- **Kab kaam aata hai:** wo number jin pe services chalti hain, bina naye release ke badalna (`/settings`, nav me "Settings"): sign-in ki rok aur emailed codes ki seemaayein (Identity), din ki emails ki chhat, inbox ke din aur ek alert ki dobara ginti (Notify), ek dukaan me kitne log aur din me kitne invite (Identity), upload ki din ki seemaayein aur hafte ke milaan ki seema (Media), seller ki bina chhui application aur reject hui application ki files kitne din rahein, aur kitne din ke intezaar pe "Late" (Catalog). Upar har service ka tab aur aakhir me "Gateway"; tab address me rehta hai.
- **Kadam:**
  1. Har tab me settings apne group me (jaise "Sign-in lock", "Emailed codes"). Har setting: naam, kya karti hai, abhi ki value unit ke saath (size MB ya GB me), default se alag ho to "Default ...", aur aakhri badlav kab aur kisne ("Never changed" agar kabhi nahi badli). Laptop pe rows, phone pe har setting ek card. Upar "As of" ka samay aur Refresh.
  2. **Change:** setting ka "Change", dialog me "New value" (sirf ank: akshar, chinh ya bindu type ya paste karne pe field me aate hi nahi; seema field ke neeche, jaise "A whole number of minutes, from 1 to 1,440."; seema se bahar ka number pe galti usi field pe) aur "Reason" (10 se 500 akshar, ginti ke saath), phir "Change" aur code. Naya number turant lagta hai; toast me naya number.
  3. **Use the default:** wahi dialog, sirf wajah likh ke "Use the default". Setting pehle se default pe ho to ye button nahi dikhta.
  4. Kisi service ne 5 second me jawab na diya to us tab pe "Not answering" aur koi button nahi; thodi der baad Refresh.
  5. **Gateway tab:** request ki seemaayein (har class ki, jaise "300 a minute") har app ka sabse purana version, aur khule app ki background ping ka interval ("Wake" me "Every 10 minutes"), "Changes with a release" ke nishaan ke saath aur bina button: ye sirf naye release se badalti hain.
  6. Rakhi value ab seema me na baithe (jaise naye release ne seema chhoti ki) to "Kept value did not fit: default in use", aur tab tak default chalta hai; naya number "Change" se dein.
- **Dhyaan rahe:**
  - Har badlav aapke naam, wajah, purani aur nayi value ke saath audit me jaata hai (Audit page pe `setting.changed`).
  - Notify me "Room kept for codes and grave alerts" hamesha "Emails in a day" se kam rahe, warna baaki emails ko jagah hi na mile: galat ho to field pe "The room kept for codes must be smaller than the emails in a day." Dono ghataane hon to pehle room, phir din ke emails.
  - Badlav jis process me hua usme turant; laptop ke split me bhi har service ka ek hi process hai. Usi service ka koi doosra process ho to 60 second ke andar.
  - Code 5 minute tak taaza rehta hai; uske baad agla badlav phir code maangta hai.
- **Niyam:** D-522, SR-043, [ARCHITECTURE.md](../../ARCHITECTURE.md) §2.4 niyam 7.

### Security, Help, Credits, session aur idle

Saajhe hain: [COMMON.md](../COMMON.md#security-page-staff), [My devices](../COMMON.md#my-devices), [COMMON.md](../COMMON.md#help-staff), [COMMON.md](../COMMON.md#credits) aur [COMMON.md](../COMMON.md#session-aur-idle-staff).

Master ka farak, Help me "Signing in" ke neeche:

- Authenticator paas na ho: sign-in pe "Use a recovery code", phir Security page pe naye codes.
- Password bhool gaye: sign-in pe "Forgot password?" (email pe code, saath me authenticator ka code ya recovery code).
- Authenticator aur recovery codes dono kho gaye: koi doosra account Master ka authenticator reset nahi kar sakta. Laptop se break-glass `npm run identity:master -w @beautinique/service-identity -- reset` (live ke liye `--from <identity ki release env file>`): purana authenticator hat-ta hai aur ek naya setup code milta hai; phir `/setup` pe naya password, authenticator aur naye recovery codes (D-488).

## Change log

| Version            | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0             | 2026-12-13 | Nayi file (D-440): Master app ka pehla feature (Home), sign-in ki links aur break-glass.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| v1.1.1 se v1.1.2   | 2026-12-14 | Home ki jagah Ops page, aur Inbox ke saath is device ke alerts (D-508). Android pe Master ka install.                                                                                                                                                                                                                                                                                                                                                                                                      |
| v1.1.3 se v1.1.4   | 2026-12-15 | Ops page aur Inbox ke "Open" me roz ke saar jaise note nahi (D-510). Audit ka page: entries, security events aur request logs, wajah aur dobara code ke saath (D-517).                                                                                                                                                                                                                                                                                                                                     |
| v1.1.5 se v1.1.6   | 2026-12-18 | Access ka page: allowlist (code ke saath padhna, jodna, hatana, "Lets you in") aur kill switches ("Uploads", "End all sessions") (D-521). Settings ka page: har service ke number, wajah aur code se badalna, "Use the default", aur Gateway ki sirf release wali settings (D-522).                                                                                                                                                                                                                        |
| v1.1.7 se v1.1.9   | 2026-12-19 | Settings ka "New value" sirf ank leta hai (owner, live jaanch). Settings ke Gateway tab me "Wake": khule app ki background ping ka interval (D-523). Request logs me "Ping" ka nishaan: bahar ke pinger (D-523 niyam 5).                                                                                                                                                                                                                                                                                   |
| v1.1.10 se v1.1.11 | 2026-12-20 | Ops page pe "Last 7 days" ka card, alerts ka "dead man" check (D-526). Locations ka page: laptop pe `location:prepare` se file, hisson me import, dry run aur code ke saath apply (D-528).                                                                                                                                                                                                                                                                                                                 |
| v1.1.12 se v1.1.16 | 2026-12-21 | Locations: audit action ka poora naam `logistics.location.imported`, aur LGD ke poore kadam [LOCATION_DATA.md](../LOCATION_DATA.md) me. Areas ka page: states ke switch aur live, districts ki sheet, aur har hub aur warehouse ki staff list (D-529). Allowlist: code na dene pe page wapas "Show the allowlist" pe, galti nahi; Audit aur har badlav pe bhi code na dene pe koi galti nahi, aur phone pe "Confirm it's you" keyboard ke upar. Admin app me isi Master account se sign-in (D-527, D-532). |
| v1.1.17 se v1.1.21 | 2026-12-22 | Admin app me ab sub-district ka page; uska manual [ADMIN.md](../admin/ADMIN.md) (D-534). Inbox me "Other devices with alerts" aur Security page pe "My devices" (D-535). Inbox ke kadam ka dohraya number theek. Super Admin app me bhi Master ka account (D-537). Areas ka "Delivery" tab: fee, cut-off, din, chhuttiyan aur delivery pe UPI (D-538).                                                                                                                                                     |
| v1.1.22 se v1.1.24 | 2026-12-23 | Super Admin app ka live address. Locations ki file me India Post ki pincode list bhi (D-540). Areas me state ka "Closing" aur "Keep it open", aur naya "Waitlist" tab (D-541).                                                                                                                                                                                                                                                                                                                             |
| v1.1.25 se v1.1.34 | 2026-12-24 | Inbox: chalta alert din me har ghante dobara push, raat wala subah 09:00 pe. Settings: codes ki jagah din ke emails se kam. Inbox: kaunse alerts apne aap "Resolved" hote hain. Sign-in ki copy ka alert aur kya dekhein. Locations: import me jagah badle to kya hota hai aur dry run ki chetavni. Gambhirta 1 ka har alert apni alag notification. Ops: "Open alerts" me Security box bhi, sabse gambhir pehle; "Refresh" poora page. Audit: Back pe form bhi usi read ka. Inbox: naye alert upar. "End all sessions": adhoora sign-in bhi shuru se. |
| v1.1.35 se v1.1.46 | 2026-12-25 | Areas: staff list ka form khula ho aur list badal jaaye to kya karein. Locations: import me pincode ka state badle to waitlist ke log bhi saath. Audit: "Some days are not whole" kharab record ke din pe bhi. Locations: apply ka jawab kho jaye to kya karein. Audit: request id aakhri 45 din me, purani ke liye "Custom". Request logs: "Nothing in the part searched so far." pe "Load more". Audit: security events me staff ka har sign-in. Apne aap "Resolved" hone wale alerts me audit ke do. Locations: data wala primary badle to "Needs a look" wapas. Locations: galat file chunne pe khula import aur uska "Apply" wahin. Inbox: device ko gambhirta 1 aur 2 dono ke alert. Audit: "Action" aur "Kind" ka poora naam. |
| v1.1.47 se v1.1.48 | 2026-12-26 | Naya hissa "Staff": invite, jagah, aakhri din, hatana aur authenticator reset (D-545).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| v1.1.49 se v1.1.50 | 2026-12-27 | Staff: invite se account ban jaane pe kya dikhta hai, aur "Refresh" dono tabs ka. Naya hissa "Staff: apne banaye roles" (D-546). |
| v1.1.51 se v1.1.52 | 2026-12-28 | Staff ke saajhe kadam [COMMON.md](../COMMON.md) me, yahan sirf Master ka farak; State Admin aur Super Admin ke bheje invites (D-547). Inbox: jis kam staff wali jagah ka koi zimmedar nahi uska alert; Staff list badalne ki khabar (D-549). |
| v1.1.53 se v1.1.54 | 2026-12-29 | Support Desk app me bhi Master ka account (D-550). Kill switch "Sign-ups" aur Staff ka "Sellers" tab (D-551). |
| v1.1.55 se v1.1.57 | 2026-12-30 | Settings me naya tab "Catalog" (D-552). "Uploads" ka switch ab Seller app ke dastavez rokta hai. Naya "Sellers" page, sirf padhna; Staff me Seller Ops ke do role, bina jagah; Catalog ki setting "Late" (D-553). |
| v1.1.58 | 2026-12-31 | Seller ka account band karne ka command. Staff ka "Sellers" tab: dukaan ka staff, aur bina authenticator wale; switch "Sign-ups" aur dukaan ki do seemaayein (D-554). |
