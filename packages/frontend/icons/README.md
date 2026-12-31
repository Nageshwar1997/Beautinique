# @beautinique/frontend-icons

The icon components of Beautinique, copied from open icon sets, with their credits and licenses.

## Install

```sh
npm install @beautinique/frontend-icons
```

Peer dependency: `react` 19.

Import the package's Tailwind CSS in every app and playground that shows its credits or the logo's mark, or their classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-icons/tailwind.css';
```

## Usage

```tsx
import { CloseIcon, SuccessIcon } from '@beautinique/frontend-icons';

// Next to its own words, an icon is decorative and hidden from screen readers.
<p className="flex items-center gap-1.5 text-success-subtle-foreground">
  <SuccessIcon size={16} /> Order placed
</p>;

// Alone, it carries a label and becomes an image with that name.
<CloseIcon label="Close" className="text-foreground-muted" />;
```

Every icon draws on a 24 px grid in `currentColor` with a 1.5 px stroke (Solar's linear style), so a text class colors it. Each icon is its own module and the package has no side effects, so an app bundles only the icons it imports.

## API

- `.`: one component per icon, named by what it means: `BackIcon`, `CalendarIcon`, `CartIcon`, `CheckIcon`, `ChevronDownIcon`, `ChevronLeftIcon`, `ChevronRightIcon`, `ChevronUpIcon`, `CloseIcon`, `CopyIcon`, `DeliveryIcon`, `ErrorIcon`, `ExternalLinkIcon`, `EyeIcon`, `EyeOffIcon`, `HelpIcon`, `HomeIcon`, `InfoIcon`, `KeyIcon`, `LockIcon`, `MailIcon`, `MapIcon`, `MapPointIcon`, `MenuIcon`, `MinusIcon`, `MonitorIcon`, `MoonIcon`, `NotificationsIcon`, `OfflineIcon`, `OrdersIcon`, `PlusIcon`, `RefreshIcon`, `SearchIcon`, `SecurityIcon`, `SettingsIcon`, `SignOutIcon`, `SmartphoneIcon`, `SuccessIcon`, `SunIcon`, `UserIcon`, `WalletIcon` and `WarningIcon`. Each takes `IconProps`:
  - `size`: 16, 20, 24 or 32 (px); 24 by default.
  - `label`: what a standalone icon means; it gives `role="img"` and `aria-label`. Without it the icon gets `aria-hidden` and `focusable="false"`.
  - any other SVG prop (`className`, `id`, `ref`, handlers), passed through. The drawing's own props (`viewBox`, `fill`, `stroke`, `strokeWidth`, size and accessibility attributes) are not taken.
  - `ICON_SIZES`, and the types `IconProps`, `IconSize` and `IconComponent`.
- `BrandMark` (`className?`), also from `.`: the mark of Beautinique's logo for a header, 34 px high, the letter in the theme's text color and the hair and petals in the brand's (docs/DESIGN.md DS-7.3). It is decorative; the words beside it, or its link's label, are its name. It is our own drawing, so it needs no credit.
- `./credits`: `IconCredits` (the icons' part of an app's Credits page: every set's author, license, changes and full license notice; `headingLevel` 2 or 3), `ICON_SETS`, `ALLOWED_LICENSES` and their types.

## Adding an icon

Icons come only from this package (docs/RULES.md CR-26); a lint rule refuses an `<svg>` drawn in a component and any icon library in frontend code.

1. Find the icon on icones.js.org: Solar's linear style first, then Lucide (docs/DESIGN.md DS-7.1). A new set needs its credit in `src/credits/sets.ts` first, under CC BY 4.0, MIT, ISC, Apache-2.0 or CC0 only.
2. Add our name and its source to `src/copy/icon-list.ts`, like `{ name: 'heart', source: 'solar:heart-linear' }`.
3. Run `npm run icons:copy -w @beautinique/frontend-icons`. It reads the set from `@iconify-json/<set>` (a devDependency at an exact version), checks the SVG and writes `src/icons/<name>.tsx`, `src/icons/index.ts` and `THIRD_PARTY_NOTICES.md`.
4. Review the diff and commit it.

The copy script parses each SVG as strict XML and keeps only what an allowlist names: the shapes `g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline` and `polygon`, their geometry, `fill` and `stroke` of `none` or `currentColor`, and the 1.5 px stroke (Lucide's 2 px is drawn at 1.5). A script, an event handler, a style, a link, `url(...)`, text or any other element stops the copy with the icon's name and the reason. Only icons on the 24 px grid, not turned or flipped by an alias, are taken. The component is written from the checked shapes, never from the SVG's text.

## Licenses

The package's own code is MIT ([LICENSE](LICENSE)). The icons are under their sets' licenses: Solar by 480 Design (CC BY 4.0) and Lucide (ISC, with Feather's MIT); every notice is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (published as `dist/THIRD_PARTY_NOTICES.md`), in the credits module, and on each app's Credits page through `IconCredits`.

## Development

`npm test` checks the component (accessibility, sizes, props), every refused SVG trick, the sets' credits against their `info.json`, that every committed icon file is exactly what the list copies, and, with a real Vite build, that importing one icon bundles that icon only. `npm run test:browser` runs the playground (every icon, its sizes, buttons and the credits) through `checkPlayground` in a real browser. `npm run playground` serves it on port 5174.

## Visibility

Public. Icons and their credits are what every app shows; nothing in them is private.
