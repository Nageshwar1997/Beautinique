import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Plugin } from 'vite';

// A fake identity service for the playground (CR-25), on the routes of the contracts: the cookies
// of a session, the 401 and its refresh (D-477), the step-up's 403, a 429, the setup, the reset and
// "My devices" (D-535).
// It keeps everything in memory and knows only made-up accounts. The rules are on the playground's
// page; nothing here is the real service's code.

const MINUTE = 60_000;
const STEP_UP_MS = 5 * MINUTE;
const ACCESS = 'pg_access';
const REFRESH = 'pg_refresh';
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** The made-up password of every account, until a reset or a setup changes it. */
export const DEMO_PASSWORD = 'amber kettle orchard sky';
export const DEMO_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

interface Account {
  email: string;
  password: string;
  permissions: string[];
  recoveryCodesLeft: number;
}

interface Session {
  id: string;
  /** The id "My devices" shows, never the cookie's. */
  shownId: string;
  email: string;
  app: string;
  browser: string;
  signedInAt: number;
  stepUpUntil: number | null;
  idleMs: number;
  lastActAt: number;
  endsAt: number;
  ended: boolean;
  /** Another device signed it out: its refresh says so (D-535). */
  byOtherDevice: boolean;
}

const MASTER_PERMISSIONS = [
  'identity.session.read',
  'identity.allowlist.read',
  'identity.allowlist.change',
  'identity.authenticator.use',
  'identity.authenticator.reset',
];

const random = (bytes: number) => randomBytes(bytes).toString('base64url');

/** A session of the account, signed in `agoMs` ago. */
function sessionFor(email: string, app: string, browser: string, agoMs = 0): Session {
  const now = Date.now();
  return {
    id: random(16),
    shownId: randomBytes(12).toString('hex'),
    email,
    app,
    browser,
    signedInAt: now - agoMs,
    stepUpUntil: null,
    idleMs: 30 * MINUTE,
    lastActAt: now - Math.min(agoMs, 6 * MINUTE),
    endsAt: now - agoMs + 12 * 60 * MINUTE,
    ended: false,
    byOtherDevice: false,
  };
}

/** The browser of the request, near enough for a demo. */
function browserOf(request: IncomingMessage): string {
  const agent = request.headers['user-agent'] ?? '';
  if (agent.includes('Android')) return 'Chrome on Android';
  return agent.includes('Windows') ? 'Chrome on Windows' : 'Chrome on Linux';
}
const recoveryCodes = () =>
  Array.from({ length: 10 }, () => {
    const code = Array.from(randomBytes(10), (byte) => BASE32[byte % 32]).join('');
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  });

function createState() {
  const accounts = new Map<string, Account>([
    [
      'asha@example.com',
      {
        email: 'asha@example.com',
        password: DEMO_PASSWORD,
        permissions: MASTER_PERMISSIONS,
        recoveryCodesLeft: 4,
      },
    ],
    [
      'ravi@example.com',
      {
        email: 'ravi@example.com',
        password: DEMO_PASSWORD,
        permissions: ['identity.session.read', 'identity.authenticator.use'],
        recoveryCodesLeft: 10,
      },
    ],
  ]);
  return {
    accounts,
    sessions: new Map<string, Session>(),
    challenges: new Map<string, { email: string; until: number }>(),
    requests: 0,
    accessExpired: false,
  };
}

let state = createState();

/** The cookies of the request, by name. */
function cookiesOf(request: IncomingMessage): Map<string, string> {
  const pairs = (request.headers.cookie ?? '').split(';').map((part) => part.trim().split('='));
  return new Map(pairs.filter((pair) => pair.length === 2) as [string, string][]);
}

async function bodyOf(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  if (text === '') return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function send(response: ServerResponse, status: number, body?: unknown, headers: string[] = []) {
  response.statusCode = status;
  response.setHeader('Cache-Control', 'no-store');
  if (headers.length > 0) response.setHeader('Set-Cookie', headers);
  if (body === undefined) {
    response.end();
    return;
  }
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify(body));
}

