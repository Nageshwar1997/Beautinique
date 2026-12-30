import { describe, expect, it } from 'vitest';

import { timeLeft } from '../src/countdown.ts';
import {
  authenticatorCode,
  newPassword,
  passwordStepSchema,
  recoveryCode,
  setupTokenSchema,
} from '../src/schemas.ts';

// The checks before a call: the same rules as identity (SR-013, DS-10.4), in the app's words.

const issue = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.success ? undefined : result.error?.issues[0]?.message;

describe('a new password', () => {
  it('is counted in characters, not in UTF-16 units', () => {
    expect(newPassword.safeParse('a'.repeat(12)).success).toBe(true);
    // Twelve emoji are 24 units but 12 characters.
    expect(newPassword.safeParse('🙂'.repeat(12)).success).toBe(true);
    expect(issue(newPassword.safeParse('🙂'.repeat(11)))).toBe('Use at least 12 characters.');
    expect(newPassword.safeParse('🙂'.repeat(128)).success).toBe(true);
    expect(issue(newPassword.safeParse('a'.repeat(129)))).toBe('Use at most 128 characters.');
  });

  it('has no other rule: spaces and words are fine', () => {
    expect(newPassword.safeParse('amber kettle orchard sky').success).toBe(true);
  });
});

describe('the codes', () => {
  it("the authenticator's code is 6 digits", () => {
    expect(authenticatorCode.safeParse('012345').success).toBe(true);
    expect(issue(authenticatorCode.safeParse('12345'))).toBe(
      'Enter the 6-digit code from your authenticator app',
    );
    expect(authenticatorCode.safeParse('12345a').success).toBe(false);
  });

  it('a recovery code as it was shown, in any case, with or without the dash', () => {
    for (const code of [
      'ABCDE-23456',
      'abcde-23456',
      'ABCDE23456',
      'ABCDE 23456',
      ' ABCDE-23456 ',
    ]) {
      expect(recoveryCode.safeParse(code).success).toBe(true);
    }
    for (const code of ['ABCDE-12345', 'ABCD-23456', 'ABCDE--23456', '']) {
      expect(issue(recoveryCode.safeParse(code))).toBe('Enter a recovery code, like ABCDE-23456');
    }
  });
});

describe('the forms', () => {
  it('sign-in wants an email and a password', () => {
    expect(issue(passwordStepSchema.safeParse({ email: 'not an email', password: 'x' }))).toBe(
      'Enter an email address, like name@example.com',
    );
    expect(issue(passwordStepSchema.safeParse({ email: 'asha@example.com', password: '' }))).toBe(
      'Enter your password',
    );
  });

  it('a setup token is pasted alone', () => {
    expect(setupTokenSchema.safeParse({ token: '  abc  ' }).data).toEqual({ token: 'abc' });
    expect(issue(setupTokenSchema.safeParse({ token: 'x'.repeat(65) }))).toBe(
      'The code is shorter than this. Paste only the code.',
    );
  });
});

describe('timeLeft', () => {
  it('reads like a clock', () => {
    expect(timeLeft(0)).toBe('0:00');
    expect(timeLeft(9)).toBe('0:09');
    expect(timeLeft(75)).toBe('1:15');
    expect(timeLeft(600)).toBe('10:00');
    expect(timeLeft(3599)).toBe('59:59');
  });

  it('from an hour on: the hours and the minutes, never less than what is left', () => {
    expect(timeLeft(3600)).toBe('1 h 0 min');
    expect(timeLeft(40_741)).toBe('11 h 20 min');
  });
});
