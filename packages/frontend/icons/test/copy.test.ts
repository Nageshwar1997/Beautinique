// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copyIcons, ICONS_DIR, NOTICES_FILE, PACKAGE_ROOT } from '../src/copy/copy.ts';
import { CopyError } from '../src/copy/errors.ts';
import { ICON_LIST } from '../src/copy/icon-list.ts';
import {
  checkCredit,
  type IconSetData,
  type IconSetInfo,
  type IconSource,
  loadSource,
  resolveIcon,
} from '../src/copy/sources.ts';
import { ICON_SETS, type IconSetCredit } from '../src/credits/sets.ts';

const SOLAR = ICON_SETS[0] as IconSetCredit;
const LINE = '<path fill="none" stroke="currentColor" stroke-width="1.5" d="M4 12H20"/>';

function fakeSource(data: Partial<IconSetData> = {}, info: Partial<IconSetInfo> = {}): IconSource {
  return {
    data: { prefix: 'solar', width: 24, height: 24, icons: { line: { body: LINE } }, ...data },
    info: {
      name: SOLAR.name,
      author: { name: SOLAR.author.name, url: SOLAR.author.url },
      license: { title: SOLAR.license.title, spdx: SOLAR.license.spdx, url: SOLAR.license.url },
      ...info,
    },
    version: '0.0.1',
  };
}

describe('the copied files', () => {
  // AC-FRONTEND-KIT-4: every icon file comes from its source through the checks, word for word,
  // so an SVG edited by hand, or a file not in the list, fails here.
  it('are exactly what the list copies from the installed sets', { timeout: 60_000 }, async () => {
    const files = await copyIcons();
    for (const [path, source] of files) {
      expect(readFileSync(join(PACKAGE_ROOT, path), 'utf8'), path).toBe(source);
    }
    const onDisk = readdirSync(join(PACKAGE_ROOT, ICONS_DIR)).map((file) => `${ICONS_DIR}/${file}`);
    expect(onDisk.sort()).toEqual([...files.keys()].filter((path) => path !== NOTICES_FILE).sort());
    expect(files.size).toBe(ICON_LIST.length + 2);
  });

  it("name each icon's source, set version, credit and license", () => {
    for (const { name, source } of ICON_LIST) {
      const file = readFileSync(join(PACKAGE_ROOT, ICONS_DIR, `${name}.tsx`), 'utf8');
      const prefix = source.split(':')[0];
      const credit = ICON_SETS.find((set) => set.prefix === prefix);
      expect(credit, name).toBeDefined();
      const { version } = loadSource(prefix as string);
      expect(file).toContain(`from ${source} (@iconify-json/${prefix as string} ${version})`);
      expect(file).toContain(
        `${credit?.name as string} by ${credit?.author.name as string}, ${credit?.license.title as string}`,
      );
    }
  });
});

describe('the credits', () => {
  // AC-FRONTEND-KIT-4: the credit of each set is the set's own, from Iconify's info.json.
  it.each(ICON_SETS.map((set) => [set.prefix, set] as const))(
    '%s matches its info.json and keeps a full notice',
    (prefix, credit) => {
      const source = loadSource(prefix);
      expect(checkCredit(source, credit)).toBe(credit);
      expect(credit.notice.length).toBeGreaterThan(100);
      const notices = readFileSync(join(PACKAGE_ROOT, NOTICES_FILE), 'utf8');
      expect(notices).toContain(credit.notice);
      expect(notices).toContain(credit.changes);
    },
  );

  it("keep Lucide's ISC and Feather's MIT notices word for word", () => {
    const lucide = ICON_SETS.find((set) => set.prefix === 'lucide');
    expect(lucide?.notice).toMatch(
      /^ISC License\n\nCopyright \(c\) 2026 Lucide Icons and Contributors/,
    );
    expect(lucide?.notice).toContain('Copyright (c) 2013-present Cole Bemis');
  });

  it('refuse a license outside CC BY 4.0, MIT, ISC, Apache-2.0 and CC0 (D-350)', () => {
    for (const spdx of ['GPL-3.0', 'CC-BY-NC-4.0', undefined]) {
      const license = spdx === undefined ? { title: 'None' } : { title: spdx, spdx };
      const source = fakeSource({}, { license });
      expect(() => checkCredit(source, SOLAR)).toThrow(/is not one of CC-BY-4.0, MIT, ISC/);
    }
  });

  it('refuse a set without a credit, or a credit that differs from the set', () => {
    expect(() => checkCredit(fakeSource(), undefined)).toThrow(/has no credit/);
    const other = fakeSource({}, { author: { name: 'Someone else', url: SOLAR.author.url } });
    expect(() => checkCredit(other, SOLAR)).toThrow(
      /credit's author is "480 Design", but the set says "Someone else"/,
    );
  });

  it('refuse a set this package does not know', () => {
    expect(() => loadSource('mdi')).toThrow(/"mdi" is not one this package copies from/);
  });
});

