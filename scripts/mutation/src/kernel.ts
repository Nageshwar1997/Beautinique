import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** A kernel package (docs/RULES.md RT-21): its whole `src` is mutation tested (D-472). */
export interface KernelPackage {
  /** The npm name, such as `@beautinique/shared-money`. */
  name: string;
  /** Its folder from the repository root, such as `packages/shared/money`. */
  dir: string;
  /** Only these files of it are mutated (a critical place); its whole `src` when absent. */
  files?: readonly string[];
}

// The kernel packages so far: the ones whose vitest.config.ts holds the 90% branch limit of a
// kernel package. A test keeps this list and those configs the same, so a new kernel package is
// never left out of the mutation runs.
export const KERNEL_PACKAGES: readonly KernelPackage[] = Object.freeze([
  { name: '@beautinique/shared-money', dir: 'packages/shared/money' },
  { name: '@beautinique/shared-contracts', dir: 'packages/shared/contracts' },
  { name: '@beautinique/backend-config', dir: 'packages/backend/config' },
  { name: '@beautinique/backend-logger', dir: 'packages/backend/logger' },
  { name: '@beautinique/backend-server-kit', dir: 'packages/backend/server-kit' },
  { name: '@beautinique/backend-mongo', dir: 'packages/backend/mongo' },
  { name: '@beautinique/backend-events', dir: 'packages/backend/events' },
  { name: '@beautinique/backend-crypto', dir: 'packages/backend/crypto' },
]);

// Money, stock and permissions code outside the kernel packages (RULES RT-21 b): only its changed
// lines are mutated, by `--changed` (the pull request's mutation job), never the whole file. Each
// file also holds the 85% branch limit (`critical` in its workspace's vitest.config.ts), and a test
// keeps the two lists the same (D-501).
export const CRITICAL_PLACES: readonly KernelPackage[] = Object.freeze([
  {
    name: '@beautinique/service-identity',
    dir: 'backend/identity',
    files: Object.freeze([
      'src/grants.ts',
      'src/staff.ts',
      'src/staff-places.ts',
      'src/invites.ts',
      'src/sub-roles.ts',
      'src/store-staff.ts',
    ]),
  },
]);

/** The name without the scope: `shared-money`. */
export function shortName(pkg: KernelPackage): string {
  return pkg.name.replace(/^@beautinique\//, '');
}

/** The kernel package of a name, with or without the scope; `undefined` when it is not one. */
export function findKernelPackage(name: string): KernelPackage | undefined {
  return KERNEL_PACKAGES.find((pkg) => pkg.name === name || shortName(pkg) === name);
}

/** Whether the package has integration tests (`*.int.test.ts`), which need the containers. */
export function hasIntegrationTests(root: string, pkg: KernelPackage): boolean {
  const tests = join(root, pkg.dir, 'test');
  if (!existsSync(tests)) return false;
  return readdirSync(tests, { recursive: true, encoding: 'utf8' }).some((file) =>
    file.endsWith('.int.test.ts'),
  );
}
