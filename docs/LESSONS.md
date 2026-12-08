# LESSONS: Beautinique

> **Status:** v1.1.27 (2026-12-07). Sabak aur traps: kya hua, kyun hua, ab kya karte hain. Faisle yahan nahi, [DECISIONS.md](DECISIONS.md) me. Cheezein ek-ek karke judengi.

## Is file me kya aayega

Har sabak: **Kya hua**, **Kyun**, **Ab kya karte hain**, **Kab** (date).

## 1. Git

### Nayi branch ka upstream `prerelease` (2026-11-23)

- **Kya hua:** `01-foundation` ST-8 ka commit (`19be6c2`, lagbhag 30 files) PR ke bina seedha `prerelease` pe push ho gaya. CI green raha, par PR aur uska "kaise jaancha" nahi bana.
- **Kyun:** branch `git switch -c <branch> origin/prerelease` se bani thi. Remote branch se bani nayi branch use apna upstream maan leti hai, to saada `git push` (ya VS Code ka Sync) kaam ko seedha `origin/prerelease` pe bhej deta hai.
- **Ab kya karte hain:** nayi branch hamesha `git switch -c <branch> --no-track origin/prerelease` se (hotfix: `--no-track origin/release`), aur push `/push` se, jo upstream na ho ya kisi aur branch ke naam ka ho to usi naam ki remote branch banata hai ([GIT_SKILLS.md](GIT_SKILLS.md) §4, `.claude/skills/_shared/git-rules.md` §3).

### Hotfix `release` me, back-merge baaki: hafte ka mutation run purane code pe (2026-12-07)

- **Kya hua:** hotfix PR #150 (2026-12-05, poore mutation run ka fix) sirf `release` me merge hua, aur `release` → `prerelease` ka back-merge (PR me likha agla kadam) nahi hua. 2026-12-06 ka schedule run `release` se shuru hota hai par `prerelease` ka code jaanchta hai (D-472), to usne `prerelease` (`ff1df2c`) jaancha, jisme hotfix nahi tha: `backend-mongo` me 24 bache mutants, step ka summary 1112k (seema 1024k), aur Stryker ke backup ke int tests dobara (dry run me `backend-mongo` ke 154 tests, hotfix ke saath 108), aur 4 ghante baad run laal. Hotfix ki branch ka haath ka run usi raat green tha, to lagta tha ki hotfix kaam nahi kiya.
- **Kyun:** hotfix ka asar har us jagah tabhi jab wo dono branches me ho; back-merge sirf yaad pe tika tha, aur run ne jaanch shuru karne se pehle ye nahi dekha ki `prerelease` me `release` ka sab hai.
- **Ab kya karte hain:** hotfix merge hote hi `release` → `prerelease` ka back-merge PR (CLAUDE.md git flow). Poore run ka `plan` job `prerelease` ke run me pehle `git diff --name-only HEAD...origin/release` dekhta hai; `release` ki koi badli file baaki ho to run turant files ke naam ke saath rukta hai (D-472 (15), [OPERATIONS.md](OPERATIONS.md) §2 niyam 13). Run ka natija samajhne se pehle uske log me checkout ka `ref` aur commit dekho: run ne jo jaancha, wahi sach.

## 2. Secondary laptop

### Ubuntu Server ka install, aur dobara karna pade to (2026-11-25)

- **Kya hua:** secondary (HP 15-ay503TX, Windows 10 ke saath dual boot) pe Ubuntu Server ka install kai baar atka: 24.04.5 legacy GRUB pe "Welcome to GRUB!" pe ruka; bina network ke "configuring apt" pe ghanton; aur baar-baar Enter dabane se screens skip hokar seedha "Installing system" pe chala gaya.
- **Kyun:** purani GRUB legacy/BIOS boot me nahi chali (26.04.1 chali); installer apt ke liye network maangta hai; har screen ek Enter maanti hai, to dobara Enter agli screens ko bina padhe daba deta hai. Aur us disk pe Windows aur owner ka purana data bhi hai, jo galat storage choice se mit sakta tha.
- **Ab kya karte hain:** Ubuntu Server **26.04.1 LTS**. Rufus me **ISO Image mode**, partition scheme **MBR**, target **BIOS (or UEFI-CSM)**, aur "Grub 2.14 vs 2.16, Download required" pe **Yes**. Boot menu me **non-UEFI USB** wali entry chuno (UEFI wali GRUB menu me atak sakti hai); Esc aur F9 tabhi chalte hain jab keyboard laga ho. Install ke waqt **network** (Wi-Fi ya cable) ho. Har screen pe **ek hi baar Enter**. Storage me **kabhi "Use an entire disk" nahi**, sirf **"Custom storage layout"**: sirf partition 3 (302.7 GB, `Ubuntu Disk`, pehle D:) `ext4` aur mount `/`, disk `sda` "Use As Boot Device"; partition 1, 2 aur 4 ko haath nahi (D-463). Koi screen samajh na aaye, ya kisi aur partition pe "format" dikhe, to wahin ruko. Windows GRUB menu me tab dikhta hai jab `os-prober` chalu ho: `update-grub` ke output me "Found Windows 10" dekho. Poora purana kadam-ba-kadam text git me hai.
- **Kab:** 2026-11-25.

### Internal keyboard ki atki key: `unbind` tikta nahi, `i8042.nokbd` chalta hai (2026-11-25)

