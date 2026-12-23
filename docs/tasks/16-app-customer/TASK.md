# TASK 16: Customer app (storefront)

> **Status:** v1.0.6 (2026-12-23). Halat: implementation; ST-1 aur ST-2 ho gaye (D-542): PR #242 merge (`2ca42144`), release PR #243 merge (`6cc79124`), live; Home ka carousel charan 5 me (D-496). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `16-app-customer`; charan 2 se shuru, har screen apne charan me (D-446). Progress: 6 / 35 points.

## 1. Lakshya

Customer ka poora safar: pincode se pata chale ki delivery hoti hai ya nahi, products dhoondhna aur samajhna, sign-in, cart, checkout aur payment, order ki halat aur delivery code, return aur refund, aur review. Phone pehle, bharosa pehle, koi dark pattern nahi (DS-1.1, DS-1.3, DS-1.5).

## 2. Scope

**Andar:** `frontend/customer` app (SPA, D-290; Payment screen alag HTML document, SR-090; Vercel ka apna project, D-010): Customers aur Beauty Pro Buyers ([PRODUCT.md](../../PRODUCT.md) §4). Layout DS-5.4: phone pe neeche 4 tabs (Home, Orders, Cart, Account); categories header ke menu me, phone pe hamburger se (D-542 niyam 7).

**Bahar:**

- Har screen ke peeche ka data aur niyam: maalik services ke modules (logistics, catalog, commerce, payments, identity, support, notify).
- Components: `03-frontend-kit` (commerce components apni pehli screen ke charan me, CR-25).
- Beauty Pro Buyers ke khaas kaam aur R2 ke features (try-on, recommendations, coupons, points): R2.

## 3. Functional requirements

1. **Dhaancha:** app-shell, jaagne ka parda (AC-CUSTOMER-1), har route pe security headers aur CSP, browser storage me user ka data nahi, service worker `/api/*` cache na kare (AC-CUSTOMER-9), demo ki patti jo band nahi hoti aur DUMMY ke nishaan (AC-CUSTOMER-8, DS-9.14, DS-9.15). Sign-up form ke neeche demo ka sandesh (D-515).
   - **Pehli load (D-542 niyam 1):** sirf dhaancha, jaagne ka parda aur navigation. API client, contracts aur zod ka chunk (`src/data.ts`) usi waqt background me; app ka baaki code unse sirf types leta hai. Home ek chunk, baaki pages doosra.
   - **Charan 2 ke pages (D-542 niyam 2):** Home pe pincode ka card aur "Products are on their way."; Orders, Cart aur Account pe apni art, ek line aur button "Check your pincode"; Credits. Tareekh ka vaada kahin nahi. Page ka code na aaye to header aur tabs rehte hain, page ki jagah "Load again".
   - **`noindex` (D-542 niyam 5):** `X-Robots-Tag` Customer pe bhi, jab tak ST-5 ke legal pages na aayein.
