import { hashToken } from '@beautinique/backend-crypto';
import { createFakeClock } from '@beautinique/shared-clock';
import { ObjectId, type Db } from 'mongodb';
import { describe, expect, it } from 'vitest';

import { createSessions, SESSIONS, type SessionRecord } from '../src/sessions.ts';
import { createTokenSigner } from '../src/tokens.ts';

const START = new Date('2026-12-04T06:00:00.000Z');
const MINUTE = 60_000;
const HOME = '203.0.113.20';
// 32 bytes in base64url, as a refresh token's secret is.
const SECRET = 'A'.repeat(43);
const NEXT = 'B'.repeat(43);

describe('a refresh that loses its write (D-489 rule 5)', () => {
  it('SR-028: two refreshes at the same moment that each turn the token first: this one gets none', async () => {
    const clock = createFakeClock(START);
    const _id = new ObjectId();
    const record: SessionRecord = {
      _id,
      accountId: new ObjectId().toHexString(),
      personId: new ObjectId().toHexString(),
      family: 'staff',
      app: 'master',
      deviceId: 'device-1',
      authenticator: true,
      stepUpUntil: null,
      createdAt: START,
      lastActiveAt: START,
      expiresAt: new Date(START.getTime() + 30 * MINUTE),
      maxUntil: new Date(START.getTime() + 12 * 60 * MINUTE),
      refresh: {
        current: hashToken(SECRET),
        previous: null,
        salt: null,
        orphan: null,
        rotatedAt: START,
        rotatedDevice: 'device-1',
        rotatedNetwork: HOME,
      },
      endedAt: null,
      endReason: null,
    };
    // Each read sees the session as it was, and each guarded write finds that another refresh
    // has turned the token in between: matched by nothing.
    const asked: string[] = [];
    const sessions = {
      findOne: () => {
        asked.push('read');
        return Promise.resolve(record);
      },
      updateOne: (filter: Record<string, unknown>) => {
        asked.push(`write ${String(filter['refresh.current'] === record.refresh.current)}`);
        return Promise.resolve({ matchedCount: 0, modifiedCount: 0 });
      },
    };
    const db = {
      collection: (name: string) => {
        expect(name).toBe(SESSIONS);
        return sessions;
      },
    } as unknown as Db;
    const api = createSessions({
      db,
      clock,
      signer: createTokenSigner(clock),
      grants: () => Promise.resolve([]),
      nextSecret: () => NEXT,
    });

    expect(await api.refresh(`${_id.toHexString()}.${SECRET}`, 'device-1', HOME)).toEqual({
      kind: 'refused',
    });
    // Twice at most, then no answer: the other refresh's cookies are the ones that count.
    expect(asked).toEqual(['read', 'write true', 'read', 'write true']);
  });
});
