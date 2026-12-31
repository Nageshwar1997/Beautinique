import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fails } from './utils/harness.tsx';
import { card, id, lost, openStaff } from './utils/staff.tsx';

// D-551 rule 5: the sellers' accounts, a tab of Master's Staff page.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const seller = (index: number, name: string | null = `Seller ${String(index)}`) => ({
  accountId: id(100 + index),
  name,
  email: `seller-${String(index)}@example.com`,
  joinedAt: '2026-12-29T05:00:00.000Z',
});
const page = (sellers: ReturnType<typeof seller>[], next: string | null = null) => ({
  sellers,
  next,
});
const openSellers = (replies: Parameters<typeof openStaff>[0] = {}) =>
  openStaff(
    { sellers: () => Promise.resolve(page([seller(1), seller(2, null)])), ...replies },
    {
      path: '/staff?view=sellers',
    },
  );

describe("the Sellers tab of Master's Staff page (D-551 rule 5)", () => {
  it('has each seller with the email and the day they joined; the email alone names one with no name', async () => {
    openSellers();
    const first = await card('Seller 1');
    expect(first.getByText(/^seller-1@example\.com\. Joined 29 Dec 2026/)).toBeInTheDocument();
    expect(
      (await card('seller-2@example.com')).getByText(/^Joined 29 Dec 2026/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sellers' })).toHaveAttribute('aria-current', 'page');
  });

  it("D-554: one of a store's staff has the role; with no authenticator there is no reset", async () => {
    openSellers({
      sellers: () =>
        Promise.resolve({
          sellers: [
            { ...seller(1), storeRole: null, authenticator: true },
            { ...seller(2), storeRole: 'catalogManager', authenticator: false },
            { ...seller(3), storeRole: 'sellerFinance', authenticator: true },
          ],
          next: null,
        }),
    });
    const owner = await card('Seller 1');
    expect(owner.queryByText(/On the staff of a store/)).toBeNull();
    expect(owner.getByRole('button', { name: /^Reset the authenticator/ })).toBeInTheDocument();
    const catalog = await card('Seller 2');
    expect(catalog.getByText('Catalog Manager')).toBeInTheDocument();
    expect(catalog.getByText(/On the staff of a store/)).toBeInTheDocument();
    expect(catalog.getByText(/No authenticator app/)).toBeInTheDocument();
    expect(catalog.queryByRole('button')).toBeNull();
    const finance = await card('Seller 3');
    expect(finance.getByText('Finance')).toBeInTheDocument();
    expect(finance.getByRole('button', { name: /^Reset the authenticator/ })).toBeInTheDocument();
  });

  it('finds a seller by a part of the email, then shows everyone again', async () => {
    const app = openSellers();
    await card('Seller 1');
    const find = within(screen.getByRole('form', { name: 'Find a seller' }));
    await app.user.type(find.getByLabelText('Name or email'), ' seller-2 ');
    await app.user.click(find.getByRole('button', { name: 'Find' }));
    await waitFor(() => {
      expect(app.fake.inputs('sellers').at(-1)).toEqual({ query: { find: 'seller-2' } });
    });
    await app.user.click(await screen.findByRole('button', { name: 'Show everyone' }));
    expect(screen.queryByRole('button', { name: 'Show everyone' })).not.toBeInTheDocument();
    expect(find.getByLabelText('Name or email')).toHaveValue('');
  });

  it('"Load more" brings the next page after the first, and goes with the last', async () => {
    const app = openSellers({
      sellers: (input: { query: { cursor?: string } }) =>
        Promise.resolve(
          input.query.cursor === undefined ? page([seller(1)], 'next-1') : page([seller(2)]),
        ),
    });
    await card('Seller 1');
    await app.user.click(screen.getByRole('button', { name: 'Load more' }));
    const second = await card('Seller 2');
    // The button went with the last page: the keyboard is at the first seller that came (DS-8.4).
    await waitFor(() => {
      expect(second.getByRole('button', { name: /^Reset the authenticator/ })).toHaveFocus();
    });
    expect(app.fake.inputs('sellers')).toEqual([{ query: {} }, { query: { cursor: 'next-1' } }]);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('with no seller it says how one comes; a search says that nobody has it', async () => {
    const app = openSellers({ sellers: () => Promise.resolve(page([])) });
    expect(await screen.findByText(/^No sellers yet\./)).toBeInTheDocument();
    await app.user.type(screen.getByLabelText('Name or email'), 'nobody');
    await app.user.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('No seller has that name or email.')).toBeInTheDocument();
  });

  it('a list that did not load says so', async () => {
    openSellers({ sellers: fails(lost) });
    expect(await screen.findByText('The sellers did not load')).toBeInTheDocument();
  });

  it('a reset warns first, then shows the token for the Seller app', async () => {
    const setupToken = 'dummy-setup-token';
    const app = openSellers({
      authenticatorReset: () =>
        Promise.resolve({ setupToken, expiresAt: '2027-01-01T05:00:00.000Z' }),
    });
    await app.user.click(
      (await card('Seller 1')).getByRole('button', {
        name: 'Reset the authenticator of Seller 1',
      }),
    );
    const question = within(await screen.findByRole('alertdialog'));
    expect(question.getByText(/^Be sure that it is them first/)).toBeInTheDocument();
    await app.user.click(question.getByRole('button', { name: 'Reset' }));
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'The setup token of Seller 1' }),
    );
    expect(dialog.getByText(/setup page of the Seller app/)).toBeInTheDocument();
    expect(dialog.getByText(setupToken)).toBeInTheDocument();
    expect(app.fake.inputs('authenticatorReset')).toEqual([{ params: { accountId: id(101) } }]);
    await app.user.click(dialog.getByRole('button', { name: 'I gave it to them' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });
});
