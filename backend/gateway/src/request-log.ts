import { CLIENT_IP_HEADER, requestIdOf, type Logger } from '@beautinique/backend-server-kit';
import type { RequestLine } from '@beautinique/service-logs/facade';
import type { Clock } from '@beautinique/shared-clock';
import {
  ACTIVITY_HEADER,
  BACKGROUND_ACTIVITY,
  buildRouteManifest,
  createRouteMatcher,
  type AnyRoute,
  type App,
} from '@beautinique/shared-contracts';
import type { Request, RequestHandler, Response } from 'express';

import { OPEN_ROUTES, REQUEST_ID_HEADER } from './edge.ts';
import { PING_PATH } from './ping.ts';
import type { Traffic } from './traffic.ts';

/** Gives one request's line to the logs service (its facade's `append`). */
export type AppendLine = (line: RequestLine, requestId: string) => Promise<unknown>;

/** The route of a line whose path is no route: never the path itself (docs/ARCHITECTURE.md §8 rule 3). */
export const UNKNOWN_ROUTE = '/*';
/** The status of a request whose client went away before it was answered. */
export const CLIENT_GONE_STATUS = 499;
/** What is kept of an error answer's body: its code is at its very start. */
export const ERROR_HEAD_BYTES = 128;
/** The longest browser's short form (SR-077, the logs' schema). */
export const AGENT_MAX = 80;

const OPEN: ReadonlySet<string> = new Set(
  OPEN_ROUTES.map(({ method, path }) => `${method} ${path}`),
);

