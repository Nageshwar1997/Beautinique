import { describe, expect, test } from 'vitest';

import { NOTIFY_SETTINGS } from '../src/settings.ts';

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
});
