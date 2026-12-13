// What Vercel does with one request, from an app's `vercel.json` (SR-002, D-505): the routes as
// Vercel's own library (`@vercel/routing-utils`) normalizes them, then run in their order, as
// Vercel's legacy routing runs them. Only what the template uses: `src`, `headers`, `continue`,
// `dest` (a file of the build or an outside URL), `status` and `transforms` of request headers;
// a path no route sends elsewhere is looked for among the files. The template's test and the E2E's
// static server both use it.
import {
  getTransformedRoutes,
  type GetRoutesProps,
  type RouteWithSrc,
} from '@vercel/routing-utils';

/** What Vercel answers. */
export type RouteResult =
  /** A file of the build, at this path. */
  | { kind: 'file'; path: string; headers: Record<string, string> }
  /** The request goes on to an outside URL, with these request headers set. */
  | {
      kind: 'proxy';
      url: string;
      requestHeaders: Record<string, string>;
      headers: Record<string, string>;
    }
  /** No file and no route: Vercel's own answer with this status. */
  | { kind: 'status'; status: number; headers: Record<string, string> };

/** The keys Vercel takes no `routes` with (its "mixed routing properties" error). */
const NEWER_KEYS = ['headers', 'rewrites', 'redirects', 'cleanUrls', 'trailingSlash'] as const;

/** The routes of a `vercel.json`, as Vercel runs them; throws on what Vercel would refuse. */
export function vercelRoutes(config: GetRoutesProps & object): RouteWithSrc[] {
  const mixed = NEWER_KEYS.filter((key) => key in config);
  if ('routes' in config && mixed.length > 0) {
    throw new Error(`routes cannot be used with ${mixed.join(', ')} (Vercel refuses the file)`);
  }
  const { routes, error } = getTransformedRoutes(config);
  if (error) throw new Error(`${error.code}: ${error.message}`);
  const all: RouteWithSrc[] = [];
  for (const route of routes ?? []) {
    // Vercel's own types: `handle` is for its builders, never for vercel.json.
    if ('handle' in route) throw new Error('handle is not for vercel.json (Vercel says so)');
    all.push(route);
  }
  return all;
}

const isOutside = (dest: string) => /^https?:\/\//.test(dest);

/** `$1` and the like from the match, and `$NAME` from the env the route names. */
function fill(
  text: string,
  match: RegExpExecArray,
  env: Readonly<Record<string, string>>,
  names: readonly string[],
) {
  let filled = text.replace(/\$(\d+)/g, (_, index: string) => match[Number(index)] ?? '');
  for (const name of names) filled = filled.replaceAll(`$${name}`, env[name] ?? '');
  return filled;
}

/**
 * The answer to a `GET` of `pathname` (with its `search`), given the build's files and the
 * project's env. Header names come back in lower case.
 */
export function resolveRoute(
  routes: readonly RouteWithSrc[],
  request: { pathname: string; search?: string },
  hasFile: (path: string) => boolean,
  env: Readonly<Record<string, string>> = {},
): RouteResult {
  const headers: Record<string, string> = {};
  const search = request.search ?? '';
  let path = request.pathname;
  for (const route of routes) {
    const match = new RegExp(route.src).exec(path);
    if (match === null) continue;
    for (const [name, value] of Object.entries(route.headers ?? {})) {
      headers[name.toLowerCase()] = fill(value, match, env, []);
    }
    if (route.status !== undefined && route.dest === undefined) {
      return { kind: 'status', status: route.status, headers };
    }
    if (route.dest !== undefined) {
      const dest = fill(route.dest, match, env, route.env ?? []);
      if (isOutside(dest)) {
        const requestHeaders: Record<string, string> = {};
        for (const transform of route.transforms ?? []) {
          if (transform.type === 'request.headers' && transform.op === 'set') {
            const key = typeof transform.target.key === 'string' ? transform.target.key : '';
            const args = typeof transform.args === 'string' ? transform.args : '';
            requestHeaders[key.toLowerCase()] = fill(args, match, env, transform.env ?? []);
          }
        }
        return { kind: 'proxy', url: `${dest}${search}`, requestHeaders, headers };
      }
      path = dest;
      if (route.continue !== true) {
        return hasFile(path)
          ? { kind: 'file', path, headers }
          : { kind: 'status', status: 404, headers };
      }
    }
  }
  // No route sent it elsewhere: a file of the build, or Vercel's 404.
  return hasFile(path) ? { kind: 'file', path, headers } : { kind: 'status', status: 404, headers };
}
