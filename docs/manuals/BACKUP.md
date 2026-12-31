# MANUAL: Backup aur restore (owner)

> **Status:** v1.0.3 (2026-12-31). Live ke databases ka backup laptop pe lena, uska record likhna, aur use laptop pe wapas khol ke jaanchna. Niyam [OPERATIONS.md](../OPERATIONS.md) §6 me, faisla D-543.

## Ye kaam kya hai

| Command                                                           | Kya karta hai                                                                                               | Kab                                        |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `npm run backup:key`                                              | Do chaabiyan banata hai: ek taala lagati hai (laptop pe), doosri kholti hai (sirf password manager)         | Ek baar                                    |
| `npm.cmd run backup -- --from PRODUCTION-ENVs/backup/.env.backup` | Live ke saare databases padhta hai aur taala laga ke `backups/` me rakhta hai; aakhri 3 rehte hain          | Hafte me ek baar, aur har release se pehle |
| `npm run backup:restore`                                          | Aakhri backup laptop ke containers me kholta hai, milaata hai, gateway chala ke dekhta hai, phir mitata hai | Pehle backup ke baad, phir har 3 mahine    |

Backup live se sirf padhta hai: wahan kuch likhta, badalta ya mitata nahi.

PowerShell me jis command me `--` hai wo `npm.cmd` se likhi hai: `npm` ka PowerShell wala roop `--` kha jaata hai, aur command "Unknown cli flag" bolke rukta hai ([LESSONS.md](../LESSONS.md) §3).

**Private key (kholne wali chaabi) ke niyam:** sirf password manager me, aur ek copy laptop se alag (misaal kaagaz pe, ghar me safe jagah). Laptop ki kisi file, chat ya email me kabhi nahi. Ye kho gayi to koi backup nahi khulega.

## Ek baar ka setup

Pehle repo ke folder me ek baar `npm run build` (naye pull ke baad bhi): teeno commands repo ki packages ka bana hua code padhte hain.

### 1. Chaabi

VS Code ya PowerShell ki window me (Claude app ke Terminal me nahi, private key screen pe dikhti hai), repo ke folder se:

```powershell
npm run backup:key
```

1. `b1:` se shuru hone wali private key dikhti hai. Use password manager me save karein (naam: "Beautinique backup key") aur ek copy laptop se alag rakhein.
2. Command use wapas maangta hai: password manager se copy karke paste karein (dikhta nahi) aur Enter. Isse pakka hota hai ki sahi save hui. "That is not the key" aaye to kuch nahi bana: command dobara chalayein. Har baar nayi jodi banti hai, isliye password manager me purani key ki jagah nayi rakhein.
3. Screen saaf hoti hai aur `BACKUP_PUBLIC_KEY=...` wali line dikhti hai. Ye secret nahi; kadam 3 ki file me jaati hai.

### 2. Atlas ke saat users

