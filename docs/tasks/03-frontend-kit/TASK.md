# TASK 03: frontend-kit (frontend ke saajhe packages)

> **Status:** v1.1.5 (2026-12-01). Halat: implementation; ST-1 ho gaya (`packages/frontend/styles`, D-474, PR #122); ST-3 ka code branch `feat/frontend-test-utils` pe (`packages/frontend/test-utils`, §3.13, D-475). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `03-frontend-kit`; charan 0 se shuru, components apni pehli screen ke charan me (D-446). Progress: 6 / 41 points.

## 1. Lakshya

Saare 11 apps ek hi design system se bante hain (DS-1.2), aur UI ekdum premium, poori tarah animated aur optimized (D-473): tokens aur themes, icons, components, forms, typed API client, permissions ke hisaab se UI, app ka dhaancha, sign-in ki screens, tables, map aur PWA. Har package [DESIGN.md](../../DESIGN.md) ke niyamon se.

## 2. Scope

**Andar:** §3 ke 13 packages, har frontend package ki playground, aur playground pe asli browser me accessibility ki jaanch.

**Bahar:**

- Apps ki apni screens aur routes: apne app ke module me (`16` se `26`).
- Paise aur tareekh ka `en-IN` format: `02-platform` ke `shared-money` aur `shared-clock` me, kyunki emails aur PDF ko bhi chahiye (DS-4.5, CR-30).
- E2E aur screenshot tests ka dhaancha: charan 1 ke pehle app ke saath.

## 3. Packages

Har package `packages/frontend/<name>`, naam `@beautinique/frontend-<name>` (D-002), `28-packages` ke `create` se, playground aur `tailwind.css` ke saath (CR-33, CR-34). Har README me "Visibility" ka hissa (D-445): "Asal me" column uska saar hai. Publish saare hote hain.

| Package               | Kaam (saar)                                                             | Asal me | Kyun                                                                  |
| --------------------- | ----------------------------------------------------------------------- | ------- | --------------------------------------------------------------------- |
| `frontend-styles`     | Tokens, teen themes, fonts aur Tailwind ki base                         | Public  | Design dikhne wali cheez hai; kuch chhupa nahi                        |
| `frontend-icons`      | Apne icon components aur unka credit                                    | Public  | Khule sets se bane                                                    |
| `frontend-components` | react-aria-components pe bunyadi components                             | Public  | Aam kaam                                                              |
| `frontend-commerce`   | Commerce ke components (DS-6.3)                                         | Public  | Screen pe dikhne wali cheezein                                        |
| `frontend-forms`      | Form ke fields, galti ke sandesh aur accessibility                      | Public  | Aam kaam                                                              |
| `frontend-api-client` | Typed client, query keys, timeout, retry aur idempotency key            | Private | `shared-contracts` se bana; poore API ka naksha                       |
| `frontend-authz`      | Permission ke hisaab se nav, buttons aur route guards                   | Private | Permissions ka model dikhata hai                                      |
| `frontend-app-shell`  | Layout, nav, jaagne ka parda, errors, offline, idle, Credits            | Public  | Har app ka dikhne wala dhaancha                                       |
| `frontend-auth-ui`    | Sign-up, sign-in ke teen raaste, authenticator, recovery codes, step-up | Public  | Sign-in ka tareeka chhupane se suraksha nahi badhti; faisla server pe |
| `frontend-data-table` | Staff apps ki tables: cursor pages, URL me filters, phone pe cards      | Public  | Aam kaam                                                              |
| `frontend-maps`       | Ola Maps ka alag chunk: address ka pin aur stop ki detail               | Public  | Aam kaam; map ki key package me nahi                                  |
| `frontend-pwa`        | Service worker, install aur push                                        | Public  | Aam kaam                                                              |
| `frontend-test-utils` | Tests ke helpers, fakes, fixtures aur playground pe axe                 | Public  | Aam kaam                                                              |

[ARCHITECTURE.md](../../ARCHITECTURE.md) §12 ki sujhaav wali list me `frontend-commerce` naya hai: DS-6.1 kehta hai ki bunyadi components aur commerce components ke do alag packages hon.

### 3.1 `frontend-styles`

1. Rang ke tokens, light aur dark theme, aur high contrast ([DESIGN.md](../../DESIGN.md) §2 aur §3).
2. Typography, spacing, radius, shadows, layers aur motion ke tokens, reduced motion samet, aur app parivaar ke darje ke motion presets jo CSS aur `motion` dono unhi values se lein (§4, DS-4.11, D-473). Token ke bahar ka rang ya z-index code me nahi (DS-4.10).
3. Fonts apne saath served: variable woff2, `latin` aur ₹ (U+20B9) ka subset, copyright aur license ki metadata bani, har font ka OFL.txt saath, sirf body font ka preload (DS-4.1, D-341, D-436).
4. Breakpoints (`3xl` 1920 samet) aur shell ke size (§5, D-473), Tailwind ki base.

Code ka roop (ST-1, D-474): `packages/frontend/styles`, runtime dependency nahi. **Ek source:** `src/tokens/` (palette, chaar themes `light`, `dark`, `light-contrast`, `dark-contrast`, scales, motion); `npm run build` tsdown ke baad `scripts/build-assets.ts` se `dist/theme.css` aur `dist/fonts/<font>/` (woff2 aur OFL.txt) banata hai; `tailwind.css` sirf `dist/theme.css` laata hai. **CSS:** Tailwind ke default rang, shadows, font sizes, weights, radius, breakpoints, containers, easings aur animations hatte hain; palette aur har semantic token `--<naam>-rgb` (channels space se), utilities `bg-brand`, `text-foreground`, `border-border-strong`, `bg-brand/12`; `z-dropdown` se `z-tooltip`, `duration-fast|base|slow`, `ease-standard|enter|exit|spring`, `max-w-sheet|dialog|reading|page|max`, `text-5xl` se `text-7xl` fluid (sirf Customer ke hero aur banners), `px-gutter`, `py-section`, `focus-ring`, `focus-ring-inverse`, `animate-shimmer`; har bhare rang ka `hover:bg-<rang>-hover` aur `bg-<rang>-subtle` (`neutral` tone samet), `bg-brand-gradient`, `text-brand-gradient` aur `bg-overlay/60`; `dark:` aur `contrast-more:` attribute aur system dono se; print hamesha light; reduced motion pe durations 0 aur shimmer band. **Contrast:** `checkTheme` har jodi (text 4.5, UI 3, high contrast me text 7) chaaron themes me; test fail to CI laal. **Motion:** `MOTION_PRESETS` `customer`, `partner`, `staff` aur `REDUCED_MOTION`, `motion` ke `transition` ke roop me (tween ya spring), package `motion` pe tika nahi. **Fonts:** google/fonts ki variable TTF `fonts/source/` me (publish me nahi); `subset-font` se latin aur ₹, name IDs 0 se 6, 13, 14; Plus Jakarta Sans `wght` 400 se 700 (24,796 bytes), Fraunces `opsz` aur `wght` 400 se 700, `SOFT` aur `WONK` band (64,260 bytes); test asli woff2 HarfBuzz se padhta hai (AC-FRONTEND-KIT-3). **Lint:** `configs/eslint` ka block `beautinique/design-tokens` (CR-42, AC-FRONTEND-KIT-2). **Playground:** rang, Light, Dark, System aur high contrast ka switch, type, shadows aur motion; asli browser me 320, 350 aur 1920 px pe jaancha (horizontal scroll nahi). Abhi nahi: pehle paint se pehle ki theme script aur theme ka menu (ST-7), body font ka preload (app), playground pe axe (ST-3).

### 3.2 `frontend-icons`

Icones ke khule sets se sirf istemaal hone wale SVG ki copy (mukhya Solar ka linear style, phir Lucide), har icon alag export, `currentColor`, 16 se 32 px. Copy ki script SVG me code chalane ya bahar jaane wali cheez rokti hai; test har icon ka source, credit aur license jaanchta hai; Credits page ke liye credit component (DS-7.1, DS-7.2, DS-6.15).

### 3.3 `frontend-components`

react-aria-components pe, styling sirf tokens se, har component ki playground aur test (DS-6.1). Banane ka tareeka shadcn jaisa: component ka code isi package me, Tailwind ke variants, aur khulna aur band hona `motion` se, motion ke presets `frontend-styles` se (D-473). [DESIGN.md](../../DESIGN.md) DS-6.2 ki list, jaise-jaise screens ko chahiye (§4 niyam 1). Loading, khaali halat aur pakka karne wale dialog DS-6.4, DS-6.5 aur DS-6.12 se. Bahar ke props `id`, `aria-describedby`, `className` aur event handlers ke saath milte hain, overwrite nahi (CR-31); focus ring kabhi bina apne style ke nahi hatta (CR-32).

### 3.4 `frontend-commerce`

DS-6.3 ke commerce components: catalog (ProductCard, PriceBlock, ShadeSwatch, ShadePicker, ExpiryLine, PackInfo, IngredientsPanel, ClaimBadges, SellerBlock, ReturnLine, StockLabel, RatingStars), order aur checkout (DeliveryPromise, DeliveryFeeLine, OrderStatusBadge, OrderTimeline, DeliveryCodeCard, RefundStatus, PaymentTimer, AddressCard, ReviewCard), Delivery (StopCard, UpiQrPanel, ProofCapture, SyncStatus) aur Logistics (ScanInput, ScanResult). Kahan kya dikhe: [DESIGN.md](../../DESIGN.md) §9. Har app wale components (WakeScreen, IdleWarning, UpdateBanner, PausedBanner, OfflineBanner, PermissionDenied, ErrorState, DemoStrip) `frontend-app-shell` me, aur StepUpDialog `frontend-auth-ui` me (ARCHITECTURE §12).

### 3.5 `frontend-forms`

react-hook-form aur contract ka wahi zod schema (DS-6.11). Label hamesha dikhe, jaanch blur aur submit pe, lambe form me upar errors ki list, error pe bhara data saaf nahi, `autocomplete` sahi, paste aur password manager chalein (DS-8.8, DS-8.9).

### 3.6 `frontend-api-client`

1. `shared-contracts` se typed client aur TanStack Query ki query keys ([ARCHITECTURE.md](../../ARCHITECTURE.md) §5 niyam 13).
2. Har call pe custom header (SR-030) aur `X-App-Version` (§5 niyam 5); polling aur background calls `X-Activity: background` ke saath (SR-094).
3. Retry sirf GET aur idempotency key wale calls pe, network ya 503 pe, backoff aur `Retry-After` ke saath, misaal 2 baar; baaki mutations pe apne aap retry nahi (§5 niyam 11).
4. Idempotency key UUIDv7, client banata hai (§10.1 niyam 4).
5. Error ka ek roop padh ke DS-6.6 ke UI ke liye taiyaar (code, message, `requestId`).

### 3.7 `frontend-authz`

Permission ke hisaab se nav, buttons aur route guards; faisla hamesha server ka ([ARCHITECTURE.md](../../ARCHITECTURE.md) §11 niyam 7, CR-29).

### 3.8 `frontend-app-shell`

1. Layout aur nav, app parivaar ke hisaab se ([DESIGN.md](../../DESIGN.md) §5).
2. Jaagne ka parda: `/wake` seedha Render pe, jawab se pehle koi API call nahi, 1.5 second ke baad WakeScreen, 150 second pe "Try again", aur jaagne ke baad background ping (DS-6.9, D-349, [ARCHITECTURE.md](../../ARCHITECTURE.md) §5 niyam 14).
3. Errors ka map (DS-6.6), rukawat ke sandesh (DS-6.7), offline (DS-6.8), staff ka IdleWarning (DS-6.10), UpdateBanner (426).
4. Har route ka title "<Page> · <App>", route badalne pe focus `h1` pe, "Skip to content", aur madad ka ek hi raasta (DS-8.4, DS-8.7, DS-8.10).
5. Credits page aur DemoStrip (DS-6.15, DS-9.14).

### 3.9 `frontend-auth-ui`

Sign-up, sign-in ke teen raaste (D-021), authenticator, recovery codes, StepUpDialog (DS-10.2); sign-in ki screen pe app ka naam aur host (DS-5.10); jawab aur password ke sandesh DS-10.3 aur DS-10.4 se.

### 3.10 `frontend-data-table`

Cursor se "Load more", filters URL me, phone pe cards, sticky header (DS-6.2), aur staff ki lists me chhupi jaankari "Show details" ke saath (DS-10.5).

### 3.11 `frontend-maps`

Ola Maps ka SDK exact version pe, alag chunk, sirf address ki screen aur Delivery ke stop ki detail pe; bahar ki koi script nahi; attribution hamesha; load na ho to sirf form (DS-7.10, DS-10.1, SR-091).

### 3.12 `frontend-pwa`

Service worker sirf versioned static shell aur assets rakhe, `/api/*` kabhi nahi; private media kabhi cache nahi; sign-out pe caches aur IndexedDB saaf (DS-10.8, DS-7.7, SR-010). Install, aur push ki subscription user aur session se bandhi (SR-074). Delivery ka offline data Delivery app ke module me.

### 3.13 `frontend-test-utils`

Tests ke helpers, fakes aur fixtures ([RULES.md](../../RULES.md) §4.2), playground pe Playwright se axe (light, dark aur high contrast; RT-27), aur viewports 320 (sirf reflow), 360, 390, 768, 1024, 1280, 1440 aur 1920 (RT-28, D-473); reduced motion pe bhi jaanch (DS-4.12).

**ST-3 ka roop (owner ne maana, 2026-12-01; D-475):**

1. **Package:** `packages/frontend/test-utils` (`@beautinique/frontend-test-utils`, Public), `packages:create` se. React, Vitest aur Playwright peer; apps aur packages ise sirf devDependency me lete hain.
2. **Component tests ke helpers:** Vitest aur Testing Library ka saajha setup (jsdom, `user-event`, `jest-dom` ke matchers) aur `renderUi()`, jo render ke saath `user-event` deta hai. Banawati data ki factories (§4.2) tabhi judengi jab pehla component unhe maange.
3. **Playground ka dhaancha:** `PlaygroundShell` (subpath `@beautinique/frontend-test-utils/playground`): upar ki patti me Light, Dark aur System, high contrast aur reduced motion ke switch, aur naam wale sections. Har frontend package ki playground isi se bane, taaki browser ki jaanch har jagah ek tarah chale; `frontend-styles` ki playground isi pe aayegi.
4. **Axe asli browser me** (AC-FRONTEND-KIT-1, RT-27, DS-8.1): helper `checkPlayground(page)` `@axe-core/playwright` se, tags `wcag2a`, `wcag2aa`, `wcag21aa` aur `wcag22aa` (D-425), chaaron themes (light, dark aur dono high contrast) me; serious ya critical ek bhi ho to fail.
5. **Viewports aur reflow** (RT-28, D-473): 320 (sirf reflow), 360, 390, 768, 1024, 1280, 1440 aur 1920 px pe horizontal scroll nahi; axe 390 aur 1280 px pe (har viewport pe axe ka samay bekaar). Tab se focus kabhi upar ki chipki patti ke neeche na chhupe (DS-8.3).
6. **Reduced motion** (DS-4.12): `reducedMotion: reduce` ke saath CSS ki durations 0, shimmer band, aur page pe koi chalti animation nahi.
7. **Kaise chalega:** har frontend package me `test:browser` script (playground ka build, `vite preview` aur Playwright); Turborepo ka naya task; CI me alag job `browser / playground axe`, apne `timeout-minutes` ke saath. Laptop pe `npm run test:browser`.
8. **Browser:** Playwright ka apna pinned Chromium, laptop aur CI dono pe (CI me cache); installed Chrome nahi, taaki axe ka nateeja Chrome ke update se na badle (D-475).
9. **Showcase page:** Customer app ke home ka chhota mock: gradient wala hero, `motion` se ek-ek karke aate product cards, hover aur chips, light aur dark me, 350 se 1920 px tak; sirf `frontend-styles` ki playground me, kisi package se export nahi (CR-25, D-475).
10. **Naye devDependencies, OPERATIONS §11 niyam 2 ka review:** `@playwright/test`, `@axe-core/playwright`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`, aur showcase ke liye `motion`; har version 7 din purana (niyam 1), install scripts aur license ki jaanch.
11. **Helper khud saabit:** test-utils ke tests me jaanbujh ke kharab pages (kam contrast ka text, bina label ka button, 320 px pe scroll, chipki patti ke neeche focus) pe helper fail kare; tabhi maana jaye ki wo sach me pakadta hai.
Code ka roop (ST-3, D-475): `packages/frontend/test-utils`, chaar exports. **`.`:** `renderUi()` (Testing Library ka `render` aur `user-event` ka `user`). **`./vitest-setup`:** jest-dom ke matchers aur har test ke baad khaali document; package ka `vitest.config.ts` jsdom aur ye setup lagata hai. **`./playground`:** `PlaygroundShell` (Light, Dark, System, High contrast, Reduce motion, "Skip to content", pages ke links, `layout="full"`), `PlaygroundSection`, `usePlaygroundSettings()`; switch `<html>` pe `data-theme`, `data-contrast="more"` aur `data-motion="reduce"` lagate hain, aur `frontend-styles` ki CSS `data-motion="reduce"` pe bhi reduced motion deti hai (DS-4.12). **`./browser`:** `checkPlayground(page, path)` jo har galti ek vakya me lautata hai (axe `wcag2a` se `wcag22aa` tak, 390 aur 1280 px pe, chaaron themes me, reduced motion ke saath taaki page thehra ho; 8 viewports pe reflow; 390 aur 1280 px pe Tab se focus ki jaanch; reduced motion pe koi chalti animation nahi), aur `playgroundConfig({ port })` (playground ka build, `vite preview`, Chromium, CI me `.only` mana aur retry nahi). Har frontend package me `test:browser` (`playwright test`) aur apna port (`test-utils` 4310, `styles` 4311); root `npm run test:browser` Turborepo se; CI ka naya job `browser / playground axe`. Test-utils ke browser tests ek achhe page aur paanch kharab pages (kam contrast, bina naam ka button, 320 px pe scroll, fixed bar ke neeche focus, khatam na hone wali animation) pe saabit karte hain ki jaanch sach me pakadti hai. `frontend-styles` ki playground shell pe aayi, saath me showcase page (`showcase.html`: Customer home ka mock, `motion` ke `LazyMotion` aur `customer` preset ke saath). Test-utils `frontend-styles` pe tika nahi (warna packages ka chakkar banta); uski playground workspace se styles ki CSS leti hai aur Turborepo me uska `test:browser` styles ke build ke baad chalta hai.

12. **Abhi nahi:** E2E aur screenshot tests ka dhaancha (charan 1, pehle app ke saath); Firefox aur WebKit.

## 4. Niyam

1. **Pehle app me, phir package me** (CR-25): naya component ya hook pehle kisi app ki screen me asli browser me saabit hota hai, phir package me jaata hai. Isliye charan 0 me sirf wo packages bante hain jo kisi screen pe tike nahi (styles, icons, test-utils aur playground, api-client); components apni pehli screen ke charan me (§10).
2. Ek design system, 11 apps (DS-1.2): naya rang, size ya component pehle yahan, phir app me (CR-24).
3. Icons sirf `frontend-icons` se (CR-26); API sirf `frontend-api-client` se (CR-27).
4. User ka data aur tokens browser storage me nahi (CR-28, SR-027).
5. Har frontend package ki Tailwind CSS har us app aur playground me import ho jo uske components dikhata hai (CR-33).
6. Koi bahar ki script nahi (SR-006); map aur payment ke apne niyam (SR-090, SR-091).

## 5. Data model aur API

Koi database ya HTTP API nahi. Har package ki public TypeScript API uske README me; components ki API unki playground me.

## 6. Security

SR-005 aur SR-006 (headers aur bahar ki script), SR-010 (PWA cache), SR-027 aur SR-028 (cookies aur tokens; browser storage me nahi), SR-030 (custom header), SR-074 (push), SR-091 (map), SR-094 (background calls). User ka content sirf text ki tarah (DS-10.7, SR-040).

## 7. Tests

- Har component ka test aur playground; playground pe axe asli browser me, teeno themes me (RT-27).
- Contrast teeno themes me tokens se (DS-8.2); 320 px pe horizontal scroll nahi (RT-28).
- Mutation testing is module me nahi (CLAUDE.md ki teen jagah me ye nahi aata).

## 8. Dependencies

- **Tika hai:** `01-foundation`, `28-packages`, aur `02-platform` (`shared-contracts`, `shared-validators`, `shared-money`, `shared-clock`).
- **Is pe tike:** saare apps (`16` se `26`).
- **Owner ke kaam:** Ola Maps ki key aur hosts ki whitelist, map ke charan se pehle ([OWNER_TASKS.md](../../OWNER_TASKS.md) §3).

## 9. Acceptance criteria, manuals aur testing

- **Acceptance criteria:** apps ke saajhe criteria [ACCEPTANCE.md](../../ACCEPTANCE.md) §2 me hain (jaise jaagne ka parda aur headers). Is module ke apne criteria [ACCEPTANCE.md](../../ACCEPTANCE.md) §1.16 `FRONTEND-KIT` (`AC-FRONTEND-KIT-1` se `AC-FRONTEND-KIT-10`, D-449); har criterion ka test apne subtask ke charan me ([RULES.md](../../RULES.md) DD-1).
- **Manuals aur testing ki files:** components kisi ek role ka feature nahi; jis app me screen judti hai, uske manual aur testing file usi app ke module me (D-440).

## 10. Subtasks

Har subtask lagbhag ek PR jitna. Charan [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §5 se (D-446) aur §4 niyam 1 se. Points D-433 ke hisaab se, aur "ho gaya" sirf [RULES.md](../../RULES.md) §1 ki Definition of Done ke baad.

| #     | Subtask                                                                                | Charan | Size   | Halat |
| ----- | -------------------------------------------------------------------------------------- | ------ | ------ | ----- |
| ST-1  | `frontend-styles`: tokens, teen themes, fonts aur Tailwind ki base                     | 0      | L (4)  | Ho gaya |
| ST-2  | `frontend-icons`: copy ki script, license ki jaanch aur credit                         | 0      | M (2)  | Baaki |
| ST-3  | `frontend-test-utils`, playground ka dhaancha aur axe                                  | 0      | M (2)  | Ho gaya |
| ST-4  | `frontend-api-client`                                                                  | 0      | M (2)  | Baaki |
| ST-5  | `frontend-components`: sign-in aur Master ke dhaanche ke bunyadi components            | 1      | L (4)  | Baaki |
| ST-6  | `frontend-forms`                                                                       | 1      | M (2)  | Baaki |
| ST-7  | `frontend-app-shell`                                                                   | 1      | L (4)  | Baaki |
| ST-8  | `frontend-auth-ui`                                                                     | 1      | L (4)  | Baaki |
| ST-9  | `frontend-authz`                                                                       | 1      | S (1)  | Baaki |
| ST-10 | `frontend-pwa`: service worker, install aur push                                       | 2      | M (2)  | Baaki |
| ST-11 | `frontend-data-table` aur staff ki lists ke components                                 | 3      | M (2)  | Baaki |
| ST-12 | `frontend-commerce`: catalog ke components                                             | 5      | L (4)  | Baaki |
| ST-13 | `frontend-maps`                                                                        | 7      | M (2)  | Baaki |
| ST-14 | `frontend-commerce`: cart, checkout aur order ke components                            | 8      | M (2)  | Baaki |
| ST-15 | `frontend-commerce`: Delivery aur Logistics ke components                              | 9      | M (2)  | Baaki |
| ST-16 | `frontend-commerce` aur `frontend-components`: return, refund aur review ke components | 10     | M (2)  | Baaki |
|       | **Kul**                                                                                |        | **41** |       |

## Change log

| Version          | Date       | Badlav                                                                                                  |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| v1.0.0 se v1.0.1 | 2026-11-22 | Module 03 ka pehla spec, 13 packages, 16 subtasks (D-446) aur criteria ki link (D-449); code abhi nahi. |
| v1.1.1 se v1.1.5 | 2026-12-01 | Premium aur poori tarah animated UI: motion ke presets, `3xl` 1920, shadcn jaisa tareeka aur naye viewports (D-473). ST-1 ka roop owner ne maana aur code (D-474), 4 / 41. Hover, subtle, `neutral` tone, gradient aur `overlay` ke tokens (D-474). ST-1 merge (PR #122); ST-3 ka roop owner ne maana (§3.13, D-475). ST-3 ka code (§3.13, D-475), 6 / 41. |