- **Kya hua:** secondary ke laptop keyboard ki ek key atki thi: console pe har key ke aage `^[` (Esc ya Alt jaisa) aata tha, external keyboard se bhi, aur login nahi ho raha tha. `echo -n serio0 | sudo tee /sys/bus/serio/drivers/atkbd/unbind` se keyboard hata, par thodi der baad `atkbd` dobara lag gaya.
- **Kyun:** andaza (pakka nahi): atki key lagataar data bhejti hai, aur kernel bina driver wale keyboard port pe data dekhkar driver dobara laga deta hai. `atkbd` ke `bind_mode` ko `manual` karne ka tareeka bataya gaya tha, par uska nateeja dekha nahi. GRUB ke menu ke waqt kernel hota hi nahi, isliye wahan wo key phir bhi dikhti hai.
- **Ab kya karte hain:** `/etc/default/grub` me `GRUB_CMDLINE_LINUX="i8042.nokbd"`, phir `sudo update-grub` aur reboot: internal keyboard ka port banta hi nahi, aur USB keyboard (`usbhid`) chalta rehta hai. Jaanch: `cat /proc/cmdline` me `i8042.nokbd`, aur `grep -c 'AT Translated Set 2 keyboard' /proc/bus/input/devices` me `0`. Console pe type hi na ho paye to GRUB ke menu me Ubuntu wali entry pe `e`, `linux` wali line ke aakhir me `i8042.nokbd` jodo aur `Ctrl+X` (sirf us boot ke liye; maine ye is laptop pe test nahi dekha). Pakka ilaaj hardware: keyboard ka cable hatana ya keyboard badalna.
- **Kab:** 2026-11-25.

### Ek tunnel record sab compose projects ka: doosre project ka `down` asli tunnel bhula deta tha (2026-12-01)

- **Kya hua:** primary pe `npm run infra:up -- backend` (development, context `bq-infra`) ne tunnel khola (`ssh.exe`, 127.0.0.1 ke 27017 aur 6379). Uske baad `scripts-foundation` ke int tests aur `npm run mutation:changed` chale, jo apne compose projects ke containers secondary pe uthate aur band karte hain; mutation ne "SSH tunnel closed." likha. Phir `infra:status` ne "SSH tunnel: not open" kaha, jabki pehla `ssh.exe` ab bhi dono ports pe sun raha tha; naya `infra:up -- backend` "Port 6379, 27017 on 127.0.0.1 is already taken" pe ruka (karan me "Docker on this laptop", galat), aur `infra:down` ne containers hataye par tunnel band nahi kiya.
- **Kyun:** tunnel ki yaad har compose project ke liye ek hi file `~/.bq-infra/tunnel.json` thi. Test (`bq-infra-test`) ya mutation (`beautinique-mutation`) ke `infra:up` ne apne tunnel ka pid usi file me likha (development wala mit gaya), aur unke `infra:down` ne apna tunnel band karke file hi hata di. Mutation ka guard ("development ka tunnel khula ho to run ruke") bhi usi file ko padhta tha aur nahi ruka, to andaza (pakka nahi): file pehle `infra.int` test ke up aur down se mit chuki thi, aur mutation ne apna tunnel khola-band kiya. Upar se `infra:status` aur `infra:down` sirf file dekhte the, ye nahi ki port pe asal me kaun sun raha hai.
- **Ab kya karte hain:** har compose project ka apna record (`tunnelStateFile` in `scripts/foundation/src/remote-infra.ts`): development ka `~/.bq-infra/tunnel.json` (purana naam, to pehle khula tunnel bhi milta hai), baaki har project ka `~/.bq-infra/tunnel-<project>.json`. `infra:status`, `infra:up` aur `infra:down` system se bhi poochhte hain ki project ke ports pe kaun sun raha hai (Windows pe `netstat -ano -p TCP`, Linux pe `ss -Hltnp`): bina record wala `ssh` status me dikhta hai, `up` ka error usi ka process batata hai, aur secondary ke context pe `infra:down` use band karta hai. Jo `ssh` nahi (jaise primary pe Docker Desktop) use kabhi nahi chhoota, aur system ka jawab kisi port ka holder na bataye to purana port wala check hi chalta hai. Mutation run ab development ke containers chalu rehte bhi chalta hai (guard hata, OPERATIONS §1 niyam 5). Tests: `remote-infra.test.ts` (asli ports pe ssh ki jagah node ka stand-in; purane ek file wale bartaav pe fail hote hain), `infra.int.test.ts` (development ka record test se pehle aur baad me ek jaisa) aur mutation ka `cli.test.ts`. Sabak: jo state kai projects ke kaam aata hai, use project ke naam se rakho, aur kuch "band hai" kehne se pehle system se poochho, sirf apni file se nahi.
- **Kab:** 2026-12-01.

## 3. SSH aur terminal

### Git Bash me ssh passphrase maangta hai (2026-11-25)

- **Kya hua:** VS Code ke Git Bash terminal me `npm run infra:status` Docker ke check pe atka aur "Git for Windows" ka dialog "Enter passphrase for key '/c/Users/<aap>/.ssh/id_ed25519'" aaya, jabki Windows ke ssh-agent me key thi (service `Running`, `Automatic`).
- **Kyun:** Git Bash me PATH me Git ka apna `ssh` (`C:\Program Files\Git\usr\bin\ssh.exe`) Windows ke `ssh.exe` se pehle aata hai. Wo Windows ke agent ko nahi dekhta, to key ke liye passphrase maangta hai; background tunnel ke liye wo dialog kaam bhi nahi karta. Docker context aur `infra:up` ka tunnel dono `ssh` PATH se lete hain. BatchMode me Windows ka `ssh.exe` seedha `bq-infra` likh ke aaya, Git ka `Permission denied (publickey)`.
- **Ab kya karte hain:** code me theek kiya: `scripts/foundation/src/ssh.ts` Windows par docker aur tunnel ke har child process me Windows ka OpenSSH PATH me sabse pehle rakhta hai, to `npm run infra:*` aur `dev-data:*` kisi bhi terminal se chalte hain. Haath se type kiye `ssh` aur `docker` ke liye `C:\Users\<aap>\.bash_profile` me `export PATH="/c/Windows/System32/OpenSSH:$PATH"` (aur `~/.bashrc` load karne ki line), optional. Dialog aaye to **Cancel**, passphrase wahan nahi ([OPERATIONS.md](OPERATIONS.md) §1 niyam 16 (3)).
- **Kab:** 2026-11-25.

