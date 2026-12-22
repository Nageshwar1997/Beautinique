# MANUAL: Location data, LGD se laana aur badalna (owner)

> **Status:** v1.0.3 (2026-12-23). India ke states, districts, sub-districts aur pincodes LGD se (aur LGD me jo pincodes nahi, wo India Post ki list se) laane ke kadam: pehli baar, aur LGD ka naya data aane pe. Page ke har button aur sandesh ka poora roop Master ke manual me ([master/MASTER.md](master/MASTER.md), "Locations"); niyam D-528, D-540, D-022 aur D-016 me; yahan sirf kram.

## Ye kaam kya hai

Shop jahan deliver karti hai, wo har area states, districts, sub-districts aur pincodes se banta hai. Ye sab Local Government Directory (LGD, Bharat sarkar ka Panchayati Raj mantralaya) se aata hai. Kaam teen jagah hota hai:

| Kahan                | Kya                                                                         |
| -------------------- | --------------------------------------------------------------------------- |
| LGD ki website       | 6 reports HTML me download (har ek captcha ke saath)                        |
| data.gov.in          | India Post ki pincode list, ek CSV file (naam, email aur captcha ke saath)  |
| Primary laptop       | `npm run location:prepare` in 7 files se ek JSON file banata hai            |
| Master app (live)    | Locations page pe file ka import, dry run, aur authenticator code se apply |

Ek hi kram dono baar chalta hai: **pehli baar** (khaali master) aur **update** (LGD ka naya data). Farak sirf dry run padhne me hai (kadam 4).

## Kab karna hai

- **Pehli baar:** ho chuka (2026-12-21, LGD ka 2026-11-22 ka download). Naye system ya khaali database pe hi dobara.
- **Update:** jab LGD me naya district, sub-district, naam ka badlav ya naye pincodes aayein, ya jab Admin ko koi pincode na mile. LGD apne aap kuch nahi batata, to misaal ke taur pe har 3 se 6 mahine ek naya download. Aakhri update: 2026-12-23.

## Kadam 1: LGD se 6 reports download karna

1. Browser me kholo: `https://lgdirectory.gov.in/downloadDirectory.do` (menu me "Download Directory").
2. **Download Criteria:** "Download Directory(one entity at a time)" chuno.
3. **Download Entity:** neeche ki table ka pehla option chuno. In me se kisi me State ya District nahi poochha jaata: sab poore India ke hain.
4. **Download Options:** **"Html Report"** chuno. Xls nahi: Xls ka raasta khaali page deta hai, aur script sirf HTML padhti hai.
5. Captcha ka text bharo aur **"Generate Report"** dabao.
6. File apne aap download hoti hai (LGD ke naam se, jaise `allStateofIndia...htm`): use neeche ki table ke naam se save karo. Browser use page ki tarah khol de to Ctrl+S, "Webpage, HTML only". Naam hubahu wahi, warna script nahi chalti. Extension **`.htm`** hai, `.html` nahi: browser ya LGD `.html` de to naam badal ke `.htm` karo (andar ka data ek hi hai, script sirf naam dhoondhti hai).
7. Baaki 5 reports ke liye kadam 3 se 6 dohrao.

| No. | Download Entity me ye chuno         | File ka naam (hubahu)   | Report ke upar ka title                                     | Size (2026-11-22) |
| --- | ----------------------------------- | ----------------------- | ----------------------------------------------------------- | ----------------- |
| 1   | All States of India                 | `1-states.htm`          | List Of All States                                          | ~78 KB            |
| 2   | All Districts of India              | `2-districts.htm`       | All Districts of India                                      | ~1.5 MB           |
| 3   | All Sub-Districts of India          | `3-subdistricts.htm`    | All Sub-Districts of India                                  | ~17 MB            |
| 4   | Pincode to Village Mapping          | `4-pincode-village.htm` | Pincode to Village Mapping                                  | ~1.6 GB           |
| 5   | Pincode to Urban Mapping            | `5-pincode-urban.htm`   | Pincode to Urban Mapping                                    | ~11 MB            |
| 6   | Urban Localbodies with Coverage     | `6-ulb-coverage.htm`    | State wise Urban localbodies with Coverage(Districts, ...)  | ~100 MB           |

**Dhyaan rahe:**

- "With Major/Minor Versions" wale pincode options, "All Villages of India" ya "... of a State" wale options **nahi**: script unhe nahi padhti.
- Report 4 bahut badi hai (~1.6 GB) aur banne me der lagti hai; page ke poore load hone tak ruko, beech me band mat karo. Uske aakhir me LGD ki report engine ka ek error chhapa hota hai: wo theek hai, data aakhri state (West Bengal) tak hota hai.
- Save ki hui file khol ke dekh lo ki upar wahi title hai jo table me hai: galat report galat naam se save ho jaaye to script galat ginti deti hai.

