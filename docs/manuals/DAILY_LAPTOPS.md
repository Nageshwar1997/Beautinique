# MANUAL: Roz ka kaam, dono laptop on aur off (owner)

> **Status:** v1.0.13 (2026-12-25). Roz subah dono laptop on karne aur raat ko band karne ke kadam, aur har kadam andar kya karta hai. Niyam aur kaaran [OPERATIONS.md](../OPERATIONS.md) §1 niyam 11 se 16 me; yahan sirf kram.

## Kaun sa laptop kya karta hai

| Laptop                                     | Kya chalta hai                                                                                    | Kaise judte hain                                                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Primary** (Windows 11)                   | Code, VS Code, Node, tests, git. Docker Desktop band rehta hai (sign-in pe apne aap nahi khulta). | Primary secondary ke Docker se SSH ke upar judta hai (Docker context `bq-infra`).                                                                                     |
| **Secondary** (Ubuntu Server, bina screen) | Containers: MongoDB (replica set) aur Valkey. Lid band, charger pe chalti hai.                    | Ek SSH tunnel containers ke ports primary ke `127.0.0.1` pe laata hai (MongoDB 27017, Valkey 6379), isliye code, tests aur `.env.development` bina badle chalte hain. |

Dono laptop **ek hi router** pe hone chahiye (2026-12-23 se; pehle phone ka hotspot tha): **secondary LAN cable se**, **primary router ke Wi-Fi se** (5 GHz wala naam chalega). Secondary `bq-infra.local` naam se milta hai, to IP badle to farak nahi. Router band ho ya cable nikle to dono ek dusre ko nahi milenge: neeche "Secondary ka network: cable, Wi-Fi aur hotspot".

## Subah: dono on karna

1. **Router on ho aur secondary me LAN cable lagi ho**, ye dekho.
2. **Secondary on karo** (power button). GRUB ka menu chhupa rehta hai (`GRUB_TIMEOUT=0`): kuch mat dabao, laptop seedha **Ubuntu** boot karta hai. Us laptop ke keyboard ki ek key atki hai, isliye menu kabhi khud ruk sakta hai: tab external keyboard se Ubuntu wali line pe `Enter`. Windows 10 chunne ka raasta abhi tay nahi ([OPERATIONS.md](../OPERATIONS.md) §1 niyam 15). Login nahi karna: ye server hai, primary se hi chalta hai. Boot me lagbhag 3 minute lagte hain: HDD dheemi hai, aur save kiya hua Wi-Fi na mile to Ubuntu uske liye 2 minute tak rukta hai. Tab tak `ssh` pe `System is booting up` aa sakta hai: ye normal hai, ruko. Boot hone ke baad lid band rakh sakte ho (neeche "Secondary ka screen aur lid").
   - **Andar kya hota hai:** Ubuntu uthta hai, SSH, Docker Engine aur `bq-infra.local` naam wali service apne aap chalu. Containers apne aap **nahi** uthte; wo kadam 6 me.
3. **Primary on karo**, Windows me sign-in karo, aur Wi-Fi usi router se juda ho. Docker Desktop **mat kholo**.
   - **Andar kya hota hai:** ssh-agent apne aap chalta hai aur key yaad rakhta hai (passphrase dobara nahi). Docker ka current context `bq-infra` hi rehta hai.
4. **Repo ke root me terminal kholo** (VS Code ka terminal chalega).
5. **Jaancho ki sab sahi hai:**

   ```powershell
   npm run infra:status
   ```

   Ye sirf dekhta hai, kuch badalta nahi. Ye dikhna chahiye:

   ```text
   Containers run on: the secondary laptop (Docker context bq-infra)
   Docker: answering
   Containers: none
   SSH tunnel: not open
   ```

   - Pehli line me **secondary** hi ho. "this laptop" dikhe to Docker Desktop khula tha: neeche "Dikkat aaye to" dekho.
   - `Docker: not answering` ho to secondary abhi boot ho rahi hai: 2 se 3 minute ruko, dobara chalao.

