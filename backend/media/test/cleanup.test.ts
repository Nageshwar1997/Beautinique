import { createFakeObjectStorage } from '@beautinique/backend-media/testing';
import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, test, vi } from 'vitest';

import { removeUploads } from '../bin/cleanup.ts';
import { keptKeyOf } from '../src/records.ts';
import { files } from './utils/fixtures.ts';

describe("the live check's clean-up (TASK 06 §4 rule 4)", () => {
  const open = async (keys: readonly string[]) => {
    const storage = createFakeObjectStorage({
      clock: createFakeClock(new Date('2026-12-24T06:00:00.000Z')),
      holdRetentionMs: 1000,
    });
    for (const key of keys) {
      await storage.write({
        bucket: 'private',
        key,
        body: files.pdf(),
        contentType: 'application/pdf',
      });
    }
    const left = async () =>
      (
        await storage.list({ bucket: 'private', prefix: 'live-check-files/', limit: 500 })
      ).items.map(({ key }) => key);
    return { storage, left };
  };
  const [one, two] = ['live-check-files/one', 'live-check-files/two'];

  test('removes a file kept at a key of its own, and one that was never confirmed; others stay', async () => {
    const other = 'live-check-files/other';
    // More than a page of one upload's copies.
    const copies = Array.from({ length: 120 }, () => keptKeyOf(one));
    const { storage, left } = await open([...copies, two, other]);
    expect(await removeUploads(storage, [one, two])).toEqual({ removed: 121, left: 0 });
    expect(await left()).toEqual([other]);
  });

  test('a file that is still there after its removal is counted as left', async () => {
    const { storage } = await open([keptKeyOf(one)]);
    vi.spyOn(storage, 'remove').mockResolvedValue(undefined);
    expect(await removeUploads(storage, [one])).toEqual({ removed: 1, left: 1 });
  });

  test('an upload with no key stops it before anything is removed', async () => {
    const { storage, left } = await open([one]);
    await expect(removeUploads(storage, [one, ''])).rejects.toThrow(RangeError);
    expect(await left()).toEqual([one]);
  });
});