[Atlas](https://cloud.mongodb.com) me har project me, saat baar: Database & Network Access → Database Users → **Add New Database User**.

| User               | Role (Specific Privileges) | Database       |
| ------------------ | -------------------------- | -------------- |
| `audit-backup`     | `read`                     | `bq_audit`     |
| `catalog-backup`   | `read`                     | `bq_catalog`   |
| `identity-backup`  | `read`                     | `bq_identity`  |
| `logistics-backup` | `read`                     | `bq_logistics` |
| `media-backup`     | `read`                     | `bq_media`     |
| `notify-backup`    | `read`                     | `bq_notify`    |
| `logs-backup`      | `read`                     | `bq_logs`      |

- Password: "Autogenerate Secure Password", phir Copy. Save ke baad ye dobara nahi dikhta: pehle kadam 3 ki file me daalein.
- User Description: `Backup command from the laptop only: read-only on <database>`.
- Pehle role chunein, phir Database likhein: role chunne pe Database ka box khaali ho jaata hai.
- Collection ka box khaali; "Built-in Role" me kuch nahi.
- "Restrict Access to Specific Clusters" me sirf usi project ka cluster.

### 3. File `PRODUCTION-ENVs/backup/.env.backup`

Folder aur file khud banayein (ye git me nahi jaati, aur Claude ise nahi kholta). Address cluster ke **Connect** → Drivers se; usme user aur password us cluster ke backup user ke:

```
BACKUP_PUBLIC_KEY=
BACKUP_AUDIT_MONGO_URI=
BACKUP_CATALOG_MONGO_URI=
BACKUP_IDENTITY_MONGO_URI=
BACKUP_LOGISTICS_MONGO_URI=
BACKUP_MEDIA_MONGO_URI=
BACKUP_NOTIFY_MONGO_URI=
BACKUP_LOGS_MONGO_URI=
```

Har address `mongodb+srv://` se shuru hota hai. Nayi service live ho to uska user aur line bhi; line na ho to command uska naam batake ruk jaata hai.

## Har backup

1. **IP:** Atlas ke har project me (saat, `Catalog` bhi) Database & Network Access → IP Access List → **Add IP Address** → "Add Current IP Address", "This entry is temporary and will be deleted in" **6 hours** → Confirm. Status "Active" hone tak ruken.
2. **Terminal:** ek naya PowerShell terminal, repo ke folder me. Pehli line us terminal ko isi laptop ka Docker deti hai (secondary ke containers waise hi chalte rehte hain):

   ```powershell
   $env:DOCKER_CONTEXT = "desktop-linux"
   ```

   ```powershell
   npm.cmd run backup -- --from PRODUCTION-ENVs/backup/.env.backup
   ```

   VS Code ke Git Bash terminal me yahi do lines: `export DOCKER_CONTEXT=desktop-linux`, phir `npm run backup -- --from PRODUCTION-ENVs/backup/.env.backup`.

3. Command har cluster ka size aur documents ki ginti batata hai. Catalog ka code live hone se pehle uska database khaali hota hai: tab `catalog: 0 collections, 0 documents` theek hai. 7 din ke andar doosra backup ho to pehle poochhta hai (Atlas 7 din me 10 GB deta hai).
4. **Record:** aakhir me din aur note dikhta hai. Master app → Ops → "Last backup": "Day of the backup" me wahi din, "Note" me poora note paste (`7 clusters` jaisi shuruaat se 64 akshar ke hash ke ant tak, "Note:" ke bina), phir "Save the backup day". Yahi note password manager me bhi rakhein (private key ke saath): Ops page sirf sabse naye backup ka note dikhata hai.

## Restore ki jaanch

1. Docker Desktop kholein aur uske "running" hone tak ruken. Upar wale hi terminal me (`DOCKER_CONTEXT` wali line ke saath).
2. ```powershell
   npm run backup:restore
   ```
3. Manifest ka hash dikhta hai: usi backup ke note ke hash jaisa hona chahiye. Sabse naye backup ka note Ops page pe hai, purane ka password manager me. Usi backup ke note se alag ho to yahin rukein aur Claude ko batayein.
4. Private key password manager se paste karein (dikhti nahi), Enter.
5. Pehli baar gateway ki image banne me kai minute lagte hain. Phir har service ki ginti aur content ka milaan, audit chain, aur gateway ka smoke. Aakhir me "The backup ... is whole".
6. Containers aur unka khula data apne aap mit jaate hain ("They are gone."). Beech me rokna ho to ek baar Ctrl+C, phir isi sandesh tak ruken. Uski jagah "The restored data may still be on this laptop" aaye to wahi command chalayein jo sandesh me hai. Window ya terminal beech me band ho jaaye to command containers ko peeche se hatwata hai, par nateeja dikhane wala koi nahi hota: isliye ek naye terminal me, "Har backup" ke kadam 2 ki `DOCKER_CONTEXT` wali line ke baad, zaroor ek baar chalayein: `npm.cmd run backup:restore -- --clean`.
7. Docker Desktop Quit, aur ye terminal band karein. Docker Desktop khulne se roz ka Docker is laptop pe aa jaata hai, isliye ek naye terminal me `npm run infra:use -- secondary`, phir `npm run infra:status`.

- Purana backup: `npm run backup:restore -- 2026-12-23T10-20-30Z` (folder ka naam).
- Data dekhna ho: `npm.cmd run backup:restore -- --keep`; MongoDB `127.0.0.1:27117` pe. Kaam ke baad zaroor: `npm.cmd run backup:restore -- --clean`.

## Sandesh aur kya karein

| Sandesh                                         | Matlab aur kaam                                                                                       |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Docker is set to another machine`              | Terminal secondary ke Docker pe hai: `$env:DOCKER_CONTEXT = "desktop-linux"`, phir dobara             |
| `<service>: no answer`                          | Us project ki IP list me laptop ka IP nahi (ya abhi "Pending"), ya cluster paused hai                 |
| `<service>: refused`                            | Password galat, ya user ke paas us database ka `read` nahi                                            |
| `<service>: this user can write`                | App ya release user ka address pada hai; `<service>-backup` ka daalein                                |
| `This private key does not open the backup`     | Galat key paste hui, ya backup purani key ka hai                                                      |
| `The manifest ... was changed`, `... is broken` | Backup ki file badli ya kharab hui: us backup pe bharosa nahi, Claude ko batayein                     |
| `The audit chain does not match`                | Audit ka koi din apne anchor se nahi milta: Claude ko batayein ([OPERATIONS.md](../OPERATIONS.md) §8) |

Fail hue run aur restore `backups/runs.jsonl` me likhe jaate hain.

## Niyam

D-013, D-323, D-421, D-462, D-543; AC-OPERATIONS-4 aur AC-OPERATIONS-5. Live pe asli restore ka kram [OPERATIONS.md](../OPERATIONS.md) §6 niyam 9 me; uska command abhi nahi hai.

## Change log

| Version | Date       | Badlav                                                                                                                               |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| v1.0.0  | 2026-12-23 | Naya manual: chaabi, Atlas ke users, har backup, Ops page ka record aur restore ki jaanch.                                           |
| v1.0.1  | 2026-12-24 | Restore ke beech me window band ho jaaye to kya hota hai aur kya chalana hai.                                                        |
| v1.0.2  | 2026-12-26 | Pehle asli run se: har baar nayi chaabi, user ka description, role ke baad Database, Git Bash ki lines, aur note kahan se kahan tak. |
| v1.0.3  | 2026-12-31 | Catalog juda: saatva user `catalog-backup`, `BACKUP_CATALOG_MONGO_URI` aur saatve project ka IP.                                     |
