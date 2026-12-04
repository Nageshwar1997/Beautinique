import { createHmac, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, it } from 'vitest';

import { identityFacade } from '../src/facade.ts';
import {
  ACCESS_TOKEN_SECONDS,
  CLOCK_SKEW_SECONDS,
  createTokenSigner,
  KEY_ROTATE_MS,
  TOKEN_ISSUER,
  TOKEN_MAX_LENGTH,
} from '../src/tokens.ts';

const START = new Date('2026-12-04T06:00:00.000Z');
const ACCOUNT = 'a'.repeat(24);
const SESSION = 'b'.repeat(24);
const subject = { accountId: ACCOUNT, sessionId: SESSION, app: 'master' } as const;

const json = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (part: string) =>
  JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
const partsOf = (token: string) => token.split('.') as [string, string, string];
const kidOf = (token: string) => decode(partsOf(token)[0])['kid'];

/** A signer whose keys the test also holds, to sign what the signer itself never would. */
function setUp(start = START) {
  const clock = createFakeClock(start);
  const keys: KeyObject[] = [];
  const signer = createTokenSigner(clock, () => {
    const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    keys.push(pair.privateKey);
    return pair;
  });
  const { token } = signer.sign(subject);
  const forge = (header: unknown, claims: unknown) => {
    const input = `${json(header)}.${json(claims)}`;
    const signature = sign('sha256', Buffer.from(input), {
      key: keys.at(-1) as KeyObject,
      dsaEncoding: 'ieee-p1363',
    });
    return `${input}.${signature.toString('base64url')}`;
  };
  return { clock, signer, token, forge };
}

