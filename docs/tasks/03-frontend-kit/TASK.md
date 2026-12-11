# TASK 03: frontend-kit (frontend ke saajhe packages)

> **Status:** v1.1.16 (2026-12-11). Halat: implementation; ST-1 ho gaya (`packages/frontend/styles`, D-474, PR #122); ST-3 ho gaya (`packages/frontend/test-utils`, §3.13, D-475, PR #123); ST-2 ho gaya (`packages/frontend/icons`, §3.2, D-476, PR #124); ST-4 ho gaya (`packages/frontend/api-client`, §3.6, D-477, PR #125); charan 0 ke saare subtasks poore. Charan 1 ke ST-5 se ST-9 ka roop owner ne maana (D-498): teen PR, pehla ST-5 aur ST-6; ST-5 aur ST-6 ka code branch `feat/frontend-components-forms` pe (`packages/frontend/components` §3.3, `packages/frontend/forms` §3.5). Module [PROJECT_PLAN.md](../../PROJECT_PLAN.md) §3 ka `03-frontend-kit`; charan 0 se shuru, components apni pehli screen ke charan me (D-446). Progress: 16 / 44 points.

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

**ST-2 ka roop (owner ne maana, 2026-12-01; D-476):**

1. **Package:** `packages/frontend/icons` (`@beautinique/frontend-icons`, Public), `packages:create` se. React peer, runtime dependency koi nahi. `sideEffects: false` aur build me har icon ki apni file, taaki app ke bundle me sirf wahi icons aayein jo wo import kare (D-350 niyam 4).
2. **Naam matlab se, set se nahi:** `CloseIcon`, `ChevronDownIcon`, `ErrorIcon` (na ki `SolarCloseCircleLinear`). App ka code nahi jaanta ki icon kis set se aaya, to set ya icon badle to app nahi badalta. Har naam ke aakhir me `Icon`, taaki react-aria ke `Menu` jaise naamon se takraav na ho.
3. **Ek base component:** har icon `size` (16, 20, 24 ya 32; default 24, DS-7.1), `label` aur baaki SVG props (`className`, `ref`) leta hai. `label` na ho to `aria-hidden` aur `focusable="false"` (sajawati); `label` ho to `role="img"` aur `aria-label` (DS-7.2). Rang hamesha `currentColor`, stroke 1.5 px. Bahar ke props milte hain, overwrite nahi (CR-31). Akele icon wale button pe label ki type error (AC-FRONTEND-KIT-5) button ka kaam hai, ST-5 me.
4. **Icons ka data:** Iconify ke npm packages `@iconify-json/solar` (CC BY 4.0, 480 Design) aur `@iconify-json/lucide` (ISC), exact version pe (7 din purana, OPERATIONS §11 niyam 1), sirf devDependency: laptop aur CI pe, publish me nahi, runtime pe Iconify ki library ya API nahi (D-350). `@iconify/utils` nahi, kyunki wo apne saath packages install karne wala `@antfu/install-pkg` laata hai; icon ka data seedha JSON se padhna kaafi hai.
5. **Copy ki script** (`npm run icons:copy -w @beautinique/frontend-icons`): ek list (hamara naam aur source, jaise `solar:close-circle-linear`) se har icon ki `src/icons/<naam>.tsx` banati hai, jo git me commit hoti hai, taaki PR me har SVG dikhe. Script SVG ko asli XML parser (jsdom, repo me pehle se) se padhti hai aur **allowlist** se jaanchti hai: sirf drawing ke elements (`path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`, `g`) aur unke attributes. `<script>`, `<foreignObject>`, `<style>`, `style`, `on*`, `<a>`, `<image>`, `<use>`, animation ke elements, `href` ya `url(...)` aate hi script ruk jaati hai aur icon ka naam aur wajah batati hai (AC-FRONTEND-KIT-4). Component jaanche hue tree se JSX me banta hai, SVG ke string se nahi (`dangerouslySetInnerHTML` kabhi nahi). Sirf 24 ke grid wale icons; ghumaye ya palte alias (rotate, flip) nahi.
6. **Lucide ka stroke 1.5 px:** Lucide 2 px pe bana hai; script use 1.5 karti hai taaki Solar ke linear style se mile (DS-7.1). Ye badlav Credits ke notice me likha jaata hai.
7. **Credit aur license:** har set ka naam, author, link, license (SPDX), license ki link aur poora notice (Lucide ka ISC text uski copyright lines ke saath, uske GitHub repo ki LICENSE file se; Solar ka CC BY 4.0 attribution aur badlav ki line) package ke code me aur `THIRD_PARTY_NOTICES.md` me, aur CL-125 ki list me. Subpath `@beautinique/frontend-icons/credits` ka `IconCredits` component, jo Credits page (ST-7) jodega (DS-6.15). Sirf CC BY 4.0, MIT, ISC, Apache-2.0 aur CC0 (D-350); doosra license aate hi script ruk jaati hai.
8. **Pehli list (lagbhag 32 icons), charan 1 ke packages ke liye:** close, menu, chevron (upar, neeche, baayen, daayen), back, check, plus, minus, search, copy, refresh, external link, eye aur eye-off (password), info, success, warning, error (DS-2.7, DS-6.6, DS-8.8), sun, moon aur monitor (theme), home, user, settings, bell, sign out, offline (DS-6.8), help, mail (email ka OTP), lock, shield (step-up) aur key (authenticator). Solar me na mile to Lucide (D-350 niyam 1). Aage har screen apne icons isi script se jodti hai.
9. **Tests:** (a) jaanbujh ke kharab SVG (script, handler, bahar ki link, `style`, `foreignObject`, `url(https://...)`, `<use>`) aur galat license pe script ruke; (b) har commit hui icon file list me ho, aur list ke source se dobara banane pe hu-ba-hu wahi file bane (haath se badla SVG pakda jaaye); (c) har icon ka source, set ka credit aur license `@iconify-json` ke `info.json` se mile (AC-FRONTEND-KIT-4); (d) base component ki accessibility, size aur props ka milna; (e) ek icon import karne pe bundle me doosre icons ka data nahi (Vite ke asli build se).
10. **Lint (CR-26):** `configs/eslint` me naya block: `frontend/*/src` aur `packages/frontend/*/src` me JSX ka `<svg>` aur icon libraries (`lucide-react`, `@iconify/*`, `react-icons` jaise) ka import mana, sirf `frontend-icons` ko chhod ke.
11. **Playground:** saare icons chaaron sizes me, sajawati aur label wale roop, button ke andar, aur `IconCredits`; `PlaygroundShell` pe, `checkPlayground` se axe chaaron themes me (port 4312).
Code ka roop (ST-2, D-476): `packages/frontend/icons`, do exports. **`.`:** 34 icons (33 Solar ke linear style se, `offline` Lucide ke `wifi-off` se), har ek `src/icons/<naam>.tsx` me ek `createIcon` call; `IconProps` (`size` 16, 20, 24, 32; `label`; baaki SVG props aur `ref`), `ICON_SIZES`. `createIcon` export nahi, taaki naya icon sirf script se aaye (CR-26). Build `unbundle` se har icon ka apna module rakhta hai aur `sideEffects: false`. **`./credits`:** `IconCredits` (`headingLevel` 2 ya 3; har set ka author, license, badlav aur poora notice "License notice" ke andar), `ICON_SETS`, `ALLOWED_LICENSES`. **Copy:** `npm run icons:copy -w @beautinique/frontend-icons`; list `src/copy/icon-list.ts`, set ka data `@iconify-json/solar` 1.2.17 aur `@iconify-json/lucide` 1.2.160 se (devDependencies); script set ka credit `info.json` se milati hai, alias ke raaste icon dhoondhti hai (ghuma ya palta alias aur 24 ke grid se bahar wala nahi), jsdom ke DOMParser se strict XML padhti hai, allowlist (8 shapes, unki geometry, `fill` aur `stroke` sirf `none` ya `currentColor`, stroke sirf 1.5 px) se jaanchti hai, aur Prettier ke format me `src/icons/*.tsx`, `src/icons/index.ts` aur `THIRD_PARTY_NOTICES.md` likhti hai (list se bahar ki icon file hatati hai). Notices build pe `dist/THIRD_PARTY_NOTICES.md` me bhi jaate hain, kyunki `28-packages` ka `files` niyam sirf `dist` aur kuch files deta hai. **Lint:** `configs/eslint` ka block `beautinique/own-icons` (CR-26). **Tests:** 91 unit tests (kharab SVG ke 22 roop, credits aur `info.json`, commit hui files ka hu-ba-hu milna, accessibility, asli Vite build me sirf import hua icon), coverage statements 100%, branches 97.84%; browser me playground (port 4312) `checkPlayground` se aur har icon ka asli draw. Playground `npm run playground -w @beautinique/frontend-icons` (port 5174).

12. **Abhi nahi:** beauty ke apne icons (lipstick, swatch, dropper) aur logo (unki pehli screen ke saath, usi grid pe); sign-in ke brand logos (ST-8, providers ke official logos, D-436); wishlist ka bhara dil (Solar ka `bold` style, Customer ke charan me).


### 3.3 `frontend-components`

react-aria-components pe, styling sirf tokens se, har component ki playground aur test (DS-6.1). Banane ka tareeka shadcn jaisa: component ka code isi package me, Tailwind ke variants, aur khulna aur band hona `motion` se, motion ke presets `frontend-styles` se (D-473). [DESIGN.md](../../DESIGN.md) DS-6.2 ki list, jaise-jaise screens ko chahiye (§4 niyam 1). Loading, khaali halat aur pakka karne wale dialog DS-6.4, DS-6.5 aur DS-6.12 se. Bahar ke props `id`, `aria-describedby`, `className` aur event handlers ke saath milte hain, overwrite nahi (CR-31); focus ring kabhi bina apne style ke nahi hatta (CR-32).

**ST-5 ka roop (owner ne maana, 2026-12-11; D-498), ST-6 ke saath pehle PR me:**

1. **Package:** `packages/frontend/components` (`@beautinique/frontend-components`, Public), `packages:create` se, playground aur `tailwind.css` ke saath.
2. **Charan 1 ke 18 components (Q-444):** Button (primary, secondary, outline, ghost, destructive; height 36, 44, 48; loading pe chaudai wahi aur label padha jaaye), IconButton (label zaroori, AC-FRONTEND-KIT-5), Link, Badge, Tooltip, Divider; TextField, PasswordField, CodeInput; Dialog, Sheet (side), Popover, Menu, Toast; Skeleton, Spinner, ProgressBar aur Alert. Baaki DS-6.2 (jaise Select, Switch, Tabs, DescriptionList, DatePicker) pehle Master app ki screen me, phir yahan (CR-25).
3. **`UiProvider`:** motion ka `LazyMotion` (features ka alag chunk, jo pehli animation pe aata hai), app parivaar (`customer`, `partner`, `staff`) ka motion preset `frontend-styles` se, reduced motion pe `REDUCED_MOTION`, aur React Router ke links react-aria ke saath (app `navigate` aur `useHref` deta hai; package React Router pe tika nahi).
4. **Variants aur `className` (Q-445):** `tailwind-variants` aur `tailwind-merge`; merge ka config `frontend-styles` ke tokens se (rang, layers, durations, easings, sizes), aur ek test har token utility ka takraav jaanchta hai. Takraav pe bahar ki class jeetti hai, baaki dono rehti hain (CR-31).
5. **Mock screen (CR-25):** playground me Master ke dhaanche ki mock screen (header, sidebar, phone pe Sheet ka menu, account Menu, Toast, Alert, Skeleton) asli browser me; `20` ST-1 ise asli screen me lagata hai.

Code ka roop (ST-5, D-498): `packages/frontend/components` (version 2.0.0, kyunki registry pe naam pehle se tha aur `create` agle major se shuru karta hai), ek export `.` aur `tailwind.css`. Dependencies `react-aria-components` 1.23.0, `tailwind-variants` 4.1.0, `tailwind-merge` 3.7.3, `frontend-styles` aur `frontend-icons`; peer `motion` 14.14.0, React 19. **Merge:** `tailwind-variants` ka `lite` raasta (`createTV`, `createCN`) aur `tailwind-merge` ka `extendTailwindMerge(MERGE_CONFIG)`, to ek hi merge engine; `MERGE_CONFIG` me rang sirf semantic tokens (aur `transparent`, `current`, `inherit`), container, easings, `animate-shimmer`, `shadow-focus`, layers, durations, `px-gutter`, `py-section`, `focus-ring`, `bg-brand-gradient` aur `text-brand-gradient`; `focus-ring` outline ki classes se aur `text-brand-gradient` text ke rang se takrata hai. Exports `cn`, `tv` aur `MERGE_CONFIG`. **`UiProvider`** (`motion`, `navigate?`, `useHref?`): `MotionConfig`, `LazyMotion strict` jiske features (`domAnimation`) alag chunk me, reduced motion system aur `html[data-motion]` dono se (`useSyncExternalStore`), aur `navigate` mile to react-aria ka `RouterProvider`; provider ke bina preset `staff`. `useMotionPreset` aur `useReducedMotionWish`. **Components:** `Button` aur `IconButton` (`label` zaroori, `aria-label` prop nahi), `Link` (`target="_blank"` pe `noopener noreferrer` aur "Opens a new page"), `Badge` (chhe tone), `Divider`, `Spinner` (`label` ho to `role="status"`), `TextField`, `PasswordField` (`purpose` se `current-password` ya `new-password`, dikhao aur chhupao), `CodeInput` (6 ank, `one-time-code`, poora hone pe `onComplete`), `Dialog` (`role` `alertdialog` pe band karne ka button nahi aur bahar click se band nahi), `Sheet` (start, end, bottom), `Popover`, `Menu`, `MenuItem`, `MenuSection`, `MenuSeparator`, `Tooltip` aur `TooltipTrigger` (600 ms, band 300 ms), `Skeleton`, `ProgressBar`, `Alert` (`live` pe error aur warning `alert`, baaki `status`); `DialogTrigger`, `MenuTrigger` aur `SubmenuTrigger` react-aria se aage. Overlays `m.create` aur `AnimatePresence` se, preset `useMotionPreset` se; Dialog ka description `aria-describedby` se juda. **Toast:** react-aria ka toast abhi `UNSTABLE_` hai, to apni queue: `createToastQueue({ max })` (misaal 3; zyada pe pehle wo purana toast hatta hai jo waise bhi khud band hota), `ToastRegion` (`Notifications` naam ka hissa, error ke liye assertive aur baaki ke liye polite live region), samay 5 s, error aur action wale toast khud band nahi; hover ya focus pe samay rukta hai; `useToasts`. **`frontend-styles` me:** reduced motion pe `--animate-spin: none` bhi, taaki spinner ruke (DS-4.12). **Tests:** 65 unit tests (merge ka har token group, variants, `IconButton` pe label ke bina type error, fields, overlays ka khulna, band hona aur focus ka lautna, Menu, Tooltip, toast ki queue aur samay, provider aur reduced motion, Alert aur ProgressBar), coverage statements 98%, branches 89.65%, lines 100%; browser me playground (port 4314) ke 6 tests: dono pages pe `checkPlayground`, Dialog ka focus (Escape aur focus ka lautna), reduced motion pe Dialog turant aur bina hilne ke, phone (390 px) pe Sheet ka menu aur account Menu keyboard se, aur toast ka padha jaana aur keyboard se band hona. Playground `npm run playground -w @beautinique/frontend-components` (port 5176): har component ka gallery, app parivaar ka switch, aur `shell.html` pe Master ke dhaanche ki mock screen (top bar, Sheet ka nav, notifications, account Menu, staff ki list, lock ka alertdialog, invite Dialog, Skeleton aur toasts).

### 3.4 `frontend-commerce`

DS-6.3 ke commerce components: catalog (ProductCard, PriceBlock, ShadeSwatch, ShadePicker, ExpiryLine, PackInfo, IngredientsPanel, ClaimBadges, SellerBlock, ReturnLine, StockLabel, RatingStars), order aur checkout (DeliveryPromise, DeliveryFeeLine, OrderStatusBadge, OrderTimeline, DeliveryCodeCard, RefundStatus, PaymentTimer, AddressCard, ReviewCard), Delivery (StopCard, UpiQrPanel, ProofCapture, SyncStatus) aur Logistics (ScanInput, ScanResult). Kahan kya dikhe: [DESIGN.md](../../DESIGN.md) §9. Har app wale components (WakeScreen, IdleWarning, UpdateBanner, PausedBanner, OfflineBanner, PermissionDenied, ErrorState, DemoStrip) `frontend-app-shell` me, aur StepUpDialog `frontend-auth-ui` me (ARCHITECTURE §12).

### 3.5 `frontend-forms`

react-hook-form aur contract ka wahi zod schema (DS-6.11). Label hamesha dikhe, jaanch blur aur submit pe, lambe form me upar errors ki list, error pe bhara data saaf nahi, `autocomplete` sahi, paste aur password manager chalein (DS-8.8, DS-8.9).

**ST-6 (D-498):** ST-5 ke saath pehle PR me, `packages/frontend/forms` (`@beautinique/frontend-forms`, Public). Fields ST-5 ke TextField, PasswordField aur CodeInput pe. Playground me staff ke sign-in ki mock screen (email aur password, phir authenticator ka code; nakli jawab, server ki galti field ke paas aur form ke upar) asli browser me (CR-25); ST-8 ise asli routes se jodta hai.

Code ka roop (ST-6, D-498): `packages/frontend/forms`, ek export `.` aur `tailwind.css` (jo components ki `tailwind.css` bhi laata hai). Dependency `frontend-components`; peer `react-hook-form` 7.92.0, `zod` 4 aur `motion`. **Form:** `useZodForm({ schema, defaultValues })` react-hook-form ko `mode: 'onTouched'` (pehli jaanch blur pe, phir har badlav pe), `reValidateMode: 'onChange'` aur `shouldFocusError` ke saath chalata hai; `zodResolver` apna (zod ke issues path ke hisaab se, har field ka pehla sandesh, bina path wala `root` me, `issuesToErrors`). `Form` (`noValidate`, `FormProvider`) aur `SubmitButton` (submit ke dauraan loading). **Fields:** `TextFormField`, `PasswordFormField` aur `CodeFormField` ST-5 ke fields pe; har field `control` leta hai, to galat `name` compile nahi hota; `CodeFormField` ka `submitOnComplete` code poora hote hi form bhejta hai. **Server ki galti:** `applyServerErrors(form, { message, requestId?, fieldErrors? })` har field pe galti (pehli field pe focus) aur form ke upar sandesh aur "Ref" (`root.server`, `root.requestId`); agle submit pe react-hook-form inhe khud hatata hai. `FormError` form ke upar live Alert, `ErrorSummary` submit ke baad "Fix N problem(s) to continue" aur har galti ki link jo us field pe focus le jaati hai (DS-8.8). **Tests:** 14 unit tests (resolver, blur pe jaanch, typing pe dobara jaanch, submit pe pehli galat field pe focus, bhara data na mitna, server ki galti aur Ref, ErrorSummary ki link, code poora hone pe submit), coverage statements 98.66%, branches 89.09%, lines 98.48%; browser me playground (port 4315) ke 3 tests: `checkPlayground`, sign-in ke dono kadam nakli server ke saath, aur lambe form ki ErrorSummary. Playground `npm run playground -w @beautinique/frontend-forms` (port 5177): staff ke sign-in ki mock screen (email aur password, phir authenticator ka code ya recovery code; nakli server ki galtiyan) aur ek lamba form.

### 3.6 `frontend-api-client`

1. `shared-contracts` se typed client aur TanStack Query ki query keys ([ARCHITECTURE.md](../../ARCHITECTURE.md) §5 niyam 13).
2. Har call pe custom header (SR-030) aur `X-App-Version` (§5 niyam 5); polling aur background calls `X-Activity: background` ke saath (SR-094).
3. Retry sirf GET aur idempotency key wale calls pe, network ya 503 pe, backoff aur `Retry-After` ke saath, misaal 2 baar; baaki mutations pe apne aap retry nahi (§5 niyam 11).
4. Idempotency key UUIDv7, client banata hai (§10.1 niyam 4).
5. Error ka ek roop padh ke DS-6.6 ke UI ke liye taiyaar (code, message, `requestId`).

**ST-4 ka roop (owner ne maana, 2026-12-01; D-477):**

1. **Package:** `packages/frontend/api-client` (`@beautinique/frontend-api-client`; README me "Asal me: Private", D-445), `packages:create` se. Dependencies `axios` (CR-9), `@beautinique/shared-contracts` aur `@beautinique/shared-clock`; peer `@tanstack/react-query` aur `zod`, taaki app aur package ka ek hi QueryClient aur ek hi zod rahe. React ka koi hook ya component nahi (CR-25: hook pehle app me saabit hota hai); sirf client, query ke options aur helpers.
2. **Ek typed client:** `createApiClient({ app, appVersion, routes, refreshSession, onSessionEnd, onAppOutdated })`, andar `shared-contracts` ka `createClient` aur axios ka transport. Har route ka ek function; input aur jawab contract se typed, aur jawab route ke zod schema se jaancha jaata hai (CR-2). Routes app deta hai; package me koi route nahi. Asli routes apne modules ke saath aate hain (identity `08`, gateway `09`).
3. **`shared-contracts` me chhota jod** (minor version; kernel ka badlav, to badli lines pe mutation): (a) headers ke naam ek jagah: `APP_HEADER` (`X-Beautinique-App`, value `APPS` me se app ka naam; SR-030 ka custom header), `APP_VERSION_HEADER` (`X-App-Version`) aur `ACTIVITY_HEADER` (`X-Activity`, value `background`), taaki gateway (`09`) aur client ek hi naam padhein; (b) `RequestOptions` me `signal` aur `background`, jo transport tak pahunchein (TanStack Query ka `signal` call rok sake). Maujooda code waisa hi chalta hai.
4. **Axios ka setup:** ek instance; `baseURL` khaali, yani app ke apne host ka `/api/*` (Vercel ka rewrite, ARCHITECTURE §5 niyam 13); `allowAbsoluteUrls: false`, taaki koi poora URL doosre host pe na jaaye; cookies same origin se apne aap, JS me koi token nahi (SR-027); axios ka XSRF cookie wala feature band (CSRF custom header se, SR-030); har status transport ko milta hai aur jawab ka roop contracts padhta hai; timeout default 15 s, har call pe badal sakte hain (RT-47).
5. **Headers:** har call pe `X-Beautinique-App` aur `X-App-Version` (§5 niyam 5). `X-Activity: background` in pe (SR-094): (a) jis query ke paas pehle se data hai uska dobara aana (polling, window focus, invalidate ke baad); (b) `prefetch` helper; (c) session ka refresh. Pehla load aur har mutation user ka kaam ginta hai.
6. **Retry (§5 niyam 11, AC-FRONTEND-KIT-7):** sirf GET aur idempotency key wale routes, sirf network error, timeout ya 503 pe, 2 baar tak. Backoff misaal 0.5 s phir 1.5 s, thode jitter ke saath; `Retry-After` (seconds ya date) ho to wahi, par 10 s se zyada maange to retry nahi, error turant. 429 pe retry nahi (UI ulti ginti dikhata hai, DS-6.6). Retry sirf transport me; TanStack Query ka apna retry band, taaki do jagah retry na ho.
7. **Idempotency key:** UUIDv7 (§10.1 niyam 4), apna chhota function `crypto.getRandomValues` aur `shared-clock` se; `uuid` library nahi. Ek kaam ki ek key, uske saare retries me wahi; mutation ke options har `mutate` pe nayi key banate hain.
8. **Session (SR-028):** 401 pe (refresh route aur public routes chhod ke) client ek baar `refreshSession()` chalata hai; ek saath aaye kai 401 ek hi refresh ka intezaar karte hain. Refresh safal to wahi request ek baar dobara jaati hai (401 pe server ne kaam kiya hi nahi, to mutation ke liye bhi surakshit). Refresh fail ho to `onSessionEnd()` ek hi baar: app Zustand ke stores aur query cache saaf karke sign-in pe le jaata hai (SR-095, SR-021; ST-7). Refresh ka asli route identity (`08`) ke saath aata hai; tab tak config ka function aur fake se test.
9. **Errors ka ek roop (DS-6.6; AC-FRONTEND-KIT-8 ka data wala hissa):** server ka error `ApiError` (code, message, details, `requestId`); network, timeout aur roka gaya call apne codes se (`NETWORK_ERROR`, `TIMEOUT`, `ABORTED`); JSON ke bina 5xx (edge ya proxy ka) kabhi raw text me nahi, saada sandesh (RT-47). `toUiError(error)` DS-6.6 ke liye taiyaar roop deta hai: `kind` (validation, auth, forbidden, step-up, not-found, conflict, too-large, unprocessable, outdated, rate-limited, unavailable, offline, timeout, unknown), message, `requestId` ("Ref" ke liye), field ki galtiyan (400, 422), `retryAfterSeconds` (429, 503) aur `canRetry` (sirf GET aur key wale kaam). 426 pe `onAppOutdated()` (UpdateBanner ST-7 me).
10. **TanStack Query:** query key `[service, routeId, input]`, to `['commerce']` se poori service aur route id se ek route invalidate hota hai. `api.<route>.query(input)` aur `api.<route>.mutation()` TanStack ke `queryOptions` aur `mutationOptions` dete hain (`signal` aage jaata hai). `createQueryClient()` ke defaults: retry band (niyam 6), `staleTime` misaal 30 s (data ke hisaab se badla jaata hai, DS-10.11), polling sirf dikhte tab pe (`refetchIntervalInBackground: false`, §5 niyam 7), cache kabhi persist nahi (SR-095). `resetApiState(queryClient)` sign-out aur account badalne pe.
11. **`/wake` ki ping (§5 niyam 14):** `wakeServer(url)` bhi isi package me (seedha Render pe, bina cookie aur custom header ke; jaagne ka parda ST-7 me), taaki app ka har HTTP isi package se ho aur lint me koi chhoot na rahe.
12. **Lint (CR-27):** `configs/eslint` me naya block `beautinique/own-api-client`: `frontend/*/src` aur `packages/frontend/*/src` me `axios` ka import aur `fetch`, `XMLHttpRequest`, `WebSocket` aur `EventSource` (§5 niyam 7) mana, sirf `frontend-api-client` aur tests chhod ke; galat misaal ka test (RT-43 jaisa).
13. **Tests:** Vitest me asli axios ek local HTTP server (`127.0.0.1`) ke saamne: dono headers; retry ke saare raaste (GET, key wala POST, bina key ka POST, 500 aur 503, `Retry-After` seconds, date aur bahut lamba); timeout aur abort; paanch ek saath aaye 401 pe ek hi refresh; refresh fail pe ek hi `onSessionEnd`; 426; JSON ke bina 502; galat jawab pe schema ki galti; query keys ka sthir rehna; background header; UUIDv7 ka roop (version 7, variant aur samay ka kram); har status pe `toUiError`. Mutation sirf `shared-contracts` ki badli lines pe (TASK §7).
14. **Playground** (`npm run playground -w @beautinique/frontend-api-client`, port 5175; browser jaanch 4313): nakli server (Vite ka middleware, dev aur preview dono me) aur har raaste ka button: 200, 401 phir refresh, 503 phir 200, 429, 426, timeout, network band, JSON ke bina 502. Page pe bheje gaye headers, retry ki ginti aur `toUiError` ka nateeja dikhta hai. Playwright asli Chromium (axios ka XHR raasta) me yahi raaste aur `checkPlayground` se axe chalata hai.
15. **Naye packages, OPERATIONS §11 niyam 2 ka review:** `axios` 1.21.1 (MIT, 2026-11-09; dependencies `follow-redirects`, `form-data`, `proxy-from-env` aur `https-proxy-agent` sirf Node ke liye, browser ke bundle me nahi); `@tanstack/react-query` aur `@tanstack/query-core` 5.108.4 (MIT, 2026-11-23, aur koi dependency nahi). Dono me install script nahi aur dono 7 din se purane (niyam 1); PR se pehle `npm audit`.
Code ka roop (ST-4, D-477): `packages/frontend/api-client`, ek export `.`. **Client:** `createApiClient({ app, appVersion, routes, refreshRoute?, onSessionEnd?, onAppOutdated?, timeoutMs?, baseUrl?, clock? })`, har route ka ek function (`api.getOrder(input, { signal, background, timeoutMs, idempotencyKey })`) aur uske `query(input)`, `mutation()`, `key(input)`, `routeKey` aur `route`; `serviceKey(service)`. `createQueryClient()` (retry band, `staleTime` 30 s, chhupe tab me polling band), `prefetch` (background), `resetApiState`, `toUiError(error, route?)`, `newIdempotencyKey(clock?)` (UUIDv7), `wakeServer(url)`, `ApiError` aur `CLIENT_ERRORS` (`NETWORK_ERROR`, `TIMEOUT`, `ABORTED`, status 0). **Transport:** axios ka ek instance (`allowAbsoluteUrls: false`, XSRF band, `maxRedirects: 0`, JSON apna padhna), har call pe `X-Beautinique-App` aur `X-App-Version`; retry sirf GET aur key wale calls pe, network, timeout ya 503 pe, 2 baar, backoff 0.5 aur 1.5 s (jitter) ya 10 s tak ka `Retry-After`; 401 pe ek hi refresh (`refreshRoute`, background), phir wahi request ek baar; jis call ka 401 kisi poore hue refresh ke baad aaye, wo usi refresh ka nateeja leti hai; refresh ka 401 ya 403 hi session khatam karta hai (`onSessionEnd` ek baar); 426 pe `onAppOutdated` ek baar. **`shared-contracts` me:** headers ke naam, `RequestOptions` ke `signal`, `background` aur `timeoutMs`, `TransportContext`, aur `ApiError.retryAfterSeconds`. **Lint:** `configs/eslint` ke blocks `beautinique/own-api-client` aur `beautinique/own-api-client-imports` (CR-27). **Tests:** 86 unit tests, asli axios ek local HTTP server ke saamne (headers, retry ke saare raaste, timeout, abort, paanch 401 pe ek refresh, session ka ant, 426, JSON ke bina 502, query keys, background header, UUIDv7, har status pe `toUiError`), coverage 100%; contracts ke 122 tests (coverage 100%) aur badli lines pe mutation (17 mare, 0 bache); browser me playground (port 4313) ke 12 tests: `checkPlayground` aur nakli API ke 11 raaste, axios ke XHR raaste se. Playground `npm run playground -w @beautinique/frontend-api-client` (port 5175).

16. **Abhi nahi:** React hooks aur components (CR-25, pehle app me); error ki UI aur UpdateBanner (ST-7); step-up ka dialog aur dobara bhejna (ST-8); identity ka asli refresh route (`08`); Delivery app ka offline sync (uske charan me); upload ki progress (media ke charan me); Zustand ke stores (har app ke apne).

### 3.7 `frontend-authz`

Permission ke hisaab se nav, buttons aur route guards; faisla hamesha server ka ([ARCHITECTURE.md](../../ARCHITECTURE.md) §11 niyam 7, CR-29).

**ST-9 (D-498):** ST-7 ke saath doosre PR me. Permissions props se aati hain (CR-25); asli source identity ka session route (§3.9), jise app ST-8 ke baad jodta hai. Faisla har call pe server ka; app sirf chhupata hai.

### 3.8 `frontend-app-shell`

1. Layout aur nav, app parivaar ke hisaab se ([DESIGN.md](../../DESIGN.md) §5).
2. Jaagne ka parda: `/wake` seedha Render pe, jawab se pehle koi API call nahi, 1.5 second ke baad WakeScreen, 150 second pe "Try again", aur jaagne ke baad background ping (DS-6.9, D-349, [ARCHITECTURE.md](../../ARCHITECTURE.md) §5 niyam 14).
3. Errors ka map (DS-6.6), rukawat ke sandesh (DS-6.7), offline (DS-6.8), staff ka IdleWarning (DS-6.10), UpdateBanner (426).
4. Har route ka title "<Page> · <App>", route badalne pe focus `h1` pe, "Skip to content", aur madad ka ek hi raasta (DS-8.4, DS-8.7, DS-8.10).
5. Credits page aur DemoStrip (DS-6.15, DS-9.14).

**ST-7 (D-498):** ST-9 ke saath doosre PR me.

### 3.9 `frontend-auth-ui`

Sign-up, sign-in ke teen raaste (D-021), authenticator, recovery codes, StepUpDialog (DS-10.2); sign-in ki screen pe app ka naam aur host (DS-5.10); jawab aur password ke sandesh DS-10.3 aur DS-10.4 se.

**ST-8 ka roop (owner ne maana, 2026-12-11; D-498), teesre PR me:**

1. **Charan 1 me sirf staff ke raaste (Q-447):** sign-in ke do kadam (password, phir authenticator ya recovery code), pehli baar setup (setup token se password, authenticator ka QR aur pehla code, recovery codes ek baar dikhana aur "I saved them" ke baad aage), password reset (email ka code aur authenticator), StepUpDialog (DS-10.2), naye recovery codes, sign-out aur session.
2. **Session (Q-446):** identity ka naya route `GET /api/v1/identity/me` (id `identity.session.current`): account id, email, app, us app ki permissions (grants ke roles se, har naam ek baar), `stepUpUntil`, aur session ka bina kaam wala aur aakhri samay; permission `identity.session.read` (scope `self`, authenticator nahi), har role me. Isi PR me identity ka handler aur test, aur `shared-contracts` ka minor badlav. App jaagne ke baad pehli call yahi; 401 pe client ka refresh, wo bhi fail to sign-in (D-477). Jawab sirf memory me (TanStack Query). Path `/api/v1/identity/session` nahi, kyunki wo refresh cookie ka path hai (SR-028).
3. **Authenticator ka QR (Q-448):** `qrcode.react` ka `QRCodeSVG`, sirf setup ki screen ke alag chunk me; saath me secret chaar-chaar akshar ke group me copy button ke saath, phone pe "Open in authenticator app" (`otpauth://`), aur QR ka text alternative.
4. **Aage:** seller ka sign-up aur sign-in ST-17 (charan 4, identity ST-7 ke saath); customer ka sign-up (18+ aur consents) aur sign-in ke teen raaste ST-18 (charan 7, identity ST-8 aur ST-9 ke saath).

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
| ST-2  | `frontend-icons`: copy ki script, license ki jaanch aur credit                         | 0      | M (2)  | Ho gaya |
| ST-3  | `frontend-test-utils`, playground ka dhaancha aur axe                                  | 0      | M (2)  | Ho gaya |
| ST-4  | `frontend-api-client`                                                                  | 0      | M (2)  | Ho gaya |
| ST-5  | `frontend-components`: sign-in aur Master ke dhaanche ke bunyadi components            | 1      | L (4)  | Ho gaya |
| ST-6  | `frontend-forms`                                                                       | 1      | M (2)  | Ho gaya |
| ST-7  | `frontend-app-shell`                                                                   | 1      | L (4)  | Baaki |
| ST-8  | `frontend-auth-ui`: staff ke raaste aur session (D-498)                                | 1      | L (4)  | Baaki |
| ST-9  | `frontend-authz`                                                                       | 1      | S (1)  | Baaki |
| ST-10 | `frontend-pwa`: service worker, install aur push                                       | 2      | M (2)  | Baaki |
| ST-11 | `frontend-data-table` aur staff ki lists ke components                                 | 3      | M (2)  | Baaki |
| ST-12 | `frontend-commerce`: catalog ke components                                             | 5      | L (4)  | Baaki |
| ST-13 | `frontend-maps`                                                                        | 7      | M (2)  | Baaki |
| ST-14 | `frontend-commerce`: cart, checkout aur order ke components                            | 8      | M (2)  | Baaki |
| ST-15 | `frontend-commerce`: Delivery aur Logistics ke components                              | 9      | M (2)  | Baaki |
| ST-16 | `frontend-commerce` aur `frontend-components`: return, refund aur review ke components | 10     | M (2)  | Baaki |
| ST-17 | `frontend-auth-ui`: seller ka sign-up aur sign-in (D-498)                              | 4      | S (1)  | Baaki |
| ST-18 | `frontend-auth-ui`: customer ka sign-up (18+ aur consents) aur sign-in ke teen raaste (D-498) | 7 | M (2)  | Baaki |
|       | **Kul**                                                                                |        | **44** |       |

## Change log

| Version          | Date       | Badlav                                                                                                  |
| ---------------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| v1.0.0 se v1.0.1 | 2026-11-22 | Module 03 ka pehla spec, 13 packages, 16 subtasks (D-446) aur criteria ki link (D-449); code abhi nahi. |
| v1.1.1 se v1.1.13 | 2026-12-01 | Premium aur poori tarah animated UI: motion ke presets, `3xl` 1920, shadcn jaisa tareeka aur naye viewports (D-473). ST-1 ka roop owner ne maana aur code (D-474), 4 / 41. Hover, subtle, `neutral` tone, gradient aur `overlay` ke tokens (D-474). ST-1 merge (PR #122); ST-3 ka roop owner ne maana (§3.13, D-475). ST-3 ka code (§3.13, D-475), 6 / 41. ST-3 merge (PR #123). ST-2 ka roop owner ne maana (§3.2, D-476). ST-2 ka code (§3.2, D-476), 8 / 41. ST-2 merge (PR #124). ST-4 ka roop owner ne maana (§3.6, D-477). ST-4 ka code (§3.6, D-477), 10 / 41. PR #125 ki CI ka race fix (§3.6). ST-4 merge (PR #125). |
| v1.1.14 | 2026-12-04 | ST-2: Lucide ka set 1.2.160 (Dependabot ki pehli run, D-490); sirf `offline` ki header line badli. |
| v1.1.15 se v1.1.16 | 2026-12-11 | ST-5 se ST-9 ka roop owner ne maana (D-498): teen PR, ST-5 ke 18 components aur mock screens, variants aur merge, session ka route, ST-8 me sirf staff ke raaste aur naye ST-17, ST-18 (44 points), QR. ST-5 aur ST-6 ka code ka roop (`frontend-components` aur `frontend-forms`), 16 / 44. |
