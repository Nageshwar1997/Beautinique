import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

import ts from 'typescript';

import type { KernelPackage } from './kernel.ts';

/**
 * A call of a test file that runs outside its tests and reaches the package's own code: while
 * Vitest collects the file (at its top, in a `describe` outside its tests and hooks, or in the table
 * of an `it.each`), or in a `beforeAll` or an `afterAll`. A change in that code that makes the call
 * throw stops the file, or skips its tests: an error outside the tests, which the mutation run counts
 * as a runtime error, not as caught (docs/LESSONS.md §6, D-472). Such a call belongs in the test, or
 * in a `beforeEach`, where the throw fails a test.
 */
export interface OutsideTestCall {
  /** The test file, from the repository root. */
  file: string;
  line: number;
  /** The first line of the call. */
  text: string;
}

// The calls whose callback runs outside the tests, once for the file: like a `describe`'s, its
// body is looked at.
const OUTSIDE = new Set(['describe', 'beforeAll', 'afterAll']);
// The calls whose callback runs in a test: a throw there fails the test.
const IN_A_TEST = new Set(['it', 'test', 'beforeEach', 'afterEach']);

/** What a module brings in and declares, as far as reaching the package's code goes. */
interface ModuleFacts {
  /** The value imports from the package's `src`. */
  fromSrc: Set<string>;
  /** The value imports from another file of the package's tests: its path and the name there. */
  fromTests: Map<string, { path: string; name: string }>;
  /** Its functions by name, with whether each is `async`. */
  functions: Map<string, { body: ts.Node; async: boolean }>;
  /** The names of its functions that reach the package's code, at any depth. */
  reaching: Set<string>;
}

