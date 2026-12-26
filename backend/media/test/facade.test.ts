import { MEDIA_TRANSFORMATIONS } from '@beautinique/shared-contracts';
import { describe, expect, test } from 'vitest';

import { mediaFacade } from '../src/facade.ts';

describe('publicUrls (SR-096)', () => {
  const input = (transformation: string) => ({
    assetIds: ['p7Qm2xKc9LwT4nB8vR1sAa'],
    purpose: 'catalog.product_image',
    transformation,
  });

  test('takes each named transformation of the contracts', () => {
    expect(MEDIA_TRANSFORMATIONS).toContain('fit-160');
    for (const name of MEDIA_TRANSFORMATIONS) {
      expect(mediaFacade.methods.publicUrls.input.parse(input(name))).toEqual(input(name));
    }
  });

  test('refuses any other, and says the names it takes', () => {
    for (const name of ['card', 'fit-161', 'fit_160', 'FIT-160', '']) {
      const { success, error } = mediaFacade.methods.publicUrls.input.safeParse(input(name));
      expect(success, name).toBe(false);
      expect(error?.issues).toMatchObject([
        {
          path: ['transformation'],
          message:
            'transformation is fit-160, fit-320, fit-480, fit-640, fit-960, fit-1280, fit-1600, fit-1920.',
        },
      ]);
    }
  });
});