2. **Pincode (charan 2):** Home pe bada field, aur header me har page pe chip ("411001, Pune") jo wahi jaanch kholta hai: phone pe neeche ki sheet, desktop pe dialog (D-542 niyam 3). Served pe delivery ka din, order kab tak, fee, kitne se upar muft, aur delivery pe UPI (D-538 niyam 6); unserved pe "Unavailable"; do states wale pincode pe pehle "Which state is your address in?", phir usi state ka jawab (D-016, D-046); anjaan aur band pincode ke apne sandesh. Cut-off ya aadhi raat guzar jaaye to purana din nahi dikhta, "Check again". Naya jawab khud nazar me aata hai (page ya panel utna hi scroll), aur phone pe keyboard ke "Go" se focus "Check" pe jaata hai, taaki keyboard jawab ko na dhake. Pincode sirf khule tab ki yaad me (SR-027). Waitlist me judne ke routes taiyar hain ([10-logistics](../10-logistics/TASK.md) §3.5), par "Notify me" ka button customer ke sign-in ke saath, charan 7 me (ST-6, D-541 niyam 1).
3. **Browse aur search (charan 5):** Home, teen level ki categories ka menu (misaal Lips > Lipsticks > Matte Lipstick; laptop pe header ka chauda panel, phone pe hamburger se poori screen; D-542 niyam 7 aur 8), list, search, filters aur sort (D-138, D-139), zero result pe madad (D-152), stock khatam product neeche (D-153), "How results are ranked" ki link (DS-9.13). Padhna bina sign-in (D-020). **Home ka carousel (D-496):** ek video aur images; data API se; har slide dabane pe products ki list ya kisi product ka detail page. Apne aap aage (misaal har 6 second; video wali slide pe video khatam hone pe), swipe, teer aur dots; hover, focus ya touch pe rukta, pause ka button (WCAG 2.2.2). Video bina awaaz, loop, MP4 ya HLS (m3u8); pehle poster, slide dikhne pe hi load; data saver ya "reduce motion" pe sirf poster.
4. **Product page (charan 5):** PriceBlock (MRP, daam, "% off", 30 din ka sabse kam daam; AC-CUSTOMER-3), agle batch ki expiry, shades, pack ki jaankari, ingredients aur allergen ki chetavni, claims, seller ka block aur return ki line add-to-cart ke paas (AC-CUSTOMER-4), aur pincode ke baad delivery ka vaada aur fee (DESIGN §9).
5. **Legal pages (charan 5):** Terms, Privacy, Data notice, Returns, Shipping, Payments, How results are ranked, Grievance, About/Contact; DUMMY badge, version aur tareekh (DS-9.16, DS-9.17, D-150).
6. **Account (charan 7):** sign-up (18+, consents, koi tick pehle se nahi; AC-CUSTOMER-5, DS-9.18), sign-in ke teen raaste (D-021), My devices, profile, consent wapas lena (DS-9.19), account delete (DS-9.24). Unserved pincode pe "Notify me" aur apni waitlist (5 pincodes tak, chuni state ke saath; D-541 niyam 1).
7. **Cart, wishlist aur address (charan 7):** cart aur wishlist sign-in ke saath (D-020); agla batch badle to line pe "Updated" (AC-CUSTOMER-2); address form aur Ola Maps (D-347, D-423, DS-7.10).
8. **Checkout aur payment (charan 8):** delivery fee alag line aur "₹X se upar muft" pehle se (AC-CUSTOMER-5); Payment alag HTML document (AC-CUSTOMER-6, SR-090); delivery pe UPI ka vikalp seema ke saath (D-109); pehle order ke baad push ka card (AC-CUSTOMER-10, D-346); "paisa kata, order nahi bana" (DS-9.22).
9. **Orders (charan 8 aur 9):** list aur detail; cancel order jitna aasaan, pack hone tak har item ke saath (DS-9.23, D-110); out for delivery pe DeliveryCodeCard sabse upar, push me code kabhi nahi (AC-CUSTOMER-7); vaada toote to "Delayed" (DS-9.10).
10. **Return, daawa aur refund (charan 10):** return ki maang, "parcel nahi mila" ka daawa, appeal, aur refund ki halat.
11. **Review (charan 11):** delivery ke baad verified purchase review, photo ke saath chehre ki ijazat ka tick (DS-9.21, D-135, D-155), aur review ki report.

## 4. Niyam

1. Screen sirf wahi dikhaye jo server ne kaha; total, stock aur status server ke (DS-1.4, SR-044).
2. Optimistic UI sirf wishlist, filters aur sort pe (DS-6.13).
3. Camera aur location header se band; location sirf address ke button pe (DS-10.1, SR-001).
4. Bundle ka budget: Customer JS 170 KB (DS-10.9, D-542 niyam 1); page ke targets DS-10.10.

## 5. Data model aur API

App ka apna data nahi; sab maalik services ke routes se, `frontend-api-client` ke typed client ke saath (CR-27).

## 6. Security

