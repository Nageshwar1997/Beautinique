/**
 * A cookie that a route sends (SR-027): always `HttpOnly` and `Secure`, never with a `Domain`, so it
 * stays on the app's own host. Its name has a prefix the browser enforces: `__Host-` (host only,
 * path `/`) or `__Secure-`.
 */
export interface Cookie {
  readonly name: string;
  /** Letters, digits, `.`, `_` and `-` only; empty to clear the cookie. */
  readonly value: string;
  readonly path: string;
  /** How long the browser keeps it; 0 clears it. */
  readonly maxAgeSeconds: number;
  readonly sameSite: 'Lax' | 'Strict';
}

/** The longest a browser keeps a cookie: 400 days (RFC 6265bis). */
export const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

const PREFIXED_NAME = /^__(?:Host|Secure)-[A-Za-z0-9_]{1,64}$/;
const VALUE = /^[A-Za-z0-9._-]{0,4096}$/;
const PATH = /^\/[A-Za-z0-9/_-]{0,200}$/;
// A cookie's name as RFC 6265 allows it: a token.
const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const SAME_SITE: ReadonlySet<string> = new Set(['Lax', 'Strict']);

/**
 * The `Set-Cookie` value of a cookie. A cookie outside the rules is the code's own mistake, so it
 * throws a `RangeError` and the route answers 500 rather than send a weaker cookie.
 */
export function serializeCookie(cookie: Cookie): string {
  const { name, value, path, maxAgeSeconds, sameSite } = cookie;
  if (!PREFIXED_NAME.test(name)) {
    throw new RangeError(`The cookie ${name} must be named __Host-<name> or __Secure-<name>.`);
  }
  if (name.startsWith('__Host-') && path !== '/') {
    throw new RangeError(`The cookie ${name} is a __Host- cookie, so its path is /.`);
  }
  if (!PATH.test(path)) {
    throw new RangeError(`The cookie ${name} has a path that is not one.`);
  }
  if (!VALUE.test(value)) {
    throw new RangeError(
      `The cookie ${name} has a value with letters that a cookie does not carry.`,
    );
  }
  if (
    !Number.isInteger(maxAgeSeconds) ||
    maxAgeSeconds < 0 ||
    maxAgeSeconds > COOKIE_MAX_AGE_SECONDS
  ) {
    throw new RangeError(`The cookie ${name} lasts 0 to 400 days, in whole seconds.`);
  }
  // The type says so, but a value from outside the types (`None`, or none) would weaken the cookie.
  if (!SAME_SITE.has(sameSite)) {
    throw new RangeError(`The cookie ${name} is SameSite Lax or Strict.`);
  }
  return `${name}=${value}; Path=${path}; Max-Age=${String(maxAgeSeconds)}; HttpOnly; Secure; SameSite=${sameSite}`;
}

const NO_COOKIES: Readonly<Record<string, string>> = Object.freeze({});

/**
 * The cookies of a request's `Cookie` header, by name. The first of a name wins (the browser sends
 * the one of the longest path first), and a pair that is not `name=value` is left out.
 */
export function parseCookies(header: string | undefined): Readonly<Record<string, string>> {
  if (header === undefined) return NO_COOKIES;
  const cookies = new Map<string, string>();
  for (const pair of header.split(';')) {
    const at = pair.indexOf('=');
    // No `=`, or nothing before it: not a cookie.
    if (at < 1) continue;
    const name = pair.slice(0, at).trim();
    if (!TOKEN.test(name) || cookies.has(name)) continue;
    cookies.set(name, pair.slice(at + 1).trim());
  }
  return Object.freeze(Object.fromEntries(cookies));
}
