import { generateKeyPairSync, randomBytes, sign, verify, type KeyObject } from 'node:crypto';

import type { Clock } from '@beautinique/shared-clock';
import { APPS, type App } from '@beautinique/shared-contracts';
import { enum as enumOf, int, literal, strictObject, string, type output } from 'zod';

/** Who signs every access token (SR-031). */
export const TOKEN_ISSUER = 'beautinique-identity';
/** An access token is good for 10 minutes (SR-028). */
export const ACCESS_TOKEN_SECONDS = 600;
/** A signing key signs for 30 days, then a new one takes over (D-197, D-489). */
export const KEY_ROTATE_MS = 30 * 24 * 60 * 60_000;
/** How far the clocks of a token may disagree: `nbf` only, since identity both signs and checks. */
export const CLOCK_SKEW_SECONDS = 60;
/** The longest token that is read at all. */
export const TOKEN_MAX_LENGTH = 2_048;

const KID_BYTES = 8;
const SEGMENT = /^[A-Za-z0-9_-]+$/;
const OBJECT_ID = /^[a-f0-9]{24}$/;
const KID = /^[A-Za-z0-9_-]{11}$/;
// An ES256 signature in its JWS form: r and s, 32 bytes each (RFC 7518 §3.4).
const SIGNATURE_BYTES = 64;

const headerSchema = strictObject({
  alg: literal('ES256'),
  typ: literal('at+jwt'),
  kid: string().regex(KID),
});

const claimsSchema = strictObject({
  iss: literal(TOKEN_ISSUER),
  aud: enumOf(APPS),
  sub: string().regex(OBJECT_ID),
  sid: string().regex(OBJECT_ID),
  iat: int().nonnegative(),
  nbf: int().nonnegative(),
  exp: int().nonnegative(),
});

/** What an access token says: who (`sub`), which session (`sid`), for which app (`aud`), until when. */
export type AccessClaims = output<typeof claimsSchema>;

export interface TokenSubject {
  accountId: string;
  sessionId: string;
  app: App;
}

export interface SignedToken {
  token: string;
  /** How long its cookie lasts. */
  maxAgeSeconds: number;
}

export interface TokenSigner {
  /** An access token for a session, signed with the key now, which is renewed after 30 days. */
  sign(subject: TokenSubject): SignedToken;
  /**
   * The claims of a good token for the app, or `undefined` for anything else: one answer for every
   * fault, so a caller learns nothing of which (SR-031).
   */
  verify(token: string, app: App): AccessClaims | undefined;
  /** Whether a token signs and checks now: the readiness of the keys. */
  works(): boolean;
}

interface SigningKey {
  kid: string;
  privateKey: KeyObject;
  publicKey: KeyObject;
  createdAt: number;
}

const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

// A segment in its one base64url form, or undefined: no padding, no letter outside the alphabet,
// no second spelling of the same bytes.
function bytesOf(segment: string): Buffer | undefined {
  if (!SEGMENT.test(segment)) return undefined;
  const bytes = Buffer.from(segment, 'base64url');
  return bytes.toString('base64url') === segment ? bytes : undefined;
}

