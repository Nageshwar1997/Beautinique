import { describe, expect, test } from 'vitest';

import { emailCapSettings } from '../src/email/caps.ts';
import { checkNotifySettings, NOTIFY_SETTINGS } from '../src/settings.ts';

// What Master's Settings page shows the owner: plain words, never a number of the docs.
const DOC_NUMBER = /\b(?:D|SR|AC|Q|R|CR|RT|DS|DD|OT)-\d+/;

describe("notify's settings on Master's page (D-522)", () => {
  test('each title and description is plain words, with no number of the docs', () => {
    expect(NOTIFY_SETTINGS.length).toBeGreaterThan(0);
    for (const setting of NOTIFY_SETTINGS) {
      expect(setting.title, setting.key).not.toMatch(DOC_NUMBER);
      expect(setting.description, setting.key).not.toMatch(DOC_NUMBER);
    }
  });

  test('the room for codes leaves a place in the day for the other lines, whichever of the two changes', () => {
    const refusal = 'The room kept for codes must be smaller than the emails in a day.';
    const after = (key: string, dayTotal: number, otpReserved: number) =>
      checkNotifySettings(
        key,
        (setting) =>
          (setting.key === emailCapSettings.dayTotal.key ? dayTotal : otpReserved) as never,
      );
    for (const { key } of [emailCapSettings.dayTotal, emailCapSettings.otpReserved]) {
      expect(after(key, 300, 60), key).toBeUndefined();
      expect(after(key, 61, 60), key).toBeUndefined();
      expect(after(key, 60, 60), key).toBe(refusal);
      expect(after(key, 60, 300), key).toBe(refusal);
    }
    // Another setting is not held back by two that were wrong before it.
    expect(after(emailCapSettings.warnPercent.key, 60, 60)).toBeUndefined();
  });
});