6. **Containers uthao:**

   ```powershell
   npm run infra:up -- backend
   ```

   - **Andar kya hota hai:** (a) jaanchta hai ki secondary ka Docker jawab de raha hai, aur primary ke `27017` aur `6379` ports khaali hain; (b) secondary pe MongoDB (rs0) aur Valkey uthata aur healthy hone tak rukta hai; (c) SSH tunnel kholta hai. Aakhir me `SSH tunnel open for 127.0.0.1 ports ...` dikhna chahiye.
7. **Kaam shuru:** ab `npm run dev`, tests ya jo bhi; sab `127.0.0.1` pe MongoDB aur Valkey dekhte hain, jo asal me secondary pe hain.

## Din me

- Beech ka chhota break: kuch mat karo, containers aur tunnel chalte rahte hain.
- Containers kisi bhi waqt `npm run infra:status` se dekho.
- Primary restart karni ho, router band hoke wapas aaya, ya secondary ki cable nikali ya lagayi: tunnel toot sakta hai. `npm run infra:down` phir `npm run infra:up -- backend`.

## Secondary ka network: cable, Wi-Fi aur hotspot

| Secondary kis pe     | Kab                    | Kya karna hai                                                                                                   |
| -------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| **LAN cable** (roz)  | Hamesha, jab router ho | Bas cable lagao. Setting save hai, IP router khud deta hai. Ping 1 se 2 ms (hotspot pe aksar 25 se 200 ms tha). |
| **Router ka Wi-Fi**  | Cable na lag sake      | Pehle ek baar router ka **2.4 GHz** wala naam jodna padega (neeche). Abhi juda nahi hai.                        |
| **Phone ka hotspot** | Router hi na ho        | Hotspot on karo aur **primary ko bhi usi pe** lao. Secondary me hotspot save hai, wo khud judta hai.            |

- **5 GHz kabhi nahi:** secondary ka Wi-Fi card (Realtek RTL8723BE) hardware se hi sirf 2.4 GHz ka hai. Router ka 5 GHz naam use dikhta hi nahi. Primary 5 GHz pe reh sakta hai, dono naam ek hi router ke hain.
- **Cable aur Wi-Fi dono jude hon** to secondary cable ko pehle chunta hai. Cable nikle to Wi-Fi pe chalta hai, agar koi save kiya hua naam mile.
- **Badalne ke baad:** IP badal jaata hai, isliye tunnel toote to `infra:down` phir `infra:up -- backend`. Naam `bq-infra-2.local` ho jaye to neeche "Secondary ka naam na mile" (pehli baar cable lagne pe 2026-12-23 ko hua).

**Router ka 2.4 GHz Wi-Fi jodna (ek hi baar; abhi kiya nahi):** secondary cable ya hotspot se judi ho, tab primary ke PowerShell me:

```powershell
ssh -t bq-infra "sudo nano /etc/netplan/00-installer-config.yaml"
```

`access-points:` ke neeche hotspot ki entry jaisi ek aur entry jodo: router ka 2.4 GHz naam aur password, utne hi spaces (Tab nahi), hotspot wali rehne do. `Ctrl+O`, Enter, `Ctrl+X`. Phir:

```powershell
ssh -t bq-infra "sudo netplan generate && sudo netplan apply"
```

`generate` me error aaye to `apply` nahi chalta: file dobara kholo aur spaces dekho. Wi-Fi ka naam aur password sirf us file me, repo ya chat me nahi.

## Secondary ka screen aur lid

- **Screen on rakhna zaroori nahi.** `infra:up` chalne ke baad **lid band kar do**: laptop chalta rahta hai (lid band hone pe bhi chalne ki setting, [OPERATIONS.md](../OPERATIONS.md) §1 niyam 15). Charger laga rahe, battery ke bharose nahi.
- **Lock ya sleep ki zaroorat nahi, aur ho bhi nahi sakta:** Ubuntu Server me desktop nahi, to lock screen nahi; sleep, suspend aur hibernate band hain. Sleep ho jaye to containers aur tunnel band ho jaate.
- **Power button mat dabana:** default me wo laptop ko shutdown kar deta hai. Band karna ho to neeche "Raat" ke kadam.
- **Hawa:** band lid ke saath bhi laptop khuli jagah rakho, bag ya kapde me nahi; band lid me wo garam hota hai.
- **Pehli baar test:** `infra:up` ke baad lid band karo, 1 se 2 minute ruko, phir primary pe `npm run infra:status`: `Docker: answering` aana chahiye. `not answering` aaye to ye setting kaam nahi kar rahi (Claude ko batao). Ye test abhi hua nahi.

