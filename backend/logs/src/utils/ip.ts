import { isIPv4, isIPv6 } from 'node:net';

const MAPPED_IPV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/;

// The groups of one side of `::`; an IPv4 tail (`::1.2.3.4`) is two groups.
function groupsOf(side: string): string[] {
  if (side === '') return [];
  return side.split(':').flatMap((group) => (group.includes('.') ? ['0', '0'] : [group]));
}

/**
 * The network an address is counted by (SR-003): an IPv4 address is itself, an IPv6 one is its
 * /64, so one home or phone with many IPv6 addresses is one. Anything else is kept as given.
 */
export function networkOf(ip: string): string {
  const address = (ip.split('%')[0] ?? ip).toLowerCase();
  if (isIPv4(address) || !isIPv6(address)) return address;
  const mapped = MAPPED_IPV4.exec(address)?.[1];
  if (mapped !== undefined) return mapped;
  const [left = '', right] = address.split('::');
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
