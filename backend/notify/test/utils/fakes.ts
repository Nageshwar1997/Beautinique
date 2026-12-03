import type { CodeEmail } from '../../src/email/codes.ts';
import {
  EmailNotSent,
  reasonOf,
  type EmailTransport,
  type OutgoingEmail,
} from '../../src/email/transport.ts';

/**
 * The email API's fake for the tests (docs/RULES.md §4.2): it keeps every email it took, and it
 * answers with a status the test sets (429, 5xx, a timeout) for as many sends as asked.
 */
export function fakeTransport(name: EmailTransport['name'] = 'brevo') {
  const sent: OutgoingEmail[] = [];
  const failures: (number | 'timeout')[] = [];
  let next = 1;
  return {
    sent,
    /** The next sends fail like this, one each, in order. */
    failNext(...answers: (number | 'timeout')[]) {
      failures.push(...answers);
    },
    transport: {
      name,
      send(email: OutgoingEmail) {
        const failure = failures.shift();
        if (failure === 'timeout') {
          return Promise.reject(new EmailNotSent('unavailable', undefined, 'Fake did not answer.'));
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