describe('an access token (SR-031, D-489 rule 3)', () => {
  it('is a compact ES256 JWS that says who, which session, which app and until when', () => {
    const { signer, token } = setUp();
    const [header, claims, signature] = partsOf(token);
    expect(decode(header)).toEqual({
      alg: 'ES256',
      typ: 'at+jwt',
      kid: expect.any(String) as string,
    });
    expect(kidOf(token)).toMatch(/^[A-Za-z0-9_-]{11}$/);
    const iat = START.getTime() / 1_000;
    expect(decode(claims)).toEqual({
      iss: TOKEN_ISSUER,
      aud: 'master',
      sub: ACCOUNT,
      sid: SESSION,
      iat,
      nbf: iat,
      exp: iat + ACCESS_TOKEN_SECONDS,
    });
    expect(Buffer.from(signature, 'base64url')).toHaveLength(64);
    expect(signer.sign(subject).maxAgeSeconds).toBe(600);
    expect(signer.verify(token, 'master')).toEqual(decode(claims));
    expect(signer.works()).toBe(true);
  });

  it('is good for 10 minutes, and in its app only', () => {
    const { clock, signer, token } = setUp();
    expect(signer.verify(token, 'admin')).toBeUndefined();
    clock.advance(ACCESS_TOKEN_SECONDS * 1_000 - 1_000);
    expect(signer.verify(token, 'master')).toBeDefined();
    clock.advance(1_000);
    expect(signer.verify(token, 'master')).toBeUndefined();
  });

  it('a key of another process, or of the one before a restart, is not known', () => {
    const { token } = setUp();
    expect(createTokenSigner(createFakeClock(START)).verify(token, 'master')).toBeUndefined();
  });

  it('turns away a changed header, claims or signature, and any shape that is not its own', () => {
    const { signer, token } = setUp();
    const [header, claims, signature] = partsOf(token);
    const other = { ...decode(claims), sub: 'c'.repeat(24) };
    const flipped = `${signature.slice(0, -2)}${signature.endsWith('AA') ? 'BA' : 'AA'}`;
    const bad = [
      '',
      'x',
      `${header}.${claims}`,
      `${header}.${claims}.${signature}.x`,
      `${header}.${json(other)}.${signature}`,
      `${header}.${claims}.${flipped}`,
      `${header}.${claims}.${signature}=`,
      `${header}=.${claims}.${signature}`,
      `${header}.${claims}.${signature.slice(0, -4)}`,
      `${header}.${claims}.${signature}AAAA`,
      `${json({ ...decode(header), extra: 1 })}.${claims}.${signature}`,
      `${json({ ...decode(header), kid: 'AAAAAAAAAAA' })}.${claims}.${signature}`,
      `${json({ ...decode(header), typ: 'JWT' })}.${claims}.${signature}`,
      `${Buffer.from('not json').toString('base64url')}.${claims}.${signature}`,
      `${json('text')}.${claims}.${signature}`,
      `${token}${'A'.repeat(TOKEN_MAX_LENGTH)}`,
    ];
    for (const one of bad) expect(signer.verify(one, 'master'), one).toBeUndefined();
  });

  it('`alg: none` and HS256 are turned away, whatever they carry (RFC 8725 §2.1)', () => {
    const { signer, token } = setUp();
    const [, claims] = partsOf(token);
    const kid = kidOf(token);
    expect(signer.verify(`${json({ alg: 'none', typ: 'at+jwt', kid })}.${claims}.`, 'master')).toBe(
      undefined,
    );
    const hs = json({ alg: 'HS256', typ: 'at+jwt', kid });
    const mac = createHmac('sha256', 'any key').update(`${hs}.${claims}`).digest('base64url');
    expect(signer.verify(`${hs}.${claims}.${mac}`, 'master')).toBeUndefined();
  });

  it('with its own signature, the claims are still checked: their fields, issuer and 10 minutes', () => {
    const { signer, token, forge } = setUp();
    const header = decode(partsOf(token)[0]);
    const claims = decode(partsOf(token)[1]);
    expect(signer.verify(forge(header, claims), 'master')).toEqual(claims);
    const iat = claims['iat'] as number;
    const bad = [
      { ...claims, iss: 'someone' },
      { ...claims, extra: 1 },
      { ...claims, sub: 'not an id' },
      { ...claims, sid: 'A'.repeat(24) },
      { ...claims, aud: 'nowhere' },
      { ...claims, exp: iat + ACCESS_TOKEN_SECONDS + 1 },
      { ...claims, iat: iat - 1 },
      { ...claims, iat: -1 },
      { ...claims, exp: 1.5 },
      { iss: TOKEN_ISSUER, aud: 'master', sub: ACCOUNT, sid: SESSION },
    ];
    for (const one of bad)
      expect(signer.verify(forge(header, one), 'master'), JSON.stringify(one)).toBeUndefined();
    expect(signer.verify(forge({ ...header, alg: 'ES384' }, claims), 'master')).toBeUndefined();
  });

  it(`a token from up to ${String(CLOCK_SKEW_SECONDS)} seconds ahead counts; one from later does not`, () => {
    const { clock, signer, forge, token } = setUp();
    const header = decode(partsOf(token)[0]);
    const claims = decode(partsOf(token)[1]);
    const iat = (claims['iat'] as number) + CLOCK_SKEW_SECONDS;
    const ahead = { ...claims, iat, nbf: iat, exp: iat + ACCESS_TOKEN_SECONDS };
    expect(signer.verify(forge(header, ahead), 'master')).toBeDefined();
    const later = { ...ahead, iat: iat + 1, nbf: iat + 1, exp: iat + 1 + ACCESS_TOKEN_SECONDS };
    expect(signer.verify(forge(header, later), 'master')).toBeUndefined();
    clock.advance(1_000);
    expect(signer.verify(forge(header, later), 'master')).toBeDefined();
  });

  it('the key turns after 30 days; the one before checks its tokens until they have expired', () => {
    const { clock, signer, token } = setUp();
    clock.advance(KEY_ROTATE_MS - 1);
    const beforeTurn = signer.sign(subject).token;
    expect(kidOf(beforeTurn)).toBe(kidOf(token));

    clock.advance(1);
    const turned = signer.sign(subject).token;
    expect(kidOf(turned)).not.toBe(kidOf(token));
    expect(signer.verify(turned, 'master')).toBeDefined();
    expect(signer.verify(beforeTurn, 'master')).toBeDefined();
    expect(signer.sign(subject).token.split('.')[0]).toBe(turned.split('.')[0]);

    // Signed a moment before the turn, in the second before it: it ends 599 seconds after the turn.
    clock.advance((ACCESS_TOKEN_SECONDS - 2) * 1_000);
    expect(signer.verify(beforeTurn, 'master')).toBeDefined();
    clock.advance(1_000);
    expect(signer.verify(beforeTurn, 'master')).toBeUndefined();
    expect(signer.verify(turned, 'master')).toBeDefined();
  });

  it('the facade reads no longer token than the signer does', () => {
    const input = identityFacade.methods.authenticate.input;
    const ask = (token: string) => ({ token, app: 'master', background: false });
    expect(input.safeParse(ask('x'.repeat(TOKEN_MAX_LENGTH))).success).toBe(true);
    expect(input.safeParse(ask('x'.repeat(TOKEN_MAX_LENGTH + 1))).success).toBe(false);
    expect(input.safeParse(ask('')).success).toBe(false);
  });
});
