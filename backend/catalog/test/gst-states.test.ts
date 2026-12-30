import { gstinSchema, makeDummyGstin } from '@beautinique/shared-validators';
import { describe, expect, it } from 'vitest';

import { gstStateCodeOf } from '../src/gst-states.ts';

describe('the state in a GSTIN (D-552 rule 9)', () => {
  it.each([
    ['Jammu and Kashmir', 1, '01'],
    ['Delhi', 7, '07'],
    ['Maharashtra', 27, '27'],
    ['Telangana', 36, '36'],
    // The three whose GST code is another than their LGD code.
    ['Andhra Pradesh', 28, '37'],
    ['Ladakh', 37, '38'],
    ['Dadra and Nagar Haveli and Daman and Diu', 38, '26'],
  ])('%s: LGD %i is %s in a GSTIN', (_name, lgd, gst) => {
    expect(gstStateCodeOf(lgd)).toBe(gst);
  });

  it('every state has one of its own, that a GSTIN can start with', () => {
    // LGD's 36 states and union territories: 25 and 26 are one since 2020, numbered 38.
    const codes = Array.from({ length: 38 }, (_, at) => at + 1).filter(
      (code) => code !== 25 && code !== 26,
    );
    const gst = codes.map(gstStateCodeOf);
    expect(new Set(gst).size).toBe(36);
    for (const code of gst) {
      expect(makeDummyGstin(code).startsWith(code)).toBe(true);
      expect(gstinSchema.safeParse(makeDummyGstin(code)).success).toBe(false);
    }
  });
});