describe('resolveIcon', () => {
  it('follows a plain alias to its drawing', () => {
    const source = fakeSource({ aliases: { dash: { parent: 'line' } } });
    expect(resolveIcon(source, 'dash').body).toBe(LINE);
  });

  it('refuses an alias that turns or flips its parent', () => {
    for (const turn of [{ rotate: 1 }, { hFlip: true }, { vFlip: true }]) {
      const source = fakeSource({ aliases: { turned: { parent: 'line', ...turn } } });
      expect(() => resolveIcon(source, 'turned')).toThrow(/turns or flips/);
    }
  });

  it('refuses an icon off the 24 px grid, by the set or by the icon', () => {
    expect(() => resolveIcon(fakeSource({ width: 16, height: 16 }), 'line')).toThrow(
      /drawn on 0 0 16 16, not the 24 px grid/,
    );
    const shifted = fakeSource({ icons: { line: { body: LINE, left: 2 } } });
    expect(() => resolveIcon(shifted, 'line')).toThrow(/drawn on 2 0 24 24/);
    const unsized = fakeSource();
    delete unsized.data.width;
    delete unsized.data.height;
    expect(() => resolveIcon(unsized, 'line')).toThrow(/drawn on 0 0 16 16/);
  });

  it('refuses a missing icon and an alias chain that never ends', () => {
    expect(() => resolveIcon(fakeSource(), 'nope')).toThrow(/solar:nope: no such icon/);
    const loop = fakeSource({ aliases: { a: { parent: 'b' }, b: { parent: 'a' } } });
    expect(() => resolveIcon(loop, 'a')).toThrow(/aliases go deeper than 5/);
  });
});

describe('copyIcons', () => {
  const load = () => fakeSource();
  const credits = [SOLAR];

  it('copies through its checks with any list and sets', async () => {
    const files = await copyIcons({
      list: [{ name: 'line', source: 'solar:line' }],
      credits,
      load,
    });
    expect(files.get(`${ICONS_DIR}/line.tsx`)).toContain(
      `export const LineIcon = /* @__PURE__ */ createIcon(
  'LineIcon',
  <path fill="none" stroke="currentColor" strokeWidth="1.5" d="M4 12H20" />,
);`,
    );
    expect(files.get(`${ICONS_DIR}/index.ts`)).toContain("export { LineIcon } from './line.tsx';");
    expect(files.get(NOTICES_FILE)).toContain('- **Icons:** `line` (`line`)');
  });

  it('wraps a drawing of several shapes in a fragment', async () => {
    const two = () => fakeSource({ icons: { line: { body: LINE + LINE } } });
    const files = await copyIcons({
      list: [{ name: 'line', source: 'solar:line' }],
      credits,
      load: two,
    });
    expect(files.get(`${ICONS_DIR}/line.tsx`)).toMatch(/createIcon\(\s*'LineIcon',\s*<>/);
  });

  const badLists: [string, { name: string; source: string }[], RegExp][] = [
    ['a name not in kebab case', [{ name: 'Line', source: 'solar:line' }], /kebab case/],
    ['a source without its set', [{ name: 'line', source: 'line' }], /is not <set>:<icon>/],
    [
      'a name twice',
      [
        { name: 'line', source: 'solar:line' },
        { name: 'line', source: 'solar:other' },
      ],
      /the name is in the list twice/,
    ],
    [
      'a source twice',
      [
        { name: 'line', source: 'solar:line' },
        { name: 'dash', source: 'solar:line' },
      ],
      /already in the list by another name/,
    ],
  ];

  it.each(badLists)('refuses %s', async (_, list, reason) => {
    await expect(copyIcons({ list, credits, load })).rejects.toThrow(reason);
    await expect(copyIcons({ list, credits, load })).rejects.toBeInstanceOf(CopyError);
  });

  it('refuses a credit for a set no icon comes from', async () => {
    const lucide = ICON_SETS.find((set) => set.prefix === 'lucide') as IconSetCredit;
    await expect(
      copyIcons({ list: [{ name: 'line', source: 'solar:line' }], credits: [SOLAR, lucide], load }),
    ).rejects.toThrow(/lucide: the set has a credit but no icon in the list/);
  });

  it('refuses the whole copy when one icon fails its check', async () => {
    const bad = () =>
      fakeSource({ icons: { line: { body: LINE }, evil: { body: '<path onclick="x()"/>' } } });
    await expect(
      copyIcons({
        list: [
          { name: 'line', source: 'solar:line' },
          { name: 'evil', source: 'solar:evil' },
        ],
        credits,
        load: bad,
      }),
    ).rejects.toThrow(/^solar:evil: <path onclick="x\(\)">: this attribute is not allowed/);
  });
});
