// @ts-check
// The shared ESLint flat config. A workspace uses it as is through the root eslint.config.js (ESLint
// looks for the config from each file's folder upwards), or adds its own rules in its own
// eslint.config.js with `defineConfig(base, { ... })`. Formatting is Prettier's job, so the rules
// that would fight it are switched off last.
import { resolve } from 'node:path';

import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const ROOT = resolve(import.meta.dirname, '../..');

const SOURCE_FILES = '*.{js,mjs,cjs,ts,mts,cts,tsx}';
const CLOCK_MESSAGE =
  'Take "now" from the injected Clock (@beautinique/shared-clock), not from the real clock (RULES RT-13).';
const NOT_TEST_FILES = ['**/*.{test,spec}.*', '**/test/**', '**/tests/**', '**/__tests__/**'];

/** @type {{ selector: string, message: string }[]} */
const CLOCK_SYNTAX = [
  { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: CLOCK_MESSAGE },
  // `Date()` without `new` gives the current time as a string.
  { selector: "CallExpression[callee.name='Date']", message: CLOCK_MESSAGE },
];

// DS-4.10 (AC-FRONTEND-KIT-2, D-474): a color or a layer comes from a design token. Caught: a
// Tailwind class with its own color (`bg-[#fff]`, `text-[rgb(...)]`), a numbered z-index (`z-10`,
// `z-[5]`) in any string, and a color or z-index written into a `style` prop.
const TOKEN_MESSAGE =
  'Use a design token (@beautinique/frontend-styles): a color class like bg-brand or a layer like z-modal, not a raw color or z-index (DESIGN DS-4.10).';
const COLOR_UTILITIES =
  'bg|text|border|border-[trblxyse]|ring|ring-offset|outline|fill|stroke|from|via|to|shadow|inset-shadow|drop-shadow|text-shadow|decoration|accent|caret|divide|placeholder';
const RAW_COLOR = `(^|[\\s:!])-?(${COLOR_UTILITIES})-\\[(#|rgba?\\(|hsla?\\(|hwb\\(|lab\\(|lch\\(|oklab\\(|oklch\\(|color\\()`;
const RAW_LAYER = '(^|[\\s:!])-?z-(\\d|\\[)';
const STYLE_COLORS =
  'color|background|backgroundColor|borderColor|outlineColor|textDecorationColor|fill|stroke';
const STYLE_KEYWORDS = 'inherit|currentColor|transparent';

/** @type {{ selector: string, message: string }[]} */
const DESIGN_TOKEN_SYNTAX = [
  ...[RAW_COLOR, RAW_LAYER].flatMap((pattern) => [
    { selector: `Literal[value=/${pattern}/]`, message: TOKEN_MESSAGE },
    { selector: `TemplateElement[value.raw=/${pattern}/]`, message: TOKEN_MESSAGE },
  ]),
  {
    selector: `JSXAttribute[name.name='style'] Property[key.name=/^(${STYLE_COLORS})$/][value.type='Literal']:not([value.value=/^(${STYLE_KEYWORDS})$/])`,
    message: TOKEN_MESSAGE,
  },
  {
    selector: "JSXAttribute[name.name='style'] Property[key.name='zIndex'][value.type='Literal']",
    message: TOKEN_MESSAGE,
  },
];

// DS-4.11 (D-505 rule 8): `popLayout` takes a leaving child out of the layout with a `<style>` that
// motion writes into the page. The live CSP blocks it, so nothing pops, and the app reports each
// block as an error of its own.
/** @type {{ selector: string, message: string }[]} */
const MOTION_SYNTAX = [
  {
    selector:
      "JSXOpeningElement[name.name='AnimatePresence'] > JSXAttribute[name.name='mode'] Literal[value='popLayout']",
    message:
      'Leave out mode="popLayout": it needs an inline <style>, which the CSP of the apps blocks (DESIGN DS-4.11, D-505 rule 8).',
  },
];

// CR-26 (DS-7.1, D-476): an icon comes only from @beautinique/frontend-icons, the one package that
// draws SVG and reads the icon sets: no `<svg>` written in a component and no icon library.
const ICON_MESSAGE =
  'Use an icon from @beautinique/frontend-icons (add it with its copy script), not an SVG drawn here or an icon library (RULES CR-26).';

