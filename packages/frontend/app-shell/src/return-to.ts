// After sign-in the person goes back to the page they were on (SR-021). The page comes from the
// URL, so only a path of this app is taken: never another host (an open redirect).

/** The query parameter of the sign-in page that holds the page to go back to. */
export const RETURN_TO_PARAM = 'returnTo';

const BASE = 'https://app.invalid';

/**
 * The path itself when it is a path of this app (`/staff?page=2#top`), otherwise `/`: a full URL,
 * `//host`, `/\host`, a backslash, a control character or the sign-in page itself is never kept.
 */
export function safeReturnTo(value: string | null | undefined, signIn = '/sign-in'): string {
  if (value === null || value === undefined) return '/';
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
  if (!value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) {
    return '/';
  }
  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return '/';
  }
  if (url.origin !== BASE || url.pathname === signIn) return '/';
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The sign-in page, with the page to go back to: `/sign-in?returnTo=%2Fstaff`. */
export function signInPath(returnTo: string, signIn = '/sign-in'): string {
  const path = safeReturnTo(returnTo, signIn);
  if (path === '/') return signIn;
  return `${signIn}?${new URLSearchParams({ [RETURN_TO_PARAM]: path }).toString()}`;
}

/** The page to go to after sign-in, read from the sign-in page's query string. */
export function readReturnTo(search: string, signIn = '/sign-in'): string {
  return safeReturnTo(new URLSearchParams(search).get(RETURN_TO_PARAM), signIn);
}
