import { Spinner } from '@beautinique/frontend-components';
import { lazy, Suspense } from 'react';
import type { RouteObject } from 'react-router';

import { AUTH_PATHS } from './config.tsx';
import { ResetPasswordPage } from './reset-password.tsx';
import { SecurityPage } from './security.tsx';
import { SignInPage } from './sign-in.tsx';

// The pages of the sign-in (D-504 rule 8). The setup, with the QR code's library, is a chunk
// of its own: only a new account ever opens it.

const SetupPage = lazy(() => import('./setup.tsx'));

function SetupRoute() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center">
          <Spinner size="lg" label="Loading the setup" />
        </div>
      }
    >
      <SetupPage />
    </Suspense>
  );
}

/** The pages outside the session, as routes under the app's root (`AppRoot`). */
export function dashboardAuthRoutes(): RouteObject[] {
  return [
    { path: AUTH_PATHS.signIn, element: <SignInPage />, handle: { title: 'Sign in' } },
    {
      path: AUTH_PATHS.setup,
      element: <SetupRoute />,
      handle: { title: 'Set up your account' },
    },
    {
      path: AUTH_PATHS.resetPassword,
      element: <ResetPasswordPage />,
      handle: { title: 'Reset your password' },
    },
  ];
}

/** The security page, as a route under `DashboardSession`. */
export function dashboardSecurityRoute(): RouteObject {
  return {
    path: AUTH_PATHS.security,
    element: <SecurityPage />,
    handle: { title: 'Security' },
  };
}
