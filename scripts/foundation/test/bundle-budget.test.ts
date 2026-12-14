import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterEach, describe, expect, test } from 'vitest';

import {
  BUNDLE_BUDGETS,
  KB,
  bundleReportOf,
  bundleReports,
  firstLoadOf,
  kbText,
} from '../src/bundle-budget.ts';
import { ROOT } from '../src/constants/paths.ts';

describe('the first load of each app against its budget (DS-10.9, D-506)', () => {
  test('the budgets are the ones docs/DESIGN.md DS-10.9 gives', () => {
    const design = readFileSync(join(ROOT, 'docs/DESIGN.md'), 'utf8');
    const rule = design.split('\n').find((line) => line.includes('**DS-10.9 Bundle ke budget**'));
    expect(rule).toContain(`Customer JS ${String(BUNDLE_BUDGETS.customer.js / KB)} KB`);
    expect(rule).toContain(`staff aur partner apps JS ${String(BUNDLE_BUDGETS.staff.js / KB)} KB`);
    expect(rule).toContain(`CSS ${String(BUNDLE_BUDGETS.staff.css / KB)} KB`);
    expect(BUNDLE_BUDGETS.partner).toEqual(BUNDLE_BUDGETS.staff);
    expect(BUNDLE_BUDGETS.customer.css).toBe(BUNDLE_BUDGETS.staff.css);
  });

  test('what index.html asks for before the first paint: scripts, their preloads, stylesheets', () => {
    const html = `<!doctype html><html><head>
      <script>document.documentElement.dataset.theme = 'dark'</script>
      <script type="module" crossorigin src="/assets/index-a.js"></script>
      <link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
      <LINK REL='modulepreload' HREF='/assets/vendor-b.js'>
      <link rel="stylesheet" crossorigin href="/assets/index-c.css">
      <link rel="icon" href="/favicon.svg">
      <link rel="preload" as="font" href="/assets/font.woff2">
    </head><body><div id="root"></div></body></html>`;
    expect(firstLoadOf(html)).toEqual({
      scripts: ['/assets/index-a.js', '/assets/vendor-b.js'],
      styles: ['/assets/index-c.css'],
    });
  });

  test('kB as Vite prints them', () => {
    expect(kbText(305_247)).toBe('305.2 kB');
    expect(kbText(350 * KB)).toBe('350.0 kB');
  });

  let dist = '';
  afterEach(() => {
    if (dist) rmSync(dist, { recursive: true, force: true });
    dist = '';
  });

  function build(files: Record<string, string | Buffer>, html: string) {
    dist = mkdtempSync(join(tmpdir(), 'bq-budget-'));
    mkdirSync(join(dist, 'assets'));
    for (const [path, body] of Object.entries(files)) writeFileSync(join(dist, path), body);
    writeFileSync(join(dist, 'index.html'), html);
  }
  const page = (...tags: string[]) => `<html><head>${tags.join('')}</head></html>`;

  test('within the budget: the gzip sizes of the files, nothing wrong', () => {
    const js = 'export const a = 1;\n'.repeat(200);
    const css = 'body{margin:0}\n'.repeat(50);
    build(
      { 'assets/index.js': js, 'assets/index.css': css },
      page(
        '<script type="module" src="/assets/index.js"></script>',
        '<link rel="stylesheet" href="/assets/index.css">',
      ),
    );
    const report = bundleReportOf('master', dist);
    expect(report).toMatchObject({ app: 'master', family: 'staff', problems: [] });
    expect(report.js).toBe(gzipSync(js).length);
    expect(report.css).toBe(gzipSync(css).length);
  });

  test('over the budget: the app is named with its size, its budget and the way out', () => {
    // Random bytes do not compress, so 175 kB stay over Customer's 170 kB.
    const heavy = randomBytes(175 * KB);
    build(
      { 'assets/index.js': heavy },
      page('<script type="module" src="/assets/index.js"></script>'),
    );
    const customer = bundleReportOf('customer', dist);
    expect(customer.problems).toHaveLength(1);
    expect(customer.problems[0]).toMatch(
      /^customer: first-load JS 17\d\.\d kB is over its budget of 170\.0 kB \(DS-10\.9, D-506\): load what only some pages need with the route's lazy$/,
    );
    // The same build is within a staff app's 350 kB.
    expect(bundleReportOf('master', dist).problems).toEqual([]);
  });

  test('a CSS over 30 kB is over too', () => {
    build(
      { 'assets/index.js': 'x', 'assets/index.css': randomBytes(31 * KB) },
      page(
        '<script type="module" src="/assets/index.js"></script>',
        '<link rel="stylesheet" href="/assets/index.css">',
      ),
    );
    expect(bundleReportOf('master', dist).problems).toEqual([
      expect.stringMatching(/^master: first-load CSS 3\d\.\d kB is over its budget of 30\.0 kB/),
    ]);
  });

  test('refusals: no build, no script, a file it lacks, a file outside the build, an unknown app', () => {
    dist = mkdtempSync(join(tmpdir(), 'bq-budget-'));
    expect(bundleReportOf('master', dist).problems).toEqual([
      expect.stringMatching(/^master: no build at .*index\.html \(run npm run build first\)$/),
    ]);
    rmSync(dist, { recursive: true, force: true });

    build({}, page('<link rel="stylesheet" href="/assets/missing.css">'));
    expect(bundleReportOf('master', dist).problems).toEqual([
      'master: index.html asks for no script',
      'master: index.html asks for /assets/missing.css, which the build does not have',
    ]);
    rmSync(dist, { recursive: true, force: true });

    build(
      {},
      page(
        '<script type="module" src="https://cdn.example.com/a.js"></script>',
        '<script type="module" src="//cdn.example.com/b.js"></script>',
        '<script type="module" src="/assets/../../c.js"></script>',
      ),
    );
    expect(bundleReportOf('master', dist).problems).toEqual(
      ['https://cdn.example.com/a.js', '//cdn.example.com/b.js', '/assets/../../c.js'].map(
        (path) => `master: index.html asks for ${path}, which is not a file of the build`,
      ),
    );
    expect(() => bundleReportOf('shop', dist)).toThrow('shop is not an app of APP_HOSTING');
  });

  test('a query or a fragment on a file of the build is the same file', () => {
    build(
      { 'assets/index.js': 'export {}' },
      page('<script type="module" src="/assets/index.js?v=1#top"></script>'),
    );
    expect(bundleReportOf('master', dist).problems).toEqual([]);
  });

  test("every app folder's build, by its family", () => {
    dist = mkdtempSync(join(tmpdir(), 'bq-budget-'));
    mkdirSync(join(dist, 'frontend', 'master', 'dist', 'assets'), { recursive: true });
    writeFileSync(join(dist, 'frontend', 'master', 'package.json'), '{}');
    writeFileSync(join(dist, 'frontend', 'master', 'dist', 'assets', 'index.js'), 'export {}');
    writeFileSync(
      join(dist, 'frontend', 'master', 'dist', 'index.html'),
      page('<script type="module" src="/assets/index.js"></script>'),
    );
    // A folder that is no app of APP_HOSTING is not one to check.
    mkdirSync(join(dist, 'frontend', 'playground'));
    writeFileSync(join(dist, 'frontend', 'playground', 'package.json'), '{}');
    const reports = bundleReports(dist);
    expect(reports.map(({ app, family, problems }) => ({ app, family, problems }))).toEqual([
      { app: 'master', family: 'staff', problems: [] },
    ]);
  });
});