### Windows me child process ke env me PATH ka naam (2026-11-25)

- **Kya hua:** koi failure nahi dekha; `ssh.ts` likhte waqt pakda gaya. Windows ke `process.env` me PATH ka naam `Path` hota hai.
- **Kyun:** Windows ka environment case-insensitive hai, par `{ ...process.env }` ki copy ek saada JavaScript object hai, jisme keys case-sensitive hain. Copy me `PATH` set karne se ya `env.PATH` padhne se `Path` chhoot jaata hai, aur child ko do PATH ya galat PATH milta hai.
- **Ab kya karte hain:** key ko bina case ka khayal kiye dhundo (`keyOf`), usi naam se likho, aur sirf tab `Path` banao jab koi PATH ho hi nahi. `scripts/foundation/test/ssh.test.ts` me `Path`, `PATH` aur `pAtH` ke test hain.
- **Kab:** 2026-11-25.

### PowerShell me `npm run <script> -- --flag` ka `--` kho jaata hai (2026-11-25)

- **Kya hua:** primary laptop ke PowerShell me `npm run packages:create -- --category shared --name clock ...` chalane pe `npm error code EUNKNOWNCONFIG`, "Unknown cli flag: --category", aur pehle "`shared` is being parsed as a normal command line argument" ki chetavni aayi. Wahi command `npm.cmd run packages:create -- --category ...` se chali.
- **Kyun:** PowerShell me `npm` asal me `npm.ps1` script hai, aur PowerShell script ko diye arguments me pehla `--` khud kha leta hai. npm ko `--` milta hi nahi, to uske aage ke flags npm ke apne flags maane jaate hain. Git Bash me `npm` seedha chalta hai, wahan ye nahi hota.
- **Ab kya karte hain:** PowerShell me flags wali command `npm.cmd run <script> -- ...` se; Git Bash me jaise hai waise. README ki commands waise hi rehti hain (wo shell-neutral likhi hain).
- **Kab:** 2026-11-25.

## 4. CI aur secret scan

### Secret scan poori history dekhta hai, nakli value ko bhi (2026-11-26)

- **Kya hua:** ST-4 ke PR #112 me `guard` job (gitleaks) fail hua, "leaks found: 2", aur `check` job uske saath. Dono findings tests ke nakli literals the: `token: 'tok-...'` (logger ka redaction test) aur `const secret = 'sk-live-...'` (config ka test jo dekhta hai ki message me value nahi aati). Wahi value jo test isliye banata hai ki wo kahin dikhe nahi.
- **Kyun:** gitleaks ka `generic-api-key` rule naam (`token`, `secret`, `key`) ke saath bandha ek lamba, alag-alag akshar wala literal dekhta hai, aur CI scan har us commit pe chalta hai jo tested commit se pahunch me hai (`--log-opts="--full-history HEAD"`), sirf aakhri files pe nahi. Isliye baad ke commit me value badalne se pehle commit ka finding nahi jaata. Guard ke jo steps scan ke baad hain (branch flow, audit) fail ke baad chalte hi nahi, to ek finding unhe bhi chhupa deta hai.
- **Ab kya karte hain:** (1) push se pehle wahi scan locally, jo CI chalata hai: `npm run secrets:scan` (gitleaks 8.30.1, `.gitleaks.toml` ke saath, poori history); sirf commit ke baad, kyunki scan commits dekhta hai. (2) Test me token ya key jaisi value literal nahi, run time pe bane, jaise `'tok-'.concat('z'.repeat(12))`. (3) Finding commit me aa chuki ho to force push ke bina uska fingerprint reason ke saath `.gitleaksignore` me (commit:file:rule:line, kabhi poora path nahi); wahi purani entries ka tareeka hai. Force push sirf owner ki haan se.
- **Kab:** 2026-11-26.

### Test containers ke ports outgoing connections ki range me (2026-12-01)

- **Kya hua:** PR #123 ke CI me `scripts-foundation` ka setup wala int test fail hua: uska Mongo container `127.0.0.1:37018` bind nahi kar paya, "address already in use". Is port ko repo me koi aur nahi leta.
- **Kyun:** Linux 32768 se 60999 tak ke ports outgoing connections ko deta hai. CI pe saare workspaces ke tests saath chalte hain aur har Mongo ya Valkey client ka connection is range se ek local port leta hai (jaise `127.0.0.1:37018`). Infra aur setup ke tests ke apne ports (37017/36379, 37018/36380) isi range me the, to kabhi-kabhi koi connection wahi port pakde hota.
- **Ab kya karte hain:** tests ke containers ke ports 32768 se neeche (infra 27027/6389, setup 27028/6390; mutation pehle se 27018/6380 aur 27019/6381), jahan kernel khud koi port nahi deta; Windows aur macOS ki range 49152 se upar hai, wahan bhi bahar. Naya test container bhi isi tarah.
- **Kab:** 2026-12-01.

## 5. Server aur tests

### Router ka `express.json()` har request ka body padh leta hai (2026-11-26)

