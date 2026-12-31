import { createQueryClient } from '@beautinique/frontend-api-client';
import { PermissionsProvider } from '@beautinique/frontend-authz';
import { SELLERS_READ_ROUTES } from '@beautinique/frontend-sellers';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { catalogPermissions, type SellerReview } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { Application, Applications } from '../src/applications.tsx';
import { MASTER_ROUTES, type MasterClient } from '../src/client.ts';
import { MasterProvider } from '../src/master.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const ID = '1'.repeat(24);
const AT = '2026-12-28T05:30:00.000Z';
const REVIEW: SellerReview = {
  applicationId: ID,
  status: 'submitted',
  version: 3,
  sentAt: AT,
  days: 2,
  late: false,
  marks: [],
  business: null,
  brand: { name: 'Rosy', relation: 'owner' },
  gst: null,
  contacts: null,
  states: [],
  documents: [
    {
      id: 'd'.repeat(22),
      kind: 'brandProof',
      stateCode: null,
      type: 'pdf',
      bytes: 2_000,
      addedAt: AT,
    },
  ],
  agreement: null,
  decision: null,
  appeal: null,
  waitsFor: 'answer',
  stop: null,
};

it('Master reads the sellers and an application, and answers and opens nothing (D-553 rule 4)', async () => {
  const fake = fakeApiClient(MASTER_ROUTES, {
    sellerCounts: () => ({ toCheck: 1, appeals: 0, states: 0 }),
    sellerQueue: () => ({
      items: [
        {
          applicationId: ID,
          business: 'Rose Labs',
          brand: 'Rosy',
          relation: 'owner',
          at: AT,
          days: 2,
          late: false,
          marks: [],
        },
      ],
      next: null,
    }),
    sellerReview: () => REVIEW,
  });
  const router = createMemoryRouter(
    [
      { path: '/sellers', element: <Applications /> },
      { path: '/sellers/:applicationId', element: <Application /> },
    ],
    { initialEntries: ['/sellers'] },
  );
  renderUi(
    <QueryClientProvider client={createQueryClient()}>
      {/* Even with every permission of Seller Ops, this app has no way to answer. */}
      <PermissionsProvider permissions={Object.values(catalogPermissions).map(({ name }) => name)}>
        <MasterProvider client={fake.client as MasterClient}>
          <RouterProvider router={router} />
        </MasterProvider>
      </PermissionsProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText(/to read only: Seller Ops answers them/)).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: /^Rose Labs/ })).toHaveAttribute(
    'href',
    `/sellers/${ID}`,
  );
  await act(() => router.navigate(`/sellers/${ID}`));
  const brand = within(await screen.findByRole('region', { name: 'Brand' }));
  expect(brand.getByText('Rosy')).toBeInTheDocument();
  expect(brand.getByText('PDF, 2 KB')).toBeInTheDocument();
  expect(screen.getByText('Only to read')).toBeInTheDocument();
  expect(screen.getAllByRole('button').map((one) => one.getAttribute('aria-label'))).toEqual([
    'Refresh',
  ]);
  expect(
    Object.keys(MASTER_ROUTES)
      .filter((name) => /^seller|^storeState/.test(name))
      .sort(),
  ).toEqual(['sellers', ...Object.keys(SELLERS_READ_ROUTES)].sort());
});