function fail(
  response: ServerResponse,
  status: number,
  code: string,
  message: string,
  extra: { details?: unknown; retryAfter?: number } = {},
) {
  state.requests += 1;
  if (extra.retryAfter !== undefined) response.setHeader('Retry-After', String(extra.retryAfter));
  send(response, status, {
    error: {
      code,
      message,
      details: extra.details ?? null,
      requestId: `req_pg_${String(state.requests)}`,
    },
  });
}

const sessionCookies = (id: string) => [
  `${ACCESS}=${id}; Path=/; HttpOnly; SameSite=Strict`,
  `${REFRESH}=${id}; Path=/api/v1/identity/session; HttpOnly; SameSite=Strict`,
];
const clearedCookies = [
  `${ACCESS}=; Path=/; Max-Age=0`,
  `${REFRESH}=; Path=/api/v1/identity/session; Max-Age=0`,
];

/** The session of the request's cookie, alive and within its ends, or `undefined`. */
function liveSession(request: IncomingMessage, cookie: string): Session | undefined {
  const session = state.sessions.get(cookiesOf(request).get(cookie) ?? '');
  if (session === undefined || session.ended) return undefined;
  const now = Date.now();
  if (now >= session.endsAt || now >= session.lastActAt + session.idleMs) {
    session.ended = true;
    return undefined;
  }
  return session;
}

/** The account's sessions that are alive, in every app. */
const liveOf = (email: string) =>
  [...state.sessions.values()].filter(
    (session) => session.email === email && !session.ended && Date.now() < session.endsAt,
  );

function endFromElsewhere(session: Session) {
  session.ended = true;
  session.byOtherDevice = true;
}

const idleEnd = (session: Session) => Math.min(session.lastActAt + session.idleMs, session.endsAt);

function signedIn(request: IncomingMessage, response: ServerResponse): Session | undefined {
  const session = state.accessExpired ? undefined : liveSession(request, ACCESS);
  if (session === undefined) {
    fail(response, 401, 'UNAUTHENTICATED', 'Sign in to go on.');
    return undefined;
  }
  // Only the person's own calls move the end (SR-094).
  if (request.headers['x-activity'] !== 'background') session.lastActAt = Date.now();
  return session;
}

/** A string field of the body, or an empty string. */
const text = (value: unknown) => (typeof value === 'string' ? value : '');

const passwordIssues = (password: string) => {
  const length = Array.from(password).length;
  if (length < 12) return 'Use at least 12 characters.';
  if (length > 128) return 'Use at most 128 characters.';
  if (password === 'password password') {
    return 'This password has appeared in a data leak. Choose a password you have not used elsewhere.';
  }
  return undefined;
};

/** The authenticator's code or a recovery code: `000000` and `USED…` are wrong. */
function proofWorks(account: Account | undefined, body: Record<string, unknown>): boolean {
  if (typeof body['code'] === 'string') return body['code'] !== '000000';
  if (typeof body['recoveryCode'] === 'string' && account !== undefined) {
    if (body['recoveryCode'].toUpperCase().startsWith('USED')) return false;
    account.recoveryCodesLeft = Math.max(0, account.recoveryCodesLeft - 1);
    return true;
  }
  return false;
}

type Handler = (
  request: IncomingMessage,
  response: ServerResponse,
  body: Record<string, unknown>,
) => void;