### India Post ki pincode list (saatvin file)

LGD me kai asli pincodes nahi hain (2026-12-23 ke data me 1,773, zyadatar shehron aur Kerala ke). Wo is list se aate hain, sirf apne state ke saath, "No mapping" me (D-540).

1. Browser me kholo: `https://www.data.gov.in/resource/all-india-pincode-directory-till-last-month` ("All India Pincode Directory till last month").
2. "Data" me neele **"CSV Download"** ka button dabao; form me Usage Type (Commercial), Purpose (Business) aur captcha zaroori hain; naam, mobile aur email khaali chhod sakte ho. "Updated On" se list ki tareekh dikhti hai (2026-12-23 ko: 10/08/2026).
3. File ko `7-post-pincodes.csv` naam se save karo (dekho ki `.csv` do baar na lag jaaye) aur Excel me khol ke save mat karo. Isme `Pincode`, `StateName` aur `Delivery` naam ke columns hone chahiye; chhote-bade akshar aur kram se farak nahi padta.
4. Ye file **har baar** chahiye. Iske bina command ruk jaati hai, kyunki bina list wala import in pincodes ko "retired" kar deta, Admin ke map kiye hue bhi.

## Kadam 2: Folder banana

1. Saari 7 files ek naye folder me rakho, jiska naam **download ki tareekh** ho, `YYYY-MM-DD` roop me (misaal `2026-11-22`). Yahi tareekh app me "LGD download of ..." banke dikhti hai.
2. Folder **repo ke bahar** rakho, purane downloads ke paas: `C:\Users\nages\Desktop\BQ\LGD-data\<tareekh>\`. Files bahut badi hain aur git me kabhi nahi jaatin.
3. Purana folder mat mitao: pichhla data aur uski JSON file wahi rehti hai, kabhi milaan karna ho to kaam aati hai.

Folder aisa dikhna chahiye:

```text
LGD-data\
  2026-11-22\            <- pehla download (purana, rehne do)
  2027-03-15\            <- naya download (misaal)
    1-states.htm
    2-districts.htm
    3-subdistricts.htm
    4-pincode-village.htm
    5-pincode-urban.htm
    6-ulb-coverage.htm
    7-post-pincodes.csv
```

## Kadam 3: Laptop pe JSON file banana

1. Repo ke root se (koi bhi branch; Docker ya containers ki zaroorat nahi):

   ```powershell
   npm run location:prepare -- C:\Users\nages\Desktop\BQ\LGD-data\<tareekh>
   ```

2. 25 second ke aas-paas me ginti dikhti hai. 2026-12-23 ke download (India Post ki list 2026-08-10 ki) pe ye thi; naye data me thodi badli hogi, bahut zyada nahi:

   | Kya              | 2026-12-23                                                 |
   | ---------------- | ---------------------------------------------------------- |
   | States           | 36                                                         |
   | Districts        | 790                                                        |
   | Sub-districts    | 7,112                                                      |
   | Pincodes         | 19,616 (1,773 sirf India Post ki list ke)                  |
   | No mapping       | 1,924                                                      |
   | Needs a look     | 9,703                                                      |
   | In two states    | 31                                                         |
   | File             | 27,09,076 bytes, 33 hisse                                  |

3. Usi folder me `location-master-<tareekh>.json` ban jaati hai. Yahi file Master me jaati hai.

**Rukna kab hai (import mat karo, Claude se poochho):**

| Script kahe ya dikhe                                                     | Matlab                                                       |
| ------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `The folder is named by the date of its download, like 2026-11-22`       | Folder ka naam tareekh nahi: kadam 2                         |
| `<file> is not in <folder>`                                              | Koi file nahi, naam galat ya `.html` reh gaya: kadam 1       |
| `7-post-pincodes.csv is not India Post's list`                          | Galat file, ya adhoori: list dobara download karo            |
| `States of India Post's list not in LGD: ...`                          | Us state ke naye pincodes chhoot gaye: Claude ko dikhao |
| `With no state in India Post's list: 97, each in the state of ...`      | Theek hai: list me inka state `NA` tha, state paas ke pincodes se liya (D-540) |
| `Left out, with no state and no pincode near: ...`                      | Ye pincodes chhoot gaye: Claude ko dikhao                    |
| `The file is not right (N problems)` ya `The file has N errors`          | LGD ka data ya report ka roop badla: Claude se jaanch        |
| "Rows left out" pichhli baar se kahin zyada, ya koi ginti bahut giri     | Galat report save hui, ya LGD ne columns badle               |

