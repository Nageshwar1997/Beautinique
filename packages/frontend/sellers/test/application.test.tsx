import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  EXECUTIVE,
  LEAD,
  READER,
  appealedOf,
  documentId,
  id,
  queued,
  reviewOf,
} from './fixtures.ts';
import {
  apiError,
  because,
  card,
  fails,
  look,
  lost,
  openApplication,
  openSellers,
  type App,
} from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const PARTS = ['Business', 'Brand', 'GST', 'Contacts for customers'] as const;
const DECIDED = { applicationId: id(1), status: 'approved', version: 8, sellerId: id(501) };
/** After an answer, the application waits for nothing. */
const answered = (status: 'approved' | 'rejected') =>
  reviewOf(1, {
    status,
    version: 8,
    waitsFor: null,
    decision: { result: status, at: '2026-12-30T06:00:00.000Z', problems: [] },
  });

async function allRight(app: App) {
  for (const part of PARTS) await look(app, part, 'Looks right');
}
const button = (name: string) => screen.getByRole('button', { name });

describe('an application that waits for its answer (D-553 rule 5)', () => {
  it('shows each part with its documents, and approves only once every part looks right', async () => {
    const app = openApplication(1, {
      sellerReview: () => reviewOf(1, { marks: ['sameBrand', 'relatedParty'], late: true }),
      sellerApprove: () => DECIDED,
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Rose Labs 1' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/It waits for 2 days\./)).toBeInTheDocument();
    expect(screen.getByText('The same brand is in another application.')).toBeInTheDocument();
    const business = await card('Business');
    expect(business.getByText('12 Mill Road, Pune, Maharashtra 411001')).toBeInTheDocument();
    expect(business.getByRole('button', { name: 'Download PAN card: PDF, 195 KB' })).toBeEnabled();
    const brand = await card('Brand');
    expect(brand.getByText('We own the brand')).toBeInTheDocument();
    expect(brand.getByRole('button', { name: /^View Proof of the brand: 1\. PNG/ })).toBeEnabled();
    const gst = await card('GST');
    expect(gst.getByText('27DUMMY1234A1Z5')).toBeInTheDocument();
    expect(gst.getByText('GST certificate of Maharashtra')).toBeInTheDocument();
    expect((await card('Agreement')).getByText(/version v1\.0\.0 on 27 Dec 2026/)).toBeVisible();

    expect(button('Approve')).toBeDisabled();
    expect(button('Send it back')).toBeDisabled();
    for (const part of PARTS.slice(0, 3)) await look(app, part, 'Looks right');
    expect(screen.getByText(/You have looked at 3 of 4 parts\./)).toBeInTheDocument();
    expect(button('Approve')).toBeDisabled();
    await look(app, 'Contacts for customers', 'Looks right');
    expect(screen.getByText('Every part looks right.')).toBeInTheDocument();
    expect(button('Send it back')).toBeDisabled();
    await app.user.click(button('Approve'));
    const dialog = within(await screen.findByRole('alertdialog', { name: 'Approve Rose Labs 1?' }));
    expect(app.fake.inputs('sellerApprove')).toEqual([]);
    app.fake.reply('sellerReview', () => answered('approved'));
    app.fake.reply('sellerQueue', () => ({ items: [queued(1), queued(2)], next: null }));
    await app.user.click(dialog.getByRole('button', { name: 'Approve' }));
    expect(await screen.findAllByText('Rose Labs 1 is approved')).not.toHaveLength(0);
    expect(app.fake.inputs('sellerApprove')).toEqual([
      { params: { applicationId: id(1) }, body: { version: 7 } },
    ]);
    // On to the next one, never the one just answered; and this one has no buttons left.
    const next = await screen.findByRole('link', { name: 'Next application' });
    expect(next).toHaveAttribute('href', `/sellers/${id(2)}`);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('It is approved')).toBeInTheDocument();
    app.fake.reply('sellerReview', () => reviewOf(2));
    await app.user.click(next);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Rose Labs 2' }),
    ).toBeInTheDocument();
    // The checks of the one before are not this one's.
    expect(screen.getByText(/You have looked at 0 of 4 parts\./)).toBeInTheDocument();
  });

  it('sends it back with a reason for each part that needs a change', async () => {
    const app = openApplication(1, {
      sellerReject: () => ({ ...DECIDED, status: 'rejected', sellerId: null }),
    });
    const brand = await look(app, 'Brand', 'Needs a change');
    const contacts = await look(app, 'Contacts for customers', 'Needs a change');
    await look(app, 'Business', 'Looks right');
    await look(app, 'GST', 'Looks right');
    expect(screen.getByText(/^2 parts need a change\./)).toBeInTheDocument();
    expect(button('Approve')).toBeDisabled();
    await app.user.click(button('Send it back'));
    expect(await brand.findByText('Choose what is wrong.')).toBeInTheDocument();
    await because(app, brand, 'The proof has run out.');
    await because(app, contacts, 'See the note.');
    await app.user.click(button('Send it back'));
    expect(await contacts.findByText('Write what is wrong.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await app.user.type(
      contacts.getByRole('textbox', { name: /Note to the seller/ }),
      'The email{Enter}bounces.',
    );
    await app.user.click(button('Send it back'));
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'Send Rose Labs 1 back?' }),
    );
    expect(dialog.getByText('The proof has run out.')).toBeInTheDocument();
    expect(dialog.getByText('The email bounces.')).toBeInTheDocument();
    // An Executive answers no appeal anyway.
    expect(dialog.queryByText(/answer an appeal/)).not.toBeInTheDocument();
    app.fake.reply('sellerReview', () => answered('rejected'));
    app.fake.reply('sellerQueue', () => ({ items: [], next: null }));
    await app.user.click(dialog.getByRole('button', { name: 'Send it back' }));
    expect(await screen.findAllByText('Rose Labs 1 is sent back')).not.toHaveLength(0);
    expect(app.fake.inputs('sellerReject')).toEqual([
      {
        params: { applicationId: id(1) },
        body: {
          version: 7,
          problems: [
            { section: 'brand', reason: 'proofExpired', note: null },
            { section: 'contacts', reason: 'other', note: 'The email bounces.' },
          ],
        },
      },
    ]);
    expect(await screen.findByText('No other application waits.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the list' })).toHaveAttribute(
      'href',
      '/sellers',
    );
  });

  it('a Lead is told before it that they will not answer its appeal (AC-ADMIN-2)', async () => {
    const app = openApplication(1, {}, { permissions: LEAD });
    const brand = await look(app, 'Brand', 'Needs a change');
    await because(app, brand, 'The proof has run out.');
    for (const part of ['Business', 'GST', 'Contacts for customers']) {
      await look(app, part, 'Looks right');
    }
    await app.user.click(button('Send it back'));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(
      dialog.getByText('You will not be able to answer an appeal against this.'),
    ).toBeInTheDocument();
    // Leaving now loses what was said of each part.
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    const main = within(screen.getByRole('main'));
    await app.user.click(main.getByRole('link', { name: 'Sellers' }));
    const leave = within(
      await screen.findByRole('alertdialog', { name: 'Leave without an answer?' }),
    );
    await app.user.click(leave.getByRole('button', { name: 'Leave' }));
    await waitFor(() => {
      expect(app.where()).toBe('/sellers');
    });
  });

  it('an answer that was not taken says why; what the parts were said to be stays', async () => {
    const app = openApplication(1, {
      sellerApprove: fails(
        apiError(409, 'CATALOG_BRAND_TAKEN', 'This brand has a seller already.'),
      ),
    });
    await allRight(app);
    await app.user.click(button('Approve'));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }),
    );
    const answer = await card('Your answer');
    expect(await answer.findByText('This brand has a seller already.')).toBeInTheDocument();
    expect(answer.getByText('Ref req_test_1')).toBeInTheDocument();
    expect(screen.getByText('Every part looks right.')).toBeInTheDocument();
  });

  it('one that was answered with no word back shows what came of it', async () => {
    const app = openApplication(1, { sellerApprove: fails(lost) });
    await allRight(app);
    await app.user.click(button('Approve'));
    app.fake.reply('sellerReview', () => answered('approved'));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }),
    );
    expect(await screen.findByText('It is approved')).toBeInTheDocument();
    expect(screen.getByText(/The server took too long to answer/)).toBeInTheDocument();
  });

  it('one that was taken back is not here any more', async () => {
    const app = openApplication(1, {
      sellerApprove: fails(
        apiError(409, 'CATALOG_APPLICATION_NOT_SENT', 'It is not with Seller Ops any more.'),
      ),
    });
    await allRight(app);
    await app.user.click(button('Approve'));
    app.fake.reply('sellerReview', fails(apiError(404, 'NOT_FOUND', 'Not found.')));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }),
    );
    expect(await screen.findByText('This application is not here now')).toBeInTheDocument();
    expect(screen.getByText('It is not with Seller Ops any more.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('one that was sent again meanwhile is another one to look at', async () => {
    const app = openApplication(1);
    await look(app, 'Business', 'Looks right');
    app.fake.reply('sellerReview', () => reviewOf(1, { version: 9 }));
    await app.readAgain('sellerReview');
    expect(await screen.findByText(/You have looked at 0 of 4 parts\./)).toBeInTheDocument();
  });

  it('who has a seller themself is told that they cannot answer (SR-036)', async () => {
    openApplication(1, { sellerReview: () => reviewOf(1, { stop: 'relatedToSeller' }) });
    expect(await screen.findByText('You cannot answer sellers')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });
});