- **Kya hua:** `kit.router` me `router.use(express.json())` tha; usi app me facade ka `/internal/...` route signature ke liye body ke asli bytes chahta hai (`express.raw`), par body pehle hi padh liya gaya tha, to har signed call 401 hui.
- **Kyun:** `router.use` us router ke saath mount hui har request pe chalta hai, sirf us router ke routes pe nahi; body ek hi baar padhi jaati hai.
- **Ab kya karte hain:** body parser sirf us route pe jiske contract me `body` hai (`router.post(path, parser, handler)`), router pe `use` nahi. Test: ek hi app me JSON route aur raw-body route saath chalein.
- **Kab:** 2026-11-26 (ST-5).

### Error body me `details: undefined` JSON me gayab, aur client use "INTERNAL" padhta hai (2026-11-26)

- **Kya hua:** server ne `{ error: { ..., details: undefined } }` bheja; JSON me `details` key hi nahi hoti, aur contracts ka `errorBodySchema` (`details: unknown()`) zod 4 me missing key ko refuse karta hai, to `ApiError` ka code `INTERNAL` ho gaya aur asli code (`NOT_FOUND`) kho gaya.
- **Ab kya karte hain:** `errorBody` me `details` hamesha (`null` jab kuch nahi). Error body ka test sirf object pe nahi, `JSON.parse(JSON.stringify(body))` pe bhi `errorBodySchema` se; aur server ka jawab client ke saath asli HTTP pe (`express.test.ts`).
- **Kab:** 2026-11-26 (ST-5).

### Query me ek hi item ki list text hoti hai, aur test helper ka default `undefined` nigal leta hai (2026-11-26)

- **Kya hua:** client `ids=7` bhejta hai (ek item ki list), Express use text deta hai, aur schema `array` maangta hai: server ne 400 diya; 3 items ke test me ye chhup gaya tha. Aur: test helper `place(body, key = 'k')` ko `undefined` do to default lag jaata hai, to "key ke bina" ka test asal me key ke saath chala.
- **Ab kya karte hain:** server text ko schema ke hisaab se padhta hai (number, boolean, date, list, aur list ke items; `decodeText`). Round-trip test chhote aur ek-item wale input pe bhi. Test helper me "kuch nahi" ke liye `null`, `undefined` nahi.
- **Kab:** 2026-11-26 (ST-5).

### `packages:verify` me kai packages ke int tests ek saath, aur HDD pe majority write 2 second ke paar (2026-11-27)

- **Kya hua:** secondary pe `packages:verify -- backend-crypto` teen baar aur `-- backend-events` ek baar fail hua: kisi dependency ke int test me `MongoWriteConcernError: operation exceeded time limit` (lease ki write), jabki wahi package akela green tha.
- **Kyun:** `--filter=<pkg>...` package ke saath uski dependencies bhi chunta hai, aur turbo unke `test` ek saath chalata hai; har test file apna database, collections aur indexes banati aur hatati hai. Har write `w: majority` aur `maxTimeMS` 2 second pe hai, aur majority (journal) ka intezaar isi samay me ginta hai; HDD pe ek saath ke in kaamon se wo intezaar badhta hai. Pass hone wale parallel run me bhi sabse bada intezaar 1151 ms tha (mongod ka slow-op log), yaani margin chhota aur fail load pe tika.
- **Ab kya karte hain:** `packages:verify` me tests ek package ek waqt me (`turbo run test --concurrency=1`); usi jaanch me sabse bada intezaar 846 ms. Aisi error pe pehle mongod ke slow-op log me `waitForWriteConcernDurationMillis` dekho. Test ke liye `maxTimeMS` badhana ilaaj nahi: live ki seema wahi rehni chahiye.
- **Kab:** 2026-11-27.

### Node `--env-file` ko script ke naam ke baad bhi pakadta hai (2026-12-01)

- **Kya hua:** logs ke release command ka flag pehle `--env-file <file>` tha. `node backend/logs/bin/release.ts --env-file x` pe Node khud `node: x: not found` bol ke ruk gaya, script tak argument pahuncha hi nahi.
- **Kyun:** Node 24 `--env-file` (aur `--env-file-if-exists`) ko poore `argv` me dhoondhta hai, script ke naam ke baad bhi; baaki flags script ke baad script ke hote hain.
- **Ab kya karte hain:** apne scripts ke flags Node ke flags ke naam se nahi rakhte: release ka flag `--from <file>` (D-479). PowerShell me `npm run <x> -- ...` ka `--` bhi kha jaata hai (§3), to jaanch `npm.cmd` se.
- **Kab:** 2026-12-01.

## 6. Mutation testing (StrykerJS)

### Pehle run ke sabak (2026-11-29)

