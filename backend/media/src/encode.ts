import type { ImageType } from '@beautinique/backend-media';
import sharp from 'sharp';

/** The most pixels a private image may have before it is decoded (D-495 rule 2). */
export const MAX_INPUT_PIXELS = 24_000_000;

/**
 * The longest side of the kept copy (D-495 rule 2, Q-435): a 24 MP photo kept whole took up to
 * 227 MB more in 512 MB; fitted to 3200 px, 81 MB. A smaller image is never made larger.
 */
export const KEPT_LONG_SIDE = 3200;

/** Why an image could not be encoded again: too many pixels, or not a whole image of its type. */
export type EncodeRefusal = 'size' | 'type';

/** An image that libvips will not decode, or that is larger than `MAX_INPUT_PIXELS`. */
export class EncodeRefused extends Error {
  override readonly name = 'EncodeRefused';
  readonly reason: EncodeRefusal;

  constructor(reason: EncodeRefusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

export interface ImageEncoder {
  /**
   * The image encoded again in its own type (SR-062, D-495 rule 2): turned upright by its EXIF
   * orientation first, fitted to `KEPT_LONG_SIDE`, then with no metadata at all (EXIF, the
   * location, ICC beyond sRGB).
   */
  encode(bytes: Uint8Array, type: ImageType): Promise<Uint8Array>;
}

// One image at a time, and no cache: the process has 512 MB (R-007), and the heavy queue runs one
// job at a time anyway.
sharp.cache(false);
sharp.concurrency(1);

/** The encoder of the private images on `sharp` (libvips). */
export function createImageEncoder(
  maxPixels: number = MAX_INPUT_PIXELS,
  longSide: number = KEPT_LONG_SIDE,
): ImageEncoder {
  return {
    async encode(bytes, type) {
      const image = sharp(bytes, {
        limitInputPixels: maxPixels,
        // A broken or cut image is refused, not encoded with a grey half.
        failOn: 'truncated',
        sequentialRead: true,
      })
        .rotate()
        .resize({ width: longSide, height: longSide, fit: 'inside', withoutEnlargement: true });
      const typed =
        type === 'jpeg'
          ? // Not mozjpeg: the same photo took 9 seconds against 1 at one CPU (Render's is 0.1).
            image.jpeg({ quality: 85 })
          : type === 'png'
            ? image.png({ compressionLevel: 9 })
            : image.webp({ quality: 85 });
      try {
        return new Uint8Array(await typed.toBuffer());
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new EncodeRefused(
          /pixel limit/i.test(message) ? 'size' : 'type',
          `The image could not be encoded again: ${message.slice(0, 200)}`,
        );
      }
    },
  };
}
