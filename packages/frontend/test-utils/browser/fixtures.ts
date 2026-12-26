// Pages that keep or break one rule each, to show that checkPlayground() catches what it should.
// Served by Playwright itself (page.route), with plain CSS that follows the theme attributes.

const BASE_STYLE = `
  :root { color-scheme: light; background: #ffffff; color: #1c1619; font: 16px/1.5 system-ui, sans-serif; }
  :root[data-theme='dark'] { color-scheme: dark; background: #1c1619; color: #fdf8f5; }
  body { margin: 0; }
  header, footer { background: Canvas; padding: 12px 16px; }
  main { padding: 16px; }
  a, button { color: inherit; font: inherit; }
  button { background: transparent; border: 2px solid currentColor; border-radius: 6px; padding: 10px 14px; }
  :focus-visible { outline: 3px solid currentColor; outline-offset: 2px; }
  .bar { position: fixed; inset: auto 0 0 0; height: 80px; background: Canvas; border-top: 2px solid currentColor; }
  .spinner { width: 24px; height: 24px; border: 3px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
`;

function page(title: string, body: string, style = ''): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>${BASE_STYLE}${style}</style>
  </head>
  <body>${body}</body>
</html>`;
}

const BUTTONS = Array.from(
  { length: 24 },
  (_, index) => `<p><button type="button">Action ${String(index + 1)}</button></p>`,
).join('');

/** Keeps every rule: room kept for the fixed bar, and the spinner stops with reduced motion. */
const good = page(
  'Every rule kept',
  `<header><a href="#main">Skip to content</a></header>
   <main id="main"><h1>Every rule kept</h1><div class="spinner" aria-hidden="true"></div>${BUTTONS}</main>
   <div class="bar"></div>`,
  `html { scroll-padding-bottom: 96px; }
   main { padding-bottom: 112px; }
   @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }`,
);

const lowContrast = page(
  'Low contrast',
  `<main><h1>Low contrast</h1><p style="color: #9a9a9a">Grey text on white and on black alike.</p></main>`,
  `:root[data-theme='dark'] p { color: #4a4a4a !important; }`,
);

const unnamedButton = page(
  'A button without a name',
  `<main><h1>A button without a name</h1>
   <button type="button"><svg width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6" /></svg></button></main>`,
);

const tooWide = page(
  'Too wide',
  `<main><h1>Too wide</h1><div style="width: 400px">A box of 400 px.</div></main>`,
);

/** Too wide for a phone, on a page that clips: it does not scroll, so the end of it is lost. */
const cutOff = page(
  'Cut off',
  `<main><h1>Cut off</h1>
   <button type="button" style="width: 400px">Send it</button>
   <p style="width: 40px">Unbreakable${'word'.repeat(12)}</p>
   <p style="margin-left: -200px">Lost on the left</p>
   <p class="line">A line that is longer than any phone is wide, and ends in dots as it is meant to</p>
   <div style="overflow-x: auto" tabindex="0"><p style="width: 900px">A table in a box of its own that scrolls</p></div>
   <p style="margin-left: -400px" aria-hidden="true">Only a picture</p>
   <span class="sr-only">Only for screen readers, and longer than the box of one pixel it is in</span></main>`,
  `main { overflow: hidden; }
   .line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
   .sr-only { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }`,
);

const focusUnderBar = page(
  'Focus under the bar',
  `<main id="main"><h1>Focus under the bar</h1>${BUTTONS}</main><div class="bar"></div>`,
  `main { padding-bottom: 112px; }`,
);

const endlessSpinner = page(
  'An endless spinner',
  `<main><h1>An endless spinner</h1><div class="spinner" aria-hidden="true"></div></main>`,
);

/** An app that starts: a spinner at its load event, then a page that is too wide. */
const late = page(
  'Too wide, later',
  `<main><p>Starting up</p></main>
   <script>
     setTimeout(() => {
       document.querySelector('main').innerHTML =
         '<h1>Too wide, later</h1><div style="width: 400px">A box of 400 px.</div>';
     }, 400);
   </script>`,
);

/** A page whose script failed, with everything else in order. */
const throws = page(
  'A script that throws',
  `<main><h1>A script that throws</h1></main><script>throw new Error('no such thing');</script>`,
);

/** A page that never came: a broken import leaves the root of an app empty. */
const white = page('Nothing at all', `<div id="root"></div>`);

export const FIXTURES: Readonly<Record<string, string>> = {
  '/good': good,
  '/low-contrast': lowContrast,
  '/unnamed-button': unnamedButton,
  '/too-wide': tooWide,
  '/cut-off': cutOff,
  '/focus-under-bar': focusUnderBar,
  '/endless-spinner': endlessSpinner,
  '/late': late,
  '/throws': throws,
  '/white': white,
};

export const FIXTURE_ORIGIN = 'https://fixtures.test';
