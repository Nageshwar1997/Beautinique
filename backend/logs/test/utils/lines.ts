import type { FacadeResolver } from '@beautinique/backend-server-kit';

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
  const warns: { fields: Readonly<Record<string, unknown>>; message: string }[] = [];
  return {
    errors,
    infos,
    warns,
    warn(fields: Readonly<Record<string, unknown>>, message: string) {
      warns.push({ fields, message });
    },
    error(fields: Readonly<Record<string, unknown>>, message: string) {
      errors.push({ fields, message });
    },
    info(fields: Readonly<Record<string, unknown>>, message: string) {
      infos.push({ fields, message });
    },
  };
}

/** What the service asked of notify: its alerts raised and resolved. */
export interface NotifyCall {
  call: 'raiseAlert' | 'resolveAlert';
  input: { kind: string; service: string; key?: string; details?: Record<string, unknown> };
}

/**
 * The facades of the other services, with a notify that keeps its calls and fails while `failing` is
 * true: a test may turn it on and off.
 */
export function fakeFacades(options: { failing?: boolean; failure?: Error } = {}) {
  const calls: NotifyCall[] = [];
  const record = (call: NotifyCall['call']) => (input: NotifyCall['input']) => {
    calls.push({ call, input });
    return options.failing === true
      ? Promise.reject(options.failure ?? new Error('notify is out of reach'))
      : Promise.resolve(null);
  };
  const notify = { raiseAlert: record('raiseAlert'), resolveAlert: record('resolveAlert') };
  return { calls, facades: (() => notify) as unknown as FacadeResolver };
}