/** @type {{ selector: string, message: string }[]} */
const ICON_SYNTAX = [{ selector: "JSXOpeningElement[name.name='svg']", message: ICON_MESSAGE }];

const ICON_LIBRARIES = [
  'lucide-react',
  'lucide-react/*',
  'react-icons',
  'react-icons/*',
  '@iconify/*',
  '@iconify-json/*',
  '@iconify-icons/*',
  '@heroicons/*',
  '@phosphor-icons/*',
  '@tabler/icons*',
  '@radix-ui/react-icons',
  '@mui/icons-material',
  '@mui/icons-material/*',
  '@fortawesome/*',
  '@solar-icons/*',
];

// CR-27 (D-477): the frontend calls the API only through @beautinique/frontend-api-client, its one
// typed client with the app's headers, retry and session: no HTTP client of its own, and no fetch,
// XMLHttpRequest, beacon or open connection (WebSocket, EventSource; ARCHITECTURE §5 rule 7).
const API_MESSAGE =
  'Call the API through @beautinique/frontend-api-client (its typed client and query keys), not with axios, fetch or another HTTP client here (RULES CR-27).';

const HTTP_LIBRARIES = [
  'axios',
  'axios/*',
  'ky',
  'ofetch',
  'redaxios',
  'superagent',
  'got',
  'undici',
  'node-fetch',
  'cross-fetch',
  'isomorphic-fetch',
  'whatwg-fetch',
];

const HTTP_NAMES = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];

/** @type {{ name: string, message: string }[]} */
const HTTP_GLOBALS = HTTP_NAMES.map((name) => ({ name, message: API_MESSAGE }));

/** @type {{ object: string, property: string, message: string }[]} */
const HTTP_PROPERTIES = [
  ...['window', 'globalThis', 'self'].flatMap((object) =>
    HTTP_NAMES.map((property) => ({ object, property, message: API_MESSAGE })),
  ),
  { object: 'navigator', property: 'sendBeacon', message: API_MESSAGE },
];

const CLOCK_PROPERTIES = [{ object: 'Date', property: 'now', message: CLOCK_MESSAGE }];

// CR-13: another service's package, except its facade entry (`@beautinique/service-logs/facade`), and
// a path into another workspace's code (`../../logs/src/grants.ts`), as an import or as `import()`.
const SERVICE_WALL_MESSAGE =
  'A service reaches another only through its facade: import @beautinique/service-<name>/facade, never the service itself (docs/RULES.md CR-13, SR-071).';
const OTHER_SERVICE = '^@beautinique/service-[a-z-]+(?:/(?!facade$).*)?$';
const OTHER_FOLDER = '^(?:\\.\\./)+(?:[a-z-]+/)+(?:src|dist|bin)/';
const SERVICE_WALL = [OTHER_SERVICE, OTHER_FOLDER];

/** @type {{ selector: string, message: string }[]} */
const SERVICE_WALL_SYNTAX = SERVICE_WALL.map((regex) => ({
  // A selector's regex ends at its first bare `/`.
  selector: `ImportExpression[source.value=/${regex.replaceAll('/', '\\/')}/]`,
  message: SERVICE_WALL_MESSAGE,
}));

