import { describe, expect, it } from 'vitest';

import {
  defineMediaPurpose,
  MEDIA_FILE_TYPES,
  MEDIA_PURPOSES,
  MEDIA_TRANSFORMATIONS,
  mediaErrors,
  mediaPermissions,
  mediaSettings,
  type MediaPurpose,
} from '../src/index.ts';

const productImage: MediaPurpose = {
  name: 'catalog.product_image',
  owner: 'catalog',
  visibility: 'public',
  types: ['jpeg', 'png', 'webp'],
  folder: 'products',
  dayLimit: 'seller_catalog',
};

const claimVideo: MediaPurpose = {
  name: 'support.claim_video',
  owner: 'support',
  visibility: 'private',
  types: ['mp4', 'mov'],
  folder: 'claim-videos',
  dayLimit: 'common',
};

describe('the media purposes (D-495)', () => {
  it('takes a public image purpose and a private video purpose, frozen', () => {
    const product = defineMediaPurpose(productImage);
    const video = defineMediaPurpose(claimVideo);
    expect(product).toEqual(productImage);
    expect(video).toEqual(claimVideo);
    expect(Object.isFrozen(product)).toBe(true);
    expect(Object.isFrozen(product.types)).toBe(true);
  });

  it('keeps a smaller limit that is a whole number of bytes', () => {
    expect(defineMediaPurpose({ ...claimVideo, maxBytes: 1024 }).maxBytes).toBe(1024);
  });

  it('refuses a name that does not start with its owner', () => {
    expect(() => defineMediaPurpose({ ...productImage, name: 'commerce.product_image' })).toThrow(
      'The media purpose commerce.product_image must be <catalog>.<thing>.',
    );
    expect(() => defineMediaPurpose({ ...productImage, name: 'catalog.x' })).toThrow(RangeError);
    expect(() => defineMediaPurpose({ ...productImage, name: 'catalog.Product' })).toThrow(
      RangeError,
    );
  });

  it('refuses an owner that is not a service of the list', () => {
    expect(() =>
      defineMediaPurpose({
        ...productImage,
        name: 'shop.product_image',
        owner: 'shop' as MediaPurpose['owner'],
      }),
    ).toThrow('The owner of shop.product_image is not a service of the list.');
  });

  it('refuses a folder that is not small letters, digits and -', () => {
    for (const folder of ['Products', 'p', '1products', 'pro_ducts', 'products/x']) {
      expect(() => defineMediaPurpose({ ...productImage, folder })).toThrow(
        'The folder of catalog.product_image must be small letters, digits and -.',
      );
    }
  });

  it('refuses no types, or a type twice', () => {
    expect(() => defineMediaPurpose({ ...productImage, types: [] })).toThrow(
      'The types of catalog.product_image must be one or more, each once.',
    );
    expect(() => defineMediaPurpose({ ...productImage, types: ['jpeg', 'jpeg'] })).toThrow(
      RangeError,
    );
  });

  it('SR-096: refuses a public purpose that takes anything but images', () => {
    expect(() => defineMediaPurpose({ ...productImage, types: ['jpeg', 'pdf'] })).toThrow(
      'The public purpose catalog.product_image takes images only (SR-096).',
    );
  });

  it("D-495: only a public purpose counts in the seller's catalog limit", () => {
    expect(() => defineMediaPurpose({ ...claimVideo, dayLimit: 'seller_catalog' })).toThrow(
      "Only a public purpose counts in the seller's catalog limit: support.claim_video.",
    );
  });

  it('D-106: a video is private only, as a public purpose takes images only', () => {
    expect(() => defineMediaPurpose({ ...claimVideo, visibility: 'public' })).toThrow(
      'The public purpose support.claim_video takes images only (SR-096).',
    );
    expect(() =>
      defineMediaPurpose({ ...claimVideo, name: 'support.claim_mixed', types: ['pdf', 'mp4'] }),
    ).not.toThrow();
  });

  it('takes a name only as a whole: nothing before the owner, nothing after the thing', () => {
    for (const name of ['-catalog.product_image', 'catalog.product_image!']) {
      expect(() => defineMediaPurpose({ ...productImage, name })).toThrow(
        `The media purpose ${name} must be <catalog>.<thing>.`,
      );
    }
  });

  it('takes a smaller limit of 1 byte', () => {
    expect(defineMediaPurpose({ ...claimVideo, maxBytes: 1 }).maxBytes).toBe(1);
  });

  it('refuses a smaller limit that is not a whole number of bytes above 0', () => {
    for (const maxBytes of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => defineMediaPurpose({ ...claimVideo, maxBytes })).toThrow(
        'The maxBytes of support.claim_video must be a whole number of bytes.',
      );
    }
  });

  it('has the purposes of the owner modules that joined, each once: catalog’s documents (D-552)', () => {
    const names = MEDIA_PURPOSES.map((purpose) => purpose.name);
    expect(names).toEqual([
      'catalog.seller_pan',
      'catalog.seller_gst_certificate',
      'catalog.brand_proof',
    ]);
    expect(new Set(MEDIA_PURPOSES.map((purpose) => purpose.folder)).size).toBe(names.length);
    expect(Object.isFrozen(MEDIA_PURPOSES)).toBe(true);
  });

  it('names the fitted sizes of DS-7.4 as the only transformations', () => {
    expect(MEDIA_TRANSFORMATIONS).toEqual([
      'fit-160',
      'fit-320',
      'fit-480',
      'fit-640',
      'fit-960',
      'fit-1280',
      'fit-1600',
      'fit-1920',
    ]);
    expect(Object.isFrozen(MEDIA_TRANSFORMATIONS)).toBe(true);
  });

  it('names the file types of backend-media', () => {
    expect(MEDIA_FILE_TYPES).toEqual(['jpeg', 'png', 'webp', 'pdf', 'mp4', 'mov']);
  });
});