const ROUTES: Readonly<Record<string, Handler>> = {
  'POST /api/v1/identity/sign-in': (_request, response, body) => {
    const email = text(body['email']).toLowerCase();
    if (email === 'busy@example.com') {
      fail(response, 429, 'RATE_LIMITED', 'Too many tries. Wait a moment, then try again.', {
        retryAfter: 15,
      });
      return;
    }
    if (!email.endsWith('@example.com')) {
      fail(
        response,
        403,
        'IDENTITY_NOT_ALLOWLISTED',
        'This is a demo store: only invited emails can have an account.',
      );
      return;
    }
    if (email === 'leaked@example.com') {
      fail(
        response,
        403,
        'IDENTITY_PASSWORD_RESET_REQUIRED',
        'This password has appeared in a data leak. Reset your password to sign in.',
      );
      return;
    }
    const account = state.accounts.get(email);
    if (account === undefined || account.password !== body['password']) {
      fail(response, 401, 'IDENTITY_SIGN_IN_FAILED', 'The email or the password is not right.');
      return;
    }
    const challengeId = random(16);
    state.challenges.set(challengeId, { email, until: Date.now() + 5 * MINUTE });
    send(response, 200, { challengeId, next: 'authenticator' });
  },
  'POST /api/v1/identity/sign-in/authenticator': (request, response, body) => {
    const challenge = state.challenges.get(text(body['challengeId']));
    if (challenge === undefined || challenge.until <= Date.now() || body['code'] === '999999') {
      fail(
        response,
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
        'This step has run out of time or tries. Start again.',
      );
      return;
    }
    const account = state.accounts.get(challenge.email);
    if (!proofWorks(account, body) || account === undefined) {
      fail(response, 400, 'IDENTITY_CODE_WRONG', 'The code is not right.');
      return;
    }
    state.challenges.delete(String(body['challengeId']));
    // This browser's old session ends with a new sign-in (D-535 rule 2).
    const old = state.sessions.get(cookiesOf(request).get(ACCESS) ?? '');
    if (old !== undefined) old.ended = true;
    const session = sessionFor(account.email, 'master', browserOf(request));
    state.sessions.set(session.id, session);
    send(
      response,
      200,
      { recoveryCodesLeft: account.recoveryCodesLeft },
      sessionCookies(session.id),
    );
  },
  'GET /api/v1/identity/me': (request, response) => {
    const session = signedIn(request, response);
    if (session === undefined) return;
    const account = state.accounts.get(session.email);
    send(response, 200, {
      accountId: '6750a1b2c3d4e5f6a7b8c9d0',
      email: session.email,
      app: 'master',
      permissions: account?.permissions ?? [],
      stepUpUntil:
        session.stepUpUntil === null ? null : new Date(session.stepUpUntil).toISOString(),
      idleExpiresAt: new Date(idleEnd(session)).toISOString(),
      endsAt: new Date(session.endsAt).toISOString(),
    });
  },
  'POST /api/v1/identity/session/refresh': (request, response) => {
    const session = liveSession(request, REFRESH);
    if (session === undefined) {
      if (state.sessions.get(cookiesOf(request).get(REFRESH) ?? '')?.byOtherDevice === true) {
        fail(
          response,
          401,
          'IDENTITY_SIGNED_OUT_ELSEWHERE',
          'You were signed out from another device. If that was not you, reset your password.',
        );
        return;
      }
      fail(response, 401, 'UNAUTHENTICATED', 'Sign in to go on.');
      return;
    }
    state.accessExpired = false;
    send(response, 204, undefined, sessionCookies(session.id));
  },
  'POST /api/v1/identity/session/sign-out': (request, response) => {
    const session = state.sessions.get(cookiesOf(request).get(REFRESH) ?? '');
    if (session !== undefined) session.ended = true;
    send(response, 204, undefined, clearedCookies);
  },
  'GET /api/v1/identity/sessions': (request, response) => {
    const current = signedIn(request, response);
    if (current === undefined) return;
    send(response, 200, {
      sessions: liveOf(current.email)
        .sort((a, b) => Number(b === current) - Number(a === current) || b.lastActAt - a.lastActAt)
        .map((session) => ({
          id: session.shownId,
          app: session.app,
          browser: session.browser,
          current: session === current,
          signedInAt: new Date(session.signedInAt).toISOString(),
          lastActiveAt: new Date(session.lastActAt).toISOString(),
          endsAt: new Date(session.endsAt).toISOString(),
        })),
    });
  },
  'POST /api/v1/identity/sessions/end-others': (request, response) => {
    const current = signedIn(request, response);
    if (current === undefined) return;
    const others = liveOf(current.email).filter((session) => session !== current);
    for (const session of others) endFromElsewhere(session);
    send(response, 200, { ended: others.length });
  },
  'POST /api/v1/identity/step-up': (request, response, body) => {
    const session = signedIn(request, response);
    if (session === undefined) return;
    const account = state.accounts.get(session.email);
    if (!proofWorks(account, body)) {
      fail(response, 400, 'IDENTITY_CODE_WRONG', 'The code is not right.');
      return;
    }
    session.stepUpUntil = Date.now() + STEP_UP_MS;
    send(response, 200, {
      stepUpUntil: new Date(session.stepUpUntil).toISOString(),
      recoveryCodesLeft: account?.recoveryCodesLeft ?? 0,
    });
  },
  'POST /api/v1/identity/authenticator/recovery-codes': (request, response, body) => {
    const session = signedIn(request, response);
    if (session === undefined) return;
    if (body['code'] === '000000') {
      fail(response, 400, 'IDENTITY_CODE_WRONG', 'The code is not right.');
      return;
    }
    const account = state.accounts.get(session.email);
    if (account !== undefined) account.recoveryCodesLeft = 10;
    // Whoever saw the old ones may be signed in: only this session stays (D-491). The others just
    // end; "signed out from another device" is only what "My devices" does.
    for (const other of liveOf(session.email)) other.ended = other !== session;
    send(response, 200, { recoveryCodes: recoveryCodes() });
  },
  'POST /api/v1/identity/setup/authenticator': (_request, response, body) => {
    if (text(body['token']).startsWith('expired')) {
      fail(
        response,
        400,
        'IDENTITY_SETUP_INVALID',
        'This setup code no longer works. Ask for a new one.',
      );
      return;
    }
    const email = 'new.staff@example.com';
    const label = encodeURIComponent(`Beautinique Master:${email}`);
    send(response, 200, {
      email,
      secret: DEMO_SECRET,
      otpauthUri: `otpauth://totp/${label}?secret=${DEMO_SECRET}&issuer=Beautinique%20Master`,
    });
  },
  'POST /api/v1/identity/setup/finish': (_request, response, body) => {
    const password = text(body['password']);
    const issue = passwordIssues(password);
    if (issue !== undefined) {
      fail(response, 400, 'VALIDATION_FAILED', 'Check the password.', {
        details: { issues: [{ path: 'password', message: issue }] },
      });
      return;
    }
    if (body['code'] === '000000') {
      fail(response, 400, 'IDENTITY_CODE_WRONG', 'The code is not right.');
      return;
    }
    state.accounts.set('new.staff@example.com', {
      email: 'new.staff@example.com',
      password,
      permissions: ['identity.session.read', 'identity.authenticator.use'],
      recoveryCodesLeft: 10,
    });
    send(response, 200, { recoveryCodes: recoveryCodes() });
  },
  'POST /api/v1/identity/password-reset/code': (_request, response, body) => {
    const email = text(body['email']).toLowerCase();
    if (!email.endsWith('@example.com')) {
      fail(
        response,
        403,
        'IDENTITY_NOT_ALLOWLISTED',
        'This is a demo store: only invited emails can have an account.',
      );
      return;
    }
    const challengeId = random(16);
    state.challenges.set(challengeId, { email, until: Date.now() + 10 * MINUTE });
    send(response, 200, { challengeId });
  },
  'POST /api/v1/identity/password-reset': (_request, response, body) => {
    const challenge = state.challenges.get(text(body['challengeId']));
    if (challenge === undefined || body['emailCode'] === '999999') {
      fail(
        response,
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
        'This step has run out of time or tries. Start again.',
      );
      return;
    }
    const password = text(body['password']);
    const issue = passwordIssues(password);
    if (issue !== undefined) {
      fail(response, 400, 'VALIDATION_FAILED', 'Check the password.', {
        details: { issues: [{ path: 'password', message: issue }] },
      });
      return;
    }
    const account = state.accounts.get(challenge.email);
    if (body['emailCode'] === '000000' || !proofWorks(account, body)) {
      fail(response, 400, 'IDENTITY_CODE_WRONG', 'The code is not right.');
      return;
    }
    if (account !== undefined) account.password = password;
    for (const session of state.sessions.values()) {
      if (session.email === challenge.email) session.ended = true;
    }
    state.challenges.delete(String(body['challengeId']));
    send(response, 204);
  },
  'GET /api/v1/identity/allowlist': (request, response) => {
    const session = signedIn(request, response);
    if (session === undefined) return;
    if (
      !(state.accounts.get(session.email)?.permissions ?? []).includes('identity.allowlist.read')
    ) {
      fail(response, 403, 'FORBIDDEN', 'You do not have permission to do this.');
      return;
    }
    send(response, 200, {
      entries: [
        {
          id: '6750a1b2c3d4e5f6a7b8c9d1',
          email: 'tester@example.com',
          kind: 'exact',
          note: 'A tester',
          addedAt: '2026-12-01T05:30:00.000Z',
        },
      ],
    });
  },
};

