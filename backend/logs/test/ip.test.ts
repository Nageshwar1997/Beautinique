import { describe, expect, test } from 'vitest';

import { networkOf } from '../src/utils/ip.ts';

describe('networkOf (SR-003)', () => {
  test('an IPv4 address is itself', () => {
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7');
  });

  test('an IPv6 address is its /64, however it is written', () => {
    const net = '2001:db8:85a3:8d3::/64';
    expect(networkOf('2001:0db8:85a3:08d3:1319:8a2e:0370:7344')).toBe(net);
    expect(networkOf('2001:db8:85a3:8d3::7344')).toBe(net);
    expect(networkOf('2001:DB8:85A3:8D3:FFFF::1')).toBe(net);
    expect(networkOf('2001:db8:85a3:8d3::1%eth0')).toBe(net);
  });

  test('a short form fills the groups that `::` leaves out', () => {
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkOf('::1')).toBe('0:0:0:0::/64');
    expect(networkOf('fe80::')).toBe('fe80:0:0:0::/64');
    expect(networkOf('64:ff9b::192.0.2.33')).toBe('64:ff9b:0:0::/64');
  });

  test('an IPv4 address mapped into IPv6 is the IPv4 address', () => {
    expect(networkOf('::ffff:198.51.100.4')).toBe('198.51.100.4');
  });

  test('anything else is kept as given', () => {
    expect(networkOf('not-an-ip')).toBe('not-an-ip');
  });
});