## Kadam 4: Master me import aur dry run

1. Live Master kholo (`https://beautinique-master.vercel.app`), sign-in, phir nav me **Locations**.
2. **Import** card me **"Choose the file"** (pehle se ek khula import ho to "Choose another file") dabao aur `location-master-<tareekh>.json` chuno.
3. File hisson me jaati hai ("Sending part N of 32"). Koi hissa na jaaye to **"Try again"**: bache hisse wahin se jaate hain.
4. Phir "Checking", aur uske baad **"What the import changes"** ki table aati hai. Use aise padho:

   | Halat       | New                               | Changed                           | Same                    | Not in the file                                     |
   | ----------- | --------------------------------- | --------------------------------- | ----------------------- | --------------------------------------------------- |
   | Pehli baar  | sab                               | 0                                 | 0                       | 0                                                   |
   | Update      | thode (naye districts, pincodes)  | thode (naam ya mapping badli)     | zyada tar               | thode; ye mitte nahi, "retired" hote hain           |
   | Wahi file   | 0                                 | 0                                 | sab                     | 0                                                   |

5. **Apply mat karo agar:**
   - "N errors: nothing can be applied" dikhe (Apply ka button aata hi nahi). Pehli 50 galtiyan dikhti hain; Claude ko dikhao.
   - "Not in the file" bahut bada ho (misaal saikdon districts ya hazaron pincodes): galat ya adhoori report ho sakti hai.
   - Update me "New" pehli baar jaisa poora ho jaaye: matlab file purane data se mel nahi kha rahi.

## Kadam 5: Apply

1. Card pe "Ready to apply" ho to **"Apply"** dabao aur authenticator ka code daalo. Dry run sirf **24 ghante** tak apply hota hai; uske baad file dobara chunni padti hai.
2. "Applying: X of Y records" chalta hai. Update me sirf naye aur badle records likhe jaate hain, to wo pehli baar se jaldi hota hai. Page chhod ke wapas aa sakte ho.
3. Khatam hone pe "Location master updated" ka toast, card me nayi ginti aur tareekh ("LGD download of ..., applied ... by You"), aur "Recent imports" me "Applied".
4. Apply beech me ruk jaaye ("The apply stopped before its end"): **"Try again"** aur phir code. Jo likha gaya wo rehta hai, bas bacha hua likha jaata hai.

## Kadam 6: Baad ki jaanch

1. Card ki ginti kadam 3 ki ginti se milao.
2. **Audit**, "Entries", Action me **`logistics.location.imported`** (poora naam; chhota `location.imported` kuch nahi dhoondhta), reason likh ke "Show" aur code. Entry "Succeeded" ho aur Changes me states, districts, sub-districts aur pincodes ki pehle aur baad ki ginti, aur `downloadedOn` me nayi tareekh.
3. Chaaho to wahi file ek baar aur chuno: dry run me sab "Same" aana chahiye. Is baar **Apply mat dabao**; wo import 24 ghante me khud band hota hai, ya agla import use band kar deta hai.

## Update me kya hota hai, kya nahi

- Jo record nayi file me nahi, wo **mitta nahi**, "retired" hota hai; aage ki kisi file me wapas aaye to phir chalu.
- Naam badle to purana naam itihaas me rehta hai.
- Kisi pincode ka primary sub-district Admin ne khud chuna ho to update use **nahi badalta**; dry run me aise pincodes ki ginti alag dikhti hai.
- "Needs a look" (ek se zyada sub-district) aur "No mapping" (sub-district pata nahi: LGD me nahi, ya pincode sirf India Post ki list me) wale pincodes Admin apne area ke kaam me dekhta hai; import unhe theek nahi karta.
- Ek waqt me ek hi import khula: nayi file chunne pe pichhla khula import "Closed" ho jaata hai. Apply chal raha ho to naya import shuru nahi hota.

## Change log

| Version | Date       | Badlav                                                                                                                                                 |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| v1.0.0  | 2026-12-21 | Naya manual: LGD ki 6 reports ke option aur file ke naam, folder, `location:prepare`, Master me import, dry run padhna, apply, baad ki jaanch aur update. |
| v1.0.1 se v1.0.3 | 2026-12-23 | India Post ki pincode list saatvin zaroori file, uske download ke kadam, nayi ginti aur sandesh, state `NA` wale pincodes (D-540); LGD file seedha download hoti hai. |
