// A class that makes no CSS does nothing, and no tool says so: the design system takes Tailwind's own
// colors, shadows, sizes and containers away (docs/DESIGN.md DS-2.1), so `max-w-xl` or `shadow-inner`
// is written, reads right and is not there. This check gives every class of the frontend's sources to
// Tailwind with the design system, as its Vite plugin does.
import { globSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { compile } from 'tailwindcss';
import ts from 'typescript';

import { buildThemeCss } from '../../../packages/frontend/styles/src/build/css.ts';
import { SEMANTIC_TOKENS } from '../../../packages/frontend/styles/src/tokens/themes.ts';

/** Where classes are written: the packages with their playgrounds, and the apps. */
const SOURCES = [
  'packages/frontend/*/{src,playground}/**/*.{ts,tsx}',
  'frontend/*/src/**/*.{ts,tsx}',
];

/** Marks for `group-*` and `peer-*` of other elements: no CSS of their own. */
const MARKER = /^(?:group|peer)(?:\/|$)/;

/** Classes that make no CSS on purpose, each in its one file. */
export const NO_CSS_ON_PURPOSE: Readonly<Record<string, string>> = {
  // `cn()` drops the Link's own brand color for it; the gradient under it then gives the color.
  'text-gradient-foreground': 'packages/frontend/app-shell/src/errors.tsx',
};

/** The brand gradient, and a text in a color of the themes; both also behind a variant. */
const GRADIENT = /(?:^|:)bg-brand-gradient$/;
const TEXT_COLOR = new RegExp(`(?:^|:)text-(?:${SEMANTIC_TOKENS.join('|')})(?:/|$)`);

export interface WrittenClass {
  name: string;
  file: string;
  line: number;
}

/** Whether a class makes CSS, asked of Tailwind with the design system and every package's CSS. */
export async function classCheck(root: string): Promise<(name: string) => boolean> {
  const packages = globSync('packages/frontend/*/tailwind.css', { cwd: root });
  const input = ['tailwindcss', ...packages.map((file) => join(root, file))];
  const tailwind = await compile(input.map((id) => `@import '${id}';`).join('\n'), {
    base: root,
    loadStylesheet: (id, base) => {
      const path =
        id === 'tailwindcss' ? join(root, 'node_modules/tailwindcss/index.css') : resolve(base, id);
      // The design system's CSS from its source, so that no build is needed first.
      const content = id === './dist/theme.css' ? buildThemeCss() : readFileSync(path, 'utf8');
      return Promise.resolve({ path, base: dirname(path), content });
    },
  });
  const known = new Map<string, boolean>();
  let css = tailwind.build([]);
  return (name) => {
    const seen = known.get(name);
    if (seen !== undefined) return seen;
    // `build` adds to what it was given before: the CSS grows only by a class that makes some.
    const next = tailwind.build([name]);
    const makes = next !== css;
    css = next;
    known.set(name, makes);
    return makes;
  };
}

interface Source {
  file: string;
  node: ts.SourceFile;
  /** The file's own constants, by name, and which of them it gives to others. */
  constants: ReadonlyMap<string, ts.Expression>;
  exported: ReadonlySet<string>;
}

function sourceOf(file: string, text: string): Source {
  const script = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const node = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, script);
  const constants = new Map<string, ts.Expression>();
  const exported = new Set<string>();
  for (const statement of node.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const given = statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
    for (const { name, initializer } of statement.declarationList.declarations) {
      if (!ts.isIdentifier(name) || initializer === undefined) continue;
      constants.set(name.text, initializer);
      if (given === true) exported.add(name.text);
    }
  }
  return { file, node, constants, exported };
}

/** `cn(...)` and `tv(...)`: all they are given are classes. */
const isClassCall = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  /^(?:cn|tv)$/.test(node.expression.text);

/** `className`, `class`, or a part's own, such as `bodyClassName`. */
const isClassProp = (name: string): boolean => /^class$|[cC]lassName$/.test(name);

/** The choices of `tv()` that are no classes: `{ size: 'md' }`. */
const isChoice = (name: string): boolean => /^(?:defaultVariants|compoundVariants)$/.test(name);

/**
 * Every class written in the files, one list for each text: in a `className`, in `cn()` and in
 * `tv()`, and in the constants those use, also from another file. A class put together from parts
 * (`w-${size}`) is left out.
 */