## Raat: dono band karna

Kram yahi rakho: **pehle containers, phir secondary, aakhir me primary.**

1. **Kaam band karo:** chalte dev servers aur tests rok do (terminal me `Ctrl+C`).
2. **Containers band karo (secondary ko band karne se pehle, hamesha):**

   ```powershell
   npm run infra:down
   ```

   - **Andar kya hota hai:** (a) MongoDB ka snapshot primary pe `%USERPROFILE%\bq-dev-data\` me (aakhri 3 rakhta hai); (b) containers hat jaate hain, par data volume (`beautinique_mongo-data`) secondary pe bacha rehta hai; (c) SSH tunnel band.
   - Ye dikhna chahiye: `Saved the MongoDB snapshot ... to this laptop.` aur `SSH tunnel closed.` Snapshot ki warning aaye to batao; containers phir bhi band ho jaate hain.

3. **Jaancho (optional):** `npm run infra:status` me `Containers: none` aur `SSH tunnel: not open`.
4. **Secondary band karo:**

   ```powershell
   ssh -t bq-infra "sudo shutdown -h now"
   ```

   Secondary ke `bq` user ka password poochega (password manager se). Uske baad connection toot jaata hai: ye normal hai. Power light band hone tak (lagbhag 30 second) ruko, tabhi charger ya lid ko haath lagao. Power button dabaa ke band mat karo.
5. **Primary band karo:** Start, Power, Shut down. Router chalu reh sakta hai, cable lagi rehne do.

> Ye `shutdown` command Claude ne abhi chalakar nahi dekhi (secondary band thi). Pehli baar chalao to dekhna ki password maangti hai aur laptop band hota hai; kuch alag dikhe to batao.

## Secondary restart karna (primary se)

1. Containers chal rahe hon to pehle `npm run infra:down` (snapshot aur tunnel band).
2. Primary ke PowerShell me:

   ```powershell
   ssh -t bq-infra sudo reboot
   ```

   `-t` zaroori hai, kyunki `sudo` secondary ke `bq` user ka password poochta hai (password manager se). Connection tootna normal hai.

3. Secondary seedha Ubuntu me uthti hai (GRUB menu chhupa, `GRUB_TIMEOUT=0`). Lagbhag 3 minute ruko (cable pe restart abhi dekha nahi), phir:

   ```powershell
   ssh bq-infra uptime
   ```

   ```powershell
   npm run infra:status
   ```

4. Kaam karna ho to `npm run infra:up -- backend`.

`ssh` pe `Could not resolve hostname bq-infra.local` aaye to neeche "Secondary ka naam na mile".

## Secondary ka naam na mile (IP dhoondhna)

**IP badal sakta hai:** router cable aur Wi-Fi ko alag IP deta hai (cable pe dekha: `192.168.1.8`) aur baad me naya bhi de sakta hai; phone ka hotspot har baar naya subnet chunta hai (jaise `10.15.149.x`). Isliye repo me IP nahi, naam `bq-infra.local` hai. Naam na mile to is kram se:

1. **2 se 3 minute ruko** (secondary boot ho rahi ho sakti hai, ya naam der se milta hai), phir dobara `ping -4 bq-infra.local`.
2. **Dono ek hi network pe hain?** Secondary ki cable dono taraf kas ke lagi ho. Primary ke PowerShell me `ipconfig`: Wi-Fi ka `IPv4 Address` (jaise `192.168.1.7`). Secondary ka IP isi ke pehle teen hisson (`192.168.1.`) se shuru hona chahiye. Primary ka `10.` se shuru ho to wo abhi phone ke hotspot pe hai: use router ke Wi-Fi pe lao.
3. **Naam badla to nahi?** `ping -4 bq-infra-2.local` (aur `bq-infra-3.local`). Jawab aaye to usme secondary ka IP dikhta hai: kadam 5 pe jao.
4. **Naam se na mile to IP:** (a) router ke admin page (ya hotspot ho to phone) ki "connected devices" list me `bq-infra`, ya (b) secondary pe USB keyboard lagao, uski apni screen pe `bq` se login karo aur wahan `ip -br a` chalao (ye Linux ki command hai, **primary ke PowerShell me nahi** chalti). `en...` (cable) ya `wl...` (Wi-Fi) wali line me `UP` aur IP (jaise `192.168.1.8/24`) dikhe to `/24` se pehle ka hissa IP hai. `en...` `DOWN` ho to cable nahi lagi ya router band hai; `UP` ho par IP na ho to `/etc/netplan/60-cable.yaml` dekho ([OPERATIONS.md](../OPERATIONS.md) §1 niyam 15).
5. **IP mil gaya:** primary ke PowerShell me pehle `ping <IP>` (jawab aana chahiye), phir:

   ```powershell
   ssh -t -o HostKeyAlias=bq-infra bq@<IP> "sudo systemctl restart avahi-daemon"
   ```

   `bq` user ka password; aakhir me `Connection to <IP> closed.` normal hai. `HostKeyAlias=bq-infra` se ssh wahi pehchani hui key maanta hai, to naye IP pe "host key" ka sawal nahi aata.
6. **Jaanch:** `ping -4 bq-infra.local` me jawab, aur `npm run infra:status` me `Docker: answering`. Tunnel pehle khula tha to `npm run infra:down` phir `npm run infra:up -- backend`.

`ping <IP>` pe bhi jawab na aaye (`timed out`) to secondary band hai, so rahi hai, ya kisi aur network pe: lid kholo, power button ek baar dabao, 2 se 3 minute ruko, phir kadam 2 se.

## Kaun sa command kya karta hai

| Command                                                                         | Kab                                               | Kya karta hai                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run infra:status`                                                          | Kabhi bhi, aur `infra:up` se pehle                | Sirf dikhata hai: containers kis laptop pe, Docker jawab de raha hai ya nahi, kaunse containers, tunnel khula hai ya nahi.                                                                 |
| `npm run infra:up -- backend`                                                   | Subah, kaam se pehle                              | Secondary pe MongoDB aur Valkey uthata hai, aur SSH tunnel kholta hai.                                                                                                                     |
| `npm run infra:up -- backend mail`                                              | Jab app ke emails (jaise sign-in code) dekhne hon | Upar wala sab, aur local email inbox Mailpit bhi; emails `http://127.0.0.1:8025` pe dikhte hain (koi asli email bahar nahi jaata). Tunnel pehle se khula ho to pehle `npm run infra:down`. |
| `npm run infra:down`                                                            | Raat, secondary band karne se pehle               | Snapshot primary pe, containers band, tunnel band.                                                                                                                                         |
| `npm run infra:use -- secondary`                                                | Docker Desktop khulne ke baad                     | Docker ka context secondary pe karta hai. Containers ya tunnel chalu ho to rukta hai aur batata hai kya karna hai.                                                                         |
| `npm run infra:use -- primary`                                                  | Sirf emergency                                    | Docker ka context primary ke Docker Desktop pe karta hai.                                                                                                                                  |
| `ssh -t bq-infra "sudo shutdown -h now"`                                        | Raat, `infra:down` ke baad                        | Secondary ko saaf tareeke se band karta hai.                                                                                                                                               |
| `ssh -t bq-infra sudo reboot`                                                   | Secondary restart, `infra:down` ke baad           | Secondary ko restart karta hai; lagbhag 3 minute me wapas (upar "Secondary restart karna").                                                                                                |
| `ssh -t -o HostKeyAlias=bq-infra bq@<IP> "sudo systemctl restart avahi-daemon"` | `bq-infra.local` na mile, IP pata ho              | Secondary ki naam wali service restart, naam wapas `bq-infra.local` (upar "Secondary ka naam na mile").                                                                                    |
| `npm run dev-data:copy`                                                         | Kabhi-kabhi, neeche                               | Secondary ka development MongoDB primary ke local MongoDB me copy karta hai (ulta kabhi nahi).                                                                                             |
| `npm run dev-data:restore`                                                      | Kabhi-kabhi, neeche                               | Aakhri snapshot primary ke local MongoDB me wapas.                                                                                                                                         |

