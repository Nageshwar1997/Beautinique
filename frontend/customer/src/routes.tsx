import {
  AppRoot,
  NotFoundState,
  type ErrorReporter,
  type ShellEvents,
} from '@beautinique/frontend-app-shell';
import { Spinner } from '@beautinique/frontend-components';
import { Outlet, type RouteObject } from 'react-router';

import { APP_NAME } from './app.ts';
import { PageError } from './page-error.tsx';
import { PlaceProvider, type CheckAnswer } from './place.tsx';
import { Store } from './store.tsx';

export interface CustomerRoutesOptions {
  wakeUrl: string;
  shellEvents: ShellEvents;
  reporter: ErrorReporter;
  /** Asks the API about a pincode. */
  ask: (pincode: string) => Promise<CheckAnswer>;
}

// Home is a chunk of its own, and the pages behind the other tabs one more: the first load is the
// shell alone (D-542 rule 1).
const home = () => import('./home.tsx');
const pages = () => import('./pages.tsx');

/** While a page's chunk comes, inside the header and the tabs. */
function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center py-section">
      <Spinner size="lg" label="Loading the page" />
    </div>
  );
}

/** Every page of the store. The wake call goes out at once: only the page itself waits for a chunk. */
export function customerRoutes({
  wakeUrl,
  shellEvents,
  reporter,
  ask,
}: CustomerRoutesOptions): RouteObject[] {
  return [
    {
      element: (
        <AppRoot
          app={APP_NAME}
          motion="customer"
          wakeUrl={wakeUrl}
          events={shellEvents}
          reporter={reporter}
        >
          <PlaceProvider ask={ask}>
            <Outlet />
          </PlaceProvider>
        </AppRoot>
      ),
      children: [
        {
          element: <Store />,
          children: [
            {
              errorElement: <PageError />,
              HydrateFallback: Loading,
              children: [
                {
                  index: true,
                  handle: { title: 'Home' },
                  lazy: async () => ({ Component: (await home()).Home }),
                },
                {
                  path: 'orders',
                  handle: { title: 'Orders' },
                  lazy: async () => ({ Component: (await pages()).Orders }),
                },
                {
                  path: 'cart',
                  handle: { title: 'Cart' },
                  lazy: async () => ({ Component: (await pages()).Cart }),
                },
                {
                  path: 'account',
                  handle: { title: 'Account' },
                  lazy: async () => ({ Component: (await pages()).Account }),
                },
                {
                  path: 'credits',
                  handle: { title: 'Credits' },
                  lazy: async () => ({ Component: (await pages()).Credits }),
                },
                { path: '*', handle: { title: 'Not found' }, element: <NotFoundState /> },
              ],
            },
          ],
        },
      ],
    },
  ];
}
