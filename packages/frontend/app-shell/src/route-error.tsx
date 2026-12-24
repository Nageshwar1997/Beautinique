import { ApiError, PASSING_ERROR_KINDS, toUiError } from '@beautinique/frontend-api-client';
import { useEffect } from 'react';
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router';

import { ErrorState, NotFoundState, PageNotLoaded } from './errors.tsx';
import { MAIN_ID, useErrorReporter } from './root.tsx';

export interface RouteErrorProps {
  /** The whole page, where no layout around it gives the `<main>`. @default false */
  page?: boolean;
}

/**
 * The `errorElement` of a pathless route around the pages of a layout, so the header and the nav
 * stay: a page that failed to load shows the error map (DS-6.6), and a 404 response shows
 * "Not found". Never the error's own text. With `page`, the one above the layout and the pages
 * outside it: their code can fail to come too.
 */
export function RouteError({ page = false }: RouteErrorProps) {
  const error = useRouteError();
  const reporter = useErrorReporter();
  useEffect(() => {
    // A server's answer is in the server's own logs; a page that broke is not, so it is sent.
    if (isOwnFault(error)) reporter?.report(error);
  }, [error, reporter]);
  const state = <RouteErrorState error={error} />;
  if (!page) return state;
  return (
    <main
      id={MAIN_ID}
      className="flex min-h-dvh items-center justify-center px-gutter py-6 md:py-8"
    >
      {state}
    </main>
  );
}

/** Neither the API's error nor a route's answer: the page's own code broke, or did not come. */
const isOwnFault = (error: unknown) => !(error instanceof ApiError) && !isRouteErrorResponse(error);

function RouteErrorState({ error }: { error: unknown }) {
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundState />;
  if (isOwnFault(error)) return <PageNotLoaded />;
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
