import { ApiError, PASSING_ERROR_KINDS, toUiError } from '@beautinique/frontend-api-client';
import { useEffect } from 'react';
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router';

import { ErrorState, NotFoundState } from './errors.tsx';
import { useErrorReporter } from './root.tsx';

/**
 * The `errorElement` of a pathless route around the pages of a layout, so the header and the nav
 * stay: a page that failed to load shows the error map (DS-6.6), and a 404 response shows
 * "Not found". Never the error's own text.
 */
export function RouteError() {
  const error = useRouteError();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const reporter = useErrorReporter();
  useEffect(() => {
    // A server's answer is in the server's own logs; a page that broke is not, so it is sent.
    if (!(error instanceof ApiError) && !isRouteErrorResponse(error)) reporter?.report(error);
  }, [error, reporter]);
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundState />;
  // A loader only reads, so trying again is safe wherever the error can pass.
  const ui = toUiError(error);
  return (
    <ErrorState
      error={{ ...ui, canRetry: PASSING_ERROR_KINDS.has(ui.kind) }}
      headingLevel={1}
      onRetry={() => {
        // The same page again, as a new location: react-router keeps a boundary's error until the
        // location changes, and a quick revalidation can pass without the boundary seeing it.
        void navigate(`${pathname}${search}${hash}`, { replace: true, preventScrollReset: true });
      }}
    />
  );
}