- **Incremental aur static mutants:** module load pe chalne wala code (jaise zod ke schemas) "static" mutant deta hai, jiske saath kisi test ka naam nahi judta. Incremental run use pichhla natija dobara de deta hai, naye tests ke baad bhi (aur kisi test ke hatne pe purana "killed" bhi bana reh sakta hai). Ab kya karte hain: incremental band, har run taaza (owner, D-472).
- **Vitest ka related mode Windows pe:** Stryker ke `related: true` me dry run "no tests" pe ruk gaya. Ab `related: false`; `perTest` coverage phir bhi har mutant pe sirf uske tests chalata hai.
- **Stryker ka apna sandbox:** wo sirf us folder ki copy banata hai jahan se chalta hai, aur package ki `vitest.config.ts` `../../../configs/` se import karti hai. Ab `scripts/mutation` repo ki git files ki poori copy banata hai aur Stryker usi copy me `inPlace` chalta hai.
- **Zod ka khaali message:** check ka message khaali ho to zod field ka apna (type wala) message dikhata hai. Dono ek hi text hon to mutant "equivalent" hai. Ab `.min(1, ...)` ka message alag (`... must not be empty.`), aur type wala message galat type wale test se jaancha jaata hai.
- **Sort ki stability:** `Array.prototype.sort` stable hai (ES2019), to barabar wale elements ka tie-break (index se) kabhi pakda nahi jaata. Ab comparator sirf asli key dekhta hai, aur stability comment me likhi hai.
- **Disable comment kahan:** `// Stryker disable next-line` sirf agli line ke mutants pe lagta hai (Prettier ne line todi to chook jaata hai); `// Stryker disable all` kisi statement ke upar lagta hai, block ke andar aakhri comment ke roop me nahi. Ab: chhota helper function, uske upar `disable all` aur neeche `restore all`.
- **RAM wala Mongo bhar gaya:** primary pe int run do baar 20 minute ke andar ruka: Mongo ka container exit 139, log me WiredTiger ka error 28 (jagah nahi). Docker Desktop ki VM me 3 GB RAM hai aur tmpfs uska hissa. Asli wajah: hataye gaye collections ki files (`dropPendingIdents`, ek run me 1,900 se zyada), jinhe MongoDB `minSnapshotHistoryWindowInSeconds` (default 300 second) tak rokta hai, jabki run har minute sainkdon collections hatata hai; oplog bhi apne default se kam se kam 990 MB tak badhta. Ab tests aur mutation ke RAM wale containers me `minSnapshotHistoryWindowInSeconds=0` aur `--oplogSize 128` (`infra/compose.ephemeral.yaml`, ek test use `compose.yaml` ke command se milata hai). Saath me int tests wale package me Stryker ka `disableBail`, taaki test file ka `afterAll` apna database hataye. Container band ho jaaye to us ke baad ke "killed" natije jhoothe hain: run roko aur dobara chalao.
- **Ek container, kai packages:** `backend-mongo` ke baad usi Mongo pe `backend-events` ka dry run fail point wale tests me 30 second pe atka: pichhle package ke rok diye gaye tests ka lock ya fail point bacha tha. Ab har int package ke liye containers naye sire se uthte aur baad me band hote hain.
- **Int tests aur hotspot:** `backend-mongo` ke int tests secondary ke Mongo se phone ke hotspot pe SSH tunnel ke raaste chalte hain, to ek poora run ghanton ka hai. Unit tests wale packages minuton me.
- **Kab:** 2026-11-29 (ST-10).

### Bache mutants ke ilaaj ke sabak (2026-11-30)

- **Lease chhodne ka mutant aur `ignoreUndefined`:** `releaseLease(db, {})` ka filter `{ _id: undefined, owner: undefined }` client ke `ignoreUndefined` se `{}` ban jaata hai, aur `deleteOne({})` collection ka pehla koi bhi lease mita deta hai. Test me ek hi lease ho to mutant bachta hai. Ab: lease chhodne ke test me kisi aur kaam ka lease pehle se, aur test dekhta hai ki wo bacha rahe.
- **Jo option natija nahi badalta (`maxTimeMS`, `projection`, `sort`, kaam bachane wali query):** uska mutant natije se nahi pakda jaata. Ab: command monitoring wala client (`monitorCommands`, test helper `connectWatched`) bheje gaye commands dikhata hai, aur test unka roop jaanchta hai. Driver sort ko `Map` ki tarah bhejta hai.
- **Kaam bachane wale raaste:** jahan ek aur raasta wahi kaam karta hai (failure ke baad alag hold-up jabki head ki taazi jaanch wahi karti hai, `processed_events` ka pehle `findOne` jabki unique `_id` ka insert wahi batata hai, base64url ka alphabet regex jabki encode-back jaanch wahi karti hai), wahan mutant equivalent hai. Ab: wo raasta hataya (RT-22), aur bacha raasta test se pakka.
- **Node ki encoding `''`:** `Buffer.from(text, '')`, `hash.update(text, '')` aur `Buffer.byteLength(text, '')` default utf8 lete hain, to `'utf8'` likhne ka mutant equivalent tha. Ab: default pe chhoda.
- **Split ke baad destructure ke default:** `split` ki ginti jaanchne ke baad `const [, a = ''] = parts` ke default kabhi nahi lagte (sirf types ke liye). Ab: wajah wala `Stryker disable next-line StringLiteral` comment.
- **Secret ka wipe:** `shared.fill(0)` jaisa mutant API se nahi dikhta. Ab: `Buffer.prototype.fill` pe spy (`wipedBy`) jo ginti aur zero bytes jaanchta hai.
- **Static mutant aur 10 second:** jo code kisi test ke bahar chalta hai (module load, ya `beforeAll` jaise `releaseSchema`), Stryker use static ginta hai aur us mutant pe poora suite chalata hai. `backend-mongo` ka poora suite (int tests ke saath) 10 second ki seema paar karta hai, to ek run me 357 timeout aaye, 298 static, unme canonical ke wo bhi jo atak hi nahi sakte. "Timeout" Stryker ke liye pakda hua hai, to aisa timeout ek bache mutant ko chhupa sakta hai. Ab kya karte hain: run ke baad timeouts ko 60 second ke timeout se unki jagah pe dobara chalate hain, ek waqt me ek; 2026-11-30 ko haath se, saare 448 me ek bhi nahi bacha. Ab ye `npm run mutation -- --timeouts <reports>` karta hai ([MUTATION_TIMEOUTS.md](MUTATION_TIMEOUTS.md) §1 kadam 4). Sirf `file:line` ka range kaafi nahi: Stryker range ke andar ke saare mutants leta hai, to ek block (`{}`) ka range loop ke andar ke har mutant ko bhi chala deta, har ek 60 second tak; isliye ek chhota Ignore plugin sirf us jagah ka mutant chhodta hai. Do run ek saath chalne se timeouts aur badhte hain.
- **Do runs ek saath:** CLI ke mutation containers (27018/6380) busy hon to ek alag RAM wala project (`beautinique-tests`, 27019/6381, `BQ_DATA_IN_MEMORY=true`) pe tests ya jaanch run chal sakta hai; koi volume nahi banta.