export default defineConfig(
  {
    name: 'beautinique/ignores',
    // backups/ holds the live databases' backups (D-013): never linted or read.
    ignores: ['**/dist/', '**/build/', '**/coverage/', '**/.turbo/', '**/fixtures/', 'backups/'],
  },
  {
    name: 'beautinique/javascript',
    files: ['**/*.{js,mjs,cjs,ts,mts,cts,tsx}'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
  },
  {
    // The kit/ of a skill runs in a browser page or its workers, not in Node.
    name: 'beautinique/skill-browser-code',
    files: ['.claude/skills/*/kit/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    // Type-aware rules: floating promises, unsafe `any` and wrong awaits are bugs a type check alone
    // lets through. Every TypeScript file belongs to the tsconfig.json nearest to it.
    name: 'beautinique/typescript',
    files: ['**/*.{ts,mts,cts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: ROOT,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
    },
  },
  {
    // RT-13 (D-470): the source of packages, services and apps takes "now" only from the injected
    // clock, so every time rule can be tested at any moment. The clock package itself, tests and the
    // repository's tools (scripts/, never matched here) read the real clock.
    name: 'beautinique/injected-clock',
    files: [
      `packages/*/*/src/**/${SOURCE_FILES}`,
      `backend/*/src/**/${SOURCE_FILES}`,
      `frontend/*/src/**/${SOURCE_FILES}`,
    ],
    ignores: ['packages/shared/clock/**', ...NOT_TEST_FILES],
    rules: {
      // A call, a reference and a destructured `now` alike.
      'no-restricted-properties': ['error', ...CLOCK_PROPERTIES],
      'no-restricted-syntax': ['error', ...CLOCK_SYNTAX],
    },
  },
  {
    // DS-4.10 and DS-4.11 for the frontend's source. A later block replaces a rule's whole list, so
    // this one carries the clock's syntax rules too.
    name: 'beautinique/design-tokens',
    files: [`packages/frontend/*/src/**/${SOURCE_FILES}`, `frontend/*/src/**/${SOURCE_FILES}`],
    ignores: NOT_TEST_FILES,
    rules: {
      'no-restricted-syntax': ['error', ...CLOCK_SYNTAX, ...DESIGN_TOKEN_SYNTAX, ...MOTION_SYNTAX],
    },
  },
  {
    // CR-26 for the frontend's source, except the icons package itself. A later block replaces a
    // rule's whole list, so this one carries the clock's, the tokens' and motion's syntax rules too.
    name: 'beautinique/own-icons',
    files: [`packages/frontend/*/src/**/${SOURCE_FILES}`, `frontend/*/src/**/${SOURCE_FILES}`],
    ignores: ['packages/frontend/icons/**', ...NOT_TEST_FILES],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...CLOCK_SYNTAX,
        ...DESIGN_TOKEN_SYNTAX,
        ...MOTION_SYNTAX,
        ...ICON_SYNTAX,
      ],
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ICON_LIBRARIES, message: ICON_MESSAGE }] },
      ],
    },
  },
  {
    // CR-27 for the frontend's source, except the API client itself. A later block replaces a
    // rule's whole list, so this one carries the clock's `Date.now` too.
    name: 'beautinique/own-api-client',
    files: [`packages/frontend/*/src/**/${SOURCE_FILES}`, `frontend/*/src/**/${SOURCE_FILES}`],
    ignores: ['packages/frontend/api-client/**', ...NOT_TEST_FILES],
    rules: {
      'no-restricted-globals': ['error', ...HTTP_GLOBALS],
      'no-restricted-properties': ['error', ...CLOCK_PROPERTIES, ...HTTP_PROPERTIES],
    },
  },
  {
    // The imports of CR-27, through typescript-eslint's own rule, so the icons' list of the core
    // rule stays as it is (the icons package keeps no import rule). Frontend source is TypeScript
    // (RULES CR-1).
    name: 'beautinique/own-api-client-imports',
    files: [
      `packages/frontend/*/src/**/*.{ts,mts,cts,tsx}`,
      `frontend/*/src/**/*.{ts,mts,cts,tsx}`,
    ],
    ignores: ['packages/frontend/api-client/**', ...NOT_TEST_FILES],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [{ group: HTTP_LIBRARIES, message: API_MESSAGE }] },
      ],
    },
  },
  {
    // CR-13 (SR-071, D-479): a backend service reaches another only through its facade, so no service
    // leans on another's insides. The gateway is the composition root and joins the whole services.
    // A later block replaces a rule's whole list, so this one carries the clock's syntax rules too.
    name: 'beautinique/service-wall',
    files: [`backend/*/src/**/${SOURCE_FILES}`],
    ignores: ['backend/gateway/**', ...NOT_TEST_FILES],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: SERVICE_WALL.map((regex) => ({ regex, message: SERVICE_WALL_MESSAGE })) },
      ],
      'no-restricted-syntax': ['error', ...CLOCK_SYNTAX, ...SERVICE_WALL_SYNTAX],
    },
  },
  prettier,
);
