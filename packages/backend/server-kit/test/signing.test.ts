import { createHash, createHmac } from 'node:crypto';

import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, it } from 'vitest';

import { createVerifier, signCall, SIGNATURE_WINDOW_MS, type SigningKey } from '../src/signing.ts';
import { BIG_INPUT_MS, cpuBudget } from './utils/budget.ts';
import { NOW } from './utils/fixtures.ts';

const key: SigningKey = { id: 'k1', secret: 'a-test-secret-of-the-test-only' };
const body = JSON.stringify({ input: { orderId: 'o1' }, requestId: 'req-1' });

function setup(keys: SigningKey[] = [key]) {
  const clock = createFakeClock(NOW);
  return { clock, verifier: createVerifier(keys, clock) };
}

// A verifier whose clock can be set back too: `at` sets it.
function setupAt(ms: number) {
  const clock = createFakeClock(new Date(ms));
  const verifier = createVerifier([key], clock);
  const at = (time: number) => {
    clock.set(new Date(time));
  };
  const send = (nonce: string) =>
    verifier.verify('a.b', body, signCall(key, 'a.b', body, clock.now(), nonce));
  return { at, send };
}

const W = SIGNATURE_WINDOW_MS;

// RULES CR-40: each 1,000 calls get a budget of their own, ten times what they take. A change that
// makes each call walk the whole list fails within the first few thousand calls, not after all of
// them: the mutation run reaches these tests three times for one change, with no bail.
const CALLS_PER_BUDGET = 1_000;
const CPU_MS_PER_BUDGET = 250;

// Sends `count` calls with the nonces n0, n1 and so on, each of which is accepted.
function fill(send: (nonce: string) => { ok: boolean }, count: number): void {
  let budget = cpuBudget(CPU_MS_PER_BUDGET);
  for (let n = 0; n < count; n += 1) {
    expect(send(`n${String(n)}`).ok).toBe(true);
    if ((n + 1) % CALLS_PER_BUDGET === 0) {
      budget.check();
      budget = cpuBudget(CPU_MS_PER_BUDGET);
    }
  }
  budget.check();
}

