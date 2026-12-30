import type { SellerAppeal, SellerApplication } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { DONE, apiError, fails, openSeller, whole } from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const AT = '2026-12-30T06:30:00.000Z';
const OPEN: SellerAppeal = { state: 'open', text: null, sentAt: null, note: null };
const TEXT = 'The proof has no last day. Page 2 says so.';
const SENT: SellerAppeal = { state: 'sent', text: TEXT, sentAt: AT, note: null };

/** Sent back for its brand, with this appeal. */
const sentBack = (appeal: SellerAppeal, its: Partial<SellerApplication> = {}) =>
  whole({
    status: 'rejected',
    sections: { ...DONE, brand: 'fix' },
    rejection: {
      at: AT,
      problems: [{ section: 'brand', reason: 'proofExpired', note: null }],
      appeal,
    },
    documentsDeletedOn: '2027-01-29T06:30:00.000Z',
    ...its,
  });
const card = async (name: string) => within(await screen.findByRole('region', { name }));

describe('the appeal of an answer (D-553 rule 6)', () => {
  it('is sent with why the answer is wrong, and the application is locked from then on', async () => {
    const { fake, user } = openSeller({
      application: sentBack(OPEN),
      replies: { appealSend: () => Promise.resolve(sentBack(SENT, { version: 10 })) },
    });
    const back = await card('Your application needs a change');
    await user.click(back.getByRole('button', { name: 'Appeal' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Appeal the answer' }));
    const text = dialog.getByRole('textbox', { name: /Why the answer is wrong/ });
    await user.type(text, 'No.');
    await user.click(dialog.getByRole('button', { name: 'Send my appeal' }));
    expect(
      await dialog.findByText('Write why the answer is wrong, in 10 characters or more.'),
    ).toBeInTheDocument();
    await user.clear(text);
    await user.type(text, 'See https://example.com/proof');
    await user.click(dialog.getByRole('button', { name: 'Send my appeal' }));
    expect(await dialog.findByText('Leave links out: nobody opens them.')).toBeInTheDocument();
    expect(fake.inputs('appealSend')).toEqual([]);
    await user.clear(text);
    await user.type(text, TEXT);
    await user.click(dialog.getByRole('button', { name: 'Send my appeal' }));
    const sent = await card('Your appeal is with Seller Ops');
    expect(fake.inputs('appealSend')).toEqual([{ body: { version: 9, text: TEXT } }]);
    expect(sent.getByText(TEXT)).toBeInTheDocument();
    expect(sent.getByText(/You sent it on 30 Dec 2026/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    // The keyboard is at the card that came.
    await waitFor(() => {
      expect(document.activeElement).toContainElement(
        screen.getByRole('region', { name: 'Your appeal is with Seller Ops' }),
      );
    });
  });

  it('keeps every part as it was, until it is taken back', async () => {
    const { user, fake } = openSeller({
      path: '/application/brand',
      application: sentBack(SENT),
      replies: {
        appealTakeBack: () =>
          Promise.resolve(sentBack({ ...OPEN, state: 'closed' }, { version: 11 })),
      },
    });
    expect(
      await screen.findByText(
        /Your appeal is with Seller Ops. To change this, take the appeal back/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    await user.click(screen.getAllByRole('link', { name: 'Home' })[0] as HTMLElement);
    const sent = await card('Your appeal is with Seller Ops');
    await user.click(sent.getByRole('button', { name: 'Take the appeal back' }));
    const back = await card('Your application needs a change');
    expect(fake.inputs('appealTakeBack')).toHaveLength(1);
    expect(back.getByText('The proof has run out.')).toBeInTheDocument();
    // Once only.
    expect(back.queryByRole('button', { name: 'Appeal' })).toBeNull();
  });

  it('that was refused shows the Lead’s note, and the form is open again', async () => {
    openSeller({
      application: sentBack({ ...SENT, state: 'kept', note: 'Page 2 has a last day too.' }),
    });
    const back = await card('Your application needs a change');
    expect(back.getByText('The answer stays after your appeal')).toBeInTheDocument();
    expect(back.getByText('Page 2 has a last day too.')).toBeInTheDocument();
    expect(back.queryByRole('button', { name: 'Appeal' })).toBeNull();
    expect(back.getAllByRole('link')[0]).toHaveAttribute('href', '/application/brand');
  });

  it('that comes too late says so, with what was written still there', async () => {
    const { user } = openSeller({
      application: sentBack(OPEN),
      replies: {
        appealSend: fails(
          apiError(409, 'CATALOG_APPEAL_CLOSED', 'This answer cannot be appealed now.'),
        ),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Appeal' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByRole('textbox'), TEXT);
    await user.click(dialog.getByRole('button', { name: 'Send my appeal' }));
    expect(await dialog.findByText('This answer cannot be appealed now.')).toBeInTheDocument();
    expect(dialog.getByRole('textbox')).toHaveValue(TEXT);
  });
});
