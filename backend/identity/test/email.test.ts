import { describe, expect, it } from 'vitest';

import { EMAIL_PROBLEM_MESSAGES, mailboxKeyOf, normalizeEmail } from '../src/email.ts';

describe('normalizeEmail (SR-092)', () => {
  it.each([
    ['  Owner@Gmail.COM ', 'owner@gmail.com', 'owner@gmail.com'],
    ['Owner+Seller.1@gmail.com', 'owner+seller.1@gmail.com', 'owner@gmail.com'],
    ['o.w.n.e.r@gmail.com', 'o.w.n.e.r@gmail.com', 'o.w.n.e.r@gmail.com'],
    ['owner@bücher.example', 'owner@xn--bcher-kva.example', 'owner@xn--bcher-kva.example'],
    ['owner+a+b@x.example', 'owner+a+b@x.example', 'owner@x.example'],
    ['+only@x.example', '+only@x.example', '+only@x.example'],
  ])('%s is %s, inbox %s', (input, emailNorm, mailboxKey) => {
    expect(normalizeEmail(input)).toEqual({ ok: true, emailNorm, mailboxKey });
  });

  it.each([
    ['owner@gmail.com.', 'the last dot'],
    ['owner+x@gmail.com.evil.example', 'text after the domain'],
  ])('%s is another email, not gmail.com (%s)', (input) => {
    const result = normalizeEmail(input);
    if (result.ok) expect(result.emailNorm).not.toBe('owner+x@gmail.com');
    else expect(result.problem).toBe('not-an-email');
  });

  it.each([
    'owner',
    '@gmail.com',
    'owner@',
    'a@b@gmail.com',
    'owner@localhost',
    'owner@-x.example',
    'owner@x-.example',
    'owner@x..example',
    'own er@gmail.com',
    '.owner@gmail.com',
    'owner.@gmail.com',
    'ow..ner@gmail.com',
    'ow"ner@gmail.com',
    `${'a'.repeat(65)}@gmail.com`,
    `owner@${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(60)}.com`,
  ])('%s is not an email', (input) => {
    expect(normalizeEmail(input)).toEqual({ ok: false, problem: 'not-an-email' });
  });

  it('a local part out of ASCII is refused with its own message', () => {
    expect(normalizeEmail('ówner@gmail.com')).toEqual({ ok: false, problem: 'not-ascii' });
    expect(EMAIL_PROBLEM_MESSAGES['not-ascii']).toMatch(/before the @/);
  });

  it('a local part of 64 characters is fine, and the mailbox key of a plain email is itself', () => {
    const result = normalizeEmail(`${'a'.repeat(64)}@gmail.com`);
    expect(result.ok).toBe(true);
    expect(mailboxKeyOf('owner@gmail.com')).toBe('owner@gmail.com');
  });
});