describe('a document of an application (D-552 rule 8)', () => {
  it('opens by a link that is asked for with the press', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const app = openApplication(1, {
      sellerDocumentOpen: () => ({ url: 'https://files.example/pan', expiresAt: '2026-12-30' }),
    });
    const business = await card('Business');
    expect(app.fake.inputs('sellerDocumentOpen')).toEqual([]);
    await app.user.click(business.getByRole('button', { name: /^Download PAN card/ }));
    expect(
      await business.findByRole('link', { name: /^Open PAN card: .* in a new tab$/ }),
    ).toHaveAttribute('href', 'https://files.example/pan');
    expect(opened).toHaveBeenCalledWith(
      'https://files.example/pan',
      '_blank',
      'noopener,noreferrer',
    );
    expect(app.fake.inputs('sellerDocumentOpen')).toEqual([
      { params: { applicationId: id(1), documentId: documentId(2) } },
    ]);
    app.fake.reply('sellerDocumentOpen', fails(apiError(404, 'NOT_FOUND', 'It is not there.')));
    await app.user.click((await card('GST')).getByRole('button', { name: /^Download GST/ }));
    expect(await screen.findByText('It is not there.')).toBeInTheDocument();
    opened.mockRestore();
  });

  it('is only named for Master, who reads and answers nothing (D-553 rule 4)', async () => {
    openApplication(1, {}, { permissions: READER, answers: false });
    const business = await card('Business');
    expect(business.getByText('PDF, 195 KB')).toBeInTheDocument();
    expect(screen.getByText('Only to read')).toBeInTheDocument();
    const main = within(screen.getByRole('main'));
    expect(main.getAllByRole('button').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Refresh',
    ]);
    expect(main.queryByRole('radio')).not.toBeInTheDocument();
  });
});

