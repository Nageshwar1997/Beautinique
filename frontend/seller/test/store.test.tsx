import type * as ApiClient from '@beautinique/frontend-api-client';
import { INBOX_PERMISSION } from '@beautinique/frontend-inbox';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  DONE,
  apiError,
  application,
  documentOf,
  fails,
  openSeller,
  stateOf,
  storeOf,
  type OpenOptions,
} from './utils/harness.tsx';

// The storage itself is not here: `sendFile` has tests of its own, and the E2E sends real files.
vi.mock('@beautinique/frontend-api-client', async (original) => ({
  ...(await original<typeof ApiClient>()),
  sendFile: () => Promise.resolve(),
}));

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const AT = '2026-12-30T06:30:00.000Z';
const APPROVED = application({ status: 'approved', sections: DONE });
const GSTIN = '24DUMMY1234A1Z6';
const certificate = documentOf({ id: 'c'.repeat(22), kind: 'gstCertificate', stateCode: 24 });
const openStore = (store: ReturnType<typeof storeOf>, its: OpenOptions = {}) =>
  openSeller({
    application: APPROVED,
    ...its,
    replies: { store: () => Promise.resolve(store), ...its.replies },
  });
const card = async (name: string) => within(await screen.findByRole('region', { name }));

describe('the store on Home (D-553 rules 7 and 10)', () => {
  it('has a row for each state that can be added, with where it is', async () => {
    openStore(
      storeOf(
        stateOf(),
        stateOf({ stateCode: 29, name: 'Karnataka', status: 'submitted' }),
        stateOf({
          stateCode: 33,
          name: 'Tamil Nadu',
          status: 'rejected',
          rejection: { at: AT, reason: 'documentWrong', note: null },
        }),
      ),
    );
    const more = await card('Sell from more states');
    expect(more.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/states/24',
      '/states/29',
      '/states/33',
    ]);
    expect(more.getByRole('link', { name: /^Gujarat\s*Not added/ })).toBeInTheDocument();
    expect(more.getByRole('link', { name: /^Karnataka\s*With Seller Ops/ })).toBeInTheDocument();
    expect(more.getByRole('link', { name: /^Tamil Nadu\s*Sent back/ })).toBeInTheDocument();
  });

  it('that is a moment behind the approval says so, and comes by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { fake } = openStore(storeOf(), {
        replies: { store: fails(apiError(403, 'FORBIDDEN', 'You cannot do this.')) },
      });
      expect(await screen.findByText(/It is being opened/)).toBeInTheDocument();
      expect(screen.queryByText('You cannot do this.')).toBeNull();
      fake.reply('store', () => Promise.resolve(storeOf()));
      await vi.advanceTimersByTimeAsync(5100);
      expect(await screen.findByText('27DUMMY1234A1Z0')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('one more state (D-553 rule 10)', () => {
  it('is sent with its GSTIN and certificate, and can be taken back', async () => {
    const withFile = stateOf({ version: 1, document: certificate });
    const sent = stateOf({ ...withFile, status: 'submitted', version: 2, gstin: GSTIN });
    const { fake, user } = openStore(storeOf(stateOf()), {
      path: '/states/24',
      replies: {
        storeStateUpload: () =>
          Promise.resolve({
            documentId: certificate.id,
            upload: { method: 'PUT', url: 'https://storage.example/c', headers: {} },
            expiresAt: AT,
          }),
        storeStateDocument: () => Promise.resolve({ added: true, state: withFile }),
        storeStateSend: () => Promise.resolve(sent),
        storeStateTakeBack: () => Promise.resolve({ ...withFile, version: 3, gstin: GSTIN }),
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Gujarat' })).toBeInTheDocument();
    const form = await card('GST of Gujarat');
    const send = () => user.click(form.getByRole('button', { name: 'Send to Seller Ops' }));
    await send();
    expect(await form.findByText('Write the GSTIN.')).toBeInTheDocument();
    const gstin = form.getByRole('textbox', { name: /GSTIN of Gujarat/ });
    await user.type(gstin, '27DUMMY1234A1Z0');
    await send();
    expect(await form.findByText('A GSTIN of this state starts with 24.')).toBeInTheDocument();
    await user.click(form.getByRole('button', { name: 'Make a dummy GSTIN of Gujarat' }));
    expect((gstin as HTMLInputElement).value).toMatch(/^24[0-9A-Z]{13}$/);
    await send();
    expect(await form.findByText('Add the GST certificate of Gujarat first.')).toBeInTheDocument();
    expect(fake.inputs('storeStateSend')).toEqual([]);

    const file = new File(['%PDF-1.7'], 'gst.pdf', { type: 'application/pdf' });
    await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, file);
    // Named as it is there; it has no link here, and only another one takes its place.
    expect(await form.findByText('PDF, 1.2 MB')).toBeInTheDocument();
    expect(form.queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(fake.inputs('storeStateUpload')).toEqual([
      { params: { stateCode: '24' }, body: { type: 'pdf', bytes: 8 } },
    ]);
    // What was typed is still there after the file came.
    const typed = (gstin as HTMLInputElement).value;
    await send();
    const waits = await card('It is with Seller Ops');
    expect(fake.inputs('storeStateSend')).toEqual([
      { params: { stateCode: '24' }, body: { version: 1, gstin: typed } },
    ]);
    expect(waits.getByText(GSTIN)).toBeInTheDocument();
    await user.click(waits.getByRole('button', { name: 'Take it back' }));
    const again = await card('GST of Gujarat');
    expect(again.getByRole('textbox', { name: /GSTIN of Gujarat/ })).toHaveValue(GSTIN);
  });

  it('that was sent back says why, and one that was refused shows it at its field', async () => {
    const { user } = openStore(
      storeOf(
        stateOf({
          status: 'rejected',
          version: 4,
          gstin: GSTIN,
          document: certificate,
          rejection: { at: AT, reason: 'other', note: 'The address is of Surat.' },
        }),
      ),
      {
        path: '/states/24',
        replies: {
          storeStateSend: fails(
            apiError(422, 'VALIDATION_FAILED', 'Check the form.', {
              details: { fields: [{ path: 'gstin', message: 'This GSTIN is not of Gujarat.' }] },
            }),
          ),
        },
      },
    );
    expect(await screen.findByText('The address is of Surat.')).toBeInTheDocument();
    expect(screen.getByText('From Seller Ops, 30 Dec 2026.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to Seller Ops' }));
    expect(await screen.findByText('Check the form.')).toBeInTheDocument();
  });

  it('that is on the store is only to read, and an unknown one is not found', async () => {
    openStore(storeOf(), { path: '/states/27' });
    const there = await card('You sell from Maharashtra');
    expect(there.getByText('27DUMMY1234A1Z0')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    document.body.replaceChildren();
    openStore(storeOf(), { path: '/states/99' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });
});

it('the Inbox has the answers of Seller Ops, with a bell that counts (D-553 rule 9)', async () => {
  const { user, where } = openStore(storeOf(), {
    permissions: [INBOX_PERMISSION],
    replies: {
      inboxUnread: () => Promise.resolve({ unread: 1 }),
      inbox: () =>
        Promise.resolve({
          items: [
            {
              id: '1'.repeat(24),
              title: 'You are approved',
              body: 'You can sell here now.',
              createdAt: AT,
              read: false,
              alert: null,
              place: null,
            },
          ],
          next: null,
        }),
      inboxRead: () => Promise.resolve(undefined),
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Inbox, 1 unread' }));
  await waitFor(() => {
    expect(where()).toBe('/inbox');
  });
  expect(await screen.findByText(/^The answers of Seller Ops/)).toBeInTheDocument();
  expect(
    within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Inbox' }),
  ).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('button', { name: /^You are approved/ })).toBeInTheDocument();
});
