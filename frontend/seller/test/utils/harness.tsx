import { createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, RouteError } from '@beautinique/frontend-app-shell';
import {
  DashboardAuthProvider,
  createSessionEvents,
  dashboardAuthRoutes,
  type CurrentSession,
} from '@beautinique/frontend-auth-ui';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import {
  ApiError,
  identityPermissions,
  SELLER_NOTICE_VERSION,
  type SellerApplication,
  type SellerDocument,
  type SellerStore,
  type StoreState,
} from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';

import { APP, APP_NAME, HOST } from '../../src/app.ts';
import { SELLER_ROUTES, type SellerClient } from '../../src/client.ts';
import { AgreementPage } from '../../src/onboarding/agreement.tsx';
import { BrandPage } from '../../src/onboarding/brand.tsx';
import { BusinessPage } from '../../src/onboarding/business.tsx';
import { ContactsPage } from '../../src/onboarding/contacts.tsx';
import { GstPage } from '../../src/onboarding/gst.tsx';
import { ReviewPage } from '../../src/onboarding/review.tsx';
import { Home, Inbox, SellerSession } from '../../src/pages.tsx';
import { StaffPage } from '../../src/staff/staff.tsx';
import { StoreContactsPage } from '../../src/store/contacts.tsx';
import { StatePage } from '../../src/store/state.tsx';

export const MAHARASHTRA = { code: 27, name: 'Maharashtra', gstCode: '27', warehouse: true };
export const GOA = { code: 30, name: 'Goa', gstCode: '30', warehouse: false };

/** An application that nothing is filled in yet. */
export const application = (its: Partial<SellerApplication> = {}): SellerApplication => ({
  id: 'a'.repeat(24),
  status: 'draft',
  version: 1,
  sections: { business: 'toDo', brand: 'toDo', gst: 'toDo', contacts: 'toDo', agreement: 'toDo' },
  business: { version: 0, value: null },
  brand: { version: 0, value: null },
  gst: { version: 0, value: null },
  contacts: { version: 0, value: null },
  documents: [],
  agreement: { current: 'v1.0.0', agreed: null },
  sentAt: null,
  rejection: null,
  deletedOn: '2027-03-30T06:30:00.000Z',
  documentsDeletedOn: null,
  ...its,
});

export interface OpenOptions {
  path?: string;
  /** Null before it is started. */
  application?: SellerApplication | null;
  isAgreed?: boolean;
  permissions?: readonly string[];
  /** More of the session, such as the role of one of a store's own staff. */
  session?: Partial<CurrentSession>;
  replies?: Parameters<typeof fakeApiClient<typeof SELLER_ROUTES>>[1];
}

