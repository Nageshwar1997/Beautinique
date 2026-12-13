// Each app's first load against its budget (DS-10.9, D-506): what the build's `index.html` asks for
// before the first paint (its scripts, their `modulepreload` and the stylesheets), gzip'd. A lazy
// chunk comes with its own page and does not count; that is where code only some pages need goes.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { APP_HOSTING, appsIn, type AppFamily } from './vercel-config.ts';

/** A kB as Vite prints it: 1000 bytes. */
export const KB = 1000;

export interface Budget {
  /** Gzip'd bytes of the first load's JavaScript. */
  js: number;
  /** Gzip'd bytes of its stylesheets. */
  css: number;
}

/** DS-10.9 (D-506): Customer is on phones; staff and partner apps start from the shared frame. */
export const BUNDLE_BUDGETS: Readonly<Record<AppFamily, Budget>> = Object.freeze({
  customer: { js: 170 * KB, css: 30 * KB },
  partner: { js: 350 * KB, css: 30 * KB },
  staff: { js: 350 * KB, css: 30 * KB },
});

export interface FirstLoad {
  /** The files of `<script src>` and `<link rel="modulepreload">`, each once, in order. */
  scripts: string[];
  /** The files of `<link rel="stylesheet">`, each once, in order. */
  styles: string[];
}

const TAG = /<(script|link)\b([^>]*)>/gi;
const ATTRIBUTE = /([a-z-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi;

function attributesOf(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of text.matchAll(ATTRIBUTE)) {
    const name = (match[1] ?? '').toLowerCase();
    found.set(name, match[2] ?? match[3] ?? match[4] ?? '');
  }
  return found;
}

/** What a build's `index.html` asks for before the first paint; an inline script is no file. */
export function firstLoadOf(html: string): FirstLoad {
  const scripts = new Set<string>();
  const styles = new Set<string>();
  for (const match of html.matchAll(TAG)) {
    const attributes = attributesOf(match[2] ?? '');
    if ((match[1] ?? '').toLowerCase() === 'script') {
      const src = attributes.get('src') ?? '';
      if (src !== '') scripts.add(src);
      continue;
    }
    const href = attributes.get('href') ?? '';
    const rel = new Set((attributes.get('rel') ?? '').toLowerCase().split(/\s+/));
    if (href === '') continue;
    if (rel.has('modulepreload')) scripts.add(href);
    else if (rel.has('stylesheet')) styles.add(href);
  }
  return { scripts: [...scripts], styles: [...styles] };
}

export const kbText = (bytes: number): string => `${(bytes / KB).toFixed(1)} kB`;

export interface BundleReport {
  app: string;
  family: AppFamily;
  /** Gzip'd bytes of the first load. */
  js: number;
  css: number;
  budget: Budget;
  /** Empty while the app is within its budget. */
  problems: string[];
}

/** The first load of one app's build in `dist`, and what is wrong with it. */
export function bundleReportOf(app: string, dist: string): BundleReport {
  const hosting = APP_HOSTING[app];
  if (hosting === undefined) throw new Error(`${app} is not an app of APP_HOSTING`);
  const budget = BUNDLE_BUDGETS[hosting.family];
  const report: BundleReport = { app, family: hosting.family, js: 0, css: 0, budget, problems: [] };
  const index = join(dist, 'index.html');
  if (!existsSync(index)) {
    report.problems.push(`${app}: no build at ${index} (run npm run build first)`);
    return report;
  }
  const { scripts, styles } = firstLoadOf(readFileSync(index, 'utf8'));
  const sizeOf = (path: string): number => {
    // The build's own files only: a path from its root, never another host or a step out.
    const local = path.split(/[?#]/)[0] ?? '';
    if (!local.startsWith('/') || local.startsWith('//') || local.split('/').includes('..')) {
      report.problems.push(`${app}: index.html asks for ${path}, which is not a file of the build`);
      return 0;
    }
    const file = join(dist, local.slice(1));
    if (!existsSync(file)) {
      report.problems.push(`${app}: index.html asks for ${path}, which the build does not have`);
      return 0;
    }
    // zlib at its default level: within about 1% of the size Vite prints (its own gzip).
    return gzipSync(readFileSync(file)).length;
  };
  if (scripts.length === 0) report.problems.push(`${app}: index.html asks for no script`);
  for (const path of scripts) report.js += sizeOf(path);
  for (const path of styles) report.css += sizeOf(path);
  const advice = "load what only some pages need with the route's lazy";
  if (report.js > budget.js) {
    report.problems.push(
      `${app}: first-load JS ${kbText(report.js)} is over its budget of ${kbText(budget.js)} (DS-10.9, D-506): ${advice}`,
    );
  }
  if (report.css > budget.css) {
    report.problems.push(
      `${app}: first-load CSS ${kbText(report.css)} is over its budget of ${kbText(budget.css)} (DS-10.9)`,
    );
  }
  return report;
}

/** Every app folder's build, `frontend/<app>/dist`. */
export function bundleReports(root: string): BundleReport[] {
  return appsIn(root).map((app) => bundleReportOf(app, join(root, 'frontend', app, 'dist')));
}