### CI ke pehle poore run ke sabak (2026-12-05)

- **Vitest ka job summary har test run pe:** GitHub Actions pe Vitest 5 apne aap `github-actions` reporter jodta hai, aur wo har test run ke baad `$GITHUB_STEP_SUMMARY` me report jodta hai (ek run lagbhag 130 bytes, fail tests ke saath zyada). Stryker har mutant pe tests chalata hai, to 2026-12-04 ke haath ke run me step ka summary 1112k hua, GitHub ki 1024k ki seema ke paar, aur upload ruk gaya. Ab kya karte hain: CLI har Stryker run ke env me `GITHUB_STEP_SUMMARY` khaali deta hai (`STRYKER_ENV`); run ka summary sirf `Timeouts` step likhta hai.
- **Stryker ke backup ki test files:** `inPlace` me Stryker package ki copy `.stryker-tmp/backup-*` me rakhta hai, aur `**/*.int.test.ts` glob dot folder me bhi milta hai. To int tests do baar chale, doosri baar backup ke purane code pe (dry run me 154 tests, asli 104), har static mutant ka samay badha aur report me "Test file not found" ki chetavni. Ab kya karte hain: `configs/vitest` ke exclude me `**/.stryker-tmp/**`.
- **Laptop ke timeouts ne bache mutants chhupaye:** `backend-mongo` ke 23 static mutants laptop pe Timeout (yaani pakde hue) gine gaye the. CI ka runner tez hai, to wo poore chale aur bache: kuch asli kami (migration id ke regex ka `$`, collections ka kram, `releaseLease(db, {})` jo `ignoreUndefined` se `deleteOne({})` banta hai, bina `ignoreUndefined` wale client pe `undefined` option) aur kuch equivalent (`nameOnly: false` driver ka default, comparator ka `0` V8 ke sort me `1` jaisa, canonical ke tez raaste EJSON jaisa hi text dete hain). Ab kya karte hain: kami ke liye tests, equivalent raaste hataye (`listCollections()`, keys ka default `sort()`), aur tez raaston ka test EJSON ke spy se (`test/canonical.test.ts`). Sabak: timeout ko pakda hua maan ke mat chhodo; bache mutant ko CI jaise tez machine pe dobara jaancho.
- **Claude app ke andar se run me test files ke do naam:** Claude ka desktop app Windows pe packaged (MSIX) app hai; uske andar se `LOCALAPPDATA` me bana naya folder asal me `AppData\Local\Packages\Claude_...\LocalCache\Local` me hota hai. Stryker copy ko `AppData\Local\bq-mutation` naam se chalata tha aur Vitest test files ko asli raaste se batata tha, to har run me "Test file ... not found in input files" ki chetavni aur report me test files ke naam `../../../../../Packages/...`; mutants ke natije sahi the, aur CI me ye nahi tha (2026-12-07). Ab kya karte hain: CLI Stryker ko copy ke asli raaste (`realpathSync.native`) me chalata hai; test `cli.test.ts` me `LOCALAPPDATA` ek junction.
- **Ek mutant ka chhoda lock agle mutants ko atkata hai:** 36 khule timeouts ke ek saath wale rerun (ek Stryker run per package) me Vitest ka worker do baar `transaction` test ke beech gira. Tests ka fail point lock (60 second ka lease, `bq_test_locks`) pada raha, aur uske baad ke static mutants (jo poora suite chalate hain) us ka intezaar karte 60 second paar kar gaye: 11 "phir Timeout" me 5 akele chalane pe Killed nikle (2026-12-07). Upar se tests ka lock `src/lease.ts` ke `acquireLease` se banta tha, to `lease.ts` ka mutant (`$set: {}`) lock hi tod deta, aur test fail hone ki jagah 120 second rukta. Ab kya karte hain: rerun me har jagah ka apna Stryker run, int packages me har jagah ke naye containers; tests ka lock test helpers ka apna, seedhe driver calls se (record lease jaisa hi). Sabak: test ka dhaancha us code pe na tike jiske mutants wo pakadta hai. Hafte ke poore run (concurrency 2, ek run per package) me bhi yahi zanjeer ho sakti hai; wo abhi jaancha nahi.
- **Loop ko rokne wala pehra khud mutant ka nishana:** ticker me "ek timer ek tick me ek baar" ka pehra jodne pe us pehre ka mutant (`passedOver.push` hata do) loop ko phir ant-heen bana deta tha, kyunki test ki ghadi ruki thi (2026-12-07). Isi tarah ek `outside` handler ka test transaction ke andar chalane wale mutant pe transaction ke lock pe ~60 s rukta tha. Ab kya karte hain: jo test kisi loop ya intezaar ko jaanchta hai, uski apni seema ho: chalti ghadi (taaki code ka budget loop roke), handler me run ki ginti, ya write pe `maxTimeMS`; aur naya pehra `npm run mutation:changed` se jaancho ki uska koi mutant Timeout na de.
- **`toThrow(text)` `undefined` ko bhi maan leta hai:** Vitest me `expect(fn).toThrow('some text')` tab bhi pass hota hai jab `fn` `throw undefined` kare. `backend-mongo` ka `notAmount` (error banane wala arrow) Stryker ke `() => undefined` mutant pe `throw undefined` karta tha, aur `money.test.ts` sirf text jaanchta tha, to wo mutant bacha; static hone se poore suite ki timeout ke peeche chhupa raha (2026-12-07). Ab kya karte hain: error ki jaanch me class bhi (`toThrow(RangeError)`) aur text bhi.