/** Seller's own pages in their session, on a client that answers from the test. */
export function openSeller({
  path = '/',
  application: its = application(),
  isAgreed = true,
  permissions = [],
  session,
  replies,
}: OpenOptions = {}) {
  const fake = fakeApiClient(SELLER_ROUTES, {
    currentSession: () =>
      Promise.resolve({
        accountId: 'b'.repeat(24),
        email: 'asha@example.com',
        app: APP,
        permissions,
        stepUpUntil: null,
        idleExpiresAt: '2099-01-01T00:30:00.000Z',
        endsAt: '2099-01-01T12:00:00.000Z',
        ...session,
      }),
    application: () =>
      Promise.resolve({
        notice: { version: SELLER_NOTICE_VERSION, agreed: isAgreed },
        application: its,
      }),
    applicationOptions: () =>
      Promise.resolve({ states: [GOA, MAHARASHTRA], gstinCheck: 'dummy' as const }),
    policy: () =>
      Promise.resolve({
        policy: 'sellerAgreement' as const,
        version: 'v1.0.0',
        title: 'Seller agreement',
        publishedAt: '2026-12-30T06:30:00.000Z',
        dummy: true,
        sections: [{ title: 'Who agrees', paragraphs: ['You and Beautinique.'] }],
        undertaking: ['The goods are genuine.'],
      }),
    ...replies,
  });
  const client = fake.client as SellerClient;
  const toasts = createToastQueue();
  const page = (at: string, title: string, element: React.ReactElement, permission?: string) => ({
    path: at,
    handle: { title, permission },
    element,
  });
  const router = createMemoryRouter(
    [
      {
        element: (
          <AppRoot
            app={APP_NAME}
            motion="partner"
            wakeUrl="https://bq.example/wake"
            wake={() => Promise.resolve({ awake: true })}
            ping={false}
          >
            <Outlet />
            <ToastRegion queue={toasts} />
          </AppRoot>
        ),
        children: [
          ...dashboardAuthRoutes(),
          {
            element: <SellerSession />,
            children: [
              {
                errorElement: <RouteError />,
                children: [
                  { index: true, handle: { title: 'Home' }, element: <Home /> },
                  page('application/business', 'Business', <BusinessPage />),
                  page('application/brand', 'Brand', <BrandPage />),
                  page('application/gst', 'GST', <GstPage />),
                  page('application/contacts', 'Contacts for customers', <ContactsPage />),
                  page('application/agreement', 'Agreement', <AgreementPage />),
                  page('application/review', 'Your application', <ReviewPage />),
                  page('states/:stateCode', 'One more state', <StatePage />),
                  page('store/contacts', 'Who customers reach', <StoreContactsPage />),
                  page('staff', 'Staff', <StaffPage />, identityPermissions.storeStaffRead.name),
                  page('inbox', 'Inbox', <Inbox />),
                ],
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  const queryClient = createQueryClient();
  const { user } = renderUi(
    <QueryClientProvider client={queryClient}>
      <DashboardAuthProvider
        config={{
          app: APP,
          appName: APP_NAME,
          host: HOST,
          client,
          events: createSessionEvents(),
          toasts,
        }}
      >
        <RouterProvider router={router} />
      </DashboardAuthProvider>
    </QueryClientProvider>,
  );
  return {
    fake,
    user,
    where: () => router.state.location.pathname,
    toasts: () => toasts.getSnapshot().map(({ title }) => title),
    /** Reads everything again behind the page, as coming back to the tab does. */
    readAgain: () => act(() => queryClient.invalidateQueries()),
  };
}

export function apiError(status: number, code: string, message: string, more: ErrorMore = {}) {
  return new ApiError(status, code, message, more.details ?? null, 'req-1', more.retryAfterSeconds);
}
interface ErrorMore {
  details?: unknown;
  retryAfterSeconds?: number;
}

/** A reply that fails. */
export const fails = (error: unknown) => () =>
  Promise.reject(error instanceof Error ? error : new Error(String(error)));

export const DONE: SellerApplication['sections'] = Object.freeze({
  business: 'done',
  brand: 'done',
  gst: 'done',
  contacts: 'done',
  agreement: 'done',
});

export const BUSINESS: NonNullable<SellerApplication['business']['value']> = {
  name: 'Asha Beauty Private Limited',
  addressLines: ['12 Lotus Lane', 'Near the lake'],
  city: 'Pune',
  stateCode: 27,
  pincode: '411001',
  website: null,
  msmeNumber: null,
  epr: { kind: 'smallEnterprise' },
  relatedParty: false,
  platformEquityPercent: 0,
};

export const documentOf = (its: Partial<SellerDocument> = {}): SellerDocument => ({
  id: 'd'.repeat(22),
  kind: 'pan',
  stateCode: null,
  type: 'pdf',
  bytes: 1_258_291,
  addedAt: '2026-12-30T06:30:00.000Z',
  ...its,
});

/** A state of the store that nothing is sent of. */
export const stateOf = (its: Partial<StoreState> = {}): StoreState => ({
  stateCode: 24,
  name: 'Gujarat',
  gstCode: '24',
  status: 'toDo',
  version: 0,
  gstin: null,
  document: null,
  rejection: null,
  ...its,
});

/** The store of an approved seller in Maharashtra, with these states besides it. */
export const storeOf = (...states: StoreState[]): SellerStore => ({
  sellerId: '5'.repeat(24),
  business: BUSINESS.name,
  brands: [{ name: 'Lotus', relation: 'owner' }],
  approvedAt: '2026-12-30T06:30:00.000Z',
  states: [
    stateOf({
      stateCode: 27,
      name: 'Maharashtra',
      gstCode: '27',
      status: 'approved',
      gstin: '27DUMMY1234A1Z0',
    }),
    ...states,
  ],
  gstinCheck: 'dummy',
});

/** All of it filled in, as it is before it is sent. */
export const whole = (its: Partial<SellerApplication> = {}): SellerApplication =>
  application({
    version: 9,
    sections: DONE,
    business: { version: 1, value: BUSINESS },
    brand: { version: 1, value: { name: 'Lotus', relation: 'owner' } },
    gst: {
      version: 1,
      value: { registrations: [{ stateCode: 27, gstin: '27DUMMY1234A1Z0' }] },
    },
    contacts: {
      version: 1,
      value: {
        customerCare: { email: 'care@example.com', phone: '02012345678' },
        grievanceOfficer: {
          name: 'Ravi Kumar',
          email: 'ravi@example.com',
          phone: '9000000001',
        },
      },
    },
    documents: [
      documentOf(),
      documentOf({ id: 'e'.repeat(22), kind: 'gstCertificate', stateCode: 27, type: 'png' }),
      documentOf({ id: 'f'.repeat(22), kind: 'brandProof', type: 'jpeg' }),
    ],
    agreement: {
      current: 'v1.0.0',
      agreed: { version: 'v1.0.0', at: '2026-12-30T06:30:00.000Z' },
    },
    ...its,
  });