/** The calls of the test files of the given packages that reach their code outside the tests. */
export function outsideTestCalls(
  root: string,
  packages: readonly KernelPackage[],
): OutsideTestCall[] {
  return packages.flatMap((pkg) => {
    const tests = join(root, pkg.dir, 'test');
    if (!existsSync(tests)) return [];
    const analysis = new PackageAnalysis(join(root, pkg.dir, 'src'));
    return readdirSync(tests, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.test.ts'))
      .sort()
      .flatMap((file) =>
        analysis
          .outsideTestCalls(join(tests, file))
          .map((call) => ({ ...call, file: `${pkg.dir}/test/${file.replaceAll('\\', '/')}` })),
      );
  });
}

class PackageAnalysis {
  readonly #src: string;
  readonly #modules = new Map<string, ModuleFacts>();

  constructor(src: string) {
    this.#src = resolve(src);
  }

  outsideTestCalls(path: string): Omit<OutsideTestCall, 'file'>[] {
    const source = parse(path);
    const facts = this.#facts(path, source);
    const found: Omit<OutsideTestCall, 'file'>[] = [];

    const visit = (node: ts.Node): void => {
      if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const callee = leftmost(node.expression);
        const args = node.arguments ?? [];
        if (callee !== undefined && (OUTSIDE.has(callee) || IN_A_TEST.has(callee))) {
          // Its title and its table are collected; its callback's body is looked at when it runs
          // outside the tests.
          visitCallee(node.expression);
          for (const arg of args) {
            if (!ts.isArrowFunction(arg) && !ts.isFunctionExpression(arg)) visit(arg);
            else if (OUTSIDE.has(callee)) ts.forEachChild(arg.body, visit);
          }
          return;
        }
        if (this.#reaches(node, callee, facts, args)) {
          const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
          found.push({ line: line + 1, text: node.getText(source).split('\n')[0] ?? '' });
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    // `describe.skipIf(…)(…)` and `it.each(…)(…)`: the calls in the chain are collected too.
    const visitCallee = (expression: ts.Expression): void => {
      if (ts.isCallExpression(expression)) {
        visitCallee(expression.expression);
        for (const arg of expression.arguments) visit(arg);
      } else if (ts.isPropertyAccessExpression(expression)) {
        visitCallee(expression.expression);
      }
    };

    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement)) visit(statement);
    }
    return found;
  }

  // A call reaches the package's code when it calls it, or a function of the tests that does, or
  // gives it a value of it (not in a callback, which may run later, in a test). A call of an
  // `async` function of the tests that is not awaited only makes a promise: what it throws is the
  // promise's error, which a test can await.
  #reaches(
    node: ts.CallExpression | ts.NewExpression,
    callee: string | undefined,
    facts: ModuleFacts,
    args: readonly ts.Expression[],
  ): boolean {
    if (callee !== undefined) {
      const promiseOnly =
        ts.isIdentifier(node.expression) &&
        !ts.isAwaitExpression(node.parent) &&
        this.#isAsync(callee, facts);
      if (!promiseOnly && this.#nameReaches(callee, facts)) return true;
    }
    return args.some((arg) => references(arg, (name) => facts.fromSrc.has(name), false));
  }

  #isAsync(name: string, facts: ModuleFacts): boolean {
    const imported = facts.fromTests.get(name);
    if (imported === undefined) return facts.functions.get(name)?.async === true;
    return this.#facts(imported.path).functions.get(imported.name)?.async === true;
  }

  #nameReaches(name: string, facts: ModuleFacts): boolean {
    if (facts.fromSrc.has(name) || facts.reaching.has(name)) return true;
    const imported = facts.fromTests.get(name);
    if (imported === undefined) return false;
    return this.#facts(imported.path).reaching.has(imported.name);
  }

  #facts(path: string, parsed?: ts.SourceFile): ModuleFacts {
    const known = this.#modules.get(path);
    if (known !== undefined) return known;
    const facts: ModuleFacts = {
      fromSrc: new Set(),
      fromTests: new Map(),
      functions: new Map(),
      reaching: new Set(),
    };
    // Kept before its imports are followed, so a cycle of imports ends.
    this.#modules.set(path, facts);
    if (!existsSync(path) || !statSync(path).isFile()) return facts;
    const source = parsed ?? parse(path);

    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
        continue;
      }
      const target = this.#resolve(path, statement.moduleSpecifier.text);
      const clause = statement.importClause;
      if (
        target === undefined ||
        clause === undefined ||
        clause.phaseModifier === ts.SyntaxKind.TypeKeyword
      ) {
        continue;
      }
      const names: { local: string; imported: string }[] = [];
      if (clause.name !== undefined) names.push({ local: clause.name.text, imported: 'default' });
      const bindings = clause.namedBindings;
      if (bindings !== undefined && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          if (element.isTypeOnly) continue;
          const imported = (element.propertyName ?? element.name).text;
          names.push({ local: element.name.text, imported });
        }
      } else if (bindings !== undefined) {
        names.push({ local: bindings.name.text, imported: '*' });
      }
      for (const { local, imported } of names) {
        if (this.#inSrc(target)) facts.fromSrc.add(local);
        else facts.fromTests.set(local, { path: target, name: imported });
      }
    }

    const declare = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node) && node.name !== undefined && node.body !== undefined) {
        facts.functions.set(node.name.text, { body: node.body, async: isAsync(node) });
      } else if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer !== undefined &&
        (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
      ) {
        facts.functions.set(node.name.text, {
          body: node.initializer.body,
          async: isAsync(node.initializer),
        });
      }
      ts.forEachChild(node, declare);
    };
    declare(source);

    // A function reaches the package's code when its body names it, or names a function that does.
    for (let grew = true; grew;) {
      grew = false;
      for (const [name, { body }] of facts.functions) {
        if (facts.reaching.has(name)) continue;
        if (references(body, (used) => used !== name && this.#nameReaches(used, facts), true)) {
          facts.reaching.add(name);
          grew = true;
        }
      }
    }
    return facts;
  }

  // The file an import names, when it is one of the package's own (a relative path).
  #resolve(from: string, specifier: string): string | undefined {
    if (!specifier.startsWith('.')) return undefined;
    const path = resolve(dirname(from), specifier);
    return existsSync(path) || !existsSync(`${path}.ts`) ? path : `${path}.ts`;
  }

  #inSrc(path: string): boolean {
    const inside = relative(this.#src, path);
    return inside !== '' && !inside.startsWith('..') && !isAbsolute(inside);
  }
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
}

function isAsync(node: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression): boolean {
  return node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword) ?? false;
}

// The name at the start of a callee: `describe` of `describe.skipIf(x)`, `kit` of `kit.route`.
function leftmost(expression: ts.Expression): string | undefined {
  let current = expression;
  while (ts.isPropertyAccessExpression(current) || ts.isCallExpression(current)) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current.text : undefined;
}

// Whether the code names a value that `matches`: a name it reads, not a type, not a property's
// own name (`x.name`, `{ name: … }`) and not a name it declares; in the functions inside it too,
// or not.
function references(
  node: ts.Node,
  matches: (name: string) => boolean,
  intoFunctions: boolean,
): boolean {
  let found = false;
  const visit = (child: ts.Node): void => {
    if (found || ts.isTypeNode(child)) return;
    if (!intoFunctions && ts.isFunctionLike(child)) return;
    if (ts.isIdentifier(child) && isRead(child) && matches(child.text)) {
      found = true;
      return;
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

function isRead(identifier: ts.Identifier): boolean {
  const parent = identifier.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === identifier;
  if (ts.isPropertyAssignment(parent) || ts.isBindingElement(parent)) {
    return parent.initializer === identifier;
  }
  if (
    ts.isVariableDeclaration(parent) ||
    ts.isParameter(parent) ||
    ts.isFunctionDeclaration(parent) ||
    ts.isMethodDeclaration(parent)
  ) {
    return parent.name !== identifier;
  }
  return true;
}
