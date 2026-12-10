import { MEDIA_TRANSFORMATIONS } from '@beautinique/shared-contracts';

/**
 * Cloudinary's own form of each named transformation (SR-096, docs/DESIGN.md DS-7.4): the image
 * fitted in an n by n box and never made larger (`c_limit`), in the browser's best format and a
 * quality chosen for it. Only these reach a delivery URL, and each URL is signed.
 */
export const CLOUDINARY_TRANSFORMATIONS: ReadonlyMap<string, string> = new Map(
  MEDIA_TRANSFORMATIONS.map((name) => {
    const size = /^fit-(\d+)$/.exec(name)?.[1];
    if (size === undefined) {
      throw new RangeError(`The transformation ${name} has no Cloudinary form.`);
    }
    return [name, `c_limit,h_${size},w_${size}/f_auto,q_auto`] as const;
  }),
);

/**
 * What Cloudinary does to a public image before it keeps it (SR-096, D-496): no side longer than
 * 2048 (the largest delivery is 1920), a high quality (every delivered copy is made from it), WebP
 * whatever came, and every embedded metadata (EXIF, the location) cleared, so the kept copy holds
 * none. WebP is `f_webp` here, not the upload's `format`: Cloudinary's `format` changes only a
 * type that `allowed_formats` does not list, and so lets that type in (seen on the test day, OT-26).
 */
export const INCOMING_TRANSFORMATION = 'c_limit,h_2048,w_2048,q_90,f_webp/fl_force_strip';

/**
 * The type Cloudinary keeps every public image in, whatever came (D-496): WebP, from the incoming
 * transformation. Delivery is still `f_auto`, so a browser gets AVIF or WebP.
 */
export const CLOUDINARY_KEPT_TYPE = 'webp' as const;

/** Cloudinary's name of each image type, for `allowed_formats` and its `format` answer. */
export const CLOUDINARY_FORMATS = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
} as const;
