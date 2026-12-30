import { FILE_TYPES, MAX_UPLOAD_BYTES } from '@beautinique/backend-media';
import { SELLER_DOCUMENT_MAX_BYTES, SELLER_DOCUMENT_TYPES } from '@beautinique/shared-contracts';
import { describe, expect, it } from 'vitest';

describe('the size limits that a form shows (SR-061)', () => {
  it.each(SELLER_DOCUMENT_TYPES)('a %s of a seller is refused by both at the same size', (type) => {
    expect(SELLER_DOCUMENT_MAX_BYTES[type]).toBe(MAX_UPLOAD_BYTES[FILE_TYPES[type].family]);
  });
});