describe('signed calls between services (SR-071)', () => {
  it('SR-071: a call that is signed right, in time, is accepted', () => {
    const { verifier } = setup();
    const headers = signCall(key, 'commerce.getOrder', body, NOW, 'n1');

    expect(verifier.verify('commerce.getOrder', body, headers)).toEqual({ ok: true });
  });

  it('SR-071: a call that is not signed, or is signed by a key that is not known, is turned away', () => {
    const { verifier } = setup();
    const headers = signCall(key, 'commerce.getOrder', body, NOW, 'n1');

    expect(verifier.verify('commerce.getOrder', body, {})).toEqual({
      ok: false,
      reason: 'unsigned',
    });
    for (const missing of Object.keys(headers)) {
      const partial: Record<string, string | undefined> = { ...headers, [missing]: undefined };
      expect(verifier.verify('commerce.getOrder', body, partial), missing).toEqual({
        ok: false,
        reason: 'unsigned',
      });
    }
    const other = signCall({ id: 'k9', secret: 'x' }, 'commerce.getOrder', body, NOW, 'n2');
    expect(verifier.verify('commerce.getOrder', body, other)).toEqual({
      ok: false,
      reason: 'unknown-key',
    });
  });

  it('SR-071: a body, a call or a key that is not the signed one is a bad signature', () => {
    const { verifier } = setup([key, { id: 'k2', secret: 'another-test-secret' }]);
    const headers = signCall(key, 'commerce.getOrder', body, NOW, 'n1');
    const bad = { ok: false, reason: 'bad-signature' };

    expect(verifier.verify('commerce.getOrder', `${body} `, headers)).toEqual(bad);
    expect(verifier.verify('commerce.cancelOrder', body, headers)).toEqual(bad);
    expect(verifier.verify('commerce.getOrder', body, { ...headers, 'x-bq-key-id': 'k2' })).toEqual(
      bad,
    );
    expect(verifier.verify('commerce.getOrder', body, { ...headers, 'x-bq-nonce': 'n2' })).toEqual(
      bad,
    );
    expect(
      verifier.verify('commerce.getOrder', body, { ...headers, 'x-bq-signature': 'zz' }),
    ).toEqual(bad);
    expect(
      verifier.verify('commerce.getOrder', body, {
        ...headers,
        'x-bq-signature': headers['x-bq-signature'].slice(2),
      }),
    ).toEqual(bad);
  });

  it('SR-071: the time is part of the signature, so it cannot be moved to make an old call new', () => {
    const { verifier, clock } = setup();
    const old = signCall(
      key,
      'commerce.getOrder',
      body,
      new Date(NOW.getTime() - SIGNATURE_WINDOW_MS - 1),
      'n1',
    );

    expect(verifier.verify('commerce.getOrder', body, old)).toEqual({ ok: false, reason: 'stale' });
    expect(
      verifier.verify('commerce.getOrder', body, {
        ...old,
        'x-bq-timestamp': String(clock.now().getTime()),
      }),
    ).toEqual({ ok: false, reason: 'bad-signature' });
  });

  it('SR-071: a call is good for a minute either side of now, and not a moment more', () => {
    const { verifier, clock } = setup();
    const at = (ms: number, nonce: string) =>
      signCall(key, 'commerce.getOrder', body, new Date(NOW.getTime() + ms), nonce);

    expect(verifier.verify('commerce.getOrder', body, at(-SIGNATURE_WINDOW_MS, 'a'))).toEqual({
      ok: true,
    });
    expect(verifier.verify('commerce.getOrder', body, at(SIGNATURE_WINDOW_MS, 'b'))).toEqual({
      ok: true,
    });
    expect(
      verifier.verify('commerce.getOrder', body, at(SIGNATURE_WINDOW_MS + 1, 'c')),
    ).toMatchObject({ reason: 'stale' });
    clock.advance(1);
    expect(verifier.verify('commerce.getOrder', body, at(-SIGNATURE_WINDOW_MS, 'd'))).toMatchObject(
      { reason: 'stale' },
    );
    const garbage = { ...at(0, 'e'), 'x-bq-timestamp': 'not-a-time' };
    expect(verifier.verify('commerce.getOrder', body, garbage)).toMatchObject({ reason: 'stale' });
  });

  it('SR-071: the same call sent twice is turned away the second time', () => {
    const { verifier } = setup();
    const headers = signCall(key, 'commerce.getOrder', body, NOW, 'n1');

    expect(verifier.verify('commerce.getOrder', body, headers)).toEqual({ ok: true });
    expect(verifier.verify('commerce.getOrder', body, headers)).toEqual({
      ok: false,
      reason: 'replayed',
    });
  });

  it('SR-071: a call that is not signed right does not use up a nonce', () => {
    const { verifier } = setup();
    const headers = signCall(key, 'commerce.getOrder', body, NOW, 'n1');

    expect(verifier.verify('commerce.getOrder', `${body} `, headers)).toMatchObject({
      reason: 'bad-signature',
    });
    expect(verifier.verify('commerce.getOrder', body, headers)).toEqual({ ok: true });
  });

  it('SR-071: the keys can be changed one at a time: both are accepted while both are known', () => {
    const next: SigningKey = { id: 'k2', secret: Buffer.from('a-new-secret-for-the-test-only') };
    const { verifier } = setup([key, next]);

    expect(verifier.verify('a.b', body, signCall(key, 'a.b', body, NOW, 'n1'))).toEqual({
      ok: true,
    });
    expect(verifier.verify('a.b', body, signCall(next, 'a.b', body, NOW, 'n2'))).toEqual({
      ok: true,
    });
  });
});

describe('signed calls: the edges (RULES RT-22)', () => {
  it('SR-071: the signature is HMAC-SHA256 of the call, the time, the nonce and the SHA-256 of the body, in hex', () => {
    const headers = signCall(key, 'commerce.getOrder', body, NOW, 'n1');
    const bodyHash = createHash('sha256').update(body).digest('hex');
    const text = `bq-call-v1\ncommerce.getOrder\n${String(NOW.getTime())}\nn1\n${bodyHash}`;
    expect(headers['x-bq-signature']).toBe(
      createHmac('sha256', key.secret).update(text).digest('hex'),
    );
  });

  it('SR-071: a nonce counts for the whole window, the last millisecond too', () => {
    const { verifier, clock } = setup();
    const headers = signCall(key, 'a.b', body, NOW, 'n1');
    expect(verifier.verify('a.b', body, headers).ok).toBe(true);
    clock.advance(SIGNATURE_WINDOW_MS);
    expect(verifier.verify('a.b', body, headers)).toEqual({ ok: false, reason: 'replayed' });
  });

  it('SR-071: a call signed by a clock that is ahead cannot be sent again while it is in time', () => {
    const { verifier, clock } = setup();
    // Signed half a window ahead of the verifier's clock: it comes early, and is in time until a
    // window after its own time.
    const headers = signCall(key, 'a.b', body, new Date(NOW.getTime() + W / 2), 'n1');
    expect(verifier.verify('a.b', body, headers)).toEqual({ ok: true });

    clock.advance(W + 1);
    expect(verifier.verify('a.b', body, headers)).toEqual({ ok: false, reason: 'replayed' });
    clock.advance(W / 2 - 1);
    expect(verifier.verify('a.b', body, headers)).toEqual({ ok: false, reason: 'replayed' });
    clock.advance(1);
    expect(verifier.verify('a.b', body, headers)).toEqual({ ok: false, reason: 'stale' });
  });

  it('SR-071: a call signed by a clock that is behind is remembered until its own time is out', () => {
    const { verifier, clock } = setup();
    // Signed half a window behind: it is out of time half a window from now, and so is its nonce.
    const late = (nonce: string) =>
      signCall(key, 'a.b', body, new Date(NOW.getTime() - W / 2), nonce);
    expect(verifier.verify('a.b', body, late('n1'))).toEqual({ ok: true });
    clock.advance(W / 2);
    expect(verifier.verify('a.b', body, late('n1'))).toEqual({ ok: false, reason: 'replayed' });
    clock.advance(1);
    expect(verifier.verify('a.b', body, late('n1'))).toEqual({ ok: false, reason: 'stale' });
    // The nonce is free once its call is out of time: a new call may use it again.
    expect(verifier.verify('a.b', body, signCall(key, 'a.b', body, clock.now(), 'n1'))).toEqual({
      ok: true,
    });
  });
});

