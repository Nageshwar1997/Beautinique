import { parseSealingKey } from '@beautinique/backend-crypto';
import { generateSealingKeyPair, parseOpeningKey } from '@beautinique/backend-crypto/break-glass';

import type { CodeEmail } from '../../src/email/codes.ts';
import {
  EmailNotSent,
  reasonOf,
  type EmailTransport,
  type OutgoingEmail,
} from '../../src/email/transport.ts';
import {
  PushNotSent,
  type PushMessage,
  type PushTarget,
  type PushTransport,
} from '../../src/push/transport.ts';

/**
 * The email API's fake for the tests (docs/RULES.md §4.2): it keeps every email it took, and it
 * answers with a status the test sets (429, 5xx, a timeout) for as many sends as asked.
 */
export function fakeTransport(name: EmailTransport['name'] = 'brevo') {
  const sent: OutgoingEmail[] = [];
  const failures: (number | 'timeout' | 'unread')[] = [];
  let next = 1;
  return {
    sent,
    /** The next sends fail like this, one each, in order. */
    failNext(...answers: (number | 'timeout' | 'unread')[]) {
      failures.push(...answers);
    },
    transport: {
      name,
      send(email: OutgoingEmail) {
        const failure = failures.shift();
        if (failure === 'timeout') {
          return Promise.reject(new EmailNotSent('unavailable', undefined, 'Fake did not answer.'));
        }
        if (failure === 'unread') {
          return Promise.reject(
            new EmailNotSent('unavailable', undefined, 'Fake gave no message id.', true),
          );
        }
        if (failure !== undefined) {
          return Promise.reject(
            new EmailNotSent(reasonOf(failure), failure, `Fake answered ${String(failure)}.`),
          );
        }
        sent.push(email);
        const messageId = `<fake-${String(next)}@example.test>`;
        next += 1;
        return Promise.resolve({ messageId });
      },
    } satisfies EmailTransport,
  };
}

/** A logger that keeps what it was given. */
export function memoryLogger() {
  type Entry = { fields: Readonly<Record<string, unknown>>; message: string };
  const errors: Entry[] = [];
  const warns: Entry[] = [];
  const infos: Entry[] = [];
  return {
    errors,
    warns,
    infos,
    error(fields: Readonly<Record<string, unknown>>, message: string) {
      errors.push({ fields, message });
    },
    warn(fields: Readonly<Record<string, unknown>>, message: string) {
      warns.push({ fields, message });
    },
    info(fields: Readonly<Record<string, unknown>>, message: string) {
      infos.push({ fields, message });
    },
  };
}

/** A code's email as identity asks for it, with only what a test changes. */
export function codeEmailOf(change: Partial<CodeEmail> = {}): CodeEmail {
  return {
    to: 'asha.verma@example.com',
    app: 'seller',
    purpose: 'signIn',
    code: '482913',
    validMinutes: 10,
    requestedAt: new Date('2026-12-02T16:45:00.000Z'),
    browser: 'Chrome on Windows',
    ...change,
  };
}

/**
 * The push services' fake for the tests: it keeps each push with its endpoint, and answers with what
 * the test sets for an endpoint (`gone`, or a status that throws) as many times as asked.
 */
export function fakePush(name: PushTransport['name'] = 'webpush') {
  const sent: { endpoint: string; message: PushMessage }[] = [];
  const answers = new Map<string, ('gone' | number)[]>();
  return {
    sent,
    /** The next pushes to this endpoint answer like this, one each, in order. */
    answerNext(endpoint: string, ...next: ('gone' | number)[]) {
      answers.set(endpoint, [...(answers.get(endpoint) ?? []), ...next]);
    },
    transport: {
      name,
      publicKey: `B${'A'.repeat(86)}`,
      send(target: PushTarget, message: PushMessage) {
        const answer = answers.get(target.endpoint)?.shift();
        if (answer === 'gone') return Promise.resolve('gone' as const);
        if (answer !== undefined) {
          const reason = answer === 429 ? 'rateLimited' : answer >= 500 ? 'unavailable' : 'refused';
          return Promise.reject(
            new PushNotSent(reason, answer, `Fake answered ${String(answer)}.`),
          );
        }
        sent.push({ endpoint: target.endpoint, message });
        return Promise.resolve('sent' as const);
      },
    } satisfies PushTransport,
  };
}

/** A browser's push subscription at an allowed host, with its keys (RFC 8291's sizes). */
export function subscriptionOf(token: string) {
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${token}`,
    p256dh: `B${'Q'.repeat(86)}`,
    auth: 'A'.repeat(22),
  };
}

const pair = generateSealingKeyPair('h1');
/** The keys of the tests' legal hold (D-554 rule 15): only a test has the private one. */
export const TEST_HOLD_KEY = parseSealingKey(pair.publicKey, 'NOTIFY_HOLD_PUBLIC_KEY');
export const TEST_OPENING_KEY = parseOpeningKey(pair.privateKey);
