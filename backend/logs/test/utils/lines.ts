import type { RequestLine } from '../../src/line.ts';

/** A request line as the gateway gives it, with only what a test changes. */
export function lineOf(change: Partial<RequestLine> = {}): RequestLine {
  return {
    kind: 'request',
    at: '2026-12-01T10:00:00.000Z',
    requestId: 'req-1',
    method: 'GET',
    route: '/api/v1/catalog/products/:productId',
    status: 200,
    durationMs: 12,
    ip: '203.0.113.7',
    ...change,
  };
}

/** A logger that keeps what it was given. */
export function memoryLogger() {
  const errors: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  const infos: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  return {
    errors,
    infos,
    error(fields: Readonly<Record<string, unknown>>, message: string) {
      errors.push({ fields, message });
    },
    info(fields: Readonly<Record<string, unknown>>, message: string) {
      infos.push({ fields, message });
    },
  };
}