// The browsers and systems a short form names, the first that matches winning: Edge and Opera say
// Chrome too, and Chrome says Safari, so they come first.
// Brave and Vivaldi send Chrome's own User-Agent, with no word of theirs, so they are Chrome here.
const BROWSERS: readonly (readonly [string, RegExp])[] = [
  ['Edge', /\bEdg(?:e|A|iOS)?\/(\d+)/],
  ['Opera', /\bOPR\/(\d+)/],
  ['Samsung Internet', /\bSamsungBrowser\/(\d+)/],
  ['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /\b(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /\bVersion\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari\//],
];
const SYSTEMS: readonly (readonly [string, RegExp])[] = [
  ['Android', /\bAndroid\b/],
  ['iOS', /\b(?:iPhone|iPad|iPod)\b/],
  ['Windows', /\bWindows\b/],
  ['ChromeOS', /\bCrOS\b/],
  ['macOS', /\bMac OS X\b/],
  ['Linux', /\bLinux\b/],
];
const BOT = /bot|crawl|spider|slurp/i;

// The first name whose pattern the text matches, with what its pattern found.
function firstOf(
  list: readonly (readonly [string, RegExp])[],
  text: string,
): readonly [string, RegExpExecArray] | undefined {
  for (const [name, pattern] of list) {
    const found = pattern.exec(text);
    if (found !== null) return [name, found];
  }
  return undefined;
}

/**
 * The browser's short form (SR-077): its name and major version and the system, such as
 * `Chrome 131 on Android`, at most 80 characters; never the whole `User-Agent`, which can tell one
 * device from another.
 */
export function agentOf(userAgent: string | undefined): string | undefined {
  if (userAgent === undefined || userAgent === '') return undefined;
  if (BOT.test(userAgent)) return 'Bot';
  const browser = firstOf(BROWSERS, userAgent);
  const system = firstOf(SYSTEMS, userAgent)?.[0] ?? 'another system';
  const name = browser === undefined ? 'Another browser' : `${browser[0]} ${String(browser[1][1])}`;
  return `${name} on ${system}`.slice(0, AGENT_MAX);
}

// The kit's error body, `{"error":{"code":"…"`, always begins so (in bundle mode its JSON, in split
// mode what the forwarder pipes from the service): the code is read from that start alone.
const ERROR_START = /^\{"error":\{"code":"([A-Z][A-Z0-9_]{0,63})"/;

// What an answer writes: the bytes of its body (for the snapshot's bytes sent, SR-105), and the
// code of an error answer (its status 400 or more) from the start of its body: the first bytes of
// what is written are kept, never more than `ERROR_HEAD_BYTES`.
function watchBody(response: Response): { errorCode(): string | undefined; bytes(): number } {
  let head = Buffer.alloc(0);
  let written = 0;
  const keep = (chunk: unknown): void => {
    if (!(typeof chunk === 'string' || chunk instanceof Uint8Array)) return;
    written += typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.byteLength;
    if (response.statusCode < 400) return;
    const bytes = Buffer.from(chunk);
    head = Buffer.concat([head, bytes.subarray(0, ERROR_HEAD_BYTES)]).subarray(0, ERROR_HEAD_BYTES);
  };
  const write = response.write.bind(response) as (...args: unknown[]) => boolean;
  const end = response.end.bind(response) as (...args: unknown[]) => Response;
  response.write = ((chunk: unknown, ...rest: unknown[]) => {
    keep(chunk);
    return write(chunk, ...rest);
  }) as Response['write'];
  response.end = ((chunk?: unknown, ...rest: unknown[]) => {
    keep(chunk);
    return end(chunk, ...rest);
  }) as Response['end'];
  return {
    errorCode: () => ERROR_START.exec(head.toString('latin1'))?.[1],
    bytes: () => written,
  };
}

export interface RequestLogOptions {
  /** Every route of the contracts, for the template of a line's route (never its path). */
  routes: readonly AnyRoute[];
  /** The app whose secret each request came with (the edge guard's). */
  trusted: WeakMap<Request, App>;
  /** The account of each request with a session (the gate's). */
  accounts: WeakMap<Request, string>;
  append: AppendLine;
  clock: Clock;
  logger: Logger;
  /** The requests running and the bytes sent, for the ops snapshot (D-493); none, not counted. */
  traffic?: Traffic;
}

/**
 * The gateway's line of each request for the logs service (SR-077, SR-094, ST-5), written when the
 * answer is done or its client has gone: the route's template, the status, the time it took, the
 * IP, the app, the account, the browser's short form, the error code and whether it was the app's
 * own background call. A request turned away for having no secret is `rejected` (SR-105), an app's
 * `/wake` is `wake` and an outside pinger's `/ping` is `ping` (D-523 rule 5); `/health` has no line. A line that the logs service does not take is only
 * a warning: the answer has gone already. Comes first of all, so it sees every request.
 */
export function createRequestLog(options: RequestLogOptions): RequestHandler {
  const match = createRouteMatcher(buildRouteManifest(options.routes));

  const routeOf = (request: Request): string => {
    if (OPEN.has(`${request.method} ${request.path}`)) return request.path;
    return match(request.method, request.path)?.path ?? UNKNOWN_ROUTE;
  };

  return (request, response, next) => {
    if (request.path === '/health') {
      next();
      return;
    }
    const startedAt = options.clock.now();
    const body = watchBody(response);
    options.traffic?.started();
    // `close` comes once, when the answer is done or its client has gone.
    response.on('close', () => {
      options.traffic?.ended(body.bytes());
      const requestId = requestIdOf(request.get(REQUEST_ID_HEADER));
      const app = options.trusted.get(request);
      const route = routeOf(request);
      // Without a secret only `/wake`, `/ping` and `/health` answer (the edge guard), and `/health`
      // has no line.
      const kind: RequestLine['kind'] =
        route === '/wake'
          ? 'wake'
          : route === PING_PATH
            ? 'ping'
            : app === undefined
              ? 'rejected'
              : 'request';
      const status = response.headersSent ? response.statusCode : CLIENT_GONE_STATUS;
      const accountId = options.accounts.get(request);
      const agent = agentOf(request.get('user-agent'));
      const errorCode = body.errorCode();
      const line: RequestLine = {
        kind,
        at: startedAt.toISOString(),
        requestId,
        method: request.method,
        route,
        status,
        durationMs: Math.max(0, options.clock.now().getTime() - startedAt.getTime()),
        ip: String(request.get(CLIENT_IP_HEADER)),
        ...(app === undefined ? {} : { app }),
        ...(accountId === undefined ? {} : { accountId }),
        ...(agent === undefined ? {} : { agent }),
        ...(errorCode === undefined ? {} : { errorCode }),
        ...(request.get(ACTIVITY_HEADER) === BACKGROUND_ACTIVITY ? { background: true } : {}),
      };
      // Async, so that whatever `append` does wrong is the warning below, never an error of the answer.
      const send = async (): Promise<void> => {
        await options.append(line, requestId);
      };
      send().catch((error: unknown) => {
        options.logger.error({ err: error, requestId }, 'The line of a request was not written.');
      });
    });
    next();
  };
}