describe('signed calls: the old nonces are forgotten only when the list is full (SR-007)', () => {
  it('SR-007: while there is room nothing is forgotten, so a nonce stays seen when the clock steps back', () => {
    const start = NOW.getTime();
    const { at, send } = setupAt(start + 10 * W);
    expect(send('first').ok).toBe(true);
    at(start + 11 * W + 1);
    expect(send('second').ok).toBe(true);
    at(start + 10 * W + 1);
    expect(send('first')).toEqual({ ok: false, reason: 'replayed' });
  });
});

// Last in the file: the tests above fail a change to the forgetting at once, before these would run
// it 10,000 times.
describe('signed calls: a full list of 10,000 nonces (RULES CR-40)', () => {
  it(
    'SR-007, CR-40: the nonces are kept for the window only and are never more than 10,000',
    () => {
      const { verifier, clock } = setup();
      const send = (nonce: string) =>
        verifier.verify('a.b', body, signCall(key, 'a.b', body, clock.now(), nonce));

      fill(send, 10_000);
      // Full: the oldest goes, so a new call is accepted, and the newest is still remembered.
      expect(send('fresh').ok).toBe(true);
      expect(send('n9999')).toEqual({ ok: false, reason: 'replayed' });
      // After the window, the old ones are forgotten (swept when the list is full).
      clock.advance(SIGNATURE_WINDOW_MS + 1);
      expect(send('n9999').ok).toBe(true);
    },
    BIG_INPUT_MS,
  );

  it(
    'SR-007: when the list is full of nonces in their window, the oldest one goes, and only it',
    () => {
      const { verifier, clock } = setup();
      const send = (nonce: string) =>
        verifier.verify('a.b', body, signCall(key, 'a.b', body, clock.now(), nonce));
      // `again` is seen first; the others half a window later; then `again` once more after its
      // window, which makes it the newest. So when the list is full, n0 is the oldest.
      expect(send('again').ok).toBe(true);
      clock.advance(SIGNATURE_WINDOW_MS / 2);
      fill(send, 9_998);
      clock.advance(SIGNATURE_WINDOW_MS / 2 + 1);
      expect(send('again').ok).toBe(true);
      expect(send('last').ok).toBe(true);
      // Full: n0 goes, and only it.
      expect(send('fresh').ok).toBe(true);
      expect(send('again')).toEqual({ ok: false, reason: 'replayed' });
      expect(send('n1')).toEqual({ ok: false, reason: 'replayed' });
      expect(send('n0').ok).toBe(true);
    },
    BIG_INPUT_MS,
  );

  it(
    'SR-007: when full, the nonces past their window go, and one still in it stays even when it is the oldest',
    () => {
      const start = NOW.getTime();
      const { at, send } = setupAt(start + 10 * W);
      // `kept` is seen first; then the clock steps back and the list fills with nonces that are
      // older than `kept`, and `edge`, which is exactly one window old when the list is full.
      expect(send('kept').ok).toBe(true);
      at(start + 7 * W);
      fill(send, 9_998);
      at(start + 9 * W + 1);
      expect(send('edge').ok).toBe(true);
      // Full: the old ones go, and only them: `kept` (the oldest in the list) and `edge` stay.
      at(start + 10 * W + 1);
      expect(send('new').ok).toBe(true);
      expect(send('kept')).toEqual({ ok: false, reason: 'replayed' });
      expect(send('edge')).toEqual({ ok: false, reason: 'replayed' });
      expect(send('n0').ok).toBe(true);
    },
    BIG_INPUT_MS,
  );
});