## Dikkat aaye to

| Kya dikha                                                                                                           | Matlab                                                                                                                                                                                                                                                         | Kya karo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Docker is not running ... check that it is on and that ssh bq-infra works`                                         | Secondary band hai, abhi boot ho rahi hai, ya alag network pe hai                                                                                                                                                                                              | 2 se 3 minute ruko. Dono ek hi router pe hain aur secondary ki cable lagi hai, ye dekho. Phir `ssh bq-infra hostname`: `bq-infra` aana chahiye.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `infra:status` ki pehli line me `this laptop (Docker context desktop-linux)`                                        | Docker Desktop khula, to context apne aap primary pe aa gaya                                                                                                                                                                                                   | Docker Desktop ke containers chal rahe hon to `npm run infra:down`, Docker Desktop band (tray icon se Quit), phir `npm run infra:use -- secondary`. `infra:use` rukne ka karan batata hai, wahi karo.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `Port 27017 on 127.0.0.1 is already taken ...`                                                                      | Primary ke local Docker ke containers ya purana tunnel ports le kar baithe hain                                                                                                                                                                                | Message ka karan padho. Local containers hon to upar wali tarah; `An SSH tunnel is still open` likha ho to `npm run infra:down`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `The SSH tunnel (bq-infra-tunnel) did not open its ports ...`                                                       | Tunnel nahi khula: secondary band, ya ssh key agent me nahi                                                                                                                                                                                                    | Secondary on hai ye dekho. Key: `ssh-add $env:USERPROFILE\.ssh\id_ed25519` (passphrase ek baar), phir `infra:down` aur `infra:up -- backend`.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `SSH tunnel: remembered but not answering`                                                                          | Tunnel ki yaad bachi hai par wo mar chuka (restart, network badla)                                                                                                                                                                                             | `npm run infra:down`: purani yaad saaf karta hai. Snapshot ki warning aa sakti hai agar containers chal hi nahi rahe the. Phir `infra:up -- backend`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `SSH tunnel: ssh process ... listens on 127.0.0.1 ports ... with no record`                                         | Tunnel chal raha hai par uski yaad nahi (jaise 2026-12-01 ke bug se pehle khula tunnel)                                                                                                                                                                        | Secondary ke context pe `npm run infra:down`: wo use band karta hai (`Closed an SSH tunnel that had no record ...`). Phir `infra:up -- backend`.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Secondary `infra:down` ke bina band ho gayi (bijli gayi, ya bhool gaye)                                             | Snapshot nahi bana; containers apne aap nahi uthte                                                                                                                                                                                                             | Secondary on karo, `infra:down` (tunnel saaf), phir `infra:up -- backend`. Data volume `down` nahi hatata. Snapshot chahiye tha to agle `infra:down` pe banega.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `infra:use` ya `infra:down` ne kaha "run npm run infra:down first" ya "infra:use -- secondary, then infra:down"     | Containers ya tunnel abhi chalu hai                                                                                                                                                                                                                            | Jo message kahe, usi kram se.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Git for Windows ka dialog "Enter passphrase for key ..."                                                            | Haath se type kiye `ssh` ya `docker` ne Git ka apna `ssh` chalaya, jo Windows ke ssh-agent ko nahi dekhta. `npm run` commands me ye nahi hota: wo khud Windows ka ssh chalate hain                                                                             | Dialog me **Cancel** (passphrase yahan mat daalo). PowerShell me chalao, ya Git Bash me `export PATH="/c/Windows/System32/OpenSSH:$PATH"`. Hamesha ke liye wahi line `C:\Users\<aap>\.bash_profile` me ([OPERATIONS.md](../OPERATIONS.md) §1 niyam 16 (3)); file na ho (naya laptop) to banao. `npm run` command me ye dialog aaye to ye bug hai: Claude ko batao.                                                                                                                                                                                                                                         |
| Lid band karne ke baad `Docker: not answering` ya tunnel toota                                                      | Secondary lid band hone pe so gayi, ya network gaya                                                                                                                                                                                                            | Lid kholo aur power button ek baar dabao (so rahi ho to jaag jaati hai, band ho to boot hoti hai), 1 se 2 minute ruko, phir `infra:down` aur `infra:up -- backend`. Dobara ho to Claude ko batao, taaki lid ki setting dekhi jaaye.                                                                                                                                                                                                                                                                                                                                                                        |
| Secondary Windows 10 me boot ho gayi                                                                                | GRUB menu me Windows chuna gaya                                                                                                                                                                                                                                | Windows me Start, Power, Shut down; wapas on karke menu me Ubuntu (ya kuch mat dabao).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `Could not resolve hostname bq-infra.local`, ya secondary on hote hue bhi `infra:status` me `Docker: not answering` | Secondary abhi uth rahi hai, ya usne apna naam badal liya: network toot ke judne ya cable lagne pe uski naam wali service (avahi) "ye naam kisi aur ka hai" samajh ke `bq-infra-2.local` jaisa naam le leti hai (2026-12-01, 2026-12-08 aur 2026-12-23 ko hua) | 1 se 2 minute ruko. Phir primary ke PowerShell me `ping -4 bq-infra-2.local`: jawab aaye to naam badla hai, aur jawab me secondary ka IP (jaise `192.168.1.8`) dikhta hai. Primary ke PowerShell me hi `ssh -t -o HostKeyAlias=bq-infra bq@<IP> "sudo systemctl restart avahi-daemon"` (secondary ke `bq` user ka password; aakhir me `Connection to <IP> closed.` normal hai). Naam wapas `bq-infra.local`, aur `npm run infra:status` me `Docker: answering`. `bq-infra-2.local` bhi na mile, ya purane IP pe `Connection timed out` aaye (network badla), to upar "Secondary ka naam na mile" ke kadam. |

## Kabhi-kabhi: secondary ka development data primary me lana

Roz ka kaam nahi. Tab karo jab secondary ke MongoDB me jo development data hai wo primary ke local MongoDB me chahiye. Data sirf secondary se primary ki taraf jaata hai, ulta kabhi nahi. Sab kuch **primary ke Docker Desktop** pe hota hai, to pehle secondary ke containers band:

1. `npm run infra:down` (snapshot bhi banta hai; secondary pe `infra:up` chalu ho to copy nahi chalti).
2. Docker Desktop haath se kholo.
3. `npm run infra:use -- primary`
4. `npm run infra:up -- backend` (local MongoDB uthta hai)
5. `npm run dev-data:copy`: copy se pehle primary ke local MongoDB ka backup `%USERPROFILE%\bq-dev-data\before-copy.archive.gz` me; copy beech me toote to wahi wapas aa jaata hai. Copy aapne roki (Ctrl+C, terminal band) ya bijli gayi to backup `before-copy.kept.archive.gz` me bacha rehta hai, aur agli copy ruk ke batati hai: `npm run dev-data:restore -- --before-copy` se apna data wapas laayein, phir copy dobara. Secondary ka MongoDB khud uthata aur copy ke baad band karta hai.
6. `npm run infra:down`, Docker Desktop band (tray icon se Quit), `npm run infra:use -- secondary`.

Snapshot se wapas lana ho (jaise secondary ka data ud gaya): kadam 2 se 4 wahi, phir `npm run dev-data:restore`, phir kadam 6.

## Dhyan rakho

- **`docker volume prune` kabhi nahi:** containers band hon to ye `beautinique_mongo-data` (development ka data) bhi hata deta hai.
- **Secondary pe koi live key ya credential nahi**, aur uski disk encrypt nahi; wahan sirf nakli development data hai. Live data ka kaam sirf primary pe.
- **Secondary ka Windows 10 aur purana data** (partition 1, 2, 4) ko haath nahi lagana (D-463).
- **Primary pe Docker Desktop sirf emergency me.** Emergency (secondary band ya kharab): Docker Desktop kholo, `npm run infra:use -- primary`, `npm run infra:up -- backend`, kaam, `npm run infra:down`, Docker Desktop Quit, `npm run infra:use -- secondary`. Primary 8 GB pe containers ke saath dheeli ho jaati hai.
- **Secondary ke laptop keyboard ki ek key atki hai**, isliye Ubuntu me internal keyboard band hai (`i8042.nokbd`, [OPERATIONS.md](../OPERATIONS.md) §1 niyam 15). Secondary ke console pe sirf external USB keyboard chalta hai; wo na ho to console pe login nahi hoga, par `ssh` primary se chalta rahega.
- Secondary dobara install karna pade to pehle [LESSONS.md](../LESSONS.md) §2 padho: sirf partition 3, baaki partition aur Windows ko haath nahi. Secondary ki settings (ssh, firewall, lid, GRUB) [OPERATIONS.md](../OPERATIONS.md) §1 niyam 15 me, aur primary ki (tools, ssh, Docker context) niyam 16 me.
- **Terminal:** `npm run` commands kisi bhi terminal me chalte hain (PowerShell, Git Bash): wo khud Windows ka `ssh` pehle rakhte hain. Haath se type kiye `ssh bq-infra` aur `ssh -t bq-infra "sudo shutdown -h now"` ke liye Git Bash me Windows ka ssh pehle hona chahiye: iske liye `C:\Users\<aap>\.bash_profile` me PATH ki ek line hai (2026-11-25; PowerShell me zaroorat nahi). Ye file na ho aur Git Bash me haath se ssh chalao to Git ka ssh passphrase ka dialog kholta hai (Dikkat ki table).
- Password aur passphrase sirf password manager me; chat, repo ya docs me kabhi nahi.

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0 se v1.0.7 | 2026-11-25 | Nayi file: roz subah dono laptop on aur raat ko off karne ke kadam, commands, dikkat ki list (D-462). Secondary ka screen aur lid band karne ka hissa. Git Bash me ssh ka dialog: terminal ka note aur dikkat ki row; ab `npm run` commands khud Windows ka ssh chunte hain, to note aur row sirf haath se type kiye ssh aur docker ke liye. GRUB menu ki asli halat (hidden), internal keyboard ka note aur naam na milne ki row. |
| v1.0.8           | 2026-12-01 | Dikkat ki table me bina yaad wala tunnel (`with no record`) aur uska ilaaj.                                                                                                                                                                                                                                                                                                                                                        |
| v1.0.9           | 2026-12-02 | Emails dekhne ke liye `infra:up -- backend mail` (Mailpit, D-482).                                                                                                                                                                                                                                                                                                                                                                 |
| v1.0.10          | 2026-12-08 | Dikkat ki table: secondary ka naam `bq-infra-2.local` ho jaaye to primary se avahi restart ki command.                                                                                                                                                                                                                                                                                                                             |
| v1.0.11          | 2026-12-20 | Primary se secondary restart (`sudo reboot`) ke kadam; naam na mile to IP dhoondhne ka kram (hotspot ka subnet har baar badalta hai, `ipconfig`, hotspot ke devices, secondary ki screen pe `ip -br a`, avahi restart); commands ki table me dono command.                                                                                                                                                                         |
| v1.0.12          | 2026-12-23 | Network ab phone ka hotspot nahi, router (owner): secondary LAN cable se, primary Wi-Fi se. Naya hissa "Secondary ka network: cable, Wi-Fi aur hotspot" (sirf 2.4 GHz ka card, 2.4 GHz naam jodna, badalne ke baad kya karna); subah, raat, naam na milne aur dikkat ke kadam usi hisaab se; boot ka samay lagbhag 3 minute.                                                                                                       |
| v1.0.13 | 2026-12-25 | `dev-data:copy` beech me roki to apna data kahan hai. |
