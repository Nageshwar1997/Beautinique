import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  findKernelPackage,
  hasIntegrationTests,
  KERNEL_PACKAGES,
  shortName,
} from '../src/kernel.ts';
import { fixtureRepo } from './utils/fixture.ts';

const ROOT = resolve(import.meta.dirname, '../../..');

// Every package whose vitest.config.ts asks for the kernel limit (`area: 'kernel'`, or `'kernel'`
// once its containers are up).
function kernelConfigs(): string[] {
  const found: string[] = [];
  for (const category of readdirSync(join(ROOT, 'packages'))) {
    for (const name of readdirSync(join(ROOT, 'packages', category))) {
      const config = join(ROOT, 'packages', category, name, 'vitest.config.ts');
      if (existsSync(config) && readFileSync(config, 'utf8').includes("'kernel'")) {
        found.push(`packages/${category}/${name}`);
      }
    }
  }
  return found.sort();
}

describe('the kernel packages (RULES RT-21, D-472)', () => {
  it('RT-21: the list is every package with the kernel coverage limit, and no other', () => {
    expect(KERNEL_PACKAGES.map((pkg) => pkg.dir).sort()).toEqual(kernelConfigs());
  });

  it('each name is the package.json name of its folder', () => {
    for (const pkg of KERNEL_PACKAGES) {
      const manifest = JSON.parse(readFileSync(join(ROOT, pkg.dir, 'package.json'), 'utf8')) as {
        name: string;
      };
      expect(manifest.name).toBe(pkg.name);
    }
  });

  it('RT-22: each one loads every module of its src and of its test helpers inside a test', () => {
    // A module that throws while it loads fails that test: the mutation run counts the change that
    // made it throw as caught, not as an error outside the tests (docs/LESSONS.md §6).
    for (const pkg of KERNEL_PACKAGES) {
      const file = join(ROOT, pkg.dir, 'test', 'modules-load.test.ts');
      expect(existsSync(file), pkg.dir).toBe(true);
      const text = readFileSync(file, 'utf8');
      expect(text, pkg.dir).toContain("['src', 'test/utils']");
      expect(text, pkg.dir).toMatch(/it\.each\(MODULES\)\([^]*await import\(/);
    }
  });

  it('finds a package by its short or full name, and nothing else', () => {
    expect(findKernelPackage('shared-money')?.dir).toBe('packages/shared/money');
    expect(findKernelPackage('@beautinique/backend-crypto')?.dir).toBe('packages/backend/crypto');
    expect(findKernelPackage('shared-clock')).toBeUndefined();
    expect(shortName({ name: '@beautinique/backend-mongo', dir: '' })).toBe('backend-mongo');
  });

  it('tells a package with integration tests from one without', () => {
    const { root } = fixtureRepo({
      'packages/backend/mongo/test/deep/release.int.test.ts': '',
      'packages/shared/money/test/allocate.test.ts': '',
    });
    const mongo = findKernelPackage('backend-mongo');
    const money = findKernelPackage('shared-money');
    const config = findKernelPackage('backend-config');
    if (mongo === undefined || money === undefined || config === undefined) throw new Error('list');
    expect(hasIntegrationTests(root, mongo)).toBe(true);
    expect(hasIntegrationTests(root, money)).toBe(false);
    // No test folder at all.
    expect(hasIntegrationTests(root, config)).toBe(false);
  });
});
