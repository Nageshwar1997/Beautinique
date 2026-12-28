# @beautinique/frontend-test-utils

Test helpers, the shared playground shell and the real browser accessibility check of every Beautinique frontend package.

## Install

```sh
npm install --save-dev @beautinique/frontend-test-utils
```

Peer dependencies: `react` and `react-dom` 19, `vitest` 5 and `@playwright/test` 1.65.

## Component tests (Vitest)

Run component tests in jsdom with the setup file, which adds jest-dom's matchers (`toBeInTheDocument` and the rest) and empties the document after every test:

```ts
// vitest.config.ts
import { mergeConfig } from 'vitest/config';

export default mergeConfig(baseConfig, {
  test: { environment: 'jsdom', setupFiles: ['@beautinique/frontend-test-utils/vitest-setup'] },
});
```

```tsx
import { renderUi } from '@beautinique/frontend-test-utils';

const { user } = renderUi(<SaveButton />);
await user.click(screen.getByRole('button', { name: 'Save' }));
```

## A client that answers from the test

`fakeApiClient(routes, replies)` makes the client of `@beautinique/frontend-api-client` for these routes with no network: each route answers with its reply, `inputs(name)` gives what it was called with, and `reply(name, reply)` changes its answer. It is an entry of its own, so a playground can use it too:

```tsx
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';

const fake = fakeApiClient(ROUTES, { list: () => ({ items: [] }) });
const client = fake.client as AppClient;
```

A call of a route with no reply fails with the route's name.

## A change that is on its way

`heldReply()` is an answer that waits until the test calls its `fail(error)`. `expectDialogHeld` uses it to check that an open dialog stays while its change is on its way, through Escape, "Close" and "Cancel": the failure must find its form.

```tsx
import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';

const held = heldReply();
fake.reply('save', held.reply);
// The test opens the dialog and fills its form in, then:
await expectDialogHeld({ user, name: 'Edit the hub', send: 'Save', held, error });
```

## The playground shell

Every frontend package's playground is built with `PlaygroundShell`: a top bar with Light, Dark and System, High contrast and Reduce motion, a "Skip to content" link, and links to the playground's other pages. It sets `data-theme`, `data-contrast="more"` and `data-motion="reduce"` on `<html>`, the attributes `@beautinique/frontend-styles` reads.

```tsx
import {
  PlaygroundSection,
  PlaygroundShell,
  usePlaygroundSettings,
} from '@beautinique/frontend-test-utils/playground';

<PlaygroundShell title="@beautinique/frontend-forms" links={[{ href: '/', label: 'Fields' }]}>
  <h1>Fields</h1>
  <PlaygroundSection title="Text field">…</PlaygroundSection>
</PlaygroundShell>;
```

`layout="full"` gives the content the whole screen (a page mock). `usePlaygroundSettings()` gives a demo the settings; `reducedMotion` is the switch or the system's setting, for `motionPreset()` of `frontend-styles`.

The shell's classes are the design system's tokens, so the playground imports both Tailwind files (docs/RULES.md CR-33):

```css
@import 'tailwindcss';
@import '@beautinique/frontend-styles/tailwind.css';
@import '@beautinique/frontend-test-utils/tailwind.css';
@source '../src';
```

## The browser check (Playwright)

`npm run test:browser` in a package builds its playground, serves it with `vite preview` and runs the specs in `browser/` in Playwright's own Chromium (D-475):

```ts
// playwright.config.ts: one port per package, so packages run side by side
import { playgroundConfig } from '@beautinique/frontend-test-utils/browser';

export default playgroundConfig({ port: 4312 });
```

```ts
// browser/playground.spec.ts
import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

test('the playground passes', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});
```

`checkPlayground(page, path)` returns every problem as a sentence; an empty list passes:

- **The page is there**: after every load it waits for the page's `h1`; without one within 10 seconds that is the one problem, since nothing is wrong on an empty page. An error that a script of the page throws is a problem too.
- **axe** (AC-FRONTEND-KIT-1, RULES RT-27): WCAG 2.2 AA tags, at 390 and 1280 px, in light, dark and both high contrast themes; any serious or critical violation fails. axe runs with reduced motion, so it sees the page at rest.
- **Reflow** (RT-28): no sideways scroll at 320, 360, 390, 768, 1024, 1280, 1440 and 1920 px, and no text or control cut off at a side by a part of the page that clips. `inspectCutOff` is that second half on its own, for a state that the page shows only after some steps: `await page.evaluate(inspectCutOff)`.
- **Focus** (DS-8.3): Tab through the page at 390 and 1280 px; focus must never be covered whole by a sticky or fixed element.
- **Reduced motion** (DS-4.12): with `prefers-reduced-motion: reduce`, no animation may still be running.

The first run on a laptop needs the browser once: `npx playwright install --only-shell chromium`.

## API

- `.`: `renderUi(ui, options)`, Testing Library's `render` with a `user-event` session as `user`; `heldReply()` and `expectDialogHeld(options)`.
- `./vitest-setup`: the setup file for Vitest: jest-dom's matchers, an empty document after every test, `showModal()` and `close()` of `<dialog>` and a `scrollIntoView()` that does nothing, which jsdom does not have, and a wait (`waitFor`, `findBy...`) that ends only after React's next turn.
- `./playground`: `PlaygroundShell`, `PlaygroundSection`, `usePlaygroundSettings`, `applyDocumentSettings`, and their types.
- `./browser`: `checkPlayground` (its `ready` option waits, after every load, until an app shows the page to check, in place of its `h1`), `playgroundConfig`, `VIEWPORTS`, `CHECK_VIEWPORTS`, `THEMES`, `AXE_TAGS`, and their types.

## Development

`npm test` runs the component tests (jsdom). `npm run test:browser` proves the check itself: a page that keeps every rule passes, and pages that each break one rule (low contrast, a button without a name, a page wider than 320 px, focus under a fixed bar, an endless animation, a script that throws, nothing on the page) fail on that rule. The playground (`npm run playground`) shows the shell and imports `@beautinique/frontend-styles/tailwind.css` from the workspace; this package does not depend on it, because `frontend-styles` uses this package for its own playground.

## Visibility

Public. Test helpers and a playground shell hold nothing private; every frontend package and app uses them in the open.
