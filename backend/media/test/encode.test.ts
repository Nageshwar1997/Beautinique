import { detectFileType } from '@beautinique/backend-media';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';

import {
  createImageEncoder,
  EncodeRefused,
  KEPT_LONG_SIDE,
  MAX_INPUT_PIXELS,
} from '../src/encode.ts';
import { phonePhoto } from './utils/fixtures.ts';

describe('the image encoder', () => {
  const encoder = createImageEncoder();

  test('keeps 24 MP as the pixel limit, and 3200 px as the long side of the kept copy', () => {
    expect(MAX_INPUT_PIXELS).toBe(24_000_000);
    expect(KEPT_LONG_SIDE).toBe(3200);
  });

  test('Q-435: fits a larger image to 3200 px on its long side, keeping its shape', async () => {
    const wide = await sharp({
      create: { width: 4000, height: 100, channels: 3, background: { r: 9, g: 9, b: 9 } },
    })
      .png()
      .toBuffer();
    const meta = await sharp(await encoder.encode(new Uint8Array(wide), 'png')).metadata();
    expect([meta.width, meta.height]).toEqual([3200, 80]);
  });

  test('turns the image upright before it fits it', async () => {
    const fitted = createImageEncoder(MAX_INPUT_PIXELS, 30);
    const after = await fitted.encode(await phonePhoto('jpeg'), 'jpeg');
    const meta = await sharp(after).metadata();
    expect([meta.width, meta.height]).toEqual([15, 30]);
  });

  test.each(['jpeg', 'png', 'webp'] as const)(
    'encodes a %s again in its own type: upright, with no metadata',
    async (type) => {
      const before = await phonePhoto(type);
      const beforeMeta = await sharp(before).metadata();
      expect(beforeMeta.exif).toBeDefined();
      const after = await encoder.encode(before, type);
      expect(detectFileType(after)).toBe(type);
      const meta = await sharp(after).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.iptc).toBeUndefined();
      // Turned by the orientation before it was dropped; smaller than 3200 px, so not made larger.
      expect([meta.width, meta.height]).toEqual([20, 40]);
      expect(Buffer.from(after).includes('PhoneMaker')).toBe(false);
    },
  );

  test('refuses an image of more pixels than the limit, as size', async () => {
    const small = createImageEncoder(100);
    const thrown = await small
      .encode(await phonePhoto('png'), 'png')
      .catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(EncodeRefused);
    expect((thrown as EncodeRefused).reason).toBe('size');
  });

  test('refuses bytes that only start like an image, and a cut image, as type', async () => {
    const fake = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(64).fill(7)]);
    await expect(encoder.encode(fake, 'jpeg')).rejects.toMatchObject({ reason: 'type' });
    const whole = await phonePhoto('jpeg');
    const cut = whole.slice(0, Math.floor(whole.byteLength / 2));
    await expect(encoder.encode(cut, 'jpeg')).rejects.toMatchObject({ reason: 'type' });
  });
});
