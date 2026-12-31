import type * as ApiClient from '@beautinique/frontend-api-client';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiError, application, documentOf, fails, openSeller, whole } from './utils/harness.tsx';

// The storage itself is not here: `sendFile` has tests of its own, and the E2E sends real files.
const { sendFile } = vi.hoisted(() => ({
  sendFile:
    vi.fn<
      (
        upload: unknown,
        file: File,
        options: { signal: AbortSignal; onProgress: (sent: number) => void },
      ) => Promise<void>
    >(),
}));
vi.mock('@beautinique/frontend-api-client', async (load) => ({
  ...(await load<typeof ApiClient>()),
  sendFile,
}));

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
beforeEach(() => {
  sendFile.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  MotionGlobalConfig.skipAnimations = true;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ID = 'd'.repeat(22);
const SIGNED = {
  documentId: ID,
  upload: { method: 'PUT', url: 'https://storage.example/x', headers: { 'content-type': 'a/b' } },
  expiresAt: '2099-01-01T00:00:00.000Z',
};
const FILE = new File(['%PDF-1.7 card'], 'card.pdf', { type: 'application/pdf' });
const withPan = application({ version: 2, documents: [documentOf()] });
const signs = () => Promise.resolve(SIGNED);
const adds = () => Promise.resolve({ added: true, application: withPan });

async function openPan(replies: NonNullable<Parameters<typeof openSeller>[0]>['replies']) {
  const seller = openSeller({ path: '/application/business', replies });
  const field = await screen.findByRole('group', { name: 'Copy of the PAN card' });
  return {
    ...seller,
    field: within(field),
    choose: (file = FILE) => {
      const input = field.querySelector('input[type="file"]');
      if (input === null) throw new Error('There is no input of files.');
      fireEvent.change(input, { target: { files: [file] } });
    },
  };
}

describe('adding a document (D-552 rule 8)', () => {
  it('signs, sends it straight to the storage with its progress, and joins it', async () => {
    let finish = () => {};
    sendFile.mockImplementation((_upload, _file, { onProgress }) => {
      onProgress(0.4);
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const { fake, field, choose } = await openPan({ documentUpload: signs, documentAdd: adds });
    choose();
    await waitFor(() => {
      expect(field.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    });
    expect(fake.inputs('documentUpload')).toEqual([
      { body: { kind: 'pan', stateCode: null, type: 'pdf', bytes: FILE.size } },
    ]);
    expect(sendFile.mock.calls[0]?.slice(0, 2)).toEqual([SIGNED.upload, FILE]);
    act(() => {
      finish();
    });
    expect(await field.findByText('PDF, 1.2 MB')).toBeInTheDocument();
    expect(field.getByText('Added 30 Dec 2026')).toBeInTheDocument();
    expect(field.queryByText('card.pdf')).toBeNull();
    expect(fake.inputs('documentAdd')).toEqual([{ params: { documentId: ID } }]);
  });

  it('one card goes from the file to the document: never two of them, and never none', async () => {
    MotionGlobalConfig.skipAnimations = false;
    let join: (answer: Awaited<ReturnType<typeof adds>>) => void = () => {};
    const { field, choose } = await openPan({
      documentUpload: signs,
      documentAdd: () =>
        new Promise((resolve) => {
          join = resolve;
        }),
    });
    choose();
    await field.findByRole('progressbar', { name: 'Checking the file' });
    const card = field.getByRole('listitem');
    const counts = new Set<number>();
    const watch = new MutationObserver(() => {
      counts.add(field.queryAllByRole('listitem').length);
    });
    watch.observe(field.getByRole('list').parentElement ?? card, {
      childList: true,
      subtree: true,
    });
    act(() => {
      join({ added: true, application: withPan });
    });
    expect(await field.findByText('Added 30 Dec 2026')).toBeInTheDocument();
    // A card on its way out would still be there a moment longer.
    await new Promise((resolve) => setTimeout(resolve, 50));
    watch.disconnect();
    expect([...counts]).toEqual([1]);
    expect(field.getByRole('listitem')).toBe(card);
  });

  it('one that was just added is removed by its document, and its card goes', async () => {
    const { fake, user, field, choose } = await openPan({
      documentUpload: signs,
      documentAdd: adds,
      documentRemove: () => Promise.resolve(application({ version: 3 })),
    });
    choose();
    await user.click(await field.findByRole('button', { name: 'Remove PDF, 1.2 MB' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    await waitFor(() => {
      expect(field.queryByRole('listitem')).toBeNull();
    });
    expect(fake.inputs('documentRemove')).toEqual([
      { params: { documentId: withPan.documents[0]?.id } },
    ]);
  });

  it('asks again about an image that is still being made ready', async () => {
    let asked = 0;
    const { fake, field, choose } = await openPan({
      documentUpload: signs,
      documentAdd: () => {
        asked += 1;
        return Promise.resolve({
          added: asked > 1,
          application: asked > 1 ? withPan : application(),
        });
      },
    });
    choose(new File(['x'], 'card.png', { type: 'image/png' }));
    expect(await field.findByText('Checking the file')).toBeInTheDocument();
    expect(await field.findByText('PDF, 1.2 MB', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(fake.inputs('documentAdd')).toHaveLength(2);
  });

  it('a file that is sent is not sent twice: only what failed is made again', async () => {
    const { fake, user, field, choose } = await openPan({
      documentUpload: signs,
      documentAdd: fails(apiError(0, 'NETWORK_ERROR', 'No connection.')),
    });
    choose();
    const again = await field.findByRole('button', { name: 'Try again: card.pdf' });
    fake.reply('documentAdd', adds);
    await user.click(again);
    expect(await field.findByText('PDF, 1.2 MB')).toBeInTheDocument();
    expect(sendFile).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the storage did not take it', apiError(0, 'UPLOAD_FAILED', 'The file was not sent.'), 'send'],
    ['its address ran out', apiError(409, 'MEDIA_UPLOAD_EXPIRED', 'It took too long.'), 'add'],
  ])('starts over when %s', async (_why, error, step) => {
    if (step === 'send') sendFile.mockRejectedValueOnce(error);
    const { fake, user, field, choose } = await openPan({
      documentUpload: signs,
      documentAdd: step === 'add' ? fails(error) : adds,
    });
    choose();
    const again = await field.findByRole('button', { name: 'Try again: card.pdf' });
    expect(field.getAllByText(error.message, { exact: false })).not.toHaveLength(0);
    fake.reply('documentAdd', adds);
    await user.click(again);
    expect(await field.findByText('PDF, 1.2 MB')).toBeInTheDocument();
    expect(fake.inputs('documentUpload')).toHaveLength(2);
    expect(sendFile).toHaveBeenCalledTimes(2);
  });

  it('a file that is turned back is not tried again: another one is', async () => {
    const { user, field, choose } = await openPan({
      documentUpload: signs,
      documentAdd: fails(apiError(422, 'CATALOG_DOCUMENT_REFUSED', 'This file is not a PDF.')),
    });
    choose();
    expect(await field.findByText('This file is not a PDF.')).toBeInTheDocument();
    expect(field.queryByRole('button', { name: /^Try again/ })).toBeNull();
    await user.click(field.getByRole('button', { name: 'Put card.pdf away' }));
    await waitFor(() => {
      expect(field.queryByText('card.pdf')).toBeNull();
    });
  });

  it('a server that is busy says when to come back, and "Try again" waits till then', async () => {
    const { field, choose } = await openPan({
      documentUpload: fails(
        apiError(503, 'SERVICE_UNAVAILABLE', 'Busy right now.', { retryAfterSeconds: 30 }),
      ),
    });
    choose();
    const again = await field.findByRole('button', { name: /^Try again in 0:(30|29): card\.pdf$/ });
    expect(again).toBeDisabled();
  });

  it('uploads that are off say it at the button, and a file put away asks anew (DS-6.7)', async () => {
    const words = 'Uploads are paused right now. Try again later.';
    const { user, field, choose } = await openPan({
      documentUpload: fails(apiError(503, 'MEDIA_UPLOADS_PAUSED', words)),
    });
    choose();
    const button = field.getByRole('button', { name: /^Choose/ });
    await waitFor(() => {
      expect(button).toBeDisabled();
    });
    await user.click(field.getByRole('button', { name: 'Put card.pdf away' }));
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
  });

  it('is stopped with "Cancel", and the page asks before it is left meanwhile', async () => {
    let signal: AbortSignal | undefined;
    sendFile.mockImplementation((_upload, _file, options) => {
      signal = options.signal;
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          reject(apiError(0, 'ABORTED', 'Stopped.'));
        });
      });
    });
    const { fake, user, field, choose } = await openPan({ documentUpload: signs });
    choose();
    await waitFor(() => {
      expect(signal).toBeDefined();
    });
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Home' }));
    const question = within(await screen.findByRole('alertdialog'));
    expect(question.getByText('If you leave now, the file is not added.')).toBeInTheDocument();
    await user.click(question.getByRole('button', { name: 'Wait for it' }));
    await user.click(await field.findByRole('button', { name: 'Cancel card.pdf' }));
    expect(signal?.aborted).toBe(true);
    await waitFor(() => {
      expect(field.queryByText('card.pdf')).toBeNull();
    });
    expect(fake.inputs('documentAdd')).toEqual([]);
  });
});

describe('a document that is there', () => {
  it('opens by a link that is asked for with the press, and stays as a link', async () => {
    const open = vi.fn();
    vi.stubGlobal('open', open);
    const url = 'https://storage.example/signed';
    const { fake, user } = openSeller({
      path: '/application/business',
      application: withPan,
      replies: {
        documentLink: () => Promise.resolve({ url, expiresAt: '2099-01-01T00:00:00.000Z' }),
      },
    });
    await user.click(await screen.findByRole('button', { name: /^Download Copy of the PAN card/ }));
    const link = await screen.findByRole('link', { name: /^Open Copy of the PAN card/ });
    expect(link).toHaveAttribute('href', url);
    expect(link).toHaveAttribute('target', '_blank');
    // The one icon of a link to a new page.
    expect(link.querySelectorAll('svg')).toHaveLength(1);
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(open).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');
    expect(fake.inputs('documentLink')).toEqual([{ params: { documentId: ID } }]);
  });

  it('says why it does not open', async () => {
    const { user } = openSeller({
      path: '/application/business',
      application: withPan,
      replies: { documentLink: fails(apiError(404, 'NOT_FOUND', 'This file is gone.')) },
    });
    await user.click(await screen.findByRole('button', { name: /^Download/ }));
    expect(await screen.findByText('This file is gone.')).toBeInTheDocument();
  });

  it('is removed only after a yes, and a failure stays in the question', async () => {
    const { fake, user } = openSeller({
      path: '/application/business',
      application: withPan,
      replies: { documentRemove: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'Busy right now.')) },
    });
    await user.click(await screen.findByRole('button', { name: 'Remove PDF, 1.2 MB' }));
    const question = within(await screen.findByRole('alertdialog'));
    await user.click(question.getByRole('button', { name: 'Remove' }));
    expect(await question.findByText('Busy right now.')).toBeInTheDocument();
    // It may be gone all the same: the application is read again.
    await waitFor(() => {
      expect(fake.inputs('application')).toHaveLength(2);
    });
    fake.reply('documentRemove', () => Promise.resolve(application({ version: 3 })));
    await user.click(question.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(screen.queryByText('PDF, 1.2 MB')).toBeNull();
    });
    expect(fake.inputs('documentRemove')).toHaveLength(2);
  });

  it('is only to read once the application is sent', async () => {
    openSeller({ path: '/application/business', application: whole({ status: 'submitted' }) });
    expect(
      await screen.findByText(/take your application back on the Home page/),
    ).toBeInTheDocument();
    expect(screen.getByText('Asha Beauty Private Limited')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Download PAN card/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Save|Remove|Choose)/ })).toBeNull();
  });
});
