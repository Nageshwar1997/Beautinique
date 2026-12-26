import {
  ApiError,
  APP_HEADER,
  APP_VERSION_HEADER,
  buildRequest,
  errorBodySchema,
  type AnyRoute,
  type App,
  type ClientRequest,
  type ClientResponse,
  type Transport,
  type TransportContext,
} from '@beautinique/shared-contracts';
import axios, { AxiosError, type AxiosResponse } from 'axios';

import {
  abortedError,
  CLIENT_ERRORS,
  isPausedError,
  networkError,
  timeoutError,
} from './errors.ts';
import { MAX_RETRIES, mayRetry, parseRetryAfter, retryDelayMs } from './retry.ts';
import type { ServerClock } from './server-clock.ts';
import { createSessionGuard } from './session.ts';
import type { Sleep } from './sleep.ts';

export interface TransportOptions {
  app: App;
  appVersion: string;
  /** The origin of the API. The apps leave it out: their own host, which sends `/api/*` to the gateway. */
  baseUrl: string;
  timeoutMs: number;
  /** The route that gives a new access token for the refresh cookie (identity). */
  refreshRoute: AnyRoute | undefined;
  onSessionEnd: (code?: string) => void;
  onAppOutdated: () => void;
  /** An answer in the server's place (`NOT_THE_SERVER`): the server is asleep (D-349 rule 5). */
  onServerAsleep: () => void;
  /** The server's time (D-507): every answer's `Date` moves it, and a `Retry-After` date is read on it. */
  clock: ServerClock;
  sleep: Sleep;
  random: () => number;
}

// The body as JSON when it is JSON, and nothing else: text of an edge or a proxy never reaches the
// screen (docs/RULES.md RT-47).
function bodyOf(response: AxiosResponse<string>): unknown {
  const type = String(response.headers['content-type'] ?? '');
  if (response.data === '' || !type.includes('json')) return undefined;
  try {
    return JSON.parse(response.data) as unknown;
  } catch {
    return undefined;
  }
}

// What a call that got no answer becomes. Any other error is a fault of the code: it goes on as is.
function noAnswer(error: unknown): ApiError {
  if (axios.isCancel(error)) return abortedError();
  if (!axios.isAxiosError(error)) throw error;
  return error.code === AxiosError.ETIMEDOUT ? timeoutError() : networkError();
}

const NO_ANSWER: ReadonlySet<string> = new Set([
  CLIENT_ERRORS.NETWORK_ERROR,
  CLIENT_ERRORS.TIMEOUT,
]);

/** Without the API's JSON these come from the rewrite or the host's edge, not from the server. */
const NOT_THE_SERVER: ReadonlySet<number> = new Set([429, 502, 503, 504]);

/**
 * The one transport of the apps (docs/RULES.md CR-9, CR-27): axios to the app's own host, with the
 * app's headers, a timeout, the retry rules of docs/ARCHITECTURE.md §5 rule 11, one refresh of the
 * session on a 401 (SR-028) and the 426 of an old app.
 */
export function createAxiosTransport(options: TransportOptions): Transport {
  const http = axios.create({
    baseURL: options.baseUrl,
    // A path never becomes a call to another host.
    allowAbsoluteUrls: false,
    // The session cookies go by themselves to the same origin; no token is ever in JavaScript (SR-027).
    withCredentials: false,
    // CSRF is the custom header (SR-030), not a token read from a cookie.
    withXSRFToken: false,
    maxRedirects: 0,
    responseType: 'text',
    transformRequest: [(data: unknown) => data],
    transformResponse: [(data: unknown) => data],
    // Every status is an answer: the contracts read its shape.
    validateStatus: () => true,
    transitional: { clarifyTimeoutError: true },
  });

  async function sendOnce(
    request: ClientRequest,
    context: TransportContext,
  ): Promise<ClientResponse> {
    try {
      const response = await http.request<string>({
        method: request.method,
        url: request.url,
        headers: {
          ...request.headers,
          Accept: 'application/json',
          [APP_HEADER]: options.app,
          [APP_VERSION_HEADER]: options.appVersion,
        },
        data: request.body,
        timeout: context.timeoutMs ?? options.timeoutMs,
        ...(context.signal === undefined ? {} : { signal: context.signal }),
      });
      options.clock.observe(response.headers.date);
      const answer: ClientResponse = { status: response.status, body: bodyOf(response) };
      const retryAfter = parseRetryAfter(response.headers['retry-after'], options.clock.now());
      if (retryAfter !== undefined) answer.retryAfterSeconds = retryAfter;
      return answer;
    } catch (error) {
      throw noAnswer(error);
    }
  }

  // A busy server's 503 may pass; a kill switch's does not (SR-009).
  const busy = (response: ClientResponse): boolean => {
    if (response.status !== 503) return false;
    const parsed = errorBodySchema.safeParse(response.body);
    return !(parsed.success && isPausedError(503, parsed.data.error.code));
  };

  // The first try, and up to two more for a GET or a call with an idempotency key, when there was
  // no answer or the server was busy (503), not paused by a kill switch.
  async function sendWithRetry(
    request: ClientRequest,
    context: TransportContext,
  ): Promise<ClientResponse> {
    const repeatable = mayRetry(request);
    for (let attempt = 0; ; attempt += 1) {
      let outcome: ClientResponse | ApiError;
      try {
        outcome = await sendOnce(request, context);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        outcome = error;
      }
      const again =
        repeatable &&
        attempt < MAX_RETRIES &&
        (outcome instanceof ApiError ? NO_ANSWER.has(outcome.code) : busy(outcome));
      const wait = again
        ? retryDelayMs(attempt, outcome.retryAfterSeconds, options.random)
        : undefined;
      if (wait === undefined) {
        if (outcome instanceof ApiError) throw outcome;
        return outcome;
      }
      await options.sleep(wait, context.signal);
    }
  }

  const { refreshRoute } = options;
  // The refresh is not the user's own act (SR-094).
  const session = createSessionGuard(
    refreshRoute === undefined
      ? undefined
      : () =>
          sendWithRetry(buildRequest(refreshRoute, {}, { background: true }), {
            route: refreshRoute,
          }),
    options.onSessionEnd,
  );

  let toldOutdated = false;

  return async (request, context) => {
    const sentAt = session.mark();
    let response = await sendWithRetry(request, context);
    const signedIn = context.route.permission !== 'public' && context.route.id !== refreshRoute?.id;
    if (response.status === 401 && signedIn) {
      const renewal = await session.renew(sentAt);
      if (renewal.result === 'renewed') {
        // A 401 means the server did nothing, so the same request is safe to send once more.
        const resentAt = session.mark();
        response = await sendWithRetry(request, context);
        if (response.status === 401) session.end(resentAt);
      } else if (renewal.result === 'unknown') {
        // The call fails the way the refresh did: no answer, or a busy server, not "signed out".
        if (renewal.answer instanceof ApiError) throw renewal.answer;
        response = renewal.answer;
      }
    }
    // With the API's own JSON one of these is the server's answer (a limit, a kill switch); without
    // it, nothing could reach a sleeping server. Told every time: it can fall asleep again.
    if (NOT_THE_SERVER.has(response.status) && response.body === undefined) {
      options.onServerAsleep();
    }
    if (response.status === 426 && !toldOutdated) {
      toldOutdated = true;
      options.onAppOutdated();
    }
    return response;
  };
}
