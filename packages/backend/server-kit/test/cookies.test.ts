import { describe, expect, it } from 'vitest';

import {
  COOKIE_MAX_AGE_SECONDS,
  parseCookies,
  serializeCookie,
  type Cookie,
} from '../src/cookies.ts';

const access: Cookie = {
  name: '__Host-bq_access',
  value: 'eyJ.abc-_9',
  path: '/',
  maxAgeSeconds: 600,
  sameSite: 'Lax',
};

describe('serializeCookie (SR-027)', () => {
  it('SR-027: a cookie is HttpOnly and Secure, with its path, age and SameSite, and no Domain', () => {
    expect(serializeCookie(access)).toBe(
      '__Host-bq_access=eyJ.abc-_9; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax',
    );
    expect(
      serializeCookie({
        name: '__Secure-bq_refresh',
        value: '',
        path: '/api/v1/identity/session',
        maxAgeSeconds: 0,
        sameSite: 'Strict',
      }),
    ).toBe(
      '__Secure-bq_refresh=; Path=/api/v1/identity/session; Max-Age=0; HttpOnly; Secure; SameSite=Strict',
    );
    expect(serializeCookie({ ...access, maxAgeSeconds: COOKIE_MAX_AGE_SECONDS })).toContain(
      'Max-Age=34560000;',
    );
  });

  it.each([
    [
      'a name without a prefix',
      { name: 'bq_access' },
      'must be named __Host-<name> or __Secure-<name>',
    ],
    ['a prefix that is not the start', { name: 'x__Host-bq' }, 'must be named'],
    [
      'a name with a letter a cookie name cannot have',
      { name: '__Host-bq access' },
      'must be named',
    ],
    ['an empty name after the prefix', { name: '__Secure-' }, 'must be named'],
    ['a __Host- cookie off the path /', { path: '/api' }, 'is a __Host- cookie, so its path is /'],
    [
      'a path that does not start with /',
      { name: '__Secure-a', path: 'api/v1' },
      'has a path that is not one',
    ],
    ['a path with a ;', { name: '__Secure-a', path: '/a;b' }, 'has a path that is not one'],
    ['a value with a ;', { value: 'a;b' }, 'has a value with letters'],
    ['a value with a space', { value: 'a b' }, 'has a value with letters'],
    ['a negative age', { maxAgeSeconds: -1 }, 'lasts 0 to 400 days'],
    ['an age past 400 days', { maxAgeSeconds: COOKIE_MAX_AGE_SECONDS + 1 }, 'lasts 0 to 400 days'],
    ['an age that is not whole', { maxAgeSeconds: 1.5 }, 'lasts 0 to 400 days'],
    [
      'SameSite None',
      { sameSite: 'None' as unknown as Cookie['sameSite'] },
      'is SameSite Lax or Strict',
    ],
    ['no SameSite', { sameSite: undefined as unknown as Cookie['sameSite'] }, 'is SameSite Lax'],
  ])('SR-027: %s is a RangeError', (_case, change, message) => {
    const fails = () => serializeCookie({ ...access, ...change });
    expect(fails).toThrow(RangeError);
    expect(fails).toThrow(message);
  });
});

describe('parseCookies', () => {
  it.each([
    ['no header', undefined, {}],
    ['an empty header', '', {}],
    ['one cookie', 'a=1', { a: '1' }],
    ['spaces around the parts', ' a = 1 ;  b=2 ', { a: '1', b: '2' }],
    ['a value with =', 'a=x=y', { a: 'x=y' }],
    ['the first of a name', 'a=1; a=2', { a: '1' }],
    ['a pair without =', 'flag; b=2', { b: '2' }],
    ['an empty name', '=1; b=2', { b: '2' }],
    ['a name with a space', 'a b=1; c=3', { c: '3' }],
    ['an empty value', 'a=', { a: '' }],
  ])('%s', (_case, header, cookies) => {
    expect(parseCookies(header)).toEqual(cookies);
  });

  it('a cookie named like a property of an object is only a cookie', () => {
    const cookies = parseCookies('__proto__=1; constructor=2');
    expect(Object.keys(cookies)).toEqual(['__proto__', 'constructor']);
    expect(Object.isFrozen(cookies)).toBe(true);
  });
});