function demo(request: IncomingMessage, response: ServerResponse, path: string) {
  const session = state.sessions.get(cookiesOf(request).get(ACCESS) ?? '');
  if (path === '/__demo/reset') state = createState();
  if (path === '/__demo/expire-access') state.accessExpired = true;
  if (path === '/__demo/end' && session !== undefined) session.ended = true;
  if (path === '/__demo/more-devices' && session !== undefined) {
    // The same account in another app of this browser, and on a phone.
    for (const other of [
      sessionFor(session.email, 'admin', 'Chrome on Windows', 50 * MINUTE),
      sessionFor(session.email, 'master', 'Safari on iOS', 3 * 60 * MINUTE),
    ]) {
      state.sessions.set(other.id, other);
    }
  }
  if (path === '/__demo/kick' && session !== undefined) endFromElsewhere(session);
  if (path === '/__demo/short-session' && session !== undefined) {
    // Three minutes without an act, and the last moment in twelve: both warnings soon.
    const now = Date.now();
    session.idleMs = 3 * MINUTE;
    session.lastActAt = now;
    session.endsAt = now + 12 * MINUTE;
  }
  if (path === '/__demo/at-limit' && session !== undefined) {
    // The end without an act is the last moment: the warning has no "Stay signed in".
    const now = Date.now();
    session.lastActAt = now;
    session.endsAt = now + 3 * MINUTE;
  }
  send(response, 204);
}

