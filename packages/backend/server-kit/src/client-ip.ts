import { isIP, isIPv4, isIPv6 } from 'node:net';

/**
 * The header in which the gateway hands the client's IP to the services (D-480). The gateway drops
 * one that came from outside before it writes its own, so a service can believe it.
 */
export const CLIENT_IP_HEADER = 'x-beautinique-client-ip';

const MAPPED_IPV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

// The groups of one side of `::`. An IPv4 tail (`::1.2.3.4`) takes the place of two groups; it is
// always the last two, after the /64, so only how many it takes matters.
function groupsOf(side: string): string[] {
  if (side === '') return [];
  return side.split(':').flatMap((group) => (group.includes('.') ? [group, group] : [group]));
}

/**
 * The network an address is counted by (SR-003): an IPv4 address is itself, an IPv6 one is its
 * /64, so one home or phone with many IPv6 addresses is one. Anything else is kept as given.
 */
export function networkOf(ip: string): string {
  const [bare] = ip.split('%') as [string];
  const address = bare.toLowerCase();
  if (isIPv4(address) || !isIPv6(address)) return address;
  const mapped = MAPPED_IPV4.exec(address)?.[1];
  if (mapped !== undefined) return mapped;
  const [left, right] = address.split('::') as [string, string | undefined];
  const head = groupsOf(left);
  const groups =
    right === undefined
      ? head
      : [
          ...head,
          ...Array.from({ length: 8 - head.length - groupsOf(right).length }, () => '0'),
          ...groupsOf(right),
        ];
  const prefix = groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16));
  return `${prefix.join(':')}::/64`;
}

export interface ClientIpInput {
  /** The address the connection came from (`request.socket.remoteAddress`). */
  socketIp: string | undefined;
  /** `X-Forwarded-For` as it came, or `undefined`. */
  forwardedFor: string | undefined;
  /**
   * How many proxies in front of the process add an entry to `X-Forwarded-For`: Render 3
   * (Cloudflare, Render's edge and its inner proxy, D-518), the laptop 0.
   */
  proxyHops: number;
  /** The request came through an app's rewrite (its secret header was right): one more hop, the app platform's. */
  viaApp: boolean;
}

// An IPv4 address that a dual-stack socket gives as `::ffff:a.b.c.d` is written as `a.b.c.d`.
function plain(ip: string): string {
  return MAPPED_IPV4.exec(ip)?.[1] ?? ip;
}

/**
 * The client's IP (SR-003, D-480). With no proxy in front it is the connection's. Behind proxies,
 * `X-Forwarded-For` is read from the right: the last entries are the ones the trusted proxies added,
 * and whatever is to their left was sent by the caller and is never believed. A request through an
 * app's rewrite trusts one hop more, the app platform's, which wrote the caller's IP there. When the
 * header has fewer entries than trusted hops, the leftmost is still one a trusted proxy wrote. With
 * no trusted hop, no header, or an entry that is not an IP, it is the connection's address.
 */
export function clientIpOf({ socketIp, forwardedFor, proxyHops, viaApp }: ClientIpInput): string {
  const fallback = plain(socketIp ?? 'unknown');
  const hops = proxyHops + (viaApp ? 1 : 0);
  // A count of hops that is not a whole number (a setting read wrong, such as NaN) trusts none, as
  // 0 does: no entry of the header is believed.
  if (forwardedFor === undefined || !Number.isInteger(hops) || hops <= 0) return fallback;
  const entries = forwardedFor.split(',');
  // The entry the outermost trusted proxy wrote; with fewer entries than hops, the leftmost.
  const [entry] = entries.slice(Math.max(0, entries.length - hops)) as [string];
  const ip = entry.trim();
  return isIP(ip) === 0 ? fallback : plain(ip);
}
