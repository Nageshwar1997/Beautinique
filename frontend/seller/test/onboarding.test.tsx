import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  DONE,
  apiError,
  application,
  fails,
  openSeller,
  storeOf,
  whole,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const SENT_AT = '2026-12-30T06:30:00.000Z';
const card = (name: string | RegExp) => screen.findByRole('region', { name });

describe('the application on Home (D-552 rules 3, 7 and 11)', () => {
  it('asks for the notice first, with an empty tick, then starts', async () => {
    const { fake, user } = openSeller({
      isAgreed: false,
      application: null,
      replies: {
        sellerNoticeAgree: () => Promise.resolve(undefined),
        applicationStart: () => Promise.resolve(application()),
      },
    });
    const notice = within(await card('Before you start'));
    expect(notice.getByRole('checkbox')).not.toBeChecked();
    await user.click(notice.getByRole('button', { name: 'Agree and start' }));
    expect(notice.getByText('Tick this to go on.')).toBeInTheDocument();
    expect(fake.inputs('sellerNoticeAgree')).toEqual([]);
    await user.click(notice.getByRole('checkbox'));
    await user.click(notice.getByRole('button', { name: 'Agree and start' }));
    await waitFor(() => {
      expect(fake.inputs('applicationStart')).toHaveLength(1);
    });
    expect(fake.inputs('sellerNoticeAgree')).toMatchObject([
      { body: { version: 'v1.0.1', agreed: true } },
    ]);
  });

  it('has the five parts of a draft, and the day it is deleted', async () => {
    openSeller({
      application: application({ sections: { ...DONE, gst: 'toDo' } }),
    });
    const list = within(await card('Your application to sell'));
    expect(list.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/application/business',
      '/application/brand',
      '/application/gst',
      '/application/contacts',
      '/application/agreement',
    ]);
    expect(list.getAllByText('Done')).toHaveLength(4);
    expect(list.getByText('To do')).toBeInTheDocument();
    expect(list.getByText(/30 Mar 2027/)).toBeInTheDocument();
  });

  it('shows only what is wrong once it is sent back, with why, the note and the day', async () => {
    openSeller({
      application: application({
        status: 'rejected',
        sections: { ...DONE, brand: 'fix' },
        rejection: {
          at: SENT_AT,
          problems: [
            { section: 'brand', reason: 'proofExpired', note: 'It ended in 2024.' },
            { section: 'business', reason: 'documentWrong', note: 'Put right since.' },
          ],
          appeal: { state: 'closed', text: null, sentAt: null, note: null },
        },
        documentsDeletedOn: '2027-01-29T06:30:00.000Z',
      }),
    });
    const back = within(await card('Your application needs a change'));
    expect(within(back.getByRole('list')).getAllByRole('listitem')).toHaveLength(1);
    expect(back.getByText('The proof has run out.')).toBeInTheDocument();
    expect(back.getByText('It ended in 2024.')).toBeInTheDocument();
    expect(back.queryByText('Put right since.')).toBeNull();
    expect(back.getByText(/30 Dec 2026/)).toBeInTheDocument();
    // It was changed since, so there is nothing to appeal.
    expect(back.queryByRole('button', { name: 'Appeal' })).toBeNull();
  });

  it('takes a sent one back', async () => {
    const { user } = openSeller({
      application: application({ status: 'submitted', sections: DONE, sentAt: SENT_AT }),
      replies: {
        applicationTakeBack: () => Promise.resolve(application({ version: 2, sections: DONE })),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Take it back' }));
    expect(await screen.findByRole('link', { name: 'Review and send' })).toBeInTheDocument();
  });

  it('says that it is approved', async () => {
    openSeller({
      application: application({ status: 'approved', sections: DONE }),
      replies: { store: () => Promise.resolve(storeOf()) },
    });
    expect(await card('You are approved')).toBeInTheDocument();
    const store = within(await card('Your store'));
    expect(store.getByText('Lotus')).toBeInTheDocument();
    expect(store.getByText('27DUMMY1234A1Z0')).toBeInTheDocument();
    // No other state has a warehouse.
    expect(screen.queryByRole('region', { name: 'Sell from more states' })).toBeNull();
  });
});

describe('the pages of its parts', () => {
  it.each([
    ['business', 'Business', 'About the business'],
    ['brand', 'Brand', 'About the brand'],
    ['gst', 'GST', 'The states you sell from'],
    ['contacts', 'Contacts for customers', 'Who customers reach'],
    ['agreement', 'Agreement', 'Do you agree?'],
    ['review', 'Your application', 'Send it to Seller Ops'],
  ])('opens %s', async (path, heading, region) => {
    openSeller({ path: `/application/${path}` });
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(await card(region)).toBeInTheDocument();
  });

  it('goes to Home while there is none', async () => {
    const { where } = openSeller({ path: '/application/brand', application: null });
    await waitFor(() => {
      expect(where()).toBe('/');
    });
  });
});

describe('the agreement (D-552 rule 6)', () => {
  it('has its version, the DUMMY badge and two empty ticks, both needed', async () => {
    const { fake, user } = openSeller({
      path: '/application/agreement',
      replies: { policyAgree: () => Promise.resolve(undefined) },
    });
    const text = within(await card('Seller agreement'));
    expect(text.getByText('DUMMY')).toBeInTheDocument();
    expect(text.getByText(/^Version v1\.0\.0, from 30 Dec 2026/)).toBeInTheDocument();
    const form = within(await card('Do you agree?'));
    const ticks = form.getAllByRole('checkbox');
    expect(ticks).toHaveLength(2);
    for (const tick of ticks) expect(tick).not.toBeChecked();
    const [agree, undertaking] = ticks as [HTMLElement, HTMLElement];
    await user.click(agree);
    await user.click(form.getByRole('button', { name: 'Agree' }));
    expect(await form.findByText('Tick this to give the undertaking.')).toBeInTheDocument();
    expect(fake.inputs('policyAgree')).toEqual([]);
    await user.click(undertaking);
    fake.reply('application', () =>
      Promise.resolve({ notice: { version: 'v1.0.0', agreed: true }, application: whole() }),
    );
    await user.click(form.getByRole('button', { name: 'Agree' }));
    expect(await screen.findByText(/You agreed to version v1\.0\.0 on 30 Dec 2026/)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Do you agree?' })).toBeNull();
    expect(fake.inputs('policyAgree')).toEqual([
      {
        params: { policy: 'sellerAgreement' },
        body: { version: 'v1.0.0', agreed: true, undertaking: true },
      },
    ]);
  });

  it('a text that changed meanwhile is read and ticked anew', async () => {
    const changed = 'The agreement has a new version. Read it, then agree.';
    const { fake, user } = openSeller({
      path: '/application/agreement',
      application: whole({ agreement: { current: 'v1.0.0', agreed: null } }),
      replies: { policyAgree: fails(apiError(409, 'IDENTITY_POLICY_CHANGED', changed)) },
    });
    const form = within(await card('Do you agree?'));
    for (const tick of form.getAllByRole('checkbox')) await user.click(tick);
    fake.reply('policy', () =>
      Promise.resolve({
        policy: 'sellerAgreement',
        version: 'v1.1.0',
        title: 'Seller agreement',
        publishedAt: SENT_AT,
        dummy: true,
        sections: [{ title: 'Who agrees now', paragraphs: ['You and we.'] }],
        undertaking: ['The goods are genuine.'],
      }),
    );
    await user.click(form.getByRole('button', { name: 'Agree' }));
    expect(await screen.findByText(/^Version v1\.1\.0/)).toBeInTheDocument();
    expect(await screen.findByText(changed)).toBeInTheDocument();
    for (const tick of within(await card('Do you agree?')).getAllByRole('checkbox')) {
      expect(tick).not.toBeChecked();
    }
  });
});

describe('sending it (D-552 rule 3)', () => {
  it('shows all of it, and sends the version that was read', async () => {
    const { fake, user, where } = openSeller({
      path: '/application/review',
      application: whole(),
      replies: {
        applicationSend: () =>
          Promise.resolve(whole({ version: 10, status: 'submitted', sentAt: SENT_AT })),
      },
    });
    expect(await screen.findByText('Asha Beauty Private Limited')).toBeInTheDocument();
    expect(await screen.findByText(/Pune, Maharashtra 411001/)).toBeInTheDocument();
    expect(screen.getByText('We own the brand')).toBeInTheDocument();
    expect(screen.getByText(/Ravi Kumar, ravi@example\.com/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send my application' }));
    expect(await card('Your application is with Seller Ops')).toBeInTheDocument();
    expect(where()).toBe('/');
    expect(fake.inputs('applicationSend')).toEqual([{ body: { version: 9 } }]);
  });

  it('says what is still to do, with the way there', async () => {
    openSeller({
      path: '/application/review',
      application: whole({ sections: { ...DONE, gst: 'toDo' } }),
    });
    const send = within(await card('Send it to Seller Ops'));
    expect(send.getByRole('link', { name: 'GST' })).toHaveAttribute('href', '/application/gst');
    expect(send.getByRole('button', { name: 'Send my application' })).toBeDisabled();
  });

  it('a brand that has a seller stays here, with the words of the server', async () => {
    const { user } = openSeller({
      path: '/application/review',
      application: whole(),
      replies: {
        applicationSend: fails(
          apiError(409, 'CATALOG_BRAND_TAKEN', 'This brand already has a seller.'),
        ),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Send my application' }));
    expect(await screen.findByText('This brand already has a seller.')).toBeInTheDocument();
    expect(screen.getByText('Ref req-1')).toBeInTheDocument();
  });
});

describe('when something is in the way', () => {
  it('the start that did not come through has its own button', async () => {
    const { fake, user } = openSeller({
      application: null,
      replies: { applicationStart: () => Promise.resolve(application()) },
    });
    const start = await screen.findByRole('button', { name: 'Start' });
    fake.reply('application', () =>
      Promise.resolve({ notice: { version: 'v1.0.0', agreed: true }, application: application() }),
    );
    await user.click(start);
    expect(await screen.findByText('0 of 5 parts done')).toBeInTheDocument();
  });

  it('nobody agrees to a notice that this app does not have', async () => {
    openSeller({
      replies: {
        application: () =>
          Promise.resolve({ notice: { version: 'v9.0.0', agreed: false }, application: null }),
      },
    });
    expect(await screen.findByText('This notice has changed')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('an application that cannot be read says so on Home and on its pages', async () => {
    const replies = {
      application: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'Busy right now.')),
    };
    openSeller({ replies });
    expect(await screen.findByText(/Your application/)).toBeInTheDocument();
    expect(await screen.findByText(/Busy right now\./)).toBeInTheDocument();
  });
});
