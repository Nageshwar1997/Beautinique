# @beautinique/frontend-components

The base components of every Beautinique app, on react-aria-components with Tailwind variants and motion.

## Install

```sh
npm install @beautinique/frontend-components
```

Import the package's Tailwind CSS in every app and playground that shows its components, or the classes are dropped (docs/RULES.md CR-33):

```css
@import '@beautinique/frontend-components/tailwind.css';
```

## Usage

```ts
import { PACKAGE_NAME } from '@beautinique/frontend-components';
```

The date pickers are also on an entry of their own. An app that imports them from it, in a lazy page, keeps the calendar out of its first load:

```ts
import { DateRangePicker, todayInIndia } from '@beautinique/frontend-components/date-picker';
```

## API

- `PACKAGE_NAME`: the name of this package. Replace it with the real API.

## Visibility

Write here whether this package should really be private or public for security, and why (docs/RULES.md CR-36). Every package is published publicly; this is only to understand it.