## 7. Frontend aur design tokens

### `frontend-styles` ke sabak (2026-12-01)

- **ESLint ke flat config me rule ki list badalti hai, judti nahi:** ek file pe do blocks `no-restricted-syntax` set karein to baad wala pehle wale ki poori list hata deta hai. Frontend ke code pe ghadi (RT-13) ke selectors chupke se gayab ho jaate. Ab kya karte hain: naya block (`beautinique/design-tokens`) ghadi ke selectors bhi saath rakhta hai, aur test dono ko ek saath jaanchta hai.
- **CSS ke channels space se:** `rgb(var(--x) / 0.12)` tabhi chalta hai jab variable `214 51 108` ho; comma wala roop (`214, 51, 108`) `/ alpha` ke saath galat CSS hai aur browser rang chhod deta hai.
- **Token ka naam utility jaisa ho to class dohri:** Tailwind me rang ki class `<utility>-<token>` hoti hai, to `border-strong` rang ki border `border-border-strong` hai; akela `border-strong` kuch nahi banata, bina error ke.
- **Docs ke ratios aur asli jodiyan:** high contrast dark me docs ke rang (neutral-200, error-300) un jodon pe 7:1 se neeche the jo docs ne nahi gine the (surface-muted, inline error). Ab kya karte hain: har naya token contrast ke test ki jodiyon ke saath aata hai, aur rang test se tay hota hai.
- **Font ka subset license ki metadata hata deta hai:** HarfBuzz ka subsetter default se name table ke zyadatar records chhod deta hai, jisme 13 aur 14 (license) bhi hain. Ab `preserveNameIds` se 0 se 6, 13 aur 14 rakhe jaate hain, aur build ka test unhe asli woff2 se padh ke jaanchta hai.
- **`fontverter` ke types import nahi hote:** uski `index.d.ts` ek global namespace hai, module nahi. Test use `createRequire` aur apne chhote type se leta hai.
- **Naya bhaari test doosre package ka test girata hai:** CI pe Turborepo saare workspaces ke tests ek saath chalata hai. `frontend-styles` ka font build (CI pe 7.7 second CPU) saath chalne se `shared-money` ka property test (2000 random cases) 2.4 se 5.08 second pe gaya aur Vitest ki 5 second ki default timeout pe fail hua, jabki code nahi badla tha (PR #122). Ab kya karte hain: hazaaron cases wale property suites ko `describe(..., { timeout: 30_000 })`, kyunki default timeout sirf atke test ke liye hai; bade input wale test (RT-25) ki timeout nahi badhate, kyunki wahi O(n²) pakadti hai. PR #125 me yahi bade input wala `backend-server-kit` ka decode test (laptop pe 0.3 second) CI pe 5.3 second pe gira, kyunki turbo das workspaces ek saath chalata tha aur har Vitest apne workers; tab se CI ka `npm test` `--concurrency=2` se chalta hai (test `workflows.test.ts` me), aur timeout waisa hi.

### `frontend-test-utils` ke sabak (2026-12-01)

- **Do packages ek doosre ko lein to Turborepo ruk jaata hai:** `frontend-styles` apni playground ke liye `frontend-test-utils` leta hai, aur shell ki classes styles ke tokens hain. Test-utils bhi styles ko dependency me likhta to packages ka chakkar banta, jise Turborepo nahi chalata. Ab kya karte hain: test-utils styles ko nahi likhta; uski playground workspace se styles ki CSS leti hai, aur test-utils ke `turbo.json` me `test:browser` `@beautinique/frontend-styles#build` ke baad chalta hai.
- **axe ko page thehra dikhe:** entrance animation ke beech ya scroll pe aane wale (`whileInView`) hisse opacity 0 ya aadhe fade me hote hain, aur axe un par rang galat ginta ya unhe chhod deta hai. Ab kya karte hain: axe reduced motion ke saath chalta hai, jahan presets sab kuch turant dikhate hain, aur har chalti, khatam hone wali animation ke poore hone ka intezaar.
- **Jaanch pehle khud saabit:** browser ki jaanch ka har niyam ek kharab page pe fail hota dikhna chahiye; warna "pass" ka matlab ye bhi ho sakta hai ki jaanch kuch dekh hi nahi rahi. Reflow ka pehla test isi se sudhra: `scrollWidth` me sirf baayein ki padding aur dabba ginte hain, daayein ki padding nahi.

### `frontend-icons` ke sabak (2026-12-01)

- **Package ke `files` me sirf gine-chune naam:** `28-packages` ka `verify` `files` me sirf `dist`, `README.md`, `CHANGELOG.md`, `LICENSE` aur `tailwind.css` maanta hai (DD-7), to `THIRD_PARTY_NOTICES.md` wahan fail hua. Ab kya karte hain: aisi file tsdown ke `copy` se build pe `dist/` me jaati hai; niyam nahi badalte.
- **ESLint ka nikala hua config severity number me deta hai:** `calculateConfigForFile` me `'error'` ki jagah `2` aata hai, to test dono maanta hai.
- **Bani hui files Prettier se:** script se likhi TSX Prettier ke format me na ho to `format:check` aur "dobara banao to wahi file" wala test aapas me ladte hain. Ab kya karte hain: script khud Prettier ki API se format karti hai, aur test usi output se milata hai.

### `frontend-api-client` ke sabak (2026-12-01)

- **TanStack Query 5.108 me `fetchQuery` aur `prefetchQuery` deprecated:** lint ka `no-deprecated` pakadta hai. Ab kya karte hain: `queryClient.query(options)`, aur prefetch me uski galti `.catch(() => undefined)` se chup.
- **Peer aur devDependency ka range ek hi:** `28-packages` ka verify (CR-35) peer `^5.108.4` ke saath devDependency `5.108.4` nahi maanta. Ab kya karte hain: peer wale package ki devDependency me wahi range.
- **Refresh ko jawab na mile to session ka ant nahi:** pehli soch me refresh fail hote hi session khatam tha; tab network ke ek jhatke pe user sign-out ho jaata. Ab kya karte hain: sirf refresh ka 401 ya 403 session khatam karta hai; baaki me call usi galti se fail hoti hai.
- **Ek saath ke 401 ka race laptop pe chhupa raha:** test me teen calls ke 401 laptop pe refresh ke dauraan hi aaye, CI pe ek 401 refresh poora hone ke baad aaya; tab naya refresh chala aur `onSessionEnd` do baar. Ab kya karte hain: har call bhejte waqt session ka "mark" leti hai, aur purane mark wala 401 pichhle refresh ka nateeja leta hai; aur test 401 ko jaanbujh ke der se bhejta hai, taaki race har machine pe dikhe (purane code pe wo test fail hota hai).
- **Ek rule ki list doosre block me poori badalti hai:** CR-27 ke imports core `no-restricted-imports` me jaate to icons package pe bhi import ka rule lag jaata aur icons ka test toot jaata. Ab kya karte hain: naya pehra alag rule se (typescript-eslint ka `no-restricted-imports`, `no-restricted-globals`), aur jo list badalni hi pade usme pichhle block ke entries (jaise `Date.now`) saath.

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                                                                  |
| ---------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0           | 2026-11-17 | Khaali file bani.                                                                                                                                                                                                                                                                                                                       |
| v1.1.1           | 2026-11-23 | Pehla sabak: nayi branch ka upstream `prerelease` (`--no-track`).                                                                                                                                                                                                                                                                       |
| v1.1.2           | 2026-11-25 | §2: secondary pe Ubuntu Server ke install ke sabak (Rufus, GRUB, network, Enter, partition 3).                                                                                                                                                                                                                                          |
| v1.1.3 se v1.1.6 | 2026-11-25 | §3: Git Bash me ssh passphrase maangta hai; code me theek (`ssh.ts`), `.bash_profile` optional; Windows me child process ke env me PATH ke naam ka sabak. §2: internal keyboard ki atki key, `unbind` tikta nahi, `i8042.nokbd` chalta hai. §3: PowerShell me `npm run <script> -- --flag` ka `--` kho jaata hai, `npm.cmd` chalta hai. |
| v1.1.7 se v1.1.8 | 2026-11-26 | §4: secret scan poori history dekhta hai, nakli value ko bhi; test me token jaisi value run time pe, aur push se pehle `npm run secrets:scan`. §5: server aur tests: router ka `express.json()` har body padhta hai; error body ka `details`; ek item ki list.                                                                          |
| v1.1.9           | 2026-11-27 | §5: `packages:verify` me kai packages ke int tests ek saath HDD pe majority write ko 2 second paar kara dete the; ab tests ek package ek waqt me.                                                                                                                                                                                       |
| v1.1.10          | 2026-11-29 | §6: mutation testing ke pehle run ke sabak (incremental, related mode, sandbox, zod ka khaali message, sort, disable comment, hotspot).                                                                                                                                                                                                 |
| v1.1.11          | 2026-11-30 | §6: bache mutants ke ilaaj ke sabak (lease chhodne ka mutant aur `ignoreUndefined`, command monitoring, kaam bachane wale raaste, `'utf8'`, destructure ke default, secret ka wipe, static mutant aur 10 second, do runs ek saath).                                                                                                     |
| v1.1.12 se v1.1.21 | 2026-12-01 | §7: `frontend-styles` ke sabak (ESLint ke blocks ki list, CSS ke channels, dohri class, high contrast ki jodiyan, font ki license metadata, `fontverter` ke types, CI pe bhaari test se doosre package ki timeout). `frontend-test-utils` ke sabak (packages ka chakkar, axe aur animation, jaanch ka saboot). §4: test containers ke ports outgoing connections ki range se bahar. `frontend-icons` ke sabak (`files` ka niyam aur `dist` me notices, ESLint ki severity number me, bani files Prettier se). `frontend-api-client` ke sabak (TanStack ka `query()`, peer aur devDependency ka ek range, refresh ki galti session ka ant nahi, alag rule se naya pehra, 401 ka race); CI ka `npm test` `--concurrency=2` se. §5: Node ka `--env-file` script ke baad bhi (D-479).; §2: ek tunnel record sab compose projects ka tha; ab har project ka apna, aur status, up aur down port pe sunne wala ssh bhi dekhte hain |
| v1.1.22 | 2026-12-05 | §6: CI ke pehle poore mutation run ke sabak (Vitest ka job summary har test run pe, Stryker ke backup ki test files, laptop ke timeouts ne bache mutants chhupaye). |
| v1.1.23 se v1.1.27 | 2026-12-07 | §1: hotfix `release` me, back-merge baaki, to hafte ka mutation run purane `prerelease` pe; ab `plan` job ka back-merge pehra. §6: timeouts ka 60 second ka rerun ab CLI se, block ke range ka trap; Claude app ke andar se run me report ki test files ke naam; ek mutant ka chhoda lock agle mutants ko atkata hai; `toThrow(text)` `undefined` ko bhi maan leta hai; loop ko rokne wala pehra khud mutant ka nishana. |