describe("media's errors and settings", () => {
  it('gives each error its status, with the MEDIA_ prefix', () => {
    expect(mediaErrors).toEqual({
      MEDIA_UPLOADS_PAUSED: 503,
      MEDIA_TYPE_NOT_ALLOWED: 422,
      MEDIA_TOO_LARGE: 413,
      MEDIA_DAY_LIMIT: 429,
      MEDIA_NOT_READY: 409,
      MEDIA_UPLOAD_EXPIRED: 409,
    });
  });

  it('SR-008, D-495 rule 4: the day limits are 30 files or 100 MB, and 300 or 500 MB for a catalog', () => {
    const MB = 1024 * 1024;
    expect(mediaSettings.commonFiles.defaultValue).toBe(30);
    expect(mediaSettings.commonBytes.defaultValue).toBe(100 * MB);
    expect(mediaSettings.sellerCatalogFiles.defaultValue).toBe(300);
    expect(mediaSettings.sellerCatalogBytes.defaultValue).toBe(500 * MB);
    expect(mediaSettings.commonFiles.schema.safeParse(0).success).toBe(false);
    expect(mediaSettings.commonFiles.schema.safeParse(10_001).success).toBe(false);
    expect(mediaSettings.commonBytes.schema.safeParse(MB - 1).success).toBe(false);
    expect(mediaSettings.commonBytes.schema.safeParse(MB).success).toBe(true);
  });

  it('D-497 rule 2: one weekly match deletes at most 50 unknown files', () => {
    const max = mediaSettings.unknownMax;
    expect(max.key).toBe('media.match.unknownMax');
    expect(max.defaultValue).toBe(50);
    expect(max.schema.safeParse(0).success).toBe(false);
    expect(max.schema.safeParse(1).success).toBe(true);
  });

  it('D-522: Master changes them with media’s own permission, a fresh code and never a sub-role', () => {
    expect(mediaPermissions.settingsChange).toEqual({
      name: 'media.settings.change',
      scope: 'global',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });
    const units = Object.values(mediaSettings).map((setting) => [setting.key, setting.unit]);
    expect(units).toEqual([
      ['media.dayLimit.common.files', 'count'],
      ['media.dayLimit.common.bytes', 'bytes'],
      ['media.dayLimit.sellerCatalog.files', 'count'],
      ['media.dayLimit.sellerCatalog.bytes', 'bytes'],
      ['media.match.unknownMax', 'count'],
    ]);
    for (const setting of Object.values(mediaSettings)) {
      expect(setting.change, setting.key).toBe(mediaPermissions.settingsChange);
    }
  });

  it('each wrong value names its setting and the limit it missed', () => {
    const MB = 1024 * 1024;
    const messageOf = (result: { error?: { issues: { message: string }[] } }) =>
      result.error?.issues[0]?.message;
    const files = mediaSettings.commonFiles;
    expect(messageOf(files.schema.safeParse(1.5))).toBe(`${files.key} is a whole number.`);
    expect(messageOf(files.schema.safeParse(0))).toBe(`${files.key} is 1 or more.`);
    expect(messageOf(files.schema.safeParse(10_001))).toBe(`${files.key} is 10000 or less.`);
    const bytes = mediaSettings.sellerCatalogBytes;
    expect(messageOf(bytes.schema.safeParse(1.5))).toBe(`${bytes.key} is a whole number of bytes.`);
    expect(messageOf(bytes.schema.safeParse(MB - 1))).toBe(`${bytes.key} is 1 MB or more.`);
    expect(messageOf(bytes.schema.safeParse(1024 * MB + 1))).toBe(`${bytes.key} is 1 GB or less.`);
    expect(messageOf(bytes.schema.safeParse(1024 * MB))).toBeUndefined();
  });
});
