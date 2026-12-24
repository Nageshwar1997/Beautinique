import { NotFoundState, PageNotLoaded, useErrorReporter } from '@beautinique/frontend-app-shell';
import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';

/**
 * The `errorElement` around the pages: the header and the tabs stay. No page here reads the API as
 * it opens, so what fails is the page's own code: it broke, or its file did not come (the network, or
 * a new version of the store took its place). Loading the store again helps in both. The shell's
 * `RouteError` reads the API's errors, which the first load does not have (D-542 rule 1).
 */
export function PageError() {
  const error = useRouteError();
  const reporter = useErrorReporter();
  const missing = isRouteErrorResponse(error) && error.status === 404;
  useEffect(() => {
    if (!missing) reporter?.report(error);
  }, [error, missing, reporter]);
  return missing ? <NotFoundState /> : <PageNotLoaded />;
}
