import type { ServiceModule } from '@beautinique/backend-server-kit';

/**
 * A production boot with any fake adapter or test hook stops here, before a module starts
 * (SR-102, D-480). The error names the service and the fake, never a value.
 */
export function assertNoFakes(modules: readonly ServiceModule[]): void {
  const found = modules.flatMap((module) =>
    module.fakes.map((fake) => `${module.service}: ${fake}`),
  );
  if (found.length > 0) {
    throw new Error(`Production runs no fake or test hook (SR-102); found ${found.join(', ')}.`);
  }
}