function classTexts(files: Readonly<Record<string, string>>): WrittenClass[][] {
  const sources = Object.entries(files).map(([file, text]) => sourceOf(file, text));
  const elsewhere = new Map<string, Source>();
  for (const source of sources) {
    for (const name of source.exported) elsewhere.set(name, source);
  }
  const found = new Map<ts.Node, WrittenClass[]>();
  const taken = new Set<ts.Expression>();

  /** Takes the words of a text; one that touches an expression of its template is only a part. */
  const words = (
    source: Source,
    node: ts.Node,
    text: string,
    open = { start: false, end: false },
  ) => {
    if (found.has(node)) return;
    const line = source.node.getLineAndCharacterOfPosition(node.getStart(source.node)).line + 1;
    const names = text.split(/\s+/);
    if (open.start) names.shift();
    if (open.end) names.pop();
    found.set(
      node,
      names.filter((name) => name !== '').map((name) => ({ name, file: source.file, line })),
    );
  };

  /** What an expression can give, as classes. */
  const take = (source: Source, node: ts.Node): void => {
    if (ts.isStringLiteralLike(node)) {
      words(source, node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      words(source, node.head, node.head.text, { start: false, end: true });
      for (const { expression, literal } of node.templateSpans) {
        take(source, expression);
        words(source, literal, literal.text, { start: true, end: ts.isTemplateMiddle(literal) });
      }
    } else if (ts.isConditionalExpression(node)) {
      take(source, node.whenTrue);
      take(source, node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.kind;
      const both = [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken];
      if (both.includes(operator)) take(source, node.left);
      if ([...both, ts.SyntaxKind.AmpersandAmpersandToken].includes(operator)) {
        take(source, node.right);
      }
    } else if (ts.isArrayLiteralExpression(node)) {
      for (const each of node.elements) take(source, each);
    } else if (ts.isObjectLiteralExpression(node)) {
      for (const each of node.properties) {
        if (ts.isPropertyAssignment(each) && !isChoice(each.name.getText(source.node))) {
          take(source, each.initializer);
        }
      }
    } else if (ts.isIdentifier(node)) {
      const home = source.constants.has(node.text) ? source : elsewhere.get(node.text);
      const value = home?.constants.get(node.text);
      if (home !== undefined && value !== undefined && !taken.has(value)) {
        taken.add(value);
        take(home, value);
      }
    } else if (
      ts.isElementAccessExpression(node) ||
      ts.isPropertyAccessExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isParenthesizedExpression(node) ||
      ts.isJsxExpression(node) ||
      ts.isSpreadElement(node)
    ) {
      if (node.expression !== undefined) take(source, node.expression);
    } else if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
      take(source, node.body);
    }
  };

  for (const source of sources) {
    const visit = (node: ts.Node): void => {
      if (isClassCall(node)) {
        for (const argument of node.arguments) take(source, argument);
      } else if (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) {
        if (node.initializer !== undefined && isClassProp(node.name.getText(source.node))) {
          take(source, node.initializer);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source.node);
  }
  return [...found.values()];
}

/** Every class written in the files, with its place. */
export const writtenClasses = (files: Readonly<Record<string, string>>): WrittenClass[] =>
  classTexts(files).flat();

/** The frontend's sources, by path. */
export const frontendSources = (root: string): Record<string, string> =>
  Object.fromEntries(
    globSync(SOURCES, { cwd: root }).map((file) => [
      file.replaceAll('\\', '/'),
      readFileSync(join(root, file), 'utf8'),
    ]),
  );

/**
 * Every text color written beside the brand gradient. The gradient brings its own, white in every
 * theme (DS-2.11): the one of another fill takes it away, and is dark on it in the dark theme.
 */
export function gradientTextProblems(files: Readonly<Record<string, string>>): string[] {
  return classTexts(files)
    .filter((classes) => classes.some(({ name }) => GRADIENT.test(name)))
    .flatMap((classes) => classes.filter(({ name }) => TEXT_COLOR.test(name)))
    .map(({ name, file, line }) => `${file}:${String(line)}: ${name} on the brand gradient`);
}

/** Every class of the frontend's sources that makes no CSS, with its place. */
export async function emptyClassProblems(root: string): Promise<string[]> {
  const files = frontendSources(root);
  const makesCss = await classCheck(root);
  return writtenClasses(files)
    .filter(
      ({ name, file }) => !MARKER.test(name) && NO_CSS_ON_PURPOSE[name] !== file && !makesCss(name),
    )
    .map(({ name, file, line }) => `${file}:${String(line)}: ${name} makes no CSS`);
}