describe('an appeal (D-553 rule 6)', () => {
  const KEPT = { applicationId: id(1), status: 'rejected', version: 9, sellerId: null };
  const openAppeal = (
    replies: Parameters<typeof openApplication>[1] = {},
    permissions: readonly string[] = LEAD,
  ) => openApplication(1, { sellerReview: () => appealedOf(1), ...replies }, { permissions });

  it('the Lead reads why, and approves after a question', async () => {
    const app = openAppeal({ appealApprove: () => DECIDED });
    const appeal = await card('The seller’s appeal');
    expect(appeal.getByText(/The letter has no end\./)).toBeInTheDocument();
    const before = await card('It was sent back');
    expect(before.getByText('The proof has run out.')).toBeInTheDocument();
    expect(before.getByText('The letter ended in October.')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await app.user.click(button('Approve'));
    app.fake.reply('sellerReview', () => answered('approved'));
    app.fake.reply('sellerQueue', () => ({ items: [queued(4)], next: null }));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Approve' }),
    );
    expect(await screen.findByRole('link', { name: 'Next appeal' })).toHaveAttribute(
      'href',
      `/sellers/${id(4)}`,
    );
    expect(app.fake.inputs('appealApprove')).toEqual([
      { params: { applicationId: id(1) }, body: { version: 7 } },
    ]);
    expect(app.fake.inputs('sellerQueue').at(-1)).toEqual({ query: { queue: 'appeals' } });
  });

  it('or keeps the answer, with a note why', async () => {
    const app = openAppeal({ appealKeep: () => KEPT });
    await card('Your answer');
    await app.user.click(button('Keep the answer'));
    const dialog = within(await screen.findByRole('dialog', { name: 'Keep the answer?' }));
    await app.user.click(dialog.getByRole('button', { name: 'Keep the answer' }));
    expect(await dialog.findByText('Write why the answer stays.')).toBeInTheDocument();
    await app.user.type(
      dialog.getByRole('textbox', { name: /Why the answer stays/ }),
      'Page 2 has an end too.',
    );
    app.fake.reply('sellerReview', () =>
      appealedOf(1, {
        version: 9,
        waitsFor: null,
        appeal: {
          text: 'The letter has no end.',
          sentAt: '2026-12-29T05:30:00.000Z',
          note: 'Page 2 has an end too.',
        },
      }),
    );
    await app.user.click(dialog.getByRole('button', { name: 'Keep the answer' }));
    expect(await screen.findAllByText('The answer stays')).not.toHaveLength(0);
    expect(app.fake.inputs('appealKeep')).toEqual([
      { params: { applicationId: id(1) }, body: { version: 7, note: 'Page 2 has an end too.' } },
    ]);
    expect(await screen.findByText('The answer stays: Page 2 has an end too.')).toBeInTheDocument();
  });

  it('an appeal that was not answered says why, and its note is still there', async () => {
    const app = openAppeal({
      appealKeep: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.')),
    });
    await card('Your answer');
    await app.user.click(button('Keep the answer'));
    const dialog = within(await screen.findByRole('dialog'));
    await app.user.type(dialog.getByRole('textbox'), 'It has an end.');
    await app.user.click(dialog.getByRole('button', { name: 'Keep the answer' }));
    expect(await (await card('Your answer')).findByText('The server is busy.')).toBeInTheDocument();
    await app.user.click(button('Keep the answer'));
    expect(within(await screen.findByRole('dialog')).getByRole('textbox')).toHaveValue(
      'It has an end.',
    );
  });

  it('is not for the Lead who sent it back, nor for an Executive', async () => {
    openAppeal({ sellerReview: () => appealedOf(1, { stop: 'ownRejection' }) });
    expect(await screen.findByText('Someone else answers this appeal')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Keep the answer' })).not.toBeInTheDocument();
    document.body.replaceChildren();
    openApplication(1, { sellerReview: () => appealedOf(1) });
    expect(await screen.findByText('The Seller Ops Lead answers this')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Keep the answer' })).not.toBeInTheDocument();
  });

  it('an Executive who sent it back is told of the Lead alone, not as if they were one', async () => {
    openAppeal({ sellerReview: () => appealedOf(1, { stop: 'ownRejection' }) }, EXECUTIVE);
    expect(await screen.findByText('The Seller Ops Lead answers this')).toBeInTheDocument();
    expect(screen.queryByText('Someone else answers this appeal')).not.toBeInTheDocument();
  });
});

describe('the page of an application', () => {
  it('an address that is no application asks nothing', async () => {
    const app = openSellers({}, { path: '/sellers/nonsense' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
    expect(app.fake.inputs('sellerReview')).toEqual([]);
  });

  it('says that it did not load, and is there again with "Try again"', async () => {
    const app = openApplication(1, {
      sellerReview: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.')),
    });
    expect(await screen.findByText('The application did not load')).toBeInTheDocument();
    app.fake.reply('sellerReview', () => reviewOf(1));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await card('Business')).toBeDefined();
  });

  it('one of which only the answer is left says so of each part (D-193)', async () => {
    openApplication(1, {
      sellerReview: () => ({
        ...answered('rejected'),
        business: null,
        brand: null,
        gst: null,
        contacts: null,
        documents: [],
        agreement: null,
        states: [],
      }),
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'A deleted application' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('It is deleted.')).toHaveLength(5);
  });
});