function jsonOf(segment: string): unknown {
  const bytes = bytesOf(segment);
  if (bytes === undefined) return undefined;
  try {
    return JSON.parse(bytes.toString('utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * What a token says of its session and account, without any check: only the keys of the session
 * cache (D-492). An entry there is good for the hash of the very token that `verify` passed, so a
 * token that names another's session finds nothing.
 */
export function unverifiedSubjectOf(
  token: string,
): { sessionId: string; accountId: string } | undefined {
  if (token.length > TOKEN_MAX_LENGTH) return undefined;
  const parts = token.split('.');
  if (parts.length !== 3) return undefined;
  const claims = claimsSchema.safeParse(jsonOf(parts[1] as string));
  return claims.success ? { sessionId: claims.data.sid, accountId: claims.data.sub } : undefined;
}

/** A new P-256 key pair. */
export type KeyPairMaker = () => { privateKey: KeyObject; publicKey: KeyObject };

const p256: KeyPairMaker = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });

/**
 * The access tokens (SR-031, D-489 rule 3): compact JWS with ES256 only, and keys that live in this
 * process's memory alone: a new one at every start and every 30 days, never written anywhere. The
 * key before the newest still checks the tokens it signed, until the last of them has expired.
 * After a restart every older token is turned away, and the app refreshes once (D-477). The tests
 * alone give `keyPair`, to sign what this code never would.
 */
export function createTokenSigner(clock: Clock, keyPair: KeyPairMaker = p256): TokenSigner {
  const newKey = (now: number): SigningKey => ({
    kid: randomBytes(KID_BYTES).toString('base64url'),
    ...keyPair(),
    createdAt: now,
  });
  let current = newKey(clock.now().getTime());
  let previous: (SigningKey & { retireAt: number }) | undefined;

  const keyOf = (kid: string, now: number): SigningKey | undefined => {
    if (kid === current.kid) return current;
    if (previous !== undefined && kid === previous.kid && now < previous.retireAt) return previous;
    return undefined;
  };

  const signer: TokenSigner = {
    sign({ accountId, sessionId, app }) {
      const now = clock.now().getTime();
      if (now - current.createdAt >= KEY_ROTATE_MS) {
        previous = {
          ...current,
          retireAt: now + (ACCESS_TOKEN_SECONDS + CLOCK_SKEW_SECONDS) * 1_000,
        };
        current = newKey(now);
      }
      const iat = Math.floor(now / 1_000);
      const claims: AccessClaims = {
        iss: TOKEN_ISSUER,
        aud: app,
        sub: accountId,
        sid: sessionId,
        iat,
        nbf: iat,
        exp: iat + ACCESS_TOKEN_SECONDS,
      };
      const input = `${encode({ alg: 'ES256', typ: 'at+jwt', kid: current.kid })}.${encode(claims)}`;
      const signature = sign('sha256', Buffer.from(input), {
        key: current.privateKey,
        dsaEncoding: 'ieee-p1363',
      });
      return {
        token: `${input}.${signature.toString('base64url')}`,
        maxAgeSeconds: ACCESS_TOKEN_SECONDS,
      };
    },

    verify(token, app) {
      if (token.length > TOKEN_MAX_LENGTH) return undefined;
      const parts = token.split('.');
      if (parts.length !== 3) return undefined;
      const [headerPart, claimsPart, signaturePart] = parts as [string, string, string];
      const header = headerSchema.safeParse(jsonOf(headerPart));
      if (!header.success) return undefined;
      const now = clock.now().getTime();
      const key = keyOf(header.data.kid, now);
      const signature = bytesOf(signaturePart);
      if (key === undefined || signature?.length !== SIGNATURE_BYTES) return undefined;
      const signed = verify(
        'sha256',
        Buffer.from(`${headerPart}.${claimsPart}`),
        { key: key.publicKey, dsaEncoding: 'ieee-p1363' },
        signature,
      );
      if (!signed) return undefined;
      const claims = claimsSchema.safeParse(jsonOf(claimsPart));
      if (!claims.success) return undefined;
      const { aud, nbf, exp, iat } = claims.data;
      const seconds = Math.floor(now / 1_000);
      if (aud !== app || nbf > seconds + CLOCK_SKEW_SECONDS || seconds >= exp) return undefined;
      // Only this code signs, so a longer life than its own is not one of its tokens.
      if (exp - iat > ACCESS_TOKEN_SECONDS) return undefined;
      return claims.data;
    },

    works() {
      const probe = signer.sign({
        accountId: '0'.repeat(24),
        sessionId: '0'.repeat(24),
        app: 'master',
      });
      return signer.verify(probe.token, 'master') !== undefined;
    },
  };
  return Object.freeze(signer);
}