const SESSION_PATH = /^\/api\/v1\/identity\/sessions\/([0-9a-f]{24})$/;
const RESET_PATH = /^\/api\/v1\/identity\/accounts\/[0-9a-f]{24}\/authenticator\/reset$/;

async function handle(request: IncomingMessage, response: ServerResponse, next: () => void) {
  const url = new URL(request.url ?? '/', 'http://playground');
  if (url.pathname === '/wake') {
    response.statusCode = 200;
    response.setHeader('Content-Type', 'text/plain');
    response.end('awake');
    return;
  }
  if (url.pathname.startsWith('/__demo/') && request.method === 'POST') {
    demo(request, response, url.pathname);
    return;
  }
  const ended = SESSION_PATH.exec(url.pathname)?.[1];
  if (request.method === 'DELETE' && ended !== undefined) {
    const current = signedIn(request, response);
    if (current === undefined) return;
    const other = liveOf(current.email).find((session) => session.shownId === ended);
    if (other === undefined || other === current) {
      fail(response, 404, 'NOT_FOUND', 'There is no such session.');
      return;
    }
    endFromElsewhere(other);
    send(response, 204);
    return;
  }
  if (request.method === 'POST' && RESET_PATH.test(url.pathname)) {
    const session = signedIn(request, response);
    if (session === undefined) return;
    if (session.stepUpUntil === null || session.stepUpUntil <= Date.now()) {
      fail(response, 403, 'STEP_UP_REQUIRED', 'Enter a new code from your authenticator app.');
      return;
    }
    send(response, 200, {
      setupToken: random(32),
      expiresAt: new Date(Date.now() + 72 * 60 * MINUTE).toISOString(),
    });
    return;
  }
  const route = ROUTES[`${request.method ?? 'GET'} ${url.pathname}`];
  if (route === undefined) {
    next();
    return;
  }
  route(request, response, await bodyOf(request));
}

/** The Vite plugin: the fake identity on the dev and preview servers. */
export function fakeIdentity(): Plugin {
  const use = (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    void handle(request, response, next);
  };
  return {
    name: 'fake-identity',
    configureServer(server) {
      server.middlewares.use(use);
    },
    configurePreviewServer(server) {
      server.middlewares.use(use);
    },
  };
}
