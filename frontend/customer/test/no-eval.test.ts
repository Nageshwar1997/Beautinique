import { expect, test, vi } from 'vitest';

test('SR-005: zod starts without eval, so the CSP has nothing to block', async () => {
  // Zod may be loaded already by another file of this worker: both start from nothing here.
  vi.resetModules();
  Reflect.deleteProperty(globalThis, '__zod_globalConfig');
  await import('../src/no-eval.ts');
  const { config, object, string } = await import('zod');
  expect(config().jitless).toBe(true);

  const made = vi.fn();
  const RealFunction = globalThis.Function;
  vi.stubGlobal(
    'Function',
    new Proxy(RealFunction, {
      construct: (target, args: string[]) => {
        made(args);
        return Reflect.construct(target, args);
      },
    }),
  );
  try {
    expect(object({ name: string() }).parse({ name: 'Pune' })).toEqual({ name: 'Pune' });
  } finally {
    vi.unstubAllGlobals();
  }
  expect(made).not.toHaveBeenCalled();
});
