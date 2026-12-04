import { vi } from 'vitest';

/**
 * The buffers that `run` filled with zeros: the secrets it wiped after use. Node fills its own
 * buffers through other means, so only this package's `fill(0)` calls are seen.
 */
export function wipedBy(run: () => unknown): Buffer[] {
  const fill = vi.spyOn(Buffer.prototype, 'fill');
  try {
    run();
    return fill.mock.calls.flatMap((args, index) =>
      args[0] === 0 ? [fill.mock.contexts[index] as Buffer] : [],
    );
  } finally {
    fill.mockRestore();
  }
}

/** Whether every byte of a buffer is zero. */
export function isZero(bytes: Buffer): boolean {
  return bytes.every((byte) => byte === 0);
}
