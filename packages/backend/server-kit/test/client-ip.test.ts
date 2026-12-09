import { describe, expect, test } from 'vitest';

import { CLIENT_IP_HEADER, clientIpOf, networkOf } from '../src/client-ip.ts';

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

  test('the groups after `::` that fall in the /64 are where `::` leaves them; an IPv4 tail takes two', () => {
    expect(networkOf('1:2::3:4:5:6:7')).toBe('1:2:0:3::/64');
    expect(networkOf('1:2::3:4:5:1.2.3.4')).toBe('1:2:0:3::/64');
    expect(networkOf('1:2:3:4:5:6:1.2.3.4')).toBe('1:2:3:4::/64');
  });

  test('an IPv4 address mapped into IPv6 is the IPv4 address', () => {
    expect(networkOf('::ffff:198.51.100.4')).toBe('198.51.100.4');
    expect(networkOf('::FFFF:198.51.100.4')).toBe('198.51.100.4');
    // Only an address that starts so: here the IPv4 part is the end of a longer IPv6 address.
    expect(networkOf('1::ffff:198.51.100.4')).toBe('1:0:0:0::/64');
  });

  test('anything else is kept as given', () => {
    expect(networkOf('not-an-ip')).toBe('not-an-ip');
  });
});

describe('clientIpOf (SR-003, D-480, AC-GATEWAY-2)', () => {
  const CLIENT = '198.51.100.20';
  const VERCEL = '76.76.21.9';
  const RENDER_PROXY = '10.204.0.3';

  test('the header name is the one the services read', () => {
    expect(CLIENT_IP_HEADER).toBe('x-beautinique-client-ip');
  });

  test('with no proxy in front (the laptop) it is the connection, whatever the header says', () => {
    expect(
      clientIpOf({ socketIp: CLIENT, forwardedFor: '203.0.113.66', proxyHops: 0, viaApp: false }),
    ).toBe(CLIENT);
    expect(
      clientIpOf({ socketIp: CLIENT, forwardedFor: undefined, proxyHops: 0, viaApp: false }),
    ).toBe(CLIENT);
    // A count below 0 is none too, not an entry past the end.
    expect(
      clientIpOf({ socketIp: CLIENT, forwardedFor: '203.0.113.66', proxyHops: -1, viaApp: false }),
    ).toBe(CLIENT);
  });

  test('a count of hops that is not a whole number trusts no entry, whatever the header says', () => {
    // NaN is what reading a missing setting as a number gives; the header's leftmost entry is the
    // caller's own, and a part of a hop picks an entry no proxy is known to have written.
    const forwardedFor = '203.0.113.66, 198.51.100.1, 198.51.100.2';
    for (const proxyHops of [Number.NaN, 0.5, 1.5, Number.POSITIVE_INFINITY]) {
      expect(
        clientIpOf({ socketIp: CLIENT, forwardedFor, proxyHops, viaApp: false }),
        String(proxyHops),
      ).toBe(CLIENT);
      expect(
        clientIpOf({ socketIp: CLIENT, forwardedFor, proxyHops, viaApp: true }),
        String(proxyHops),
      ).toBe(CLIENT);
    }
  });

  test('only an exact mapped address is written as IPv4', () => {
    expect(
      clientIpOf({
        socketIp: '::ffff:1.2.3.4x',
        forwardedFor: undefined,
        proxyHops: 0,
        viaApp: false,
      }),
    ).toBe('::ffff:1.2.3.4x');
    expect(
      clientIpOf({
        socketIp: 'x::ffff:1.2.3.4',
        forwardedFor: undefined,
        proxyHops: 0,
        viaApp: false,
      }),
    ).toBe('x::ffff:1.2.3.4');
  });

  test('a dual-stack socket gives an IPv4 address as itself', () => {
    expect(
      clientIpOf({
        socketIp: '::ffff:127.0.0.1',
        forwardedFor: undefined,
        proxyHops: 0,
        viaApp: false,
      }),
    ).toBe('127.0.0.1');
  });

  test('behind Render: the entry Render added, never the one the caller wrote', () => {
    const at = (forwardedFor: string) =>
      clientIpOf({ socketIp: RENDER_PROXY, forwardedFor, proxyHops: 1, viaApp: false });
    expect(at(CLIENT)).toBe(CLIENT);
    expect(at(`203.0.113.66, ${CLIENT}`)).toBe(CLIENT);
    expect(at(`203.0.113.66,1.1.1.1 ,  ${CLIENT}`)).toBe(CLIENT);
  });

  test("through an app's rewrite: one hop more, the IP the app platform wrote", () => {
    expect(
      clientIpOf({
        socketIp: RENDER_PROXY,
        forwardedFor: `${CLIENT}, ${VERCEL}`,
        proxyHops: 1,
        viaApp: true,
      }),
    ).toBe(CLIENT);
    // On the laptop the dev server is the only hop.
    expect(
      clientIpOf({ socketIp: '127.0.0.1', forwardedFor: CLIENT, proxyHops: 0, viaApp: true }),
    ).toBe(CLIENT);
  });

  test('fewer entries than trusted hops: the leftmost, which a trusted proxy still wrote', () => {
    expect(
      clientIpOf({ socketIp: RENDER_PROXY, forwardedFor: VERCEL, proxyHops: 1, viaApp: true }),
    ).toBe(VERCEL);
  });

  test('no header, an empty one or an entry that is not an IP: the connection', () => {
    for (const forwardedFor of [undefined, '', ' , ', 'unknown', `${CLIENT}:443`]) {
      expect(
        clientIpOf({ socketIp: RENDER_PROXY, forwardedFor, proxyHops: 1, viaApp: false }),
        String(forwardedFor),
      ).toBe(RENDER_PROXY);
    }
    expect(
      clientIpOf({ socketIp: undefined, forwardedFor: undefined, proxyHops: 1, viaApp: false }),
    ).toBe('unknown');
  });

  test('an IPv6 entry is kept, and a mapped IPv4 one is written as IPv4', () => {
    const at = (forwardedFor: string) =>
      clientIpOf({ socketIp: RENDER_PROXY, forwardedFor, proxyHops: 1, viaApp: false });
    expect(at('2001:db8::7')).toBe('2001:db8::7');
    expect(at('::ffff:198.51.100.20')).toBe(CLIENT);
  });
});