SR-001 (browser ki ijazatein), SR-005, SR-006 aur SR-090 (headers, bahar ki script, Payment document), SR-010 (PWA cache), SR-021 (`next` sirf apna path), SR-027 aur SR-028 (cookies aur tokens), SR-040 (user ka content sirf text), SR-091 (map).

## 7. Dependencies

- **Tika hai:** `03-frontend-kit`, `07-notify`, `08-identity`, `09-gateway`, `10-logistics`; apne charan me `11-catalog`, `12-payments`, `13-commerce`, `15-support`.
- **Owner ke kaam:** Customer ka Vercel project (OT-39); Ola Maps ki key (charan 7 se pehle); Razorpay ki test keys (charan 8 se pehle) ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 8. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** [ACCEPTANCE.md](../../ACCEPTANCE.md) §2.1 `CUSTOMER` (`AC-CUSTOMER-1` se `AC-CUSTOMER-10`), aur apps ke saajhe criteria.
- **Manuals:** `manuals/customer/CUSTOMER.md`, pehle feature ke PR me ([manuals/README.md](../../manuals/README.md), D-440).
- **Testing:** [testing/CUSTOMER.md](../../testing/CUSTOMER.md), har feature ke PR me (DD-13).

## 9. Subtasks

Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446). Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #     | Subtask                                                                       | Charan | Size   | Halat   |
| ----- | ----------------------------------------------------------------------------- | ------ | ------ | ------- |
| ST-1  | App ka dhaancha, jaagne ka parda, headers, Vercel project, manual aur testing | 2      | L (4)  | Ho gaya |
| ST-2  | Pincode ki jaanch aur "unavailable", do states wale pincode, header ka chip   | 2      | M (2)  | Ho gaya |
| ST-3  | Home, categories ka menu (3 level), list, search, filters aur sort            | 5      | L (4)  | Baaki   |
| ST-4  | Product page                                                                  | 5      | L (4)  | Baaki   |
| ST-5  | Legal pages, footer, Grievance aur About/Contact; `noindex` hataana (D-542)   | 5      | M (2)  | Baaki   |
| ST-6  | Sign-up, sign-in, account, devices aur delete, "Notify me" waitlist           | 7      | L (4)  | Baaki   |
| ST-7  | Cart, wishlist aur address                                                    | 7      | L (4)  | Baaki   |
| ST-8  | Checkout, Payment document, delivery pe UPI aur push ka card                  | 8      | L (4)  | Baaki   |
| ST-9  | Orders: list, detail aur cancel                                               | 8      | M (2)  | Baaki   |
| ST-10 | Delivery ki halat aur DeliveryCodeCard                                        | 9      | S (1)  | Baaki   |
| ST-11 | Return, daawa, appeal aur refund ki halat                                     | 10     | M (2)  | Baaki   |
| ST-12 | Review likhna aur report                                                      | 11     | M (2)  | Baaki   |
|       | **Kul**                                                                       |        | **35** |         |

## Change log

| Version          | Date       | Badlav                                                                                                                                                                                                                                                                                                          |
| ---------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1.0.0           | 2026-11-22 | Module 16 ka pehla spec aur 12 subtasks (D-446); code abhi nahi.                                                                                                                                                                                                                                                |
| v1.0.1           | 2026-12-10 | §3 niyam 3 me Home ka carousel: video aur images, data API se, har slide products ki list ya product detail pe, apne aap aage pause ke saath (D-496).                                                                                                                                                           |
| v1.0.2           | 2026-12-15 | ST-1 se demo ki patti hati; demo ka sandesh sign-up pe (D-515).                                                                                                                                                                                                                                                 |
| v1.0.3 se v1.0.6 | 2026-12-23 | "Notify me" ka button ST-2 se ST-6 me, customer ke sign-in ke saath (D-541 niyam 1). ST-1 aur ST-2 ka roop aur code (D-542): 4 tabs, pehli load, pincode ki jaanch, `noindex`; categories ka menu ST-3 me. ST-1 aur ST-2 ho gaye: PR #242 merge (`2ca42144`), release PR #243 merge (`6cc79124`), live; 6 / 35. |
