/** One way a call can go, shown in the playground and checked in a real browser. */
export interface Scenario {
  id: string;
  title: string;
  method: 'GET' | 'POST';
  /** What the fake server does. */
  server: string;
}

export const SCENARIOS = [
  { id: 'ok', title: 'Answers at once', method: 'GET', server: 'Answers 200.' },
  {
    id: 'busy-once',
    title: 'Busy once',
    method: 'GET',
    server: 'Answers 503 with Retry-After: 1, then 200.',
  },
  {
    id: 'busy',
    title: 'Always busy',
    method: 'GET',
    server: 'Answers 503 with Retry-After: 1, every time.',
  },
  {
    id: 'expired',
    title: 'Session expired',
    method: 'GET',
    server: 'Answers 401 until the session is refreshed, then 200.',
  },
  {
    id: 'limited',
    title: 'Too many requests',
    method: 'GET',
    server: 'Answers 429 with Retry-After: 30.',
  },
  { id: 'outdated', title: 'App too old', method: 'GET', server: 'Answers 426.' },
  {
    id: 'slow',
    title: 'Too slow',
    method: 'GET',
    server: 'Answers after 3 s; the client waits 0.8 s.',
  },
  { id: 'down', title: 'Connection drops', method: 'GET', server: 'Closes the connection.' },
  {
    id: 'proxy',
    title: 'Proxy error page',
    method: 'GET',
    server: 'Answers 502 with an HTML page.',
  },
  {
    id: 'invalid',
    title: 'Form not valid',
    method: 'POST',
    server: 'Answers 400 with the message of a field.',
  },
  {
    id: 'order-busy-once',
    title: 'Order busy once',
    method: 'POST',
    server: 'Answers 503 with Retry-After: 1, then 201.',
  },
] as const satisfies readonly Scenario[];

export type ScenarioId = (typeof SCENARIOS)[number]['id'];

/** The path of the fake server's log: what it saw of one run. */
export const LOG_PATH = '/__playground/log';

/** What the fake server saw of one request. */
export interface LoggedRequest {
  method: string;
  path: string;
  app: string | null;
  appVersion: string | null;
  activity: string | null;
  idempotencyKey: string | null;
}
