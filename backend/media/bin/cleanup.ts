import type { ObjectStorage } from '@beautinique/backend-media';

const PAGE = 100;

/** Every file at or under the uploads' keys: as it came, and as media kept it at a key of its own (D-499). */
async function filesOf(storage: ObjectStorage, uploadKeys: readonly string[]): Promise<string[]> {
  const files: string[] = [];
  for (const prefix of uploadKeys) {
    // With no key the list is the whole bucket's.
    if (prefix === '') throw new RangeError('An upload to remove has no key.');
    let cursor: string | null = null;
    do {
      const page = await storage.list({ bucket: 'private', prefix, cursor, limit: PAGE });
      files.push(...page.items.map(({ key }) => key));
      cursor = page.next;
    } while (cursor !== null);
  }
  return files;
}

/** Removes the private files of these uploads, and looks again: how many went, and how many are left. */
export async function removeUploads(
  storage: ObjectStorage,
  uploadKeys: readonly string[],
): Promise<{ removed: number; left: number }> {
  const files = await filesOf(storage, uploadKeys);
  for (const key of files) await storage.remove('private', key);
  return { removed: files.length, left: (await filesOf(storage, uploadKeys)).length };
}
