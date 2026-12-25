// This file imports nothing heavy, as `wake.ts` (D-542 rule 1): the page that says that a page did
// not load is in the Customer app's first load. It asks for the app's own files, not for the API.

/** The longest it waits: a file that never comes must not hold the page. */
const WAIT_MS = 5000;

/**
 * Asks the server for the files of this page past the browser's cache. A hashed file is kept for a
 * year, and so may be the answer that it was not there: a reload alone would take that one again.
 * The build adds a link for each file of a page as it opens. Never rejects.
 */
export async function refreshPageFiles(): Promise<void> {
  const links = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="modulepreload"], link[rel="stylesheet"]',
  );
  const files = Array.from(links, async ({ href }) => {
    const answer = await fetch(href, { cache: 'reload' });
    // The cache has the file only once all of it came.
    await answer.arrayBuffer();
  });
  await Promise.race([
    Promise.allSettled(files),
    new Promise((resolve) => {
      setTimeout(resolve, WAIT_MS);
    }),
  ]);
}
